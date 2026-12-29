<script setup lang="ts">
import { uiText } from '~/composables/useUiText'
import { computed, nextTick, onBeforeUnmount, ref, useAttrs, useId, watch } from 'vue'
import { useLazyTeleport } from '~/composables/useLazyTeleport'
import { createTextMatcher, isCaretKey, isImeKey, normalizeSearch } from '~/utils/listSearch'
import { dropdownPanelStyle, listenViewportChanges, observePanelSize } from '~/utils/overlayPosition'
import { createPointerMoved } from '~/utils/pointerMoved'
import {
  dropdownEmptyClass,
  dropdownPanelClass,
  dropdownTransitionProps,
  errorTextClass,
  fieldShellClass,
  fieldTextSizes,
  helperTextClass,
  itemClass,
  labelClass,
  requiredProxyClass,
  splitFieldAttrs,
  touchTargetClass,
  type FieldSize,
} from '~/utils/uiFieldStyles'

// class/style — на обгортку, решта атрибутів — на поле вводу міток.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** Мітки. Використовуйте через `v-model`. */
    modelValue: string[]
    /**
     * Підказки для панелі. Порожньо — панелі немає взагалі, лишається
     * чистий вільний ввід. Набране, що збігається з підказкою без огляду на
     * регістр, додається в її написанні.
     */
    suggestions?: string[]
    /**
     * Максимальна кількість міток. Досягнувши межі, поле стає лише для
     * читання: нове не додається, але Backspace і далі прибирає мітки.
     */
    max?: number
    /**
     * Максимальна довжина однієї мітки. Задовга лишається в полі — її
     * скорочують, а не набирають знову.
     */
    maxLength?: number
    /**
     * Символи, що завершують мітку і ділять вставлений текст. Enter
     * завершує мітку завжди й у цей список не входить.
     */
    delimiters?: string[]
    /** Дозволити однакові мітки. Типово дублікат відхиляється через `reject`. */
    allowDuplicates?: boolean
    /**
     * Нормалізація перед додаванням — обрізання, нижній регістр, зняття «#».
     * Порожній результат скасовує додавання.
     */
    normalize?: (raw: string) => string
    /** Додавати недописану мітку при втраті фокуса. */
    addOnBlur?: boolean
    /** Висота поля й розмір міток. На мобільному кожен розмір вищий за десктопний. */
    size?: 'sm' | 'md' | 'lg'
    /** Текст помилки. Стан помилки вмикає САМА наявність тексту. */
    error?: string
    /** Підказка під полем. Ховається, коли показано помилку. */
    hint?: string
    label?: string
    placeholder?: string
    disabled?: boolean
    required?: boolean
    id?: string
    name?: string
  }>(),
  {
    suggestions: () => [],
    delimiters: () => [',', ';'],
    allowDuplicates: false,
    addOnBlur: true,
    size: 'md',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
  add: [tag: string]
  remove: [tag: string, index: number]
  reject: [tag: string, reason: 'duplicate' | 'max' | 'length' | 'empty']
}>()

defineSlots<{
  /** Власний рендер мітки. `remove` прибирає саме цю мітку. */
  tag?: (props: { tag: string; index: number; remove: () => void }) => unknown
  /** Власний рендер підказки в панелі. */
  suggestion?: (props: { suggestion: string; highlighted: boolean }) => unknown
  /** Показується, коли під запит немає підказок. */
  empty?: () => unknown
}>()

const attrs = useAttrs()
const fieldAttrs = computed(() => splitFieldAttrs(attrs))

const generatedId = useId()
const inputId = computed(() => props.id || `${generatedId}-tags`)
const listboxId = `${generatedId}-suggestions`
const hintId = computed(() => (props.hint && !props.error ? `${inputId.value}-hint` : undefined))
const errorId = computed(() => (props.error ? `${inputId.value}-error` : undefined))
// Рівно один опис.
const describedBy = computed(() => errorId.value ?? hintId.value)

const hasError = computed(() => !!props.error)
const fieldEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)
const panelEl = ref<HTMLElement | null>(null)

// Форма до завантаження запису нерідко віддає null замість порожнього масиву.
const tags = computed(() => props.modelValue ?? [])

const query = ref('')
const isOpen = ref(false)
const pointerMoved = createPointerMoved()
const announcement = ref('')

