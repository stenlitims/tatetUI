<!--
  `Record<string, any>`, а не `Record<string, unknown>`: під `unknown`
  жоден `interface` вузла не проходив обмеження («Index signature for type
  'string' is missing»). Те саме рішення, що в UiTable.
-->
<script setup lang="ts" generic="T extends Record<string, any>">
import { uiLocale, uiText } from '~/composables/useUiText'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import UiCheckbox from './UiCheckbox.vue'
import UiSkeleton from './UiSkeleton.vue'
import TableColumnSettings from './table/ColumnSettings.vue'
import TableMobileSort from './table/MobileSort.vue'
import { useReducedMotion } from '~/composables/useReducedMotion'
import {
  fromNestedControl,
  keysBetween,
  selectingTextIn,
  selectionState,
  subtractKeys,
  unionKeys,
  type SelectionKey,
} from '~/utils/tableSelection'
import {
  branchKeys,
  branchSelection,
  flattenTree,
  indexTree,
  reconcileLazySelection,
  windowRange,
  type TreeKeyIndex,
  type TreeRow,
} from '~/utils/treeTable'
import {
  clampWidth,
  columnsMinWidth,
  compareValues,
  countHiddenByUser,
  mergeColumnSettings,
  COLUMN_DEFAULT_WIDTH,
  type StoredColumn,
} from '~/utils/tableColumns'

export interface TreeTableHeader {
  /** Ключ поля у вузлі. Він же — суфікс іменованих слотів. */
  value: string
  text: string
  sortable?: boolean
  /** Ширина в ПІКСЕЛЯХ (число, не рядок). Для `flex` — мінімальна. */
  width?: number
  /** Колонка забирає залишок ширини. Дозволена ОДНА на таблицю. */
  flex?: boolean
  align?: 'left' | 'center' | 'right'
  /** Повна назва: підказка на заголовку і підпис у меню налаштувань. */
  title?: string
  /** Напрям ПЕРШОГО кліку по сортуванню. Типово `asc`. */
  defaultSortDir?: 'asc' | 'desc'
  /** Колонку не можна приховати. Колонка ієрархії закріплена завжди. */
  required?: boolean
  /** Заборонити ресайз. Типово можна все, крім `flex`. */
  resizable?: boolean
  visible?: boolean
}

export interface TreeTableSort {
  by: string
  dir: 'asc' | 'desc'
}

const props = withDefaults(
  defineProps<{
    /** Опис колонок. Колонка ієрархії — перша або названа в `treeColumn`. */
    headers: TreeTableHeader[]
    /** Корені дерева. Діти лежать у полі, названому в `childrenField`. */
    items: T[]
    /** Поле-ідентифікатор вузла. Значення унікальне в УСЬОМУ дереві. */
    keyRow?: string
    /** Поле з масивом дітей. `undefined` і `[]` — різні стани, див. `expand`. */
    childrenField?: string
    /** Яка колонка малює ієрархію. Типово — перша в `headers`. */
    treeColumn?: string
    /** Значення комірки й ключ сортування, коли поля лежать не на вузлі. */
    getValue?: (item: T, key: string) => unknown
    /** Чи має вузол дітей, коли їх ще не завантажено. Типово — довжина `children`. */
    hasChildren?: (item: T) => boolean
    /** Вузли, чиї діти зараз вантажаться: індикатор і `aria-busy` на рядку. */
    loadingIds?: (string | number)[]
    /** Висота рядка в ПІКСЕЛЯХ. Перекриває висоту, задану щільністю. */
    rowHeight?: number
    /** Висота картки нижче `md`, у пікселях. Той самий контракт, що `rowHeight`. */
    cardHeight?: number
    /** Висота контейнера прокрутки, напр. `"28rem"`. `"none"` знімає обмеження. */
    maxHeight?: string
    /** З якої кількості ВИДИМИХ рядків вмикати віртуалізацію. `Infinity` вимикає. */
    virtualizeFrom?: number
    /** Скільки рядків тримати відрендереними за межами вікна з кожного боку. */
    overscan?: number
    /** Відкриті гілки. Використовуйте через `v-model:expanded`. */
    expanded?: (string | number)[]
    /** Поточне сортування. Використовуйте через `v-model:sort`. */
    sort?: TreeTableSort | null
    /** Сортувати на сервері. Сервер мусить сортувати СУСІДІВ, не все дерево. */
    serverSort?: boolean
    /** Щільність рядків. Обирає висоту рядка, якщо не задано `rowHeight`. */
    density?: 'sm' | 'md'
    /** Показати перемикач щільності в меню налаштувань. */
    densityToggle?: boolean
    /** Вмикає меню налаштувань і збереження розкладки під `tree_table_settings_${tableId}`. */
    tableId?: string
    /** Версія ВАШИХ дефолтів. Змінили ширини — підніміть, і збережене скинеться. */
    settingsVersion?: number
    /** Вмикає колонку прапорців із каскадом на все піддерево. */
    selectable?: boolean
    /** Ключі обраних вузлів, включно з батьками. Використовуйте через `v-model:selected`. */
    selected?: (string | number)[]
    /** Які вузли можна обрати. Каскад незбиральних не додає. */
    selectableRow?: (item: T) => boolean
    /** Панель «Вибрано N» над таблицею. */
    selectionBar?: boolean
    /** Клік по рядку з дітьми тогглить гілку. */
    expandOnClick?: boolean
    /** Робить рядки клікабельними: курсор і подія `rowClick`. */
    rowClickable?: boolean
    /** Клас на рядок — для підсвітки. Заливка має йти в CSS після `bg-card`. */
    rowClass?: (item: T) => string | undefined
    /** Закріпити колонку ієрархії при горизонтальній прокрутці. */
    stickyTreeColumn?: boolean
    /** Нижче `md` замість таблиці — картки з відступом і шевроном. */
    mobileCards?: boolean
    /** Показує скелетони замість рядків, зберігаючи висоту таблиці. */
    loading?: boolean
    /** Скільки рядків-заглушок показати під час ПЕРШОГО завантаження. */
    skeletonRows?: number
    /** Текст, коли рядків немає. Складніший стан — слот `empty`. */
    emptyText?: string
    /** Доступна назва таблиці для скрінрідера. */
    ariaLabel?: string
  }>(),
  {
    keyRow: 'id',
    childrenField: 'children',
    loadingIds: () => [],
    cardHeight: 96,
    maxHeight: '28rem',
    virtualizeFrom: 100,
    overscan: 5,
    expanded: () => [],
    sort: null,
    density: 'md',
    densityToggle: true,
    settingsVersion: 0,
    selected: () => [],
    selectionBar: true,
    stickyTreeColumn: true,
    skeletonRows: 6,
    emptyText: 'Даних немає',
    ariaLabel: 'Дерево-таблиця',
  },
)

const emit = defineEmits<{
  'update:expanded': [ids: (string | number)[]]
  'update:selected': [keys: (string | number)[]]
  'update:sort': [value: TreeTableSort | null]
  'update:headers': [value: TreeTableHeader[]]
  expand: [payload: { item: T; id: string | number; loaded: boolean }]
  collapse: [payload: { item: T; id: string | number }]
  rowClick: [item: T]
}>()

/*
 * defineSlots із generic="T" обов'язковий: для генеричних компонентів
 * vue-component-meta не читає слоти з шаблону (language-tools#3429), і
 * таблиця API лишилася б без секції «Слоти».
 */
defineSlots<{
  /** `cell-<value>` — власний рендер комірки. Приклад: `#cell-itemsCount`. */
  [key: `cell-${string}`]: (props: { item: T; header: TreeTableHeader; depth: number }) => unknown
  /** `header-<value>` — власний рендер заголовка колонки. */
  [key: `header-${string}`]: (props: { header: TreeTableHeader }) => unknown
  /** Іконка типу вузла перед підписом у колонці ієрархії. */
  icon?: (props: { item: T; depth: number; expanded: boolean; hasChildren: boolean }) => unknown
  /** Підпис у колонці ієрархії замість значення `treeColumn`. */
  label?: (props: { item: T; depth: number; expanded: boolean; hasChildren: boolean }) => unknown
  /** Вміст картки нижче `md`, якщо стандартний список пар не підходить. */
  'mobile-card'?: (props: { item: T; depth: number }) => unknown
  /** Показується замість «Даних немає». */
  empty?: () => unknown
  /**
   * Дії в панелі «Вибрано N». `selected` — усі обрані ключі разом із теками,
   * зокрема з інших сторінок. `clear` знімає виділення.
   */
  'selection-actions'?: (props: { selected: (string | number)[]; clear: () => void }) => unknown
}>()

type Density = NonNullable<typeof props.density>
type Align = NonNullable<TreeTableHeader['align']>

/* ---------------------------------------------------------------- */
/*  Константи                                                       */
/* ---------------------------------------------------------------- */

/** Формат збереженого payload. Піднімає САМ компонент, не споживач. */
const SETTINGS_SCHEMA = 1
/** Ширина колонки прапорців. 44px — мінімальна ціль для пальця. */
const SELECTION_COLUMN_WIDTH = 44
/**
 * Скільки id розгорнутих гілок зберігати.
 *
 * Ключ живе, доки живе браузер, а розгортання накопичується від сеансу до
 * сеансу. Без стелі сховище повзе вгору назавжди.
 */
const EXPANDED_LIMIT = 500
/*
 * Висота контейнера до першого виміру.
 *
 * Та сама формула, що й у браузері, а не окрема гілка: на сервері
 * scrollTop = 0, висота — це число, і діапазон виходить першим екраном.
 * Перший клієнтський рендер дає той самий діапазон, тож гідратація
 * проходить без розбіжностей, а справжня висота приїжджає вже після неї.
 */
const SSR_VIEWPORT = 600

/**
 * Щільність задає ЧИСЛО висоти рядка, а не паддінг.
 *
 * У звичайній таблиці висота виходить із вмісту. Тут вона множиться на
 * індекс у арифметиці вікна, тож мусить бути відома до рендеру — і
 * однаковою на сервері й клієнті. Тому адаптивної пари `{ base, md }`
 * немає: сервер не знає ширини вікна, і будь-яка спроба вгадати її
 * розійшлася б із прередереним HTML на цілі пікселі висоти.
 */
const DENSITY_ROW_HEIGHT: Record<Density, number> = { sm: 30, md: 36 }

// Літерали, а не інтерполяція: JIT Tailwind сканує вихідний код рядками.
const DENSITY_CELL: Record<Density, string> = {
  sm: 'px-2.5 text-xs',
  md: 'px-3 text-sm',
}

const ALIGN_CELL: Record<Align, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
}

/*
 * Кнопка налаштувань у куті шапки — той самий контракт, що в UiTable.
 * Запасна висота смуги — однорядкова шапка без нижньої межі: py-2 плюс
 * рядок text-xs / text-sm. Резерв останньої колонки — лише на дотику, де
 * кнопка видна завжди; з мишею вона з'являється на наведенні.
 */
const CORNER_FALLBACK_HEIGHT: Record<Density, string> = { sm: '2rem', md: '2.25rem' }
const CORNER_RESERVE: Record<Density, string> = { sm: 'pointer-coarse:pe-8', md: 'pointer-coarse:pe-9' }

// Кнопки «Розгорнути / Згорнути всі» в панелі налаштувань. Панель живе у
// двох місцях — кут шапки і рядок над картками, — тож клас один на обидва.
const BRANCH_BUTTON =
  'h-12 flex-1 rounded-control border border-line px-2 text-sm text-muted transition-colors ' +
  'hover:bg-hover hover:text-ink active:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ' +
  'md:h-auto md:py-1.5 md:text-xs'

