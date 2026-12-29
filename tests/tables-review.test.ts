/**
 * Регресії огляду таблиць: UiTable, UiTreeTable, UiTree, UiVirtualList,
 * UiPagination і спільна панель налаштувань колонок.
 *
 * Розкладку happy-dom не рахує, тож там, де дефект був у ній (рядок за
 * краєм, фокус під липкою шапкою), перевіряється те, від чого вона
 * залежить: виклик scrollIntoView, scroll-padding, scrollTop.
 */
import type { Component } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import UiPagination from '~/components/ui/UiPagination.vue'
import UiTable from '~/components/ui/UiTable.vue'
import UiTree from '~/components/ui/UiTree.vue'
import UiTreeTable from '~/components/ui/UiTreeTable.vue'
import UiVirtualList from '~/components/ui/UiVirtualList.vue'
import { mountComponent } from './helpers/mountComponent'

type View = Awaited<ReturnType<typeof mountComponent>>

const headers = [
  { value: 'name', text: 'Назва', width: 200, sortable: true },
  { value: 'sum', text: 'Сума', width: 100, sortable: true, align: 'right' as const },
  { value: 'note', text: 'Примітка', width: 100 },
]
const row = (id: number) => ({ id, name: `Рядок ${id}`, sum: id, note: 'x' })
const page = (from: number, count = 5) => Array.from({ length: count }, (_, i) => row(from + i))

const children = [
  { id: 11, name: 'Перший', sum: 1 },
  { id: 12, name: 'Другий', sum: 2 },
  { id: 13, name: 'Третій', sum: 3 },
]
const tree = [{ id: 1, name: 'Тека', sum: 6, children }, { id: 2, name: 'Лист', sum: 4 }]

const BOTH: [string, Component][] = [['UiTable', UiTable], ['UiTreeTable', UiTreeTable]]

let view: View | null = null

afterEach(() => {
  view?.unmount()
  view = null
  document.body.innerHTML = ''
  localStorage.clear()
  vi.unstubAllGlobals()
})

async function tick(times = 4) {
  for (let i = 0; i < times; i++) await nextTick()
}

async function mount(component: Component, props: Record<string, unknown>, slots: Record<string, unknown> = {}) {
  view = await mountComponent(component, props, slots)
  await tick()
  return view
}

/** Батько з v-model: значення живе в ньому, як у застосунку. */
async function mountModel(component: Component, model: string, props: Record<string, unknown>) {
  return mount(component, {
    ...props,
    [`onUpdate:${model}`]: (next: unknown) => {
      view!.props[model] = next
    },
  })
}

const all = <E extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = view!.host) =>
  [...root.querySelectorAll<E>(selector)]
const tableRows = () => all('tbody tr').filter((el) => el.querySelector('td'))
const rowBoxes = () => all<HTMLInputElement>('tbody input[type="checkbox"]')
const nameOf = (el: Element | null) => el?.querySelector('[role="rowheader"]')?.textContent?.trim()
const focusedName = () => nameOf(document.activeElement)

function press(el: Element, key: string) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  el.dispatchEvent(event)
  return event
}

/** Клік мишею по прапорцю: Shift компонент дізнається з pointerdown. */
async function clickBox(box: HTMLInputElement, shiftKey = false) {
  box.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, shiftKey }))
  box.click()
  await tick()
}

/** Видима висота контейнерів прокрутки: у happy-dom вона завжди нуль. */
function stubHeight(value: number) {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(value)
}

async function scrollTo(el: HTMLElement, top: number) {
  el.scrollTop = top
  el.dispatchEvent(new Event('scroll'))
  await tick()
}

