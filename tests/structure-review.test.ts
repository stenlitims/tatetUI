import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, KeepAlive, markRaw, nextTick, reactive, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import UiAccordion from '~/components/ui/UiAccordion.vue'
import UiActionBar from '~/components/ui/UiActionBar.vue'
import UiAlert from '~/components/ui/UiAlert.vue'
import UiAvatar, { avatarPaletteIndex } from '~/components/ui/UiAvatar.vue'
import UiAvatarGroup from '~/components/ui/UiAvatarGroup.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiCard from '~/components/ui/UiCard.vue'
import UiCopyButton from '~/components/ui/UiCopyButton.vue'
import UiDescriptionList from '~/components/ui/UiDescriptionList.vue'
import UiDrawer from '~/components/ui/UiDrawer.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiIndicator from '~/components/ui/UiIndicator.vue'
import UiKbd from '~/components/ui/UiKbd.vue'
import UiModal from '~/components/ui/UiModal.vue'
import UiNavigationMenu from '~/components/ui/UiNavigationMenu.vue'
import UiPageHeader from '~/components/ui/UiPageHeader.vue'
import UiPopover from '~/components/ui/UiPopover.vue'
import UiProgress from '~/components/ui/UiProgress.vue'
import UiProgressRing from '~/components/ui/UiProgressRing.vue'
import UiResizablePanels from '~/components/ui/UiResizablePanels.vue'
import UiSeparator from '~/components/ui/UiSeparator.vue'
import UiSidebar from '~/components/ui/UiSidebar.vue'
import UiSparkline from '~/components/ui/UiSparkline.vue'
import UiStatCard from '~/components/ui/UiStatCard.vue'
import UiStepper from '~/components/ui/UiStepper.vue'
import UiTabs from '~/components/ui/UiTabs.vue'
import UiTimeline from '~/components/ui/UiTimeline.vue'
import { segmentPath } from '~/utils/sparkline'
import { mountComponent } from './helpers/mountComponent'
import { navigations, NuxtLink } from './stubs/nuxtComponents'

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView ??= () => undefined
  HTMLElement.prototype.setPointerCapture ??= () => undefined
})

beforeEach(() => {
  navigations.length = 0
})

afterEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

const classes = (element: Element) => element.className.split(/\s+/)
const click = () => new MouseEvent('click', { bubbles: true, cancelable: true })
const press = (target: EventTarget, key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}
/** Кілька черг Vue поспіль: дія, відповідь власника, рендер після неї. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
/** Екран телефона: на ньому UiSidebar — модальний шар. */
const onPhone = () =>
  vi.spyOn(window, 'matchMedia').mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as MediaQueryList)

describe('UiButton — недоступний стан', () => {
  it('посилання не переходить, поки кнопка disabled чи loading', async () => {
    const onClick = vi.fn()
    const mounted = await mountComponent(UiButton, { to: '/next', onClick }, { default: () => 'Далі' })
    const link = mounted.host.querySelector('a')!
    link.dispatchEvent(click())
    expect(navigations).toEqual(['/next'])
    expect(onClick).toHaveBeenCalledTimes(1)

    for (const state of ['disabled', 'loading']) {
      await mounted.update({ disabled: false, loading: false, [state]: true })
      // І по самому <a>, і по тексту всередині: навігація роутера стоїть у
      // черзі раніше за @click, тож гасити пізніше нічого.
      for (const target of [link, link.querySelector('span:last-child')!]) {
        // auxclick — середня кнопка: вона відкрила б адресу в новій вкладці.
        for (const event of [click(), new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 })]) {
          target.dispatchEvent(event)
          expect(event.defaultPrevented).toBe(true)
        }
      }
    }
    expect(navigations).toEqual(['/next'])
    expect(onClick).toHaveBeenCalledTimes(1)
    mounted.unmount()
  })

  it('сторож переходить на новий вузол, коли змінюється адреса', async () => {
    const mounted = await mountComponent(UiButton, { disabled: true }, { default: () => 'Далі' })
    const blocked = () => {
      const event = click()
      mounted.host.firstElementChild!.dispatchEvent(event)
      return event.defaultPrevented
    }
    await mounted.update({ to: '/next' })
    expect(mounted.host.firstElementChild!.tagName).toBe('A')
    expect(blocked()).toBe(true)
    expect(navigations).toEqual([])
    await mounted.update({ disabled: false })
    blocked()
    expect(navigations).toEqual(['/next'])
    mounted.unmount()
  })

  it('клік тієї самої мілісекунди, що й монтування, доходить до власника', async () => {
    // Vue минає обробники, додані не раніше, ніж подію побачив перший із них.
    // Сторож через @click.capture і був тим першим.
    vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000)
    const onClick = vi.fn()
    for (const props of [{}, { to: '/next' }]) {
      const mounted = await mountComponent(UiButton, { ...props, onClick }, { default: () => 'Зберегти' })
      mounted.host.firstElementChild!.dispatchEvent(click())
      mounted.unmount()
    }
    expect(onClick).toHaveBeenCalledTimes(2)
  })

  it('loading лишає кнопку у фокусі: aria-disabled замість нативного disabled', async () => {
    const onClick = vi.fn()
    const mounted = await mountComponent(UiButton, { onClick }, { default: () => 'Зберегти' })
    const button = mounted.host.querySelector('button')!
    button.focus()

    await mounted.update({ loading: true })
    expect(button.disabled).toBe(false)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(button.getAttribute('aria-busy')).toBe('true')
    expect(document.activeElement).toBe(button)
    button.click()
    expect(onClick).not.toHaveBeenCalled()

    // Справді недоступна кнопка — нативна: Tab її минає.
    await mounted.update({ loading: false, disabled: true })
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-disabled')).toBeNull()
    mounted.unmount()
  })

  it('форма не надсилається вдруге, поки типова кнопка вантажиться', async () => {
    const onSubmit = vi.fn((event: Event) => event.preventDefault())
    const mounted = await mountComponent({
      props: { loading: Boolean },
      setup: (props: { loading: boolean }) => () =>
        h('form', { onSubmit }, [h(UiButton, { type: 'submit', loading: props.loading }, () => 'Надіслати')]),
    })
    const button = mounted.host.querySelector('button')!
    button.click()
    expect(onSubmit).toHaveBeenCalledTimes(1)
    await mounted.update({ loading: true })
    // Enter у полі форми — це клік по її типовій кнопці.
    button.click()
    expect(onSubmit).toHaveBeenCalledTimes(1)
    mounted.unmount()
  })

  it('натиск стискає лише доступну кнопку, і саме властивістю, яка анімується', async () => {
    const mounted = await mountComponent(UiButton, {}, { default: () => 'Зберегти' })
    const button = mounted.host.querySelector('button')!
    expect(classes(button)).toContain('active:scale-[0.98]')
    // scale у Tailwind v4 — окрема властивість: перехід на transform її не бачить.
    expect(button.className).toMatch(/transition-\[[^\]]*\bscale\b[^\]]*\]/)
    await mounted.update({ loading: true })
    expect(classes(button)).not.toContain('active:scale-[0.98]')
    mounted.unmount()
  })
})

