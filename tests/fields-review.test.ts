import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Component } from 'vue'
import { h, nextTick } from 'vue'
import UiCalendar from '~/components/ui/UiCalendar.vue'
import UiCheckbox from '~/components/ui/UiCheckbox.vue'
import UiDatePicker from '~/components/ui/UiDatePicker.vue'
import UiDateRangePicker from '~/components/ui/UiDateRangePicker.vue'
import UiFileUpload from '~/components/ui/UiFileUpload.vue'
import UiInlineEdit from '~/components/ui/UiInlineEdit.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiInputOtp from '~/components/ui/UiInputOtp.vue'
import UiNumberInput from '~/components/ui/UiNumberInput.vue'
import UiRadioGroup from '~/components/ui/UiRadioGroup.vue'
import UiRating from '~/components/ui/UiRating.vue'
import UiSlider from '~/components/ui/UiSlider.vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import UiToggleGroup from '~/components/ui/UiToggleGroup.vue'
import { toDateKey } from '~/utils/calendar'
import { isFileAccepted } from '~/utils/fileUpload'
import { mountComponent } from './helpers/mountComponent'

/*
 * Регресійні тести другого огляду полів форми. Кожен відтворює конкретний
 * баг і мусить падати на старому коді. Чого happy-dom чесно не покаже —
 * розкладку, дотик, Tab у Safari, — перевірено в браузерах.
 */

let mounted: Awaited<ReturnType<typeof mountComponent>> | null = null

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView ??= () => undefined
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const host = () => mounted!.host
const input = () => host().querySelector('input')!
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const $$ = <T extends HTMLElement = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)]

async function settle() {
  await nextTick()
  await nextTick()
}

/** Батько, який приймає кожне оновлення, як `v-model`. */
async function mountModel(component: Parameters<typeof mountComponent>[0], props: Record<string, unknown>) {
  const updates: unknown[] = []
  mounted = await mountComponent(component, {
    ...props,
    'onUpdate:modelValue': (value: unknown) => {
      updates.push(value)
      mounted!.props.modelValue = value
    },
  })
  return updates
}

const type = (field: HTMLInputElement, value: string) => {
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
const key = (target: Element, name: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}
const focus = (field: HTMLElement) => field.dispatchEvent(new FocusEvent('focus'))
const blur = (field: HTMLElement) => field.dispatchEvent(new FocusEvent('blur'))
const pointer = (target: Element, name: string, init: PointerEventInit = {}) =>
  target.dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, button: 0, ...init }))
/** Подія з даними, яких конструктор у happy-dom не приймає. */
const eventWith = (name: string, data: Record<string, unknown>) =>
  Object.assign(new Event(name, { bubbles: true, cancelable: true }), data)

describe('UiInput', () => {
  it('type="number": «1.0» на шляху до «1.05» не стає одиницею', async () => {
    const updates = await mountModel(UiInput, { modelValue: null, type: 'number' })
    type(input(), '1.0')
    await nextTick()
    expect(updates.at(-1)).toBe(1)
    expect(input().value).toBe('1.0')

    await mounted!.update({ modelValue: 2.5 })
    expect(input().value).toBe('2.5')
  })

  it('з clearable ховає рідний хрестик пошуку — інакше їх два', async () => {
    mounted = await mountComponent(UiInput, { modelValue: 'кава', type: 'search', clearable: true })
    expect(input().className).toContain('[&::-webkit-search-cancel-button]:hidden')
  })
})

