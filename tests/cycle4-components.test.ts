import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick, ref } from 'vue'
import UiChatLog from '~/components/ui/UiChatLog.vue'
import UiChatMessage from '~/components/ui/UiChatMessage.vue'
import UiPromptInput from '~/components/ui/UiPromptInput.vue'
import UiSortableList from '~/components/ui/UiSortableList.vue'
import { clampDelta, edgeScrollSpeed, moveItem, sortShift, sortTarget } from '~/utils/sortable'
import { mountComponent } from './helpers/mountComponent'

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

function press(target: Element, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

function stubPointer(coarse: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: coarse && query === '(pointer: coarse)',
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}

describe('PromptInput', () => {
  async function mountPrompt(props: Record<string, unknown> = {}) {
    const onSubmit = vi.fn()
    const mounted = await mountComponent(UiPromptInput, { modelValue: '  Привіт  ', onSubmit, ...props })
    const field = mounted.host.querySelector('textarea')!
    const button = mounted.host.querySelector('button')!
    return { ...mounted, field, button, onSubmit }
  }

  it('Enter надсилає обрізаний текст, Shift+Enter — ні', async () => {
    stubPointer(false)
    const { field, onSubmit, unmount } = await mountPrompt()
    expect(press(field, 'Enter', { shiftKey: true }).defaultPrevented).toBe(false)
    expect(onSubmit).not.toHaveBeenCalled()
    expect(press(field, 'Enter').defaultPrevented).toBe(true)
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith('Привіт')
    unmount()
  })

  it('на дотику Enter — новий рядок, а ⌘+Enter надсилає', async () => {
    stubPointer(true)
    const { field, onSubmit, unmount } = await mountPrompt()
    expect(press(field, 'Enter').defaultPrevented).toBe(false)
    expect(onSubmit).not.toHaveBeenCalled()
    press(field, 'Enter', { metaKey: true })
    expect(onSubmit).toHaveBeenCalledOnce()
    unmount()
  })

  it('Enter, яким підтверджують варіант IME, не надсилає', async () => {
    stubPointer(false)
    const { field, onSubmit, unmount } = await mountPrompt()
    press(field, 'Enter', { isComposing: true })
    press(field, 'Enter', { keyCode: 229 } as KeyboardEventInit)
    expect(onSubmit).not.toHaveBeenCalled()
    unmount()
  })

  it('обробник споживача на полі спрацьовує першим і може забрати Enter', async () => {
    stubPointer(false)
    const { field, onSubmit, unmount } = await mountPrompt({
      onKeydown: (event: KeyboardEvent) => event.preventDefault(),
    })
    press(field, 'Enter')
    expect(onSubmit).not.toHaveBeenCalled()
    unmount()
  })

  it('порожнє поле не надсилається, доки не дозволено allowEmpty', async () => {
    const { button, onSubmit, update, unmount } = await mountPrompt({ modelValue: '   ' })
    expect(button.disabled).toBe(true)
    await update({ allowEmpty: true })
    expect(button.disabled).toBe(false)
    button.click()
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith('')
    unmount()
  })

  it('busy перетворює ту саму кнопку на «Зупинити» й повертає фокус у поле', async () => {
    stubPointer(false)
    const onStop = vi.fn()
    const { button, field, host, onSubmit, update, unmount } = await mountPrompt({ onStop })
    expect(button.getAttribute('aria-label')).toBe('Надіслати')
    await update({ busy: true, modelValue: '' })
    expect(host.querySelector('button')).toBe(button)
    expect(button.getAttribute('aria-label')).toBe('Зупинити')
    press(field, 'Enter')
    expect(onSubmit).not.toHaveBeenCalled()

    button.focus()
    await update({ busy: false })
    expect(document.activeElement).toBe(field)

    await update({ busy: true })
    button.click()
    expect(onStop).toHaveBeenCalledOnce()
    unmount()
  })

  it('вставлена картинка стає файлом, а скопійований з Excel текст — ні', async () => {
    const onFiles = vi.fn()
    const { field, update, unmount } = await mountPrompt({ onFiles })
    const file = new File(['x'], 'shot.png', { type: 'image/png' })
    const paste = (types: string[]) => {
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.assign(event, { clipboardData: { types, files: [file] } })
      field.dispatchEvent(event)
      return event
    }
    paste(['Files'])
    expect(onFiles).not.toHaveBeenCalled()
    await update({ acceptFiles: true })
    expect(paste(['text/plain', 'Files']).defaultPrevented).toBe(false)
    expect(onFiles).not.toHaveBeenCalled()
    expect(paste(['Files']).defaultPrevented).toBe(true)
    expect(onFiles).toHaveBeenCalledExactlyOnceWith([file])
    unmount()
  })

  it('помилка витісняє підказку: опис у поля рівно один', async () => {
    const { field, host, update, unmount } = await mountPrompt({ hint: 'Підказка' })
    const described = () => host.querySelector(`#${CSS.escape(field.getAttribute('aria-describedby')!)}`)?.textContent
    expect(described()).toBe('Підказка')
    await update({ error: 'Немає мережі' })
    expect(described()).toBe('Немає мережі')
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(host.textContent).not.toContain('Підказка')
    unmount()
  })
})

describe('ChatMessage', () => {
  it('автор завжди є в тексті, а розмітка в text не виконується', async () => {
    const mounted = await mountComponent(UiChatMessage, { from: 'user', text: '<b>1</b>' })
    const content = mounted.host.querySelector('[data-chat-content]')!
    expect(content.textContent).toContain('Ви: ')
    expect(content.textContent).toContain('<b>1</b>')
    expect(content.querySelector('b')).toBeNull()
    await mounted.update({ from: 'assistant' })
    expect(content.textContent).toContain('Асистент: ')
    mounted.unmount()
  })

  it('дії з’являються, лише коли текст завершено', async () => {
    const mounted = await mountComponent(
      UiChatMessage,
      { state: 'pending', text: 'Готово' },
      { actions: () => h('button', 'Копіювати') },
    )
    expect(mounted.host.textContent).not.toContain('Готово')
    expect(mounted.host.querySelector('button')).toBeNull()
    await mounted.update({ state: 'streaming' })
    expect(mounted.host.textContent).toContain('Готово')
    expect(mounted.host.querySelector('button')).toBeNull()
    await mounted.update({ state: 'done' })
    expect(mounted.host.querySelector('button')).not.toBeNull()
    mounted.unmount()
  })
})

describe('ChatLog', () => {
  it('під час потокової відповіді мовчить, а готову оголошує цілою й без кнопок', async () => {
    const text = ref('Пер')
    const mounted = await mountComponent(
      UiChatLog,
      { busy: true },
      { default: () => h(UiChatMessage, { text: text.value }, { actions: () => h('button', 'Копіювати') }) },
    )
    const log = mounted.host.querySelector('[role="log"]')!
    const status = mounted.host.querySelector('p[role="status"]')!
    expect(log.getAttribute('aria-live')).toBe('off')
    text.value = 'Перша відповідь'
    await nextTick()
    expect(status.textContent).toBe('')

    await mounted.update({ busy: false })
    await nextTick()
    await nextTick()
    expect(log.getAttribute('aria-live')).toBe('polite')
    expect(status.textContent).toBe('Асистент: Перша відповідь')
    mounted.unmount()
  })

  it('рух угору вмикає кнопку «Донизу», повернення до низу — ховає', async () => {
    const mounted = await mountComponent(UiChatLog, {}, { default: () => h('p', 'Текст') })
    const log = mounted.host.querySelector<HTMLElement>('[role="log"]')!
    Object.defineProperties(log, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 200 },
    })
    const scrollTo = async (top: number) => {
      log.scrollTop = top
      log.dispatchEvent(new Event('scroll'))
      await nextTick()
    }
    await scrollTo(800)
    expect(mounted.host.querySelector('button')).toBeNull()
    // Навіть 10px угору — свідомий рух, хоч це й ближче за threshold.
    await scrollTo(790)
    expect(mounted.host.querySelector('button')?.textContent).toContain('Донизу')
    mounted.unmount()
  })
})

