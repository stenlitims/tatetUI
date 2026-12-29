import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, KeepAlive, nextTick, reactive, ref, Teleport, type Component } from 'vue'
import UiConfirmDialog from '~/components/ui/UiConfirmDialog.vue'
import UiContextMenu from '~/components/ui/UiContextMenu.vue'
import UiDrawer from '~/components/ui/UiDrawer.vue'
import UiHoverCard from '~/components/ui/UiHoverCard.vue'
import UiMenu from '~/components/ui/UiMenu.vue'
import UiModal from '~/components/ui/UiModal.vue'
import UiPopover from '~/components/ui/UiPopover.vue'
import UiSplitButton from '~/components/ui/UiSplitButton.vue'
import UiToaster from '~/components/ui/UiToaster.vue'
import UiTooltip from '~/components/ui/UiTooltip.vue'
import { useConfirm } from '~/composables/useConfirm'
import { getTabbable } from '~/composables/useFocusTrap'
import { useLazyTeleport } from '~/composables/useLazyTeleport'
import { useScrollLock } from '~/composables/useScrollLock'
import { useToast } from '~/composables/useToast'
import { createBackGuard, GUARD_KEY, type BackGuard } from '~/utils/backGuard'
import { observePanelSize } from '~/utils/overlayPosition'
import { mountComponent } from './helpers/mountComponent'

/*
 * Регресії з другого огляду оверлеїв. Кожен тест падає на коді до
 * виправлення; розкладку, яку happy-dom не рахує, перевірено в браузері.
 */

type Mounted = Awaited<ReturnType<typeof mountComponent>>
let mounted: Mounted[] = []

async function mount(render: () => unknown) {
  const instance = await mountComponent({ render } as Component)
  mounted.push(instance)
  return instance
}

function unmountAll() {
  for (const instance of mounted) instance.unmount()
  mounted = []
}

/**
 * Дочекатися рендеру — і наступної мілісекунди: обробник, повішений у ту
 * саму, у яку подію вже бачив інший, Vue минає, і тест падав би через раз.
 */
async function flush() {
  for (let index = 0; index < 8; index += 1) await nextTick()
  if (vi.isFakeTimers()) vi.advanceTimersByTime(1)
  else await new Promise((resolve) => setTimeout(resolve, 2))
}

/** Просунути підроблений час разом із рендерами між таймерами. */
async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await flush()
}

const byId = (id: string) => document.getElementById(id)!
const find = (selector: string) => document.querySelector<HTMLElement>(selector)!
const focusedId = () => document.activeElement?.id

function press(key: string, target: EventTarget = document.activeElement ?? document, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

/** `detail: 0` — так браузер позначає клік, зроблений клавішею. */
const click = (target: EventTarget, detail = 1) =>
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }))

function pointer(type: string, target: EventTarget, init: PointerEventInit = {}) {
  const event = new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, ...init,
  })
  target.dispatchEvent(event)
  return event
}

