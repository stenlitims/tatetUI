<script setup lang="ts">
import { computed, defineAsyncComponent, ref, shallowRef, watch } from 'vue'
import UiCopyButton from '~/components/ui/UiCopyButton.vue'

const props = withDefaults(
  defineProps<{
    /** kebab-basename демо-файла: app/demos/button/ButtonBasic.vue → "button-basic" */
    name: string
    /** Мінімальна висота сцени. Задається для демо, що ростуть — дропдаунів, меню. */
    stage?: string
    /** Прибирає рамку сцени — для демо, які самі малюють картку. */
    bare?: boolean
  }>(),
  { stage: 'min-h-40' },
)

const { components, sources, highlights } = useDemoRegistry()

const loader = components[props.name]

// Падаємо на збірці, а не мовчки малюємо порожню сцену: перейменований
// демо-файл інакше дав би порожню коробку в проді, і ніхто б не помітив.
if (!loader) {
  throw createError({
    statusCode: 500,
    fatal: true,
    statusMessage: `Демо "${props.name}" не знайдено в app/demos/**`,
  })
}

// defineAsyncComponent усередині Suspense-межі, яку дає NuxtPage,
// резолвиться і на сервері — тож у прередереному HTML демо вже присутнє.
const Demo = computed(() => defineAsyncComponent(loader))

const tab = ref<'preview' | 'code'>('preview')
const raw = shallowRef('')
const html = shallowRef('')
const failed = ref(false)

// Чанки ?raw і ?raw&shiki — лише для тих, хто дивиться код. Просимо їх уже
// від наведення чи фокуса на «Код»: до кліку вони зазвичай встигають приїхати.
async function loadCode() {
  if (html.value) return
  failed.value = false
  try {
    const [source, highlighted] = await Promise.all([
      sources[props.name]!(),
      highlights[props.name]!(),
    ])
    raw.value = source
    html.value = highlighted
  } catch {
    // Сторінку відкрили до викладки нової версії — старих чанків уже немає.
    failed.value = true
  }
}

watch(tab, (value) => {
  if (value === 'code') void loadCode()
})

function tabClass(value: 'preview' | 'code') {
  return [
    'relative h-12 px-3 text-sm font-medium transition-colors md:h-9',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    tab.value === value
      ? 'text-ink after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:bg-accent'
      : 'text-muted hover:text-ink',
  ]
}
</script>

<template>
  <!-- overflow-clip, а не hidden: у демо є липкі шапки й панелі, і з hidden
       вони липли б до цієї рамки, а не до екрана. -->
  <div class="my-6 overflow-clip rounded-card border border-line bg-card">
    <div class="flex items-center border-b border-line px-2">
      <div role="group" aria-label="Приклад або його код" class="flex items-center gap-1">
        <button type="button" :aria-pressed="tab === 'preview'" :class="tabClass('preview')" @click="tab = 'preview'">
          Приклад
        </button>
        <button
          type="button"
          :aria-pressed="tab === 'code'"
          :class="tabClass('code')"
          @pointerenter="loadCode"
          @focus="loadCode"
          @click="tab = 'code'"
        >
          Код
        </button>
      </div>

      <UiCopyButton v-if="tab === 'code' && raw" class="ml-auto" :text="raw" label="Копіювати" />
    </div>

    <!-- data-demo виключає сцену з правил docs-prose, а leading-normal
         скидає її успадкований міжрядковий інтервал 1.7: компонент має
         виглядати тут так само, як у проєкті, куди його скопіюють. -->
    <div
      v-show="tab === 'preview'"
      data-demo
      class="flex flex-wrap items-center justify-center gap-4 px-4 py-8 leading-normal sm:p-8"
      :class="[stage, bare ? '' : 'preview-stage bg-main']"
    >
      <component :is="Demo" />
    </div>

    <div
      v-show="tab === 'code'"
      role="region"
      aria-label="Код прикладу"
      tabindex="0"
      class="preview-code max-h-[28rem] overflow-auto scrollbar-thin focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <!-- HTML згенеровано Shiki в Node на етапі збірки; джерело — той самий
           .vue-файл, який рендериться у вкладці «Приклад». -->
      <div v-if="html" v-html="html" />
      <p v-else-if="failed" class="p-4 text-sm text-danger">Не вдалося завантажити код. Оновіть сторінку.</p>
      <p v-else class="p-4 text-sm text-muted">Завантаження…</p>
    </div>
  </div>