describe('ChatLog: гонка з подією scroll', () => {
  it('рух угору до першої події scroll після автопрокрутки не губиться', async () => {
    const callbacks: Array<() => void> = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          callbacks.push(callback)
        }
        observe() {}
        disconnect() {}
      },
    )
    const mounted = await mountComponent(UiChatLog, { busy: true }, { default: () => h('p', 'Текст') })
    const log = mounted.host.querySelector<HTMLElement>('[role="log"]')!
    Object.defineProperties(log, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 200 },
    })
    // Браузер обмежує scrollTop низом, happy-dom — ні.
    log.scrollTo = (() => (log.scrollTop = 800)) as never
    callbacks.forEach((callback) => callback())
    log.scrollTop = 790
    log.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(mounted.host.querySelector('button')?.textContent).toContain('Донизу')
    mounted.unmount()
  })
})

describe('Арифметика сортування', () => {
  const rects = [0, 50, 100, 150].map((top) => ({ top, height: 40 }))

  it('переносить елемент, не чіпаючи вихідний масив', () => {
    const list = ['а', 'б', 'в', 'г']
    expect(moveItem(list, 0, 2)).toEqual(['б', 'в', 'а', 'г'])
    expect(moveItem(list, 3, -5)).toEqual(['г', 'а', 'б', 'в'])
    expect(moveItem(list, 9, 0)).toEqual(list)
    expect(list).toEqual(['а', 'б', 'в', 'г'])
  })

  it('ціль змінюється, коли край рядка минає середину сусіда', () => {
    expect(sortTarget(rects, 0, 25)).toBe(0)
    expect(sortTarget(rects, 0, 35)).toBe(1)
    expect(sortTarget(rects, 0, 500)).toBe(3)
    expect(sortTarget(rects, 3, -35)).toBe(2)
    expect(sortTarget(rects, 3, -500)).toBe(0)
  })

  it('розступаються лише рядки між старим і новим місцем', () => {
    expect([0, 1, 2, 3].map((i) => sortShift(i, 0, 2, 50))).toEqual([0, -50, -50, 0])
    expect([0, 1, 2, 3].map((i) => sortShift(i, 3, 1, 50))).toEqual([0, 50, 50, 0])
  })

  it('рядок не виходить за список, а прокрутка вмикається лише біля краю', () => {
    expect(clampDelta(rects, 1, -999)).toBe(-50)
    expect(clampDelta(rects, 1, 999)).toBe(100)
    expect(edgeScrollSpeed(300, 0, 600)).toBe(0)
    expect(edgeScrollSpeed(0, 0, 600)).toBe(-14)
    expect(edgeScrollSpeed(600, 0, 600)).toBe(14)
    expect(edgeScrollSpeed(-500, 0, 600)).toBe(-14)
  })
})