describe('вибір гілок у UiTreeTable', () => {
  it('зняття дитини знімає й позначену теку, а не повертає дитину назад', async () => {
    await mountModel(UiTreeTable, 'selected', {
      headers, items: tree, selectable: true, expanded: [1], selected: [1, 11, 12, 13],
    })
    await clickBox(rowBoxes()[2]!)
    expect(view!.props.selected).toEqual([11, 13])
  })

  it('знятий фільтр не доливає в набір вузлів, яких користувач не бачив', async () => {
    await mountModel(UiTreeTable, 'selected', {
      headers, items: [{ ...tree[0], children: [children[0]] }], selectable: true, expanded: [1], selected: [],
    })
    await clickBox(rowBoxes()[0]!)
    expect(view!.props.selected).toEqual([1, 11])

    await view!.update({ items: tree })
    await tick()
    expect(view!.props.selected).toEqual([11])
  })

  it('а діти позначеної лінивої теки, щойно завантажені, доливаються', async () => {
    await mountModel(UiTreeTable, 'selected', {
      headers, items: [{ id: 1, name: 'Тека' }], hasChildren: (item: { id: number }) => item.id === 1,
      selectable: true, expanded: [1], selected: [1],
    })
    await view!.update({ items: tree })
    await tick()
    expect(view!.props.selected).toEqual([1, 11, 12, 13])
  })
})

describe.each(BOTH)('Shift-діапазон у %s', (_, component) => {
  const mountRows = (selected: number[]) =>
    mountModel(component, 'selected', { headers, items: page(1), selectable: true, selected })

  it('бере стан якоря, а не клікнутого рядка', async () => {
    await mountRows([4])
    await clickBox(rowBoxes()[0]!)
    await clickBox(rowBoxes()[3]!, true)
    expect([...(view!.props.selected as number[])].sort()).toEqual([1, 2, 3, 4])
  })

  it('з якорем на іншій сторінці — звичайний клік, і він стає новим якорем', async () => {
    await mountRows([])
    await clickBox(rowBoxes()[0]!)
    await view!.update({ items: page(6) })
    await clickBox(rowBoxes()[1]!, true)
    await clickBox(rowBoxes()[3]!, true)
    expect(view!.props.selected).toEqual([1, 7, 8, 9])
  })

  it('не вмикається з клавіатури від Shift, що лишився від миші', async () => {
    await mountRows([])
    await clickBox(rowBoxes()[0]!)
    // Натиснули із Shift, а відпустили повз прапорець: кліку не було.
    rowBoxes()[4]!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, shiftKey: true }))
    press(rowBoxes()[2]!, ' ')
    rowBoxes()[2]!.click()
    await tick()
    expect(view!.props.selected).toEqual([1, 3])
  })
})

describe('клік по рядку UiTreeTable', () => {
  const events: unknown[] = []
  const props = {
    headers, items: tree, rowClickable: true, expandOnClick: true,
    onRowClick: () => events.push('rowClick'),
    'onUpdate:expanded': () => events.push('expanded'),
  }

  it('по кнопці в комірці — дія кнопки, а не рядка', async () => {
    events.length = 0
    await mount(UiTreeTable, props, { 'cell-sum': () => h('button', { type: 'button', class: 'nested' }, '×') })
    all('.nested')[0]!.click()
    expect(events).toEqual([])
    tableRows()[0]!.click()
    expect(events).toEqual(['expanded', 'rowClick'])
  })

  it('з виділеним у рядку текстом — копіювання, а не клік', async () => {
    events.length = 0
    await mount(UiTreeTable, props)
    const cell = tableRows()[0]!.querySelector('td')!
    vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false, rangeCount: 1, anchorNode: cell, focusNode: cell,
    } as unknown as Selection)
    tableRows()[0]!.click()
    expect(events).toEqual([])
  })

  it('selectable не забороняє виділяти текст — лише гасить сам жест Shift+mousedown', async () => {
    await mount(UiTreeTable, { headers, items: tree, selectable: true })
    expect(view!.host.firstElementChild!.className).not.toContain('select-none')
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true, shiftKey: true })
    rowBoxes()[0]!.dispatchEvent(down)
    expect(down.defaultPrevented).toBe(true)
  })
})