/*
 * Роздільник рядків — псевдоелемент, а не border.
 *
 * border на <tr> чи <td> входить у висоту рядка, і кожен рядок ставав би
 * на 1px вищим за rowHeight. Арифметика вікна множить rowHeight на
 * індекс, тож розбіжність накопичується — останні екрани дерева поїхали б
 * на пів екрана вгору. З тієї ж причини таблиця — border-separate:
 * злиті межі теж діляться між сусідніми рядками і теж займають місце.
 */
const ROW_SEPARATOR =
  "after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-line after:content-['']"

/*
 * Фокус рядка малюється на КОМІРКАХ — ті самі класи, що в UiTable. Outline
 * на самому <tr> не було видно ніколи: комірки позиційовані (роздільник,
 * sticky), тож малюються поверх нього разом зі своїм непрозорим тлом.
 */
const ROW_FOCUS_RING =
  '[&:focus-visible>td]:shadow-[inset_0_2px_0_var(--ring),inset_0_-2px_0_var(--ring)] ' +
  '[&:focus-visible>td:first-child]:shadow-[inset_2px_2px_0_var(--ring),inset_0_-2px_0_var(--ring)] ' +
  '[&:focus-visible>td:last-child]:shadow-[inset_-2px_2px_0_var(--ring),inset_0_-2px_0_var(--ring)] ' +
  '[&:focus-visible>td:first-child:last-child]:shadow-[inset_0_0_0_2px_var(--ring)]'

/**
 * Невидима зона дотику для шеврона.
 *
 * На відміну від UiButton вертикаль тут `h-full`, а не `h-12`: у рядку
 * 36px зона 45px вилізла б на 4.5px у сусідні рядки з обох боків, і тап
 * по краю рядка N+1 згортав би гілку рядка N. По горизонталі 45px
 * безпечні — ліворуч напрямні, праворуч іконка, обидві некликабельні.
 *
 * select-none: швидкі «розгорнути — згорнути» — це подвійний клік, а він
 * виділяв сусіднє слово.
 */
const CHEVRON_TOUCH =
  'select-none pointer-coarse:after:absolute pointer-coarse:after:left-1/2 pointer-coarse:after:top-1/2 ' +
  'pointer-coarse:after:-translate-x-1/2 pointer-coarse:after:-translate-y-1/2 ' +
  "pointer-coarse:after:content-[''] pointer-coarse:after:h-full pointer-coarse:after:w-12"

/**
 * У картці сусідніх рядків немає, тож висота повна. Зона починається від
 * лівого краю шеврона, а не від центру: ліворуч одразу зона прапорця.
 */
const CARD_CHEVRON_TOUCH =
  'select-none pointer-coarse:after:absolute pointer-coarse:after:left-0 pointer-coarse:after:top-1/2 ' +
  "pointer-coarse:after:-translate-y-1/2 pointer-coarse:after:content-[''] pointer-coarse:after:h-12 pointer-coarse:after:w-12"

/* ---------------------------------------------------------------- */
/*  Доступ до вузла                                                 */
/* ---------------------------------------------------------------- */

const nodeId = (item: T): SelectionKey => item[props.keyRow] as SelectionKey
const nodeChildren = (item: T): T[] | undefined => item[props.childrenField] as T[] | undefined

function nodeHasChildren(item: T): boolean {
  if (props.hasChildren) return props.hasChildren(item)
  return (nodeChildren(item)?.length ?? 0) > 0
}

function cellValue(item: T, key: string): unknown {
  return props.getValue ? props.getValue(item, key) : item[key]
}

function displayValue(item: T, key: string): string {
  const value = cellValue(item, key)
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}

/* ---------------------------------------------------------------- */
/*  Колонки і збережена розкладка                                   */
/* ---------------------------------------------------------------- */

const localHeaders = ref<TreeTableHeader[]>([])
/*
 * Щільність, яку обрав САМ користувач; null — діє `density` споживача. У
 * сховище йде лише вибір: раніше туди потрапляла й типова, тож після
 * першого ж ресайзу колонки споживач уже не міг її змінити.
 */
const chosenDensity = ref<Density | null>(null)
const localDensity = computed<Density>(() => (props.densityToggle && chosenDensity.value) || props.density)

/*
 * Збережена розкладка застосовується ЛИШЕ після монтування.
 *
 * Сторінки прередеряться, і на сервері localStorage немає. Якби клієнт
 * читав сховище вже в setup, ПЕРШИЙ його рендер не збігся б із надісланим
 * HTML: інша кількість <col>, інший порядок заголовків, а через щільність
 * ще й інша висота рядка — тобто інші розпірки й інший діапазон вікна.
 * Ціна — короткий проблиск дефолтної розкладки; уникнути його на
 * прередереній сторінці неможливо.
 */
const isMounted = ref(false)

const treeColumnValue = computed(() => props.treeColumn ?? props.headers[0]?.value ?? '')
const visibleHeaders = computed(() => localHeaders.value.filter((h) => h.visible !== false))
const showSettings = computed(() => !!props.tableId)
const densityCell = computed(() => DENSITY_CELL[localDensity.value])
const columnCount = computed(() => visibleHeaders.value.length + (props.selectable ? 1 : 0))
const hiddenByUser = computed(() => countHiddenByUser(localHeaders.value, props.headers))

const rowHeightPx = computed(() => {
  const explicit = props.rowHeight
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit > 0) return explicit
  return DENSITY_ROW_HEIGHT[localDensity.value]
})

const tableMinWidth = computed(() =>
  columnsMinWidth(visibleHeaders.value, props.selectable ? SELECTION_COLUMN_WIDTH : 0),
)

interface StoredSettings {
  schema: number
  /** Версія дефолтів споживача — приходить із props.settingsVersion. */
  defaults: number
  density?: Density
  headers: StoredColumn[]
}

const settingsKey = () => `tree_table_settings_${props.tableId}`
/*
 * Розгортання живе в ОКРЕМОМУ ключі, а не в одному payload із розкладкою.
 *
 * У них різний час життя: розкладка вмирає від settingsVersion, а
 * розгортання — разом із даними. Один ключ означав би, що зміна дефолтної
 * ширини колонки заразом закриває всім користувачам усі відкриті теки.
 */
const expandedKey = () => `tree_table_expanded_${props.tableId}`

function readStorage(key: string): unknown {
  if (!isMounted.value || typeof localStorage === 'undefined' || !props.tableId) return null
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeStorage(key: string, value: unknown) {
  if (typeof localStorage === 'undefined' || !props.tableId) return
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Квота або приватний режим — не привід валити обробник кліку.
  }
}

function loadSettings(): StoredSettings | null {
  const parsed = readStorage(settingsKey()) as Partial<StoredSettings> | null
  if (!parsed || !Array.isArray(parsed.headers)) return null

  // Споживач змінив свої дефолти — збережене більше не описує ту саму
  // таблицю, і тримати його означало б показувати чужу розкладку.
  if ((parsed.defaults ?? 0) !== props.settingsVersion) return null

  // Старий формат payload. Порядок і видимість — вибір КОРИСТУВАЧА,
  // лишаємо; ширини й щільність належать компоненту — скидаємо.
  if (parsed.schema !== SETTINGS_SCHEMA) {
    return {
      schema: SETTINGS_SCHEMA,
      defaults: props.settingsVersion,
      headers: parsed.headers.map((h) => ({ value: h.value, visible: h.visible })),
    }
  }
  return parsed as StoredSettings
}

function saveSettings() {
  writeStorage(settingsKey(), {
    schema: SETTINGS_SCHEMA,
    defaults: props.settingsVersion,
    density: chosenDensity.value ?? undefined,
    headers: localHeaders.value.map((h) => ({
      value: h.value,
      width: h.width,
      visible: h.visible,
    })),
  } satisfies StoredSettings)
}

function commitHeaders() {
  saveSettings()
  emit('update:headers', localHeaders.value)
}

function reconcile(incoming: TreeTableHeader[]) {
  const settings = loadSettings()
  chosenDensity.value = settings?.density ?? null
  localHeaders.value = mergeColumnSettings(
    incoming,
    settings?.headers ?? null,
    treeColumnValue.value,
  )
}

// tableId у джерелах watch обов'язковий: його часто передають динамічно
// (`shop-${id}`) при сталих headers — без цього наступна сутність
// відкривалася б із розкладкою попередньої.
watch(
  [() => props.headers, () => props.tableId, isMounted],
  ([incoming]) => reconcile(incoming as TreeTableHeader[]),
  { immediate: true, deep: true },
)

/* ---------------------------------------------------------------- */
/*  Розгорнуті гілки                                                */
/* ---------------------------------------------------------------- */

const expandedIds = ref<Set<SelectionKey>>(new Set(props.expanded))

// Копія в джерелі — щоб помітити й `expanded.push(id)`: масив той самий, а
// вміст інший.
watch(
  () => [...props.expanded],
  (ids) => {
    const next = new Set<SelectionKey>(ids)
    if (next.size !== expandedIds.value.size || [...next].some((id) => !expandedIds.value.has(id))) {
      expandedIds.value = next
    }
  },
)

function emitExpanded() {
  emit('update:expanded', [...expandedIds.value])
}

function persistExpanded() {
  if (!props.tableId) return
  writeStorage(expandedKey(), [...expandedIds.value].slice(-EXPANDED_LIMIT))
}

/** Гілки, відкриті зі сховища: ліниві ще мають попросити своїх дітей. */
let restoredIds = new Set<SelectionKey>()

/*
 * Відновлене розгортання перекриває props.expanded — і це навмисно.
 *
 * Споживач передає початковий стан, користувач передає свій. Якби
 * вигравав props, збережене відкривалося б і миттєво закривалося на
 * кожному переході, тобто ключ був би записаний, але не прочитаний.
 */
watch([() => props.tableId, isMounted], ([tableId], [previousId]) => {
  if (!isMounted.value) return
  const stored = tableId ? readStorage(expandedKey()) : null
  restoredIds = new Set(Array.isArray(stored) ? (stored as SelectionKey[]) : [])
  if (restoredIds.size) {
    expandedIds.value = new Set(restoredIds)
    emitExpanded()
    return
  }
  // tableId змінився (`shop-1` → `shop-2`), а збереженого для нової
  // сутності немає: гілки попередньої не мають лишатися відкритими.
  if (previousId !== undefined && previousId !== tableId) {
    expandedIds.value = new Set(props.expanded)
    emitExpanded()
  }
})

function setExpanded(row: TreeRow<T>, next: boolean, silent = false) {
  const ids = new Set(expandedIds.value)
  if (next) {
    if (ids.has(row.id)) return
    ids.add(row.id)
    // `loaded` рятує споживача від повторного визначення того, що
    // компонент уже знає: undefined у children — діти ще не приїхали.
    emit('expand', { item: row.item, id: row.id, loaded: nodeChildren(row.item) !== undefined })
  } else {
    if (!ids.has(row.id)) return
    ids.delete(row.id)
    emit('collapse', { item: row.item, id: row.id })
  }
  expandedIds.value = ids
  if (silent) return
  emitExpanded()
  persistExpanded()
}

function toggle(row: TreeRow<T>) {
  setExpanded(row, !expandedIds.value.has(row.id))
}

/** APG treegrid: `*` розкриває всіх сусідів поточного рівня. */
function expandSiblings(row: TreeRow<T>) {
  for (const candidate of flatRows.value) {
    if (candidate.depth !== row.depth) continue
    if (candidate.parentId !== row.parentId) continue
    if (!candidate.hasChildren) continue
    setExpanded(candidate, true, true)
  }
  emitExpanded()
  persistExpanded()
}

