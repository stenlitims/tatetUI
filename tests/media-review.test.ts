import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, KeepAlive, nextTick, reactive, ref } from 'vue'
import type { VNode } from 'vue'
import UiCarousel from '~/components/ui/UiCarousel.vue'
import UiChatLog from '~/components/ui/UiChatLog.vue'
import UiChatMessage from '~/components/ui/UiChatMessage.vue'
import UiContextMenu from '~/components/ui/UiContextMenu.vue'
import UiLightbox from '~/components/ui/UiLightbox.vue'
import UiPromptInput from '~/components/ui/UiPromptInput.vue'
import UiScrollArea from '~/components/ui/UiScrollArea.vue'
import UiSortableList from '~/components/ui/UiSortableList.vue'
import UiSwipeActions from '~/components/ui/UiSwipeActions.vue'
import UiSwipeStack from '~/components/ui/UiSwipeStack.vue'
import { loopPlace, loopStep } from '~/utils/carousel'
import { limitScroll } from '~/utils/sortable'
import { mountComponent } from './helpers/mountComponent'

/*
 * Регресії групи «медіа й жести»: карусель, стек екранів, галерея,
 * сортування, чат, композер і область прокрутки. Верстки в happy-dom немає,
 * тож розміри підставлено; те, що залежить від справжньої розкладки чи
 * рушія браузера, перевірялося в Chromium і WebKit окремо.
 */

type Mounted = Awaited<ReturnType<typeof mountComponent>>
let mounted: Mounted[] = []

async function flush() {
  for (let index = 0; index < 6; index += 1) {
    await nextTick()
    await Promise.resolve()
  }
}

/*
 * Подію, яку вже бачив один обробник Vue, наступний на її шляху пропускає,
 * якщо його повісили в ту саму мілісекунду. Для вкладених жестів це означало б
 * тест, що проходить чи падає залежно від швидкості машини.
 */
async function ready(instance: Mounted) {
  mounted.push(instance)
  await flush()
  if (vi.isFakeTimers()) vi.advanceTimersByTime(2)
  else await new Promise((resolve) => setTimeout(resolve, 2))
  return instance
}

const mount = async (render: () => unknown) => ready(await mountComponent({ render }))

afterEach(() => {
  for (const instance of mounted) instance.unmount()
  mounted = []
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate
  delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations
})

/** Web Animations у happy-dom немає; `cancel` — анімація, що вже грає. */
function stubAnimations(cancel = () => undefined as void) {
  const animate = vi.fn()
  Object.assign(HTMLElement.prototype, { animate, getAnimations: () => [{ cancel }] })
  return animate
}

function pointer(target: Element, type: string, x: number, y = 100, init: PointerEventInit = {}) {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, isPrimary: true, pointerType: 'touch', clientX: x, clientY: y, ...init }),
  )
}

/** Палець пройшов по горизонталі, але ще не піднявся. */
function drag(target: Element, from: number, to: number) {
  pointer(target, 'pointerdown', from)
  for (let step = 1; step <= 6; step += 1) pointer(target, 'pointermove', from + ((to - from) * step) / 6)
}

function press(target: EventTarget, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

/** Клік вказівником: у `element.click()` detail 0 — як у клавіатури. */
const tap = (target: Element) =>
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))

/** Чи скасував обробник типову дію браузера. */
const prevented = (target: Element, event: Event) => !target.dispatchEvent(event)

const byId = (id: string) => document.getElementById(id)!
const byLabel = (label: string) => document.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!

/** ResizeObserver, який «спрацьовує» за викликом `resize()`. */
function stubResizeObserver() {
  const callbacks: Array<() => void> = []
  const observed: Element[] = []
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) {
      callbacks.push(callback)
    }
    observe(element: Element) {
      observed.push(element)
    }
    disconnect() {
      observed.length = 0
    }
  })
  return { observed, resize: () => callbacks.forEach((callback) => callback()) }
}

/* ------------------------------------------------------------------ */
/*  Клік одразу після монтування                                      */
/* ------------------------------------------------------------------ */

// Годинник спинено, тож «та сама мілісекунда» — завжди, а не раз на кілька
// запусків. Людина так швидко не клацає, а тести споживача — так.
it.each<[string, (button: () => VNode) => VNode]>([
  ['UiCarousel', (button) => h(UiCarousel as never, { items: [1, 2] }, { slide: button })],
  ['UiSwipeActions', (button) => h(UiSwipeActions, { actions: [{ key: 'pin', label: 'Закріпити' }] }, button)],
])('%s: клік у мить монтування доходить до обробника споживача', async (_, render) => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.now())
  const onClick = vi.fn()
  await mount(() => render(() => h('button', { type: 'button', class: 'buy', onClick }, 'Купити')))
  document.querySelector<HTMLButtonElement>('.buy')!.click()
  expect(onClick).toHaveBeenCalledTimes(1)
})

/* ------------------------------------------------------------------ */
/*  Карусель                                                          */
/* ------------------------------------------------------------------ */