const mouse = (type: string, target: EventTarget, init: MouseEventInit = {}) => {
  const event = new MouseEvent(type, { bubbles: type !== 'mouseenter' && type !== 'mouseleave', cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

const vModel = (state: { open: boolean }) => ({
  modelValue: state.open,
  'onUpdate:modelValue': (value: boolean) => (state.open = value),
})

/** Фокус від миші: happy-dom вважає `:focus-visible` кожен фокус. */
function focusWithoutRing() {
  const matches = Element.prototype.matches
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
    return selector === ':focus-visible' ? false : matches.call(this, selector)
  })
}

afterEach(() => {
  unmountAll()
  useToast().dismissAll()
  document.body.replaceChildren()
  document.body.removeAttribute('style')
  document.documentElement.removeAttribute('style')
  delete document.body.dataset.overlayScrollLocked
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/* ------------------------------------------------------------------ */

describe('меню: вимкнені пункти й кнопка, на яку повертається фокус', () => {
  const items = (disabled: string) => () =>
    ['alpha', 'beta', 'gamma'].map((id) =>
      h('button', { id, key: id, type: 'button', role: 'menuitem', disabled: id === disabled }, id),
    )

  it('UiMenu: стрілка минає нативно вимкнений пункт, а не застрягає перед ним', async () => {
    await mount(() =>
      h(UiMenu, null, {
        trigger: ({ toggle, triggerAttrs }: any) => h('button', { ...triggerAttrs, id: 'trigger', onClick: toggle }, 'Дії'),
        content: items('beta'),
      }),
    )
    click(byId('trigger'), 0)
    await flush()
    expect(focusedId()).toBe('alpha')
    press('ArrowDown')
    expect(focusedId()).toBe('gamma')
  })

  it('UiContextMenu: фокус стає на перший увімкнений пункт', async () => {
    const state = reactive({ open: false })
    await mount(() =>
      h(UiContextMenu, vModel(state), {
        default: ({ targetAttrs }: any) => h('div', { ...targetAttrs, id: 'area', tabindex: 0 }, 'Файл'),
        content: items('alpha'),
      }),
    )
    mouse('contextmenu', byId('area'))
    await flush()
    expect(focusedId()).toBe('beta')
  })

  it('UiSplitButton: Escape повертає на ту кнопку, з якої меню відкрили', async () => {
    await mount(() => h(UiSplitButton, { label: 'Зберегти', items: [{ id: 'draft', label: 'Як чернетку' }] }))
    const caret = find('[aria-label="Інші дії"]')
    caret.focus()
    click(caret, 0)
    await flush()
    press('Escape')
    await flush()
    // На «Зберегти» наступний Enter запускав би головну дію.
    expect(document.activeElement).toBe(caret)

    const primary = [...document.querySelectorAll('button')].find((node) => node.textContent?.trim() === 'Зберегти')!
    primary.focus()
    press('ArrowDown', primary)
    await flush()
    press('Escape')
    await flush()
    expect(document.activeElement).toBe(primary)
  })
})

/* ------------------------------------------------------------------ */

describe('панель, що згасає, другого кліку не приймає', () => {
  type Case = (run: () => void, state: { open: boolean }) => unknown

  const trigger = ({ triggerAttrs, toggle }: any) =>
    h('button', { ...triggerAttrs, id: 'trigger', ...(toggle ? { onClick: toggle } : {}) }, 'Відкрити')
  const action = (onClick: () => void) => h('button', { id: 'action', type: 'button', onClick }, 'Видалити')
  const closing = (run: () => void, state: { open: boolean }) => () => {
    run()
    state.open = false
  }

  const cases: Record<string, Case> = {
    UiMenu: (run) =>
      h(UiMenu, null, { trigger, content: ({ toggle }: any) => action(() => { run(); toggle() }) }),
    UiContextMenu: (run, state) =>
      h(UiContextMenu, vModel(state), {
        default: ({ targetAttrs }: any) => h('div', targetAttrs, 'Файл'),
        content: ({ close }: any) => action(() => { run(); close() }),
      }),
    UiPopover: (run, state) =>
      h(UiPopover, vModel(state), {
        trigger: ({ triggerAttrs }: any) => h('button', triggerAttrs, 'Фільтри'),
        default: () => action(closing(run, state)),
      }),
    UiHoverCard: (run, state) =>
      h(UiHoverCard, vModel(state), {
        trigger: ({ triggerAttrs }: any) => h('button', triggerAttrs, 'Профіль'),
        default: () => action(closing(run, state)),
      }),
    UiModal: (run, state) => h(UiModal, { ...vModel(state), title: 'Точно?' }, { default: () => action(closing(run, state)) }),
    UiDrawer: (run, state) => h(UiDrawer, { ...vModel(state), title: 'Точно?' }, { default: () => action(closing(run, state)) }),
  }

  it.each(Object.keys(cases))('%s: подвійне натискання виконує дію раз і не відкриває панель знову', async (name) => {
    const run = vi.fn()
    const state = reactive({ open: false })
    await mount(() => cases[name]!(run, state))
    if (name === 'UiMenu') click(byId('trigger'))
    else state.open = true
    await flush()

    const button = byId('action')
    click(button)
    await nextTick()
    await nextTick()
    // Вузол ще в DOM: саме в нього влучає другий клік подвійного.
    expect(button.isConnected).toBe(true)
    click(button)
    await flush()
    expect(run).toHaveBeenCalledTimes(1)
    if (name === 'UiMenu') expect(byId('trigger').getAttribute('aria-expanded')).toBe('false')
    else expect(state.open).toBe(false)
  })
})

/* ------------------------------------------------------------------ */

describe('фокус після закриття плаваючої панелі', () => {
  /** Дія «Перейменувати»: показує поле, ставить у нього фокус і закриває панель. */
  const rename = (close: () => void) =>
    h('button', { id: 'rename', type: 'button', onClick: () => { byId('field').focus(); close() } }, 'Перейменувати')

  it('UiPopover і UiContextMenu не забирають фокус із поля, яке відкрила дія', async () => {
    const popover = reactive({ open: true })
    await mount(() => [
      h('input', { id: 'field' }),
      h(UiPopover, vModel(popover), {
        trigger: ({ triggerAttrs }: any) => h('button', triggerAttrs, 'Дії'),
        default: ({ close }: any) => rename(close),
      }),
    ])
    await flush()
    byId('rename').focus()
    click(byId('rename'))
    await flush()
    expect(popover.open).toBe(false)
    expect(focusedId()).toBe('field')
    unmountAll()

    const menu = reactive({ open: false })
    await mount(() => [
      h('input', { id: 'field' }),
      h(UiContextMenu, vModel(menu), {
        default: ({ targetAttrs }: any) => h('div', { ...targetAttrs, id: 'area', tabindex: 0 }, 'Файл'),
        content: ({ close }: any) => rename(close),
      }),
    ])
    mouse('contextmenu', byId('area'))
    await flush()
    click(byId('rename'))
    await flush()
    expect(menu.open).toBe(false)
    expect(focusedId()).toBe('field')
  })

  it.each([
    ['UiPopover', UiPopover],
    ['UiHoverCard', UiHoverCard],
  ] as [string, Component][])('%s: закрив батько — фокус іде з панелі на тригер, а не губиться', async (_name, component) => {
    const state = reactive({ open: true })
    await mount(() =>
      h(component, vModel(state), {
        trigger: ({ triggerAttrs }: any) => h('button', { ...triggerAttrs, id: 'trigger' }, 'Фільтри'),
        default: () => h('button', { id: 'inside' }, 'Застосувати'),
      }),
    )
    await flush()
    byId('inside').focus()
    state.open = false
    await flush()
    expect(focusedId()).toBe('trigger')
    // Повернений фокус картку не відкриває знову.
    expect(state.open).toBe(false)
  })
})

/* ------------------------------------------------------------------ */

describe('діалог поверх поповера', () => {
  it('лягає над панеллю, з якої його відкрили, не стрибає після її закриття, а меню в ньому — ще вище', async () => {
    const popover = reactive({ open: true })
    const dialog = reactive({ open: false })
    const zIndex = (selector: string) => Number(find(selector).style.zIndex)
    await mount(() => [
      h(UiPopover, { ...vModel(popover), ariaLabel: 'Фільтри' }, {
        trigger: ({ triggerAttrs }: any) => h('button', triggerAttrs, 'Фільтри'),
        default: () => 'Скинути…',
      }),
      h(UiModal, { ...vModel(dialog), title: 'Скинути фільтри?' }, {
        default: () =>
          h(UiMenu, null, {
            trigger: ({ toggle, triggerAttrs }: any) => h('button', { ...triggerAttrs, id: 'trigger', onClick: toggle }, 'Дії'),
            content: () => h('button', { role: 'menuitem' }, 'Пункт'),
          }),
      }),
    ])
    await flush()
    dialog.open = true
    await flush()
    const lifted = zIndex('.ui-modal')
    expect(lifted).toBeGreaterThan(zIndex('[aria-label="Фільтри"]'))

    click(byId('trigger'))
    await flush()
    expect(zIndex('[role="menu"]')).toBeGreaterThan(lifted)

    popover.open = false
    await flush()
    expect(zIndex('.ui-modal')).toBe(lifted)
  })
})

/* ------------------------------------------------------------------ */

describe.each([
  ['UiModal', UiModal],
  ['UiDrawer', UiDrawer],
] as [string, Component][])('%s: close і closed', (_name, component) => {
  type Decide = (value: boolean, state: { open: boolean }) => unknown

  async function setup(decide: Decide = (value, state) => (state.open = value)) {
    vi.useFakeTimers()
    const log: string[] = []
    const state = reactive({ open: true })
    await mount(() =>
      h(component, {
        modelValue: state.open,
        title: 'Форма',
        'onUpdate:modelValue': (value: boolean) => {
          log.push('update')
          void decide(value, state)
        },
        onClose: () => log.push('close'),
        onClosed: () => log.push('closed'),
      }, { default: () => 'Вміст' }),
    )
    await advance(500)
    return { log, state }
  }

  it('батько відмовив — close не приходить: форма у вікні, що лишилося, ціла', async () => {
    let refuse = true
    const { log } = await setup((value, state) => { if (!refuse) state.open = value })
    press('Escape')
    await advance(500)
    expect(log).toEqual(['update'])

    refuse = false
    press('Escape')
    await advance(500)
    expect(log).toEqual(['update', 'update', 'close', 'closed'])
  })

  it('батько відповідає після await: відмова — без close, згода — рівно один', async () => {
    let answer = (_agree: boolean) => {}
    const { log } = await setup(async (value, state) => {
      if (await new Promise<boolean>((resolve) => (answer = resolve))) state.open = value
    })
    press('Escape')
    await advance(500)
    answer(false)
    await advance(500)
    expect(log).toEqual(['update'])

    press('Escape')
    await advance(500)
    answer(true)
    await advance(500)
    expect(log).toEqual(['update', 'update', 'close', 'closed'])
  })

  it('закрив батько — лише closed; відкрите знову посеред анімації вікно не закрите', async () => {
    const { log, state } = await setup()
    state.open = false
    await flush()
    state.open = true
    await advance(500)
    expect(log).toEqual([])

    state.open = false
    await advance(500)
    expect(log).toEqual(['closed'])
  })

  it('друге натискання на хрестик, поки вікно згасає, — не друге закриття', async () => {
    const { log } = await setup()
    const cross = find('[aria-modal] button')
    click(cross)
    await nextTick()
    await nextTick()
    click(cross)
    press('Escape')
    await advance(500)
    expect(log).toEqual(['update', 'close', 'closed'])
  })
})

it('close без слухача update:modelValue і за v-if приходить, як і раніше', async () => {
  const log: string[] = []
  const state = reactive({ shown: true })
  await mount(() => [
    state.shown
      ? h(UiModal, { modelValue: true, title: 'Вікно', 'onUpdate:modelValue': () => (state.shown = false), onClose: () => log.push('v-if') })
      : null,
  ])
  await flush()
  press('Escape')
  await flush()
  expect(log).toEqual(['v-if'])
  unmountAll()

  await mount(() => h(UiDrawer, { modelValue: true, title: 'Панель', onClose: () => log.push('лише close') }))
  await flush()
  press('Escape')
  expect(log).toEqual(['v-if', 'лише close'])
})

/* ------------------------------------------------------------------ */

describe('панель, що росте вже відкритою', () => {
  it('observePanelSize: перерахунок — у наступному кадрі, один на кадр і не після відписки', () => {
    let resized = () => {}
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resized = callback }
      observe() {}
      disconnect() {}
    })
    const frames: FrameRequestCallback[] = []
    const cancel = vi.fn()
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const callback = vi.fn()

    const stop = observePanelSize(document.createElement('div'), callback)
    resized()
    resized()
    expect(callback).not.toHaveBeenCalled()
    expect(frames).toHaveLength(1)
    frames[0]!(0)
    expect(callback).toHaveBeenCalledTimes(1)

    resized()
    expect(frames).toHaveLength(2)
    stop()
    expect(cancel).toHaveBeenCalledWith(2)
  })

  const trigger = ({ triggerAttrs, toggle }: any) =>
    h('button', { ...triggerAttrs, id: 'trigger', ...(toggle ? { onClick: toggle } : {}) }, 'Дії')
  const panels: Record<string, [string, () => unknown]> = {
    UiMenu: ['[role="menu"]', () => h(UiMenu, null, { trigger, content: () => 'Пункти' })],
    UiPopover: ['[role="dialog"]', () => h(UiPopover, { modelValue: true }, { trigger, default: () => 'Фільтри' })],
    UiHoverCard: ['[role="dialog"]', () => h(UiHoverCard, { modelValue: true }, { trigger, default: () => 'Профіль' })],
    UiContextMenu: ['[role="menu"]', () =>
      h(UiContextMenu, { modelValue: true }, { default: ({ targetAttrs }: any) => h('div', targetAttrs), content: () => 'Пункти' })],
    UiTooltip: ['[role="tooltip"]', () => h(UiTooltip, { content: 'Копіювати' }, { default: () => h('button', { id: 'trigger' }) })],
  }

  it.each(Object.keys(panels))('%s стежить за розміром, поки відкрита', async (name) => {
    const watched = new Set<Element>()
    vi.stubGlobal('ResizeObserver', class {
      own: Element[] = []
      observe(element: Element) { this.own.push(element); watched.add(element) }
      unobserve() {}
      disconnect() { for (const element of this.own) watched.delete(element) }
    })
    const [selector, render] = panels[name]!
    await mount(render)
    if (name === 'UiMenu') click(byId('trigger'))
    if (name === 'UiTooltip') byId('trigger').focus()
    await flush()
    const panel = find(selector)
    expect(watched.has(panel)).toBe(true)
    unmountAll()
    expect(watched.has(panel)).toBe(false)
  })

  it('без width ширина не залежить від лівого краю — інакше панель повзла б убік', async () => {
    await mount(() => [
      h(UiPopover, { modelValue: true }, { trigger: () => h('button', 'Фільтри'), default: () => 'Вміст' }),
      h(UiMenu, null, { trigger, content: () => 'Пункти' }),
    ])
    click(byId('trigger'))
    await flush()
    expect(find('[role="dialog"]').style.width).toBe('max-content')
    expect(find('[role="menu"]').style.width).toBe('max-content')
  })
})

