/**
 * Розбір набраного числа для UiNumberInput — поза компонентом, щоб покривати
 * тестами без рендеру.
 *
 * Number.parseFloat не розуміє ні пробілу в тисячах, ні коми в дробах: на
 * «1 234,5» він поверне 1. А «просто замінити кому на крапку» правильно лише
 * для українського запису: в англійському «1,234.5» кома ділить тисячі, і
 * така заміна дала б «1.234.5», тобто стерте при виході з поля число.
 */

interface Separators {
  group: string
  decimal: string
}

const cache = new Map<string, Separators>()

export function numberSeparators(locale: string): Separators {
  const cached = cache.get(locale)
  if (cached) return cached
  // Мільйон, а не тисяча: іспанська й польська не ділять чотиризначні числа.
  const parts = new Intl.NumberFormat(locale, { minimumFractionDigits: 1 }).formatToParts(1_000_000.5)
  const find = (type: Intl.NumberFormatPartTypes, fallback: string) =>
    parts.find((part) => part.type === type)?.value ?? fallback
  const separators = { group: find('group', ''), decimal: find('decimal', '.') }
  cache.set(locale, separators)
  return separators
}

/**
 * Число з рядка: `null` — порожньо, `undefined` — не число («-», «,», «12г»).
 *
 * Це різні випадки: порожнє поле стирає значення, а описка — ні. Поки обидва
 * давали `null`, зайва літера в «1200г» мовчки стирала введене число.
 *
 * Роздільник тисяч прибирається лише там, де після нього справді стоїть
 * група цифр. Тому «1,5» і в англійському записі лишається півтора: людина з
 * українською звичкою не має отримати 15.
 */
export function parseNumber(raw: string, locale: string): number | null | undefined {
  const { group } = numberSeparators(locale)
  // Пробіли й апострофи ділять лише тисячі, а «−» — мінус, скопійований із тексту.
  let text = raw.replace(/[\s'’]/g, '').replace('−', '-')
  if (group === ',' || group === '.') {
    text = text.replace(new RegExp(`\\${group}(?=(?:\\d{2,3}\\${group})*\\d{3}(?!\\d))`, 'g'), '')
  }
  text = text.replace(',', '.')
  if (text === '') return null
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : undefined
}

/** Скільки знаків після коми має число: 0.25 → 2, 1e-7 → 7. */
export function decimalPlaces(value: number): number {
  const [digits = '', exponent = '0'] = String(value).split('e')
  return Math.max(0, (digits.split('.')[1]?.length ?? 0) - Number(exponent))
}
