import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, KeepAlive, nextTick, reactive, ref, toHandlerKey, type Component } from 'vue'
import UiCombobox from '~/components/ui/UiCombobox.vue'
import UiCommandPalette from '~/components/ui/UiCommandPalette.vue'
import UiModal from '~/components/ui/UiModal.vue'
import UiMultiSelect from '~/components/ui/UiMultiSelect.vue'
import UiPopover from '~/components/ui/UiPopover.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiTagInput from '~/components/ui/UiTagInput.vue'
import { useListHighlight } from '~/composables/useListHighlight'
import { createTextMatcher, isImeKey } from '~/utils/listSearch'
import { mergeSelection } from '~/utils/multiSelect'
import { createPointerMoved } from '~/utils/pointerMoved'
import { SELECT_SHEET_QUERY } from '~/utils/selectSheet'
import { mountComponent } from './helpers/mountComponent'

/*
 * Регресійні тести списків вибору: UiSelect, UiCombobox, UiMultiSelect,
 * UiTagInput, UiCommandPalette. Кожен відтворює конкретний баг або тримає
 * поведінку, на яку спирається його виправлення.
 */

const CITIES = [
  { value: 'kyiv', label: 'Київ' },
  { value: 'lviv', label: 'Львів' },
  { value: 'odesa', label: 'Одеса' },
]
const MANY = Array.from({ length: 14 }, (_, index) => ({ value: `c${index}`, label: `Місто ${index}` }))
const SUGGESTIONS = ['Логістика', 'Роздрібна торгівля', 'Виробництво']

let mounted: Awaited<ReturnType<typeof mountComponent>> | null = null
let narrow = false

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView ??= () => undefined
})

beforeEach(() => {
  narrow = false
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query === SELECT_SHEET_QUERY ? narrow : false,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList,
  )
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
  document.body.innerHTML = ''
})

async function flush() {
  for (let i = 0; i < 5; i++) await nextTick()
}

/** Монтує компонент, що пише свій v-model назад у props, і збирає всі його події. */
async function mount(component: Component, props: Record<string, unknown>) {
  const events: Record<string, unknown[][]> = {}
  const listeners = Object.fromEntries(
    ((component as { emits?: string[] }).emits ?? []).map((name) => [
      toHandlerKey(name),
      (...payload: unknown[]) => {
        ;(events[name.split(':')[0]!] ??= []).push(payload)
        if (name === 'update:modelValue') mounted!.props.modelValue = payload[0]
      },
    ]),
  )
  mounted = await mountComponent(component, { ...listeners, ...props })
  await flush()
  return { of: (name: string) => events[name] ?? [] }
}

/** Батько, що не приймає нового значення. */
const refuse = { 'onUpdate:modelValue': () => undefined }

const host = () => mounted!.host
const field = () => host().querySelector<HTMLInputElement>('input[role="combobox"]')!
const trigger = () => host().querySelector<HTMLButtonElement>('button[role="combobox"]')!
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (el) => el.getAttribute('aria-label') === label || el.textContent?.trim() === label,
  )!
const listbox = () => document.querySelector<HTMLElement>('[role="listbox"]')
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
const labels = () => options().map((option) => option.textContent!.trim())
const option = (label: string) => options().find((item) => item.textContent!.includes(label))!
const formValues = () => [...host().querySelectorAll<HTMLInputElement>('input[type="hidden"]')].map((el) => el.value)
/** Текст пункту, на який зараз вказує поле, — його й обере Enter. */
const activeLabel = (el: Element) => {
  const id = el.getAttribute('aria-activedescendant')
  return id ? (document.getElementById(id)?.textContent?.trim() ?? 'немає такого елемента') : null
}

const key = (target: Element, name: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}
const type = (input: HTMLInputElement, value: string) => {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const press = (target: Element, init: PointerEventInit = {}) =>
  target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, ...init }))
const move = (target: Element, x: number, y: number) =>
  target.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y }))
const mousedown = (target: Element, init: MouseEventInit = {}) => {
  const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}
const paste = (input: Element, text: string) => {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } })
  input.dispatchEvent(event)
  return event
}

/** Переносить змонтоване поле у форму. */
function inForm() {
  const form = document.createElement('form')
  document.body.append(form)
  form.append(host())
  return form
}

describe('спільні правила списків', () => {
  it('createPointerMoved: рух — лише нові координати в тому самому списку', () => {
    const list = document.createElement('ul')
    const other = document.createElement('ul')
    for (const el of [list, other]) el.append(document.createElement('li'), document.createElement('li'))
    const moved = createPointerMoved()
    const results: boolean[] = []
    for (const el of [list, other])
      for (const row of el.children) row.addEventListener('pointermove', (event) => results.push(moved(event as PointerEvent)))

    move(list.children[0]!, 5, 5) // список щойно з'явився під курсором
    move(list.children[1]!, 5, 5) // прокрутився стрілками, курсор стоїть
    move(list.children[1]!, 5, 6)
    move(other.children[0]!, 9, 9) // інший список — знову перша подія
    move(other.children[0]!, 9, 8)
    expect(results).toEqual([false, false, true, false, true])
  })

  it('createTextMatcher: пробіли по краях, регістр і три апострофи не заважають', () => {
    expect(createTextMatcher(' київ ')('Київ')).toBe(true)
    expect(createTextMatcher("кам'ян")('Кам’янець')).toBe(true)
    expect(createTextMatcher('Камʼян')("Кам'янець")).toBe(true)
    expect(createTextMatcher('   ')('Будь-що')).toBe(true)
    expect(createTextMatcher('льв')('Київ')).toBe(false)
  })

  it('isImeKey: натиск під час набору через IME, зокрема останній у Safari', () => {
    expect(isImeKey(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }))).toBe(true)
    expect(isImeKey({ isComposing: false, keyCode: 229 } as KeyboardEvent)).toBe(true)
    expect(isImeKey(new KeyboardEvent('keydown', { key: 'Enter' }))).toBe(false)
  })

  it('useListHighlight: пам’ятає пункт, а не номер, і обходить вимкнені', () => {
    const list = ref<{ value: string; disabled?: boolean }[]>([
      { value: 'a', disabled: true },
      { value: 'b' },
      { value: 'c' },
      { value: 'd', disabled: true },
    ])
    const { active, index, next, edge, highlight } = useListHighlight(() => list.value)
    expect(index.value).toBe(1)
    expect(edge(true)).toBe(2)
    expect(next(-1)).toBe(2)
    highlight(2)
    expect(active.value).toBe('c')
    list.value = [{ value: 'new' }, { value: 'c' }]
    expect(index.value).toBe(1)
    list.value = [{ value: 'new' }]
    expect(index.value).toBe(0)
    list.value = []
    expect(index.value).toBe(-1)
    expect(next(1)).toBe(-1)
  })

  it('mergeSelection: порядок options, а значення поза ними — на своїх місцях', () => {
    expect(mergeSelection(CITIES, new Set(['archived', 'odesa', 'kyiv']), ['archived', 'odesa'])).toEqual([
      'archived',
      'kyiv',
      'odesa',
    ])
    expect(mergeSelection(CITIES, new Set(['kyiv']), ['kyiv', 'archived'])).toEqual(['kyiv'])
  })
})

