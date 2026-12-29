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
import { useFloatingLayer } from '~/composables/useOverlayStack'
import {
  dropdownEmptyClass,
  dropdownPanelClass,
  dropdownSearchInputClass,
  dropdownTransitionProps,
  errorTextClass,
  fieldClass,
  helperTextClass,
  itemClass,
  labelClass,
  requiredProxyClass,
  splitFieldAttrs,
  touchTargetClass,
} from '~/utils/uiFieldStyles'
import UiButton from './UiButton.vue'
import UiDrawer from './UiDrawer.vue'
import { createTextMatcher, isCaretKey, isImeKey } from '~/utils/listSearch'
import { clearFiltered, mergeSelection } from '~/utils/multiSelect'
import { dropdownPanelStyle, listenViewportChanges, observePanelSize } from '~/utils/overlayPosition'
import { createPointerMoved } from '~/utils/pointerMoved'
import {
  revealSheetItem,
  SHEET_SEARCH_MIN_OPTIONS,
  sheetEmptyClass,
  sheetItemClass,
  sheetItemHighlighted,
  sheetListClass,
  sheetSearchInputClass,
  sheetTitleFor,
  watchSelectSheet,
} from '~/utils/selectSheet'

// class/style — на обгортку, решта атрибутів (aria-label, data-*) — на тригер.
defineOptions({ inheritAttrs: false })

export interface MultiSelectOption {
  value: string | number
  label: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    /** Обрані значення. Використовуйте через `v-model`. */
    modelValue: (string | number)[]
    /**
     * Варіанти вибору. Фільтрація за введеним текстом відбувається
     * локально, доки її не вимкне `serverSearch`.
     */
    options: MultiSelectOption[]
    label?: string
    placeholder?: string
    /** Висота поля. На мобільному кожен розмір вищий за десктопний. */
    size?: 'sm' | 'md' | 'lg'
    disabled?: boolean
    /**
     * Потрібен хоча б один вибір: зірочка, `aria-required` і нативна
     * перевірка форми — через невидимий проксі-інпут, бо `type="hidden"` у
     * валідації форми участі не бере.
     */
    required?: boolean
    /**
     * Поле пошуку всередині панелі. Для списків ≤5 пунктів не показується
     * навіть із `true` — пошук там лише заважає.
     */
    searchable?: boolean
    /** Показує індикатор замість списку — для серверного пошуку. */
    loading?: boolean
    /**
     * Шукає сервер: список показує `options` як є, без локального фільтра, а
     * набраний текст приходить у події `search`. Поле пошуку видно завжди.
     */
    serverSearch?: boolean
    /** Скільки обраних підписів показати у тригері, решта згортається в «+N». */
    maxDisplay?: number
    /** Текст помилки. Сама його наявність вмикає стан помилки. */
    error?: string
    /** Підказка під полем. Ховається, коли показано помилку. */
    hint?: string
    /** Стабільний DOM id. `name` використовується лише для форми. */
    id?: string
    name?: string
    /**
     * На вузькому екрані (до 768px) список відкривається нижнім sheet'ом на
     * всю ширину з кнопкою «Готово» замість випадайки під полем.
     */
    mobileSheet?: boolean
  }>(),
  {
    placeholder: 'Оберіть',
    size: 'md',
    disabled: false,
    required: false,
    searchable: true,
    maxDisplay: 3,
    mobileSheet: true,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: (string | number)[]]
  /** Введений текст пошуку. Підключайте для серверної фільтрації. */
  search: [query: string]
}>()

defineSlots<{
  /** Власний рендер пункту списку. */
  option?: (props: {
    option: MultiSelectOption
    highlighted: boolean
    selected: boolean
  }) => unknown
}>()

const attrs = useAttrs()
const fieldAttrs = computed(() => splitFieldAttrs(attrs))

const generatedId = useId()
const triggerId = computed(() => props.id ?? `${generatedId}-multiselect`)
const listboxId = `${generatedId}-listbox`
const errorId = `${generatedId}-error`
const hintId = `${generatedId}-hint`
const optionId = (index: number) => `${generatedId}-option-${index}`

const rootEl = ref<HTMLElement | null>(null)
const triggerEl = ref<HTMLButtonElement | null>(null)
const dropdownEl = ref<HTMLElement | null>(null)
const searchEl = ref<HTMLInputElement | null>(null)
const optionEls = ref<(HTMLElement | null)[]>([])