describe('UiCopyButton', () => {
  it('без Clipboard API фокус повертається на кнопку', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined })
    document.execCommand = vi.fn(() => true)
    // У браузері select() забирає фокус у поле, а happy-dom — ні.
    vi.spyOn(HTMLTextAreaElement.prototype, 'select').mockImplementation(function (this: HTMLTextAreaElement) {
      this.focus()
    })
    const onCopied = vi.fn()
    const mounted = await mountComponent(UiCopyButton, { text: 'ТТН 204500', onCopied })
    const button = mounted.host.querySelector('button')!
    button.focus()
    button.click()
    await settle()
    // Запасний шлях виділяє текст у textarea, і з її видаленням фокус зникав.
    expect(onCopied).toHaveBeenCalledWith('ТТН 204500')
    expect(document.querySelector('textarea')).toBeNull()
    expect(document.activeElement).toBe(button)
    mounted.unmount()
  })
})

describe('UiCard', () => {
  it('піднята картка не втрачає курсор на нижньому краї, а з клавіатури видна', async () => {
    const mounted = await mountComponent(UiCard, { as: 'a', href: '#', hoverable: true })
    const card = mounted.host.querySelector('a')!
    // Смуга під карткою: без неї від'їзд на 2px знімав наведення, і картка тремтіла.
    expect(classes(card)).toEqual(expect.arrayContaining(['hover:after:top-full', 'hover:after:h-1']))
    expect(classes(card)).toContain('focus-visible:ring-2')
    await mounted.update({ hoverable: false })
    expect(card.className).not.toMatch(/hover:|focus/)
    mounted.unmount()
  })

  // Рядковий <a> поза сіткою розпадався на кілька рамок, а в ряду карток різної
  // висоти під коротшим підвалом лишалася порожня смуга. Розкладки в happy-dom
  // немає, тож перевіряється те, що її задає; самі розміри виміряно в браузері.
  it('корінь — блок за будь-якого тегу, а вільна висота дістається тілу', async () => {
    for (const as of ['a', 'button', 'div']) {
      const mounted = await mountComponent(
        UiCard,
        { as },
        { header: () => 'Шапка', default: () => 'Тіло', footer: () => 'Підвал' },
      )
      const card = mounted.host.querySelector(as)!
      expect(classes(card)).toEqual(expect.arrayContaining(['flex', 'flex-col']))
      expect([...card.children].map((part) => classes(part).includes('grow'))).toEqual([false, true, false])
      mounted.unmount()
    }
  })
})

it('UiCard: корінь-компонент дістає адресу й вигляд картки', async () => {
  const mounted = await mountComponent(UiCard, { as: markRaw(NuxtLink), to: '/invoices/1', hoverable: true }, {
    default: () => 'Рахунок',
  })
  const card = mounted.host.firstElementChild!
  expect(card.tagName).toBe('A')
  expect(card.getAttribute('href')).toBe('/invoices/1')
  expect(classes(card)).toContain('rounded-card')
  mounted.unmount()
})

describe('UiAccordion', () => {
  const items = ['a', 'b', 'c'].map((id) => ({ id, label: `Секція ${id}` }))

  it('заголовок у формі її не надсилає', async () => {
    const onSubmit = vi.fn((event: Event) => event.preventDefault())
    const mounted = await mountComponent(() => h('form', { onSubmit }, [h(UiAccordion, { items })]))
    mounted.host.querySelector('button')!.click()
    expect(onSubmit).not.toHaveBeenCalled()
    mounted.unmount()
  })

  it('single: секція, закрита сусідкою, теж каже close', async () => {
    const log: string[] = []
    const mounted = await mountComponent(UiAccordion, {
      items,
      single: true,
      onOpen: (id: string) => log.push(`open ${id}`),
      onClose: (id: string) => log.push(`close ${id}`),
    })
    const [first, second] = mounted.host.querySelectorAll('button')
    first!.click()
    await nextTick()
    second!.click()
    await nextTick()
    second!.click()
    expect(log).toEqual(['open a', 'close a', 'open b', 'close b'])
    mounted.unmount()
  })
})

it('UiSidebar: class та інші атрибути потрапляють на панель, а не губляться', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const mounted = await mountComponent(UiSidebar, { modelValue: true, class: 'print-hidden', id: 'app-nav' })
  const panel = document.querySelector('aside')!
  expect(classes(panel)).toEqual(expect.arrayContaining(['print-hidden', 'fixed']))
  expect(panel.id).toBe('app-nav')
  expect(document.querySelectorAll('.print-hidden')).toHaveLength(1)
  expect(warn).not.toHaveBeenCalled()
  warn.mockRestore()
  mounted.unmount()
})