/* ------------------------------------------------------------------ */

describe('UiHoverCard: що тримає картку відкритою', () => {
  async function setup() {
    vi.useFakeTimers()
    const state = reactive({ open: false })
    await mount(() =>
      h(UiHoverCard, vModel(state), {
        trigger: ({ triggerAttrs }: any) => h('a', { ...triggerAttrs, href: '#profile', id: 'trigger' }, 'Ігор'),
        default: () => h('button', { id: 'follow' }, 'Стежити'),
      }),
    )
    return { state, trigger: byId('trigger'), card: () => find('[role="dialog"]') }
  }

  it('курсор повернувся на тригер до закриття — картка лишається', async () => {
    const { state, trigger } = await setup()
    mouse('mouseenter', trigger)
    await advance(400)
    expect(state.open).toBe(true)
    mouse('mouseleave', trigger)
    await advance(100)
    mouse('mouseenter', trigger)
    await advance(2000)
    expect(state.open).toBe(true)
  })

  it('клік мишею по тригеру картку не тримає: курсор пішов — вона зникає', async () => {
    focusWithoutRing()
    const { state, trigger } = await setup()
    mouse('mouseenter', trigger)
    await advance(400)
    trigger.focus()
    mouse('mouseleave', trigger)
    await advance(300)
    expect(state.open).toBe(false)
  })

  it('клік по тексту картки забирає фокус із її кнопки, але не закриває її під курсором', async () => {
    const { state, trigger, card } = await setup()
    mouse('mouseenter', trigger)
    await advance(400)
    mouse('mouseleave', trigger)
    mouse('mouseenter', card())
    byId('follow').focus()
    byId('follow').blur()
    await advance(2000)
    expect(state.open).toBe(true)
  })

  it('картка, що зникла під курсором, наступного разу не залипає', async () => {
    const { state, trigger, card } = await setup()
    mouse('mouseenter', trigger)
    await advance(400)
    mouse('mouseenter', card())
    state.open = false
    await advance(500)

    mouse('mouseenter', trigger)
    await advance(400)
    expect(state.open).toBe(true)
    mouse('mouseleave', trigger)
    await advance(300)
    expect(state.open).toBe(false)
  })

  it('відкрита через v-model стоїть біля свого тригера, а не в куті вікна', async () => {
    const { state, trigger, card } = await setup()
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(200, 300, 80, 32))
    state.open = true
    await flush()
    expect(card().style.left).toBe('200px')
    expect(card().style.top).toBe('338px')
  })
})