async function carousel(
  props: Record<string, unknown> = {},
  slide = (item: number): VNode => h('button', { id: `slide-${item}`, type: 'button' }, `Слайд ${item}`),
) {
  const state = reactive<Record<string, unknown>>({ items: [1, 2, 3, 4], modelValue: 0, ...props })
  const onUpdate = vi.fn((value: number) => {
    state.modelValue = value
  })
  const { host } = await mount(() =>
    h(UiCarousel as never, { ...state, 'onUpdate:modelValue': onUpdate }, { slide: ({ item }: { item: number }) => slide(item) }),
  )
  const section = host.querySelector<HTMLElement>('section')!
  const track = section.querySelector<HTMLElement>('div > div')!
  const number = (value: string, pattern: RegExp) => Number(pattern.exec(value)?.[1] ?? 0)
  return {
    state,
    onUpdate,
    section,
    track,
    /** Скільки слайдів ліворуч від кадру. */
    at: () => 0 - number(track.style.transform, /calc\((-?\d+)%/) / 100,
    /** Зсув треку за пальцем, px. */
    offset: () => number(track.style.transform, /\+ (-?[\d.]+)px/),
    /** Де насправді стоїть кожен слайд — разом із власним transform. */
    places: () =>
      Array.from(track.children, (node, index) => index + number((node as HTMLElement).style.transform, /translateX\((-?\d+)%\)/) / 100),
  }
}

describe('UiCarousel: жест', () => {
  it('після свайпу працює вже перший клік, зокрема з клавіатури', async () => {
    const clicked = vi.fn()
    const { state } = await carousel({}, (item) => h('button', { id: `slide-${item}`, type: 'button', onClick: clicked }, 'Купити'))
    drag(byId('slide-1'), 300, 100)
    pointer(byId('slide-1'), 'pointerup', 100)
    await flush()
    expect(state.modelValue).toBe(1)

    // Браузер після свайпу пальцем кліку не шле — цей уже справжній.
    byId('slide-2').click()
    expect(clicked).toHaveBeenCalledTimes(1)
    pointer(byId('slide-2'), 'pointerdown', 200)
    pointer(byId('slide-2'), 'pointerup', 200)
    tap(byId('slide-2'))
    expect(clicked).toHaveBeenCalledTimes(2)
  })

  it('вертикальний рух трек не чіпає, навіть коли палець далі йде вбік', async () => {
    const { offset, state } = await carousel()
    const target = byId('slide-1')
    pointer(target, 'pointerdown', 200, 100)
    pointer(target, 'pointermove', 202, 140)
    pointer(target, 'pointermove', 120, 180)
    await flush()
    expect(offset()).toBe(0)
    pointer(target, 'pointerup', 60, 200)
    await flush()
    expect(state.modelValue).toBe(0)
  })

  it('картинку в слайді браузер не тягне сам, а з draggable=false — тягне', async () => {
    const { state } = await carousel()
    const dragstart = () => new Event('dragstart', { bubbles: true, cancelable: true })
    expect(prevented(byId('slide-1'), dragstart())).toBe(true)
    state.draggable = false
    await flush()
    expect(prevented(byId('slide-1'), dragstart())).toBe(false)
  })

  it('автогортання чекає, поки палець тримає слайд', async () => {
    vi.useFakeTimers()
    const { state } = await carousel({ autoplay: true, interval: 1000 })
    const target = byId('slide-1')
    drag(target, 200, 180)
    await flush()
    vi.advanceTimersByTime(3000)
    await flush()
    expect(state.modelValue).toBe(0)

    pointer(target, 'pointercancel', 180)
    await flush()
    vi.advanceTimersByTime(1000)
    expect(state.modelValue).toBe(1)
  })

  it('вкладена карусель гортає сама, зовнішня стоїть', async () => {
    const inner = ref(1)
    const outer = await carousel({}, (item) =>
      item === 1
        ? h(UiCarousel as never, { items: [1, 2, 3], modelValue: inner.value, 'onUpdate:modelValue': (value: number) => (inner.value = value) }, {
            slide: (slot: { item: number }) => h('p', { id: `inner-${slot.item}` }, 'Фото'),
          })
        : h('p', 'Слайд'),
    )
    drag(byId('inner-2'), 300, 100)
    await flush()
    expect(outer.offset()).toBe(0)
    pointer(byId('inner-2'), 'pointerup', 100)
    await flush()
    expect(inner.value).toBe(2)
    expect(outer.state.modelValue).toBe(0)
  })
})

describe('UiCarousel: фокус, клавіші, модель', () => {
  it('фокус зі слайда чи стрілки, що зникають, переходить на карусель', async () => {
    const { state, section } = await carousel({ items: [1, 2] })
    byId('slide-1').focus()
    state.modelValue = 1
    await flush()
    expect(document.activeElement).toBe(section)

    byLabel('Попередній слайд').focus()
    byLabel('Попередній слайд').click()
    await flush()
    // На першому слайді стрілка «назад» вимкнена: фокус на ній загубився б.
    expect(document.activeElement).toBe(section)
    press(section, 'ArrowRight')
    expect(state.modelValue).toBe(1)
  })

  it('фокуса поза собою не чіпає', async () => {
    const { state } = await carousel()
    const field = document.body.appendChild(document.createElement('input'))
    field.focus()
    state.modelValue = 3
    await flush()
    expect(document.activeElement).toBe(field)
  })

  it('сполучення з Alt, Ctrl і ⌘ лишає браузеру', async () => {
    const { section, onUpdate } = await carousel({ modelValue: 1 })
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      expect(press(section, 'ArrowLeft', init).defaultPrevented).toBe(false)
    }
    expect(onUpdate).not.toHaveBeenCalled()
    expect(press(section, 'ArrowLeft').defaultPrevented).toBe(true)
  })

  it('поки слайди вантажаться, збережений індекс не скидається', async () => {
    const { state, onUpdate, at } = await carousel({ items: [], modelValue: 2 })
    expect(onUpdate).not.toHaveBeenCalled()
    state.items = [1, 2, 3, 4]
    await flush()
    expect(at()).toBe(2)
    // Справжній вихід за межі обрізається, як і раніше.
    state.items = [1, 2]
    await flush()
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith(1)
  })
})

