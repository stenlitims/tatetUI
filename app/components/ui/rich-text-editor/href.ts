/**
 * Адреси посилань і зображень.
 *
 * Окремий файл без імпортів: ці правила перевіряє тест, і їх же варто
 * скопіювати на сервер — браузерна перевірка нічого не гарантує тому, хто
 * надішле HTML повз редактор.
 */

/** `rel` для посилань у новій вкладці: чужа сторінка не отримує ні `opener`, ні адреси звідки прийшли. */
export const NEW_TAB_REL = 'noopener noreferrer nofollow'

/*
 * Пробіли й керівні символи браузер викидає з адреси сам, тож
 * `java\nscript:` для нього — робочий скрипт. Схему перевіряємо вже без них.
 */
const INVISIBLE = /[\u0000-\u0020\u00a0\u1680\u180e\u2000-\u200f\u2028\u2029\u205f\u2060\u3000\ufeff]/g

const SCHEME = /^[a-z][a-z0-9+.-]*:/i
/** `localhost:3000` і `site.ua:8080` виглядають як схема, але це вузол із портом. */
const HOST_WITH_PORT = /^(?:localhost|[^\s/?#:@]+\.[^\s/?#:@]{2,}):\d+(?:[/?#]|$)/i
const BARE_HOST = /^[^\s/?#:@]+\.[^\s/?#:@]{2,}(?:[/?#]|$)/
const EMAIL = /^[^\s/?#:@]+@[^\s/?#:@]+\.[^\s/?#:@]{2,}$/
/** `/сторінка`, `./файл`, `../файл`, `#розділ`, `?фільтр`, `//вузол`. */
const RELATIVE = /^(?:[/#?]|\.{1,2}\/)/

function normalize(input: string, schemes: RegExp): string | null {
  const compact = input.replace(INVISIBLE, '')
  if (!compact) return null
  if (RELATIVE.test(compact) || (SCHEME.test(compact) && schemes.test(compact))) {
    // У номері телефону пробіли — лише для ока; в адресі вони мають значення.
    return /^tel:/i.test(compact) ? compact : input.trim().replace(/\s/g, '%20')
  }
  if (HOST_WITH_PORT.test(compact) || (!SCHEME.test(compact) && BARE_HOST.test(compact))) {
    return /\s/.test(input.trim()) ? null : `https://${compact}`
  }
  return null
}

/**
 * Адреса посилання з того, що надрукувала людина, або `null`, якщо це не
 * адреса. Дозволено `http`, `https`, `mailto`, `tel`, відносні шляхи та
 * якорі; решта схем, серед них `javascript:` і `data:`, — ні.
 */
export function normalizeHref(input: string): string | null {
  const compact = input.replace(INVISIBLE, '')
  if (EMAIL.test(compact)) return `mailto:${compact}`
  return normalize(input, /^(?:https?|mailto|tel):/i)
}

/** Адреса зображення: `http`, `https` або відносний шлях. */
export function normalizeImageSrc(input: string): string | null {
  return normalize(input, /^https?:/i)
}
