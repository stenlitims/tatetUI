<script setup lang="ts">
import { uiText } from '~/composables/useUiText'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onBeforeUpdate,
  onMounted,
  ref,
  shallowRef,
  useAttrs,
  useId,
  watch,
} from 'vue'
import { useLazyTeleport } from '~/composables/useLazyTeleport'
import { useListHighlight } from '~/composables/useListHighlight'
import UiDrawer from './UiDrawer.vue'
import { createTextMatcher, isCaretKey, isImeKey, normalizeSearch } from '~/utils/listSearch'
import { dropdownPanelStyle, listenViewportChanges, observePanelSize } from '~/utils/overlayPosition'
import { createPointerMoved } from '~/utils/pointerMoved'
import {
  revealSheetItem,
  SHEET_SEARCH_MIN_OPTIONS,
  sheetEmptyClass,
  sheetItemClass,
  sheetItemHighlighted,
  sheetListClass,
  sheetSearchBarClass,
  sheetSearchInputClass,
  sheetTitleFor,
  watchSelectSheet,
} from '~/utils/selectSheet'
import {
  clearButtonClass,
  dropdownEmptyClass,
  dropdownPanelClass,
  dropdownTransitionProps,
  errorTextClass,
  fieldClass,
  helperTextClass,
  itemClass,
  itemSelected,
  labelClass,
  requiredProxyClass,
  splitFieldAttrs,
} from '~/utils/uiFieldStyles'

// class/style — на обгортку, решта атрибутів — на поле-комбобокс.
defineOptions({ inheritAttrs: false })

export interface SelectOption {
  value: string | number
  label: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    /** Обране значення. Використовуйте через `v-model`. */
    modelValue?: string | number | null
    /**
     * Варіанти вибору. Фільтрація за введеним текстом відбувається
     * локально, доки її не вимкне `serverSearch`.
     */
    options: SelectOption[]
    label?: string
    placeholder?: string
    /** Висота поля. На мобільному кожен розмір вищий за десктопний. */
    size?: 'sm' | 'md' | 'lg'
    disabled?: boolean
    required?: boolean
    /** Показує індикатор замість списку — для серверного пошуку. */
    loading?: boolean
    /**
     * Шукає сервер: список показує `options` як є, без локального фільтра, а
     * набраний текст приходить у події `search`.
     */
    serverSearch?: boolean
    /** Текст помилки. Його наявність вмикає стан помилки. */
    error?: string
    /** Підказка під полем. Ховається, коли показано помилку. */
    hint?: string
    /** Дозволяє скинути вибір хрестиком. */
    clearable?: boolean
    /**
     * Дозволяє звужувати список набором тексту. Без фільтра поле поводиться
     * як нативний `<select>`: Enter і пробіл відкривають список, а набрані
     * літери підсвічують пункт, що з них починається.
     */
    filterable?: boolean
    /** Стабільний DOM id. `name` використовується лише для форми. */
    id?: string
    name?: string
    /**
     * На вузькому екрані (до 768px) список відкривається нижнім sheet'ом на
     * всю ширину замість випадайки під полем. Вимикайте лише там, де sheet
     * недоречний: поле в щільному рядку таблиці чи в іншому sheet'і, що
     * вже займає екран.
     */
    mobileSheet?: boolean
  }>(),
  { size: 'md', filterable: true, mobileSheet: true },
)

const emit = defineEmits<{
  'update:modelValue': [value: string | number | null]
  /** Введений текст пошуку. Підключайте для серверної фільтрації. */
  search: [query: string]
}>()

defineSlots<{
  /** Власний рендер пункту списку. */
  option?: (props: { option: SelectOption; highlighted: boolean; selected: boolean }) => unknown
}>()

const attrs = useAttrs()
const fieldAttrs = computed(() => splitFieldAttrs(attrs))

const generatedId = useId()
const inputId = computed(() => props.id ?? `${generatedId}-select`)
const listboxId = `${generatedId}-listbox`
const errorId = `${generatedId}-error`
const hintId = `${generatedId}-hint`
const optionId = (index: number) => `${generatedId}-option-${index}`

const rootEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)
const dropdownEl = ref<HTMLElement | null>(null)
const optionEls = ref<(HTMLElement | null)[]>([])