/* ------------------------------------------------------------------ */

describe('UiDrawer: перетягування знизу', () => {
  async function setup(props: Record<string, unknown> = {}) {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400)
    const update = vi.fn()
    await mount(() =>
      h(UiDrawer, { modelValue: true, position: 'bottom', ariaLabel: 'Пошук', 'onUpdate:modelValue': update, ...props }, {
        header: () => h('input', { id: 'search' }),
        default: () => 'Вміст',
      }),
    )
    await flush()
    return { update, panel: find('[aria-modal]'), handle: find('.cursor-grab') }
  }

  it('виділення тексту в полі шапки панель не тягне', async () => {
    const { panel } = await setup()
    pointer('pointerdown', byId('search'), { clientY: 100 })
    pointer('pointermove', window, { clientY: 180 })
    await flush()
    expect(panel.style.transform).toBe('')
    pointer('pointerup', window, { clientY: 180 })
  })

  it('другий палець жест не перехоплює', async () => {
    const { panel, handle } = await setup()
    pointer('pointerdown', handle, { clientY: 100, pointerType: 'touch' })
    pointer('pointerdown', handle, { clientY: 300, pointerType: 'touch', pointerId: 2 })
    pointer('pointermove', window, { clientY: 150, pointerType: 'touch' })
    await flush()
    expect(panel.style.transform).toBe('translateY(50px)')
    pointer('pointerup', window, { clientY: 150, pointerType: 'touch' })
  })

  it('жест, який забрала система (pointercancel), панель не закриває', async () => {
    const { update, handle } = await setup()
    pointer('pointerdown', handle, { clientY: 100, pointerType: 'touch' })
    pointer('pointermove', window, { clientY: 300, pointerType: 'touch' })
    pointer('pointercancel', window, { clientY: 300, pointerType: 'touch' })
    await flush()
    expect(update).not.toHaveBeenCalled()
  })

  it('size="auto" має одну межу висоти — 85dvh', async () => {
    const { panel } = await setup({ size: 'auto' })
    expect(panel.className).toContain('max-h-[85dvh]')
    expect(panel.className).not.toContain('max-h-[100dvh]')
  })
})