describe('UiNumberInput', () => {
  const stepper = (name: 'Збільшити' | 'Зменшити') => $<HTMLButtonElement>(`[aria-label="${name}"]`)

  it('прохід фокусом не переписує модель округленим числом', async () => {
    const updates = await mountModel(UiNumberInput, { modelValue: 99.95 })
    focus(input())
    await nextTick()
    blur(input())
    await nextTick()
    expect(updates).toEqual([])
  })

  it('change приходить раз — на виході, і лише коли значення інше', async () => {
    const changes: unknown[] = []
    await mountModel(UiNumberInput, { modelValue: 1, onChange: (value: unknown) => changes.push(value) })
    focus(input())
    type(input(), '4')
    type(input(), '42')
    await nextTick()
    expect(changes).toEqual([])
    blur(input())
    await nextTick()
    expect(changes).toEqual([42])

    focus(input())
    type(input(), '4')
    type(input(), '42')
    blur(input())
    await nextTick()
    expect(changes).toEqual([42])
  })

  it('значення, скинуте ззовні під фокусом, видно одразу і blur його не повертає', async () => {
    const updates = await mountModel(UiNumberInput, { modelValue: 7 })
    focus(input())
    await nextTick()
    await mounted!.update({ modelValue: null })
    expect(input().value).toBe('')
    blur(input())
    await nextTick()
    expect(updates).toEqual([])
  })

  it.each(['1200г', '-', '1,234.56'])('«%s» — не число: модель не міняється, blur повертає останнє правильне', async (text) => {
    const updates = await mountModel(UiNumberInput, { modelValue: 777 })
    focus(input())
    type(input(), text)
    await nextTick()
    blur(input())
    await settle()
    expect(updates).toEqual([])
    expect(input().value).toBe('777')
  })

  it('крок робить click: прокрутка пальцем і права кнопка числа не міняють', async () => {
    const updates = await mountModel(UiNumberInput, { modelValue: 5 })
    const plus = stepper('Збільшити')
    pointer(plus, 'pointerdown', { pointerType: 'touch' })
    pointer(plus, 'pointercancel', { pointerType: 'touch' })
    pointer(plus, 'pointerdown', { button: 2 })
    pointer(plus, 'pointerup', { button: 2 })
    await nextTick()
    expect(updates).toEqual([])

    pointer(plus, 'pointerdown')
    pointer(plus, 'pointerup')
    plus.click()
    await nextTick()
    expect(updates).toEqual([6])
  })

  it('утримання повторює крок, а change дає один — на відпусканні', async () => {
    vi.useFakeTimers()
    const changes: unknown[] = []
    const updates = await mountModel(UiNumberInput, { modelValue: 0, onChange: (value: unknown) => changes.push(value) })
    const plus = stepper('Збільшити')
    pointer(plus, 'pointerdown')
    for (let i = 0; i < 12; i++) {
      vi.advanceTimersByTime(60)
      await nextTick()
    }
    expect(updates.length).toBeGreaterThan(2)
    expect(changes).toEqual([])
    pointer(plus, 'pointerup')
    plus.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    await nextTick()
    expect(changes).toEqual([updates.at(-1)])
    expect(changes).toEqual([updates.length])
  })

  it('типова точність — з кроку, а зміна precision перемальовує поле', async () => {
    const updates = await mountModel(UiNumberInput, { modelValue: 1, step: 0.5 })
    stepper('Збільшити').click()
    await nextTick()
    expect(updates).toEqual([1.5])
    expect(input().value).toBe('1,5')
    await mounted!.update({ precision: 3 })
    expect(input().value).toBe('1,500')
  })

  it('Shift+Home виділяє текст, а не стрибає до межі', async () => {
    const updates = await mountModel(UiNumberInput, { modelValue: 5, min: 0, max: 10 })
    expect(key(input(), 'Home', { shiftKey: true }).defaultPrevented).toBe(false)
    expect(updates).toEqual([])
  })

  it('у форму йде число, а не його запис', async () => {
    mounted = await mountComponent(UiNumberInput, { modelValue: 14762.5, precision: 2, name: 'price' })
    const named = $$<HTMLInputElement>('[name="price"]')
    expect(named).toHaveLength(1)
    expect(named[0]!.value).toBe('14762.5')
    await mounted.update({ disabled: true })
    expect(named[0]!.disabled).toBe(true)
  })

  it('показує те, що лишив батько, а не те, що просили', async () => {
    mounted = await mountComponent(UiNumberInput, { modelValue: 5 })
    focus(input())
    key(input(), 'ArrowUp')
    await settle()
    expect(input().value).toBe('5')
    expect(input().getAttribute('aria-valuenow')).toBe('5')
  })
})

describe('UiInlineEdit', () => {
  async function edit() {
    host().querySelector('button')!.click()
    await nextTick()
    return input()
  }

  it('draft приходить на кожному вводі — на ньому знімають помилку', async () => {
    const drafts: unknown[] = []
    mounted = await mountComponent(UiInlineEdit, {
      modelValue: 5, type: 'number', onDraft: (value: unknown) => drafts.push(value),
    })
    const field = await edit()
    type(field, '56')
    type(field, '')
    expect(drafts).toEqual([56, null])
  })

  it('відмова після save відкриває поле знову — з відхиленим значенням', async () => {
    const log: string[] = []
    await mountModel(UiInlineEdit, {
      modelValue: 'Старе',
      onEdit: () => log.push('edit'),
      onSave: (value: unknown) => log.push(`save ${value}`),
    })
    type(await edit(), 'Зайняте')
    key(input(), 'Enter')
    await settle()
    expect(host().querySelector('input')).toBeNull()

    await mounted!.update({ error: 'Така назва вже є', modelValue: 'Старе' })
    await settle()
    expect(input().value).toBe('Зайняте')
    expect(host().querySelector('[role="alert"]')?.textContent).toBe('Така назва вже є')
    expect(document.activeElement).toBe(input())

    // Повтор того самого значення — теж збереження: сервер міг ожити.
    await mounted!.update({ error: undefined })
    key(input(), 'Enter')
    expect(log).toEqual(['edit', 'save Зайняте', 'save Зайняте'])
  })

  it('описка в числі не зберігається як порожнє значення', async () => {
    const updates = await mountModel(UiInlineEdit, { modelValue: 1284, type: 'number' })
    const field = await edit()
    // Для «1284-» браузер віддає '' і badInput.
    Object.defineProperty(field, 'validity', { value: { badInput: true } })
    type(field, '')
    key(field, 'Enter')
    await nextTick()
    expect(updates).toEqual([])
    expect(host().querySelector('input')).toBe(field)
  })

  it('blur без правки не записує старий текст поверх оновленого ззовні', async () => {
    const updates = await mountModel(UiInlineEdit, { modelValue: 'Старе' })
    const field = await edit()
    await mounted!.update({ modelValue: 'Нове з сервера' })
    blur(field)
    await nextTick()
    expect(updates).toEqual([])
  })

  it('disabled не відкриває поля', async () => {
    mounted = await mountComponent(UiInlineEdit, { modelValue: 'А', disabled: true })
    const button = host().querySelector('button')!
    expect(button.disabled).toBe(true)
    button.click()
    await nextTick()
    expect(host().querySelector('input')).toBeNull()
  })
})