/*
 * Backspace на порожньому полі не видаляє одразу.
 *
 * Перше натискання лише «зводить» останню мітку — вона отримує видимий
 * стан «зараз зникне». Друге видаляє. Без цього кроку один зайвий Backspace
 * під час швидкого набору мовчки з'їдає мітку, і помітно це вже після
 * збереження форми.
 */
const armedForRemoval = ref(false)

const isFull = computed(() => typeof props.max === 'number' && tags.value.length >= props.max)

const filteredSuggestions = computed(() => {
  if (!props.suggestions.length) return []
  const matches = createTextMatcher(query.value)
  return props.suggestions
    .filter((item) => (props.allowDuplicates || !tags.value.includes(item)) && matches(item))
    .slice(0, 20)
})

const showPanel = computed(
  () => isOpen.value && !props.disabled && !!props.suggestions.length && !isFull.value,
)
const teleportReady = useLazyTeleport(
  () => showPanel.value,
  () => {
    isOpen.value = false
  },
)

/*
 * Підсвічена підказка. Спершу жодної: ввід вільний, і Enter додає саме
 * набране, а підказку — лише коли її обрали стрілками чи курсором. Поки
 * підсвічувалася перша, «роздріб» перетворювався на «Роздрібна торгівля», а
 * Enter у порожньому полі додавав мітку, якої ніхто не обирав.
 */
const activeSuggestion = ref<string | null>(null)
const highlighted = computed(() =>
  showPanel.value ? filteredSuggestions.value.findIndex((item) => item === activeSuggestion.value) : -1,
)

/** Набране в написанні підказки: «логістика» поруч із «Логістика» — та сама мітка двічі. */
const suggestionByText = computed(() => new Map(props.suggestions.map((item) => [normalizeSearch(item), item])))
function toSuggestion(raw: string): string {
  const text = raw.trim()
  return props.suggestions.includes(text) ? text : (suggestionByText.value.get(normalizeSearch(text)) ?? raw)
}

function normalize(raw: string): string {
  const trimmed = props.normalize ? props.normalize(raw) : raw.trim()
  return trimmed
}

/**
 * Додає ПАКЕТ міток за одне оновлення моделі.
 *
 * Вставка «a, b, a, c» у поле, де вже є «a», з max=3 має додати «b»,
 * спинитись на межі й повідомити про це ОДИН раз. Логіка «на кожне
 * натискання» тут не годиться: вона дала б чотири події і напівзастосований
 * масив.
 *
 * Повертає задовгі мітки: вони мають лишитися в полі.
 */
function commit(rawList: string[]): string[] {
  const next = [...tags.value]
  const tooLong: string[] = []
  let added = 0
  let rejectedMax: string | null = null

  for (const raw of rawList) {
    const tag = normalize(toSuggestion(raw))
    if (!tag) {
      if (raw.trim()) emit('reject', raw, 'empty')
      continue
    }
    if (typeof props.maxLength === 'number' && tag.length > props.maxLength) {
      emit('reject', tag, 'length')
      tooLong.push(raw.trim())
      continue
    }
    if (!props.allowDuplicates && next.includes(tag)) {
      emit('reject', tag, 'duplicate')
      continue
    }
    if (typeof props.max === 'number' && next.length >= props.max) {
      rejectedMax = tag
      break
    }
    next.push(tag)
    emit('add', tag)
    added += 1
  }

  if (rejectedMax !== null) emit('reject', rejectedMax, 'max')
  if (added) emit('update:modelValue', next)

  /*
   * Межу теж озвучуємо: на ній поле стає readonly, і без пояснення
   * скрінрідер-користувач чує лише, що набір раптом перестав працювати.
   */
  if (added || rejectedMax !== null) {
    const parts: string[] = []
    if (added) parts.push(added === 1 ? uiText('Додано {tag}', { tag: next.at(-1) }) : uiText('Додано міток: {count}', { count: added }))
    if (typeof props.max === 'number' && next.length >= props.max) parts.push(uiText('досягнуто межі в {max}', { max: props.max }))
    announcement.value = parts.join(', ')
  }
  // На межі поле readonly: виправити в ньому вже нічого не вийде.
  return typeof props.max === 'number' && next.length >= props.max ? [] : tooLong
}

function removeAt(index: number) {
  const tag = tags.value[index]
  if (tag === undefined) return
  const focused = !!tagItems()[index]?.contains(document.activeElement)
  emit('update:modelValue', tags.value.filter((_, position) => position !== index))
  emit('remove', tag, index)
  announcement.value = uiText('Видалено {tag}', { tag })
  armedForRemoval.value = false
  if (focused) void nextTick(() => focusNear(index))
}