describe('UiSidebar на мобільному', () => {
  const slots = { default: (props: { collapsed: boolean }) => h('a', { href: '#' }, props.collapsed ? 'І' : 'Іконка й підпис') }

  it('слоти розгорнуті, навіть якщо на десктопі панель згорнуто', async () => {
    const mounted = await mountComponent(UiSidebar, { collapsed: true }, slots)
    expect(mounted.host.querySelector('a')!.textContent).toBe('І')
    mounted.unmount()

    onPhone()
    const phone = await mountComponent(UiSidebar, { collapsed: true, modelValue: true }, slots)
    expect(phone.host.querySelector('a')!.textContent).toBe('Іконка й підпис')
    phone.unmount()
  })

  it('тінь — лише у відкритої: закрита за краєм екрана лишала сіру смугу', async () => {
    onPhone()
    const mounted = await mountComponent(UiSidebar, {}, slots)
    const aside = mounted.host.querySelector('aside')!
    expect(classes(aside)).not.toContain('shadow-overlay')
    await mounted.update({ modelValue: true })
    expect(classes(aside)).toContain('shadow-overlay')
    mounted.unmount()
  })

  it('Escape, який уже обробило поле всередині, панель не закриває', async () => {
    onPhone()
    const onUpdate = vi.fn()
    const mounted = await mountComponent(
      UiSidebar,
      { modelValue: true, 'onUpdate:modelValue': onUpdate },
      { default: () => h('input', { onKeydown: (event: KeyboardEvent) => event.preventDefault() }) },
    )
    press(mounted.host.querySelector('input')!, 'Escape')
    expect(onUpdate).not.toHaveBeenCalled()
    // Escape у складі слова з IME скасовує кандидата, а не панель.
    press(document.body, 'Escape', { isComposing: true })
    expect(onUpdate).not.toHaveBeenCalled()
    press(document.body, 'Escape')
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith(false)
    mounted.unmount()
  })

  it('KeepAlive сховав сторінку — прокрутка вільна, а панель просить себе закрити', async () => {
    onPhone()
    const state = reactive({ page: 'menu', open: true, obey: true })
    const onUpdate = vi.fn((value: boolean) => {
      if (state.obey) state.open = value
    })
    const Menu = { render: () => h(UiSidebar, { modelValue: state.open, 'onUpdate:modelValue': onUpdate }, slots) }
    const Other = { render: () => h('p', 'Інша сторінка') }
    const mounted = await mountComponent(() => h(KeepAlive, null, () => h(state.page === 'menu' ? Menu : Other)))
    await settle()
    expect(document.body.dataset.overlayScrollLocked).toBe('true')

    state.page = 'other'
    await settle()
    expect(document.body.dataset.overlayScrollLocked).toBeUndefined()
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith(false)

    state.page = 'menu'
    await settle()
    expect(document.body.dataset.overlayScrollLocked).toBeUndefined()

    // Власник лишив панель відкритою: повернулися — вона знову модальна.
    state.obey = false
    state.open = true
    await settle()
    state.page = 'other'
    await settle()
    expect(document.body.dataset.overlayScrollLocked).toBeUndefined()
    state.page = 'menu'
    await settle()
    expect(document.body.dataset.overlayScrollLocked).toBe('true')
    mounted.unmount()
    expect(document.body.dataset.overlayScrollLocked).toBeUndefined()
  })
})

describe('Відсоток виконання', () => {
  it.each([
    ['UiProgress', UiProgress],
    ['UiProgressRing', UiProgressRing],
  ])('%s показує сто відсотків, лише коли справді все', async (_, component) => {
    const mounted = await mountComponent(component, { modelValue: 1999, max: 2000, showValue: true })
    expect(mounted.host.textContent).toContain('99%')
    await mounted.update({ modelValue: 2000 })
    expect(mounted.host.textContent).toContain('100%')
    mounted.unmount()
  })
})

describe('UiSparkline', () => {
  it('точка без сусідів — видима крапка, а не порожній шлях', async () => {
    const point = [{ x: 50, y: 10 }]
    expect(segmentPath(point, 'linear')).toBe('M50,10h0')
    expect(segmentPath(point, 'smooth')).toBe('M50,10h0')
    const mounted = await mountComponent(UiSparkline, { data: [1, 2, null, 5, null, 3, 4], label: 'Продажі' })
    const lines = [...mounted.host.querySelectorAll('path[stroke]')]
    expect(lines.map((line) => /h0$/.test(line.getAttribute('d')!))).toEqual([false, true, false])
    // Крапку малює саме кругле закінчення лінії.
    expect(lines[1]!.getAttribute('stroke-linecap')).toBe('round')
    mounted.unmount()
  })
})

describe('UiKbd', () => {
  it.each([
    ['MacIntel', '⌥'],
    ['Win32', 'Alt'],
  ])('alt на %s — %s', async (platform, label) => {
    vi.stubGlobal('navigator', { platform, userAgent: platform })
    const mounted = await mountComponent(UiKbd, { combo: ['alt', 'S'] })
    await nextTick()
    expect(mounted.host.textContent).toContain(label)
    mounted.unmount()
  })
})

describe('Власний контекст накладання', () => {
  it('значок UiIndicator не виходить поверх липкої шапки', async () => {
    const mounted = await mountComponent(UiIndicator, { value: 3 }, { default: () => h('button', 'Кошик') })
    expect(classes(mounted.host.firstElementChild!)).toContain('isolate')
    mounted.unmount()
  })

  it('аватари групи — теж: їхній z-index росте з кількістю людей', async () => {
    const mounted = await mountComponent(UiAvatarGroup, { items: [{ id: 1, name: 'Олена' }], label: 'Команда' })
    expect(classes(mounted.host.querySelector('ul')!)).toContain('isolate')
    mounted.unmount()
  })
})

/*
 * Довге слово без пробілів — шлях, адреса, артикул — не має розпирати
 * контейнер. Сама ширина перевірена в браузері: happy-dom розмітки не рахує.
 */
describe('Довгий неподільний текст переноситься', () => {
  const LONG = 'zvit_2026_prodazhi_po_regionakh_ostatochna_versiia.xlsx'
  /** Перевіряється кожне місце з цим текстом: у плитки це й назва, і підпис. */
  const stiff = (host: HTMLElement) => {
    const places = [...host.querySelectorAll('*')].filter(
      (element) => !element.firstElementChild && element.textContent!.trim() === LONG,
    )
    expect(places).not.toHaveLength(0)
    return places.filter((element) => !element.closest('.wrap-anywhere, .break-words')).map((element) => element.outerHTML)
  }

  it.each([
    ['UiAccordion', UiAccordion, { items: [{ id: 'a', label: LONG }] }],
    ['UiAlert, заголовок', UiAlert, { title: LONG }],
    ['UiEmptyState, заголовок', UiEmptyState, { title: LONG }],
    ['UiEmptyState, опис', UiEmptyState, { title: 'Нічого', description: LONG }],
    ['UiPageHeader, опис', UiPageHeader, { title: 'Звіт', description: LONG }],
    ['UiProgress', UiProgress, { modelValue: 1, label: LONG }],
    ['UiSeparator', UiSeparator, { label: LONG }],
    ['UiStatCard', UiStatCard, { label: LONG, hint: LONG }],
    ['UiDescriptionList', UiDescriptionList, { items: [{ key: 'a', term: LONG, value: LONG }] }],
    ['UiTimeline', UiTimeline, { items: [{ id: 1, title: LONG, description: LONG }] }],
    ['UiStepper стовпчиком', UiStepper, { orientation: 'vertical', steps: [{ id: 'a', label: LONG }] }],
  ])('%s', async (_, component, props) => {
    const mounted = await mountComponent(component, props)
    expect(stiff(mounted.host)).toEqual([])
    mounted.unmount()
  })
})

