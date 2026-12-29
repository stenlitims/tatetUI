import MiniSearch from 'minisearch'
import { processTerm, tokenize } from './searchTokenizer'

/** Розділ документації, як його віддає `/api/search.json`. */
export interface SearchSection {
  /** Маршрут: `/docs/components/table` або `/docs/components/table#сортування`. */
  id: string
  title: string
  /** Заголовки над розділом — від сторінки вниз. */
  titles: string[]
  /** 1 — сама сторінка, 2 і далі — її розділи. */
  level: number
  content: string
  /** Ім'я SFC з frontmatter. Лише в сторінки компонента. */
  component?: string
}

export interface SearchHit {
  route: string
  title: string
  breadcrumb: string
  snippet: string
}

export type DocsSearch = (query: string, limit?: number) => SearchHit[]

const EXCERPT_LENGTH = 140

/**
 * Уривок навколо першого знайденого слова. Початок розділу здебільшого не
 * пояснював, чому він у відповіді: слово стояло далі.
 */
function excerpt(content: string, terms: string[]): string {
  const found = new Set(terms)
  for (const { 0: word, index } of content.matchAll(/[\p{L}\p{N}'\u2019\u02BC]+/gu)) {
    if (!found.has(processTerm(word) ?? '')) continue
    if (index < EXCERPT_LENGTH / 2) break
    // Від найближчого пробілу, щоб не починати з уламка слова.
    const start = content.lastIndexOf(' ', index - EXCERPT_LENGTH / 3) + 1
    return `…${content.slice(start, start + EXCERPT_LENGTH)}`
  }
  return content.slice(0, EXCERPT_LENGTH)
}

/**
 * Пошук по розділах документації.
 *
 * Поля й ваги — відповідь на три способи питати: назвою з коду (`UiTable`),
 * англійською назвою сторінки (`Table`) і звичним словом (`таблиця`,
 * `тултип`). Перший і третій раніше не знаходили потрібного: «таблиця» вела
 * на сторінки, де про таблиці лише згадують, а «тултип» — нікуди.
 *
 * Сторінка важить утричі більше за свій розділ. Розділів сотні, половина
 * зветься однаково («Коли використовувати»), і без цього відповідь на назву
 * компонента тонула серед них.
 */
export function createDocsSearch(
  sections: SearchSection[],
  aliases: Record<string, string | undefined> = {},
): DocsSearch {
  const index = new MiniSearch({
    idField: 'key',
    fields: ['title', 'component', 'aliases', 'parents', 'content'],
    tokenize,
    processTerm,
    searchOptions: {
      prefix: true,
      fuzzy: 0.2,
      boost: { title: 4, component: 4, aliases: 4, parents: 2 },
      boostDocument: (key) => (sections[Number(key)]?.level === 1 ? 3 : 1),
    },
  })

  index.addAll(
    sections.map((section, key) => ({
      key,
      title: section.title,
      component: section.component ?? '',
      aliases: aliases[section.id] ?? '',
      parents: section.titles.join(' '),
      content: section.content,
    })),
  )

  return (query, limit = 8) => {
    if (query.trim().length < 2) return []
    return index
      .search(query)
      .slice(0, limit)
      .map(({ id, terms }) => {
        const section = sections[Number(id)]!
        return {
          route: section.id,
          title: section.title,
          breadcrumb: section.titles.join(' › '),
          snippet: excerpt(section.content, terms),
        }
      })
  }
}