function walkTree(nodes: T[], visit: (item: T) => void) {
  for (const item of nodes) {
    visit(item)
    const children = nodeChildren(item)
    if (children?.length) walkTree(children, visit)
  }
}

function expandAll() {
  const ids = new Set<SelectionKey>()
  const unloaded: T[] = []
  walkTree(props.items, (item) => {
    if (!nodeHasChildren(item)) return
    const id = nodeId(item)
    ids.add(id)
    if (!expandedIds.value.has(id) && nodeChildren(item) === undefined) unloaded.push(item)
  })
  expandedIds.value = ids
  /*
   * Ліниві гілки, відкриті вперше, мають дістати `expand` з loaded: false
   * — так само, як від кліку. Без цього «розгорнути все» лишало б їх
   * відкритими й порожніми без жодного сигналу споживачу, і діти не
   * приїхали б ніколи.
   */
  for (const item of unloaded) emit('expand', { item, id: nodeId(item), loaded: false })
  emitExpanded()
  persistExpanded()
}

function collapseAll() {
  expandedIds.value = new Set()
  emitExpanded()
  persistExpanded()
}

/* ---------------------------------------------------------------- */
/*  Сортування                                                      */
/* ---------------------------------------------------------------- */

const internalSort = ref<TreeTableSort | null>(props.sort)
watch(
  () => props.sort,
  (value) => {
    internalSort.value = value ?? null
  },
)

const comparator = computed(() => {
  const sort = internalSort.value
  if (!sort || props.serverSort) return null
  const direction = sort.dir === 'asc' ? 1 : -1
  return (a: T, b: T) => compareValues(cellValue(a, sort.by), cellValue(b, sort.by), direction)
})

function applySort(next: TreeTableSort | null) {
  internalSort.value = next
  emit('update:sort', next)
}

