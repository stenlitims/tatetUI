import { afterEach, describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import UiCalendar from '~/components/ui/UiCalendar.vue'
import UiFileUpload from '~/components/ui/UiFileUpload.vue'
import UiNumberInput from '~/components/ui/UiNumberInput.vue'
import UiPagination from '~/components/ui/UiPagination.vue'
import UiRating from '~/components/ui/UiRating.vue'
import UiRichTextEditor from '~/components/ui/UiRichTextEditor.vue'
import UiStatCard from '~/components/ui/UiStatCard.vue'
import { setUiLocale, setUiTextTranslator, uiText } from '~/composables/useUiText'
import { parseNumber } from '~/utils/numberInput'
import { compareValues } from '~/utils/tableColumns'
import { mountComponent } from './helpers/mountComponent'

let mounted: Awaited<ReturnType<typeof mountComponent>> | undefined
const host = () => mounted!.host

const ENGLISH: Record<string, string> = {
  '{from}–{to} з {total}': '{from}–{to} of {total}',
  'Оцінка {value} з {total}': 'Rated {value} out of {total}',
  '{count} відгук': '{count} review',
  '{count} відгуку': '{count} reviews',
  'зростання на {value} {unit}': 'up {value} {unit}',
  'відсоток': 'percent',
  'відсотка': 'percent',
  'Жирний': 'Bold',
}

/** Англійський застосунок: словник і код мови, як у проєкті з i18n. */
function speakEnglish() {
  setUiTextTranslator((message, values = {}) =>
    (ENGLISH[message] ?? message).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name])))
  setUiLocale('en-US')
}

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  setUiTextTranslator()
  setUiLocale()
})

describe('мова чисел і множини', () => {
  it('без налаштувань — українська', async () => {
    mounted = await mountComponent(UiPagination, { page: 60, totalPages: 72, totalItems: 1437, pageSize: 20 })
    expect(host().textContent).toMatch(/1\s181–1\s200 з 1\s437/)
  })

  it('діапазон сторінок перекладається разом із форматом чисел', async () => {
    speakEnglish()
    mounted = await mountComponent(UiPagination, { page: 60, totalPages: 72, totalItems: 1437, pageSize: 20 })
    expect(host().textContent).toContain('1,181–1,200 of 1,437')
  })

  it('форму множини обирає мова застосунку, а не українська', async () => {
    speakEnglish()
    // Українською 21 — «відгук», тобто one; англійською — уже reviews.
    mounted = await mountComponent(UiRating, { modelValue: 4.5, readonly: true, count: 21 })
    expect(host().querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Rated 4.5 out of 5, 21 reviews')
  })

  it('форма, якої немає в українській, не ламає картку', async () => {
    setUiLocale('ar')
    mounted = await mountComponent(UiStatCard, { label: 'Продажі', value: '10', delta: 2 })
    expect(host().textContent).toContain('відсотка')
  })

  it('розмір файлу пишеться десятковим знаком мови', async () => {
    const size = async (locale?: string) => {
      setUiLocale(locale)
      mounted = await mountComponent(UiFileUpload, {})
      const input = host().querySelector('input[type="file"]')!
      const file = new File([new Uint8Array(1_600_000)], 'звіт.pdf', { type: 'application/pdf' })
      Object.defineProperty(input, 'files', { value: [file], configurable: true })
      input.dispatchEvent(new Event('change'))
      await nextTick()
      const text = host().textContent
      mounted.unmount()
      mounted = undefined
      return text
    }
    expect(await size()).toContain('1,5 МБ')
    expect(await size('en-US')).toContain('1.5 МБ')
  })

  it('getter мови реактивний: відкритий календар перемикається на місці', async () => {
    const locale = ref('uk-UA')
    setUiLocale(() => locale.value)
    mounted = await mountComponent(UiCalendar, { modelValue: new Date(2026, 8, 17) })
    expect(host().textContent).toContain('вересень 2026')
    locale.value = 'en-US'
    await nextTick()
    expect(host().textContent).toContain('September 2026')
  })

  it('редактор перекладає весь набір підписів', async () => {
    speakEnglish()
    mounted = await mountComponent(UiRichTextEditor, { modelValue: '' })
    await nextTick()
    expect(host().querySelector('button[aria-label="Bold"]')).not.toBeNull()
  })

  it('сортування йде за правилами мови', () => {
    const sorted = () => ['z', 'ö'].sort((a, b) => compareValues(a, b, 1))
    expect(sorted()).toEqual(['ö', 'z'])
    // У шведській «ö» — окрема літера в кінці абетки.
    setUiLocale('sv')
    expect(sorted()).toEqual(['z', 'ö'])
  })
})

describe('parseNumber', () => {
  it.each([
    ['1 234,5', 'uk-UA', 1234.5],
    ['1 234,5', 'uk-UA', 1234.5],
    ['1234.5', 'uk-UA', 1234.5],
    ['1,234', 'uk-UA', 1.234],
    ['−12,4', 'uk-UA', -12.4],
    ['1,234.5', 'en-US', 1234.5],
    ['1,234,567', 'en-US', 1234567],
    ['1,5', 'en-US', 1.5],
    ['12,34,567.8', 'en-IN', 1234567.8],
    ['1.234,5', 'de-DE', 1234.5],
    ['1.5', 'de-DE', 1.5],
    ['1’234.5', 'de-CH', 1234.5],
  ])('%s у %s — це %d', (raw, locale, expected) => {
    expect(parseNumber(raw, locale)).toBe(expected)
  })

  it.each(['', ' '])('«%s» — порожньо, тобто null', (raw) => {
    expect(parseNumber(raw, 'uk-UA')).toBeNull()
  })

  it.each(['-', ',', '.', 'абв', '12г', '1.2.3'])('«%s» — не число, і це не те саме, що порожньо', (raw) => {
    expect(parseNumber(raw, 'uk-UA')).toBeUndefined()
  })

  it('поле не стирає згруповане число іншої мови', async () => {
    setUiLocale('en-US')
    const seen: (number | null)[] = []
    mounted = await mountComponent(UiNumberInput, {
      modelValue: null, precision: 1,
      'onUpdate:modelValue': (value: number | null) => { seen.push(value); mounted!.props.modelValue = value },
    })
    const input = host().querySelector('input')!
    input.dispatchEvent(new FocusEvent('focus'))
    input.value = '1,234.5'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new FocusEvent('blur'))
    await nextTick()
    expect(seen.at(-1)).toBe(1234.5)
    expect(input.value).toBe('1,234.5')
  })
})

it('без перекладача підстановка лишається українською', () => {
  expect(uiText('Вибрано {count}', { count: 3 })).toBe('Вибрано 3')
})