/* ------------------------------------------------------------------ */

describe('пастка фокуса', () => {
  it('група радіо в кінці вікна — одна зупинка: Tab із вибраної кнопки веде на початок', async () => {
    await mount(() =>
      h(UiModal, { modelValue: true, title: 'Доставка' }, {
        default: () => ['a', 'b', 'c'].map((id) => h('input', { id, key: id, type: 'radio', name: 'delivery', checked: id === 'b' })),
      }),
    )
    await flush()
    const cross = find('[aria-modal] button')
    byId('b').focus()
    expect(press('Tab').defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(cross)
    // Назад — теж на вибрану, а не на останню в групі.
    press('Tab', cross, { shiftKey: true })
    expect(focusedId()).toBe('b')
  })

  it.each([
    ['під inert (згорнутий розділ)', () => h('div', { inert: '' }, [h('input')])],
    ['із tabindex="-1" (невибрана кнопка групи)', () => h('button', { tabindex: -1 }, 'Сітка')],
    ['у закритому <details>', () => h('details', [h('input')])],
  ])('елемент %s не рахується за останній у вікні', async (_name, tail) => {
    // happy-dom не знає, що до вмісту закритого <details> Tab не доходить.
    const native = Element.prototype.checkVisibility
    Element.prototype.checkVisibility = function (this: Element) { return !this.closest('details') }
    try {
      await mount(() =>
        h(UiModal, { modelValue: true, title: 'Форма' }, { default: () => [h('button', { id: 'last' }, 'Зберегти'), tail()] }),
      )
      await flush()
      byId('last').focus()
      expect(press('Tab').defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(find('[aria-modal] button'))
    } finally {
      Element.prototype.checkVisibility = native
    }
  })

  it('редактор без tabindex — теж зупинка Tab', () => {
    const editor = document.body.appendChild(document.createElement('div'))
    editor.setAttribute('contenteditable', 'true')
    expect(getTabbable(document.body)).toContain(editor)
  })

  it('initialFocus на вимкненому полі: фокус стає на саме вікно, а не губиться', async () => {
    await mount(() =>
      h(UiModal, { modelValue: true, title: 'Форма', initialFocus: '#field' }, { default: () => h('input', { id: 'field', disabled: true }) }),
    )
    await flush()
    expect(document.activeElement).toBe(find('[aria-modal]'))
  })
})

/* ------------------------------------------------------------------ */

describe('блокування прокрутки', () => {
  async function lock() {
    const Locker = { setup() { useScrollLock().lock(); return () => null } }
    await mount(() => h(Locker))
  }

  it('не чіпає overflow, коли сторінка прокручується не через <body>', async () => {
    document.documentElement.style.overflow = 'hidden'
    await lock()
    expect(document.body.style.position).toBe('fixed')
    expect(document.body.style.overflow).toBe('')
  })

  it('відступ — на скільки <body> справді поширшав, а не на ширину скролбара', async () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(window.innerWidth - 15)
    // scrollbar-gutter: stable — місце скролбара лишається зайнятим.
    const width = vi.spyOn(document.body, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 0))
    await lock()
    expect(document.body.style.paddingRight).toBe('')
    unmountAll()

    width.mockImplementation(() => new DOMRect(0, 0, document.body.style.position === 'fixed' ? 1015 : 1000, 0))
    await lock()
    expect(document.body.style.paddingRight).toBe('15px')
  })
})