function toggleSort(header: TreeTableHeader) {
  if (!header.sortable) return
  const current = internalSort.value
  let next: TreeTableSort | null
  if (current?.by !== header.value) next = { by: header.value, dir: header.defaultSortDir ?? 'asc' }
  else if (current.dir === (header.defaultSortDir ?? 'asc'))
    next = { by: header.value, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  // Третій клік скидає сортування — інакше повернутися до вихідного
  // порядку можна лише перезавантаженням сторінки.
  else next = null
  applySort(next)
}

function ariaSort(header: TreeTableHeader): 'ascending' | 'descending' | 'none' | undefined {
  if (!header.sortable) return undefined
  if (internalSort.value?.by !== header.value) return 'none'
  return internalSort.value.dir === 'asc' ? 'ascending' : 'descending'
}

// Колонки для сортування над картками — див. table/MobileSort. Схована
// колонка лишається у списку, поки дерево нею відсортоване: інакше
// select показував би порожнє поле замість діючого порядку.
const mobileSortHeaders = computed(() =>
  props.mobileCards
    ? localHeaders.value.filter(
        (header) => header.sortable && (header.visible !== false || header.value === internalSort.value?.by),
      )
    : [],
)

/* ---------------------------------------------------------------- */
/*  Плоский зріз і вікно                                            */
/* ---------------------------------------------------------------- */

const flatRows = computed<TreeRow<T>[]>(() =>
  flattenTree(props.items, {
    getId: nodeId,
    getChildren: nodeChildren,
    hasChildren: nodeHasChildren,
    isExpanded: (id) => expandedIds.value.has(id),
    compare: comparator.value,
  }),
)

const loadingSet = computed(() => new Set<SelectionKey>(props.loadingIds))

/*
 * Відновлена зі сховища лінива гілка теж просить дітей. Раніше `expand`
 * ішов лише від кліку, і після перезавантаження тека стояла відкрита й
 * порожня. Подія чекає на сам рядок: дерево часто приїжджає пізніше за
 * монтування, а глибша тека з'являється лише разом із дітьми верхньої.
 */
watch(flatRows, (rows) => {
  if (!restoredIds.size) return
  for (const row of rows) {
    if (!row.expanded || !restoredIds.delete(row.id)) continue
    if (nodeChildren(row.item) !== undefined || loadingSet.value.has(row.id)) continue
    emit('expand', { item: row.item, id: row.id, loaded: false })
  }
})

/*
 * Поріг — це кількість рядків, і саме тому він безпечний.
 *
 * Порівняння props із даними однакове на сервері й клієнті. Поставити
 * віртуалізацію в залежність від isMounted чи matchMedia означало б
 * рендерити на сервері одне тіло таблиці, а в першому клієнтському
 * рендері — інше.
 */
const isVirtual = computed(() => flatRows.value.length >= props.virtualizeFrom)

const scrollEl = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const scrollLeft = ref(0)
const viewportWidth = ref(0)
const cardEl = ref<HTMLElement | null>(null)
const cardScrollTop = ref(0)

/*
 * null — ще не міряли (SSR і перший клієнтський рендер);
 * 0 — ResizeObserver віддав нульовий бокс, тобто контейнер під
 *     display:none, і рендерити в ньому нічого не треба;
 * > 0 — справжня висота.
 *
 * Нуль — ОКРЕМИЙ стан, а не менша висота. Саме через це розкладку для
 * мобільних карток обирає CSS, а не JS: обидва контейнери є в DOM, і той,
 * що прихований, спорожнюється виміром, а не брейкпойнтом.
 */
const tableMeasured = shallowRef<number | null>(null)
const cardMeasured = shallowRef<number | null>(null)

const viewportHeight = computed(() => tableMeasured.value ?? SSR_VIEWPORT)
const cardViewportHeight = computed(() => cardMeasured.value ?? SSR_VIEWPORT)

const fullRange = computed(() => ({
  start: 0,
  end: flatRows.value.length - 1,
  topPad: 0,
  bottomPad: 0,
}))

const range = computed(() =>
  isVirtual.value
    ? windowRange(
        flatRows.value.length,
        rowHeightPx.value,
        scrollTop.value,
        viewportHeight.value,
        props.overscan,
      )
    : fullRange.value,
)

const cardRange = computed(() =>
  isVirtual.value
    ? windowRange(
        flatRows.value.length,
        props.cardHeight,
        cardScrollTop.value,
        cardViewportHeight.value,
        props.overscan,
      )
    : fullRange.value,
)

const visibleRows = computed(() => flatRows.value.slice(range.value.start, range.value.end + 1))
const visibleCards = computed(() =>
  flatRows.value.slice(cardRange.value.start, cardRange.value.end + 1),
)

/*
 * Без ResizeObserver нуль трактується як «не міряли».
 *
 * Нуль означає «контейнер прихований» ЛИШЕ там, де є хто повідомити про
 * зворотну зміну. У середовищі без ResizeObserver (happy-dom, старі
 * рушії) clientHeight дорівнює нулю завжди, і довіра до нього дала б
 * назавжди порожню таблицю. Зайві рядки — краща помилка.
 */
const hasResizeObserver = typeof ResizeObserver !== 'undefined'

function measureTable() {
  const el = scrollEl.value
  if (!el) return
  scrollTop.value = el.scrollTop
  scrollLeft.value = el.scrollLeft
  viewportWidth.value = el.clientWidth
  if (el.clientHeight > 0 || hasResizeObserver) tableMeasured.value = el.clientHeight
  keepFocus(el, rowEls)
}

function measureCards() {
  const el = cardEl.value
  if (!el) return
  cardScrollTop.value = el.scrollTop
  if (el.clientHeight > 0 || hasResizeObserver) cardMeasured.value = el.clientHeight
  keepFocus(el, cardEls)
}

const canScrollLeft = computed(() => scrollLeft.value > 1)

/*
 * Зсув закріпленої колонки ієрархії: за колонкою прапорців вона стоїть
 * ДРУГОЮ, і left-0 накривав би прапорці при першій же горизонтальній
 * прокрутці. Тож прапорці теж закріплені на 0, а дерево — одразу за ними.
 */
const treeStickyStyle = computed(() =>
  props.stickyTreeColumn ? { left: `${props.selectable ? SELECTION_COLUMN_WIDTH : 0}px` } : undefined,
)
const isTreeSticky = (header: TreeTableHeader) =>
  header.value === treeColumnValue.value && props.stickyTreeColumn
const canScrollRight = computed(
  () => tableMinWidth.value - viewportWidth.value - scrollLeft.value > 1,
)

/*
 * Висота шапки для смуги під кнопкою налаштувань. Міряється, а не
 * виводиться зі щільності: колонка прапорців і власні `header-*` слоти
 * роблять шапку вищою за розрахункову. Мінус 1px — лінія під шапкою.
 */
const headEl = ref<HTMLElement | null>(null)
const headHeight = ref(0)

const cornerStyle = computed(() => ({
  height: headHeight.value > 0 ? `${headHeight.value - 1}px` : CORNER_FALLBACK_HEIGHT[localDensity.value],
}))

/*
 * scroll-padding — рівно висота шапки. Вона липка, а браузер про sticky не
 * знає: доскролюючи до рядка чи прапорця вгорі, він ставив їх ПІД шапку.
 */
const scrollStyle = computed(() => ({
  maxHeight: props.maxHeight === 'none' ? undefined : props.maxHeight,
  scrollPaddingTop: headHeight.value > 0 ? `${headHeight.value}px` : undefined,
}))

let observer: ResizeObserver | null = null

onMounted(() => {
  isMounted.value = true
  void nextTick(() => {
    measureTable()
    measureCards()
  })
  /*
   * ResizeObserver, а не лише window.resize: згортання сайдбара міняє
   * ширину контейнера без жодної події вікна, а перемикання мобільної
   * розкладки міняє висоту прихованого контейнера на нуль — теж без неї.
   */
  if (hasResizeObserver) {
    observer = new ResizeObserver((entries) => {
      measureTable()
      measureCards()
      for (const entry of entries) {
        if (entry.target !== headEl.value) continue
        // borderBoxSize дробовий і не бачить scale предка — див. UiTable.
        headHeight.value = entry.borderBoxSize?.[0]?.blockSize ?? (entry.target as HTMLElement).offsetHeight
      }
    })
    if (scrollEl.value) observer.observe(scrollEl.value)
    if (cardEl.value) observer.observe(cardEl.value)
    if (headEl.value) observer.observe(headEl.value)
  }
  window.addEventListener('resize', measureTable, { passive: true })
  window.addEventListener('resize', measureCards, { passive: true })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  if (typeof document === 'undefined') return
  window.removeEventListener('resize', measureTable)
  window.removeEventListener('resize', measureCards)
})

// Шапка входить у висоту вмісту: без неї межа виходила на рядок меншою, і
// End лишав останній рядок під нижнім краєм.
function maxScrollTop() {
  return Math.max(0, headHeight.value + flatRows.value.length * rowHeightPx.value - viewportHeight.value)
}

/*
 * Позиція КЛАМИТЬСЯ, а не скидається в нуль: згортання однієї гілки в
 * дереві на пів тисячі рядків лишає решту на місці, і телепорт на початок
 * був би гіршим багом за той, який скидання лікує.
 */
watch([() => flatRows.value.length, rowHeightPx], () => {
  const el = scrollEl.value
  if (!el) return
  const max = maxScrollTop()
  if (el.scrollTop > max) {
    el.scrollTop = max
    scrollTop.value = max
  }
})

/* ---------------------------------------------------------------- */
/*  Клавіатура: roving tabindex по видимих рядах                    */
/* ---------------------------------------------------------------- */

/*
 * Посилання на рядки ключуються ID, а не індексом.
 *
 * Індексований масив, як у UiTree, ламається щойно індекс перестає
 * збігатися з позицією у зрізі — тобто з першою ж прокруткою. Функція-ref
 * сама прибирає за собою: Vue викликає її з null при демонтажі рядка.
 */
const rowEls = new Map<SelectionKey, HTMLElement>()
const cardEls = new Map<SelectionKey, HTMLElement>()

function setRowEl(id: SelectionKey, el: unknown) {
  if (el) rowEls.set(id, el as HTMLElement)
  else rowEls.delete(id)
}

function setCardEl(id: SelectionKey, el: unknown) {
  if (el) cardEls.set(id, el as HTMLElement)
  else cardEls.delete(id)
}

const activeId = shallowRef<SelectionKey | null>(null)

/*
 * Хто заступає активний рядок, що зник.
 *
 * Згорнули предка (клік по шеврону, «Згорнути все») — НАЙБЛИЖЧИЙ видимий
 * предок, а не початок списку. Інакше після згортання глибокої гілки
 * клавіатурний користувач опинявся б на першому корені й шукав місце, де
 * щойно був, заново. Якщо ж тека над рядком відкрита, його видалили або
 * відфільтрували, і місце бере сусід: наступний, а за ним — попередній.
 */
function replacementFor(id: SelectionKey, previous: TreeRow<T>[], rows: TreeRow<T>[]) {
  const gone = previous.find((row) => row.id === id)
  if (!gone) return undefined
  const left = new Map(rows.map((row) => [row.id, row]))

  let parent = previous[gone.parentIndex]
  while (parent && !left.has(parent.id)) parent = previous[parent.parentIndex]
  const ancestor = parent && left.get(parent.id)
  if (ancestor && !ancestor.expanded) return ancestor

  const nearest = [...previous.slice(gone.index + 1), ...previous.slice(0, gone.index).reverse()]
  const neighbour = nearest.find((row) => left.has(row.id))
  return neighbour && left.get(neighbour.id)
}

watch(
  flatRows,
  (rows, previous) => {
    const current = activeId.value
    if (current !== null && rows.some((row) => row.id === current)) return
    const next = (current !== null && previous && replacementFor(current, previous, rows)) || rows[0]
    const focused =
      current !== null && [rowEls, cardEls].some((els) => els.get(current)?.contains(document.activeElement))
    activeId.value = next?.id ?? null
    // Вузол рядка йде з DOM, і без цього фокус падав би на <body>.
    if (focused && next) focusRow(next.index)
  },
  { immediate: true },
)

/*
 * Рядок із tabindex=0. Активний виїжджає з вікна разом із прокруткою, і
 * тоді жоден рядок у DOM не мав нуля: Tab проскакував дерево повністю.
 * Замісник — перший рядок, який видно.
 */
function tabStop(rows: TreeRow<T>[], top: number, height: number): SelectionKey | null {
  if (rows.some((row) => row.id === activeId.value)) return activeId.value
  return (rows.find((row) => row.index * height >= top) ?? rows[rows.length - 1])?.id ?? null
}

const tabbableRowId = computed(() => tabStop(visibleRows.value, scrollTop.value, rowHeightPx.value))
const tabbableCardId = computed(() => tabStop(visibleCards.value, cardScrollTop.value, props.cardHeight))

/** Контейнер тримає фокус замість рядка, що виїхав із вікна. */
const holdsFocus = shallowRef(false)

/*
 * Сфокусований рядок виїхав із вікна — його вузла більше немає, і фокус
 * падав на <body>: стрілка гортала сторінку, а Tab починав із шапки сайту.
 * Доки рядка немає, фокус тримає контейнер; щойно той повернувся —
 * віддає назад.
 */
function keepFocus(box: HTMLElement, els: Map<SelectionKey, HTMLElement>) {
  const focused = document.activeElement
  if (!isVirtual.value || !box.contains(focused)) return
  const id =
    focused === box
      ? holdsFocus.value ? activeId.value : null
      : [...els].find(([, el]) => el.contains(focused))?.[0] ?? null
  if (id === null) return
  void nextTick(() => {
    const el = els.get(id)
    if (el) {
      if (document.activeElement === box) el.focus({ preventScroll: true })
      return
    }
    activeId.value = id
    holdsFocus.value = true
    box.focus({ preventScroll: true })
  })
}

const prefersReducedMotion = useReducedMotion()

function clampScrollTop(value: number) {
  return Math.min(maxScrollTop(), Math.max(0, value))
}

function focusRow(index: number) {
  const row = flatRows.value[index]
  if (!row) return
  activeId.value = row.id

  /*
   * Рядок за межами вікна ще НЕ існує в DOM, і focus() по ньому — no-op.
   *
   * Вікно зсувається ПРИСВОЄННЯМ scrollTop.value, а не через
   * el.scrollTo(): подія scroll прилетіла б лише наступним кадром, а
   * діапазон рахується від scrollTop.value — тобто саме присвоєння
   * синхронно вводить рядок у рендер. Анімації тут теж немає: focus()
   * посеред плавної прокрутки скасовує її, і рядок лишається за кадром.
   */
  // Таблиця прихована (mobileCards нижче md) рівно тоді, коли її вимір —
  // нуль, а картки при цьому мають висоту. Обидва нулі (середовище без
  // розкладки, як happy-dom) — не привід іти в картки: там нікого немає.
  const tableHidden = tableMeasured.value === 0 && (cardMeasured.value ?? 0) > 0

  if (isVirtual.value && !tableHidden && (index < range.value.start || index > range.value.end)) {
    const top = clampScrollTop(index * rowHeightPx.value - (viewportHeight.value - rowHeightPx.value) / 2)
    scrollTop.value = top
    if (scrollEl.value) scrollEl.value.scrollTop = top
  }

  if (isVirtual.value && tableHidden && (index < cardRange.value.start || index > cardRange.value.end)) {
    const maxTop = Math.max(0, flatRows.value.length * props.cardHeight - cardViewportHeight.value)
    const top = Math.min(
      maxTop,
      Math.max(0, index * props.cardHeight - (cardViewportHeight.value - props.cardHeight) / 2),
    )
    cardScrollTop.value = top
    if (cardEl.value) cardEl.value.scrollTop = top
  }

  // preventScroll обов'язковий: без нього браузер сам доскролює до рядка
  // і б'ється з нашим scrollTop — видно як подвійний стрибок. Рядок, що вже
  // Є в DOM, але стоїть за краєм (запас вікна, коротка таблиця без вікна,
  // maxHeight="none"), показує scrollIntoView: він рухає рівно на нестачу.
  void nextTick(() => {
    const target = tableHidden
      ? (cardEls.get(row.id) ?? rowEls.get(row.id))
      : (rowEls.get(row.id) ?? cardEls.get(row.id))
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  })
}

/*
 * Пошук набором: літери переводять фокус на наступний рядок, чий підпис у
 * колонці ієрархії починається з набраного (APG treegrid). Буфер живе
 * 600 мс, тож «ан» знаходить «Аналітика», а не два різні рядки на «а» і
 * «н».
 */
let typeahead = ''
let typeaheadTimer: ReturnType<typeof setTimeout> | undefined

function findByLabel(row: TreeRow<T>, prefix: string): number {
  const rows = flatRows.value
  const total = rows.length
  // Одна літера — шукаємо з НАСТУПНОГО рядка (повторне натискання
  // циклює збіги); довший префікс — з поточного, бо він уточнює.
  const startAt = prefix.length > 1 ? row.index : row.index + 1
  for (let step = 0; step < total; step++) {
    const index = (startAt + step) % total
    const label = displayValue(rows[index]!.item, treeColumnValue.value).toLocaleLowerCase(uiLocale())
    if (label.startsWith(prefix)) return index
  }
  return -1
}

function onTypeahead(row: TreeRow<T>, key: string) {
  if (typeaheadTimer) clearTimeout(typeaheadTimer)
  typeahead += key.toLocaleLowerCase(uiLocale())
  typeaheadTimer = setTimeout(() => (typeahead = ''), 600)
  const index = findByLabel(row, typeahead)
  if (index >= 0) focusRow(index)
}

onBeforeUnmount(() => {
  if (typeaheadTimer) clearTimeout(typeaheadTimer)
})

function onRowKeydown(event: KeyboardEvent, row: TreeRow<T>) {
  // Shift, затиснутий під час кліку мишею, клавіатури не стосується.
  pendingShift.value = false

  /*
   * Клавіші з вкладених контролів — не команди рядка.
   *
   * Слот комірки може містити кнопку чи поле. Без цієї перевірки Enter
   * на кнопці «Видалити» активував рядок, а сам клік гасився через
   * preventDefault; у полі вводу стрілки рухали рядки замість каретки.
   * Прапорець виділення — виняток: стрілки з нього мають рухати рядки,
   * а Space він обробляє сам (нативно), і toggleRow приходить через
   * update:modelValue.
   */
  const target = event.target as HTMLElement
  if (target !== event.currentTarget) {
    const control = target.closest<HTMLElement>(
      'button, a[href], input, select, textarea, [contenteditable]:not([contenteditable="false"])',
    )
    if (control) {
      const tag = control.tagName
      const type = (control as HTMLInputElement).type
      const editsText =
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        control.isContentEditable ||
        (tag === 'INPUT' && type !== 'checkbox' && type !== 'radio')
      if (editsText) return
      if (event.key === 'Enter' || event.key === ' ' || event.key.length === 1) return
    }
  }

  // Ctrl/Cmd+A — усе дерево, Escape — зняти вибір. `code`, а не `key`:
  // на українській розкладці key дає «ф», і хоткей не спрацьовував би.
  if (props.selectable && (event.ctrlKey || event.metaKey) && event.code === 'KeyA') {
    event.preventDefault()
    toggleAll(true)
    return
  }
  if (event.key === 'Escape' && props.selectable && props.selected.length) {
    event.preventDefault()
    // stopPropagation: інакше той самий Escape закриє ще й модалку, у
    // якій стоїть таблиця, — а користувач хотів лише зняти вибір.
    event.stopPropagation()
    clearSelection()
    return
  }
  // Alt+← чи Cmd+← — це «Назад» браузера, а не батьківський рядок.
  if (event.altKey || event.ctrlKey || event.metaKey) return

  const last = flatRows.value.length - 1
  const page = Math.max(1, Math.floor(viewportHeight.value / rowHeightPx.value) - 1)

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      focusRow(Math.min(last, row.index + 1))
      return
    case 'ArrowUp':
      event.preventDefault()
      focusRow(Math.max(0, row.index - 1))
      return
    case 'PageDown':
      event.preventDefault()
      focusRow(Math.min(last, row.index + page))
      return
    case 'PageUp':
      event.preventDefault()
      focusRow(Math.max(0, row.index - page))
      return
    case 'Home':
      event.preventDefault()
      focusRow(0)
      return
    case 'End':
      event.preventDefault()
      focusRow(last)
      return
    case 'ArrowRight':
      event.preventDefault()
      if (row.hasChildren && !row.expanded) setExpanded(row, true)
      else if (row.hasChildren && row.index < last) focusRow(row.index + 1)
      return
    case 'ArrowLeft':
      event.preventDefault()
      // parentIndex порахований у обході: без нього тут був би пошук по
      // всьому списку на кожне натискання при автоповторі.
      if (row.hasChildren && row.expanded) setExpanded(row, false)
      else if (row.parentIndex >= 0) focusRow(row.parentIndex)
      return
    case '*':
      event.preventDefault()
      expandSiblings(row)
      return
    case 'Enter':
      event.preventDefault()
      activate(row)
      return
    case ' ':
      // Space без preventDefault прокручує контейнер замість дії.
      event.preventDefault()
      // Посеред набору пробіл — частина підпису («Розділ 4»), а не команда.
      if (typeahead && findByLabel(row, `${typeahead} `) >= 0) onTypeahead(row, ' ')
      else if (props.selectable) toggleRow(row, !rowSelection(row).checked)
      else activate(row)
      return
    default:
      if (event.key.length === 1) {
        event.preventDefault()
        onTypeahead(row, event.key)
      }
  }
}