const isOpen = ref(false)
const query = ref('')
// Teleport — з першим відкриттям, без повторного рендеру після монтування.
const teleportReady = useLazyTeleport(() => isOpen.value, close)
const pointerMoved = createPointerMoved()

// Sheet-режим (вузький екран) — як в UiSelect.
const narrowScreen = shallowRef(false)
const sheetMode = computed(() => props.mobileSheet && narrowScreen.value)
// Заголовок sheet'а, а у випадайці — назва списку для скрінрідера.
const listTitle = ref('')
const sheetKeyboard = ref(false)

const hasError = computed(() => !!props.error)

const describedBy = computed(() => {
  if (hasError.value) return errorId
  if (props.hint) return hintId
  return undefined
})

/*
 * Внутрішня копія значення: пункти перемикаються миттєво, а в батька йде
 * масив у порядку options (а не в порядку кліків). Після кожної зміни копія
 * знову дорівнює modelValue: батько міг її не прийняти («не більше двох») або
 * змінити масив на місці — і галочки показували вибір, якого у формі немає.
 */
const internalValue = ref<(string | number)[]>([])
function syncValue() {
  internalValue.value = [...(props.modelValue ?? [])]
}
watch(() => props.modelValue, syncValue, { deep: true, immediate: true })

onBeforeUpdate(() => {
  optionEls.value = []
})

const selectedSet = computed(() => new Set(internalValue.value))
const optionByValue = computed(() => new Map(props.options.map((option) => [option.value, option])))

/*
 * Пункти, що вже були обрані: з пошуком на сервері `options` — відповідь на
 * останній запит, і назви обраного раніше в ній немає.
 */
const remembered = new Map<string | number, MultiSelectOption>()
const optionOf = (value: string | number) => optionByValue.value.get(value) ?? remembered.get(value)

const selectedOptions = computed(() =>
  mergeSelection(props.options, selectedSet.value, internalValue.value).flatMap((value) => optionOf(value) ?? []),
)
watch(
  selectedOptions,
  (options) => {
    for (const option of options) remembered.set(option.value, option)
  },
  { immediate: true },
)

const displayText = computed(() => {
  const count = selectedSet.value.size
  if (!count) return uiText(props.placeholder)
  const labels = selectedOptions.value.slice(0, props.maxDisplay).map((option) => option.label)
  // Назв ще немає: варіанти вантажаться або значення поза списком. Плейсхолдер
  // «Оберіть» казав би, що вибір порожній, хоча форма його віддає.
  if (!labels.length) return uiText('Обрано: {count}', { count })
  return count > labels.length ? `${labels.join(', ')} +${count - labels.length}` : labels.join(', ')
})

// «3/7» — лише коли весь вибір зі списку. З пошуком на сервері загальної
// кількості компонент не знає, і вийшло б «3/1».
const counterText = computed(() => {
  const count = selectedSet.value.size
  const complete = !props.serverSearch && internalValue.value.every((value) => optionByValue.value.has(value))
  return complete ? `${count}/${props.options.length}` : uiText('Обрано: {count}', { count })
})

const filteredOptions = computed(() => {
  if (props.serverSearch || !query.value) return props.options
  const matches = createTextMatcher(query.value)
  return props.options.filter((option) => matches(option.label))
})

// Рядки на екрані: під час завантаження їх немає, тож і обирати нічого.
const visibleOptions = computed(() => (props.loading ? [] : filteredOptions.value))

const {
  index: highlightedIndex,
  active: activeValue,
  edge,
  next: nextIndex,
  highlight,
} = useListHighlight(() => (isOpen.value ? visibleOptions.value : []))

// З набраним запитом поле лишається, хоч би скільки варіантів повернулося:
// інакше воно зникало б просто з-під пальців.
const showSearch = computed(
  () => props.searchable && (props.serverSearch || !!query.value || props.options.length > 5),
)
// На телефоні десяток рядків і так видно цілком — пошук лише відсунув би їх.
const showSheetSearch = computed(
  () =>
    props.searchable &&
    (props.serverSearch || !!query.value || props.options.length > SHEET_SEARCH_MIN_OPTIONS),
)

const triggerClasses = computed(() =>
  fieldClass(props.size, {
    error: hasError.value,
    disabled: props.disabled,
    padRight: 'pr-9',
    extra: 'flex cursor-default items-center gap-1.5 text-left',
  }),
)