const isOpen = ref(false)
const query = ref('')
const isTyping = ref(false)
// Teleport — з першим відкриттям, без повторного рендеру після монтування.
const teleportReady = useLazyTeleport(() => isOpen.value, close)
const pointerMoved = createPointerMoved()

/*
 * Sheet-режим (вузький екран). Поле в ньому — кнопка без клавіатури, а
 * пошук живе в самому sheet'і з власним запитом: поле під фоном і далі
 * показує назву обраного, а не недописаний фільтр.
 */
const narrowScreen = shallowRef(false)
const sheetMode = computed(() => props.mobileSheet && narrowScreen.value)
const sheetQuery = ref('')
// Заголовок sheet'а, а у випадайці — назва списку для скрінрідера.
const listTitle = ref('')
// Підсвітку пункту показуємо лише після стрілок: на дотику вона виглядала
// б як другий «обраний» рядок.
const sheetKeyboard = ref(false)
const showSheetSearch = computed(
  () =>
    props.filterable && (props.serverSearch || props.options.length > SHEET_SEARCH_MIN_OPTIONS),
)
/*
 * Останній запит, відданий споживачу. Сервер звузив `options` під нього, а
 * поле після закриття знову показує назву обраного: без скидання список
 * відкривався б на залишках пошуку, якого вже не видно.
 */
let lastSearch = ''

const hasError = computed(() => !!props.error)

/*
 * Пункти, що вже були обрані. Після пошуку на сервері обраного серед `options`
 * може не бути: значення лишалося, а поле порожніло й ховало хрестик. Не лише
 * останній: якщо батько не прийняв нового вибору, потрібна назва попереднього.
 */
const remembered = new Map<string | number, SelectOption>()
const selectedOption = computed(() => {
  const value = props.modelValue
  if (value === null || value === undefined) return null
  return props.options.find((option) => option.value === value) ?? remembered.get(value) ?? null
})
watch(
  selectedOption,
  (option) => {
    if (option) remembered.set(option.value, option)
  },
  { immediate: true },
)

// Порожній рядок — вибір лише тоді, коли такий пункт справді є («Усі міста»).
const hasValue = computed(() => !!selectedOption.value || (props.modelValue ?? '') !== '')
const showClear = computed(() => props.clearable && hasValue.value && !props.disabled)

const filteredOptions = computed(() => {
  if (!props.filterable || props.serverSearch) return props.options
  // Поки користувач не почав набирати, показуємо ВЕСЬ список. Інакше після
  // відкриття видно лише один пункт — той, що вже обраний і чия назва
  // стоїть у полі як текст фільтра.
  const text = sheetMode.value ? sheetQuery.value : isTyping.value ? query.value : ''
  if (!text) return props.options
  const matches = createTextMatcher(text)
  return props.options.filter((option) => matches(option.label))
})

// Рядки на екрані. Під час завантаження їх немає — і Enter не має чого
// обрати: інакше він брав пункт попереднього запиту, якого вже не видно.
const visibleOptions = computed(() => (props.loading ? [] : filteredOptions.value))

const {
  active: activeValue,
  index: highlightedIndex,
  edge,
  next: nextIndex,
  highlight,
} = useListHighlight(() => (isOpen.value ? visibleOptions.value : []))

const describedBy = computed(() => {
  if (hasError.value) return errorId
  if (props.hint) return hintId
  return undefined
})

const inputClasses = computed(() =>
  fieldClass(props.size, {
    error: hasError.value,
    disabled: props.disabled,
    // Очищення додає другу іконку праворуч — місця треба вдвічі більше.
    padRight: showClear.value ? 'pr-14' : 'pr-9',
    // text-ellipsis: довга назва обраного пункту (пристрій, компанія) обрізається
    // «…», а не рубається посеред літери; під час набору фільтра не діє.
    extra: 'cursor-default text-ellipsis',
  }),
)

/* ---------------------------------------------------------------- */
/*  Позиціонування телепортованої панелі                            */
/* ---------------------------------------------------------------- */

const panelStyle = ref<Record<string, string>>({})

/**
 * Рахуємо позицію самі, без @floating-ui і без VueUse: компонент має
 * копіюватись у чужий проєкт без жодної нової залежності.
 */
function updatePosition() {
  const anchor = inputEl.value
  if (!anchor) return
  panelStyle.value = dropdownPanelStyle(anchor, dropdownEl.value)
}

