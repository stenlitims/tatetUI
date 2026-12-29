import { createDocument, type Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Selection, type Transaction } from '@tiptap/pm/state'
import { normalizeImageSrc } from './href'

/** Мета-позначка транзакції, яка принесла чужий документ, а не правку людини. */
export const OUTSIDE = 'rteOutside'

/**
 * Скільки символів у документі. Рахується лише текст — те саме число, яке
 * сервер отримає, прибравши теги. Зображення, роздільники й межі абзаців
 * ліміту не з'їдають.
 */
export const textLength = (doc: Node): number => doc.textContent.length

/**
 * Пробіли з HTML без переносів рядків лишаються всі: його писав редактор, і
 * кожен пробіл надрукувала людина. Інакше пробіл у кінці абзацу зникав, щойно
 * застосунок повертав значення хоч із якоюсь зміною, — і слова злипалися.
 *
 * Перенос рядка поза `<pre>` означає HTML із шаблону чи рук: там це відступи.
 */
export const parseOptionsFor = (html: string): { preserveWhitespace: boolean } => ({
  preserveWhitespace: !/[\r\n]/.test(html.replace(/<pre[\s>][\s\S]*?<\/pre>/gi, '')),
})

function replaceChangedPart(tr: Transaction, next: Node): void {
  const current = tr.doc
  const start = current.content.findDiffStart(next.content)
  const end = current.content.findDiffEnd(next.content)
  if (start === null || !end) return
  // Кінець збігу може зайти за його початок («аа» → «ааа») — розсуваємо.
  const overlap = Math.max(0, start - Math.min(end.a, end.b))
  tr.replace(start, end.a + overlap, next.slice(start, end.b + overlap))
}

function topBlocks(doc: Node): Array<{ block: Node; start: number; index: number }> {
  const list: Array<{ block: Node; start: number; index: number }> = []
  doc.forEach((block, start, index) => list.push({ block, start, index }))
  return list
}

/**
 * Де в новому документі місце `pos` зі старого. Зміну лише вище чи лише нижче
 * враховує сама заміна, а коли змінилося і там, і там, курсор опиняється
 * всередині заміненої частини — і стрибав би в її кінець. Тому шукаємо його
 * блок: найближчий такий самий, а як немає — з тим самим номером.
 */
function samePlace(before: Node, after: Node, pos: number): number {
  const index = Math.min(before.resolve(pos).index(0), before.childCount - 1)
  const { block, start } = topBlocks(before)[index]!
  const nearest = topBlocks(after).sort((a, b) => Math.abs(a.index - index) - Math.abs(b.index - index))
  const target = nearest.find((candidate) => candidate.block.eq(block)) ?? nearest[0]!
  return target.start + Math.min(pos - start, target.block.nodeSize - 1)
}

/**
 * Показує документ, що прийшов ззовні: інший запис, відповідь сервера.
 *
 * Міняється лише та частина, що справді інша, — тоді курсор людини, яка саме
 * друкує вище чи нижче, лишається на місці, а не стрибає в кінець. Чужу зміну
 * не можна скасувати: «Скасувати» після переходу з запису A на B повертало
 * правки A і стирало B порожнім документом. `addToHistory: false` від цього не
 * рятує — старі кроки лишаються в історії й лягають на новий текст, — тож
 * історія починається заново.
 *
 * Повертає `false`, якщо документ той самий: відлуння власного значення чи
 * той самий HTML, інакше записаний, не чіпає ні курсора, ні історії.
 */
export function showOutsideHtml(editor: Editor, html: string): boolean {
  const { state } = editor
  const read = (value: string) => createDocument(value, editor.schema, parseOptionsFor(html))
  const next = read(html)
  // Друге порівняння — для HTML із відступами: щойно надрукованого пробілу в
  // кінці абзацу там не видно, але це не причина його забирати.
  if (next.eq(state.doc) || next.eq(read(editor.getHTML()))) return false

  let tr = state.tr
  replaceChangedPart(tr, next)
  if (!tr.doc.eq(next)) {
    // Різна вкладеність (список став таблицею): частиною не замінити.
    tr = state.tr
    tr.replaceWith(0, tr.doc.content.size, next.content)
  }
  const { from } = state.selection
  if (tr.mapping.mapResult(from).deletedAcross) {
    tr.setSelection(Selection.near(tr.doc.resolve(samePlace(state.doc, tr.doc, from))))
  }
  tr.setMeta(OUTSIDE, true).setMeta('addToHistory', false).setMeta('preventUpdate', true)
  editor.view.dispatch(tr)
  resetHistory(editor)
  return true
}

