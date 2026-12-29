/**
 * Пошук за назвою в списках вибору: UiSelect, UiMultiSelect, UiTagInput,
 * UiCommandPalette. Одне правило на всіх, щоб «Київ » чи «Кам’янець»
 * знаходилося в кожному полі однаково.
 */

/**
 * Текст для порівняння: без пробілів по краях, без регістру, з одним видом
 * апострофа. Українська клавіатура дає `'`, телефон підставляє `’`, а в базах
 * трапляється `ʼ`: для людини це та сама літера.
 */
export function normalizeSearch(text: string): string {
  return text.trim().toLowerCase().replace(/[’ʼ]/g, "'")
}

/** Перевірка «назва містить запит». Порожньому запиту відповідає все. */
export function createTextMatcher(query: string): (text: string) => boolean {
  const needle = normalizeSearch(query)
  return (text) => !needle || normalizeSearch(text).includes(needle)
}

/**
 * Натиск належить IME (японська, китайська, корейська), а не списку: Enter
 * підтверджує варіант перетворення, стрілки ходять по варіантах. `keyCode`
 * 229 — Safari: на Enter, що завершує набір, `isComposing` там уже false.
 */
export function isImeKey(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229
}

/**
 * Натиск рухає кареткою чи сторінкою, а не списком: Cmd+↓ веде в кінець,
 * Shift+Home виділяє набране. Alt+↓ лишається списку — у Windows ним його
 * відкривають.
 */
export function isCaretKey(event: KeyboardEvent): boolean {
  const command = event.ctrlKey || event.metaKey
  if (event.key === 'Home' || event.key === 'End') return command || event.shiftKey
  return command && event.key.startsWith('Arrow')
}