describe('UiActionBar', () => {
  const bar = () => document.querySelector<HTMLElement>('[role="region"]')

  it('Escape спершу закриває поповер, відкритий із панелі, і лише потім знімає вибір', async () => {
    const onDismiss = vi.fn()
    const mounted = await mountComponent(UiActionBar, { open: true, count: 3, onDismiss }, {
      default: () =>
        h(UiPopover, { ariaLabel: 'Статус' }, {
          trigger: ({ toggle, triggerAttrs }: { toggle: (event?: Event) => void; triggerAttrs: Record<string, unknown> }) =>
            h('button', { ...triggerAttrs, onClick: toggle }, 'Змінити статус'),
          default: () => 'Нове',
        }),
    })
    const trigger = bar()!.querySelector('button')!
    trigger.click()
    await settle()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')

    // Фокус міг лишитися на кнопці панелі, тож подія проходить крізь неї.
    press(trigger, 'Escape')
    await settle()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(onDismiss).not.toHaveBeenCalled()

    press(trigger, 'Escape')
    expect(onDismiss).toHaveBeenCalledTimes(1)
    // Поле в панелі, що обробило Escape саме, вибору теж не чіпає.
    trigger.addEventListener('keydown', (event) => event.preventDefault(), { once: true })
    press(trigger, 'Escape')
    expect(onDismiss).toHaveBeenCalledTimes(1)
    mounted.unmount()
  })

  it('у дравері, відкритому від монтування, Escape належить панелі, а не дравері', async () => {
    const onDismiss = vi.fn()
    const onUpdate = vi.fn()
    const mounted = await mountComponent(UiDrawer, { modelValue: true, title: 'Замовлення', 'onUpdate:modelValue': onUpdate }, {
      default: () => h(UiActionBar, { open: true, count: 2, onDismiss }, () => h('button', 'Експорт')),
    })
    await settle()
    press(bar()!.querySelector('button')!, 'Escape')
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(onUpdate).not.toHaveBeenCalled()
    mounted.unmount()
  })

  it('закрита панель повертає фокус туди, звідки він прийшов, — якщо дія не поставила його сама', async () => {
    const open = ref(true)
    const mounted = await mountComponent(() => [
      h('input', { type: 'checkbox', id: 'row' }),
      h('input', { id: 'rename' }),
      h(UiActionBar, { open: open.value, count: 1, onDismiss: () => (open.value = false) }, () =>
        h('button', { id: 'action' }, 'Видалити')),
    ])
    // Діалог, відкритий із панелі, — сусід застосунку в <body>.
    const dialogButton = document.body.appendChild(document.createElement('button'))
    const at = (id: string) => document.getElementById(id)!

    at('row').focus()
    at('action').focus()
    dialogButton.focus()
    at('action').focus()
    press(at('action'), 'Escape')
    await settle()
    expect(document.activeElement).toBe(at('row'))

    open.value = true
    await settle()
    at('action').focus()
    open.value = false
    at('rename').focus()
    await settle()
    expect(document.activeElement).toBe(at('rename'))
    mounted.unmount()
  })

  it('край смуги згасає лише там, де за ним є ще дії', async () => {
    let resized = () => {}
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        resized = callback
      }
      observe() {}
      disconnect() {}
    })
    const mounted = await mountComponent(UiActionBar, { open: true, count: 3 }, { default: () => h('button', 'Експорт') })
    const strip = bar()!.querySelector('button')!.parentElement!
    const fades = () =>
      [...strip.parentElement!.querySelectorAll('[aria-hidden="true"]')].map((fade) =>
        classes(fade).includes('-left-1.5') ? 'ліворуч' : 'праворуч',
      )
    const layout = { scrollLeft: 0, clientWidth: 300, scrollWidth: 300 }
    for (const key of ['scrollLeft', 'clientWidth', 'scrollWidth'] as const) {
      Object.defineProperty(strip, key, { configurable: true, get: () => layout[key] })
    }
    const at = async (next: Partial<typeof layout>, notify: () => void) => {
      Object.assign(layout, next)
      notify()
      await nextTick()
      return fades()
    }
    const scroll = () => strip.dispatchEvent(new Event('scroll'))

    expect(await at({}, resized)).toEqual([])
    // Кнопок побільшало — прокрутки ще не було, а позначка вже є.
    expect(await at({ scrollWidth: 520 }, resized)).toEqual(['праворуч'])
    expect(await at({ scrollLeft: 110 }, scroll)).toEqual(['ліворуч', 'праворуч'])
    expect(await at({ scrollLeft: 219.6 }, scroll)).toEqual(['ліворуч'])
    mounted.unmount()
  })

  it('fixed: сторінку сховав KeepAlive — панель зникає з нею й повертається без dismiss', async () => {
    const page = ref('list')
    const onDismiss = vi.fn()
    const List = { render: () => h(UiActionBar, { open: true, count: 3, placement: 'fixed', onDismiss }) }
    const Other = { render: () => h('p', 'Інша сторінка') }
    const mounted = await mountComponent(() => h(KeepAlive, null, () => h(page.value === 'list' ? List : Other)))
    await settle()
    expect(bar()!.closest('.fixed')!.parentElement).toBe(document.body)

    page.value = 'other'
    await settle()
    expect(bar()).toBeNull()

    page.value = 'list'
    await settle()
    expect(bar()!.closest('.fixed')!.parentElement).toBe(document.body)
    expect(onDismiss).not.toHaveBeenCalled()
    mounted.unmount()
  })
})