/*
 * Прокрутка будь-якого контейнера (capture — scroll не спливає), resize і
 * visualViewport: екранна клавіатура, що виїхала вже після відкриття,
 * інакше накривала б нижні пункти. Плюс розмір самої панелі — список
 * міняє висоту під час фільтрації чи підвантаження.
 */
let stopViewport: (() => void) | null = null
let stopPanelSize: (() => void) | null = null

function attachReposition() {
  stopViewport ??= listenViewportChanges(updatePosition)
}

function detachReposition() {
  stopViewport?.()
  stopViewport = null
  stopPanelSize?.()
  stopPanelSize = null
}

watch(dropdownEl, (panel) => {
  stopPanelSize?.()
  stopPanelSize = panel ? observePanelSize(panel, updatePosition) : null
})

/* ---------------------------------------------------------------- */
/*  Відкриття / закриття                                            */
/* ---------------------------------------------------------------- */

async function open(fromKeyboard = false) {
  // :disabled — ще й поле всередині <fieldset disabled>, props якого про це не знають.
  if (props.disabled || isOpen.value || inputEl.value?.matches(':disabled')) return
  isOpen.value = true
  listTitle.value = sheetTitleFor(inputEl.value, props.label, attrs['aria-label'], props.placeholder)
  // Набір уже почався — підсвічено перший знайдений, інакше обраний пункт.
  activeValue.value = isTyping.value ? null : (props.modelValue ?? null)
  if (lastSearch && !isTyping.value) emitSearch('')
  if (sheetMode.value) {
    sheetQuery.value = ''
    sheetKeyboard.value = fromKeyboard
    await nextTick()
    // Обраний пункт — посередині: видно, що навколо, і не треба шукати
    // його в довгому списку.
    revealSheetItem(optionEls.value[highlightedIndex.value], 'center')
    return
  }
  attachReposition()
  await nextTick()
  updatePosition()
  // Друге вимірювання після того, як панель отримала реальну висоту:
  // перше рахувалося з припущенням 240px і могло помилитись із фліпом.
  await nextTick()
  updatePosition()
  scrollHighlightedIntoView()
}

function close() {
  if (!isOpen.value) return
  isOpen.value = false
  isTyping.value = false
  typed = ''
  detachReposition()
  syncQueryToSelection()
}

/*
 * Режим змінився з відкритим списком (поворот телефона, ресайз вікна):
 * закриваємо, а не переносимо — випадайка й sheet мають різний фокус і
 * різне розміщення, і «перескок» між ними посеред вибору лише дезорієнтує.
 */
watch(sheetMode, () => close())
// Форму заблокували на час збереження — список над вимкненим полем зайвий.
watch(() => props.disabled, (disabled) => {
  if (disabled) close()
})

function emitSearch(value: string) {
  lastSearch = value
  emit('search', value)
}

function syncQueryToSelection() {
  query.value = selectedOption.value?.label ?? ''
}

/*
 * Стежимо і за значенням, і за НАЗВОЮ обраного пункту. Форма редагування
 * зазвичай отримує значення раніше за список опцій — поки тут був лише
 * modelValue, поле лишалося порожнім, доки користувач не відкриє й не
 * закриє його. Під час набору не чіпаємо: підвантаження опцій переписало б
 * запит просто під пальцями.
 */
watch(
  [() => props.modelValue, () => selectedOption.value?.label],
  () => {
    if (!isTyping.value) syncQueryToSelection()
  },
  { immediate: true },
)

function selectOption(option: SelectOption) {
  // Закритий список ще згасає в DOM: другий клік подвійного натискання
  // обирав би пункт удруге.
  if (option.disabled || !isOpen.value) return
  // ДО emit: споживач нерідко чистить options одразу після вибору.
  remembered.set(option.value, option)
  emit('update:modelValue', option.value)
  const fromSheet = sheetMode.value
  close()
  // Sheet повертає фокус на поле сам, коли знімає пастку фокуса; до того
  // поле лежить під inert-фоном і focus() усе одно нічого не зробив би.
  if (!fromSheet) inputEl.value?.focus()
}