describe('UiInputOtp', () => {
  const paste = (text: string) => {
    const event = eventWith('paste', { clipboardData: { getData: () => text } })
    input().dispatchEvent(event)
    return event
  }

  it('повний код зі вставки замінює старий', async () => {
    const codes: unknown[] = []
    const updates = await mountModel(UiInputOtp, { modelValue: '111111', onComplete: (code: unknown) => codes.push(code) })
    expect(paste('222-222').defaultPrevented).toBe(true)
    await nextTick()
    expect(updates).toEqual(['222222'])
    expect(codes).toEqual(['222222'])
  })

  it('complete не повторюється для того самого коду', async () => {
    const codes: unknown[] = []
    await mountModel(UiInputOtp, { modelValue: '111111', onComplete: (code: unknown) => codes.push(code) })
    type(input(), '1111115')
    await nextTick()
    expect(codes).toEqual([])
    expect(input().value).toBe('111111')
  })

  it('клік по першій комірці ставить каретку за останню цифру', async () => {
    mounted = await mountComponent(UiInputOtp, { modelValue: '123' })
    input().focus()
    input().setSelectionRange(1, 1)
    input().click()
    expect([input().selectionStart, input().selectionEnd]).toEqual([3, 3])
  })
})

describe('відмова батька', () => {
  const OPTIONS = [{ value: 'a', label: 'А' }, { value: 'b', label: 'Б' }]

  it('UiRadioGroup лишає позначеним те, що в моделі, і дає вибрати ще раз', async () => {
    const asked: unknown[] = []
    mounted = await mountComponent(UiRadioGroup, {
      modelValue: 'a', options: OPTIONS, label: 'Тариф', onChange: (value: unknown) => asked.push(value),
    })
    const radios = [...host().querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    for (let i = 0; i < 2; i++) {
      radios[1]!.click()
      await settle()
      expect(radios.map((radio) => radio.checked)).toEqual([true, false])
    }
    expect(asked).toEqual(['b', 'b'])
  })

  it('UiRating дає поставити ту саму оцінку ще раз', async () => {
    const asked: unknown[] = []
    mounted = await mountComponent(UiRating, { modelValue: 2, label: 'Оцінка', onChange: (value: unknown) => asked.push(value) })
    const stars = [...host().querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    for (let i = 0; i < 2; i++) {
      stars[3]!.click()
      await settle()
      expect(stars.findIndex((star) => star.checked)).toBe(1)
    }
    expect(asked).toEqual([4, 4])
  })

  it('UiSlider повертає ручку до значення моделі', async () => {
    mounted = await mountComponent(UiSlider, { modelValue: 30, label: 'Гучність' })
    type(input(), '31')
    input().dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
    expect(input().value).toBe('30')
  })
})

describe('UiRadioGroup', () => {
  it('обраний вимкнений варіант — поза нативною групою: інакше Safari її перестрибує', async () => {
    mounted = await mountComponent(UiRadioGroup, {
      modelValue: 'old', required: true, name: 'plan', label: 'Тариф',
      options: [{ value: 'old', label: 'Старий', disabled: true }, { value: 'new', label: 'Новий' }],
    })
    const [old, next] = [...host().querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    expect([old!.name, next!.name]).toEqual(['', 'plan'])
    // Значення є, тож форма не має вважати групу незаповненою.
    expect(next!.required).toBe(false)
  })
})

describe('UiRating', () => {
  it('знята кліком оцінка гасить зірки, хоч курсор ще над ними', async () => {
    await mountModel(UiRating, { modelValue: 3, label: 'Оцінка', clearable: true })
    const label = host().querySelectorAll<HTMLLabelElement>('[role="radiogroup"] label')[2]!
    pointer(label, 'pointerenter', { pointerType: 'mouse' })
    label.dispatchEvent(new MouseEvent('mouseenter'))
    await nextTick()
    label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
    await settle()
    expect(mounted!.props.modelValue).toBeNull()
    expect(host().querySelectorAll('.text-rating')).toHaveLength(0)
  })
})

describe('UiSlider', () => {
  it('прокрутка сторінки, що почалася на смузі, повертає значення', async () => {
    const updates = await mountModel(UiSlider, { modelValue: 30, label: 'Гучність' })
    pointer(input(), 'pointerdown', { pointerType: 'touch' })
    type(input(), '81')
    await nextTick()
    pointer(input(), 'pointercancel', { pointerType: 'touch' })
    await nextTick()
    expect(updates).toEqual([81, 30])
    expect(input().value).toBe('30')
  })
})

describe('UiCalendar', () => {
  const AUGUST = new Date(2026, 7, 17)
  const caption = () => host().querySelector('[aria-live="polite"]')!
  const day = (label: string) => host().querySelector<HTMLButtonElement>(`button[aria-label*="${label}"]`)!
  const keys = (value: unknown) => (value as Date[]).map(toDateKey)

  it.each(['single', 'range'])('невалідна дата не валить сторінку (%s)', async (mode) => {
    const broken = new Date('зламана')
    mounted = await mountComponent(UiCalendar, {
      mode, modelValue: mode === 'range' ? [broken, AUGUST] : broken,
      month: broken, min: broken, max: broken, today: AUGUST,
    })
    expect(host().querySelectorAll('td button')).toHaveLength(42)
    expect(caption().textContent).toContain('серпень 2026')
  })

  it('слот day — усередині кнопки: клік і назва дня лишаються', async () => {
    const picked: Date[] = []
    mounted = await mountComponent(
      UiCalendar,
      { modelValue: null, today: AUGUST, 'onUpdate:modelValue': (value: Date) => picked.push(value) },
      { day: ({ date }: { date: Date }) => h('b', `${date.getDate()}₴`) },
    )
    expect(day('20 серпня').querySelector('b')?.textContent).toBe('20₴')
    day('20 серпня').querySelector('b')!.click()
    expect(keys(picked)).toEqual(['2026-08-20'])
  })

  it('зміна ззовні скасовує перший клік незавершеного діапазону', async () => {
    const updates = await mountModel(UiCalendar, {
      mode: 'range', today: AUGUST, modelValue: [new Date(2026, 7, 10), new Date(2026, 7, 12)],
    })
    day('5 серпня').click()
    await nextTick()
    await mounted!.update({ modelValue: null })
    day('20 серпня').click()
    await nextTick()
    expect(updates).toEqual([])
    day('25 серпня').click()
    expect(keys(updates[0])).toEqual(['2026-08-20', '2026-08-25'])
  })

  it('показує місяць значення, зміненого ззовні, а на власний вибір не гортає', async () => {
    await mountModel(UiCalendar, { modelValue: AUGUST, today: AUGUST })
    await mounted!.update({ modelValue: new Date(2026, 1, 3) })
    await nextTick()
    expect(caption().textContent).toContain('лютий 2026')

    day('5 березня').click()
    await settle()
    expect(caption().textContent).toContain('лютий 2026')
  })

  it('той самий month новим об\'єктом не скасовує гортання', async () => {
    mounted = await mountComponent(UiCalendar, { modelValue: null, month: new Date(2026, 7, 1), today: AUGUST })
    $<HTMLButtonElement>('[aria-label="Наступний місяць"]').click()
    await nextTick()
    await mounted.update({ month: new Date(2026, 7, 1) })
    expect(caption().textContent).toContain('вересень 2026')
  })

  it('min у майбутньому відкриває місяць, де є що обрати', async () => {
    mounted = await mountComponent(UiCalendar, { modelValue: null, today: AUGUST, min: new Date(2026, 10, 25) })
    expect(caption().textContent).toContain('листопад 2026')
  })

  it('номер тижня не відстає, коли тиждень починається з неділі', async () => {
    mounted = await mountComponent(UiCalendar, {
      modelValue: null, today: AUGUST, showWeekNumbers: true, weekStartsOn: 0,
    })
    // Понеділок, 17 серпня 2026 — 34-й тиждень ISO.
    expect(day('17 серпня').closest('tr')!.querySelector('th')?.textContent?.trim()).toBe('34')
  })

  it('у підписі місяця велика лише перша літера, а не «Р.»', async () => {
    mounted = await mountComponent(UiCalendar, { modelValue: null, today: AUGUST })
    expect(caption().classList.contains('capitalize')).toBe(false)
    expect(caption().classList.contains('first-letter:uppercase')).toBe(true)
  })
})

describe('UiDateRangePicker', () => {
  const TODAY = new Date(2026, 7, 17)
  const AUGUST = { start: new Date(2026, 7, 1), end: new Date(2026, 7, 17) }
  const panel = () => $('[role="dialog"]')
  const dayButton = (label: string) => $<HTMLButtonElement>(`[role="dialog"] button[aria-label*="${label}"]`)

  async function openPanel() {
    host().querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click()
    await settle()
  }

  it('панель власного тригера стоїть біля нього, а не внизу сторінки', async () => {
    mounted = await mountComponent(
      UiDateRangePicker,
      { modelValue: null, today: TODAY },
      { trigger: ({ toggle }: { toggle: () => void }) => h('button', { type: 'button', onClick: toggle }, 'Період') },
    )
    host().querySelector('button')!.click()
    await settle()
    expect(panel().style.top).not.toBe('')
    expect(panel().style.left).not.toBe('')
  })

  it('«Сьогодні» оновлюється з кожним відкриттям', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 7, 17, 23, 50))
    const updates = await mountModel(UiDateRangePicker, {
      modelValue: null, presets: [{ label: 'Сьогодні', range: (today: Date) => [today, today] }],
    })
    await openPanel()
    key(panel(), 'Escape')
    await settle()
    vi.setSystemTime(new Date(2026, 7, 18, 0, 10))
    await openPanel()
    expect(panel().querySelector('[aria-current="date"]')?.getAttribute('aria-label')).toContain('18 серпня')
    ;[...panel().querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Сьогодні')!.click()
    expect(toDateKey((updates[0] as typeof AUGUST).start)).toBe('2026-08-18')
  })

  it.each([
    ['видимий label', { label: 'Період звіту' }],
    ['aria-label', { 'aria-label': 'Період звіту' }],
  ])('назва тригера містить і дати (%s)', async (_, naming) => {
    mounted = await mountComponent(UiDateRangePicker, { modelValue: AUGUST, today: TODAY, ...naming })
    const trigger = host().querySelector('button[aria-haspopup="dialog"]')!
    const name = trigger.getAttribute('aria-labelledby')!.split(' ')
      .map((id) => host().querySelector(`[id="${id}"]`)!)
      .map((node) => node.getAttribute('aria-label') ?? node.textContent!.trim())
      .join(' ')
    expect(name).toBe('Період звіту 01.08.2026 – 17.08.2026')
  })

  it('required не пускає форму без періоду, а фокус веде на тригер', async () => {
    await mountModel(UiDateRangePicker, { modelValue: null, label: 'Період', required: true })
    const form = document.createElement('form')
    host().replaceWith(form)
    form.append(host())
    expect(form.checkValidity()).toBe(false)
    host().querySelector<HTMLInputElement>('input[required]')!.focus()
    expect(document.activeElement).toBe(host().querySelector('button[aria-haspopup="dialog"]'))

    await mounted!.update({ modelValue: { start: new Date(2026, 6, 1), end: new Date(2026, 6, 5) } })
    expect(form.checkValidity()).toBe(true)
    await mounted!.update({ modelValue: null, disabled: true })
    expect(form.checkValidity()).toBe(true)
  })

  it('з disabled значення у форму не йде', async () => {
    mounted = await mountComponent(UiDateRangePicker, { modelValue: AUGUST, today: TODAY, name: 'period', disabled: true })
    expect($<HTMLInputElement>('input[name="period"]').disabled).toBe(true)
  })

  it('невалідна дата — те саме, що її немає', async () => {
    mounted = await mountComponent(UiDateRangePicker, {
      modelValue: { start: new Date('зламана'), end: TODAY }, today: TODAY, name: 'period',
    })
    expect(host().textContent).toContain('Оберіть період')
    expect($<HTMLInputElement>('input[name="period"]').value).toBe('')
  })

  it('пресет з тим самим значенням скасовує перший клік', async () => {
    const updates = await mountModel(UiDateRangePicker, {
      modelValue: AUGUST, today: TODAY, autoClose: false,
      presets: [{ label: 'Серпень', range: () => [AUGUST.start, AUGUST.end] }],
    })
    await openPanel()
    dayButton('5 серпня').click()
    await nextTick()
    ;[...panel().querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Серпень')!.click()
    await settle()
    dayButton('20 серпня').click()
    await nextTick()
    expect(updates).toHaveLength(1)
  })
})

describe('UiFileUpload', () => {
  const zone = () => host().querySelector<HTMLElement>('[role="button"]')!
  const png = () => new File(['x'], 'photo.png', { type: 'image/png' })
  const drag = (target: Element, name: string, files: File[] = []) => {
    const event = eventWith(name, { dataTransfer: { files } })
    target.dispatchEvent(event)
    return event
  }

  it('label стоїть над зоною, а заклик у ній — окремий', async () => {
    mounted = await mountComponent(UiFileUpload, { label: 'Скан договору' })
    expect(host().textContent!.split('Скан договору')).toHaveLength(2)
    expect(zone().textContent).toContain('Перетягніть файл сюди')
    const name = zone().getAttribute('aria-labelledby')!.split(' ')
      .map((id) => host().querySelector(`[id="${id}"]`)!.textContent!.trim())
    expect(name).toEqual(['Скан договору', 'Перетягніть файл сюди'])

    await mounted.update({ label: undefined, multiple: true })
    expect(host().querySelector('label')).toBeNull()
    expect(host().querySelector('input')!.getAttribute('aria-label')).toBe('Перетягніть файли сюди')
    await mounted.update({ dropText: 'Киньте JSON' })
    expect(zone().textContent).toContain('Киньте JSON')
  })

  it('файл, кинутий на власну зону, не відкривається замість сторінки', async () => {
    const picked: string[] = []
    mounted = await mountComponent(
      UiFileUpload,
      { onSelect: (files: File[]) => picked.push(...files.map((file) => file.name)) },
      { default: ({ dragActive }: { dragActive: boolean }) => h('div', { id: 'own' }, dragActive ? 'Відпускайте' : 'Моя зона') },
    )
    const own = host().querySelector('#own')!
    drag(own, 'dragenter')
    await nextTick()
    expect(own.textContent).toBe('Відпускайте')
    expect(drag(own, 'dragover').defaultPrevented).toBe(true)
    expect(drag(own, 'drop', [png()]).defaultPrevented).toBe(true)
    expect(picked).toEqual(['photo.png'])
  })

  it('поки loading, нових файлів не бере', async () => {
    const picked: File[] = []
    mounted = await mountComponent(UiFileUpload, { loading: true, onSelect: (files: File[]) => picked.push(...files) })
    const open = vi.spyOn(input(), 'click')
    zone().click()
    expect(drag(zone(), 'drop', [png()]).defaultPrevented).toBe(true)
    expect(open).not.toHaveBeenCalled()
    expect(picked).toEqual([])
    expect(zone().getAttribute('aria-disabled')).toBe('true')
  })

  it('error="" не ховає власної помилки', async () => {
    mounted = await mountComponent(UiFileUpload, { error: '', accept: '.pdf' })
    drag(zone(), 'drop', [png()])
    await nextTick()
    expect(host().querySelector('[role="alert"]')?.textContent).toContain('photo.png')
  })

  it('видалення прибирає стару помилку й лишає фокус у компоненті', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    mounted = await mountComponent(UiFileUpload, { accept: '.png' })
    drag(zone(), 'drop', [png()])
    drag(zone(), 'drop', [new File(['x'], 'virus.exe')])
    await nextTick()
    expect(host().querySelector('[role="alert"]')).not.toBeNull()

    const remove = () => host().querySelector<HTMLButtonElement>('[aria-label^="Видалити файл"]')
    await mounted.update({ disabled: true })
    expect(remove()!.disabled).toBe(true)
    await mounted.update({ disabled: false })
    remove()!.focus()
    remove()!.click()
    await settle()
    expect(host().querySelector('[role="alert"]')).toBeNull()
    expect(document.activeElement).toBe(zone())
  })

  it('clear() прибирає прев\'ю без події remove', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const removed: File[] = []
    let api: { clear: () => void } | undefined
    mounted = await mountComponent({
      render: () => h(UiFileUpload, {
        ref: (instance: unknown) => { api = instance as typeof api },
        onRemove: (file: File) => removed.push(file),
      }),
    })
    drag(zone(), 'drop', [png()])
    await nextTick()
    expect(host().textContent).toContain('photo.png')
    api!.clear()
    await nextTick()
    expect(host().textContent).not.toContain('photo.png')
    expect(removed).toEqual([])
  })

  it.each(['*/*', '*'])('accept="%s" приймає будь-що', (accept) => {
    expect(isFileAccepted(png(), accept)).toBe(true)
  })
})