describe('фокус рядка UiTreeTable', () => {
  const scroller = () => view!.host.querySelector<HTMLElement>('.overflow-auto')!

  it('рядок, що вже в DOM, але за краєм, доскролюється', async () => {
    const reveal = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {})
    await mount(UiTreeTable, { headers, items: page(1) })
    press(tableRows()[0]!, 'ArrowDown')
    await tick()
    expect(focusedName()).toBe('Рядок 2')
    expect(reveal).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' })
  })

  it('кільце малюється на комірках: під ними самого <tr> не видно', async () => {
    await mount(UiTreeTable, { headers, items: page(1) })
    expect(tableRows()[0]!.className).toContain('[&:focus-visible>td]:shadow-')
  })

  it('прокрутка не забирає ні Tab-зупинки, ні фокуса', async () => {
    stubHeight(400)
    await mount(UiTreeTable, { headers, items: page(1, 300) })
    tableRows()[1]!.focus()
    await scrollTo(scroller(), 3600)

    const stops = tableRows().filter((el) => el.tabIndex === 0)
    expect(stops.map(nameOf)).toEqual(['Рядок 101'])
    expect(document.activeElement).toBe(scroller())

    press(scroller(), 'ArrowDown')
    await tick()
    expect(focusedName()).toBe('Рядок 3')
  })

  it('видалений рядок передає фокус сусідові, а не <body>', async () => {
    await mount(UiTreeTable, { headers, items: page(1) })
    tableRows()[2]!.focus()
    await view!.update({ items: page(1).filter((item) => item.id !== 3) })
    await tick()
    expect(focusedName()).toBe('Рядок 4')
  })

  it('пробіл посеред набору — частина підпису, а не вибір рядка', async () => {
    const selected: unknown[] = []
    await mount(UiTreeTable, {
      headers, items: page(1), selectable: true, 'onUpdate:selected': (next: unknown) => selected.push(next),
    })
    tableRows()[0]!.focus()
    for (const letter of 'рядок 4') {
      press(document.activeElement!, letter)
      await tick()
    }
    expect(focusedName()).toBe('Рядок 4')
    expect(selected).toEqual([])
  })
})

describe('розгортання', () => {
  it('лінива гілка, відкрита зі сховища, теж просить дітей', async () => {
    localStorage.setItem('tree_table_expanded_lazy', '[1]')
    const expand = vi.fn()
    await mount(UiTreeTable, {
      headers, items: [], tableId: 'lazy', hasChildren: (item: { id: number }) => item.id === 1, onExpand: expand,
    })
    // Дерево приїжджає пізніше за монтування.
    await view!.update({ items: [{ id: 1, name: 'Тека' }, { id: 2, name: 'Лист' }] })
    await tick()
    expect(expand).toHaveBeenCalledTimes(1)
    expect(expand.mock.calls[0]![0]).toMatchObject({ id: 1, loaded: false })
  })

  it.each([
    ['UiTreeTable', UiTreeTable, { headers, items: tree }, 1],
    ['UiTree', UiTree, { items: [{ id: 'a', label: 'А', children: [{ id: 'b', label: 'Б' }] }] }, 'a'],
  ] as [string, Component, Record<string, unknown>, unknown][])(
    '%s помічає expanded.push()',
    async (_, component, props, id) => {
      await mount(component, { ...props, expanded: [] })
      const before = all('[tabindex]').length
      ;(view!.props.expanded as unknown[]).push(id)
      await tick()
      expect(all('[tabindex]').length).toBeGreaterThan(before)
    },
  )
})

describe.each(BOTH)('налаштування колонок у %s', (_, component) => {
  const storageKey = component === UiTable ? 'table_settings_s' : 'tree_table_settings_s'
  const width = () => all('col')[0]!.style.width

  async function openPanel(props: Record<string, unknown> = {}) {
    await mount(component, { headers, items: page(1), tableId: 's', ...props })
    all('[aria-label^="Налаштування колонок"]')[0]!.click()
    await tick()
    return document.body.querySelector<HTMLElement>('[role="dialog"]')!
  }

  it('у сховище йде лише щільність, яку обрав сам користувач', async () => {
    const panel = await openPanel()
    const stored = () => JSON.parse(localStorage.getItem(storageKey)!) as { density?: string }
    all<HTMLInputElement>('input[type="checkbox"]', panel).at(-1)!.click()
    await tick()
    expect(stored().density).toBeUndefined()

    const [compact, regular] = all('button', panel).filter((el) => /Щільно|Звичайно/.test(el.textContent!))
    compact!.click()
    await tick()
    expect(stored().density).toBe('sm')
    expect([compact, regular].map((el) => el!.getAttribute('aria-pressed'))).toEqual(['true', 'false'])
  })

  it('порожнє поле ширини лишає ширину, а не стискає колонку до мінімуму', async () => {
    const panel = await openPanel()
    const input = panel.querySelector<HTMLInputElement>('input[type="number"]')!
    input.value = ''
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await tick()
    expect(width()).toBe('200px')
    expect(input.value).toBe('200')
  })

  it('перестановка колонки не губить фокус', async () => {
    const panel = await openPanel({ headers: [...headers, { value: 'date', text: 'Дата', width: 100 }] })
    const up = panel.querySelector<HTMLButtonElement>('[aria-label="Перемістити «Дата» вище"]')!
    up.focus()
    up.click()
    await tick()
    expect(document.activeElement).toBe(up)

    // На краю списку «вище» вимикається, і фокус бере сусідня кнопка.
    while (!up.disabled) {
      up.click()
      await tick()
    }
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Перемістити «Дата» нижче')
  })

  it('права кнопка миші не тягне межу колонки', async () => {
    await mount(component, { headers, items: page(1), tableId: 's' })
    const grip = view!.host.querySelector('.cursor-col-resize')!
    const drag = async (button: number) => {
      grip.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button, clientX: 0 }))
      grip.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 60 }))
      grip.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 60 }))
      await tick()
      return width()
    }
    expect(await drag(2)).toBe('200px')
    expect(await drag(0)).toBe('260px')
  })
})