describe.each([
  ['UiSelect', UiSelect],
  ['UiCombobox', UiCombobox],
])('%s', (_name, component) => {
  it('Enter під час завантаження нічого не обирає: рядків на екрані немає', async () => {
    const { of } = await mount(component, { options: CITIES, loading: true })
    field().focus()
    key(field(), 'ArrowDown')
    await flush()
    expect(labels()).toEqual(['Завантаження…'])
    expect(field().hasAttribute('aria-activedescendant')).toBe(false)
    key(field(), 'Enter')
    await flush()
    expect(of('update')).toEqual([])
  })

  it('назва обраного лишається, коли пошук на сервері її вже не повертає', async () => {
    await mount(component, {
      modelValue: 'kyiv',
      options: CITIES,
      clearable: true,
      onSearch: (query: string) => {
        mounted!.props.options = CITIES.filter((city) => city.label.includes(query))
      },
    })
    press(field())
    await flush()
    type(field(), 'Льв')
    await flush()
    key(field(), 'Escape')
    await flush()
    expect(field().value).toBe('Київ')
    expect(button('Очистити вибір')).toBeTruthy()
  })

  it('на новому відкритті скидає пошук, якого в полі вже не видно', async () => {
    const { of } = await mount(component, { modelValue: 'kyiv', options: CITIES })
    press(field())
    await flush()
    expect(of('search')).toEqual([])
    type(field(), 'Льв')
    await flush()
    key(field(), 'Escape')
    await flush()
    press(field())
    await flush()
    expect(of('search')).toEqual([['Льв'], ['']])
  })

  it('пункт зі значенням "" — такий самий вибір, як і решта', async () => {
    await mount(component, { modelValue: '', options: [{ value: '', label: 'Усі міста' }, ...CITIES], clearable: true })
    expect(field().value).toBe('Усі міста')
    expect(button('Очистити вибір')).toBeTruthy()
    key(field(), 'ArrowDown')
    await flush()
    expect(option('Усі міста').getAttribute('aria-selected')).toBe('true')
  })

  it('батько не прийняв скидання — у полі знову назва, а не порожньо', async () => {
    await mount(component, { modelValue: 'kyiv', options: CITIES, clearable: true, ...refuse })
    button('Очистити вибір').click()
    await flush()
    expect(field().value).toBe('Київ')
  })

  it('дотик відкриває список кліком, а не першим торканням під час гортання', async () => {
    await mount(component, { options: CITIES })
    press(field(), { pointerType: 'touch' })
    await flush()
    expect(field().getAttribute('aria-expanded')).toBe('false')
    field().click()
    await flush()
    expect(field().getAttribute('aria-expanded')).toBe('true')
  })

  it('права кнопка миші списку не відкриває', async () => {
    await mount(component, { options: CITIES })
    press(field(), { pointerType: 'mouse', button: 2 })
    await flush()
    expect(field().getAttribute('aria-expanded')).toBe('false')
    mousedown(host().querySelector('.cursor-pointer')!, { button: 2 })
    await flush()
    expect(field().getAttribute('aria-expanded')).toBe('false')
  })

  it('клік, що відкрив список, виділяє назву обраного, а наступний ставить каретку', async () => {
    await mount(component, { modelValue: 'lviv', options: CITIES })
    field().focus()
    field().setSelectionRange(5, 5)
    press(field())
    field().click()
    await flush()
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, 5])
    field().setSelectionRange(2, 2)
    press(field())
    field().click()
    await flush()
    expect([field().selectionStart, field().selectionEnd]).toEqual([2, 2])
  })

  it('options оновилися з відкритим списком — підсвічено той самий пункт', async () => {
    const { of } = await mount(component, { options: CITIES })
    key(field(), 'ArrowDown')
    await flush()
    key(field(), 'ArrowDown')
    await flush()
    expect(activeLabel(field())).toBe('Львів')
    await mounted!.update({ options: [{ value: 'dnipro', label: 'Дніпро' }, ...CITIES] })
    await flush()
    expect(activeLabel(field())).toBe('Львів')
    // Пункт зник — підсвічено перший, а не id, якого в документі немає.
    await mounted!.update({ options: CITIES.slice(0, 1) })
    await flush()
    expect(activeLabel(field())).toBe('Київ')
    key(field(), 'Enter')
    expect(of('update')).toEqual([['kyiv']])
  })

  it('поле вимкнули з відкритим списком — список закривається', async () => {
    await mount(component, { options: CITIES })
    key(field(), 'ArrowDown')
    await flush()
    expect(listbox()).toBeTruthy()
    await mounted!.update({ disabled: true })
    await flush()
    expect(field().getAttribute('aria-expanded')).toBe('false')
  })

  it('Enter, що завершує набір через IME, пункту не обирає', async () => {
    const { of } = await mount(component, { options: CITIES })
    type(field(), 'к')
    await flush()
    key(field(), 'Enter', { isComposing: true })
    await flush()
    expect(of('update')).toEqual([])
    expect(field().getAttribute('aria-expanded')).toBe('true')
  })

  it('клік по вимкненому пункту не забирає фокус із поля', async () => {
    await mount(component, { options: [{ value: 'x', label: 'Недоступно', disabled: true }, ...CITIES] })
    key(field(), 'ArrowDown')
    await flush()
    // Вимкнений пункт — pointer-events-none: подію отримує вже сам список.
    expect(option('Недоступно').className).toContain('pointer-events-none')
    expect(mousedown(listbox()!).defaultPrevented).toBe(true)
  })

  it('курсор, що стоїть, підсвітку не перехоплює — навіть коли список прокрутився під ним', async () => {
    await mount(component, { options: CITIES })
    key(field(), 'ArrowDown')
    await flush()
    move(option('Одеса'), 10, 10) // панель відкрилася під курсором
    await flush()
    expect(activeLabel(field())).toBe('Київ')
    key(field(), 'ArrowDown')
    await flush()
    move(option('Одеса'), 10, 10) // WebKit: та сама точка, інший рядок
    await flush()
    expect(activeLabel(field())).toBe('Львів')
    move(option('Одеса'), 10, 12)
    await flush()
    expect(activeLabel(field())).toBe('Одеса')
  })

  it('у <fieldset disabled> список не відкривається: props про нього не знають', async () => {
    await mount(component, { options: CITIES })
    // happy-dom не бачить fieldset у :disabled — справжній браузер бачить.
    vi.spyOn(field(), 'matches').mockImplementation((selector) => selector === ':disabled')
    for (const open of [
      () => press(field()),
      () => mousedown(host().querySelector('.cursor-pointer')!),
      () => key(field(), 'ArrowDown'),
    ]) {
      open()
      await flush()
      expect(field().getAttribute('aria-expanded')).toBe('false')
    }
  })

  it('на вузькому екрані Enter у пошуку sheet’а обирає лише підсвічене стрілками', async () => {
    narrow = true
    const { of } = await mount(component, { options: MANY })
    field().click()
    await flush()
    const search = document.querySelector<HTMLInputElement>('[data-sheet-search]')!
    type(search, 'Місто')
    await flush()
    const blur = vi.spyOn(search, 'blur')
    key(search, 'Enter')
    await flush()
    // «Пошук» на екранній клавіатурі лише ховає її.
    expect(blur).toHaveBeenCalledOnce()
    expect(of('update')).toEqual([])
    key(search, 'ArrowDown')
    await flush()
    key(search, 'Enter')
    await flush()
    expect(of('update')).toEqual([['c1']])
  })
})