function clear() {
  emit('update:modelValue', null)
  isTyping.value = false
  query.value = ''
  activeValue.value = null
  if (isOpen.value && lastSearch) emitSearch('')
  inputEl.value?.focus()
  // Батько міг не прийняти скидання — тоді в полі знову назва, а не порожньо.
  void nextTick(syncQueryToSelection)
}

function onInput(event: Event) {
  query.value = (event.target as HTMLInputElement).value
  // ДО open(): інакше перша літера, набрана в закрите поле, не фільтрувала б
  // список, а Enter обирав би перший пункт повного списку, а не знайдений.
  isTyping.value = true
  activeValue.value = null
  if (!isOpen.value) void open()
  emitSearch(query.value)
}

/*
 * Клік у поле лише ВІДКРИВАЄ список. Поки тут був перемикач, клік усередині
 * відкритого поля — просто щоб переставити каретку — закривав список і
 * стирав набраний запит. Закрити мишею можна шевроном, кліком поза полем
 * чи вибором. Без фільтра поле — по суті кнопка, тож там клік перемикає.
 *
 * Миша відкриває на натисканні, дотик — на click: палець, що гортав форму,
 * відкривав список першим же торканням поля. `press` — що вже зробило
 * натискання, щоб click, який іде слідом, не повторив того самого.
 */
let press: 'opened' | 'handled' | null = null

function onFieldPointerDown(event: PointerEvent) {
  press = null
  if (sheetMode.value || event.pointerType === 'touch' || event.button !== 0) return
  press = isOpen.value ? 'handled' : 'opened'
  if (!isOpen.value) void open()
  else if (!props.filterable) close()
}

function onFieldClick() {
  const pressed = press
  press = null
  if (sheetMode.value) return void open()
  if (pressed === 'handled') return
  if (!pressed) {
    if (isOpen.value) {
      if (!props.filterable) close()
      return
    }
    void open()
  }
  // Назву обраного виділено: перша ж літера її замінить, а не допишеться до
  // неї. Виділення, яке людина зробила сама, не чіпаємо.
  const el = inputEl.value
  if (props.filterable && el && el.selectionStart === el.selectionEnd) el.select()
}

// mousedown.prevent у шаблоні: фокус лишається в полі, а не падає на <body>.
function onChevronMouseDown(event: MouseEvent) {
  if (props.disabled || event.button !== 0) return
  if (isOpen.value) return close()
  inputEl.value?.focus()
  void open()
}

/* ---------------------------------------------------------------- */
/*  Клавіатура                                                      */
/* ---------------------------------------------------------------- */

function scrollHighlightedIntoView() {
  const el = optionEls.value[highlightedIndex.value]
  if (sheetMode.value) revealSheetItem(el, 'nearest')
  else el?.scrollIntoView({ block: 'nearest' })
}

/** Підсвітити рядок з клавіатури — він мусить бути видимим. */
function highlightRow(index: number) {
  highlight(index)
  sheetKeyboard.value = true
  void nextTick(scrollHighlightedIntoView)
}

function selectHighlighted() {
  const option = visibleOptions.value[highlightedIndex.value]
  if (option) selectOption(option)
}

/*
 * Набір літер у полі без фільтра — як у нативного <select>. Літери, набрані
 * одна за одною, складаються в початок назви; та сама літера поспіль перебирає
 * пункти на неї. Закритий список від набору відкривається.
 */
let typed = ''
let typedTimer: ReturnType<typeof setTimeout> | undefined