describe('UiCarousel: loop', () => {
  const settle = async (track: HTMLElement) => {
    track.dispatchEvent(new Event('transitionend'))
    await flush()
  }

  it('найкоротший крок по колу; нічию вирішує напрямок', () => {
    expect(loopStep(4, 0, 5)).toBe(1)
    expect(loopStep(0, 4, 5)).toBe(-1)
    expect(loopStep(0, 2, 5)).toBe(2)
    expect(loopStep(0, 3, 5)).toBe(-2)
    expect(loopStep(0, 1, 2)).toBe(1)
    expect(loopStep(0, 1, 2, -1)).toBe(-1)
    expect([loopPlace(-1, 0, 4), loopPlace(4, 3, 4), loopPlace(2, 3, 4)]).toEqual([3, 4, 6])
  })

  it('з останнього на перший — крок уперед, а слайди в DOM не дублюються', async () => {
    const { at, places, state, track } = await carousel({ loop: true, modelValue: 3 })
    byLabel('Наступний слайд').click()
    await flush()
    expect(state.modelValue).toBe(0)
    expect(at()).toBe(4)
    expect(places()).toEqual([4, 5, 6, 3])
    expect(document.querySelectorAll('[id^="slide-"]')).toHaveLength(4)

    await settle(track)
    expect(at()).toBe(0)
    expect(places()).toEqual([0, 1, 2, 3])

    byLabel('Перейти до слайда 4').click()
    await flush()
    expect(at()).toBe(-1)
    expect(places()[3]).toBe(-1)
  })

  it('на краю за пальцем — сусід, а не порожнеча', async () => {
    const four = await carousel({ loop: true })
    drag(byId('slide-1'), 100, 220)
    await flush()
    expect(four.offset()).toBe(120)
    expect(four.places()[3]).toBe(-1)
  })

  it('два слайди: єдиний сусід стоїть з того боку, куди тягнуть', async () => {
    const { places } = await carousel({ loop: true, items: [1, 2] })
    drag(byId('slide-1'), 100, 220)
    await flush()
    expect(places()[1]).toBe(-1)
    pointer(byId('slide-1'), 'pointermove', 20)
    await flush()
    expect(places()[1]).toBe(1)
  })

  it('кліки, швидші за анімацію, не лишають дірок на шляху', async () => {
    const { at, places } = await carousel({ loop: true, items: [1, 2, 3] })
    for (let step = 0; step < 7; step += 1) {
      const before = at()
      byLabel('Наступний слайд').click()
      await flush()
      expect(at()).toBe(before + 1)
      expect(places()).toEqual(expect.arrayContaining([before, before + 1]))
    }
  })
})

/* ------------------------------------------------------------------ */
/*  Стек екранів                                                      */
/* ------------------------------------------------------------------ */

