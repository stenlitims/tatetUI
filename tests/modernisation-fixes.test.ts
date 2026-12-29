import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import UiCombobox from '~/components/ui/UiCombobox.vue'
import UiConfirmDialog from '~/components/ui/UiConfirmDialog.vue'
import UiKbd from '~/components/ui/UiKbd.vue'
import UiMenu from '~/components/ui/UiMenu.vue'
import UiMultiSelect from '~/components/ui/UiMultiSelect.vue'
import UiPopover from '~/components/ui/UiPopover.vue'
import UiToggleGroup from '~/components/ui/UiToggleGroup.vue'
import { useConfirm } from '~/composables/useConfirm'
import { mountComponent } from './helpers/mountComponent'

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

interface Slot {
  triggerAttrs: Record<string, unknown>
  toggle: (event?: Event) => void
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('Обов’язковий prompt', () => {
  it('закривається з Escape і віддає null', async () => {
    const mounted = await mountComponent(UiConfirmDialog)
    const answer = useConfirm().prompt({ title: 'Нова назва', input: { required: true } } as never)
    await flush()
    const field = document.querySelector('input')!
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(await Promise.race([answer, flush().then(() => 'лишився відкритим')])).toBeNull()
    mounted.unmount()
  })
})

describe('Плейсхолдери пошуку', () => {
  it('Combobox показує placeholder, а не атрибут зі зламаною назвою', async () => {
    const mounted = await mountComponent(UiCombobox, { modelValue: null, options: [], placeholder: 'Місто' })
    expect(mounted.host.querySelector('input')?.placeholder).toBe('Місто')
    expect(mounted.host.innerHTML).not.toMatch(/uitext/i)
    mounted.unmount()
  })

  it('MultiSelect не лишає зламаного атрибута в панелі', async () => {
    const mounted = await mountComponent(UiMultiSelect, {
      modelValue: [],
      // Поле пошуку з'являється лише в довгому списку.
      options: Array.from({ length: 8 }, (_, value) => ({ value, label: `Варіант ${value}` })),
    })
    mounted.host.querySelector<HTMLElement>('button[role="combobox"]')!.click()
    await flush()
    const placeholders = [...document.querySelectorAll('input')].map((input) => input.placeholder)
    expect(placeholders).toContain('Пошук…')
    expect(document.body.innerHTML).not.toMatch(/uitext/i)
    mounted.unmount()
  })
})

describe('Назва плаваючої панелі', () => {
  it.each([
    ['меню', UiMenu, '[role="menu"]'],
    ['поповера', UiPopover, '[role="dialog"]'],
  ])('без ariaLabel назву %s дає тригер', async (_name, component, selector) => {
    // Поповер керований: відкритий стан тримає батько, тож відкриваємо його одразу.
    const isPopover = component === UiPopover
    const mounted = await mountComponent(
      component,
      isPopover ? { modelValue: true } : {},
      {
        trigger: ({ triggerAttrs, toggle }: Slot) =>
          h('button', { onClick: toggle, ...triggerAttrs, type: 'button' }, 'Дії'),
        content: () => h('button', { type: 'button' }, 'Перейменувати'),
        default: () => h('p', 'Вміст'),
      },
    )
    if (!isPopover) mounted.host.querySelector('button')!.click()
    await flush()
    const panel = document.querySelector(selector)
    const id = panel?.getAttribute('aria-labelledby')
    expect(id && document.getElementById(id)?.textContent).toContain('Дії')
    mounted.unmount()
  })
})

describe('Kbd', () => {
  it.each([
    ['MacIntel', '⌘'],
    ['Win32', 'Ctrl'],
  ])('mod на %s — %s', async (platform, label) => {
    vi.stubGlobal('navigator', { platform, userAgent: platform })
    const mounted = await mountComponent(UiKbd, { combo: ['mod', 'K'] })
    await nextTick()
    expect(mounted.host.textContent).toContain(label)
    mounted.unmount()
  })
})

describe('ToggleGroup', () => {
  it('підкладка — декоративна, а вибір і далі несе aria-checked', async () => {
    const mounted = await mountComponent(UiToggleGroup, {
      modelValue: 'b',
      options: [{ value: 'a', label: 'А' }, { value: 'b', label: 'Б' }],
    })
    await flush()
    const checked = [...mounted.host.querySelectorAll('[role="radio"]')].map((el) => el.getAttribute('aria-checked'))
    expect(checked).toEqual(['false', 'true'])
    for (const el of mounted.host.querySelectorAll('[role="radiogroup"] > span')) {
      expect(el.getAttribute('aria-hidden')).toBe('true')
    }
    mounted.unmount()
  })
})