describe('UiTabs', () => {
  const tabs = ['a', 'b', 'c'].map((id) => ({ id, label: id.toUpperCase() }))
  const selected = (host: HTMLElement) => host.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim()
  const tabNamed = (host: HTMLElement, label: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((tab) => tab.textContent?.trim() === label)!

  /** Вкладки з `?tab=` і власником, що тримає v-model, як справжня сторінка. */
  async function onPage(url: string, props: Record<string, unknown>) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: ['/', '/other'].map((path) => ({ path, component: { render: () => null } })),
    })
    await router.push(url)
    const updates: string[] = []
    const onChange = vi.fn()
    const mounted = await mountComponent(
      UiTabs,
      {
        queryParam: 'tab',
        onChange,
        'onUpdate:modelValue': (value: string) => {
          updates.push(value)
          mounted.props.modelValue = value
        },
        ...props,
      },
      {},
      { plugins: [router] },
    )
    return { ...mounted, router, updates, onChange }
  }

  it('вкладки довантажилися пізніше — ні v-model, ні ?tab= не скинуто', async () => {
    const page = await onPage('/?tab=c', { tabs: [], modelValue: 'c' })
    await settle()
    expect(page.updates).toEqual([])
    await page.update({ tabs })
    await settle()
    expect(selected(page.host)).toBe('C')
    expect(page.router.currentRoute.value.query.tab).toBe('c')
    expect(page.updates.every((id) => id === 'c')).toBe(true)
    expect(page.onChange).not.toHaveBeenCalled()
    page.unmount()

    // Без параметра відкривається v-model, і чиста адреса лишається чистою.
    const clean = await onPage('/', { tabs: [], modelValue: 'b' })
    const replace = vi.spyOn(clean.router, 'replace')
    await clean.update({ tabs })
    await settle()
    expect(selected(clean.host)).toBe('B')
    expect(clean.updates).toEqual([])
    expect(replace).not.toHaveBeenCalled()
    clean.unmount()
  })

  it('вкладка з адреси відкривається, щойно з’явиться, — але не всупереч власнику', async () => {
    const page = await onPage('/?tab=c', { tabs: tabs.slice(0, 2), modelValue: 'a' })
    expect(selected(page.host)).toBe('A')
    await page.update({ tabs })
    expect(selected(page.host)).toBe('C')
    expect(page.updates).toEqual(['c'])

    // Нові вкладки і v-model в одному такті: адреса ще стара, перемагає власник.
    await page.update({ tabs: [...tabs, { id: 'd', label: 'D' }], modelValue: 'd' })
    await settle()
    expect(selected(page.host)).toBe('D')
    expect(page.router.currentRoute.value.query.tab).toBe('d')
    page.unmount()
  })

  it('«Назад» на чисту адресу повертає першу вкладку, а перехід геть вкладок не чіпає', async () => {
    const page = await onPage('/', { tabs, modelValue: 'a' })
    await page.router.push('/?tab=b')
    await settle()
    expect(selected(page.host)).toBe('B')
    page.router.back()
    await settle()
    expect(page.router.currentRoute.value.fullPath).toBe('/')
    expect(selected(page.host)).toBe('A')
    expect(page.onChange.mock.calls).toEqual([['b'], ['a']])

    await page.router.push('/?tab=c')
    await settle()
    // Сторінка, що йде, бачить уже чужу адресу — перемикатися їй нема чого.
    await page.router.push('/other')
    await settle()
    expect(selected(page.host)).toBe('C')
    page.unmount()
  })

  it('активна вкладка за краєм смуги з’являється в полі зору, а сторінка не гортається', async () => {
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined)
    const moves: unknown[] = []
    vi.spyOn(HTMLElement.prototype, 'scrollTo').mockImplementation(function (this: HTMLElement, options?: unknown) {
      moves.push(options)
      this.scrollLeft = (options as ScrollToOptions).left!
    })
    // Смуга 200px, кожна вкладка — 100px.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('role') !== 'tab') return new DOMRect(0, 0, 200, 40)
      const strip = this.closest('[role="tablist"]')!.parentElement!
      return new DOMRect([...this.parentElement!.querySelectorAll('[role="tab"]')].indexOf(this) * 100 - strip.scrollLeft, 0, 100, 40)
    })
    const mounted = await mountComponent(UiTabs, { tabs, modelValue: 'c' })
    // Перше положення — одразу; далі плавність вирішує CSS (motion-safe).
    expect(moves).toEqual([{ left: 124, behavior: 'instant' }])
    await mounted.update({ modelValue: 'a' })
    await settle()
    expect(moves.at(-1)).toEqual({ left: -24, behavior: 'auto' })
    expect(scrollIntoView).not.toHaveBeenCalled()
    mounted.unmount()
  })

  it('keepMounted лишає відкриту панель у DOM разом із введеним', async () => {
    const slots = {
      'panel-a': () => h('input', { 'aria-label': 'Імʼя' }),
      'panel-b': () => h('p', 'Нотатки'),
      default: () => h('p', { class: 'shared' }, 'Спільний'),
    }
    const mounted = await mountComponent(UiTabs, { tabs, keepMounted: true }, slots)
    const panels = () =>
      [...mounted.host.querySelectorAll<HTMLElement>('[role="tabpanel"]')].map((panel) => {
        const label = document.getElementById(panel.getAttribute('aria-labelledby')!)!.textContent!.trim()
        return `${label} ${panel.hidden ? 'схована' : 'видна'}`
      })
    const input = mounted.host.querySelector('input')!
    input.value = 'Олена'
    // Не відкриті панелі не рендеряться, і aria-controls не веде в нікуди.
    expect(panels()).toEqual(['A видна'])
    expect(tabNamed(mounted.host, 'B').hasAttribute('aria-controls')).toBe(false)

    tabNamed(mounted.host, 'B').click()
    await nextTick()
    expect(panels()).toEqual(['A схована', 'B видна'])
    for (const label of ['A', 'B']) {
      const id = tabNamed(mounted.host, label).getAttribute('aria-controls')!
      expect(document.getElementById(id)).not.toBeNull()
    }

    // Спільний слот — лише в активній: друга копія дублювала б його вміст.
    tabNamed(mounted.host, 'C').click()
    await nextTick()
    tabNamed(mounted.host, 'A').click()
    await nextTick()
    expect(mounted.host.querySelector('.shared')).toBeNull()
    expect(panels()).toEqual(['A видна', 'B схована'])
    expect(mounted.host.querySelector('input')).toBe(input)
    expect(input.value).toBe('Олена')

    await mounted.update({ keepMounted: false })
    expect(panels()).toEqual(['A видна'])
    mounted.unmount()
  })

  it('стрілка з модифікатором — браузеру: Alt+← це «Назад»', async () => {
    const mounted = await mountComponent(UiTabs, { tabs, modelValue: 'b' })
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      expect(press(tabNamed(mounted.host, 'B'), 'ArrowLeft', init).defaultPrevented).toBe(false)
    }
    expect(selected(mounted.host)).toBe('B')
    expect(press(tabNamed(mounted.host, 'B'), 'ArrowLeft').defaultPrevented).toBe(true)
    mounted.unmount()
  })
})

