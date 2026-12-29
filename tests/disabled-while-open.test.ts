import { h, nextTick, reactive, type Component } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import UiCombobox from '~/components/ui/UiCombobox.vue'
import UiContextMenu from '~/components/ui/UiContextMenu.vue'
import UiDateRangePicker from '~/components/ui/UiDateRangePicker.vue'
import UiHoverCard from '~/components/ui/UiHoverCard.vue'
import UiMenu from '~/components/ui/UiMenu.vue'
import UiMultiSelect from '~/components/ui/UiMultiSelect.vue'
import UiPopover from '~/components/ui/UiPopover.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiSplitButton from '~/components/ui/UiSplitButton.vue'
import UiTagInput from '~/components/ui/UiTagInput.vue'
import { mountComponent } from './helpers/mountComponent'

const options = [{ value: 'a', label: 'Аліна' }, { value: 'b', label: 'Богдан' }]
const pause = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))
const trigger = ({ triggerAttrs, toggle }: { triggerAttrs?: object; toggle?: (event: Event) => void }) =>
  h('button', { id: 'trigger', ...triggerAttrs, ...(toggle && !('onClick' in (triggerAttrs ?? {})) ? { onClick: toggle } : {}) }, 'Дії')

const cases: Array<[string, Component, Record<string, unknown>, Record<string, unknown>, (() => void)?]> = [
  ['UiMenu', UiMenu, {}, { trigger, content: () => h('button', { role: 'menuitem' }, 'Копія') }],
  ['UiPopover', UiPopover, {}, { trigger, default: () => h('button', 'Готово') }],
  ['UiContextMenu', UiContextMenu, {}, { default: ({ targetAttrs }: { targetAttrs: object }) => h('div', { id: 'trigger', tabindex: 0, ...targetAttrs }, 'Рядок'), content: () => h('button', { role: 'menuitem' }, 'Копія') },
    () => document.getElementById('trigger')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }))],
  ['UiHoverCard', UiHoverCard, { openDelay: 0 }, { trigger, default: () => h('p', 'Картка') },
    () => document.getElementById('trigger')!.dispatchEvent(new MouseEvent('mouseenter'))],
  ['UiSplitButton', UiSplitButton, { label: 'Зберегти', items: [{ id: 'a', label: 'Копія' }] }, {},
    () => document.querySelector<HTMLElement>('[aria-haspopup]')!.click()],
  ['UiSelect', UiSelect, { options }, {}],
  ['UiMultiSelect', UiMultiSelect, { options, modelValue: [] }, {}],
  ['UiCombobox', UiCombobox, { options }, {}],
  ['UiTagInput', UiTagInput, { modelValue: [], suggestions: ['vue', 'nuxt'] }, {}],
  ['UiDateRangePicker', UiDateRangePicker, {}, {}],
]

const panel = () => document.querySelector('body > :not([data-host])')

afterEach(() => document.body.replaceChildren())

/**
 * Поле чи меню вимикають, поки воно відкрите: форма пішла на сервер, запис
 * заблокував хтось інший. Панель, яка лишилася висіти, далі приймає вибір —
 * тобто «вимкнено» нічого не вимикало.
 */
describe('вимкнене відкритим закривається', () => {
  it.each(cases)('%s', async (_name, component, props, slots, openPanel) => {
    const state = reactive<Record<string, unknown>>({ ...props, disabled: false })
    const view = await mountComponent(() => h(component, state, slots as never))
    view.host.setAttribute('data-host', '')

    if (openPanel) openPanel()
    else {
      const control = document.querySelector<HTMLElement>('#trigger, [role=combobox], input, button')!
      control.focus()
      control.click()
    }
    await pause(20)
    expect(panel(), 'панель не відкрилася').not.toBeNull()

    state.disabled = true
    await nextTick()
    await pause(400)
    expect(panel()?.outerHTML.slice(0, 160) ?? null).toBeNull()
    view.unmount()
  })
})