/* ------------------------------------------------------------------ */

describe('<KeepAlive> ховає сторінку', () => {
  const trigger = ({ triggerAttrs, toggle }: any) =>
    h('button', { ...triggerAttrs, id: 'trigger', ...(toggle ? { onClick: toggle } : {}) }, 'Дії')

  /** Дві сторінки під `<KeepAlive>`; повертає перемикач. */
  async function pages(render: () => unknown) {
    const page = ref<'a' | 'b'>('a')
    const PageA = { render } as Component
    const PageB = { render: () => h('p', 'Інша сторінка') } as Component
    const app = await mount(() => h(KeepAlive, null, { default: () => h(page.value === 'a' ? PageA : PageB) }))
    return { app, go: async (next: 'a' | 'b') => { page.value = next; await flush() } }
  }

  it.each([
    ['UiModal', UiModal],
    ['UiDrawer', UiDrawer],
    ['UiPopover', UiPopover],
  ] as [string, Component][])('%s відпускає сторінку й просить себе закрити', async (_name, component) => {
    const state = reactive({ open: false })
    const onClose = vi.fn()
    const { app, go } = await pages(() => h(component, { ...vModel(state), title: 'Вікно', onClose }, { trigger, default: () => 'Вміст' }))
    state.open = true
    await flush()
    expect(find('[role="dialog"]')).not.toBeNull()

    await go('b')
    expect(find('[role="dialog"]')).toBeNull()
    expect(document.body.style.position).toBe('')
    expect(app.host.hasAttribute('inert')).toBe(false)
    expect(state.open).toBe(false)
    // Це не дія людини у вікні.
    expect(onClose).not.toHaveBeenCalled()

    await go('a')
    expect(find('[role="dialog"]')).toBeNull()
  })

  it('без close панель усе одно йде з екрана, а з її сторінкою — повертається', async () => {
    const Panel = {
      setup() {
        const ready = useLazyTeleport(() => true)
        return () => h(Teleport, { to: 'body', disabled: !ready.value }, h('div', { id: 'panel' }))
      },
    }
    const { go } = await pages(() => h(Panel))
    expect(byId('panel').parentElement).toBe(document.body)
    await go('b')
    expect(byId('panel')).toBeNull()
    await go('a')
    expect(byId('panel').parentElement).toBe(document.body)
  })

  it('відкладений показ не спрацьовує вже на наступній сторінці', async () => {
    vi.useFakeTimers()
    const state = reactive({ open: false })
    const { go } = await pages(() => [
      h(UiHoverCard, vModel(state), { trigger, default: () => 'Профіль' }),
      h(UiTooltip, { content: 'Підказка' }, { default: () => h('button', { id: 'hint' }) }),
    ])
    mouse('mouseenter', byId('trigger'))
    pointer('pointerenter', byId('hint').parentElement!, { bubbles: false })
    await go('b')
    await advance(1000)
    expect(state.open).toBe(false)
    await go('a')
    expect(find('[role="tooltip"]')).toBeNull()
  })
})

/* ------------------------------------------------------------------ */

describe('UiConfirmDialog і useConfirm', () => {
  const button = (text: string) => [...document.querySelectorAll('button')].find((node) => node.textContent?.trim() === text)

  it('Enter у prompt не натискає ще й кнопку, на яку повернувся фокус', async () => {
    await mount(() => h(UiConfirmDialog))
    const answer = useConfirm().prompt({ title: 'Нова назва', input: { initialValue: 'Проєкт' } })
    await flush()
    expect(press('Enter', find('[role="dialog"] input')).defaultPrevented).toBe(true)
    await expect(answer).resolves.toBe('Проєкт')
  })

  it('небезпечний діалог поверх відкритого переносить фокус на «Скасувати»', async () => {
    await mount(() => h(UiConfirmDialog))
    const { confirm } = useConfirm()
    const first = confirm({ title: 'Зберегти?' })
    await flush()
    expect(document.activeElement).toBe(button('Підтвердити'))

    const second = confirm({ title: 'Видалити проєкт?', confirmText: 'Видалити', danger: true })
    await flush()
    await expect(first).resolves.toBe(false)
    // Enter за інерцією не має нічого видалити.
    expect(document.activeElement).toBe(button('Скасувати'))
    click(button('Скасувати')!)
    await expect(second).resolves.toBe(false)
  })

  it('cancelConfirm закриває діалог відмовою, а без діалогу мовчить', async () => {
    const { confirm, prompt, cancelConfirm, _state } = useConfirm()
    cancelConfirm()
    const confirmed = confirm('Видалити?')
    cancelConfirm()
    expect(_state.isOpen.value).toBe(false)
    await expect(confirmed).resolves.toBe(false)

    const entered = prompt({ title: 'Назва', input: { initialValue: 'Проєкт' } })
    cancelConfirm()
    await expect(entered).resolves.toBeNull()
  })
})