describe('UiNavigationMenu', () => {
  const items = [
    { id: 'home', label: 'Головна', href: '#home' },
    {
      id: 'account',
      label: 'Обліковий запис',
      children: [
        { id: 'profile', label: 'Профіль', href: '#profile' },
        { id: 'logout', label: 'Вийти' },
        { id: 'delete', label: 'Видалити', disabled: true },
      ],
    },
    { id: 'help', label: 'Допомога' },
  ]
  const group = () =>
    [...document.querySelectorAll<HTMLButtonElement>('nav button')].find((button) => button.hasAttribute('aria-expanded'))!
  const panel = () => document.querySelector<HTMLElement>('[id$="-account-panel"]')
  const inPanel = (label: string) =>
    [...panel()!.querySelectorAll<HTMLElement>('[data-nav-link]')].find((item) => item.textContent?.trim() === label)!

  it('пункт без адреси — кнопка: Enter і Space спрацьовують самі', async () => {
    const onSelect = vi.fn()
    const mounted = await mountComponent(UiNavigationMenu, { items, onSelect })
    const help = [...mounted.host.querySelectorAll('nav > ul > li > *')].at(-1) as HTMLButtonElement
    expect([help.tagName, help.type]).toEqual(['BUTTON', 'button'])
    help.click()
    expect(onSelect).toHaveBeenLastCalledWith(items[2])

    group().click()
    await settle()
    expect(inPanel('Профіль').tagName).toBe('A')
    expect(inPanel('Вийти').tagName).toBe('BUTTON')
    inPanel('Видалити').click()
    expect(onSelect).toHaveBeenCalledTimes(1)

    // Друге натискання подвійного кліку — по панелі, що вже згасає.
    const logout = inPanel('Вийти')
    logout.click()
    await nextTick()
    logout.click()
    expect(onSelect).toHaveBeenCalledTimes(2)
    mounted.unmount()
  })

  it('Escape: відкрите мишею закривається, закрите його не забирає', async () => {
    const onUpdate = vi.fn()
    const mounted = await mountComponent(UiModal, { modelValue: true, title: 'Довідка', 'onUpdate:modelValue': onUpdate }, {
      default: () => h(UiNavigationMenu, { items }),
    })
    await settle()
    group().click()
    await settle()
    expect(group().getAttribute('aria-expanded')).toBe('true')

    // Safari не дає кнопці фокуса від кліку — натиск приходить повз меню.
    press(document.body, 'Escape')
    await settle()
    expect(group().getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(group())
    expect(onUpdate).not.toHaveBeenCalled()

    press(group(), 'Escape')
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith(false)
    mounted.unmount()
  })

  it('панель, вища за вікно, гортається; коротка — без overflow, що різав би кільця', async () => {
    let height = 200
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => height)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(16, 20, 120, 36))
    const mounted = await mountComponent(UiNavigationMenu, { items })
    group().click()
    await settle()
    expect(panel()!.style.overflowY).toBe('')

    height = 2000
    window.dispatchEvent(new Event('resize'))
    await settle()
    expect(panel()!.style.overflowY).toBe('auto')
    const bottom = Number.parseFloat(panel()!.style.top) + Number.parseFloat(panel()!.style.maxHeight)
    expect(bottom).toBeLessThanOrEqual(window.innerHeight)
    mounted.unmount()
  })

  it('KeepAlive сховав сторінку — панель не лишається над наступною', async () => {
    const page = ref('menu')
    const onUpdate = vi.fn()
    const Menu = { render: () => h(UiNavigationMenu, { items, 'onUpdate:modelValue': onUpdate }) }
    const Other = { render: () => h('p', 'Інша сторінка') }
    const mounted = await mountComponent(() => h(KeepAlive, null, () => h(page.value === 'menu' ? Menu : Other)))
    group().click()
    await settle()
    expect(panel()!.parentElement).toBe(document.body)

    page.value = 'other'
    await settle()
    expect(panel()).toBeNull()
    expect(onUpdate).toHaveBeenLastCalledWith(null)

    page.value = 'menu'
    await settle()
    expect(group().getAttribute('aria-expanded')).toBe('false')
    mounted.unmount()
  })

  it('стрілка з модифікатором — браузеру', async () => {
    const mounted = await mountComponent(UiNavigationMenu, { items })
    group().focus()
    expect(press(group(), 'ArrowLeft', { altKey: true }).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(group())
    mounted.unmount()
  })
})

describe('UiStepper', () => {
  const steps = [
    { id: 'file', label: 'Файл' },
    { id: 'fields', label: 'Поля' },
    { id: 'import', label: 'Імпорт' },
  ]
  /** Стан кожного кроку так, як його чує скрінрідер. */
  const states = (host: HTMLElement) =>
    [...host.querySelectorAll('li')].map((item) =>
      item.querySelector('[aria-current="step"]') ? 'поточний' : (/завершено|помилка/.exec(item.textContent!)?.[0] ?? ''),
    )

  it('modelValue === steps.length — майстер завершено, поточного кроку немає', async () => {
    const mounted = await mountComponent(UiStepper, { steps, modelValue: 2 })
    expect(states(mounted.host)).toEqual(['завершено', 'завершено', 'поточний'])
    await mounted.update({ modelValue: 3 })
    expect(states(mounted.host)).toEqual(['завершено', 'завершено', 'завершено'])

    // Повернулися перевірити перший крок — пройдений останній галочки не втратив.
    await mounted.update({ modelValue: 0 })
    expect(states(mounted.host)).toEqual(['поточний', 'завершено', 'завершено'])
    // Помилка лишається помилкою й у завершеному майстрі.
    await mounted.update({ modelValue: 3, steps: [steps[0], { ...steps[1], status: 'error' }, steps[2]] })
    expect(states(mounted.host)).toEqual(['завершено', 'помилка', 'завершено'])
    mounted.unmount()
  })

  it('ряд згортає підписи за шириною контейнера, а не екрана', async () => {
    const mounted = await mountComponent(UiStepper, { steps, modelValue: 1 })
    const nav = mounted.host.querySelector('nav')!
    // У модалці на широкому моніторі max-sm: не вмикався, і кроки налазили один на одного.
    expect(classes(nav)).toEqual(expect.arrayContaining(['@container', 'w-full']))
    expect(nav.innerHTML).not.toMatch(/(?:max-)?sm:/)
    const labels = [...mounted.host.querySelectorAll('button > span:nth-child(2)')]
    expect(labels.map((label) => classes(label).includes('@max-xl:sr-only'))).toEqual([true, false, true])

    // Без описів підпис — проти центру кружечка. З описом хоч у одного — усі
    // вгорі, крім згорнутого ряду: там видно лише один підпис.
    const alignment = () =>
      [...mounted.host.querySelectorAll('button > span:nth-child(2)')].map((label) =>
        classes(label).find((name) => name.endsWith('self-center')))
    expect(alignment()).toEqual(Array(3).fill('self-center'))
    await mounted.update({ steps: [{ ...steps[0], description: 'products.csv' }, steps[1], steps[2]] })
    expect(alignment()).toEqual(Array(3).fill('@max-xl:self-center'))

    // compact і стовпчик живуть і в ряду, де ширину дає вміст: контейнер її забрав би.
    for (const props of [{ compact: true }, { compact: false, orientation: 'vertical' }]) {
      await mounted.update(props)
      expect(classes(nav)).not.toContain('@container')
    }
    mounted.unmount()
  })
})