</template>

<!--
  Блок НЕ scoped навмисно.

  v-html вставляє вузли без data-v-атрибута, тож у scoped-стилях до них
  можна дістатись лише через :deep(). Але `:global(.dark) … :deep(…)` —
  тобто :global як ПРЕФІКС селектора, який далі містить :deep — компілятор
  Vue мовчки викидає: у зібраному CSS лишається саме світле правило, і
  підсвітка в темній темі назавжди застигає світлою. Перевірено на зібраній
  сторінці: у styleSheets був лише варіант з --shiki-light.

  Область дії тримає сам клас .preview-code.
-->
<style>
/*
  Сцена демо — точкова сітка на тлі сторінки. Компонент на ній читається
  як об'єкт на поверхні, а не як частина тексту документа, і межі
  прозорих елементів (ghost-кнопки, розділювачі) стає видно.
*/
.preview-stage {
  background-image: radial-gradient(
    color-mix(in oklab, var(--ink) 10%, transparent) 1px,
    transparent 1px
  );
  background-size: 16px 16px;
}

/*
  Плагін віддає підсвітку з defaultColor: false — кольори лежать в
  інлайнових --shiki-light / --shiki-dark на кожному span, а тему
  перемикає клас .dark на <html>. Без другої копії HTML і без повторного
  рендеру.
*/
.preview-code .shiki {
  margin: 0;
  padding: 1rem 1.15rem;
  background-color: var(--bg-subtle);
  font-family: ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, monospace;
  font-size: 0.85rem;
  line-height: 1.6;
  tab-size: 2;
}

.preview-code .shiki,
.preview-code .shiki span {
  color: var(--shiki-light);
}

.dark .preview-code .shiki,
.dark .preview-code .shiki span {
  color: var(--shiki-dark);
}

/*
  Гасимо тло на КОЖНОМУ span — інакше рядки коду стають смужками.

  Механіка рівно така. @nuxt/content додає на сторінку глобальні правила
  для СВОЇХ блоків: `html.dark .shiki span { background: var(--shiki-dark-bg) }`.
  Наш плагін віддає розмітку з тим самим класом `shiki`, тож правило
  чіпляється й до неї — але саме по собі воно нешкідливе: у блоків Content
  ця змінна не визначена, і властивість лишається порожньою.

  Ламає все те, що Shiki кладе `--shiki-dark-bg` ІНЛАЙНОМ на наш `<pre>`.
  Змінна успадковується в кожен вкладений span, глобальне правило її
  підхоплює, і кожен `span.line` (а ми робимо їх display:block) дістає
  власне тло #24292e поверх тла самого `pre`. Візуально — десяток окремих
  коробок замість суцільного блоку, з видимим інтерлін'яжем у проміжках.

  Тло має задавати лише `pre`.
*/
.preview-code .shiki span,
.dark .preview-code .shiki span {
  background: transparent;
}

/*
  Рядок = блок. Оголошуємо самі, а не покладаємось на глобальне
  `pre code .line { display: block }` від @nuxt/content: воно є лише тому,
  що Content малює власні блоки коду, і зникне разом із ним.

  min-height обов'язковий: порожній рядок вихідного коду не має вмісту,
  тож його блок мав би нульову висоту і порожні рядки просто зникали б.
*/
.preview-code .shiki .line {
  display: block;
  min-height: 1.6em;
}
</style>