/** Чи забрав набір цю клавішу собі. */
function typeahead(event: KeyboardEvent): boolean {
  if (props.filterable || event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return false
  // Пробіл, з якого набір не почнеш, — натискання поля чи пункту.
  if (event.key === ' ' && !typed) return false
  event.preventDefault()
  clearTimeout(typedTimer)
  typedTimer = setTimeout(() => {
    typed = ''
  }, 500)

  // Одна літера шукає з НАСТУПНОГО пункту, слово — з поточного: інакше друга
  // літера «Кр…» тікала б з уже знайденого рядка. Доки нічого не обрано,
  // перший рядок щойно відкритого списку — теж кандидат.
  const skipCurrent = isOpen.value || !!selectedOption.value
  if (!isOpen.value) void open(true)
  typed += event.key.toLowerCase()
  const text = normalizeSearch([...typed].every((char) => char === typed[0]) ? typed[0]! : typed)
  const list = visibleOptions.value
  const start = Math.max(0, highlightedIndex.value) + (text.length === 1 && skipCurrent ? 1 : 0)
  for (let offset = 0; offset < list.length; offset++) {
    const index = (start + offset) % list.length
    const option = list[index]!
    if (option.disabled || !normalizeSearch(option.label).startsWith(text)) continue
    highlightRow(index)
    break
  }
  return true
}

function onKeydown(event: KeyboardEvent) {
  if (isImeKey(event) || isCaretKey(event) || typeahead(event)) return
  // У sheet-режимі поле — кнопка: стрілки, Enter і пробіл відкривають sheet,
  // а далі клавіатуру слухає вже він (onSheetKeydown).
  if (sheetMode.value) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault()
      void open(true)
    }
    return
  }
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      event.preventDefault()
      if (!isOpen.value) return void open()
      return highlightRow(nextIndex(event.key === 'ArrowDown' ? 1 : -1))
    case 'Enter':
      if (!isOpen.value) {
        // Без фільтра — як нативний <select>: Enter відкриває список. Поле з
        // фільтром лишає Enter на закритому полі формі (сабміт).
        if (!props.filterable) {
          event.preventDefault()
          void open()
        }
        return
      }
      event.preventDefault()
      return selectHighlighted()
    case ' ':
      // У полі з фільтром пробіл — частина запиту.
      if (props.filterable) return
      event.preventDefault()
      return isOpen.value ? selectHighlighted() : void open()
    case 'Escape':
      if (!isOpen.value) return
      // stopPropagation: інакше той самий Escape закриє ще й модалку, у
      // якій цей селект стоїть.
      event.stopPropagation()
      return close()
    case 'Home':
    case 'End':
      if (!isOpen.value) return
      event.preventDefault()
      return highlightRow(edge(event.key === 'End'))
    case 'Tab':
      close()
  }
}

/*
 * Клавіатура всередині sheet'а: фокус на пошуку або на самому списку
 * (aria-activedescendant), тож стрілки обробляє той, хто його тримає.
 * Escape тут не чіпаємо — його ловить стек оверлеїв UiDrawer, і
 * stopPropagation зламав би закриття.
 */
function onSheetKeydown(event: KeyboardEvent) {
  if (isImeKey(event) || isCaretKey(event) || typeahead(event)) return
  const inSearch = event.target instanceof HTMLInputElement
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      event.preventDefault()
      return highlightRow(nextIndex(event.key === 'ArrowDown' ? 1 : -1))
    case 'Home':
    case 'End':
      // У пошуку Home/End пересувають каретку.
      if (inSearch) return
      event.preventDefault()
      return highlightRow(edge(event.key === 'End'))
    case 'Enter':
    case ' ':
      if (event.key === ' ' && inSearch) return
      event.preventDefault()
      // «Пошук» на екранній клавіатурі лише ховає її: підсвіченого рядка на
      // дотику не видно, і Enter обирав би навмання.
      if (inSearch && !sheetKeyboard.value) return (event.target as HTMLInputElement).blur()
      selectHighlighted()
  }
}

function onSheetInput(event: Event) {
  sheetQuery.value = (event.target as HTMLInputElement).value
  activeValue.value = null
  emitSearch(sheetQuery.value)
}

function onSheetToggle(value: boolean) {
  if (!value) close()
}

/*
 * Клік поза межами. Перевіряємо і корінь, і телепортовану панель: панель
 * лежить у <body>, тобто формально поза коренем компонента, і перевірка
 * лише по кореню закривала б список на кліку по його ж пункту.
 * Sheet закривається сам — тапом по фону, свайпом чи хрестиком.
 */
function onDocumentPointerDown(event: PointerEvent) {
  if (!isOpen.value || sheetMode.value) return
  const target = event.target as Node
  if (rootEl.value?.contains(target)) return
  if (dropdownEl.value?.contains(target)) return
  close()
}

onBeforeUpdate(() => {
  optionEls.value = []
})

let stopSheetWatch: (() => void) | null = null

// Клік повз список — лише поки він відкритий: закриті поля форми не
// перехоплюють кожен дотик до сторінки.
watch(isOpen, (open) => {
  if (typeof document === 'undefined') return
  if (open) document.addEventListener('pointerdown', onDocumentPointerDown, true)
  else document.removeEventListener('pointerdown', onDocumentPointerDown, true)
})