describe('UiSwipeStack: чий палець', () => {
  const pages = () => document.querySelectorAll<HTMLElement>('[data-swipe-stack-page]')

  async function stack(page: () => unknown) {
    vi.useFakeTimers()
    const onBack = vi.fn()
    await mount(() => h(UiSwipeStack, { open: true, onBack }, { base: () => 'Список', page }))
    return onBack
  }

  async function release(target: Element, x: number) {
    pointer(target, 'pointerup', x)
    vi.advanceTimersByTime(400)
    await flush()
  }

  it('карусель на екрані гортає слайд, а екран не їде й не закривається', async () => {
    const index = ref(1)
    const onBack = await stack(() =>
      h(UiCarousel as never, { items: [1, 2, 3], modelValue: index.value, 'onUpdate:modelValue': (value: number) => (index.value = value) }, {
        slide: ({ item }: { item: number }) => h('p', { id: `photo-${item}` }, 'Фото'),
      }),
    )
    drag(byId('photo-2'), 10, 600)
    await flush()
    expect(pages()[0]!.style.transform).toBe('')
    await release(byId('photo-2'), 600)
    expect(index.value).toBe(0)
    expect(onBack).not.toHaveBeenCalled()
  })

  it('з двох вкладених стеків свайп закриває лише внутрішній', async () => {
    const inner = vi.fn()
    const outer = await stack(() =>
      h(UiSwipeStack, { open: true, onBack: inner }, { base: () => 'Чат', page: () => h('p', { id: 'deep' }, 'Профіль') }),
    )
    drag(byId('deep'), 10, 600)
    await release(byId('deep'), 600)
    expect(inner).toHaveBeenCalledTimes(1)
    expect(outer).not.toHaveBeenCalled()
  })

  it('над кодом, що прокручується вбік, екран не зрушує', async () => {
    await stack(() => h('pre', { id: 'code', style: 'overflow-x: auto' }, 'код'))
    Object.defineProperties(byId('code'), { scrollWidth: { value: 900 }, clientWidth: { value: 300 } })
    drag(byId('code'), 10, 600)
    await flush()
    expect(pages()[0]!.style.transform).toBe('')
  })

  // Не регресія, а межа рішення: жести домовляються позначкою, бо
  // stopPropagation сховав би рух від довгого натискання.
  it('повільний свайп рядка не відкриває контекстне меню навколо нього', async () => {
    vi.useFakeTimers()
    const open = vi.fn()
    await mount(() =>
      h(UiContextMenu, { modelValue: false, 'onUpdate:modelValue': open }, {
        default: ({ targetAttrs }: { targetAttrs: Record<string, unknown> }) =>
          h('div', { ...targetAttrs }, h(UiSwipeActions, { actions: [{ key: 'pin', label: 'Закріпити' }] }, () => h('p', { id: 'row' }, 'Рядок'))),
        content: () => h('button', { role: 'menuitem' }, 'Дія'),
      }),
    )
    drag(byId('row'), 200, 120)
    vi.advanceTimersByTime(900)
    expect(open).not.toHaveBeenCalled()
  })
})

describe('UiSwipeStack: фокус іде разом з екраном', () => {
  async function stack(base: () => VNode, page: () => VNode = () => h('p', 'Деталі')) {
    const state = reactive({ open: false })
    const { host } = await mount(() => h(UiSwipeStack, { open: state.open }, { base, page }))
    const toggle = async (open: boolean) => {
      state.open = open
      await flush()
    }
    return { toggle, baseScreen: host.firstElementChild!.firstElementChild as HTMLElement }
  }

  it('з рядка — на верхній екран, назад — на той самий рядок', async () => {
    const { toggle } = await stack(() => h('button', { id: 'row', type: 'button' }, 'Рядок'))
    byId('row').focus()
    await toggle(true)
    const screen = document.querySelector('[data-swipe-stack-page]')!
    expect(document.activeElement).toBe(screen)
    await toggle(false)
    expect(document.activeElement).toBe(byId('row'))
  })

  it('на поле пошуку не повертається: вискочила б клавіатура', async () => {
    const { toggle, baseScreen } = await stack(() => h('input', { id: 'search' }))
    byId('search').focus()
    await toggle(true)
    await toggle(false)
    expect(document.activeElement).toBe(baseScreen)
    // tabindex — лише на час фокуса, інакше клік по тексту крав би фокус.
    baseScreen.blur()
    expect(baseScreen.hasAttribute('tabindex')).toBe(false)
  })

  it('поле, яке верхній екран сфокусував сам, лишається', async () => {
    const { toggle } = await stack(
      () => h('button', { id: 'row', type: 'button' }, 'Рядок'),
      () => h('input', { id: 'reply', onVnodeMounted: (vnode: VNode) => (vnode.el as HTMLElement).focus() }),
    )
    byId('row').focus()
    await toggle(true)
    expect(document.activeElement).toBe(byId('reply'))
  })
})

/* ------------------------------------------------------------------ */
/*  Сортування                                                        */
/* ------------------------------------------------------------------ */