describe.each(BOTH)('каркас %s', (_, component) => {
  it('стрілка сортування не відсуває від краю підпис, вирівняний праворуч', async () => {
    await mount(component, { headers, items: page(1) })
    const [name, sum] = all('thead th button')
    expect(name!.className).not.toContain('flex-row-reverse')
    expect(sum!.className).toContain('flex-row-reverse')
  })

  it('оверлей оновлення лежить над закріпленими колонками', async () => {
    await mount(component, { headers, items: page(1), loading: true })
    const overlay = all('.absolute.inset-0').find((el) => el.textContent!.includes('Оновлення'))!
    expect(overlay.classList).toContain('z-10')
  })

  it('липка шапка відступає в scroll-padding, щоб не накривати фокус', async () => {
    vi.stubGlobal('ResizeObserver', class {
      constructor(private report: ResizeObserverCallback) {}
      observe(target: Element) {
        this.report([{ target, borderBoxSize: [{ blockSize: 40 }] } as unknown as ResizeObserverEntry], this as never)
      }
      disconnect() {}
    })
    await mount(component, { headers, items: page(1), stickyHeader: true, maxHeight: '20rem' })
    expect(view!.host.querySelector('.overflow-auto')!.getAttribute('style')).toContain('scroll-padding-top: 40px')
  })
})

describe.each(BOTH)('картки %s на телефоні', (_, component) => {
  const cards = { headers, items: page(1), mobileCards: true }
  const select = () => view!.host.querySelector<HTMLSelectElement>('select')!

  it('«Обрати всі» стоїть над картками', async () => {
    await mountModel(component, 'selected', { ...cards, selectable: true, selected: [] })
    const label = all('label').find((el) => /^\s*Обрати всі/.test(el.textContent!) && el.closest('[class~="md:hidden"]'))!
    label.querySelector('input')!.click()
    await tick()
    expect(view!.props.selected).toEqual([1, 2, 3, 4, 5])
  })

  it('сортування має свій рядок, а шеврон у ньому — власний', async () => {
    const sort = vi.fn()
    await mount(component, { ...cards, 'onUpdate:sort': sort })
    select().value = 'sum'
    select().dispatchEvent(new Event('change', { bubbles: true }))
    expect(sort).toHaveBeenLastCalledWith({ by: 'sum', dir: 'asc' })
    expect(select().className).toContain('appearance-none')
    expect(select().nextElementSibling!.matches('svg[aria-hidden="true"].pointer-events-none')).toBe(true)
  })

  it('схована колонка лишається в списку, доки нею відсортовано', async () => {
    await mount(component, {
      ...cards,
      headers: headers.map((header) => (header.value === 'sum' ? { ...header, visible: false } : header)),
      sort: { by: 'sum', dir: 'desc' },
    })
    expect(all('option', select()).map((el) => el.textContent!.trim())).toEqual(['Як є', 'Назва', 'Сума'])
    expect(select().value).toBe('sum')
  })
})