describe('UiTextarea', () => {
  it('висота враховує рамку, а зміна ширини перераховує рядки', async () => {
    const observers: (() => void)[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { observers.push(callback) }
      observe() {}
      disconnect() {}
    })
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => { callback(); return 1 })
    mounted = await mountComponent(UiTextarea, { modelValue: 'а', autoresize: true })
    const area = host().querySelector('textarea')!
    let scrollHeight = 146
    let width = 0
    Object.defineProperty(area, 'scrollHeight', { get: () => scrollHeight })
    Object.defineProperty(area, 'offsetWidth', { get: () => width })
    area.style.borderTopWidth = '1px'
    area.style.borderBottomWidth = '1px'

    await mounted.update({ modelValue: 'б' })
    await nextTick()
    expect(area.style.height).toBe('148px')

    // Вкладку показали: ширина з'явилася, а події вводу не було.
    scrollHeight = 90
    width = 300
    observers[0]!()
    expect(area.style.height).toBe('92px')
  })
})

describe('UiSlider: числа на шкалі', () => {
  // Intl розділяє розряди нерозривним пробілом.
  const shown = async (props: Record<string, unknown>) => {
    await mountModel(UiSlider, { label: 'Значення', showValue: true, ...props })
    return host().textContent!.replace(/\u00a0/g, ' ')
  }

  it('розряди відокремлено на всій шкалі, що сягає десяти тисяч', async () => {
    expect(await shown({ modelValue: 5000, min: 0, max: 50000 })).toContain('5 000')
  })

  it('а роки — без пробілів', async () => {
    expect(await shown({ modelValue: 2026, min: 1990, max: 2030 })).toContain('2026')
  })
})