describe('UiSelect', () => {
  it('serverSearch показує options як є, без локального фільтра', async () => {
    const { of } = await mount(UiSelect, { options: CITIES, serverSearch: true })
    type(field(), '+380501234567')
    await flush()
    expect(labels()).toEqual(['Київ', 'Львів', 'Одеса'])
    expect(of('search')).toEqual([['+380501234567']])
    await mounted!.update({ serverSearch: false })
    await flush()
    expect(labels()).toEqual(['Нічого не знайдено'])
  })

  it('serverSearch: пошук у sheet’і є, хоч би скільки варіантів прийшло', async () => {
    narrow = true
    await mount(UiSelect, { options: CITIES, serverSearch: true })
    field().click()
    await flush()
    expect(document.querySelector('[data-sheet-search]')).toBeTruthy()
  })

  it('фільтр не чутливий до пробілу в кінці й виду апострофа', async () => {
    await mount(UiSelect, { options: [...CITIES, { value: 'kp', label: 'Кам’янець' }] })
    type(field(), 'Київ ')
    await flush()
    expect(labels()).toEqual(['Київ'])
    type(field(), "кам'я")
    await flush()
    expect(labels()).toEqual(['Кам’янець'])
  })

  it('без фільтра набір підсвічує пункт, що починається з набраного', async () => {
    vi.useFakeTimers()
    try {
      const { of } = await mount(UiSelect, {
        filterable: false,
        options: ['Київ', 'Кривий Ріг', 'Кропивницький', 'Львів', 'Новий Розділ', 'Новий Світ'].map((label) => ({
          value: label,
          label,
        })),
      })
      expect(key(field(), 'л').defaultPrevented).toBe(true)
      await flush()
      expect(field().getAttribute('aria-expanded')).toBe('true')
      expect(activeLabel(field())).toBe('Львів')

      // Та сама літера поспіль перебирає пункти на неї.
      vi.advanceTimersByTime(600)
      const cycled: (string | null)[] = []
      for (let i = 0; i < 4; i++) {
        key(field(), 'К')
        await flush()
        cycled.push(activeLabel(field()))
      }
      expect(cycled).toEqual(['Київ', 'Кривий Ріг', 'Кропивницький', 'Київ'])

      // Літери одна за одною — початок назви, і пробіл у ній теж літера.
      vi.advanceTimersByTime(600)
      for (const char of 'новий с') key(field(), char)
      await flush()
      expect(activeLabel(field())).toBe('Новий Світ')

      // А після паузи пробіл знову обирає.
      vi.advanceTimersByTime(600)
      key(field(), ' ')
      await flush()
      expect(of('update')).toEqual([['Новий Світ']])
    } finally {
      vi.useRealTimers()
    }
  })

  it('набір без фільтра не падає, коли доступних пунктів немає', async () => {
    await mount(UiSelect, { filterable: false, options: CITIES.map((city) => ({ ...city, disabled: true })) })
    for (const char of 'льв') key(field(), char)
    await flush()
    expect(field().hasAttribute('aria-activedescendant')).toBe(false)
  })

  it('відкритий з клавіатури sheet із пошуком одразу ставить у нього фокус', async () => {
    narrow = true
    await mount(UiSelect, { options: MANY })
    field().focus()
    key(field(), 'ArrowDown')
    await flush()
    expect(document.activeElement?.hasAttribute('data-sheet-search')).toBe(true)
  })
})