/* ------------------------------------------------------------------ */

describe('UiContextMenu', () => {
  const area = (props: Record<string, unknown>) =>
    h(UiContextMenu, props, {
      default: ({ targetAttrs }: any) => h('div', { ...targetAttrs, id: 'area', tabindex: 0 }, 'Файл'),
      content: () => h('button', { id: 'item', role: 'menuitem' }, 'Відкрити'),
    })

  it('ліве натискання на саму ціль закриває меню, праве — ні: воно його переносить', async () => {
    const state = reactive({ open: false })
    await mount(() => area(vModel(state)))
    mouse('contextmenu', byId('area'))
    await flush()
    pointer('pointerdown', byId('area'), { button: 2 })
    await flush()
    expect(state.open).toBe(true)
    pointer('pointerdown', byId('area'))
    await flush()
    expect(state.open).toBe(false)
  })

  it('disabled повертає системне меню й не називає вимкненим саму ціль', async () => {
    const state = reactive({ open: false })
    await mount(() => area({ ...vModel(state), disabled: true }))
    expect(mouse('contextmenu', byId('area')).defaultPrevented).toBe(false)
    expect(byId('area').hasAttribute('aria-disabled')).toBe(false)
    expect(state.open).toBe(false)
  })

  it('правий клік усередині меню системного не відкриває', async () => {
    const state = reactive({ open: true })
    await mount(() => area(vModel(state)))
    await flush()
    expect(mouse('contextmenu', byId('item')).defaultPrevented).toBe(true)
  })

  it('відкрите з першого рендеру закривається через Escape', async () => {
    const state = reactive({ open: true })
    await mount(() => area(vModel(state)))
    await flush()
    press('Escape', document)
    await flush()
    expect(state.open).toBe(false)
  })
})

/* ------------------------------------------------------------------ */

describe('без v-model панель тримає стан сама', () => {
  const trigger = ({ triggerAttrs }: any) => h('button', { ...triggerAttrs, id: 'trigger' }, 'Відкрити')

  it('UiPopover', async () => {
    await mount(() => h(UiPopover, null, { trigger, default: () => 'Фільтри' }))
    click(byId('trigger'))
    await flush()
    expect(byId('trigger').getAttribute('aria-expanded')).toBe('true')
    expect(find('[role="dialog"]')).not.toBeNull()
    press('Escape', document)
    await flush()
    expect(byId('trigger').getAttribute('aria-expanded')).toBe('false')
  })

  it('UiContextMenu', async () => {
    await mount(() =>
      h(UiContextMenu, null, {
        default: ({ targetAttrs, open }: any) => h('div', { ...targetAttrs, id: 'area', 'data-open': open }, 'Файл'),
        content: () => h('button', { role: 'menuitem' }, 'Відкрити'),
      }),
    )
    mouse('contextmenu', byId('area'))
    await flush()
    expect(byId('area').dataset.open).toBe('true')
    press('Escape')
    await flush()
    expect(byId('area').dataset.open).toBe('false')
  })

  it('UiHoverCard', async () => {
    vi.useFakeTimers()
    await mount(() => h(UiHoverCard, null, { trigger, default: () => 'Профіль' }))
    mouse('mouseenter', byId('trigger'))
    await advance(400)
    expect(byId('trigger').getAttribute('aria-expanded')).toBe('true')
    mouse('mouseleave', byId('trigger'))
    await advance(300)
    expect(byId('trigger').getAttribute('aria-expanded')).toBe('false')
  })
})

/* ------------------------------------------------------------------ */

it('довгий суцільний текст у діалозі, панелі й підказці переноситься', async () => {
  const wraps = (element: Element) => element.classList.contains('wrap-anywhere') && !element.classList.contains('truncate')
  const title = 'Договір_поставки_обладнання_2026_фінальна_версія.pdf'
  await mount(() => h(UiTooltip, { content: title }, { default: () => h('button', { id: 'hint' }) }))
  byId('hint').focus()
  await flush()
  expect(wraps(find('[role="tooltip"]'))).toBe(true)
  unmountAll()

  await mount(() => [h(UiModal, { modelValue: true, title }), h(UiDrawer, { modelValue: true, title }), h(UiConfirmDialog)])
  void useConfirm().confirm({ message: title })
  await flush()
  expect(wraps(find('.ui-modal h3'))).toBe(true)
  expect(wraps(find('.ui-drawer h3'))).toBe(true)
  expect(wraps(find('[role="alertdialog"] p'))).toBe(true)
  useConfirm()._cancel()
})

/* ------------------------------------------------------------------ */