describe('UiResizablePanels', () => {
  /** Панелі завширшки 1000px: 1% — це 10px. */
  async function panels(props: Record<string, unknown> = {}) {
    const log: string[] = []
    const mounted = await mountComponent(UiResizablePanels, {
      storageKey: 'panels',
      'onUpdate:modelValue': (value: number) => log.push(`update ${value}`),
      onChange: (value: number) => log.push(`change ${value}`),
      ...props,
    })
    vi.spyOn(mounted.host.firstElementChild!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 400))
    const separator = mounted.host.querySelector<HTMLElement>('[role="separator"]')!
    const point = async (type: string, clientX: number, init: PointerEventInit = {}) => {
      separator.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, clientX, ...init }))
      await nextTick()
    }
    return { mounted, separator, log, point, size: () => separator.getAttribute('aria-valuenow') }
  }

  it('роздільник захоплює вказівник: над iframe подій window немає', async () => {
    const capture = vi.spyOn(HTMLElement.prototype, 'setPointerCapture')
    const { mounted, separator, log, point, size } = await panels()
    await point('pointerdown', 500)
    expect(capture).toHaveBeenCalledExactlyOnceWith(1)
    expect(capture.mock.contexts).toEqual([separator])
    await point('pointermove', 560)
    // Другий палець на тій самій лінії ні рухає, ні відпускає її.
    await point('pointermove', 900, { pointerId: 2 })
    await point('lostpointercapture', 900, { pointerId: 2 })
    await point('pointermove', 600)
    await point('lostpointercapture', 600)
    expect(size()).toBe('60')
    expect(log).toEqual(['update 56', 'update 60', 'update 60', 'change 60'])
    expect(localStorage.getItem('panels')).toBe('60')

    // Відпустили — миша без натиснутої кнопки панель уже не тягне.
    await point('pointermove', 700)
    expect(size()).toBe('60')
    mounted.unmount()
  })

  it('панель не стрибає під палець, а клік і права кнопка розміру не чіпають', async () => {
    const { mounted, log, point, size } = await panels()
    // Узялися за край невидимої зони, на 20px праворуч від лінії.
    await point('pointerdown', 520)
    await point('pointermove', 521)
    expect(size()).toBe('50.1')
    await point('pointermove', 520)
    await point('lostpointercapture', 520)
    expect(log.filter((entry) => entry.startsWith('change'))).toEqual([])
    expect(localStorage.getItem('panels')).toBeNull()

    await point('pointerdown', 500, { button: 2 })
    await point('pointermove', 700)
    expect(size()).toBe('50')
    mounted.unmount()
  })

  it('подвійний клік повертає розмір першого рендеру, а не збережений', async () => {
    localStorage.setItem('panels', '72')
    const { mounted, separator, log, size } = await panels({ modelValue: 40 })
    expect(log).toEqual(['update 72'])
    await mounted.update({ modelValue: 72 })
    separator.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(log.slice(1)).toEqual(['update 40', 'change 40'])
    expect(localStorage.getItem('panels')).toBe('40')
    await mounted.update({ modelValue: 40 })
    expect(size()).toBe('40')

    // Уже початковий, а недоступний роздільник на жест не відповідає.
    separator.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    await mounted.update({ modelValue: 60, disabled: true })
    separator.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(log).toHaveLength(3)
    mounted.unmount()
  })
})

describe('UiTimeline', () => {
  /** Те, що друкується для кожної мітки. */
  async function printed(marks: string[], props: Record<string, unknown> = {}) {
    const mounted = await mountComponent(UiTimeline, {
      items: marks.map((datetime, id) => ({ id, title: 'Подія', datetime })),
      ...props,
    })
    const texts = [...mounted.host.querySelectorAll('time')].map((el) => el.textContent!.trim())
    mounted.unmount()
    return texts
  }

  it('мітка без зсуву друкується своїми цифрами в будь-якому поясі процесу', async () => {
    // Сервер прередеру живе в UTC, браузер — у Києві: `new Date` читав ту саму
    // мітку по-різному, і Vue скаржився на розсинхрон гідрації.
    for (const [zone, noon] of [['UTC', 12], ['Europe/Kyiv', 15], ['America/New_York', 8]] as const) {
      vi.stubEnv('TZ', zone)
      // Запобіжник самого тесту: пояс процесу справді змінився.
      expect(new Date('2026-08-17T12:00:00Z').getHours()).toBe(noon)
      const [wall, spaced, moment] = await printed(['2026-08-17T16:40', '2026-08-17 16:40:05', '2026-08-17T13:40:00Z'])
      expect([zone, wall, spaced, moment]).toEqual([zone, ...Array(3).fill('17 серпня о 16:40')])
    }
  })

  it('дата без часу лишається датою — вигаданого «03:00» немає', async () => {
    for (const dateFormat of ['datetime', 'full', 'date', 'time']) {
      expect(await printed(['2026-08-17'], { dateFormat })).toEqual(['17 серпня 2026 р.'])
    }
  })

  it('dateFormat="full" друкує рік разом із часом', async () => {
    expect(await printed(['2024-03-05T09:15:00+02:00'], { dateFormat: 'full' })).toEqual(['5 березня 2024 р. о 09:15'])
  })

  it('лінія йде по центру маркера будь-якої ширини', async () => {
    const mounted = await mountComponent(
      UiTimeline,
      { items: [{ id: 1, title: 'А' }, { id: 2, title: 'Б' }] },
      { dot: () => 'іконка' },
    )
    const line = mounted.host.querySelector('.bg-line')!
    // У колонці маркера, а не в події: там центр іконки невідомий.
    expect(line.parentElement!.textContent).toBe('іконка')
    expect(classes(line)).toContain('left-[calc(50%-0.5px)]')
    mounted.unmount()
  })
})