describe('UiCombobox', () => {
  it('minChars: клік у порожнє поле не показує «Нічого не знайдено»', async () => {
    await mount(UiCombobox, { options: [], minChars: 3 })
    press(field())
    await flush()
    expect(listbox()).toBeNull()
  })

  it('до першого пошуку панелі немає: шукати ще ніхто не просив', async () => {
    await mount(UiCombobox, { options: [] })
    press(field())
    await flush()
    expect(listbox()).toBeNull()
    type(field(), 'к')
    await flush()
    expect(labels()).toEqual(['Нічого не знайдено'])
  })

  it('назва обраного — не запит: minChars рахує лише набране', async () => {
    await mount(UiCombobox, { modelValue: 'kyiv', options: CITIES, minChars: 3 })
    key(field(), 'ArrowDown')
    await flush()
    expect(listbox()).toBeNull()
  })

  it('клік поза полем скасовує запит, коротший за minChars', async () => {
    await mount(UiCombobox, { modelValue: 'kyiv', options: CITIES, minChars: 2 })
    press(field())
    type(field(), 'Л')
    await flush()
    const outside = document.createElement('button')
    document.body.append(outside)
    press(outside)
    await flush()
    expect(field().value).toBe('Київ')
  })

  it('sheet: Enter під час завантаження не бере рядок попереднього запиту', async () => {
    narrow = true
    const { of } = await mount(UiCombobox, { options: CITIES })
    field().focus()
    key(field(), 'Enter')
    await flush()
    await mounted!.update({ loading: true })
    const search = document.querySelector<HTMLInputElement>('[data-sheet-search]')!
    key(search, 'ArrowDown')
    key(search, 'Enter')
    await flush()
    expect(of('update')).toEqual([])
  })
})