onMounted(() => {
  stopSheetWatch = watchSelectSheet((sheet) => {
    narrowScreen.value = sheet
  })
})

onBeforeUnmount(() => {
  stopSheetWatch?.()
  clearTimeout(typedTimer)
  detachReposition()
  if (typeof document !== 'undefined') {
    document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  }
})

defineExpose({
  /** Ставить фокус на поле. */
  focus: () => inputEl.value?.focus(),
})
</script>

<template>
  <div ref="rootEl" v-bind="fieldAttrs.root">
    <label v-if="label" :for="inputId" :class="labelClass">
      {{ label }}
      <span v-if="required" class="text-danger" aria-hidden="true">*</span>
    </label>

    <div class="relative">
      <!-- v-bind останнім: атрибут споживача перемагає, як у звичайному fallthrough. -->
      <input
        :id="inputId"
        ref="inputEl"
        :value="query"
        :placeholder="placeholder"
        :disabled="disabled"
        :aria-required="required || undefined"
        :readonly="!filterable || sheetMode"
        :class="inputClasses"
        role="combobox"
        aria-autocomplete="list"
        :aria-haspopup="sheetMode ? 'dialog' : undefined"
        :aria-expanded="isOpen"
        :aria-controls="listboxId"
        :aria-activedescendant="!sheetMode && highlightedIndex >= 0 ? optionId(highlightedIndex) : undefined"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy"
        autocomplete="off"
        v-bind="fieldAttrs.control"
        @input="onInput"
        @keydown="onKeydown"
        @pointerdown="onFieldPointerDown"
        @click="onFieldClick"
      />

      <button
        v-if="showClear"
        type="button"
        :class="['absolute top-1/2 right-8 -translate-y-1/2', clearButtonClass]"
        @click="clear"
      >
        <span class="sr-only">{{ uiText("Очистити вибір") }}</span>
        <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>

      <!-- Шеврон — єдиний перемикач мишею: клік у саме поле лише відкриває. -->
      <span
        class="absolute inset-y-0 right-0 flex items-center pr-3 text-muted"
        :class="disabled ? 'pointer-events-none' : 'cursor-pointer'"
        aria-hidden="true"
        @mousedown.prevent="onChevronMouseDown"
      >
        <svg
          class="h-4 w-4 transition-transform"
          :class="isOpen ? 'rotate-180' : ''"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </span>

      <!-- Нативна перевірка `required` — див. requiredProxyClass. Порожній
           рядок теж порожньо, як у нативного <select>. -->
      <input
        v-if="required && !disabled && (modelValue ?? '') === ''"
        :class="requiredProxyClass"
        tabindex="-1"
        aria-hidden="true"
        required
        value=""
        @focus="inputEl?.focus()"
      />
    </div>

    <Teleport to="body" :disabled="!teleportReady">
      <Transition v-bind="dropdownTransitionProps">
        <!-- mousedown.prevent — на всій панелі, а не на пункті: вимкнений подій
             не ловить, і клік по ньому забирав фокус із поля. -->
        <div
          v-if="isOpen && !sheetMode"
          ref="dropdownEl"
          :class="dropdownPanelClass"
          :style="panelStyle"
          @mousedown.prevent
        >
          <ul
            :id="listboxId"
            role="listbox"
            :aria-label="listTitle || undefined"
            class="py-1"
          >
            <li v-if="loading" role="option" aria-disabled="true" :class="dropdownEmptyClass">
              {{ uiText("Завантаження…") }}
            </li>
            <li
              v-else-if="!visibleOptions.length"
              role="option"
              aria-disabled="true"
              :class="dropdownEmptyClass"
            >
              {{ uiText("Нічого не знайдено") }}
            </li>
            <li
              v-for="(option, index) in visibleOptions"
              :id="optionId(index)"
              :key="option.value"
              :ref="(el) => (optionEls[index] = el as HTMLElement)"
              role="option"
              :aria-selected="option.value === modelValue"
              :aria-disabled="option.disabled || undefined"
              :class="[
                itemClass(size, index === highlightedIndex),
                option.value === modelValue ? itemSelected : '',
                option.disabled ? 'pointer-events-none opacity-50' : '',
              ]"
              @click="selectOption(option)"
              @pointermove="pointerMoved($event) && !option.disabled && (activeValue = option.value)"
            >
              <slot
                name="option"
                :option="option"
                :highlighted="index === highlightedIndex"
                :selected="option.value === modelValue"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="truncate">{{ option.label }}</span>
                  <svg
                    v-if="option.value === modelValue"
                    class="h-4 w-4 shrink-0 text-accent"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                  </svg>
                </div>
              </slot>
            </li>
          </ul>
        </div>
      </Transition>
    </Teleport>

    <!--
      Мобільний режим: нижній sheet. Без пошуку висота — за вмістом; з
      пошуком — фіксована: інакше sheet стрибав би вниз із кожною набраною
      літерою і ховався б під клавіатурою разом із полем пошуку.
    -->
    <UiDrawer
      v-if="sheetMode"
      :model-value="isOpen"
      position="bottom"
      :size="showSheetSearch ? 'xl' : 'auto'"
      :title="listTitle"
      :initial-focus="!showSheetSearch ? '[data-select-sheet-list]' : sheetKeyboard ? '[data-sheet-search]' : undefined"
      close-on-backdrop
      no-padding
      @update:model-value="onSheetToggle"
    >
      <div v-if="showSheetSearch" data-sheet-sticky :class="sheetSearchBarClass">
        <div class="relative">
          <svg
            class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2" />
            <path d="M20 20l-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
          <input
            :value="sheetQuery"
            data-sheet-search
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            :aria-controls="listboxId"
            :aria-activedescendant="highlightedIndex >= 0 ? optionId(highlightedIndex) : undefined"
            :aria-label="uiText('Пошук опцій')"
            :placeholder="uiText('Пошук…')"
            enterkeyhint="search"
            autocomplete="off"
            :class="sheetSearchInputClass"
            @input="onSheetInput"
            @keydown="onSheetKeydown"
          />
        </div>
      </div>

      <ul
        :id="listboxId"
        role="listbox"
        data-select-sheet-list
        :tabindex="showSheetSearch ? undefined : 0"
        :aria-activedescendant="!showSheetSearch && highlightedIndex >= 0 ? optionId(highlightedIndex) : undefined"
        :aria-label="listTitle || undefined"
        :class="sheetListClass"
        @keydown="onSheetKeydown"
      >
        <li v-if="loading" role="option" aria-disabled="true" :class="sheetEmptyClass">
          {{ uiText("Завантаження…") }}
        </li>
        <li
          v-else-if="!visibleOptions.length"
          role="option"
          aria-disabled="true"
          :class="sheetEmptyClass"
        >
          {{ uiText("Нічого не знайдено") }}
        </li>
        <li
          v-for="(option, index) in visibleOptions"
          :id="optionId(index)"
          :key="option.value"
          :ref="(el) => (optionEls[index] = el as HTMLElement)"
          role="option"
          :aria-selected="option.value === modelValue"
          :aria-disabled="option.disabled || undefined"
          :class="[
            sheetItemClass,
            sheetKeyboard && index === highlightedIndex ? sheetItemHighlighted : '',
            option.value === modelValue ? itemSelected : '',
            option.disabled ? 'pointer-events-none opacity-50' : '',
          ]"
          @click="selectOption(option)"
        >
          <!-- Обгортка на всю ширину: слот споживача розкладається так само,
               як у блочному пункті випадайки, а не стискається до вмісту. -->
          <div class="min-w-0 flex-1">
            <slot
              name="option"
              :option="option"
              :highlighted="sheetKeyboard && index === highlightedIndex"
              :selected="option.value === modelValue"
            >
              <div class="flex items-center justify-between gap-3">
                <span class="truncate">{{ option.label }}</span>
                <svg
                  v-if="option.value === modelValue"
                  class="h-5 w-5 shrink-0 text-accent"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                </svg>
              </div>
            </slot>
          </div>
        </li>
      </ul>
    </UiDrawer>

    <input v-if="name" type="hidden" :name="name" :value="modelValue ?? ''" :disabled="disabled" />

    <p v-if="error" :id="errorId" :class="errorTextClass" role="alert">{{ error }}</p>
    <p v-else-if="hint" :id="hintId" :class="helperTextClass">{{ hint }}</p>
  </div>
</template>