describe('SortableList', () => {
  async function mountList() {
    const items = ref([
      { id: 1, title: 'Заявка' },
      { id: 2, title: 'Договір' },
      { id: 3, title: 'Оплата' },
    ])
    const onReorder = vi.fn()
    const outerKeydown = vi.fn()
    const mounted = await mountComponent({
      setup: () => () =>
        h('div', { onKeydown: outerKeydown }, [
          h(UiSortableList as never, {
            modelValue: items.value,
            'onUpdate:modelValue': (value: typeof items.value) => (items.value = value),
            onReorder,
          }),
        ]),
    })
    const handle = (title: string) =>
      mounted.host.querySelector<HTMLButtonElement>(`[aria-label="Перемістити: ${title}"]`)!
    const order = () => items.value.map((item) => item.title).join()
    const status = () => mounted.host.querySelector('[role="status"]')!.textContent
    const settle = async () => {
      await nextTick()
      await nextTick()
    }
    return { ...mounted, handle, order, status, settle, onReorder, outerKeydown }
  }

  it('клавіатура: підняти, перемістити, опустити — reorder один раз, фокус на ручці', async () => {
    const { handle, order, status, settle, onReorder, unmount } = await mountList()
    handle('Заявка').click()
    await nextTick()
    expect(handle('Заявка').getAttribute('aria-pressed')).toBe('true')
    press(handle('Заявка'), 'ArrowDown')
    await settle()
    expect(order()).toBe('Договір,Заявка,Оплата')
    expect(document.activeElement).toBe(handle('Заявка'))
    expect(status()).toBe('«Заявка»: позиція 2 із 3.')
    press(handle('Заявка'), 'End')
    await settle()
    expect(onReorder).not.toHaveBeenCalled()
    handle('Заявка').click()
    await nextTick()
    expect(onReorder).toHaveBeenCalledExactlyOnceWith({ from: 0, to: 2 })
    expect(handle('Заявка').getAttribute('aria-pressed')).toBe('false')
    unmount()
  })

  it('Escape повертає початковий порядок і не доходить до діалогу навколо', async () => {
    const { handle, order, settle, onReorder, outerKeydown, unmount } = await mountList()
    handle('Оплата').click()
    press(handle('Оплата'), 'Home')
    await settle()
    expect(order()).toBe('Оплата,Заявка,Договір')
    outerKeydown.mockClear()
    press(handle('Оплата'), 'Escape')
    await settle()
    expect(order()).toBe('Заявка,Договір,Оплата')
    expect(outerKeydown).not.toHaveBeenCalled()
    expect(onReorder).not.toHaveBeenCalled()
    // Не піднято — стрілки й Escape лишаються сторінці.
    press(handle('Оплата'), 'Escape')
    expect(outerKeydown).toHaveBeenCalledOnce()
    unmount()
  })

  it('без перетягування: кнопки «Вище» й «Нижче» біля піднятого рядка', async () => {
    const { host, handle, order, settle, unmount } = await mountList()
    expect(host.querySelector('[aria-label="Вище"]')).toBeNull()
    handle('Договір').click()
    await nextTick()
    host.querySelector<HTMLButtonElement>('[aria-label="Вище"]')!.click()
    await settle()
    expect(order()).toBe('Договір,Заявка,Оплата')
    expect(host.querySelector<HTMLButtonElement>('[aria-label="Вище"]')!.disabled).toBe(true)
    unmount()
  })
})
