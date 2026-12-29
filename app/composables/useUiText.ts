/** Plain-text translation callback. A reactive locale inside it updates rendered labels. */
export type UiTextTranslator = (message: string, values?: Record<string, unknown>) => string

const DEFAULT_LOCALE = 'uk-UA'

let translate: UiTextTranslator | undefined
let locale: string | (() => string) = DEFAULT_LOCALE

/** Configure once before mounting. Omit the callback to restore Ukrainian defaults. */
export function setUiTextTranslator(translator?: UiTextTranslator): void {
  translate = translator
}

/**
 * BCP 47 tag for numbers, dates and plural forms. Pass a getter to follow a reactive locale;
 * omit it to restore Ukrainian. Separate from the translator because `Intl` needs a language
 * code, not a dictionary: with Ukrainian plural rules an English "21" would become "21 review".
 */
export function setUiLocale(next: string | (() => string) = DEFAULT_LOCALE): void {
  locale = next
}

export function uiLocale(): string {
  // `||`: an i18n library may still report an empty locale, and `Intl` throws on an empty tag.
  return (typeof locale === 'function' ? locale() : locale) || DEFAULT_LOCALE
}

/** Built-in UI labels; arbitrary values remain text and are never interpreted as HTML. */
export function uiText(message: string, values: Record<string, unknown> = {}): string {
  if (translate) return translate(message, values)
  return message.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name] ?? '') : placeholder)
}