describe('UiSortableList', () => {
  /** Рядки по 40px з проміжком 10px; `shift` — зсув від анімації, що ще грає. */
  function fakeRows(shift = () => 0) {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const top = this.tagName === 'LI' ? Array.from(this.parentElement!.children).indexOf(this) * 50 + shift() : 0
      return { top, height: 40, bottom: top + 40 } as DOMRect
    })
  }

  async function list(ids = [1, 2, 3]) {
    const state = reactive({ items: ids.map((id) => ({ id })), disabled: false })
    const onReorder = vi.fn()
    const { app } = await mount(() =>
      h(UiSortableList as never, {
        modelValue: state.items,
        'onUpdate:modelValue': (value: Array<{ id: number }>) => (state.items = value),
        labelField: 'id',
        disabled: state.disabled,
        onReorder,
      }),
    )
    return { app, state, onReorder, handle: (id: number) => byLabel(`Перемістити: ${id}`), order: () => state.items.map((item) => item.id) }
  }

  const grab = (handle: Element, from: number, to: number) => {
    pointer(handle, 'pointerdown', 10, from, { pointerType: 'mouse' })
    pointer(handle, 'pointermove', 10, to, { pointerType: 'mouse' })
  }

  it('рядок, доданий на місці посеред перетягування, скасовує жест, а не ламає порядок', async () => {
    fakeRows()
    const { state, handle, order, onReorder } = await list()
    grab(handle(1), 60, 170)
    state.items.unshift({ id: 99 })
    await flush()
    pointer(handle(1), 'pointerup', 10, 170)
    await flush()
    expect(order()).toEqual([99, 1, 2, 3])
    expect(onReorder).not.toHaveBeenCalled()
    expect(document.querySelectorAll('li[style*="translate"]')).toHaveLength(0)
  })

  it('Escape повертає лише піднятий рядок — додані тим часом лишаються', async () => {
    const { state, handle, order } = await list()
    handle(1).click()
    await flush()
    press(handle(1), 'ArrowDown')
    await flush()
    state.items.push({ id: 77 })
    await flush()
    press(handle(1), 'Escape')
    await flush()
    expect(order()).toEqual([1, 2, 3, 77])
  })

  it('disabled посеред перетягування відпускає рядок, і наступний жест працює', async () => {
    fakeRows()
    const { state, handle, order, onReorder } = await list()
    grab(handle(1), 60, 170)
    await flush()
    state.disabled = true
    await flush()
    expect(document.querySelectorAll('li[style*="translate"]')).toHaveLength(0)
    expect(order()).toEqual([1, 2, 3])

    state.disabled = false
    await flush()
    grab(handle(1), 60, 170)
    pointer(handle(1), 'pointerup', 10, 170)
    expect(onReorder).toHaveBeenCalledExactlyOnceWith({ from: 0, to: 2 })
  })

  it('disabled з піднятим рядком завершує переміщення, а не губить reorder', async () => {
    const { state, handle, onReorder } = await list()
    handle(1).click()
    await flush()
    press(handle(1), 'ArrowDown')
    await flush()
    state.disabled = true
    await flush()
    expect(onReorder).toHaveBeenCalledExactlyOnceWith({ from: 0, to: 1 })
  })

  it('список скоротився до рядка між натисканням і рухом — без помилки', async () => {
    fakeRows()
    const { app, state, handle } = await list([1, 2])
    const onError = vi.fn()
    app.config.errorHandler = onError
    pointer(handle(1), 'pointerdown', 10, 60, { pointerType: 'mouse' })
    state.items = [{ id: 1 }]
    await flush()
    pointer(handle(1), 'pointermove', 10, 120, { pointerType: 'mouse' })
    expect(onError).not.toHaveBeenCalled()
  })

  it('ручка не віддає браузеру ні фокус, ні перетягування картинки', async () => {
    const { handle } = await list()
    expect(prevented(handle(1), new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(true)
    expect(prevented(handle(1), new Event('dragstart', { bubbles: true, cancelable: true }))).toBe(true)
  })

  it('затиснута стрілка міряє місце рядка, а не кадр попередньої анімації', async () => {
    let running = 30
    fakeRows(() => running)
    const animate = stubAnimations(() => {
      running = 0
    })
    const { handle } = await list([1, 2])
    handle(1).click()
    await flush()
    press(handle(1), 'ArrowDown')
    await flush()
    // Рядок 1 видно на 30px, стане на 50; рядок 2 видно на 80, стане на 0.
    expect(animate.mock.calls.map(([frames]) => frames[0].transform).sort()).toEqual(['translateY(-20px)', 'translateY(80px)'])
  })

  it('автопрокрутка зупиняється за крок від краю списку', () => {
    const view = { top: 0, bottom: 800 }
    // До низу списку ще далеко — швидкість повна; лишилося 5px — доїжджає їх.
    expect(limitScroll(14, { top: -100, bottom: 2000 }, view)).toBe(14)
    expect(limitScroll(14, { top: -100, bottom: 757 }, view)).toBe(5)
    expect(limitScroll(14, { top: -100, bottom: 300 }, view)).toBe(0)
    expect(limitScroll(-14, { top: 43, bottom: 900 }, view)).toBe(-5)
    expect(limitScroll(-14, { top: 200, bottom: 900 }, view)).toBe(0)
  })
})

/* ------------------------------------------------------------------ */
/*  Галерея                                                           */
/* ------------------------------------------------------------------ */