const tagItems = () => [...(fieldEl.value?.querySelectorAll('li') ?? [])]

/**
 * Фокус із кнопки, що зникла разом із міткою, — на сусідню. Інакше він падав у
 * <body>, і прибрати з клавіатури кілька міток поспіль було неможливо.
 */
function focusNear(index: number) {
  const items = tagItems()
  const neighbour = items[Math.min(index, items.length - 1)]?.querySelector('button')
  ;(neighbour ?? inputEl.value)?.focus()
}

function pick(suggestion: string) {
  commit([suggestion])
  query.value = ''
  activeSuggestion.value = null
}

function moveHighlight(step: 1 | -1) {
  const list = filteredSuggestions.value
  if (!list.length) return
  // Доки нічого не підсвічено: вниз — на першу підказку, вгору — на останню.
  const from = step === 1 ? highlighted.value : Math.max(highlighted.value, 0)
  activeSuggestion.value = list[(from + step + list.length) % list.length]!
  void nextTick(() => {
    document.getElementById(`${listboxId}-${highlighted.value}`)?.scrollIntoView?.({ block: 'nearest' })
  })
}

function splitRaw(raw: string): string[] {
  if (!props.delimiters.length) return [raw]
  const pattern = new RegExp(`[${props.delimiters.map((d) => `\\${d}`).join('')}]`)
  return raw.split(pattern)
}

/** Додає мітки й лишає в полі те, що додати не вийшло: задовге й недописане. */
function commitText(parts: string[], tail = '') {
  const tooLong = commit(parts)
  query.value = tooLong.length
    ? [...tooLong, tail.trim()].filter(Boolean).join(`${props.delimiters[0] ?? ''} `)
    : tail
}

function commitQuery() {
  if (query.value.trim()) commitText(splitRaw(query.value))
}

function onInput(event: Event) {
  const input = event.target as HTMLInputElement
  armedForRemoval.value = false
  // Щойно введений роздільник завершує мітку одразу. Саме новий: у полі можуть
  // стояти кілька задовгих міток, і поки їх скорочують по літері, додавати чи
  // відхиляти їх зарано.
  const parts = splitRaw(input.value)
  if (parts.length > splitRaw(query.value).length) {
    const tail = parts.pop() ?? ''
    commitText(parts, tail)
    input.value = query.value
  } else {
    query.value = input.value
  }
  isOpen.value = true
  activeSuggestion.value = null
}

function onPaste(event: ClipboardEvent) {
  const text = event.clipboardData?.getData('text') ?? ''
  // Стовпчик із таблиці чи список рядків — теж пакет, хоч би які були
  // delimiters: однорядкове поле склеїло б їх в одну мітку.
  if (!/[\r\n\t]/.test(text) && !props.delimiters.some((delimiter) => text.includes(delimiter))) return
  event.preventDefault()
  // Вставка стає туди, де каретка: «клі|» і «єнт, партнер» — це дві мітки, а
  // не «єнт» із загубленим початком.
  const input = event.target as HTMLInputElement
  const start = input.selectionStart ?? query.value.length
  const end = input.selectionEnd ?? start
  const joined = query.value.slice(0, start) + text + query.value.slice(end)
  commitText(joined.split(/[\r\n\t]+/).flatMap(splitRaw))
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Backspace' && !query.value) {
    // Затиснутий Backspace стирає текст і мусить на ньому спинитися, а не
    // з'їсти слідом усі мітки.
    if (event.repeat || !tags.value.length) return
    event.preventDefault()
    if (armedForRemoval.value) removeAt(tags.value.length - 1)
    else armedForRemoval.value = true
    return
  }
  if (isImeKey(event)) return

  if (event.key === 'Enter') {
    event.preventDefault()
    const suggestion = filteredSuggestions.value[highlighted.value]
    if (suggestion) pick(suggestion)
    else commitQuery()
    return
  }

  armedForRemoval.value = false
  if (isCaretKey(event)) return

  if (event.key === 'ArrowDown' && showPanel.value) {
    event.preventDefault()
    moveHighlight(1)
  } else if (event.key === 'ArrowUp' && showPanel.value) {
    event.preventDefault()
    moveHighlight(-1)
  } else if (event.key === 'Escape' && showPanel.value) {
    // Лише коли є що закривати: без підказок перший Escape просто губився, і
    // модалку навколо закривав аж другий.
    event.stopPropagation()
    isOpen.value = false
  }
}

