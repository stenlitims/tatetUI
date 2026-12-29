/**
 * Чиста арифметика виділення рядків таблиці.
 *
 * Винесено з UiTable з тієї ж причини, що й `computeVisiblePages`: логіку
 * «що станеться з набором ключів» треба перевіряти без DOM.
 *
 * Унизу — дві перевірки «чи це клік по самому рядку», спільні для UiTable,
 * UiTreeTable і UiTree. Поки вони жили лише в UiTable, кнопка в рядку
 * дерева заразом відкривала й сам рядок.
 */

export type SelectionKey = string | number

export type SelectionState = 'none' | 'some' | 'all'

/**
 * Стан заголовкового прапорця відносно ПОТОЧНОЇ сторінки.
 *
 * `some` — це саме `indeterminate`, а не «трохи вибрано»: без нього
 * заголовковий чекбокс показував би порожній стан там, де частина рядків
 * уже вибрана.
 */
export function selectionState(
  pageKeys: SelectionKey[],
  selected: ReadonlySet<SelectionKey>,
): SelectionState {
  if (!pageKeys.length) return 'none'
  let hit = 0
  for (const key of pageKeys) if (selected.has(key)) hit += 1
  if (hit === 0) return 'none'
  return hit === pageKeys.length ? 'all' : 'some'
}

/** Додає ключі, зберігаючи порядок і не плодячи дублів. */
export function unionKeys(current: SelectionKey[], add: SelectionKey[]): SelectionKey[] {
  const seen = new Set(current)
  const next = [...current]
  for (const key of add) {
    if (seen.has(key)) continue
    seen.add(key)
    next.push(key)
  }
  return next
}

/** Прибирає ключі, лишаючи решту в тому ж порядку. */
export function subtractKeys(current: SelectionKey[], remove: SelectionKey[]): SelectionKey[] {
  const drop = new Set(remove)
  return current.filter((key) => !drop.has(key))
}

/**
 * Ключі між якорем і ціллю включно, у порядку ПОКАЗУ.
 *
 * Порядок береться з відсортованого списку, а не з вихідних даних: Shift
 * виділяє те, що користувач бачить між двома рядками, а не те, що лежало
 * між ними до сортування.
 */
export function keysBetween(
  orderedKeys: SelectionKey[],
  anchor: SelectionKey,
  target: SelectionKey,
): SelectionKey[] {
  const from = orderedKeys.indexOf(anchor)
  const to = orderedKeys.indexOf(target)
  if (from === -1 || to === -1) return [target]
  const [start, end] = from <= to ? [from, to] : [to, from]
  return orderedKeys.slice(start, end + 1)
}

/* ---------------------------------------------------------------- */
/*  Клік по рядку                                                   */
/* ---------------------------------------------------------------- */

const NESTED_CONTROL =
  'a[href],button,input,select,textarea,label,summary,[contenteditable]:not([contenteditable="false"]),[role="button"],[role="link"],[role="checkbox"],[role="switch"],[tabindex]:not([tabindex="-1"])'

/**
 * Подія прийшла з контролу всередині рядка (`currentTarget`), а не з нього
 * самого.
 *
 * Контрол має власну дію. Без цієї перевірки кнопка «Видалити» чи посилання
 * в комірці спершу «відкривали» рядок, а з клавіатури не працювали зовсім:
 * Enter спливав до рядка, і його preventDefault скасовував активацію самої
 * кнопки.
 */
export function fromNestedControl(event: Event): boolean {
  const target = event.target as Element | null
  const row = event.currentTarget as Element | null
  if (!target || !row || target === row) return false
  const control = target.closest(NESTED_CONTROL)
  return !!control && control !== row && row.contains(control)
}

/**
 * У рядку виділено текст: це копіювання, а не клік. Інакше спроба
 * скопіювати номер замовлення з клікабельного рядка відкривала б його
 * картку.
 */
export function selectingTextIn(row: Element | null): boolean {
  if (!row || typeof window === 'undefined') return false
  const selection = window.getSelection?.()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return false
  return row.contains(selection.anchorNode) || row.contains(selection.focusNode)
}
