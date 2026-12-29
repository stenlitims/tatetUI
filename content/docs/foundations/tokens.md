---
title: Токени
description: Портативний шар кольорів, радіусів і тіней, спільний для Tailwind v3 і v4.
order: 1
---

Уся палітра живе в одному файлі — `app/assets/css/tokens.css`. Він написаний
чистим CSS без жодного синтаксису Tailwind, тому копіюється у проєкт на v3 і
на v4 без змін.

## Чому кожен колір оголошено двічі

```css
--accent: #1d4ed8;              --accent-rgb: 29, 78, 216;
```

Tailwind v4 бере hex і отримує прозорість нативно через `color-mix()`.
Tailwind v3 так не вміє — йому потрібен триплет, який шим `withOpacity()`
підставляє в `rgba(var(--accent-rgb), <alpha>)`.

Формат саме через **кому**, а не пробіл: у ваших наявних проєктах
`withOpacity()` написаний під комовий формат, тож файл падає до них без
правок їхніх конфігів.

Розбіжність між hex і триплетом ловить `bun run check:docs`.

## Іменування

Токени названі за **роллю**, а не за виглядом. `--radius-card`, а не
`--radius-12`. Інакше «зробимо тут трохи кругліше» розповзається по проєкту
без жодного правила, і за пів року в застосунку сім різних радіусів.

Те саме з кольорами: `--bg-card` замість `--white`. У темній темі картка не
біла, але лишається карткою.

## Пара, яку найчастіше плутають

`--accent` і `--accent-solid` — різні токени навмисно:

- `--accent` (#1d4ed8) — для **тексту та іконок**. На білому дає 6.29:1.
- `--accent-solid` (#2563eb) — для **заливки** кнопки з білим текстом. Дає
  4.56:1, тобто рівно AA.

Один відтінок не може одночасно бути читабельним текстом і достатньо
контрастною заливкою під білим. Спроба обійтися однією змінною закінчується
або блідим текстом, або кнопкою, на якій білий підпис не читається.

## Три межі, а не одна

- `--line` — розділювач: картка, рядок таблиці, поле. Блідий навмисно, бо
  межі тут лише впорядковують, а не несуть сенсу.
- `--line-strong` — та сама межа під курсором.
- `--line-control` — межа порожнього прапорця, радіокнопки й вимкненого
  перемикача. Тут межа — єдине, що видно: без підпису поруч невибраний
  прапорець із блідою рамкою на білому просто зникає. Тому вона тримає не
  менше ніж 3:1 на картці, на полі й на тлі сторінки (WCAG 1.4.11).

Поріг для `--line-control` перевіряє `bun run check:docs` в обох темах.

## Що змінюється в темній темі, а що ні

`--accent-solid` лишається брендовим і **світлішає** на hover — на темному
тлі це природніший напрямок реакції, ніж потемніння.

Брендова шкала веде себе неочевидно: `700` лишається **темнішим** за `600`,
бо це hover суцільних кнопок із білим текстом. А `800` і `900` навпаки
світлішають, бо вживаються лише як джерело підкладок із прозорістю
(`bg-primary-900/30`) — темний відтінок під 30% прозорості над майже чорним
тлом не дав би нічого видимого.

## Рейтинг

`--rating` — окрема роль для зірок оцінки, а не `--warning`: зірка не є
попередженням, і маркетплейс може захотіти власний відтінок (помаранчевий
бренду), не зачепивши статуси. Світлий `#d97706` дає 3.19:1 на білому — вище
порогу 3:1 для графічних елементів (WCAG 1.4.11); темний `#fbbf24` світлішає,
як і решта статусних текстових токенів.

## Рух

Тривалості й криві — теж токени, з тієї ж причини, що й радіуси: без них
у кожному компоненті власне число (75, 100, 150, 200, 300 мс), і інтерфейс
«дихає» нерівно.

```css
--duration-fast: 120ms;   /* hover, active, зміна кольору */
--duration-base: 180ms;   /* випадайки, підказки, перемикачі */
--duration-slow: 260ms;   /* модалка, drawer, панелі, що їдуть */

--ease-out: cubic-bezier(0.22, 1, 0.36, 1);       /* поява */
--ease-in: cubic-bezier(0.4, 0, 1, 1);            /* зникнення */
--ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
--ease-emphasized: cubic-bezier(0.32, 0.72, 0, 1); /* фізичний рух */
```

У `theme.css` типова `transition` без явного `duration-*` бере `base` +
`ease-out` — тобто кожен `transition-colors` у бібліотеці рухається
однаково. Явні значення потрібні лише там, де роль інша: `ease-emphasized`
для індикатора вкладок і панелі drawer, `duration-fast` для повзунка.

Під `prefers-reduced-motion: reduce` усі тривалості й затримки скидаються
глобально в `main.css`. Затримки — обов'язково: анімація з
`animation-fill-mode: both` тримає елемент невидимим увесь час затримки,
і без скидання каскад «з'являвся б по частинах з паузами».

## Фокус

`--ring` і `--ring-offset` — єдине місце, де задається фокус-кільце. У ваших
чотирьох проєктах воно написане по-різному майже в кожному компоненті
(`focus:ring-primary-500/20`, `outline: 2px solid var(--accent)`, подекуди
просто `focus:outline-none` без заміни). Без єдиного токена контракт
доступності неможливо перевірити автоматично.

`--ring-offset` — це колір **під** елементом. Він відриває кільце від
заливки, інакше на суцільній кнопці кільце зливається з нею.

## Висока контрастність

Є два різні режими, і бібліотека підтримує обидва в `tokens.css`.

`prefers-contrast: more` (macOS, iOS) лишає ваші кольори, але просить
сильніших. Токени меж і приглушеного тексту в ньому темнішають.

`forced-colors: active` (теми контрастності Windows) кольори сторінки
**відкидає**: тло, текст і межі стають системними, тіні зникають. Усе, що
показувало стан лише заливкою — обраний прапорець, повзунок, активна
вкладка, — без окремої обробки перестало б відрізнятися від невибраного.
Тому в цьому режимі токени стають системними кольорами (`Highlight`,
`CanvasText`, `GrayText`), а `components.css` повертає заливку обраним
вкладкам, сегментам і пунктам меню, читаючи стан з ARIA-атрибутів.

Для власних компонентів правило просте: якщо стан видно лише за кольором тла,
додайте йому межу або `forced-colors:` варіант. Перевірити без Windows можна
в Chrome DevTools → Rendering → Emulate CSS media feature forced-colors.

На Tailwind v3 працює лише частина: утиліти там беруть rgb-триплет, а
системний колір у триплет не вставити.

## Конфіг для Tailwind v3

На v4 реєстрація токенів лежить у `theme.css` (`@theme inline`). Для v3
потрібен еквівалент у `tailwind.config.js`:

```js
const plugin = require('tailwindcss/plugin')

const withOpacity = (v) => ({ opacityValue }) =>
  opacityValue === undefined ? `rgb(var(${v}))` : `rgba(var(${v}), ${opacityValue})`

module.exports = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ink: withOpacity('--ink-rgb'),
        muted: withOpacity('--ink-muted-rgb'),
        main: withOpacity('--bg-main-rgb'),
        card: withOpacity('--bg-card-rgb'),
        input: withOpacity('--bg-input-rgb'),
        dropdown: withOpacity('--bg-dropdown-rgb'),
        hover: withOpacity('--bg-hover-rgb'),
        subtle: withOpacity('--bg-subtle-rgb'),
        thumb: withOpacity('--bg-thumb-rgb'),
        backdrop: withOpacity('--backdrop-rgb'),
        line: withOpacity('--line-rgb'),
        'line-strong': withOpacity('--line-strong-rgb'),
        'line-control': withOpacity('--line-control-rgb'),
        'primary-50': withOpacity('--brand-50-rgb'),
        'primary-100': withOpacity('--brand-100-rgb'),
        'primary-200': withOpacity('--brand-200-rgb'),
        'primary-300': withOpacity('--brand-300-rgb'),
        'primary-400': withOpacity('--brand-400-rgb'),
        'primary-500': withOpacity('--brand-500-rgb'),
        'primary-600': withOpacity('--brand-600-rgb'),
        'primary-700': withOpacity('--brand-700-rgb'),
        'primary-800': withOpacity('--brand-800-rgb'),
        'primary-900': withOpacity('--brand-900-rgb'),
        accent: withOpacity('--accent-rgb'),
        'accent-solid': withOpacity('--accent-solid-rgb'),
        'accent-solid-hover': withOpacity('--accent-solid-hover-rgb'),
        'accent-contrast': withOpacity('--accent-contrast-rgb'),
        ring: withOpacity('--ring-rgb'),
        'ring-offset': withOpacity('--ring-offset-rgb'),
        success: withOpacity('--success-rgb'),
        'success-bg': withOpacity('--success-bg-rgb'),
        'success-line': withOpacity('--success-line-rgb'),
        warning: withOpacity('--warning-rgb'),
        'warning-bg': withOpacity('--warning-bg-rgb'),
        'warning-line': withOpacity('--warning-line-rgb'),
        danger: withOpacity('--danger-rgb'),
        'danger-bg': withOpacity('--danger-bg-rgb'),
        'danger-line': withOpacity('--danger-line-rgb'),
        'danger-solid': withOpacity('--danger-solid-rgb'),
        'danger-solid-hover': withOpacity('--danger-solid-hover-rgb'),
        'danger-contrast': withOpacity('--danger-contrast-rgb'),
        info: withOpacity('--info-rgb'),
        'info-bg': withOpacity('--info-bg-rgb'),
        'info-line': withOpacity('--info-line-rgb'),
        neutral: withOpacity('--neutral-rgb'),
        'neutral-bg': withOpacity('--neutral-bg-rgb'),
        'neutral-line': withOpacity('--neutral-line-rgb'),
        rating: withOpacity('--rating-rgb'),
      },
      borderRadius: {
        control: 'var(--radius-control)',
        card: 'var(--radius-card)',
        overlay: 'var(--radius-overlay)',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        raised: 'var(--shadow-raised)',
        overlay: 'var(--shadow-overlay)',
        solid: 'var(--shadow-solid)',
      },
      transitionDuration: {
        DEFAULT: 'var(--duration-base)',
      },
      transitionTimingFunction: {
        DEFAULT: 'var(--ease-out)',
        out: 'var(--ease-out)',
        in: 'var(--ease-in)',
        'in-out': 'var(--ease-in-out)',
        emphasized: 'var(--ease-emphasized)',
      },
      // Щаблі, які v4 рахує сам, а в шкалах v3 їх немає.
      spacing: { '4.5': '1.125rem', '5.5': '1.375rem', '13': '3.25rem' },
      maxWidth: { '1/2': '50%', '2/3': '66.666667%' },
      animation: {
        'check-in': 'ui-check-in var(--duration-base) var(--ease-out) both',
      },
      keyframes: {
        'ui-check-in': {
          from: { opacity: '0', transform: 'scale(0.6)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
      },
    },
  },
  plugins: [
    // Варіанти й утиліти, які у v4 вбудовані.
    plugin(({ addVariant, addUtilities, matchUtilities }) => {
      addVariant('pointer-coarse', '@media (pointer: coarse)')
      addVariant('pointer-fine', '@media (pointer: fine)')
      addVariant('not-disabled', '&:not(:disabled)')
      addVariant('not-aria-disabled', '&:not([aria-disabled="true"])')
      addVariant('@3xs', '@container (width >= 16rem)')
      addVariant('@2xs', '@container (width >= 18rem)')
      addVariant('@xl', '@container (width >= 36rem)')
      addVariant('@max-xl', '@container (width < 36rem)')
      matchUtilities(
        { '@container': (value) => ({ 'container-type': value }) },
        { values: { DEFAULT: 'inline-size' } },
      )
      addUtilities({ '.wrap-anywhere': { 'overflow-wrap': 'anywhere' } })
    }),
  ],
}
```

`pointer-coarse` — саме через `addVariant`, а не в `screens`: екран, заданий
об'єктом (`{ raw: … }`), вимикає на v3 усі варіанти `max-*`, а `max-md:` у
компонентах є.

Назви класів кольорів, радіусів і тіней після цього однакові в обох версіях.
Повноту переліку кольорів стереже `check:docs`: токен, доданий у `theme.css`
і забутий тут, на v3 мовчки не дав би жодного класу.

## Що на v3 треба замінити

Компоненти написані під Tailwind v4 і подекуди беруть його синтаксис. На v3
такий клас не дає помилки — він просто не генерується. Частину закриває конфіг
вище, решту після копіювання міняють у самому файлі:

| У компоненті (v4) | На v3 |
|---|---|
| `duration-(--duration-base)` | `duration-[var(--duration-base)]` |
| `transition-[scale]`, `transition-[translate]`, `transition-[rotate]` | додати до переліку `transform`: на v3 рух задає саме він |
| `max-w-2xl!` | `!max-w-2xl` — знак оклику спереду |
| `@utility scrollbar-thin` | клас у `@layer utilities` |
| `@custom-variant dark` | `darkMode: 'class'` |

Новий клас v4 в компоненті повз цю сторінку не пройде: `tailwind-v3.test.ts`
звіряє з нею кожен.