describe('UiMultiSelect', () => {
  const chosen = () => options().map((item) => item.getAttribute('aria-selected'))
  const search = () => document.querySelector<HTMLInputElement>('input[aria-label="Пошук опцій"]')!
  const triggerText = () => trigger().querySelector('.truncate')!.textContent!.trim()
  const badge = () => trigger().querySelector('.rounded-full')?.textContent?.trim()

  it('не губить обраних значень, яких немає серед options', async () => {
    const { of } = await mount(UiMultiSelect, { modelValue: ['archived', 'kyiv'], options: CITIES, name: 'city' })
    expect(formValues()).toEqual(['archived', 'kyiv'])
    trigger().click()
    await flush()
    option('Львів').click()
    await flush()
    expect(of('update')).toEqual([[['archived', 'kyiv', 'lviv']]])
    expect(formValues()).toEqual(['archived', 'kyiv', 'lviv'])
  })

  it('показує, що вибір є, навіть коли назв ще немає', async () => {
    await mount(UiMultiSelect, { modelValue: ['kyiv', 'lviv'], options: [] })
    expect(triggerText()).toBe('Обрано: 2')
    expect(badge()).toBeUndefined()
    await mounted!.update({ options: CITIES.slice(0, 1) })
    expect(triggerText()).toBe('Київ +1')
    expect(badge()).toBe('2')
    await mounted!.update({ options: CITIES })
    expect(triggerText()).toBe('Київ, Львів')
  })

  it('батько не прийняв вибору — галочки й форма показують те, що справді обрано', async () => {
    await mount(UiMultiSelect, { modelValue: ['kyiv'], options: CITIES, name: 'city', ...refuse })
    trigger().click()
    await flush()
    option('Львів').click()
    await flush()
    expect(chosen()).toEqual(['true', 'false', 'false'])
    expect(formValues()).toEqual(['kyiv'])
  })

  it('масив, змінений на місці, теж видно', async () => {
    const state = reactive({ value: ['kyiv', 'lviv'] })
    mounted = await mountComponent({
      render: () => h(UiMultiSelect, { modelValue: state.value, options: CITIES, name: 'city' }),
    })
    state.value.splice(0, 1)
    await flush()
    expect(formValues()).toEqual(['lviv'])
    expect(triggerText()).toBe('Львів')
  })

  it('«Зняти все» без пошуку прибирає і значення поза options, але не вимкнені', async () => {
    const { of } = await mount(UiMultiSelect, {
      modelValue: ['archived', 'kyiv', 'lviv'],
      options: [{ ...CITIES[0]!, disabled: true }, ...CITIES.slice(1)],
    })
    trigger().click()
    await flush()
    button('Зняти все').click()
    await flush()
    expect(of('update')).toEqual([[['kyiv']]])
    // Знімати більше нічого — і події немає.
    button('Зняти все').click()
    await flush()
    expect(of('update')).toHaveLength(1)
  })

  it('«Зняти все» з пошуком знімає лише знайдене', async () => {
    const { of } = await mount(UiMultiSelect, { modelValue: ['archived', 'c1', 'c2'], options: MANY })
    trigger().click()
    await flush()
    type(search(), 'місто 2 ')
    await flush()
    button('Зняти все').click()
    await flush()
    expect(of('update')).toEqual([[['archived', 'c1']]])
  })

  it('«Вибрати все» додає лише видимі доступні пункти й мовчить, коли додавати нічого', async () => {
    const { of } = await mount(UiMultiSelect, {
      modelValue: ['kyiv'],
      options: [...CITIES.slice(0, 2), { ...CITIES[2]!, disabled: true }],
    })
    trigger().click()
    await flush()
    button('Вибрати все').click()
    await flush()
    button('Вибрати все').click()
    await flush()
    expect(of('update')).toEqual([[['kyiv', 'lviv']]])
  })

  it('пошук на сервері: подія search, «Завантаження…» і назви обраного з попередніх відповідей', async () => {
    const { of } = await mount(UiMultiSelect, { modelValue: [], options: CITIES, serverSearch: true })
    trigger().click()
    await flush()
    type(search(), 'льв')
    await mounted!.update({ loading: true })
    await flush()
    expect(labels()).toEqual(['Завантаження…'])
    key(search(), 'Enter')
    button('Вибрати все').click()
    await flush()
    expect(of('update')).toEqual([])

    await mounted!.update({ loading: false, options: [CITIES[1]!] })
    await flush()
    option('Львів').click()
    await flush()
    type(search(), 'оде')
    await mounted!.update({ options: [CITIES[2]!] })
    await flush()
    expect(labels()).toEqual(['Одеса'])
    expect(triggerText()).toBe('Львів')
    expect(document.body.textContent).toContain('Обрано: 1')
    option('Одеса').click()
    await flush()
    expect(mounted!.props.modelValue).toEqual(['lviv', 'odesa'])
    expect(triggerText()).toBe('Львів, Одеса')

    // Нове відкриття — порожній пошук, і сервер про це знає.
    key(search(), 'Escape')
    await flush()
    trigger().click()
    await flush()
    expect(of('search')).toEqual([['льв'], ['оде'], ['']])
  })

  it('поле пошуку не зникає з-під пальців, коли знайшлося кілька рядків', async () => {
    await mount(UiMultiSelect, { modelValue: [], options: MANY })
    trigger().click()
    await flush()
    type(search(), 'місто')
    await mounted!.update({ options: MANY.slice(0, 2) })
    await flush()
    expect(search()).toBeTruthy()
  })

  it('Escape закриває список, а не модалку навколо, хоч би де стояв фокус', async () => {
    const state = reactive({ open: true })
    mounted = await mountComponent({
      render: () =>
        h(
          UiModal,
          { modelValue: state.open, title: 'Форма', 'onUpdate:modelValue': (value: boolean) => (state.open = value) },
          { default: () => h(UiMultiSelect, { modelValue: [], options: CITIES }) },
        ),
    })
    await flush()
    const field = document.querySelector<HTMLElement>('button[role="combobox"]')!
    for (const from of ['toolbar', 'body']) {
      field.click()
      await flush()
      expect(field.getAttribute('aria-expanded')).toBe('true')
      if (from === 'toolbar') button('Вибрати все').focus()
      else (document.activeElement as HTMLElement | null)?.blur()
      key(document.activeElement ?? document.body, 'Escape')
      await flush()
      expect(field.getAttribute('aria-expanded')).toBe('false')
      expect(state.open).toBe(true)
      expect(document.activeElement).toBe(field)
    }
    key(field, 'Escape')
    await flush()
    expect(state.open).toBe(false)
  })

  it('у поповері вибір його не закриває, а Escape згортає по одному шару', async () => {
    const state = reactive({ open: true, value: [] as (string | number)[] })
    mounted = await mountComponent({
      render: () =>
        h(
          UiPopover,
          { modelValue: state.open, 'onUpdate:modelValue': (value: boolean) => (state.open = value) },
          {
            trigger: () => h('button', 'Фільтри'),
            default: () =>
              h(UiMultiSelect, {
                modelValue: state.value,
                options: CITIES,
                'onUpdate:modelValue': (value: (string | number)[]) => (state.value = value),
              }),
          },
        ),
    })
    await flush()
    const field = document.querySelector<HTMLElement>('button[role="combobox"]')!
    field.click()
    await flush()
    press(option('Львів'))
    option('Львів').click()
    await flush()
    expect(state).toEqual({ open: true, value: ['lviv'] })
    expect(field.getAttribute('aria-expanded')).toBe('true')

    key(document.activeElement!, 'Escape')
    await flush()
    expect([state.open, field.getAttribute('aria-expanded')]).toEqual([true, 'false'])
    key(document.activeElement!, 'Escape')
    await flush()
    expect(state.open).toBe(false)
  })

  it('вибір посунув поле — панель іде за ним', async () => {
    await mount(UiMultiSelect, { modelValue: [], options: CITIES })
    let top = 100
    vi.spyOn(trigger(), 'getBoundingClientRect').mockImplementation(
      () => ({ top, bottom: top + 36, left: 20, right: 220, width: 200, height: 36, x: 20, y: top }) as DOMRect,
    )
    trigger().click()
    await flush()
    const panel = () => listbox()!.parentElement!.style.top
    const before = panel()
    top = 140
    option('Київ').click()
    await flush()
    expect(Number.parseFloat(panel()) - Number.parseFloat(before)).toBe(40)
  })

  it('options змінилися з відкритим списком — aria-activedescendant не вказує в порожнечу', async () => {
    await mount(UiMultiSelect, { modelValue: [], options: [], searchable: false })
    trigger().focus()
    key(trigger(), 'ArrowDown')
    await flush()
    expect(activeLabel(trigger())).toBeNull()
    await mounted!.update({ options: CITIES })
    await flush()
    expect(activeLabel(trigger())).toBe('Київ')
    key(trigger(), 'ArrowUp')
    await flush()
    expect(activeLabel(trigger())).toBe('Одеса')
    await mounted!.update({ options: CITIES.slice(0, 2) })
    await flush()
    expect(activeLabel(trigger())).toBe('Київ')
  })

  it('курсор, що стоїть, підсвітку не перехоплює', async () => {
    await mount(UiMultiSelect, { modelValue: [], options: CITIES })
    trigger().click()
    await flush()
    move(option('Одеса'), 10, 10)
    await flush()
    expect(activeLabel(trigger())).toBe('Київ')
    move(option('Одеса'), 10, 12)
    await flush()
    expect(activeLabel(trigger())).toBe('Одеса')
  })

  it('sheet: з клавіатури фокус одразу в пошуку, а його Enter перемикає лише підсвічене стрілками', async () => {
    narrow = true
    const { of } = await mount(UiMultiSelect, { modelValue: [], options: MANY })
    trigger().focus()
    key(trigger(), 'Enter')
    await flush()
    const input = document.querySelector<HTMLInputElement>('[data-sheet-search]')!
    expect(document.activeElement).toBe(input)
    key(input, 'ArrowDown')
    await flush()
    key(input, 'Enter')
    await flush()
    expect(of('update')).toEqual([[['c1']]])

    button('Готово').click()
    await flush()
    trigger().click()
    await flush()
    key(document.querySelector('[data-sheet-search]')!, 'Enter')
    await flush()
    expect(of('update')).toHaveLength(1)
  })

  it('відкриття кліком дає фокус тригеру — у Safari кнопка його від кліку не отримує', async () => {
    await mount(UiMultiSelect, { modelValue: [], options: CITIES })
    trigger().click()
    await flush()
    expect(document.activeElement).toBe(trigger())
  })

  it('«Вибрати все» й «Зняти все» підписані текстом, а клік по них не забирає фокус', async () => {
    await mount(UiMultiSelect, { modelValue: [], options: CITIES })
    trigger().click()
    await flush()
    const bar = button('Вибрати все').parentElement!
    expect([...bar.querySelectorAll('button')].map((el) => el.textContent!.trim())).toEqual(['Вибрати все', 'Зняти все'])
    expect(mousedown(bar).defaultPrevented).toBe(true)
  })

  it('поле вимкнули з відкритим списком — список закривається', async () => {
    await mount(UiMultiSelect, { modelValue: [], options: CITIES })
    trigger().click()
    await flush()
    await mounted!.update({ disabled: true })
    await flush()
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
  })

  it('Enter, що завершує набір через IME, пункту не перемикає', async () => {
    const { of } = await mount(UiMultiSelect, { modelValue: [], options: MANY })
    trigger().click()
    await flush()
    key(search(), 'Enter', { isComposing: true })
    await flush()
    expect(of('update')).toEqual([])
  })
})