describe('UiStatCard', () => {
  it('зміна, що округлилась до нуля, — «без змін», а не зелене «+0 %»', async () => {
    const mounted = await mountComponent(UiStatCard, { label: 'Виторг', value: '100', delta: 0.001 })
    const pill = mounted.host.querySelector('.rounded-full')!
    const spoken = () => pill.querySelector('.sr-only')!.textContent
    expect(pill.querySelector('[aria-hidden="true"]:not(svg)')!.textContent).toBe('0 %')
    expect(classes(pill)).toEqual(expect.arrayContaining(['bg-neutral-bg', 'text-muted']))
    expect(spoken()).toBe('без змін')

    await mounted.update({ delta: -0.004 })
    expect(spoken()).toBe('без змін')
    // Найменша зміна, яку ще видно, лишається зміною.
    await mounted.update({ delta: 0.005 })
    expect(spoken()).toBe('зростання на 0,01 відсотка')
    mounted.unmount()
  })

  it('кегль значення — від ширини плитки, висота рядка стала', async () => {
    const mounted = await mountComponent(UiStatCard, { label: 'Виторг', value: '₴1 284 300' })
    const value = () => [...mounted.host.querySelectorAll('p')].at(-1)!
    for (const [size, max, line] of [['md', '1.875rem', 'leading-9'], ['sm', '1.5rem', 'leading-8']]) {
      await mounted.update({ size })
      expect(classes(value())).toEqual(expect.arrayContaining([`text-[clamp(1.125rem,13cqi,${max})]`, line]))
      expect(classes(value().parentElement!)).toContain('@container')
    }
    mounted.unmount()
  })
})

describe('UiDescriptionList — лінії між рядами', () => {
  /** Де в кожної пари лінія: `-` ніде, `мобільна` лише нижче md, `є` всюди. */
  async function lines(wide: boolean[], columns = 2) {
    const mounted = await mountComponent(UiDescriptionList, {
      divided: true,
      columns,
      items: wide.map((isWide, index) => ({ key: `k${index}`, term: 'Поле', value: index, wide: isWide })),
    })
    const result = [...mounted.host.querySelectorAll('dl > div')].map((pair) => {
      if (!classes(pair).includes('border-b')) return '-'
      return classes(pair).includes('md:border-b-0') ? 'мобільна' : 'є'
    })
    mounted.unmount()
    return result
  }

  it('під останнім рядом лінії немає в обох колонках', async () => {
    expect(await lines([false, false, false, false])).toEqual(['є', 'є', 'мобільна', '-'])
    // Непарна кількість: останній ряд — одна пара.
    expect(await lines([false, false, false])).toEqual(['є', 'є', '-'])
    // Широка займає ряд сама й зсуває решту.
    expect(await lines([false, false, true])).toEqual(['є', 'є', '-'])
    expect(await lines([true, false, false])).toEqual(['є', 'мобільна', '-'])
    expect(await lines([false, true, false, false])).toEqual(['є', 'є', 'мобільна', '-'])
    expect(await lines([false, false], 1)).toEqual(['є', '-'])
  })
})

describe('UiAvatar', () => {
  it('порожнє ім’я не лишає картинку без назви', async () => {
    const mounted = await mountComponent(UiAvatar, { name: '' })
    const name = () => mounted.host.querySelector('[role="img"]')!.getAttribute('aria-label')
    expect(name()).toBe('Аватар')
    await mounted.update({ name: '  ', status: 'online' })
    expect(name()).toBe('Аватар, онлайн')
    mounted.unmount()
  })

  it('крапка статусу на дрібному аватарі не закриває ініціалів', async () => {
    const mounted = await mountComponent(UiAvatar, { name: 'Олена Бондар', status: 'online' })
    const sizes: string[] = []
    for (const size of [20, 24, 32, 40, 64]) {
      await mounted.update({ size })
      sizes.push(mounted.host.querySelector<HTMLElement>('.bg-success')!.style.width)
    }
    // На 24px було 8px: разом із кільцем — на 2px поверх другої літери.
    expect(sizes).toEqual(['6px', '6px', '8px', '11px', '17px'])
    mounted.unmount()
  })
})

describe('UiAvatarGroup', () => {
  const team = Array.from({ length: 6 }, (_, index) => ({ id: index + 1, name: `Людина ${index + 1}` }))

  it('кожен має колір за своїм id, а tone доходить до аватарів', async () => {
    const mounted = await mountComponent(UiAvatarGroup, { items: team, max: 6, label: 'Команда' })
    const circles = () => [...mounted.host.querySelectorAll<HTMLElement>('[role="img"] > span')]
    const colors = circles().map((circle) => circle.style.backgroundImage)
    colors.forEach((color, index) => {
      expect(color).toContain(`--avatar-${avatarPaletteIndex(String(team[index]!.id))}-from`)
    })
    // Раніше всі були однаково сині.
    expect(new Set(colors).size).toBe(6)

    await mounted.update({ tone: 'neutral' })
    expect(circles().every((circle) => classes(circle).includes('bg-neutral-bg'))).toBe(true)
    mounted.unmount()
  })

  it('накладання — частка діаметра, і ініціали знають, скільки закрито', async () => {
    const mounted = await mountComponent(UiAvatarGroup, { items: team, max: 3, label: 'Команда' })
    const places = () =>
      [...mounted.host.querySelectorAll('li')].map((item) => [
        item.style.getPropertyValue('margin-inline-start'),
        item.style.getPropertyValue('--avatar-covered'),
      ])
    const same = (margin: string, covered: string) => [['', ''], ...Array(3).fill([margin, covered])]
    // Перший на місці, решта — разом із «+N» — під сусідом.
    for (const [size, overlap, margin, covered] of [
      [24, 'normal', '-3px', '5px'],
      [64, 'normal', '-10px', '12px'],
      [24, 'tight', '-5px', '7px'],
      [64, 'tight', '-16px', '18px'],
    ] as const) {
      await mounted.update({ size, overlap })
      expect(places()).toEqual(same(margin, covered))
    }
    await mounted.update({ overlap: 'none' })
    expect(places()).toEqual(same('', ''))
    expect(classes(mounted.host.querySelector('ul')!)).toContain('gap-1')

    // Обидва місця, де є літери, центрують їх у видимій частині.
    const centered = mounted.host.querySelectorAll('.ps-\\[var\\(--avatar-covered\\,0px\\)\\]')
    expect(centered).toHaveLength(4)
    mounted.unmount()
  })
})