function onBlur() {
  if (props.addOnBlur) commitQuery()
  armedForRemoval.value = false
  isOpen.value = false
}

/* ------------------------------------------------------------------ */
/*  Позиція панелі                                                    */
/* ------------------------------------------------------------------ */

const panelStyle = ref<Record<string, string>>({})

function updatePosition() {
  const anchor = fieldEl.value
  if (!anchor || typeof window === 'undefined') return
  panelStyle.value = dropdownPanelStyle(anchor, panelEl.value)
}

/*
 * Поле РОСТЕ: мітки переносяться на новий рядок, і висота тригера
 * змінюється, поки панель відкрита. Слухати лише scroll і resize вікна
 * недостатньо — панель відклеїлася б від поля тієї ж миті, коли мітка
 * перейшла на наступний рядок. Панель теж міняє висоту на кожен символ
 * запиту, а visualViewport повідомляє про клавіатуру, що виїхала.
 */
let stopFieldSize: (() => void) | null = null
let stopViewport: (() => void) | null = null
let stopPanelSize: (() => void) | null = null

function detachReposition() {
  stopFieldSize?.()
  stopFieldSize = null
  stopViewport?.()
  stopViewport = null
  stopPanelSize?.()
  stopPanelSize = null
}

watch(showPanel, async (open) => {
  if (!open) return detachReposition()
  await nextTick()
  // Встигли закрити, поки панель малювалася, — підписуватись нема на що.
  if (!showPanel.value) return
  updatePosition()
  stopViewport ??= listenViewportChanges(updatePosition)
  stopFieldSize ??= observePanelSize(fieldEl.value, updatePosition)
})

watch(panelEl, (panel) => {
  stopPanelSize?.()
  stopPanelSize = panel ? observePanelSize(panel, updatePosition) : null
})

onBeforeUnmount(detachReposition)

/*
 * Розміри складеного поля: мінімальна висота обгортки — як у fieldClass
 * (45px на телефоні, md: — десктопні), шрифт інпута — 16px на телефоні
 * (інакше iOS зумує), мітки — дрібніші за текст поля.
 */
const TAG_FIELD_SIZES: Record<FieldSize, { shell: string; input: string; chip: string }> = {
  sm: { shell: 'min-h-12 gap-1 px-1.5 py-1 md:min-h-8', input: `py-0.5 ${fieldTextSizes.sm}`, chip: 'px-1.5 py-0.5 text-xs' },
  md: { shell: 'min-h-12 gap-1.5 px-2 py-1.5 md:min-h-9', input: `py-1 ${fieldTextSizes.md}`, chip: 'px-2 py-1 text-xs' },
  lg: { shell: 'min-h-13 gap-1.5 px-2.5 py-2 md:min-h-10', input: `py-1 ${fieldTextSizes.lg}`, chip: 'px-2.5 py-1 text-sm' },
}

/*
 * Поле стоїть у рядку з мітками, доки вільно хоча б 5rem, і переходить на
 * власний рядок аж тоді, коли набраному тексту стало тісно. Поки воно вимагало
 * більшого, на телефоні дві-три короткі мітки лишали під собою порожній рядок.
 */
const inputStyle = computed(() =>
  query.value ? { minWidth: `min(100%, max(5rem, ${query.value.length + 1}ch))` } : undefined,
)

const fieldWrapperClass = computed(() => [
  'relative flex flex-wrap items-center',
  TAG_FIELD_SIZES[props.size].shell,
  fieldShellClass({ error: hasError.value, disabled: props.disabled }),
])

defineExpose({
  /** Ставить фокус на поле вводу. */
  focus: () => inputEl.value?.focus(),
  /** Прибирає всі мітки одним оновленням моделі. */
  clear: () => {
    if (tags.value.length) emit('update:modelValue', [])
  },
})
</script>