describe('стани карток UiTreeTable ті самі, що в UiTable', () => {
  const cardsOf = () => view!.host.querySelector<HTMLElement>('[role="tree"]')!.parentElement!

  it('скелетон, «Оновлення…» і слот empty', async () => {
    await mount(
      UiTreeTable,
      { headers, items: [], mobileCards: true, loading: true, skeletonRows: 3 },
      { empty: () => h('p', { class: 'mine' }, 'Нічого') },
    )
    expect(all('[role="tree"] > [aria-hidden="true"]')).toHaveLength(3)

    await view!.update({ loading: false })
    expect(cardsOf().querySelector('.mine')).not.toBeNull()

    await view!.update({ items: tree, loading: true })
    expect(cardsOf().textContent).toContain('Оновлення…')
  })
})

describe('назви й вирівнювання', () => {
  it('ariaLabel іде на саму <table>', async () => {
    await mount(UiTable, { headers, items: page(1), ariaLabel: 'Замовлення' })
    expect(view!.host.querySelector('table')!.getAttribute('aria-label')).toBe('Замовлення')
  })

  it('aria-multiselectable — лише там, де роль його дозволяє: не на рідній <table>', async () => {
    await mount(UiTable, { headers, items: page(1), selectable: true })
    expect(all('[aria-multiselectable]')).toEqual([])
    view!.unmount()
    await mount(UiTreeTable, { headers, items: tree, selectable: true, mobileCards: true })
    expect(all('[aria-multiselectable="true"]').map((el) => el.getAttribute('role'))).toEqual(['treegrid', 'tree'])
  })

  it('UiTree має назву: власну або типову', async () => {
    await mount(UiTree, { items: [{ id: 'a', label: 'А' }] })
    expect(view!.host.querySelector('[role="tree"]')!.getAttribute('aria-label')).toBe('Дерево')
    await view!.update({ ariaLabel: 'Сторінки' })
    expect(view!.host.querySelector('[role="tree"]')!.getAttribute('aria-label')).toBe('Сторінки')
  })

  it('UiTreeTable вирівнює і значення: клас стоїть на span, який займає комірку', async () => {
    await mount(UiTreeTable, { headers, items: tree })
    const value = tableRows()[0]!.querySelectorAll('td')[1]!.querySelector('.flex-1')!
    expect(value.textContent!.trim()).toBe('6')
    expect(value.classList).toContain('text-right')
  })
})

describe('UiPagination', () => {
  const update = vi.fn()
  const mountPager = (props: Record<string, unknown>) => {
    update.mockClear()
    return mount(UiPagination, { page: 4, totalPages: 4, totalItems: 61, 'onUpdate:page': update, ...props })
  }
  const button = (name: string) =>
    all<HTMLButtonElement>('nav button').find((el) => (el.getAttribute('aria-label') ?? el.textContent!.trim()) === name)!

  it('зникла остання сторінка переводить на нову останню', async () => {
    await mountPager({})
    await view!.update({ totalPages: 3, totalItems: 60 })
    expect(update.mock.calls).toEqual([[3]])
  })

  it('але не на монтуванні й не від тимчасового нуля на час запиту', async () => {
    await mountPager({ totalPages: 3 })
    await view!.update({ totalPages: 0, totalItems: 0 })
    await view!.update({ totalPages: 4, totalItems: 61 })
    expect(update).not.toHaveBeenCalled()
  })

  it('клік по підсвіченій сторінці працює, коли батько стоїть на зниклій', async () => {
    await mountPager({ totalPages: 3 })
    button('3').click()
    expect(update.mock.calls).toEqual([[3]])
  })

  it('на час запиту кнопка лишається у фокусі, але не гортає', async () => {
    await mountPager({ page: 2 })
    const next = button('Наступна сторінка')
    next.focus()
    await view!.update({ disabled: true })
    // Рідний disabled у браузері забирає фокус у <body>.
    expect(next.disabled).toBe(false)
    expect(next.getAttribute('aria-disabled')).toBe('true')
    next.click()
    expect(update).not.toHaveBeenCalled()
  })

  it('розмір сторінки повертає собі фокус, коли запит завершився', async () => {
    await mountPager({ pageSize: 20, pageSizeOptions: [20, 50] })
    const select = view!.host.querySelector('select')!
    select.focus()
    await view!.update({ disabled: true })
    select.blur()
    await view!.update({ disabled: false })
    await nextTick()
    expect(document.activeElement).toBe(select)

    // Людина вже пішла далі — фокус не відбираємо.
    await view!.update({ disabled: true })
    button('1').focus()
    await view!.update({ disabled: false })
    await nextTick()
    expect(document.activeElement).toBe(button('1'))
  })

  it('шеврон розміру сторінки — власний', async () => {
    await mountPager({ pageSize: 20, pageSizeOptions: [20, 50] })
    const select = view!.host.querySelector('select')!
    expect(select.className).toContain('appearance-none')
    expect(select.nextElementSibling!.matches('svg[aria-hidden="true"].pointer-events-none')).toBe(true)
  })
})

