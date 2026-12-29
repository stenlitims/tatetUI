import tailwindcss from '@tailwindcss/vite'
import { shikiRaw } from './build/vite-shiki-raw'
import { generateRegistry } from './build/component-registry'
import { restoreSourceTypes } from './build/component-surface'
import { fileURLToPath } from 'node:url'
import type { ModuleHooks } from 'nuxt-component-meta'

// Модуль оголошує свої гачки сам, але його package.json веде TypeScript повз цей файл.
declare module '@nuxt/schema' {
  interface NuxtHooks extends ModuleHooks {}
}

const siteUrl = process.env.NUXT_PUBLIC_SITE_URL || 'https://ui.tatet.net'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  modules: ['@nuxt/content', 'nuxt-component-meta'],

  // ssr: true (за замовчуванням) — НЕ вимикати.
  // Сайт прередериться статикою; у SPA-режимі @nuxt/content змушений
  // тягнути в браузер WASM-SQLite і дамп бази замість готового payload.
  ssr: true,

  css: ['~/assets/css/main.css'],

  vite: {
    plugins: [shikiRaw(), tailwindcss()],
  },

  componentMeta: {
    // Сканувати всі компоненти, не лише глобальні: бібліотека живе в
    // app/components/ui і глобально не реєструється.
    globalsOnly: false,
    /**
     * Внутрішні файли редактора в таблицях API не потрібні: сторінка описує
     * UiRichTextEditor, а RteToolbar чи RteIconBtn — його приватна кухня.
     * Так само екрани вітрини головної (components/home) — не бібліотека,
     * і таблиць API в них немає.
     *
     * Без цього vue-component-meta будує окрему TS-програму на КОЖЕН із
     * десятка SFC, і кожна тягне типи @tiptap — найдорожча частина збірки.
     */
    exclude: [/[\\/]ui[\\/]rich-text-editor[\\/]/, /[\\/]ui[\\/]table[\\/]/, /[\\/]components[\\/]home[\\/]/],
    // `type` вимкнено свідомо: це повний тип компонента, у таблиці API він
    // не потрібен, а в JSON виходить на порядок більшим за все інше разом.
    metaFields: { type: false, props: true, slots: true, events: true, exposed: true },
  },

  content: {
    experimental: {
      // Нативний SQLite з Node (потрібен ≥ 22.5; у нас 22.22).
      // Без цього Content вимагає better-sqlite3, який bun НЕ ставить
      // автоматично, бо це optional peer — і перший же запит падає.
      sqliteConnector: 'native',
    },
    build: {
      markdown: {
        highlight: {
          // Дві теми одночасно. Shiki виконується на етапі збірки в Node,
          // у клієнтський бандл не потрапляє. Перемикання — класом .dark
          // через CSS-змінні, а не другим рендером.
          theme: {
            default: 'github-light',
            dark: 'github-dark',
          },
          langs: ['vue', 'ts', 'js', 'bash', 'json', 'css', 'html', 'diff'],
        },
      },
    },
  },

  /**
   * Базовий URL сайту. Потрібен абсолютний: canonical, og:url і og:image
   * відносних адрес не приймають — Slack, Telegram і Twitter просто не
   * покажуть картинку.
   *
   * Домен НЕ зашитий у код: перевизначається NUXT_PUBLIC_SITE_URL під час
   * збірки, тож той самий репозиторій деплоїться куди завгодно.
   */
  runtimeConfig: {
    public: {
      siteUrl,
    },
  },

  nitro: {
    prerender: {
      crawlLinks: true,
      routes: ['/', '/api/search.json', '/sitemap.xml'],
      failOnError: true,
    },
  },

  hooks: {
    /**
     * Типи, порядок пропсів і слоти в таблицях API — такі, як у самому файлі.
     *
     * Модуль переказує їх по-своєму: `'sm' | 'md'` упереміш, без `| null`, а
     * слота зі змінною назвою (`cell-<value>`) чи його даних немає зовсім.
     */
    'component-meta:schema'(schema) {
      return restoreSourceTypes(schema, fileURLToPath(new URL('.', import.meta.url)))
    },
    // Publish sources and complete dependency bundles as static files on every build/dev start.
    async 'nitro:config'() {
      await generateRegistry({ root: fileURLToPath(new URL('.', import.meta.url)), siteUrl })
    },
    /**
     * Демо інших сторінок не префетчимо.
     *
     * Реєстр демо ключується глобами в useDemoRegistry, і всі його
     * динамічні імпорти лежать у маніфесті ComponentPreview — тобто кожна
     * сторінка з прикладом просила наперед КОЖНЕ демо сайту разом із його
     * кодом. Виміряно на зібраній сторінці Button: 432 посилання
     * rel="prefetch" на 668 КБ gzip, зокрема весь редактор із TipTap (150 КБ).
     *
     * Раніше прапорець prefetch знімали лише з демо редактора. Щойно їх стало
     * два, спільний код виїхав в окремий чанк без «demos» у назві, і правило
     * мовчки перестало діяти. Тому прибираємо сам перелік.
     *
     * Демо власної сторінки це не чіпає: його чанк приходить як modulepreload.
     * Кількість посилань стереже `check:routes`.
     */
    'build:manifest'(manifest) {
      const preview = manifest['components/content/ComponentPreview.vue']
      if (preview) preview.dynamicImports = []
    },

    /**
     * Кожен .md із content/docs стає маршрутом явно.
     *
     * Самого crawlLinks недостатньо: поки сторінка не потрапила в
     * сайдбар, на неї немає жодного посилання — краулер її не бачить, і
     * вона мовчки випадає зі статичної збірки. Помітили б це лише в проді.
     */
    async 'prerender:routes'(ctx) {
      const { readdir } = await import('node:fs/promises')
      const dir = new URL('./content/docs/', import.meta.url)

      const walk = async (rel: string): Promise<string[]> => {
        const entries = await readdir(new URL(rel, dir), { withFileTypes: true })
        const out: string[] = []
        for (const e of entries) {
          if (e.isDirectory()) out.push(...(await walk(`${rel}${e.name}/`)))
          // Файли на _ — службові (шаблон сторінки), маршрутами не є.
          else if (e.name.endsWith('.md') && !e.name.startsWith('_')) out.push(rel + e.name)
        }
        return out
      }

      for (const file of await walk('')) {
        const slug = file.replace(/\.md$/, '').replace(/(^|\/)index$/, '')
        ctx.routes.add(`/docs/${slug}`.replace(/\/$/, ''))
      }

      /**
       * Мета кожного компонента бібліотеки — теж маршрут.
       *
       * ComponentApi ходить у /api/component-meta/:name через
       * useAsyncData. Без прередеру цих маршрутів статична збірка
       * лишилася б без даних, і таблиці API були б порожні — а помітили б
       * це лише в проді, бо в dev Nitro відповідає наживо.
       */
      const uiDir = new URL('./app/components/ui/', import.meta.url)
      for (const entry of await readdir(uiDir)) {
        if (entry.endsWith('.vue')) {
          ctx.routes.add(`/api/component-meta/${entry.replace(/\.vue$/, '')}`)
        }
      }
    },
  },

  app: {
    /*
     * Перехід між сторінками. mode: 'out-in' — стара сторінка зникає,
     * і лише тоді з'являється нова; інакше обидві на мить стоять поруч і
     * висота документа стрибає. Класи .page-* живуть у main.css.
     */
    pageTransition: { name: 'page', mode: 'out-in' },
    head: {
      htmlAttrs: { lang: 'uk' },
      meta: [
        /*
         * viewport-fit=cover — без нього iOS тримає сторінку поза вирізом
         * камери й заокругленими кутами, а env(safe-area-inset-*) завжди
         * дорівнює нулю. Тобто всі безпечні зони бібліотеки (футер модалки,
         * нижній sheet, тостер, UiActionBar) на iPhone просто не діяли.
         * Відповідно, хром сайту сам тримає ці зони (див. layouts).
         */
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'color-scheme', content: 'light dark' },
        /*
         * theme-color двома записами з media, а не одним.
         * Одне значення фарбує панель мобільного браузера однаково в обох
         * темах: у темній світла смуга над темною сторінкою виглядає як
         * недомальований інтерфейс.
         */
        { name: 'theme-color', media: '(prefers-color-scheme: light)', content: '#f7f8fa' },
        { name: 'theme-color', media: '(prefers-color-scheme: dark)', content: '#101216' },
      ],
      link: [
        /*
         * Порядок має значення: браузер бере ОСТАННЮ придатну іконку.
         * SVG стоїть після .ico, тож сучасні браузери беруть вектор, а
         * старі зупиняються на .ico, якого не розуміють далі.
         */
        { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'alternate', type: 'text/plain', title: 'tatetUI for agents', href: '/llms.txt' },
        { rel: 'alternate', type: 'application/json', title: 'tatetUI component registry', href: '/registry/index.json' },
      ],
      script: [
        {
          /*
           * Блокуючий скрипт, що виконується ДО першого малювання.
           *
           * Сторінки прередерені, і в їхньому HTML класу .dark немає — його
           * ставить тільки клієнт. Без цього рядка користувач із темною
           * темою бачив би білий спалах на КОЖНОМУ завантаженні, поки не
           * відпрацює гідрація.
           *
           * try/catch обов'язковий: у приватному режимі Safari звернення до
           * localStorage кидає виняток, і без нього сторінка не намалювалася б
           * узагалі.
           */
          innerHTML:
            "(()=>{try{const s=localStorage.getItem('tatetui-theme');" +
            "const d=s?s==='dark':matchMedia('(prefers-color-scheme:dark)').matches;" +
            "if(d)document.documentElement.classList.add('dark')}catch(e){}})()",
          tagPriority: 'critical',
        },
      ],
    },
  },
})