describe('UiSlider: діапазон', () => {
  const ranges = () => [...host().querySelectorAll<HTMLInputElement>('input[type="range"]')]

  /** Батько з двома v-model; повертає журнал `change`. */
  async function mountRange(props: Record<string, unknown>) {
    const changes: unknown[][] = []
    mounted = await mountComponent(UiSlider, {
      ariaLabel: 'Ціна',
      ...props,
      'onUpdate:modelValue': (value: number) => (mounted!.props.modelValue = value),
      'onUpdate:to': (value: number) => (mounted!.props.to = value),
      onChange: (...values: unknown[]) => changes.push(values),
    })
    return changes
  }

  function slide(range: HTMLInputElement, value: number) {
    range.value = String(value)
    range.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const press = (range: HTMLInputElement) => range.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  const release = () => document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5))

  it('це група з назвою, а в ній — «Від» і «До»', async () => {
    await mountRange({ modelValue: 20, to: 60, hint: 'Без доставки' })
    const group = host().querySelector('[role="group"]')!
    expect(group.getAttribute('aria-label')).toBe('Ціна')
    expect(document.getElementById(group.getAttribute('aria-describedby')!)!.textContent).toBe('Без доставки')
    expect(ranges().map((range) => range.getAttribute('aria-label'))).toEqual(['Від', 'До'])
    // Опис — один раз, на групі: інакше його чули б ще двічі.
    expect(ranges().some((range) => range.hasAttribute('aria-describedby'))).toBe(false)
  })

  it('без `to` ручка одна, і назва лишається на ній', async () => {
    mounted = await mountComponent(UiSlider, { modelValue: 20, ariaLabel: 'Гучність' })
    expect(ranges()).toHaveLength(1)
    expect(ranges()[0]!.getAttribute('aria-label')).toBe('Гучність')
    expect(host().querySelector('[role="group"]')).toBeNull()
  })

  it('to: null — межі немає, ручка на максимумі', async () => {
    await mountRange({ modelValue: 20, to: null, max: 500 })
    expect(ranges()[1]!.value).toBe('500')
  })

  it('ручки не перестрибують одна одну', async () => {
    await mountRange({ modelValue: 20, to: 60 })
    slide(ranges()[0]!, 95)
    await settle()
    expect([mounted!.props.modelValue, mounted!.props.to]).toEqual([60, 60])
    expect(ranges()[0]!.value).toBe('60')
    slide(ranges()[1]!, 10)
    await settle()
    expect([mounted!.props.modelValue, mounted!.props.to]).toEqual([60, 60])
  })

  it('натискання бере ближча ручка, а зведені на краю можна розвести', async () => {
    await mountRange({ modelValue: 20, to: 60 })
    const clips = () => ranges().map((range) => range.style.clipPath)
    expect(clips()[0]).toContain('0.4')
    expect(clips()[1]).toContain('0.4')
    await mounted!.update({ modelValue: 100, to: 100 })
    // Обидві на максимумі: рухатися може лише нижня — їй уся смуга.
    expect(clips()).toEqual(['inset(0 calc(100% - 100%) 0 0)', 'inset(0 0 0 100%)'])
    await mounted!.update({ modelValue: 0, to: 0 })
    expect(clips()).toEqual(['inset(0 calc(100% - 0%) 0 0)', 'inset(0 0 0 0%)'])
  })

  it('change — раз за жест, навіть коли Safari його не надіслав', async () => {
    const changes = await mountRange({ modelValue: 20, to: 60 })
    press(ranges()[0]!)
    slide(ranges()[0]!, 40)
    slide(ranges()[0]!, 95)
    release()
    await tick()
    expect(changes).toEqual([[60, 60]])

    // Chrome і Firefox надсилають свій change одразу після відпускання.
    press(ranges()[1]!)
    slide(ranges()[1]!, 80)
    release()
    ranges()[1]!.dispatchEvent(new Event('change', { bubbles: true }))
    await tick()
    expect(changes).toEqual([[60, 60], [60, 80]])
  })

  it('повернули на місце чи прокрутили сторінку — change не йде', async () => {
    const changes = await mountRange({ modelValue: 20, to: 60 })
    press(ranges()[0]!)
    slide(ranges()[0]!, 40)
    await settle()
    slide(ranges()[0]!, 20)
    release()
    await tick()

    press(ranges()[0]!)
    slide(ranges()[0]!, 50)
    await settle()
    ranges()[0]!.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }))
    release()
    await tick()
    expect(mounted!.props.modelValue).toBe(20)
    expect(changes).toEqual([])
  })

  it('у форму йдуть обидві межі, а format чує і скрінрідер', async () => {
    await mountRange({ modelValue: 20, to: 60, name: 'price', format: (value: number) => `₴${value}`, showValue: true })
    expect(ranges().map((range) => `${range.name}=${range.value}`)).toEqual(['price=20', 'price=60'])
    expect(ranges()[1]!.getAttribute('aria-valuetext')).toBe('₴60')
    expect(host().textContent).toContain('₴20 – ₴60')
  })
})