// Кнопка дії над списком. Ширша за 45px, тож зона дотику росте лише вгору й униз.
const bulkActionClass =
  'relative rounded-control px-1.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-hover ' +
  `focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${touchTargetClass}`

/* ---------------------------------------------------------------- */
/*  Позиціонування телепортованої панелі (як в UiSelect)            */
/* ---------------------------------------------------------------- */

const panelStyle = ref<Record<string, string>>({})

function updatePosition() {
  const anchor = triggerEl.value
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

/*
 * Панель — шар спільного стеку: поки вона відкрита, Escape закриває її, хоч
 * би де стояв фокус (кнопки «Вибрати все», тіло сторінки після кліку в
 * Safari). Поки Escape слухали лише тригер і пошук, звідти він доходив до
 * модалки навколо й закривав її разом із заповненою формою.
 */
const layer = useFloatingLayer({
  elements: () => [rootEl.value, dropdownEl.value],
  onEscape: () => {
    close()
    triggerEl.value?.focus()
  },
  onPointerDownOutside: () => close(),
})

async function open(fromKeyboard = false) {
  // :disabled — ще й поле всередині <fieldset disabled>, props якого про це не знають.
  if (props.disabled || isOpen.value || triggerEl.value?.matches(':disabled')) return
  isOpen.value = true
  query.value = ''
  activeValue.value = null
  listTitle.value = sheetTitleFor(triggerEl.value, props.label, attrs['aria-label'], uiText(props.placeholder))
  if (sheetMode.value) {
    sheetKeyboard.value = fromKeyboard
    // Пошук у sheet'і фокус НЕ отримує: клавіатура накрила б половину
    // списку ще до того, як людина вирішила, чи їй узагалі треба шукати.
    return
  }
  // Safari не дає кнопці фокуса від кліку — стрілки йшли б повз панель.
  triggerEl.value?.focus({ preventScroll: true })
  layer.activate()
  attachReposition()
  await nextTick()
  updatePosition()
  // Друге вимірювання: перше рахувалося з припущенням 240px і могло
  // помилитися з напрямком фліпу.
  await nextTick()
  updatePosition()
  if (showSearch.value) searchEl.value?.focus()
}

function close() {
  if (!isOpen.value) return
  isOpen.value = false
  layer.deactivate()
  detachReposition()
}

// Поворот екрана чи ресайз із відкритим списком — закриваємо (див. UiSelect).
watch(sheetMode, () => close())
// Форму заблокували на час збереження — список над вимкненим полем зайвий.
watch(() => props.disabled, (disabled) => {
  if (disabled) close()
})

function toggle() {
  if (props.disabled) return
  if (isOpen.value) close()
  else void open()
}

/* ---------------------------------------------------------------- */
/*  Вибір                                                           */
/* ---------------------------------------------------------------- */

function commitValue(selected: Set<string | number>) {
  // ДО emit: споживач може замінити options одразу після вибору.
  for (const option of props.options) {
    if (selected.has(option.value)) remembered.set(option.value, option)
  }
  internalValue.value = mergeSelection(props.options, selected, internalValue.value)
  emit('update:modelValue', [...internalValue.value])
  void nextTick(() => {
    syncValue()
    // Вибір міг посунути саме поле (чіпи фільтрів над ним) — без цього
    // панель лишалася на старому місці й накривала його.
    if (isOpen.value && !sheetMode.value) updatePosition()
  })
}

function toggleOption(option: MultiSelectOption) {
  if (option.disabled) return
  const next = new Set(internalValue.value)
  if (!next.delete(option.value)) next.add(option.value)
  commitValue(next)
}

function selectAll() {
  const next = new Set(internalValue.value)
  for (const option of visibleOptions.value) {
    if (!option.disabled) next.add(option.value)
  }
  if (next.size > selectedSet.value.size) commitValue(next)
}

/*
 * З пошуком знімаємо лише знайдене. Без пошуку — усе, разом зі значеннями,
 * яких немає серед options: інакше прибрати їх було б нічим. Вимкнені пункти
 * масова дія не змінює — їх можна лише показати.
 */
function clearAll() {
  const kept = new Set(query.value.trim() ? clearFiltered(internalValue.value, visibleOptions.value) : [])
  const next = new Set(internalValue.value.filter((value) => kept.has(value) || optionOf(value)?.disabled))
  if (next.size < selectedSet.value.size) commitValue(next)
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

function toggleHighlighted() {
  const option = visibleOptions.value[highlightedIndex.value]
  if (option) toggleOption(option)
}

function onTriggerKeydown(event: KeyboardEvent) {
  if (isCaretKey(event)) return
  // У sheet-режимі тригер лише відкриває: далі клавіатуру слухає sheet.
  if (sheetMode.value) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault()
      void open(true)
    }
    return
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (!isOpen.value) return void open()
    if (!showSearch.value) toggleHighlighted()
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const down = event.key === 'ArrowDown'
    if (!isOpen.value) void open().then(() => highlightRow(edge(!down)))
    else if (!showSearch.value) highlightRow(nextIndex(down ? 1 : -1))
  } else if ((event.key === 'Home' || event.key === 'End') && isOpen.value && !showSearch.value) {
    event.preventDefault()
    highlightRow(edge(event.key === 'End'))
  } else if (event.key === 'Escape' && isOpen.value) {
    event.stopPropagation()
    close()
  } else if (event.key === 'Tab') {
    // Як в UiSelect: фокус іде до наступного поля — панель не лишається
    // висіти над ним.
    close()
  }
}