// Фокус тримає контейнер (див. keepFocus) — клавіші все одно йдуть
// активному рядку, і стрілка повертає до нього.
function onContainerKeydown(event: KeyboardEvent) {
  const row = holdsFocus.value && flatRows.value.find((candidate) => candidate.id === activeId.value)
  if (row) onRowKeydown(event, row)
}

function activate(row: TreeRow<T>) {
  if (props.rowClickable) emit('rowClick', row.item)
  else if (row.hasChildren) toggle(row)
}

function onRowClick(event: MouseEvent, row: TreeRow<T>) {
  activeId.value = row.id
  if (fromNestedControl(event) || selectingTextIn(event.currentTarget as Element | null)) return
  if (props.expandOnClick && row.hasChildren) toggle(row)
  if (props.rowClickable) emit('rowClick', row.item)
}

/* ---------------------------------------------------------------- */
/*  Каскадне виділення                                              */
/* ---------------------------------------------------------------- */

/*
 * Індекс піддерев будується лише за увімкненого виділення: це повний
 * обхід дерева, включно зі згорнутими гілками, і платити за нього там,
 * де прапорців немає, немає за що.
 */
const selectionIndex = computed<TreeKeyIndex | null>(() =>
  props.selectable ? indexTree(props.items, { getId: nodeId, getChildren: nodeChildren }) : null,
)

const nodeById = computed(() => {
  const map = new Map<SelectionKey, T>()
  if (props.selectable && props.selectableRow) {
    walkTree(props.items, (item) => map.set(nodeId(item), item))
  }
  return map
})

function canSelectId(id: SelectionKey) {
  if (!props.selectableRow) return true
  const item = nodeById.value.get(id)
  return item ? props.selectableRow(item) : false
}

const selectedSet = computed(() => new Set<SelectionKey>(props.selected))
const selectedCount = computed(() => props.selected.length)

/*
 * «Обрати всі» рахується по ВСЬОМУ дереву, а не по видимих рядках.
 *
 * У UiTable «сторінка» дорівнює видимому, бо там видиме і є весь набір.
 * У дереві прив'язка до видимого зробила б сенс прапорця залежним від
 * того, які теки випадково відкриті: та сама галочка означала б різне до
 * і після розгортання гілки.
 */
const allSelectableKeys = computed(() => {
  const index = selectionIndex.value
  if (!index) return []
  return props.selectableRow ? index.all.filter(canSelectId) : index.all
})

const headerSelection = computed(() =>
  selectionState(allSelectableKeys.value, selectedSet.value),
)

const NO_SELECTION = { checked: false, indeterminate: false } as const

/*
 * Стан прапорця рахується ОДИН раз на видимий рядок, а не на кожне
 * звернення з шаблону. Шаблон питає його чотири рази на рядок (клас,
 * aria-selected, галочка, indeterminate), а branchSelection проходить
 * усіх нащадків — для кореня з десятьма тисячами вузлів це чотири обходи
 * на кожен рендер кожного видимого рядка.
 */
const selectionByRow = computed(() => {
  const map = new Map<SelectionKey, { checked: boolean; indeterminate: boolean }>()
  const index = selectionIndex.value
  if (!index) return map
  for (const row of visibleRows.value) map.set(row.id, branchSelection(index, row.id, selectedSet.value))
  for (const row of visibleCards.value) {
    if (!map.has(row.id)) map.set(row.id, branchSelection(index, row.id, selectedSet.value))
  }
  return map
})

function rowSelection(row: TreeRow<T>): { checked: boolean; indeterminate: boolean } {
  const index = selectionIndex.value
  if (!index) return NO_SELECTION
  return selectionByRow.value.get(row.id) ?? branchSelection(index, row.id, selectedSet.value)
}

function toggleAll(next: boolean) {
  const keys = allSelectableKeys.value
  emit(
    'update:selected',
    next ? unionKeys(props.selected, keys) : subtractKeys(props.selected, keys),
  )
}

/*
 * UiCheckbox емітить `update:modelValue: [boolean]` без об'єкта події,
 * тож shiftKey звідти не дістати. Ловимо його на комірці, поки
 * натискання ще не перетворилось на зміну.
 */
const pendingShift = shallowRef(false)

/*
 * Shift+клік розширює і виділення ТЕКСТУ від попереднього кліку. Гасимо
 * його лише на цьому жесті: select-none на всьому дереві, що стояв тут
 * раніше, забороняв копіювати з нього будь-що.
 */
function onSelectionMousedown(event: MouseEvent) {
  if (event.shiftKey) event.preventDefault()
}

/** Останнє перемикання без Shift: рядок і стан, який він отримав. */
let selectionAnchor: { id: SelectionKey; checked: boolean } | null = null

function toggleRow(row: TreeRow<T>, next: boolean) {
  const index = selectionIndex.value
  const anchor = pendingShift.value ? selectionAnchor : null
  pendingShift.value = false
  if (!index || !canSelectId(row.id)) return

  // Порядок ПОКАЗУ, а не порядок даних: Shift виділяє те, що видно між
  // двома рядками — з урахуванням сортування й згорнутих гілок. Якір, якого
  // вже не видно, діапазону не дає — це звичайний клік.
  const ordered = anchor ? flatRows.value.filter((r) => canSelectId(r.id)).map((r) => r.id) : []
  let ids = [row.id]
  let checked = next
  if (anchor && ordered.includes(anchor.id)) {
    ids = keysBetween(ordered, anchor.id, row.id)
    checked = anchor.checked
  } else {
    selectionAnchor = { id: row.id, checked: next }
  }

  /*
   * Зняття забирає і ПРЕДКІВ: позначена тека означає «обрано все
   * всередині». Доки вона лишалась у наборі, звірка нижче доливала щойно
   * зняту дитину назад, і зняти її було неможливо.
   */
  const branch = ids.flatMap((id) => branchKeys(index, id, canSelectId))
  emit(
    'update:selected',
    checked
      ? unionKeys(props.selected, branch)
      : subtractKeys(props.selected, [...branch, ...ids.flatMap((id) => index.ancestors.get(id) ?? [])]),
  )
}

function clearSelection() {
  selectionAnchor = null
  if (props.selected.length) emit('update:selected', [])
}

/** Гілки, чиїх дітей ще не завантажено. */
const unloadedIds = computed(() => {
  const ids = new Set<SelectionKey>()
  if (!props.selectable) return ids
  walkTree(props.items, (item) => {
    if (nodeHasChildren(item) && nodeChildren(item) === undefined) ids.add(nodeId(item))
  })
  return ids
})

/** Гілки набору, чий вміст уже звірено. Решта ще чекає на своїх дітей. */
let settled = new Set<SelectionKey>()

/*
 * Звірка набору з даними: позначена тека означає «обрано все всередині».
 *
 * У лінивому режимі тека позначається тоді, коли її дітей ще немає, тож
 * щойно завантажені доливаються — саме їх користувач і мав на увазі. Решта
 * нових вузлів — ні: тека, позначена під фільтром, після його зняття мовчки
 * забирала в набір усе, чого користувач не бачив, а набір іде в «видалити
 * обране». Така тека виходить із набору й показується частковою.
 */
watch(
  [selectionIndex, () => [...props.selected], unloadedIds],
  ([index, selected, unloaded], [, previousSelected]) => {
    if (!index) return
    const isLoaded = (id: SelectionKey) => index.descendants.has(id) && !unloaded.has(id)
    const whole = (ids: SelectionKey[]) => {
      const chosen = new Set(ids)
      return ids.filter(
        (id) => !index.descendants.get(id)?.some((child) => !chosen.has(child) && canSelectId(child)),
      )
    }

    // Перший прогін лише запам'ятовує: початковий набір задав споживач.
    if (!previousSelected) {
      settled = new Set(whole(selected).filter(isLoaded))
      return
    }

    const arrived = selected.filter((id) => !settled.has(id) && isLoaded(id))
    const filled = unionKeys(selected, reconcileLazySelection(arrived, index, canSelectId))
    const next = whole(filled)
    settled = new Set(next.filter((id) => settled.has(id) || isLoaded(id)))
    if (filled.length > selected.length || next.length < filled.length) emit('update:selected', next)
  },
  { immediate: true },
)

/** Доступне ім'я прапорця рядка. Голе «Обрати рядок» нічого не розрізняє. */
function rowSelectionLabel(row: TreeRow<T>): string {
  return uiText('Обрати гілку {name}', { name: displayValue(row.item, treeColumnValue.value) })
}

/* ---------------------------------------------------------------- */
/*  Ресайз колонок                                                  */
/* ---------------------------------------------------------------- */

const resizing = ref<{ value: string; startX: number; startWidth: number } | null>(null)

function isResizable(header: TreeTableHeader) {
  return (header.resizable ?? true) && !header.flex
}

function patchHeader(value: string, patch: Partial<TreeTableHeader>) {
  const index = localHeaders.value.findIndex((h) => h.value === value)
  if (index === -1) return
  localHeaders.value[index] = { ...localHeaders.value[index]!, ...patch }
}

function onResizeStart(event: PointerEvent, header: TreeTableHeader) {
  // Права кнопка відкриває меню браузера, а не тягне межу.
  if (event.button !== 0 || !isResizable(header)) return
  // Без цього pointerdown на хваті долетить до кнопки сортування в тому
  // самому <th>, і кожен ресайз перемикав би сортування.
  event.preventDefault()
  event.stopPropagation()
  try {
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  } catch {
    // Захоплення — оптимізація, а не умова роботи.
  }
  resizing.value = {
    value: header.value,
    startX: event.clientX,
    startWidth: header.width ?? COLUMN_DEFAULT_WIDTH,
  }
}

function onResizeMove(event: PointerEvent) {
  const state = resizing.value
  if (!state) return
  patchHeader(state.value, { width: clampWidth(state.startWidth + (event.clientX - state.startX)) })
}

function onResizeEnd() {
  if (!resizing.value) return
  resizing.value = null
  // Один запис у localStorage на весь жест, а не на кожен pointermove.
  commitHeaders()
}

function resetWidth(header: TreeTableHeader) {
  const original = props.headers.find((h) => h.value === header.value)
  patchHeader(header.value, { width: original?.width ?? COLUMN_DEFAULT_WIDTH })
  commitHeaders()
}

function onSettingsHeaders(next: TreeTableHeader[]) {
  localHeaders.value = next
  commitHeaders()
}

function onSettingsDensity(next: Density) {
  chosenDensity.value = next
  saveSettings()
}

function resetAll() {
  if (typeof localStorage !== 'undefined' && props.tableId) {
    try {
      localStorage.removeItem(settingsKey())
    } catch {
      // див. writeStorage
    }
  }
  reconcile(props.headers)
  emit('update:headers', localHeaders.value)
}

/* ---------------------------------------------------------------- */
/*  Стан порожнечі                                                  */
/* ---------------------------------------------------------------- */