describe('UiSwitch: loading', () => {
  it('не бере кліків, але фокус лишає', async () => {
    const updates = await mountModel(UiSwitch, { modelValue: false, label: 'Сповіщення' })
    const button = host().querySelector('button')!
    button.focus()
    button.click()
    await mounted!.update({ loading: true })
    expect(button.getAttribute('aria-busy')).toBe('true')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    // disabled забрав би фокус у <body> посеред запиту.
    expect(button.disabled).toBe(false)
    expect(document.activeElement).toBe(button)
    button.click()
    expect(updates).toEqual([true])
  })
})

describe('одна група, а не дві вкладені', () => {
  const options = [{ value: 'a', label: 'А' }, { value: 'b', label: 'Б' }, { value: 'c', label: 'В', disabled: true }]

  it.each([
    ['UiRadioGroup', UiRadioGroup, { modelValue: 'b', options }],
    ['UiRating', UiRating, { modelValue: 2 }],
  ])('%s: роль, назва й помилка — на самому fieldset', async (_, component, props) => {
    mounted = await mountComponent(component, { ...props, label: 'Доставка', error: 'Оберіть', required: true })
    const groups = [...host().querySelectorAll('fieldset, [role="radiogroup"], [role="group"]')]
    expect(groups).toHaveLength(1)
    const [group] = groups
    expect(group!.getAttribute('role')).toBe('radiogroup')
    expect(document.getElementById(group!.getAttribute('aria-labelledby')!)!.textContent).toContain('Доставка')
    expect(group!.getAttribute('aria-invalid')).toBe('true')
    expect(group!.getAttribute('aria-required')).toBe('true')
  })
})