function onSearchKeydown(event: KeyboardEvent) {
  if (isImeKey(event) || isCaretKey(event)) return
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      event.preventDefault()
      return highlightRow(nextIndex(event.key === 'ArrowDown' ? 1 : -1))
    case 'Home':
    case 'End':
      event.preventDefault()
      return highlightRow(edge(event.key === 'End'))
    case 'Enter':
      event.preventDefault()
      return toggleHighlighted()
    case 'Escape':
      event.stopPropagation()
      close()
      triggerEl.value?.focus()
  }
}

/*
 * Tab на краях панелі повертає фокус на тригер.
 *
 * Панель телепортована в кінець <body>: Tab з її останньої кнопки йшов за
 * межі сторінки, а Shift+Tab із пошуку — до того, що стоїть у DOM перед
 * панеллю, лишаючи її відкритою. Вперед — без preventDefault: браузер
 * продовжує Tab уже від тригера, тобто до наступного поля форми.
 */
function onPanelKeydown(event: KeyboardEvent) {
  if (event.key !== 'Tab') return
  const tabbables = [
    ...(dropdownEl.value?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])') ?? []),
  ]
  const active = document.activeElement
  if (event.shiftKey ? active !== tabbables[0] : active !== tabbables.at(-1)) return
  if (event.shiftKey) event.preventDefault()
  close()
  triggerEl.value?.focus()
}

/*
 * Фокус пішов за межі тригера й панелі — панель закривається, як і на
 * кліку поза нею. relatedTarget === null (клік у неклікабельне місце)
 * лишаємо onPointerDownOutside шару: інакше клік по пункту, який фокуса не
 * бере, закривав би панель раніше за сам вибір.
 */
function onFocusOut(event: FocusEvent) {
  // Sheet забирає фокус у власну пастку — це не «фокус пішов геть».
  if (!isOpen.value || sheetMode.value) return
  const next = event.relatedTarget as Node | null
  if (!next) return
  if (rootEl.value?.contains(next) || dropdownEl.value?.contains(next)) return
  close()
}

/*
 * Клавіатура в sheet'і: фокус на пошуку або на самому списку
 * (aria-activedescendant). Escape лишаємо стеку оверлеїв UiDrawer.
 */
function onSheetKeydown(event: KeyboardEvent) {
  if (isImeKey(event) || isCaretKey(event)) return
  const inSearch = event.target instanceof HTMLInputElement
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      event.preventDefault()
      return highlightRow(nextIndex(event.key === 'ArrowDown' ? 1 : -1))
    case 'Home':
    case 'End':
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
      toggleHighlighted()
  }
}

function onSheetToggle(value: boolean) {
  if (!value) close()
}

// Новий запит — новий список: підсвічено знову перший. Скидання запиту на
// відкритті теж приходить сюди, тож споживач отримує `search('')`.
watch(query, (value) => {
  activeValue.value = null
  emit('search', value)
})

let stopSheetWatch: (() => void) | null = null

onMounted(() => {
  stopSheetWatch = watchSelectSheet((sheet) => {
    narrowScreen.value = sheet
  })
})

onBeforeUnmount(() => {
  stopSheetWatch?.()
  detachReposition()
})

