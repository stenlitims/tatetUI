import { queryCollectionSearchSections } from '@nuxt/content/server'

type MetaKind = 'props' | 'events' | 'slots' | 'exposed'
type ComponentsMeta = Record<string, { meta: Record<MetaKind, Array<{ name: string }>> } | undefined>

/**
 * Пошуковий індекс, зібраний на етапі прередеру.
 *
 * Маршрут потрапляє в nitro.prerender.routes, тож у .output/public лежить
 * готовий статичний JSON. У браузері база Content не відкривається взагалі
 * — саме це тримає WASM-SQLite поза клієнтським бандлом.
 *
 * Імпорт явний, а не через автоімпорт Nitro: `nuxt typecheck` для
 * серверних файлів підхоплював КЛІЄНТСЬКИЙ оверлоад цієї функції
 * (collection, opts) замість серверного (event, collection, opts) і лаявся
 * на зайвий третій аргумент, хоча на рантаймі все працювало.
 */
export default defineEventHandler(async (event) => {
  const sections = await queryCollectionSearchSections(event, 'docs', {
    // Блоки коду індексувати марно: пошук за «const» знайшов би все. А код
    // У РЯДКУ лишається: це назви компонентів і пропсів, без них уривки
    // ставали дірявими, а запит `closeOnBackdrop` не знаходив нічого.
    ignoredTags: ['pre'],
    // Ім'я компонента — окремим полем: воно важить більше за згадку в тексті.
    extraFields: ['component'],
  })

  /*
   * Таблицю API малює компонент, тож у markdown розділ «API» порожній: за
   * назвою пропса (`persistent`, `mobileSheet`) пошук не вів нікуди. Сюди йдуть
   * лише назви: описи подвоїли б індекс, який їде в браузер цілком.
   */
  const components = await event.$fetch<ComponentsMeta>('/api/component-meta')
  const componentOf = new Map(sections.map((section) => [section.id, section.component as string | undefined]))
  const apiNames = (pageId: string) => {
    const meta = components[componentOf.get(pageId) ?? '']?.meta
    if (!meta) return ''
    const rows = [...meta.props, ...meta.events, ...meta.slots, ...meta.exposed]
    return [...new Set(rows.map((row) => row.name))].join(', ')
  }

  return sections.map((section) => ({
    id: section.id,
    title: section.title,
    titles: section.titles,
    level: section.level,
    // Обрізаємо: індекс їде в браузер цілком, а для ранжування вистачає
    // перших абзаців розділу.
    content: section.id.endsWith('#api') ? apiNames(section.id.replace('#api', '')) : section.content.slice(0, 400),
    // Лише в самої сторінки: повторювати ім'я в кожному розділі — зайві кілобайти.
    component: section.level === 1 ? section.component : undefined,
  }))
})