describe('форма: disabled, required і назва списку', () => {
  const FIELDS: [string, Component, Record<string, unknown>][] = [
    ['UiSelect', UiSelect, { modelValue: 'kyiv', options: CITIES }],
    ['UiCombobox', UiCombobox, { modelValue: 'kyiv', options: CITIES }],
    ['UiMultiSelect', UiMultiSelect, { modelValue: ['kyiv'], options: CITIES }],
    ['UiTagInput', UiTagInput, { modelValue: ['kyiv'], suggestions: SUGGESTIONS }],
  ]

  it.each(FIELDS)('%s: вимкнене поле нічого не віддає формі', async (_name, component, props) => {
    await mount(component, { ...props, name: 'city' })
    const form = inForm()
    expect(new FormData(form).getAll('city')).toEqual(['kyiv'])
    await mounted!.update({ disabled: true })
    expect(new FormData(form).getAll('city')).toEqual([])
  })

  it.each(FIELDS)('%s: required без вибору не пускає форму, а вимкнене поле їй не заважає', async (_name, component, props) => {
    const empty = Array.isArray(props.modelValue) ? [] : null
    await mount(component, { ...props, modelValue: empty, required: true })
    const form = inForm()
    expect(form.checkValidity()).toBe(false)
    await mounted!.update({ disabled: true })
    expect(form.checkValidity()).toBe(true)
    await mounted!.update({ disabled: false, modelValue: props.modelValue })
    expect(form.checkValidity()).toBe(true)
  })

  it.each(FIELDS.slice(0, 2))('%s: недописаний запит — ще не вибір', async (_name, component, props) => {
    await mount(component, { ...props, modelValue: null, required: true })
    const form = inForm()
    type(field(), 'Ки')
    await flush()
    expect(form.checkValidity()).toBe(false)
  })

  it('UiSelect без фільтра: readonly-поле браузер не перевіряє, а форма — мусить', async () => {
    await mount(UiSelect, { modelValue: null, options: CITIES, required: true, filterable: false })
    expect(inForm().checkValidity()).toBe(false)
  })

  it.each(FIELDS)('%s: випадайка має назву для скрінрідера', async (_name, component, props) => {
    await mount(component, { ...props, label: 'Місто' })
    const control = host().querySelector<HTMLElement>('[role="combobox"]')!
    control.focus()
    if (control instanceof HTMLInputElement) control.dispatchEvent(new FocusEvent('focus'))
    if (!listbox()) key(control, 'ArrowDown')
    await flush()
    expect(listbox()!.getAttribute('aria-label')).toBe('Місто')
  })
})