<template>
  <div v-bind="fieldAttrs.root">
    <label v-if="label" :for="inputId" :class="labelClass">
      {{ label }}
      <span v-if="required" class="text-danger" aria-hidden="true">*</span>
    </label>

    <div ref="fieldEl" :class="fieldWrapperClass" @click="inputEl?.focus()">
      <!--
        Мітки — це список уже ухвалених значень, а НЕ вибір зі списку, тож
        role="listbox" тут був би неправдою. До того ж кожна мітка містить
        кнопку видалення, а role="option" забороняє інтерактивних нащадків:
        кнопка стала б недосяжною в режимі читання.
      -->
      <ul v-if="tags.length" class="contents">
        <li v-for="(tag, index) in tags" :key="`${tag}-${index}`" class="contents">
          <slot name="tag" :tag="tag" :index="index" :remove="() => removeAt(index)">
            <span
              class="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border font-medium transition-colors"
              :class="[
                TAG_FIELD_SIZES[size].chip,
                armedForRemoval && index === tags.length - 1
                  ? 'border-danger-line bg-danger-bg text-danger'
                  : 'border-line bg-subtle text-ink',
              ]"
            >
              <span class="min-w-0 truncate" :title="tag">{{ tag }}</span>
              <button
                type="button"
                :class="[
                  'relative -mr-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-danger-bg hover:text-danger focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  touchTargetClass,
                ]"
                :aria-label="uiText('Видалити {tag}', { tag })"
                :disabled="disabled"
                @click.stop="removeAt(index)"
              >
                <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
                </svg>
              </button>
            </span>
          </slot>
        </li>
      </ul>

      <!--
        На межі max поле стає readonly, а не disabled: disabled викидав фокус
        просто з-під пальців (і клавіатура втрачала місце), а Backspace для
        видалення мітки переставав працювати. v-bind останнім — атрибут
        споживача перемагає, як у звичайному fallthrough.
      -->
      <input
        :id="inputId"
        ref="inputEl"
        type="text"
        role="combobox"
        :value="query"
        :placeholder="tags.length ? '' : placeholder"
        :disabled="disabled"
        :readonly="isFull"
        :aria-expanded="showPanel"
        :aria-controls="showPanel ? listboxId : undefined"
        aria-autocomplete="list"
        :aria-activedescendant="highlighted >= 0 ? `${listboxId}-${highlighted}` : undefined"
        :aria-required="required || undefined"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy"
        class="min-w-20 flex-1 bg-transparent text-ink outline-none placeholder:text-muted focus-visible:ring-0"
        :class="TAG_FIELD_SIZES[size].input"
        :style="inputStyle"
        v-bind="fieldAttrs.control"
        @input="onInput"
        @paste="onPaste"
        @keydown="onKeydown"
        @focus="isOpen = true"
        @blur="onBlur"
      >

      <!-- Нативна перевірка `required` — див. requiredProxyClass. -->
      <input
        v-if="required && !disabled && !tags.length"
        :class="requiredProxyClass"
        tabindex="-1"
        aria-hidden="true"
        required
        value=""
        @focus="inputEl?.focus()"
      >
    </div>

    <!-- Форма отримує МІТКИ, по інпуту на кожну — як у UiMultiSelect. Раніше
         name стояв на полі вводу, і сабміт віддавав недописаний текст. -->
    <template v-if="name">
      <input
        v-for="(tag, index) in tags"
        :key="`${tag}-${index}`"
        type="hidden"
        :name="name"
        :disabled="disabled"
        :value="tag"
      >
    </template>

    <Teleport to="body" :disabled="!teleportReady">
      <Transition v-bind="dropdownTransitionProps">
        <ul
          v-if="showPanel"
          :id="listboxId"
          ref="panelEl"
          role="listbox"
          :aria-label="label || uiText('Підказки')"
          :class="[dropdownPanelClass, 'py-1']"
          :style="panelStyle"
          @mousedown.prevent
        >
          <li
            v-for="(suggestion, index) in filteredSuggestions"
            :id="`${listboxId}-${index}`"
            :key="suggestion"
            role="option"
            :aria-selected="index === highlighted"
            :class="itemClass(size, index === highlighted)"
            @click="pick(suggestion)"
            @pointermove="pointerMoved($event) && (activeSuggestion = suggestion)"
          >
            <slot name="suggestion" :suggestion="suggestion" :highlighted="index === highlighted">
              {{ suggestion }}
            </slot>
          </li>
          <li v-if="!filteredSuggestions.length" :class="dropdownEmptyClass">
            <slot name="empty">{{ uiText('Нічого не знайдено') }}</slot>
          </li>
        </ul>
      </Transition>
    </Teleport>

    <p v-if="error" :id="errorId" :class="errorTextClass" role="alert">{{ error }}</p>
    <p v-else-if="hint" :id="hintId" :class="helperTextClass">{{ hint }}</p>

    <!-- Додавання й видалення інакше нечутні: фокус лишається в полі, і
         зміна списку міток для скрінрідера не відбувається взагалі. -->
    <p class="sr-only" role="status" aria-live="polite">{{ announcement }}</p>
  </div>
</template>