const showSkeleton = computed(() => props.loading && props.items.length === 0)
const showEmpty = computed(() => !props.loading && flatRows.value.length === 0)

function alignClass(header: TreeTableHeader) {
  return ALIGN_CELL[header.align ?? 'left']
}

/** Поля картки: колонка ієрархії в ній — заголовок. */
const cardHeaders = computed(() =>
  visibleHeaders.value.filter((header) => header.value !== treeColumnValue.value),
)

/** Відступ картки: та сама глибина, але без напрямних — на 375px вони зайві. */
function cardIndent(depth: number) {
  return { paddingLeft: `${depth * 1 + 0.75}rem` }
}

function scrollToIndex(index: number) {
  const el = scrollEl.value
  if (!el || !flatRows.value.length) return
  const normalized = Math.min(
    flatRows.value.length - 1,
    Math.max(0, Math.floor(Number.isFinite(index) ? index : 0)),
  )
  const top = clampScrollTop(
    normalized * rowHeightPx.value - viewportHeight.value / 2 + rowHeightPx.value / 2,
  )
  scrollTop.value = top
  el.scrollTo({ top, behavior: prefersReducedMotion.value ? 'auto' : 'smooth' })
}

function scrollToKey(key: string | number) {
  const index =
    selectionIndex.value ?? indexTree(props.items, { getId: nodeId, getChildren: nodeChildren })
  const chain = index.ancestors.get(key)
  if (!chain) return false
  if (chain.length) {
    const ids = new Set(expandedIds.value)
    for (const id of chain) ids.add(id)
    expandedIds.value = ids
    emitExpanded()
    persistExpanded()
  }
  void nextTick(() => {
    const at = flatRows.value.findIndex((row) => row.id === key)
    if (at >= 0) focusRow(at)
  })
  return true
}

defineExpose({
  /** Прокрутити до рядка за номером у ПЛОСКОМУ списку видимих рядків. */
  scrollToIndex,
  /** Розгорнути предків вузла і перейти до нього. `false`, якщо вузла немає. */
  scrollToKey,
  /** Розгорнути всі гілки. Повний обхід дерева — дорого на великих даних. */
  expandAll,
  /** Згорнути всі гілки. */
  collapseAll,
  /** Зняти виділення. Потрібне після успішної масової дії. */
  clearSelection,
})
</script>

