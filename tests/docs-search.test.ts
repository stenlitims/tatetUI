// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createDocsSearch, type SearchSection } from '~/utils/docsSearchIndex'

const page = (slug: string, title: string, content: string, component = `Ui${title}`): SearchSection => ({
  id: `/docs/components/${slug}`, title, titles: [], level: 1, content, component,
})
const part = (slug: string, parent: string, title: string, content: string): SearchSection => ({
  id: `/docs/components/${slug}#${title}`, title, titles: [parent], level: 2, content,
})

const search = createDocsSearch(
  [
    part('inline-edit', 'InlineEdit', 'Коли використовувати', 'Таблиця, рядки таблиці, ще одна таблиця з правками на місці.'),
    part('empty-state', 'EmptyState', 'Коли використовувати', 'Порожня таблиця без пояснення читається як помилка.'),
    page('table', 'Table', 'Таблиця зі сортуванням і мобільними картками.'),
    page('tooltip', 'Tooltip', 'Коротке пояснення до елемента.'),
    part('modal', 'Modal', 'Закриття', `${'Вступ про фокус і прокрутку сторінки. '.repeat(6)}Клік по тлу вимикає closeOnBackdrop у вікні.`),
    part('modal', 'Modal', 'API', 'title, size, closable, persistent, close, closed, header, footer'),
    page('form-field', 'FormField', 'Обгортка поля: підпис і помилка. Ім’я зв’язане з полем.'),
  ],
  { '/docs/components/tooltip': 'тултип підказка' },
)
const routes = (query: string) => search(query).map((hit) => hit.route.replace('/docs/components/', ''))

describe('пошук по документації', () => {
  it('сторінка компонента стоїть вище за розділи, де про нього лише згадують', () => {
    expect(routes('таблиця')[0]).toBe('table')
  })

  it('знаходить за назвою з коду', () => {
    expect(routes('UiTable')[0]).toBe('table')
    expect(routes('uitooltip')[0]).toBe('tooltip')
  })

  it('знаходить за звичним словом, якого в тексті сторінки немає', () => {
    expect(routes('тултип')).toEqual(['tooltip'])
  })

  it('апостроф у запиті може бути будь-який або жоден', () => {
    for (const query of ["ім'я", 'ім’я', 'імя']) expect(routes(query)[0]).toBe('form-field')
  })

  it('уривок показує місце збігу, а не початок розділу', () => {
    const [hit] = search('closeOnBackdrop')
    expect(hit!.snippet).toContain('closeOnBackdrop')
    expect(hit!.snippet.startsWith('…')).toBe(true)
    // Без уламка слова на початку.
    expect('Вступ про фокус і прокрутку сторінки. Клік по тлу вимикає').toContain(hit!.snippet.slice(1).split(' ')[0]!)
  })

  it('назва пропса веде до таблиці API, а згадка в тексті лишається вищою', () => {
    expect(routes('persistent')).toEqual(['modal#API'])
    expect(search('persistent')[0]).toMatchObject({ title: 'API', breadcrumb: 'Modal' })
    expect(routes('таблиця')[0]).toBe('table')
  })

  it('коротший за дві літери запит не шукає', () => {
    expect(search('т')).toEqual([])
    expect(search('  т ')).toEqual([])
  })
})