defineExpose({
  /** Ставить фокус на тригер. */
  focus: () => triggerEl.value?.focus(),
})
</script>

<template>
  <div ref="rootEl" v-bind="fieldAttrs.root" @focusout="onFocusOut">
    <label v-if="label" :for="triggerId" :class="labelClass">
      {{ label }}
      <span v-if="required" class="text-danger" aria-hidden="true">*</span>
    </label>

    <div class="relative">
      <!-- v-bind останнім: атрибут споживача перемагає, як у звичайному fallthrough. -->
      <button
        :id="triggerId"
        ref="triggerEl"
        type="button"
        role="combobox"
        :disabled="disabled"
        :class="triggerClasses"
        :aria-haspopup="sheetMode ? 'dialog' : 'listbox'"
        :aria-expanded="isOpen"
        :aria-controls="isOpen ? listboxId : undefined"
        :aria-activedescendant="
          isOpen && !sheetMode && !showSearch && highlightedIndex >= 0 ? optionId(highlightedIndex) : undefined
        "
        :aria-required="required || undefined"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy"
        v-bind="fieldAttrs.control"
        @click="toggle"
        @keydown="onTriggerKeydown"
      >
        <span class="min-w-0 flex-1 truncate" :class="{ 'text-muted': !selectedSet.size }">{{ displayText }}</span>
        <!-- aria-hidden: поруч із «+1» скрінрідер прочитав би «+12». -->
        <span
          v-if="selectedOptions.length"
          aria-hidden="true"
          class="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent-solid px-1 text-[10px] font-semibold leading-none text-accent-contrast"
        >
          {{ selectedSet.size }}
        </span>
      </button>

      <span class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-muted">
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

      <!-- Нативна перевірка `required` — див. requiredProxyClass. Фокус від
           неї — одразу тригеру. -->
      <input
        v-if="required && !disabled && !internalValue.length"
        :class="requiredProxyClass"
        tabindex="-1"
        aria-hidden="true"
        required
        value=""
        @focus="triggerEl?.focus()"
      />
    </div>

    <Teleport to="body" :disabled="!teleportReady">
      <Transition v-bind="dropdownTransitionProps">
        <div
          v-if="isOpen && !sheetMode"
          ref="dropdownEl"
          :class="dropdownPanelClass"
          :style="panelStyle"
          @keydown="onPanelKeydown"
          @focusout="onFocusOut"
        >
          <div v-if="showSearch" class="border-b border-line p-1.5">
            <input
              ref="searchEl"
              v-model="query"
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              :aria-controls="listboxId"
              :aria-activedescendant="highlightedIndex >= 0 ? optionId(highlightedIndex) : undefined"
              :aria-label="uiText('Пошук опцій')"
              :placeholder="uiText('Пошук…')"
              :class="dropdownSearchInputClass"
              @keydown="onSearchKeydown"
            />
          </div>

          <!-- mousedown.prevent тут і на списку: клік не забирає фокус із
               тригера чи пошуку — інакше рвалася б клавіатурна сесія. -->
          <div class="flex items-center justify-between gap-2 border-b border-line px-1.5 py-1" @mousedown.prevent>
            <!-- Текстом, а не іконками: що робить «галочка в колі», а що
                 хрестик поруч, доводилося вгадувати. -->
            <div class="flex items-center">
              <button type="button" :class="bulkActionClass" @click="selectAll">{{ uiText('Вибрати все') }}</button>
              <button type="button" :class="bulkActionClass" @click="clearAll">{{ uiText('Зняти все') }}</button>
            </div>
            <span class="px-1.5 text-xs tabular-nums text-muted">{{ counterText }}</span>
          </div>

          <ul
            :id="listboxId"
            role="listbox"
            :aria-label="listTitle || undefined"
            aria-multiselectable="true"
            class="scrollbar-thin max-h-52 overflow-y-auto py-1"
            @mousedown.prevent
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
            <template v-else>
              <li
                v-for="(option, index) in visibleOptions"
                :id="optionId(index)"
                :key="option.value"
                :ref="(el) => (optionEls[index] = el as HTMLElement)"
                role="option"
                :aria-selected="selectedSet.has(option.value)"
                :aria-disabled="option.disabled || undefined"
                :class="[
                  itemClass(size, index === highlightedIndex),
                  option.disabled ? 'pointer-events-none opacity-50' : '',
                ]"
                @click="toggleOption(option)"
                @pointermove="pointerMoved($event) && !option.disabled && (activeValue = option.value)"
              >
                <slot
                  name="option"
                  :option="option"
                  :highlighted="index === highlightedIndex"
                  :selected="selectedSet.has(option.value)"
                >
                  <div class="flex items-center gap-2">
                    <div
                      class="flex h-4 w-4 shrink-0 items-center justify-center rounded-[0.25rem] border transition-colors"
                      :class="
                        selectedSet.has(option.value)
                          ? 'border-accent-solid bg-accent-solid'
                          : 'border-line-control bg-input'
                      "
                    >
                      <svg
                        v-if="selectedSet.has(option.value)"
                        class="h-3 w-3 text-accent-contrast"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M5 13l4 4L19 7"
                          stroke="currentColor"
                          stroke-width="3"
                          stroke-linecap="round"
                        />
                      </svg>
                    </div>
                    <span class="truncate">{{ option.label }}</span>
                  </div>
                </slot>
              </li>
            </template>
          </ul>
        </div>
      </Transition>
    </Teleport>

    <!--
      Мобільний режим: нижній sheet. Пункти перемикаються одразу (як і у
      випадайці), «Готово» лише закриває — окремого «Застосувати» немає,
      тож закриття свайпом нічого не губить.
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
      <div data-sheet-sticky class="sticky top-0 z-10 border-b border-line bg-card">
        <div v-if="showSheetSearch" class="px-4 pt-3">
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
              v-model="query"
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
              @keydown="onSheetKeydown"
            />
          </div>
        </div>
        <div class="flex items-center justify-between gap-2 px-2 py-1">
          <div class="flex items-center">
            <button
              type="button"
              class="rounded-control px-2 py-3 text-sm font-medium text-accent transition-colors active:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              @click="selectAll"
            >
              {{ uiText("Вибрати все") }}
            </button>
            <button
              type="button"
              class="rounded-control px-2 py-3 text-sm font-medium text-accent transition-colors active:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              @click="clearAll"
            >
              {{ uiText("Зняти все") }}
            </button>
          </div>
          <span class="px-2 text-sm tabular-nums text-muted">{{ counterText }}</span>
        </div>
      </div>

      <ul
        :id="listboxId"
        role="listbox"
        aria-multiselectable="true"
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
        <template v-else>
          <li
            v-for="(option, index) in visibleOptions"
            :id="optionId(index)"
            :key="option.value"
            :ref="(el) => (optionEls[index] = el as HTMLElement)"
            role="option"
            :aria-selected="selectedSet.has(option.value)"
            :aria-disabled="option.disabled || undefined"
            :class="[
              sheetItemClass,
              sheetKeyboard && index === highlightedIndex ? sheetItemHighlighted : '',
              option.disabled ? 'pointer-events-none opacity-50' : '',
            ]"
            @click="toggleOption(option)"
          >
            <div class="min-w-0 flex-1">
              <slot
                name="option"
                :option="option"
                :highlighted="sheetKeyboard && index === highlightedIndex"
                :selected="selectedSet.has(option.value)"
              >
                <div class="flex items-center gap-3">
                  <div
                    class="flex h-5 w-5 shrink-0 items-center justify-center rounded-[0.3rem] border transition-colors"
                    :class="
                      selectedSet.has(option.value)
                        ? 'border-accent-solid bg-accent-solid'
                        : 'border-line-control bg-input'
                    "
                  >
                    <svg
                      v-if="selectedSet.has(option.value)"
                      class="h-3.5 w-3.5 text-accent-contrast"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M5 13l4 4L19 7"
                        stroke="currentColor"
                        stroke-width="3"
                        stroke-linecap="round"
                      />
                    </svg>
                  </div>
                  <span class="truncate">{{ option.label }}</span>
                </div>
              </slot>
            </div>
          </li>
        </template>
      </ul>

      <template #footer>
        <UiButton block @click="close">
          {{ uiText("Готово") }}
        </UiButton>
      </template>
    </UiDrawer>

    <template v-if="name">
      <input
        v-for="value in internalValue"
        :key="`${name}-${value}`"
        type="hidden"
        :name="name"
        :disabled="disabled"
        :value="value"
      />
    </template>

    <p v-if="error" :id="errorId" :class="errorTextClass" role="alert">{{ error }}</p>
    <p v-else-if="hint" :id="hintId" :class="helperTextClass">{{ hint }}</p>
  </div>
</template>