<template>
  <!--
    w-full + min-w-0 на корені обов'язкові, а не косметика.

    Таблиця має інлайновий min-width (сума ширин колонок), і горизонтальну
    прокрутку бере на себе контейнер із overflow-auto. Але у flex- або
    grid-батька цей корінь стає елементом з min-width: auto, тобто
    відмовляється стискатись вужче за власний min-content — а той тягнеться
    саме з min-width таблиці. Контейнер прокрутки при цьому не спрацьовує
    жодного разу: стискатись нема чому. Виміряно на сторінці документації,
    де сцена демо — flex із justify-center: корінь ставав ширшим за сцену і
    вилазив ПОРІВНУ з обох боків, а зовнішній overflow-hidden обрізав і
    ліву, і праву частину.

    select-none — лише на час ресайзу; від виділення тексту Shift+кліком
    береже onSelectionMousedown.
  -->
  <div class="w-full min-w-0" :class="{ 'select-none': !!resizing }">
    <!--
      Панель ЗОВНІ контейнера з overflow-auto: усередині нього вона з'їхала
      б горизонтально разом із таблицею і зникла б з очей рівно тоді, коли
      користувач прокрутив до колонки, заради якої й виділяв гілки.
    -->
    <Transition
      enter-active-class="transition duration-(--duration-base) ease-out"
      enter-from-class="-translate-y-1 opacity-0"
      leave-active-class="transition duration-(--duration-fast) ease-in"
      leave-to-class="-translate-y-1 opacity-0"
    >
      <div
        v-if="selectable && selectionBar && selectedCount > 0"
        class="mb-2 flex flex-wrap items-center gap-3 rounded-card border border-accent-solid bg-primary-50 px-3 py-2"
      >
        <p class="text-sm font-medium text-accent" role="status" aria-live="polite">
          {{ uiText('Вибрано {count}', { count: selectedCount }) }}
        </p>
        <div class="ml-auto flex flex-wrap items-center gap-2">
          <slot name="selection-actions" :selected="props.selected" :clear="clearSelection" />
          <button
            type="button"
            class="rounded-control px-2.5 py-1.5 text-sm text-accent transition-colors hover:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @click="clearSelection"
          >
            {{ uiText('Зняти вибір') }}
          </button>
        </div>
      </div>
    </Transition>

    <!--
      Рядок над картками — лише нижче md: шапки в картках немає, тож ні
      сортування, ні кута для кнопки налаштувань теж. Від шапки таблиці
      кнопку відрізняє лише вигляд тригера; панель і її стан ті самі.
    -->
    <div
      v-if="mobileCards && (showSettings || mobileSortHeaders.length)"
      class="mb-2 flex items-center gap-2 md:hidden"
    >
      <TableMobileSort
        v-if="mobileSortHeaders.length"
        :headers="mobileSortHeaders"
        :sort="internalSort"
        @update:sort="applySort"
      />
      <TableColumnSettings
        v-if="showSettings"
        trigger="toolbar"
        class="ml-auto"
        :headers="localHeaders"
        :density="localDensity"
        :density-toggle="densityToggle"
        :pinned="treeColumnValue"
        :hidden-count="hiddenByUser"
        @update:headers="onSettingsHeaders"
        @update:density="onSettingsDensity"
        @reset="resetAll"
      >
        <template #extra>
          <div class="border-t border-line px-3 py-2">
            <p class="mb-1.5 text-xs font-medium text-muted">{{ uiText('Гілки') }}</p>
            <div class="flex gap-1">
              <button type="button" :class="BRANCH_BUTTON" @click="expandAll">{{ uiText('Розгорнути всі') }}</button>
              <button type="button" :class="BRANCH_BUTTON" @click="collapseAll">{{ uiText('Згорнути всі') }}</button>
            </div>
          </div>
        </template>
      </TableColumnSettings>
    </div>

    <!-- «Обрати всі» живе в шапці таблиці, а на картках її немає. -->
    <div v-if="mobileCards && allSelectableKeys.length" class="mb-2 ml-px flex min-h-12 items-center pl-6 md:hidden">
      <UiCheckbox
        :model-value="headerSelection === 'all'"
        :indeterminate="headerSelection === 'some'"
        :label="uiText('Обрати всі вузли дерева')"
        @update:model-value="toggleAll($event)"
      />
    </div>

    <!--
      isolate тримає z-index шапки (20, закріплена колонка — 30) і кнопки
      налаштувань (40) усередині дерева, а не в змаганні з липкою шапкою
      сторінки — див. UiTable. group/table проявляє кнопку в куті шапки.
    -->
    <div class="group/table relative isolate">
      <!-- tabindex="-1" — щоб контейнер міг прийняти фокус рядка, який
           виїхав із вікна (keepFocus). У Tab-обхід він не потрапляє. -->
      <div
        ref="scrollEl"
        tabindex="-1"
        class="scrollbar-thin relative overflow-auto rounded-card border border-line bg-card focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :class="mobileCards ? 'hidden md:block' : ''"
        :style="scrollStyle"
        @scroll.passive="measureTable"
        @keydown.self="onContainerKeydown"
        @blur="holdsFocus = false"
      >
        <!--
          Сітка з однією клітинкою, де дерево й кнопка налаштувань лежать
          одне на одному — той самий прийом, що в UiTable, і з тих самих
          причин. top-0 тут безумовний: шапка дерева липка завжди.
        -->
        <div class="grid" :style="{ minWidth: `${tableMinWidth}px` }">
          <TableColumnSettings
            v-if="showSettings"
            trigger="corner"
            class="sticky right-0 top-0 z-40 col-start-1 row-start-1 self-start justify-self-end"
            :style="cornerStyle"
            :headers="localHeaders"
            :density="localDensity"
            :density-toggle="densityToggle"
            :pinned="treeColumnValue"
            :hidden-count="hiddenByUser"
            :overflows-right="canScrollRight"
            @update:headers="onSettingsHeaders"
            @update:density="onSettingsDensity"
            @reset="resetAll"
          >
            <!-- Керування гілками — єдине, чого немає в плоскій таблиці, тож
                 воно приходить слотом, а не другим набором пропсів у спільній
                 панелі. -->
            <template #extra>
              <div class="border-t border-line px-3 py-2">
                <p class="mb-1.5 text-xs font-medium text-muted">{{ uiText('Гілки') }}</p>
                <div class="flex gap-1">
                  <button type="button" :class="BRANCH_BUTTON" @click="expandAll">{{ uiText('Розгорнути всі') }}</button>
                  <button type="button" :class="BRANCH_BUTTON" @click="collapseAll">{{ uiText('Згорнути всі') }}</button>
                </div>
              </div>
            </template>
          </TableColumnSettings>
          <!--
            border-separate, а НЕ border-collapse: злиті межі діляться між
            сусідніми рядками й входять у їхню висоту, а вікно множить
            висоту рядка на індекс. Заразом це знімає давню проблему з
            position: sticky на комірках зліпленої таблиці.

            Нульовий інтервал заданий інлайново, а не класом
            border-spacing-0: аудит стилів у check:docs читає будь-яке
            `border-*` як колірну утиліту й шукає токен «spacing-0».
            Послабити аудит заради одного класу — гірша угода, ніж три
            слова в тому ж :style, де вже живуть tableLayout і minWidth.
          -->
          <table
            role="treegrid"
            :aria-label="uiText(ariaLabel)"
            :aria-rowcount="flatRows.length + 1"
            :aria-busy="loading || undefined"
            :aria-multiselectable="selectable || undefined"
            class="col-start-1 row-start-1 w-full border-separate"
            :style="{ tableLayout: 'fixed', minWidth: `${tableMinWidth}px`, borderSpacing: '0' }"
          >
            <!--
              Ширини живуть ТУТ, а не на кожній комірці. За table-layout:
              fixed враховується лише перший рядок, тож інлайновий width на
              кожному <td> був би мертвим стилем, помноженим на кількість
              рядків. Колонка без width (flex) забирає залишок.
            -->
            <colgroup>
              <col v-if="selectable" :style="{ width: '44px' }" />
              <col
                v-for="header in visibleHeaders"
                :key="header.value"
                :style="header.flex ? undefined : { width: `${header.width ?? 120}px` }"
              />
            </colgroup>

            <thead ref="headEl">
              <tr aria-rowindex="1">
                <th
                  v-if="selectable"
                  scope="col"
                  class="sticky top-0 border-b border-line bg-subtle px-2 py-2"
                  :class="stickyTreeColumn ? 'left-0 z-30' : 'z-20'"
                >
                  <UiCheckbox
                    :model-value="headerSelection === 'all'"
                    :indeterminate="headerSelection === 'some'"
                    :disabled="!allSelectableKeys.length"
                    class="w-5"
                    @update:model-value="toggleAll($event)"
                  >
                    <span class="sr-only">{{ uiText('Обрати всі вузли дерева') }}</span>
                  </UiCheckbox>
                </th>
                <th
                  v-for="(header, index) in visibleHeaders"
                  :key="header.value"
                  scope="col"
                  :aria-sort="ariaSort(header)"
                  :title="header.title"
                  class="group/th sticky top-0 border-b border-line bg-subtle py-2 font-medium text-muted"
                  :class="[
                    densityCell,
                    alignClass(header),
                    isTreeSticky(header) ? 'z-30' : 'z-20',
                    isTreeSticky(header) && canScrollLeft ? 'ui-tree-table-sticky-edge' : '',
                    showSettings && index === visibleHeaders.length - 1 ? CORNER_RESERVE[localDensity] : '',
                  ]"
                  :style="isTreeSticky(header) ? treeStickyStyle : undefined"
                >
                  <slot :name="`header-${header.value}`" :header="header">
                    <button
                      v-if="header.sortable"
                      type="button"
                      class="group relative inline-flex max-w-full items-center gap-1 rounded-control transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:top-1/2 pointer-coarse:after:h-12 pointer-coarse:after:-translate-y-1/2 pointer-coarse:after:content-['']"
                      :class="header.align === 'right' ? 'flex-row-reverse' : ''"
                      @click="toggleSort(header)"
                    >
                      <!-- Стрілка підпису, вирівняного праворуч, — ліворуч від
                           нього: інакше вона відсуває його від краю, на якому
                           стоять числа колонки. -->
                      <!-- Зона дотику — 45px заввишки (h-12), але не ширша за
                           підпис: праворуч у комірці живе ручка зміни ширини. -->
                      <span class="truncate">{{ header.text }}</span>
                      <!-- Привид-шеврон: підказка, що колонка сортується.
                           На дотику наведення не буває — там привид видно завжди. -->
                      <svg
                        class="h-3 w-3 shrink-0 transition-opacity"
                        :class="
                          internalSort?.by === header.value
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-40 group-focus-visible:opacity-40 pointer-coarse:opacity-40'
                        "
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          :d="
                            internalSort?.by === header.value && internalSort.dir === 'desc'
                              ? 'M6 9l6 6 6-6'
                              : 'M6 15l6-6 6 6'
                          "
                          stroke="currentColor"
                          stroke-width="2"
                          stroke-linecap="round"
                        />
                      </svg>
                    </button>
                    <span v-else class="block truncate">{{ header.text }}</span>
                  </slot>

                  <!-- Хват ресайзу. touch-none обов'язковий: без нього
                       браузер забирає горизонтальний жест собі. -->
                  <!-- Хват проявляється на наведенні на заголовок: інакше про
                       ресайз можна дізнатися лише випадково, наштовхнувшись
                       курсором на невидиму смужку в 6px. -->
                  <span
                    v-if="isResizable(header)"
                    class="absolute inset-y-1.5 right-0 w-1 cursor-col-resize touch-none rounded-full transition-opacity"
                    :class="resizing?.value === header.value ? 'bg-accent-solid' : 'bg-line-strong opacity-0 group-hover/th:opacity-100 hover:bg-accent-solid'"
                    @pointerdown="onResizeStart($event, header)"
                    @pointermove="onResizeMove"
                    @pointerup="onResizeEnd"
                    @pointercancel="onResizeEnd"
                    @dblclick.stop="resetWidth(header)"
                    @click.stop
                  />
                </th>
              </tr>
            </thead>

            <tbody>
              <!--
                v-if і v-for навмисно РОЗНЕСЕНІ по різних вузлах. На одному
                елементі у Vue 3 v-if має вищий пріоритет і не бачить
                змінної циклу.
              -->
              <template v-if="showSkeleton">
                <tr v-for="row in skeletonRows" :key="`sk-${row}`">
                  <td v-if="selectable" class="relative px-2" :class="ROW_SEPARATOR">
                    <div class="flex items-center" :style="{ height: `${rowHeightPx}px` }">
                      <UiSkeleton class="h-4 w-4 rounded-control" />
                    </div>
                  </td>
                  <td
                    v-for="header in visibleHeaders"
                    :key="header.value"
                    class="relative"
                    :class="[densityCell, ROW_SEPARATOR]"
                  >
                    <div class="flex items-center" :style="{ height: `${rowHeightPx}px` }">
                      <!-- Ширина заглушки детермінована, а не Math.random():
                           інакше вона мінялась би на кожному рендері. -->
                      <UiSkeleton
                        class="h-3"
                        :style="{ width: `${55 + ((row * 17 + header.value.length * 13) % 40)}%` }"
                      />
                    </div>
                  </td>
                </tr>
              </template>

              <tr v-else-if="showEmpty">
                <td :colspan="columnCount" class="p-0">
                  <slot name="empty">
                    <p class="px-4 py-10 text-center text-sm text-muted">{{ uiText(emptyText) }}</p>
                  </slot>
                </td>
              </tr>

              <template v-else>
                <!-- Розпірки замість абсолютного позиціювання: абсолютний
                     <tr> вибиває рядок із табличного боксу, і <colgroup>
                     перестає керувати ширинами. -->
                <tr v-if="range.topPad > 0" aria-hidden="true" :style="{ height: `${range.topPad}px` }">
                  <td :colspan="columnCount" class="p-0" />
                </tr>

                <tr
                  v-for="row in visibleRows"
                  :key="String(row.id)"
                  :ref="(el) => setRowEl(row.id, el)"
                  :tabindex="row.id === tabbableRowId ? 0 : -1"
                  :aria-level="row.depth + 1"
                  :aria-posinset="row.posinset"
                  :aria-setsize="row.setsize"
                  :aria-rowindex="row.index + 2"
                  :aria-expanded="row.hasChildren ? row.expanded : undefined"
                  :aria-selected="selectable ? rowSelection(row).checked : undefined"
                  :aria-busy="loadingSet.has(row.id) || undefined"
                  class="focus:outline-none"
                  :class="[
                    ROW_FOCUS_RING,
                    rowSelection(row).checked ? 'bg-primary-50' : 'bg-card hover:bg-hover',
                    rowClickable || expandOnClick ? 'cursor-pointer' : '',
                    rowClass?.(row.item),
                  ]"
                  @focus="activeId = row.id"
                  @click="onRowClick($event, row)"
                  @keydown="onRowKeydown($event, row)"
                >
                  <!-- @click.stop обов'язковий: без нього перемикання
                       прапорця ще й «активує» рядок. -->
                  <td
                    v-if="selectable"
                    class="bg-inherit px-2"
                    :class="[ROW_SEPARATOR, stickyTreeColumn ? 'sticky left-0 z-10' : 'relative']"
                    role="gridcell"
                    @click.stop
                    @pointerdown="pendingShift = $event.shiftKey"
                    @mousedown="onSelectionMousedown"
                  >
                    <div class="flex items-center" :style="{ height: `${rowHeightPx}px` }">
                      <UiCheckbox
                        :model-value="rowSelection(row).checked"
                        :indeterminate="rowSelection(row).indeterminate"
                        :disabled="!canSelectId(row.id)"
                        class="w-5"
                        @update:model-value="toggleRow(row, $event)"
                      >
                        <span class="sr-only">{{ rowSelectionLabel(row) }}</span>
                      </UiCheckbox>
                    </div>
                  </td>

                  <td
                    v-for="header in visibleHeaders"
                    :key="header.value"
                    :role="header.value === treeColumnValue ? 'rowheader' : 'gridcell'"
                    class="bg-inherit"
                    :class="[
                      densityCell,
                      ROW_SEPARATOR,
                      isTreeSticky(header) ? 'sticky z-10' : 'relative',
                      isTreeSticky(header) && canScrollLeft ? 'ui-tree-table-sticky-edge' : '',
                    ]"
                    :style="isTreeSticky(header) ? treeStickyStyle : undefined"
                  >
                    <!-- Висота задається ТУТ, а не на <tr>: height на рядку
                         таблиці — це мінімум, і будь-який вміст слота
                         роздув би рядок, зламавши арифметику вікна. -->
                    <div
                      v-if="header.value === treeColumnValue"
                      class="flex items-center overflow-hidden"
                      :style="{ height: `${rowHeightPx}px` }"
                    >
                      <!--
                        УСІ колонки ієрархії однакової ширини (w-5), і це не
                        косметика. Коліно займає колонку БАТЬКА, а не власну
                        додаткову, тож вертикаль дитини лягає рівно під центр
                        шеврона батька. Коли напрямні були по 8px, коліно 20px,
                        а шеврон ще 20px, кожен рівень зсувався на пів колонки
                        — лінії підходили до папок повз них.
                      -->
                      <span
                        v-for="(line, level) in row.guides"
                        :key="level"
                        class="relative h-full w-5 shrink-0"
                        aria-hidden="true"
                      >
                        <span v-if="line" class="absolute bottom-0 left-1/2 top-0 w-px -translate-x-1/2 bg-line" />
                      </span>

                      <!-- Коліно. Нижня половина — лише за наявності
                           наступного сусіда, інакше драбина рветься між
                           сусідніми рядками. -->
                      <span
                        v-if="row.depth > 0"
                        class="relative h-full w-5 shrink-0"
                        aria-hidden="true"
                      >
                        <!--
                          -translate-x-1/2 на КОЖНІЙ вертикалі обов'язковий.
                          Без нього left-1/2 ставить на центр колонки лівий
                          КРАЙ лінії, а не її середину, і вся драбина стоїть
                          на пів пікселя правіше за шеврони. На екрані 1x це
                          півпікселя округлюється в сусідній стовпчик — лінія
                          видимо промахується повз папку.
                        -->
                        <span class="absolute bottom-1/2 left-1/2 top-0 w-px -translate-x-1/2 bg-line" />
                        <span class="absolute left-1/2 top-1/2 h-px w-1/2 bg-line" />
                        <span
                          v-if="row.hasNextSibling"
                          class="absolute bottom-0 left-1/2 top-1/2 w-px -translate-x-1/2 bg-line"
                        />
                      </span>

                      <!-- Тоггл — span, а не button: у Tab-порядку між
                           двома рядками інакше опинилося б стільки кнопок,
                           скільки рядків у вікні. Доступна афорданс —
                           aria-expanded на рядку плюс ← і →. -->
                      <span
                        v-if="row.hasChildren"
                        class="relative flex h-full w-5 shrink-0 items-center justify-center text-muted transition-colors hover:text-ink"
                        :class="CHEVRON_TOUCH"
                        aria-hidden="true"
                        @click.stop="toggle(row)"
                      >
                        <!-- Індикатор рівно на місці шеврона й того ж
                             розміру: він його ЗАМІНЮЄ, тож будь-який інший
                             розмір смикає рядок при кожному відкритті. -->
                        <svg
                          v-if="loadingSet.has(row.id)"
                          class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                          viewBox="0 0 24 24"
                          fill="none"
                          aria-hidden="true"
                        >
                          <circle
                            class="opacity-30"
                            cx="12"
                            cy="12"
                            r="9"
                            stroke="currentColor"
                            stroke-width="3"
                          />
                          <path
                            d="M21 12a9 9 0 0 0-9-9"
                            stroke="currentColor"
                            stroke-width="3"
                            stroke-linecap="round"
                          />
                        </svg>
                        <svg
                          v-else
                          class="h-3.5 w-3.5 transition-transform"
                          :class="row.expanded ? 'rotate-90' : ''"
                          viewBox="0 0 24 24"
                          fill="none"
                          aria-hidden="true"
                        >
                          <path
                            d="M9 6l6 6-6 6"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                          />
                        </svg>
                      </span>
                      <!--
                        У листка шеврона немає, і горизонталь обривалась за
                        цілу колонку до вмісту. Продовжуємо її тут — але не
                        до самого краю: right-1.5 лишає зазор.

                        Зазор обов'язковий саме тому, що іконка — слот, а не
                        обов'язковий елемент. Коли її не передали, одразу за
                        цією колонкою починається текст, і лінія впиралася б
                        у першу літеру. З іконкою той самий зазор теж
                        доречний — у гілок він уже є, бо шеврон центрований
                        у своїй колонці.
                      -->
                      <span v-else class="relative h-full w-5 shrink-0" aria-hidden="true">
                        <span
                          v-if="row.depth > 0"
                          class="absolute left-0 right-1.5 top-1/2 h-px bg-line"
                        />
                      </span>

                      <span v-if="$slots.icon" class="mr-1.5 flex shrink-0 items-center text-muted">
                        <slot
                          name="icon"
                          :item="row.item"
                          :depth="row.depth"
                          :expanded="row.expanded"
                          :has-children="row.hasChildren"
                        />
                      </span>

                      <span class="min-w-0 flex-1 truncate text-ink" :class="alignClass(header)">
                        <slot
                          name="label"
                          :item="row.item"
                          :depth="row.depth"
                          :expanded="row.expanded"
                          :has-children="row.hasChildren"
                        >
                          {{ displayValue(row.item, header.value) }}
                        </slot>
                      </span>
                    </div>

                    <div
                      v-else
                      class="flex items-center overflow-hidden"
                      :style="{ height: `${rowHeightPx}px` }"
                    >
                      <!-- Вирівнювання — на самому span: у flex-комірці він
                           займає всю ширину, і text-align на <td> до тексту
                           не доходив би. -->
                      <span
                        class="min-w-0 flex-1 truncate"
                        :class="[alignClass(header), header.align === 'right' ? 'tabular-nums' : '']"
                      >
                        <slot
                          :name="`cell-${header.value}`"
                          :item="row.item"
                          :header="header"
                          :depth="row.depth"
                        >
                          {{ displayValue(row.item, header.value) }}
                        </slot>
                      </span>
                    </div>
                  </td>
                </tr>

                <tr
                  v-if="range.bottomPad > 0"
                  aria-hidden="true"
                  :style="{ height: `${range.bottomPad}px` }"
                >
                  <td :colspan="columnCount" class="p-0" />
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Оверлей оновлення: дані вже є, але йде повторний запит. Заміняти
           їх скелетоном було б гірше — дерево блимало б на кожному
           сортуванні чи фільтрі, а розгорнуті гілки «стрибали» б. z-10 — щоб
           лягти й на закріплені колонки (z-10, але раніше в DOM), а шапку
           (z-20) лишити живою. -->
      <div
        v-if="loading && flatRows.length > 0"
        class="absolute inset-0 z-10 items-start justify-center rounded-card bg-card/60 pt-12 backdrop-blur-[1px]"
        :class="mobileCards ? 'hidden md:flex' : 'flex'"
        aria-hidden="true"
      >
        <span class="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs text-muted shadow-card">
          <svg class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle class="opacity-30" cx="12" cy="12" r="9" stroke="currentColor" stroke-width="3" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
          </svg>
          {{ uiText('Оновлення…') }}
        </span>
      </div>

      <!-- Із закріпленою колонкою лівий градієнт зайвий: він лягав би на
           саму колонку й прапорці в ній, а край позначає тінь колонки. -->
      <div
        v-if="canScrollLeft && !stickyTreeColumn"
        class="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-card to-transparent"
        :class="mobileCards ? 'hidden md:block' : ''"
        aria-hidden="true"
      />
      <div
        v-if="canScrollRight"
        class="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-card to-transparent"
        :class="mobileCards ? 'hidden md:block' : ''"
        aria-hidden="true"
      />
    </div>

    <!--
      Мобільні картки. Розкладку обирає CSS, а не JS: обидва контейнери
      живуть у DOM, і прихований спорожнюється ВИМІРОМ — ResizeObserver
      віддає нульовий бокс під display:none. matchMedia тут неможливий:
      на сервері ширини вікна немає, і будь-яка гілка по брейкпойнту
      розійшлася б із прередереним HTML.
    -->
    <div v-if="mobileCards" class="relative md:hidden">
      <!-- Ті самі стани, що й у таблиці: раніше телефон на час першого запиту
           показував порожнечу, оновлення не показував зовсім, а замість слота
           empty — голий emptyText. -->
      <div v-if="showEmpty" class="rounded-card border border-line bg-card">
        <slot name="empty">
          <p class="px-4 py-10 text-center text-sm text-muted">{{ uiText(emptyText) }}</p>
        </slot>
      </div>

      <!-- v-show, а не v-if: за цим вузлом стежить ResizeObserver, підключений
           один раз на монтуванні. -->
      <div
        v-show="!showEmpty"
        ref="cardEl"
        role="tree"
        tabindex="-1"
        :aria-label="uiText(ariaLabel)"
        :aria-multiselectable="selectable || undefined"
        :aria-busy="loading || undefined"
        class="scrollbar-thin overflow-y-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :style="maxHeight === 'none' ? undefined : { maxHeight }"
        @scroll.passive="measureCards"
        @keydown.self="onContainerKeydown"
        @blur="holdsFocus = false"
      >
        <template v-if="showSkeleton">
          <div
            v-for="row in skeletonRows"
            :key="`card-sk-${row}`"
            class="pb-2"
            :style="{ height: `${cardHeight}px`, ...cardIndent(0) }"
            aria-hidden="true"
          >
            <div class="h-full space-y-1.5 overflow-hidden rounded-card border border-line bg-card px-3 py-2.5">
              <UiSkeleton class="h-4 w-1/2" />
              <div v-for="header in cardHeaders" :key="header.value" class="flex items-center justify-between gap-3">
                <UiSkeleton class="h-3 w-16" />
                <UiSkeleton class="h-3" :style="{ width: `${25 + ((row * 17 + header.value.length * 13) % 30)}%` }" />
              </div>
            </div>
          </div>
        </template>

        <div v-if="cardRange.topPad > 0" :style="{ height: `${cardRange.topPad}px` }" aria-hidden="true" />

        <div
          v-for="row in visibleCards"
          :key="`card-${row.id}`"
          :ref="(el) => setCardEl(row.id, el)"
          role="treeitem"
          :tabindex="row.id === tabbableCardId ? 0 : -1"
          :aria-level="row.depth + 1"
          :aria-posinset="row.posinset"
          :aria-setsize="row.setsize"
          :aria-expanded="row.hasChildren ? row.expanded : undefined"
          :aria-selected="selectable ? rowSelection(row).checked : undefined"
          :aria-busy="loadingSet.has(row.id) || undefined"
          :style="{ height: `${cardHeight}px`, ...cardIndent(row.depth) }"
          class="rounded-card pb-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          @focus="activeId = row.id"
          @keydown="onRowKeydown($event, row)"
        >
          <!--
            Проміжок між картками — паддінг УСЕРЕДИНІ фіксованої висоти, а
            не marginBottom на картці. Марджин додається до cardHeight, і
            крок списку перестає збігатися з числом, на яке вікно множить
            індекс: 88px картки плюс 7.5px марджину дають 95.5 замість 96,
            і на двохстах картках полотно коротшає на сотню пікселів.
          -->
          <div
            class="flex h-full items-start overflow-hidden rounded-card border pr-3 pt-2"
            :class="[
              rowSelection(row).checked ? 'border-accent-solid bg-primary-50' : 'border-line bg-card',
              selectable ? '' : 'pl-1',
              rowClass?.(row.item),
            ]"
          >
          <!--
            Прапорець і шеврон ділять ширину, а не накладаються зонами дотику:
            поки вони стояли впритул, від зони прапорця лишалося 15px.
          -->
          <div
            v-if="selectable"
            class="flex w-11 shrink-0 justify-center"
            @pointerdown="pendingShift = $event.shiftKey"
            @mousedown="onSelectionMousedown"
          >
            <UiCheckbox
              :model-value="rowSelection(row).checked"
              :indeterminate="rowSelection(row).indeterminate"
              :disabled="!canSelectId(row.id)"
              class="w-5"
              @update:model-value="toggleRow(row, $event)"
            >
              <span class="sr-only">{{ rowSelectionLabel(row) }}</span>
            </UiCheckbox>
          </div>

          <span
            v-if="row.hasChildren"
            class="relative flex h-6 w-8 shrink-0 items-center justify-center text-muted"
            :class="CARD_CHEVRON_TOUCH"
            aria-hidden="true"
            @click.stop="toggle(row)"
          >
            <svg
              v-if="loadingSet.has(row.id)"
              class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <circle class="opacity-30" cx="12" cy="12" r="9" stroke="currentColor" stroke-width="3" />
              <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
            </svg>
            <svg
              v-else
              class="h-3.5 w-3.5 transition-transform"
              :class="row.expanded ? 'rotate-90' : ''"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
          </span>
          <span v-else class="w-8 shrink-0" aria-hidden="true" />

          <div class="min-w-0 flex-1 overflow-hidden" @click="onRowClick($event, row)">
            <slot name="mobile-card" :item="row.item" :depth="row.depth">
              <p class="truncate text-sm font-medium text-ink">
                <slot
                  name="label"
                  :item="row.item"
                  :depth="row.depth"
                  :expanded="row.expanded"
                  :has-children="row.hasChildren"
                >
                  {{ displayValue(row.item, treeColumnValue) }}
                </slot>
              </p>
              <dl class="mt-1 space-y-0.5">
                <div
                  v-for="header in cardHeaders"
                  :key="header.value"
                  class="flex justify-between gap-3 text-xs"
                >
                  <!-- Підпис — щонайбільше половина рядка: довга назва колонки
                       стискала саме значення до трьох крапок. -->
                  <dt class="max-w-1/2 shrink-0 truncate text-muted">{{ header.text }}</dt>
                  <dd class="min-w-0 truncate text-right text-ink">
                    <slot
                      :name="`cell-${header.value}`"
                      :item="row.item"
                      :header="header"
                      :depth="row.depth"
                    >
                      {{ displayValue(row.item, header.value) }}
                    </slot>
                  </dd>
                </div>
              </dl>
            </slot>
            </div>
          </div>
        </div>

        <div
          v-if="cardRange.bottomPad > 0"
          :style="{ height: `${cardRange.bottomPad}px` }"
          aria-hidden="true"
        />
      </div>

      <!-- Той самий оверлей оновлення, що над таблицею; пігулка sticky — див.
           картки UiTable. -->
      <div
        v-if="loading && flatRows.length > 0"
        class="absolute inset-0 flex items-start justify-center rounded-card bg-card/60 pt-6 backdrop-blur-[1px]"
        aria-hidden="true"
      >
        <span class="sticky top-[calc(var(--header-height,0px)+0.75rem)] inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs text-muted shadow-card">
          <svg class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle class="opacity-30" cx="12" cy="12" r="9" stroke="currentColor" stroke-width="3" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
          </svg>
          {{ uiText('Оновлення…') }}
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
/*
 * Край закріпленої колонки під час горизонтальної прокрутки: тінь каже,
 * що решта колонок їде ПІД неї. Без тіні стик двох однакових білих
 * поверхонь невидимий, і колонки просто «зникають» під деревом.
 */
.ui-tree-table-sticky-edge {
  box-shadow: 4px 0 8px -4px color-mix(in oklab, var(--ink) 18%, transparent);
  clip-path: inset(0 -12px 0 0);
}

/*
 * Останній рядок не малює роздільник: він збігся б із межею контейнера і
 * дав подвійну лінію. Правилом у scoped-CSS, а не утилітою
 * `last:[&>td]:after:hidden` — перевірено на зібраному CSS: таке
 * поєднання варіантів Tailwind не генерує взагалі, і клас у розмітці
 * мовчки нічого не робить. Правило, якого немає, виглядає точно як
 * правило, що не спрацювало.
 */
tbody tr:last-child > td::after {
  display: none;
}

</style>