describe('UiCheckbox', () => {
  const box = () => host().querySelector<HTMLInputElement>('input[type="checkbox"]')!

  it('відмова батька повертає квадратик до моделі', async () => {
    mounted = await mountComponent(UiCheckbox, { modelValue: false, label: 'Згода' })
    box().click()
    await settle()
    expect(box().checked).toBe(false)
  })

  it('частковий стан переживає клік, якого батько не прийняв', async () => {
    mounted = await mountComponent(UiCheckbox, { modelValue: false, indeterminate: true, label: 'Усі' })
    expect(box().indeterminate).toBe(true)
    box().click()
    await settle()
    expect(box().indeterminate).toBe(true)
    await mounted!.update({ indeterminate: false, modelValue: true })
    expect(box().indeterminate).toBe(false)
    expect(box().checked).toBe(true)
  })

  it('помилка стоїть під текстом мітки, а без мітки — під квадратиком', async () => {
    mounted = await mountComponent(UiCheckbox, { label: 'Згода', error: 'Без згоди не можна' })
    expect(host().querySelector('[role="alert"]')!.className).toContain('pl-[1.875rem]')
    await mounted!.update({ label: undefined })
    expect(host().querySelector('[role="alert"]')!.className).not.toContain('pl-[1.875rem]')
  })
})