/** Плагін прибирається й повертається на своє місце: так його стан створюється заново. */
function resetHistory(editor: Editor): void {
  const plugins = editor.state.plugins
  const history = plugins.find((plugin) => (plugin as unknown as { key: string }).key === 'history$')
  if (!history) return
  editor.unregisterPlugin('history')
  editor.registerPlugin(history, () => [...plugins])
}

/* ------------------------------------------------------------------ */
/*  Вставка з буфера                                                   */
/* ------------------------------------------------------------------ */

const TOKEN_COLOR = /^var\(--[\w-]+\)$/

/**
 * Чистить HTML із буфера ДО розбору схемою.
 *
 * Кольори з Word і чужих сторінок — чорний літерал на кожному слові: у темній
 * темі вставлений абзац ставав невидимим. Лишаються тільки кольори-токени.
 * Маркер лишається, але зі своїм типовим тлом: чорне тло під фіксованим темним
 * текстом не прочитати.
 *
 * Зображення з `data:`, `file:` чи `blob:` не потрапляють у документ: перше
 * роздуває запис на мегабайти, решта відкриється лише на цьому комп'ютері.
 *
 * Скопійоване з редактора (`data-pm-slice`) вставляється як є: вирізати й
 * вставити абзац — це переставити його, а не перефарбувати.
 *
 * `simple` — ще й без таблиць, зображень, кольорів, вирівнювання та стилів
 * блоків; текст комірок лишається абзацами.
 */
export function cleanPastedHtml(html: string, mode: 'simple' | 'full'): string {
  const body = new DOMParser().parseFromString(html, 'text/html').body
  const simple = mode === 'simple'
  if (!simple && body.querySelector('[data-pm-slice]')) return html

  for (const image of body.querySelectorAll('img')) {
    if (simple || !normalizeImageSrc(image.getAttribute('src') ?? '')) image.remove()
  }
  for (const element of body.querySelectorAll<HTMLElement>('[style]')) {
    if (simple || !TOKEN_COLOR.test(element.style.color)) element.style.removeProperty('color')
    if (simple) element.style.removeProperty('text-align')
  }
  for (const mark of body.querySelectorAll('mark')) {
    mark.removeAttribute('data-color')
    mark.removeAttribute('style')
    if (simple) mark.replaceWith(...mark.childNodes)
  }
  if (!simple) return body.innerHTML

  for (const block of body.querySelectorAll('p, blockquote')) {
    block.removeAttribute('class')
    block.removeAttribute('data-blockquote-type')
  }
  for (const cell of body.querySelectorAll('td, th')) {
    // Без власного абзацу вміст сусідніх комірок злипся б в одне слово.
    const paragraph = cell.ownerDocument.createElement('p')
    paragraph.append(...cell.childNodes)
    cell.replaceWith(...(paragraph.querySelector('p, ul, ol, h1, h2, h3, h4, h5, h6, blockquote, pre') ? paragraph.childNodes : [paragraph]))
  }
  for (const part of body.querySelectorAll('table, caption, colgroup, thead, tbody, tfoot, tr')) part.replaceWith(...part.childNodes)
  return body.innerHTML
}

/** Адреса зображення, якщо в HTML із буфера, крім нього, нічого немає; інакше `null`. */
export function loneImageSrc(html: string): string | null {
  const body = new DOMParser().parseFromString(html, 'text/html').body
  const images = body.querySelectorAll('img')
  if (images.length !== 1 || body.querySelector('table') || body.textContent?.trim()) return null
  return images[0]!.getAttribute('src') ?? ''
}