describe('сповіщення', () => {
  const toast = useToast()
  const region = () => find('.ui-toaster')

  it('Infinity і довша за межу setTimeout тривалість — «не ховати», а не «сховати одразу»', () => {
    vi.useFakeTimers()
    toast.info('Назавжди', { duration: Infinity })
    toast.info('Місяць', { duration: 2 ** 31 })
    const id = toast.info('Оновлений', { duration: 0 })
    toast.update(id, { duration: Infinity })
    vi.advanceTimersByTime(60_000)
    expect(toast.toasts.value).toHaveLength(3)
  })

  it('помилка проміса, чий тост завантаження закрили, приходить новим тостом', async () => {
    const failed = Promise.reject(new Error('timeout'))
    toast.promise(failed, { loading: 'Зберігаю…', success: 'Збережено', error: 'Не збережено' })
    toast.dismissAll()
    await failed.catch(() => undefined)
    await Promise.resolve()
    expect(toast.toasts.value).toMatchObject([{ type: 'error', message: 'Не збережено' }])
  })

  it('палець, під яким тост уже зник, черги на паузі не лишає', async () => {
    vi.useFakeTimers()
    await mount(() => h(UiToaster))
    const id = toast.info('Змахнутий', { duration: 0 })
    toast.info('Наступний', { duration: 1000 })
    await flush()
    const card = find(`[data-toast-id="${id}"] .ui-toast-card`)
    const touch = (type: string) =>
      card.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { changedTouches: [{ identifier: 1 }] }))
    touch('touchstart')
    toast.dismiss(id)
    await flush()
    card.remove()
    touch('touchend')
    vi.advanceTimersByTime(1000)
    expect(toast.toasts.value).toHaveLength(0)
  })

  it('у схованій вкладці відлік чекає на повернення людини', async () => {
    vi.useFakeTimers()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await mount(() => h(UiToaster))
    toast.info('Готово', { duration: 1000 })
    await flush()
    vi.advanceTimersByTime(60_000)
    expect(toast.toasts.value).toHaveLength(1)
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(1000)
    expect(toast.toasts.value).toHaveLength(0)
  })

  it('свайп у ту саму мілісекунду, що й поява картки, доходить до неї', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000)
    await mount(() => h(UiToaster))
    toast.info('Змахнутий', { duration: 0 })
    await flush()
    pointer('pointerdown', find('.ui-toast-card'), { clientX: 100, pointerType: 'touch' })
    pointer('pointermove', window, { clientX: 300, pointerType: 'touch' })
    pointer('pointerup', window, { clientX: 300, pointerType: 'touch' })
    await flush()
    expect(toast.toasts.value).toHaveLength(0)
  })

  it('після «Очистити всі» курсор, що лишився на місці, тримає й наступний тост', async () => {
    vi.useFakeTimers()
    await mount(() => h(UiToaster))
    toast.info('Перший', { duration: 0 })
    await flush()
    pointer('pointerenter', region(), { bubbles: false })
    toast.dismissAll()
    await flush()
    toast.info('Другий', { duration: 1000 })
    await flush()
    pointer('pointerover', find('.ui-toast-card'))
    vi.advanceTimersByTime(5000)
    expect(toast.toasts.value).toHaveLength(1)
  })
})

/* ------------------------------------------------------------------ */

describe('UiTooltip', () => {
  it('без тексту не показується, а втративши його — зникає', async () => {
    const state = reactive({ content: '' })
    await mount(() => h(UiTooltip, { content: state.content }, { default: () => h('button', { id: 'hint' }) }))
    byId('hint').focus()
    await flush()
    expect(find('[role="tooltip"]')).toBeNull()

    byId('hint').blur()
    state.content = 'Копіювати'
    await flush()
    byId('hint').focus()
    await flush()
    const panel = find('[role="tooltip"]')
    expect(panel).not.toBeNull()
    state.content = ''
    await vi.waitFor(() => expect(panel.isConnected).toBe(false))
  })

  it('клік у ту саму мілісекунду, що й монтування, доходить до кнопки споживача', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000)
    const onClick = vi.fn()
    await mount(() => h(UiTooltip, { content: 'Копіювати' }, { default: () => h('button', { id: 'copy', onClick }) }))
    click(byId('copy'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

/* ------------------------------------------------------------------ */

describe('«назад» після перезавантаження над відкритим шаром', () => {
  let guard: BackGuard | undefined
  afterEach(() => guard?.stop())

  it('залишений охоронець знімається сам, а справжній запис дістає явний нуль', async () => {
    // Мітка охоронця пережила перезавантаження: курсор стоїть на ній.
    const entries: Record<string, unknown>[] = [{ position: 0 }, { position: 0, [GUARD_KEY]: 1 }]
    let index = 1
    let onPop: (event: Event) => void = () => {}
    const router = vi.fn()
    guard = createBackGuard({
      history: {
        get state() { return entries[index] },
        pushState() {},
        replaceState(data) { entries[index] = data as Record<string, unknown> },
        go(delta) {
          setTimeout(() => {
            index += delta
            const event = new PopStateEvent('popstate', { state: entries[index] })
            const stop = vi.spyOn(event, 'stopImmediatePropagation')
            onPop(event)
            if (!stop.mock.calls.length) router()
          }, 0)
        },
      },
      listen: (handler) => { onPop = handler; return () => {} },
      depth: () => 0,
      dismiss: () => {},
    })
    await vi.waitFor(() => expect(index).toBe(0))
    expect(router).not.toHaveBeenCalled()
    // Пам'ять роутера ще тримає мітку й на переході дописала б її сюди.
    expect(entries[0]).toEqual({ position: 0, [GUARD_KEY]: 0 })
  })
})