describe('UiLightbox', () => {
  const images = [{ src: '/a.jpg', alt: 'Фасад' }, { src: '/b.jpg', alt: 'Хол' }, { src: '/c.jpg', alt: 'Тераса' }]
  const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')
  const slide = () => document.body.querySelector<HTMLElement>('[data-lightbox-slide]:not([inert])')!
  const fade = () => document.body.querySelector<HTMLElement>('[data-ui-overlay]')!.style.getPropertyValue('--ui-lightbox-fade')
  const spoken = () => dialog()!.querySelector('[aria-live]')!.textContent

  async function gallery(props: Record<string, unknown> = {}, slots: Record<string, unknown> = {}) {
    return ready(await mountComponent(UiLightbox, { modelValue: true, images, ...props }, slots))
  }

  it('перемальований батько не повертає її на фото, з якого відкрили', async () => {
    const { update } = await gallery()
    press(document, 'ArrowRight')
    await flush()
    await update({ images: images.map((image) => ({ ...image })) })
    await flush()
    expect(spoken()).toContain('2 з 3')
  })

  it('з origin на повільній мережі мініатюра-заглушка з’являється за 600 мс', async () => {
    vi.useFakeTimers()
    // Без анімацій браузера галерея політ не планує й заглушку не притримує.
    stubAnimations()
    const thumbnail = document.body.appendChild(document.createElement('img'))
    thumbnail.getBoundingClientRect = () => new DOMRect(10, 10, 100, 100)
    const { update } = await gallery({
      modelValue: false,
      images: [{ src: '/a.jpg', thumbnail: '/a-small.jpg', alt: 'Фасад' }],
      origin: () => thumbnail,
    })
    await update({ modelValue: true })
    await flush()
    const placeholder = () => slide().querySelector('img[aria-hidden="true"]')
    expect(placeholder()).toBeNull()
    vi.advanceTimersByTime(600)
    await flush()
    expect(placeholder()?.getAttribute('src')).toBe('/a-small.jpg')
  })

  it('слайдшоу минає відео, яке не завантажилося', async () => {
    vi.useFakeTimers()
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    const onIndex = vi.fn()
    await gallery({ images: [{ src: '/clip.mp4', alt: 'Відео' }, images[1]!], autoplay: true, interval: 2000, 'onUpdate:index': onIndex })
    slide().querySelector('video')!.dispatchEvent(new Event('error'))
    await flush()
    vi.advanceTimersByTime(2000)
    expect(onIndex).toHaveBeenCalledExactlyOnceWith(1)
  })

  it('батько лишив її відкритою після змаху вниз — фото повертається на місце', async () => {
    vi.useFakeTimers()
    const onUpdate = vi.fn()
    await gallery({ 'onUpdate:modelValue': onUpdate })
    const photo = slide().querySelector('img')!
    pointer(photo, 'pointerdown', 300, 200)
    pointer(photo, 'pointermove', 300, 260)
    pointer(photo, 'pointermove', 300, 460)
    pointer(photo, 'pointerup', 300, 460)
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith(false)
    expect(Number(fade())).toBeLessThan(1)
    vi.advanceTimersByTime(600)
    expect(Number(fade())).toBe(1)
  })

  it('довгий власний слайд палець прокручує, а не закриває галерею', async () => {
    const onUpdate = vi.fn()
    await gallery(
      { images: [{ type: 'custom', src: 'text', alt: 'Умови' }], 'onUpdate:modelValue': onUpdate },
      { custom: () => h('div', { id: 'terms', style: 'overflow-y: auto' }, 'Довгий текст') },
    )
    Object.defineProperties(byId('terms'), { scrollHeight: { value: 900 }, clientHeight: { value: 300 } })
    const pull = (pointerType: string) => {
      pointer(byId('terms'), 'pointerdown', 300, 200, { pointerType })
      pointer(byId('terms'), 'pointermove', 300, 260, { pointerType, buttons: 1 })
      pointer(byId('terms'), 'pointermove', 300, 460, { pointerType, buttons: 1 })
      pointer(byId('terms'), 'pointerup', 300, 460, { pointerType })
    }
    pull('touch')
    expect(onUpdate).not.toHaveBeenCalled()
    // Миша перетягуванням не прокручує — для неї жест лишається.
    pull('mouse')
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('сполучення з Alt, Ctrl і ⌘ лишає браузеру', async () => {
    const onIndex = vi.fn()
    await gallery({ index: 1, 'onUpdate:index': onIndex })
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      expect(press(document, 'ArrowLeft', init).defaultPrevented).toBe(false)
      expect(press(document, '+', init).defaultPrevented).toBe(false)
    }
    expect(onIndex).not.toHaveBeenCalled()
  })

  it('KeepAlive сховав сторінку — галерея виходить із <body> і просить її закрити', async () => {
    const page = ref('gallery')
    const open = ref(true)
    const onUpdate = vi.fn((value: boolean) => (open.value = value))
    const Gallery = { render: () => h(UiLightbox, { modelValue: open.value, images, 'onUpdate:modelValue': onUpdate }) }
    const Other = { render: () => h('p', 'Інша сторінка') }
    await mount(() => h(KeepAlive, null, () => h(page.value === 'gallery' ? Gallery : Other)))
    expect(dialog()).not.toBeNull()

    page.value = 'other'
    await flush()
    expect(dialog()).toBeNull()
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith(false)
    expect(document.body.dataset.overlayScrollLocked).toBeUndefined()

    page.value = 'gallery'
    await flush()
    expect(dialog()).toBeNull()
    open.value = true
    await flush()
    expect(dialog()).not.toBeNull()
  })

  it('батько не дав закрити галерею схованої сторінки — інша сторінка все одно гортається', async () => {
    const page = ref('gallery')
    const Gallery = { render: () => h(UiLightbox, { modelValue: true, images }) }
    const Other = { render: () => h('p', 'Інша сторінка') }
    await mount(() => h(KeepAlive, null, () => h(page.value === 'gallery' ? Gallery : Other)))

    page.value = 'other'
    await flush()
    expect(dialog()).toBeNull()
    expect(document.body.dataset.overlayScrollLocked).toBeUndefined()
    expect(press(document, 'ArrowRight').defaultPrevented).toBe(false)

    page.value = 'gallery'
    await flush()
    expect(dialog()).not.toBeNull()
    expect(document.body.dataset.overlayScrollLocked).toBeDefined()
    expect(press(document, 'ArrowRight').defaultPrevented).toBe(true)
  })
})

/* ------------------------------------------------------------------ */
/*  Композер і стрічка чату                                           */
/* ------------------------------------------------------------------ */

describe('UiPromptInput', () => {
  async function prompt() {
    const state = reactive({ modelValue: 'Привіт' })
    const onSubmit = vi.fn()
    const { host } = await mount(() => h(UiPromptInput, { ...state, onSubmit }))
    return { state, onSubmit, field: host.querySelector('textarea')!, button: host.querySelector('button')! }
  }

  it('клік по кнопці не забирає фокус із поля', async () => {
    const { button } = await prompt()
    expect(prevented(button, new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(true)
  })

  it('надіслали з кнопки, поле очистили — фокус у полі, а не в <body>', async () => {
    const { state, field, button } = await prompt()
    button.focus()
    state.modelValue = ''
    await flush()
    expect(button.disabled).toBe(true)
    expect(document.activeElement).toBe(field)
  })

  it('затиснутий Enter надсилає один раз і рядків не додає', async () => {
    const { field, onSubmit } = await prompt()
    press(field, 'Enter')
    for (let index = 0; index < 5; index += 1) expect(press(field, 'Enter', { repeat: true }).defaultPrevented).toBe(true)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('зміна ширини перераховує висоту, повторний виклик без зміни — ні', async () => {
    const { resize } = stubResizeObserver()
    const frame = vi.fn((callback: () => void) => {
      callback()
      return 0
    })
    vi.stubGlobal('requestAnimationFrame', frame)
    const { field } = await prompt()
    let width = 600
    Object.defineProperties(field, { clientWidth: { get: () => width }, scrollHeight: { get: () => (width < 300 ? 96 : 48) } })
    resize()
    expect(field.style.height).toBe('48px')
    width = 260
    resize()
    expect(field.style.height).toBe('96px')
    resize()
    expect(frame).toHaveBeenCalledTimes(2)
  })
})

describe('UiChatLog', () => {
  const talk = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => ({ id: from + index, text: `№${from + index}` }))

  /** Вікно 200px, кожен рядок стрічки — 100px. */
  async function chat(messages: Array<{ id: number; text: string; from?: 'user' }>) {
    const { resize } = stubResizeObserver()
    const state = reactive({ messages, busy: false, loading: false, visible: true })
    const onReachStart = vi.fn()
    const { host } = await mount(() =>
      h(UiChatLog, { busy: state.busy, onReachStart }, () => [
        state.loading ? h('p', { key: 'loading' }, 'Завантаження…') : null,
        ...state.messages.map(({ id, ...message }) => h(UiChatMessage, { key: id, ...message })),
      ]),
    )
    const log = host.querySelector<HTMLElement>('[role="log"]')!
    const content = log.firstElementChild as HTMLElement
    const total = () => (state.visible ? content.children.length * 100 : 0)
    Object.defineProperties(log, {
      clientHeight: { get: () => (state.visible ? 200 : 0) },
      scrollHeight: { get: () => Math.max(state.visible ? 200 : 0, total()) },
    })
    Object.defineProperty(content, 'offsetHeight', { get: total })
    log.scrollTo = ((options: ScrollToOptions) => (log.scrollTop = Math.max(0, Math.min(options.top!, total() - 200)))) as never
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const row = Array.from(content.children).findIndex((node) => node.contains(this))
      return { top: row < 0 ? 0 : row * 100 - log.scrollTop } as DOMRect
    })
    const render = async () => {
      await flush()
      resize()
      await flush()
    }
    await render()
    return {
      state,
      log,
      onReachStart,
      render,
      scroll: async (top: number) => {
        log.scrollTop = top
        log.dispatchEvent(new Event('scroll'))
        await flush()
      },
      jump: () => host.querySelector('button')?.textContent?.trim(),
      status: () => host.querySelector('p[role="status"]')!.textContent,
    }
  }

  it('довантажену історію скрінрідер не зачитує, а нове повідомлення — так', async () => {
    const { state, log, render } = await chat(talk(10, 15))
    vi.useFakeTimers()
    state.messages.push(...talk(15, 16))
    await flush()
    expect(log.getAttribute('aria-live')).toBe('polite')

    state.messages.unshift(...talk(7, 10))
    // Без паузи: атрибут мусить стояти до того, як браузер розповість про зміну.
    await nextTick()
    expect(log.getAttribute('aria-live')).toBe('off')
    vi.advanceTimersByTime(1100)
    await nextTick()
    expect(log.getAttribute('aria-live')).toBe('polite')

    // Інша розмова — не історія цієї.
    state.messages = talk(100, 103)
    await nextTick()
    expect(log.getAttribute('aria-live')).toBe('polite')
    vi.useRealTimers()
    await render()
  })

  it('історія, додана над першим повідомленням, не зсуває читання й не здається новою', async () => {
    const { state, log, render, scroll, jump } = await chat(talk(10, 15))
    await scroll(0)
    state.messages.unshift(...talk(7, 10))
    await render()
    expect(log.scrollTop).toBe(300)
    expect(jump()).toBe('Донизу')
    state.messages.push(...talk(15, 16))
    await render()
    expect(jump()).toBe('Нові повідомлення')
  })

  it('де браузер сам тримає місце (overflow-anchor), стрічка йому не заважає', async () => {
    vi.stubGlobal('CSS', { supports: () => true })
    const { state, log, render, scroll } = await chat(talk(10, 15))
    await scroll(50)
    state.messages.unshift(...talk(7, 10))
    await render()
    expect(log.scrollTop).toBe(50)
  })

  it('схована й показана стрічка не вдає, що надійшло нове', async () => {
    const { state, render, scroll, jump } = await chat(talk(0, 5))
    await scroll(100)
    state.visible = false
    await render()
    state.visible = true
    await render()
    expect(jump()).toBe('Донизу')
  })

  it('очищена розмова знову стоїть унизу', async () => {
    const { state, log, render, scroll, jump } = await chat(talk(0, 5))
    await scroll(100)
    state.messages = []
    await render()
    // Кнопка зникає з анімацією — чекаємо, поки вона вийде з DOM.
    await vi.waitFor(() => expect(jump()).toBeUndefined())
    state.messages = talk(5, 9)
    await render()
    expect(log.scrollTop).toBe(200)
    expect(jump()).toBeUndefined()
  })

  it('зупинили до першого слова — власне запитання людині не зачитує', async () => {
    const { state, status } = await chat([{ id: 1, text: 'Скільки коштує?', from: 'user' }])
    state.busy = true
    await flush()
    expect(status()).toBe('Відповідь готується')
    state.busy = false
    await flush()
    expect(status()).toBe('')
  })

  it('reachStart — раз на підхід: індикатор завантаження вдруге не просить', async () => {
    const { state, onReachStart, render, scroll } = await chat(talk(10, 20))
    await scroll(400)
    expect(onReachStart).not.toHaveBeenCalled()
    await scroll(40)
    await scroll(10)
    expect(onReachStart).toHaveBeenCalledTimes(1)

    // Індикатор ліг над повідомленнями, браузер посунув прокрутку.
    state.loading = true
    await render()
    await scroll(110)
    await scroll(40)
    expect(onReachStart).toHaveBeenCalledTimes(1)

    state.loading = false
    state.messages.unshift(...talk(5, 10))
    await render()
    await scroll(510)
    expect(onReachStart).toHaveBeenCalledTimes(1)
    await scroll(20)
    expect(onReachStart).toHaveBeenCalledTimes(2)

    // Повернення на місце й новий рух угору злилися в одну подію scroll.
    state.messages.unshift(...talk(4, 5))
    await render()
    await scroll(10)
    expect(onReachStart).toHaveBeenCalledTimes(3)
  })

  it('reachStart після повернення до початку приходить знову, а без прокрутки — ніколи', async () => {
    const long = await chat(talk(0, 10))
    await long.scroll(20)
    await long.scroll(300)
    await long.scroll(20)
    expect(long.onReachStart).toHaveBeenCalledTimes(2)

    const short = await chat(talk(0, 1))
    await short.scroll(0)
    expect(short.onReachStart).not.toHaveBeenCalled()
  })
})

/* ------------------------------------------------------------------ */
/*  Область прокрутки                                                 */
/* ------------------------------------------------------------------ */

describe('UiScrollArea', () => {
  it('стежить за розміром кожного блока в слоті, а не лише першого', async () => {
    const { observed } = stubResizeObserver()
    await mount(() => h(UiScrollArea, null, () => [h('p', { id: 'first' }), h('p', { id: 'second' })]))
    expect(observed).toEqual(expect.arrayContaining([byId('first'), byId('second')]))
  })

  it('scrollToEnd() при prefers-reduced-motion переходить одразу', async () => {
    let reduce = false
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: reduce && query.includes('reduce'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    const behaviorOf = async () => {
      const area = ref<{ viewportEl: HTMLElement; scrollToEnd: () => void }>()
      await mount(() => h(UiScrollArea, { ref: area }, () => 'Вміст'))
      const scrollTo = vi.fn()
      area.value!.viewportEl.scrollTo = scrollTo
      area.value!.scrollToEnd()
      return scrollTo.mock.calls[0]![0].behavior
    }
    expect(await behaviorOf()).toBe('smooth')
    reduce = true
    expect(await behaviorOf()).toBe('instant')
  })
})