describe('UiTagInput', () => {
  const removeButtons = () => [...host().querySelectorAll<HTMLButtonElement>('li button')]
  async function openTags(props: Record<string, unknown> = {}) {
    const result = await mount(UiTagInput, { modelValue: [], ...props })
    field().focus()
    field().dispatchEvent(new FocusEvent('focus'))
    await flush()
    return result
  }
  const tags = () => mounted!.props.modelValue

  it('Enter додає набране, а не першу підказку', async () => {
    const { of } = await openTags({ suggestions: SUGGESTIONS })
    expect(field().hasAttribute('aria-activedescendant')).toBe(false)
    key(field(), 'Enter')
    await flush()
    expect(of('update')).toEqual([])
    type(field(), 'роздріб')
    await flush()
    key(field(), 'Enter')
    await flush()
    expect(tags()).toEqual(['роздріб'])
  })

  it('підказку обирають стрілками — підсвічений рядок має бути видимим', async () => {
    const scrolled: string[] = []
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: HTMLElement) {
      scrolled.push(this.textContent!.trim())
    })
    await openTags({ suggestions: SUGGESTIONS })
    key(field(), 'ArrowDown')
    key(field(), 'ArrowDown')
    await flush()
    expect(activeLabel(field())).toBe('Роздрібна торгівля')
    expect(scrolled.at(-1)).toBe('Роздрібна торгівля')
    key(field(), 'Enter')
    await flush()
    expect(tags()).toEqual(['Роздрібна торгівля'])
    // Обрана підказка зі списку зникла — вказувати вже нема на що.
    expect(field().hasAttribute('aria-activedescendant')).toBe(false)
  })

  it('підказка, що з’явилася під нерухомим курсором, ще не обрана', async () => {
    await openTags({ suggestions: SUGGESTIONS })
    move(option('Логістика'), 10, 10)
    await flush()
    expect(field().hasAttribute('aria-activedescendant')).toBe(false)
    move(option('Логістика'), 11, 10)
    await flush()
    expect(activeLabel(field())).toBe('Логістика')
  })

  it('поле виросло — панель переставляється в наступному кадрі, а не всередині ResizeObserver', async () => {
    const observed: { target: Element; run: () => void }[] = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly callback: () => void) {}
        observe(target: Element) {
          observed.push({ target, run: this.callback })
        }
        disconnect() {}
      },
    )
    try {
      await openTags({ suggestions: SUGGESTIONS })
      const shell = field().parentElement!
      let height = 40
      vi.spyOn(shell, 'getBoundingClientRect').mockImplementation(
        () => ({ top: 100, bottom: 100 + height, left: 20, right: 320, width: 300, height, x: 20, y: 100 }) as DOMRect,
      )
      const growth = observed.filter(({ target }) => target === shell)
      expect(growth).toHaveLength(1)
      for (const { run } of growth) run()
      await new Promise((resolve) => requestAnimationFrame(resolve))
      await flush()
      const before = listbox()!.style.top
      height = 80
      for (const { run } of growth) run()
      await flush()
      expect(listbox()!.style.top).toBe(before)
      await new Promise((resolve) => requestAnimationFrame(resolve))
      await flush()
      expect(Number.parseFloat(listbox()!.style.top) - Number.parseFloat(before)).toBe(40)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('ArrowUp з поля веде на останню підказку', async () => {
    await openTags({ suggestions: SUGGESTIONS })
    key(field(), 'ArrowUp')
    await flush()
    expect(activeLabel(field())).toBe('Виробництво')
  })

  it('набране, що дорівнює підказці, додається в її написанні — Enter, комою і вставкою', async () => {
    await openTags({ suggestions: [...SUGGESTIONS, 'Кам’янець'] })
    type(field(), ' логістика ')
    await flush()
    key(field(), 'Enter')
    await flush()
    type(field(), 'виробництво,')
    await flush()
    paste(field(), "КАМ'ЯНЕЦЬ; логістика")
    await flush()
    expect(tags()).toEqual(['Логістика', 'Виробництво', 'Кам’янець'])
  })

  it('клік обирає підказку будь-яким способом, а права кнопка — ні', async () => {
    await openTags({ suggestions: SUGGESTIONS })
    mousedown(option('Логістика'), { button: 2 })
    await flush()
    expect(tags()).toEqual([])
    option('Логістика').click()
    await flush()
    expect(tags()).toEqual(['Логістика'])
  })

  it('вставка стає туди, де каретка, а рядки й табуляції — теж роздільники', async () => {
    await openTags()
    type(field(), 'клі')
    field().setSelectionRange(3, 3)
    paste(field(), 'єнт, партнер')
    await flush()
    expect(tags()).toEqual(['клієнт', 'партнер'])
    expect(field().value).toBe('')
    paste(field(), 'vip\nопт\tроздріб')
    await flush()
    expect(tags()).toEqual(['клієнт', 'партнер', 'vip', 'опт', 'роздріб'])
  })

  it('затиснутий Backspace стирає текст, а міток не чіпає', async () => {
    await openTags({ modelValue: ['a', 'b', 'c'] })
    for (let i = 0; i < 6; i++) {
      key(field(), 'Backspace', { repeat: i > 0 })
      await flush()
    }
    expect(tags()).toEqual(['a', 'b', 'c'])
    key(field(), 'Backspace')
    await flush()
    expect(tags()).toEqual(['a', 'b'])
  })

  it('без підказок Escape не губиться — модалка навколо закривається з першого', async () => {
    await openTags()
    const seen = vi.fn()
    document.addEventListener('keydown', seen)
    key(field(), 'Escape')
    document.removeEventListener('keydown', seen)
    expect(seen).toHaveBeenCalledOnce()
  })

  it('reject(max) називає мітку, що не вмістилася, а не останню у вставці', async () => {
    const { of } = await openTags({ max: 2 })
    paste(field(), 'a, b, c, d')
    await flush()
    expect(tags()).toEqual(['a', 'b'])
    expect(of('reject')).toEqual([['c', 'max']])
  })

  it('кома в кінці вставки — не ще одна мітка понад межу', async () => {
    const { of } = await openTags({ max: 2 })
    paste(field(), 'a, b,')
    await flush()
    expect(tags()).toEqual(['a', 'b'])
    expect(of('reject')).toEqual([])
  })

  it('задовга мітка лишається в полі — її скорочують, а не набирають знову', async () => {
    const { of } = await openTags({ maxLength: 6 })
    type(field(), 'задовга мітка')
    await flush()
    key(field(), 'Enter')
    await flush()
    expect(field().value).toBe('задовга мітка')
    expect(of('reject')).toEqual([['задовга мітка', 'length']])

    type(field(), 'надто довга,')
    await flush()
    expect(field().value).toBe('надто довга')
    type(field(), 'надто довга, vip,')
    await flush()
    expect(tags()).toEqual(['vip'])
    expect(field().value).toBe('надто довга')

    type(field(), '')
    paste(field(), 'опт; завеликий текст; роздрібний')
    await flush()
    expect(tags()).toEqual(['vip', 'опт'])
    expect(field().value).toBe('завеликий текст, роздрібний')

    // Скорочення по літері не додає мітку зарано й не відхиляє щоразу знову.
    const rejected = of('reject').length
    for (const text of ['завеликий, роздрібний', 'завели, роздрібний']) {
      type(field(), text)
      await flush()
    }
    expect(tags()).toEqual(['vip', 'опт'])
    expect(of('reject')).toHaveLength(rejected)
    key(field(), 'Enter')
    await flush()
    expect(tags()).toEqual(['vip', 'опт', 'завели'])
    expect(field().value).toBe('роздрібний')
  })

  it('null замість масиву — порожній список, а не помилка', async () => {
    await openTags({ modelValue: null, name: 'tags' })
    type(field(), 'vip')
    await flush()
    key(field(), 'Enter')
    await flush()
    expect(tags()).toEqual(['vip'])
  })

  it('видалення мітки з клавіатури лишає фокус поруч, а не в <body>', async () => {
    await openTags({ modelValue: ['a', 'b', 'c'] })
    removeButtons()[1]!.focus()
    removeButtons()[1]!.click()
    await flush()
    expect(document.activeElement).toBe(removeButtons()[1])
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Видалити c')
    removeButtons()[1]!.click()
    await flush()
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Видалити a')
    removeButtons()[0]!.click()
    await flush()
    expect(document.activeElement).toBe(field())
  })

  it('Enter, що завершує набір через IME, мітки не додає', async () => {
    const { of } = await openTags()
    type(field(), 'にほん')
    await flush()
    key(field(), 'Enter', { isComposing: true })
    await flush()
    expect(of('update')).toEqual([])
  })

  it('довга мітка обрізається й має повний текст у title', async () => {
    const long = 'Постачальник пакувальних матеріалів для холодильного складу'
    await openTags({ modelValue: [long] })
    const text = host().querySelector<HTMLElement>(`li [title="${long}"]`)!
    expect(text.className).toContain('truncate')
    expect(text.parentElement!.className).toContain('max-w-full')
  })

  it('поле не вимагає власного рядка, доки набраному тексту не тісно', async () => {
    await openTags({ modelValue: ['a'] })
    expect(field().className).toContain('min-w-20')
    expect(field().style.minWidth).toBe('')
    type(field(), 'довгий текст мітки')
    await flush()
    expect(field().getAttribute('style')).toContain('19ch')
  })
})