describe('UiVirtualList', () => {
  const slots = { item: ({ item }: { item: { name: string } }) => item.name }
  const list = () => view!.host.firstElementChild as HTMLElement
  const firstShown = () => /Рядок \d+/.exec(list().textContent!)![0]

  it('видалений унизу рядок не перекидає на початок списку', async () => {
    stubHeight(300)
    await mount(UiVirtualList, { items: page(1, 300), itemHeight: 36 }, slots)
    await scrollTo(list(), 300 * 36 - 300)
    await view!.update({ items: page(1, 299) })
    await tick()
    expect(list().scrollTop).toBe(299 * 36 - 300)
  })

  it('повернутий із KeepAlive список не порожній: позиція читається з висотою', async () => {
    stubHeight(300)
    let resized = () => {}
    vi.stubGlobal('ResizeObserver', class {
      constructor(report: () => void) { resized = report }
      observe() {}
      disconnect() {}
    })
    await mount(UiVirtualList, { items: page(1, 300), itemHeight: 36 }, slots)
    await scrollTo(list(), 5000)
    expect(firstShown()).not.toBe('Рядок 1')
    // Браузер повертає вузол із нульовою прокруткою і без події scroll.
    list().scrollTop = 0
    resized()
    await tick()
    expect(firstShown()).toBe('Рядок 1')
  })
})

describe('UiTree', () => {
  const items = [
    { id: 'a', label: 'А', children: [{ id: 'a1', label: 'А1' }, { id: 'a2', label: 'А2' }] },
    { id: 'b', label: 'Б', disabled: true, children: [{ id: 'b1', label: 'Б1' }] },
    { id: 'c', label: 'В' },
  ]
  const nodes = () => all('[role="treeitem"]')
  const focused = () => document.activeElement?.textContent?.trim()

  it('клавіші й клік контролу у слоті item належать йому', async () => {
    const select = vi.fn()
    await mount(
      UiTree,
      { items, 'onUpdate:modelValue': select },
      { item: () => [h('input'), h('button', { type: 'button' }, '…')] },
    )
    expect(press(view!.host.querySelector('input')!, ' ').defaultPrevented).toBe(false)
    expect(press(view!.host.querySelector('button')!, 'Enter').defaultPrevented).toBe(false)
    view!.host.querySelector('button')!.click()
    expect(select).not.toHaveBeenCalled()
  })

  it('→ на листку не робить нічого', async () => {
    await mount(UiTree, { items, expanded: ['a'] })
    nodes()[1]!.focus()
    press(nodes()[1]!, 'ArrowRight')
    await tick()
    expect(focused()).toBe('А1')
  })

  it('гілку вимкненого вузла відкриває і шеврон, не лише клавіатура', async () => {
    await mount(UiTree, { items })
    const toggle = nodes()[1]!.querySelector<HTMLElement>('[aria-hidden="true"]')!
    expect(nodes()[1]!.classList).toContain('pointer-events-none')
    expect(toggle.classList).toContain('pointer-events-auto')
  })

  it('фокус зниклого рядка переходить до видимого предка або сусіда', async () => {
    await mount(UiTree, { items, expanded: ['a'] })
    nodes()[2]!.focus()
    await view!.update({ expanded: [] })
    await tick()
    expect(focused()).toBe('А')

    await view!.update({ items: items.slice(1) })
    await tick()
    expect(focused()).toBe('Б')
  })
})