describe('UiInputOtp: каретка', () => {
  const cells = () => $$('[aria-hidden="true"].h-12')
  const ring = () => cells().findIndex((cell) => cell.className.includes('ring-[3px]'))
  const moveCaret = async (position: number) => {
    input().setSelectionRange(position, position)
    document.dispatchEvent(new Event('selectionchange'))
    await nextTick()
  }

  it('кільце йде за кареткою, а не стоїть на останній комірці', async () => {
    await mountModel(UiInputOtp, { modelValue: '1234' })
    input().focus()
    await nextTick()
    expect(ring()).toBe(4)
    await moveCaret(1)
    expect(ring()).toBe(1)
    // Далі за набране каретці йти нікуди.
    await mounted!.update({ modelValue: '' })
    expect(ring()).toBe(0)
  })

  it('цифра посеред коду замінює ту, на якій стоїть кільце', async () => {
    await mountModel(UiInputOtp, { modelValue: '123456' })
    input().focus()
    await moveCaret(2)
    const press = (key: string, init: KeyboardEventInit = {}) =>
      input().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }))
    press('х')
    press('v', { ctrlKey: true })
    expect([input().selectionStart, input().selectionEnd]).toEqual([2, 2])
    press('9')
    expect([input().selectionStart, input().selectionEnd]).toEqual([2, 3])
  })

  it('символ, якого батько не прийняв, не лишається в невидимому полі', async () => {
    mounted = await mountComponent(UiInputOtp, { modelValue: '12' })
    input().value = '123'
    input().dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
    expect(input().value).toBe('12')
  })

  it('після blur подій документа вже не слухає', async () => {
    const remove = vi.spyOn(document, 'removeEventListener')
    await mountModel(UiInputOtp, { modelValue: '12' })
    input().focus()
    input().blur()
    expect(remove.mock.calls.some(([type]) => type === 'selectionchange')).toBe(true)
    remove.mockRestore()
  })
})

describe('UiInlineEdit: помилка поза правкою', () => {
  const alert = () => host().querySelector('[role="alert"]')

  it('задану до правки видно й під закритим полем', async () => {
    await mountModel(UiInlineEdit, { modelValue: 'ТОВ', ariaLabel: 'Назва', error: 'Такий запис уже є' })
    expect(alert()?.textContent).toBe('Такий запис уже є')
    expect(host().querySelector('button')!.getAttribute('aria-describedby')).toBe(alert()!.id)
  })

  it('скарга на чернетку зникає разом із чернеткою', async () => {
    await mountModel(UiInlineEdit, { modelValue: 'ТОВ', ariaLabel: 'Назва' })
    host().querySelector('button')!.click()
    await settle()
    await mounted!.update({ error: 'Закоротка' })
    expect(alert()).not.toBeNull()
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await settle()
    expect(alert()).toBeNull()
  })

  it('з помилкою, заданою до правки, поле закривається без змін', async () => {
    const save = vi.fn()
    await mountModel(UiInlineEdit, { modelValue: 'ТОВ', ariaLabel: 'Назва', error: 'Такий запис уже є', onSave: save })
    host().querySelector('button')!.click()
    await settle()
    input().dispatchEvent(new Event('blur'))
    await settle()
    expect(host().querySelector('input')).toBeNull()
    expect(save).not.toHaveBeenCalled()
  })
})

describe('UiCalendar: ціна наведення', () => {
  it('disabledDate викликається раз на день, а не раз на атрибут', async () => {
    const disabledDate = vi.fn(() => false)
    mounted = await mountComponent(UiCalendar, { month: new Date(2026, 6, 1), disabledDate })
    disabledDate.mockClear()
    host().querySelector('td button[tabindex="-1"]')!.dispatchEvent(new MouseEvent('mouseenter'))
    await settle()
    expect(disabledDate.mock.calls.length).toBeLessThanOrEqual(42)
  })
})

describe('focus()', () => {
  const options = [{ value: 'a', label: 'А' }, { value: 'b', label: 'Б' }]

  /** Компонент віддає методи лише через ref — беремо їх так само, як споживач. */
  async function focusOf(component: Component, props: Record<string, unknown>) {
    let exposed: { focus: () => void } | null = null
    mounted = await mountComponent({
      render: () => h(component as never, { ...props, ref: (el: unknown) => (exposed = el as typeof exposed) }),
    })
    exposed!.focus()
    return document.activeElement as HTMLInputElement
  }

  it.each<[string, Component, Record<string, unknown>, (el: HTMLInputElement) => unknown, unknown]>([
    ['UiRadioGroup', UiRadioGroup, { modelValue: 'b', options }, (el) => el.value, 'b'],
    ['UiToggleGroup', UiToggleGroup, { modelValue: 'b', options }, (el) => el.textContent?.trim(), 'Б'],
    ['UiRating', UiRating, { modelValue: 3 }, (el) => el.value, '3'],
    ['UiSlider', UiSlider, { modelValue: 3, to: 7 }, (el) => el.value, '3'],
    ['UiSwitch', UiSwitch, { modelValue: true, label: 'Вхід' }, (el) => el.getAttribute('role'), 'switch'],
    ['UiDatePicker', UiDatePicker, { modelValue: '2026-07-01' }, (el) => el.type, 'date'],
    ['UiInlineEdit', UiInlineEdit, { modelValue: 'ТОВ' }, (el) => el.tagName, 'BUTTON'],
    ['UiFileUpload', UiFileUpload, { label: 'Фото' }, (el) => host().contains(el) && el !== document.body, true],
  ])('%s: ставить фокус туди, куди прийшов би Tab', async (_, component, props, read, expected) => {
    expect(read(await focusOf(component, props))).toEqual(expected)
  })
})