describe('UiCommandPalette', () => {
  const COMMANDS = [
    { id: 'open', label: 'Відкрити' },
    { id: 'copy', label: 'Копіювати' },
    { id: 'delete', label: 'Видалити' },
  ]
  const input = () => document.querySelector<HTMLInputElement>('input[role="combobox"]')!
  const palette = (props: Record<string, unknown> = {}) =>
    mount(UiCommandPalette, {
      modelValue: true,
      hotkey: false,
      groups: [{ id: 'g', label: 'Дії', items: COMMANDS }],
      ...props,
    })

  it('groups оновилися з відкритою палітрою — Enter виконує підсвічену команду', async () => {
    const { of } = await palette()
    key(input(), 'ArrowDown')
    key(input(), 'ArrowDown')
    await flush()
    expect(activeLabel(input())).toBe('Видалити')
    await mounted!.update({
      groups: [{ id: 'g', label: 'Дії', items: [{ id: 'new', label: 'Створити' }, ...COMMANDS.map((item) => ({ ...item }))] }],
    })
    await flush()
    expect(activeLabel(input())).toBe('Видалити')
    key(input(), 'Enter')
    expect(of('select')).toEqual([[{ groupId: 'g', item: 'delete' }]])
  })

  it('новий запит знову підсвічує перший рядок', async () => {
    await palette()
    key(input(), 'ArrowDown')
    key(input(), 'ArrowDown')
    await flush()
    type(input(), 'и')
    await flush()
    expect(activeLabel(input())).toBe('Відкрити')
  })

  it('пошук не чутливий до пробілу в кінці й виду апострофа', async () => {
    await palette({ groups: [{ id: 'g', items: [{ id: 'p', label: 'Кам’янець' }, ...COMMANDS] }] })
    type(input(), "кам'ян ")
    await flush()
    expect(labels()).toEqual(['Кам’янець'])
  })

  it('serverSearch показує те, що знайшов сервер: збіг міг бути не в назві', async () => {
    await palette({
      serverSearch: true,
      groups: [],
      onSearch: (query: string) => {
        mounted!.props.groups = query ? [{ id: 'clients', items: [{ id: 'c1', label: 'Іван Петренко' }] }] : []
      },
    })
    type(input(), '0501234567')
    await flush()
    expect(labels()).toEqual(['Іван Петренко'])
  })

  it('клік по заголовку групи не забирає фокус із пошуку, а в полі працює як звичайно', async () => {
    await palette()
    const heading = [...document.querySelectorAll('[role="presentation"]')].find((el) => el.textContent!.includes('Дії'))!
    expect(mousedown(heading).defaultPrevented).toBe(true)
    expect(mousedown(input()).defaultPrevented).toBe(false)
  })

  it('курсор, під яким відкрилася палітра, команди не обирає', async () => {
    await palette()
    move(option('Видалити'), 40, 40)
    await flush()
    expect(activeLabel(input())).toBe('Відкрити')
    move(option('Видалити'), 40, 41)
    await flush()
    expect(activeLabel(input())).toBe('Видалити')
  })

  it('Enter, що завершує набір через IME, команди не виконує', async () => {
    const { of } = await palette()
    key(input(), 'Enter', { isComposing: true })
    await flush()
    expect(of('select')).toEqual([])
  })

  it('список результатів має назву', async () => {
    await palette()
    expect(listbox()!.getAttribute('aria-label')).toBe('Результати пошуку')
  })
})

describe('<KeepAlive> ховає сторінку', () => {
  /** Дві сторінки: перша з полем, друга порожня; `page` перемикає їх. */
  async function pages(component: Component, props: Record<string, unknown>) {
    const page = ref('field')
    const Field = { render: () => h(component, props) }
    const Other = { render: () => h('p', 'Інша сторінка') }
    mounted = await mountComponent({
      render: () => h(KeepAlive, null, { default: () => h(page.value === 'field' ? Field : Other) }),
    })
    await flush()
    return page
  }

  it.each([
    ['UiSelect', UiSelect, { options: CITIES }],
    ['UiCombobox', UiCombobox, { options: CITIES }],
    ['UiMultiSelect', UiMultiSelect, { modelValue: [], options: CITIES }],
    ['UiTagInput', UiTagInput, { modelValue: [], suggestions: SUGGESTIONS }],
  ] as [string, Component, Record<string, unknown>][])(
    '%s: відкритий список не лишається поверх наступної сторінки і не чекає на повернення',
    async (_name, component, props) => {
      const page = await pages(component, props)
      const control = host().querySelector<HTMLElement>('[role="combobox"]')!
      control.focus()
      if (control instanceof HTMLInputElement) control.dispatchEvent(new FocusEvent('focus'))
      if (!listbox()) key(control, 'ArrowDown')
      await flush()
      expect(listbox()).toBeTruthy()

      page.value = 'other'
      await flush()
      expect(listbox()).toBeNull()

      page.value = 'field'
      await flush()
      expect(host().querySelector('[role="combobox"]')!.getAttribute('aria-expanded')).toBe('false')
    },
  )

  it('палітра схованої сторінки закривається, відпускає прокрутку й не ловить ⌘K', async () => {
    const state = reactive({ open: true })
    const page = await pages(
      { render: () => h(UiCommandPalette, { modelValue: state.open, groups: [], 'onUpdate:modelValue': (value: boolean) => (state.open = value) }) },
      {},
    )
    expect(document.querySelector('[role="dialog"]')).toBeTruthy()

    page.value = 'other'
    await flush()
    expect(state.open).toBe(false)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.documentElement.style.overflow + document.body.style.overflow).toBe('')

    key(document.body, 'k', { metaKey: true })
    await flush()
    expect(state.open).toBe(false)

    page.value = 'field'
    await flush()
    key(document.body, 'k', { metaKey: true })
    await flush()
    expect(state.open).toBe(true)
  })
})
