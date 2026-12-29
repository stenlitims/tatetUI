import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, onMounted, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import UiRichTextEditor from '~/components/ui/UiRichTextEditor.vue'
import { cleanPastedHtml } from '~/components/ui/rich-text-editor/content'
import { normalizeHref, normalizeImageSrc } from '~/components/ui/rich-text-editor/href'
import { RTE_LABELS_UK } from '~/components/ui/rich-text-editor/labels'
import { RTE_ICONS } from '~/components/ui/rich-text-editor/shared/icons'
import { mountComponent } from './helpers/mountComponent'

type Mounted = Awaited<ReturnType<typeof mountComponent>>

let mounted: Mounted | undefined
const updates: string[] = []

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  updates.length = 0
  document.body.innerHTML = ''
})

/** Редактор, чия модель повертається назад через props, як у справжньому `v-model`. */
async function open(modelValue: string | null, props: Record<string, unknown> = {}): Promise<Editor> {
  mounted = await mountComponent(UiRichTextEditor, {
    modelValue,
    'onUpdate:modelValue': (value: string) => {
      updates.push(value)
      mounted!.props.modelValue = value
    },
    ...props,
  })
  await nextTick()
  return editor()
}

const root = () => mounted!.host.querySelector<HTMLElement>('.tiptap')!
const editor = () => (root() as unknown as { editor: Editor }).editor
const set = (props: Record<string, unknown>) => mounted!.update(props)

/** Друк по одній літері тим самим шляхом, що й у браузері: через автозаміну. */
function type(text: string) {
  const { view } = editor()
  for (const char of text) {
    const { from, to } = view.state.selection
    const insert = () => view.state.tr.insertText(char, from, to)
    if (!view.someProp('handleTextInput', (handle) => handle(view, from, to, char, insert))) view.dispatch(insert())
  }
}

function press(key: string, init: KeyboardEventInit = {}): boolean {
  const { view } = editor()
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  return !!view.someProp('handleKeyDown', (handle) => handle(view, event))
}

const select = (from: number, to = from) => editor().commands.setTextSelection({ from, to })
const caretToEnd = () => editor().commands.setTextSelection(editor().state.doc.content.size - 1)

/** Кнопка чи пункт за доступною назвою: спершу у відкритій панелі, а вона в `<body>`, тоді в редакторі. */
function control(name: string): HTMLElement {
  const panelId = document.querySelector('[aria-expanded="true"][aria-controls]')?.getAttribute('aria-controls')
  for (const area of [panelId && document.getElementById(panelId), mounted!.host]) {
    const found = area && Array.from(area.querySelectorAll<HTMLElement>('button')).find(
      (element) => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === name,
    )
    if (found) return found
  }
  throw new Error(`Немає кнопки «${name}»`)
}

async function click(name: string) {
  control(name).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  await settle()
}

async function settle() {
  for (let index = 0; index < 4; index += 1) await nextTick()
}

describe('UiRichTextEditor: документ і модель', () => {
  it('посилання лишається при завантаженні, а javascript: — ні', async () => {
    await open('<p><a href="https://a.ua/x">сайт</a> <a href="javascript:alert(1)">зло</a></p>')
    caretToEnd()
    type('!')
    expect(updates.at(-1)).toBe('<p><a href="https://a.ua/x">сайт</a> зло!</p>')
  })

  it('чужому посиланню в новій вкладці додає rel', async () => {
    await open('<p><a href="https://a.ua" target="_blank">сайт</a></p>')
    expect(editor().getHTML()).toContain('rel="noopener noreferrer nofollow"')
  })

  // Те саме в `simple`: поле коротке, а документ у ньому може бути будь-який.
  it.each(['full', 'simple'] as const)('вміст переживає завантаження: %s', async (mode) => {
    const html = [
      '<p class="typography-lead">Вступ</p>',
      '<p style="text-align: justify;"><span style="color: var(--danger);">колір</span> <mark style="background-color: #fef08a;">маркер</mark> H<sub>2</sub>O x<sup>2</sup></p>',
      '<blockquote data-blockquote-type="warning"><p>Увага</p></blockquote>',
      '<blockquote data-blockquote-type="danger" data-show-icon="false"><p>Без іконки</p></blockquote>',
      '<blockquote><p>Звичайна</p></blockquote>',
      '<table><tbody><tr><th colspan="2"><p>Назва</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></tbody></table>',
      '<p>до <img src="https://a.ua/x.png" alt="опис"> після</p>',
      '<p><img src="data:image/png;base64,AAAA" alt=""></p>',
    ].join('')
    await open(html, { mode })
    expect(editor().getHTML()).toBe(html)
    expect(updates).toEqual([])
  })

  it('старі назви типів цитат читаються як нові', async () => {
    await open('<blockquote data-blockquote-type="note"><p>а</p></blockquote><blockquote data-blockquote-type="tip"><p>б</p></blockquote>')
    expect(editor().getHTML()).toContain('data-blockquote-type="info"')
    expect(editor().getHTML()).toContain('data-blockquote-type="success"')
    // А в UiProse їх знають стилі: стаття з бази через редактор не проходить.
    const css = readFileSync('app/assets/css/ui-prose.css', 'utf8')
    for (const name of ['note', 'tip', 'caution']) expect(css).toContain(`[data-blockquote-type='${name}'])::before`)
  })

  it('ні завантаження, ні фокус, ні disabled із readonly не змінюють модель', async () => {
    await open('<h2>Заголовок</h2><ul><li>один</li></ul>')
    editor().view.focus()
    select(3)
    for (const props of [{ disabled: true }, { disabled: false }, { readonly: true }, { readonly: false }]) await set(props)
    expect(updates).toEqual([])
  })

  it('порожня модель і null не шлють нічого', async () => {
    await open(null)
    await set({ modelValue: '' })
    await set({ modelValue: undefined })
    expect(updates).toEqual([])
    type('а')
    expect(updates).toEqual(['<p>а</p>'])
  })

  it('поле має роль, назву і стан', async () => {
    await open('<p>а</p>', { ariaLabel: 'Опис' })
    expect(root().getAttribute('role')).toBe('textbox')
    expect(root().getAttribute('aria-multiline')).toBe('true')
    expect(root().getAttribute('aria-label')).toBe('Опис')
    expect(root().hasAttribute('aria-readonly')).toBe(false)

    await set({ readonly: true, ariaLabel: 'Опис товару' })
    expect(root().getAttribute('aria-readonly')).toBe('true')
    expect(root().getAttribute('aria-label')).toBe('Опис товару')
    expect(root().getAttribute('tabindex')).toBe('0')

    await set({ readonly: false, disabled: true })
    expect(root().hasAttribute('aria-readonly')).toBe(false)
    expect(root().getAttribute('aria-disabled')).toBe('true')
    expect(root().getAttribute('contenteditable')).toBe('false')
  })

  it('focus() діє вже з onMounted сторінки', async () => {
    mounted = await mountComponent(defineComponent({
      setup() {
        const field = ref<InstanceType<typeof UiRichTextEditor> | null>(null)
        onMounted(() => field.value!.focus())
        return () => h(UiRichTextEditor, { ref: field, modelValue: '<p>текст</p>' })
      },
    }), {})
    await vi.waitFor(() => expect(document.activeElement).toBe(root()))
  })

  it('на сервері рендериться без редактора і без помилок', async () => {
    const warn = vi.spyOn(console, 'warn')
    const html = await renderToString(h(UiRichTextEditor, { modelValue: '<p>текст</p>', maxChars: 10 }))
    expect(html).toContain('role="toolbar"')
    expect(html).not.toContain('contenteditable')
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('UiRichTextEditor: чужа зміна значення', () => {
  it('«Скасувати» після переходу на інший запис нічого не стирає', async () => {
    await open('<p>Запис А</p>')
    caretToEnd()
    editor().commands.deleteRange({ from: 1, to: 6 })
    await nextTick()
    await set({ modelValue: '<p>Запис Б</p>' })
    updates.length = 0
    expect(editor().can().undo()).toBe(false)
    press('z', { ctrlKey: true })
    expect(editor().getHTML()).toBe('<p>Запис Б</p>')
    expect(updates).toEqual([])

    caretToEnd()
    type('!')
    editor().commands.undo()
    expect(editor().getHTML()).toBe('<p>Запис Б</p>')
  })

  it('відлуння власного значення не чіпає ні історії, ні курсора', async () => {
    await open('<p>один</p><p>два</p>')
    select(3)
    type('Х')
    await settle()
    expect(editor().state.selection.from).toBe(4)
    expect(editor().can().undo()).toBe(true)
    // Той самий документ, інакше записаний: сервер відформатував HTML.
    await set({ modelValue: '<p>одХин</p>\n<p>два</p>\n' })
    expect(editor().state.selection.from).toBe(4)
    expect(editor().can().undo()).toBe(true)
  })

  it('зміна нижче курсора його не зсуває, вище — зсуває разом із текстом', async () => {
    await open('<p>Перший</p><p>Другий</p>')
    select(4)
    await set({ modelValue: '<p>Перший</p><p>Другий</p><p>від сервера</p>' })
    expect(editor().state.selection.from).toBe(4)
    await set({ modelValue: '<p>Нове</p><p>Перший</p><p>Другий</p><p>від сервера</p>' })
    expect(editor().state.selection.$from.parent.textContent).toBe('Перший')
    expect(editor().state.selection.$from.parentOffset).toBe(3)
  })

  it('щойно надрукований пробіл не зникає, а курсор не стрибає', async () => {
    await open('<p>Перший</p><p>Другий</p>')
    select(7)
    type(' ')
    await nextTick()
    // Застосунок дописав щось своє внизу.
    await set({ modelValue: `${editor().getHTML()}<p>від сервера</p>` })
    type('Х')
    expect(editor().getHTML()).toBe('<p>Перший Х</p><p>Другий</p><p>від сервера</p>')
    // Те саме значення, але з відступами: пробіл у кінці абзацу в ньому не зберігся.
    type(' ')
    await nextTick()
    await set({ modelValue: '<p>\n  Перший Х\n</p>\n<p>Другий</p>\n<p>від сервера</p>\n' })
    type('У')
    expect(editor().getHTML()).toBe('<p>Перший Х У</p><p>Другий</p><p>від сервера</p>')
  })

  it('зміни і вище, і нижче курсора водночас лишають його у своєму абзаці', async () => {
    await open('<p>а</p><p>Другий</p><p>в</p>')
    select(7)
    await set({ modelValue: '<h2>Заголовок</h2><p>а!</p><p>Другий</p><p>в!</p>' })
    type('Х')
    expect(editor().getHTML()).toBe('<h2>Заголовок</h2><p>а!</p><p>ДруХгий</p><p>в!</p>')
    // Змінився й сам абзац: лишаємося в ньому, якнайближче до того ж місця.
    await set({ modelValue: '<h2>Інший</h2><p>а!</p><p>Др</p><p>г</p>' })
    type('У')
    expect(editor().getHTML()).toBe('<h2>Інший</h2><p>а!</p><p>ДрУ</p><p>г</p>')
  })

  it('пробіли зі збереженого самим редактором відкриваються всі, а відступи шаблону — ні', async () => {
    await open('<p>два  пробіли </p><pre><code>а\n  б</code></pre>')
    expect(editor().getHTML()).toBe('<p>два  пробіли </p><pre><code>а\n  б</code></pre>')
    await set({ modelValue: '<ul>\n  <li>\n    один\n  </li>\n</ul>' })
    expect(editor().getHTML()).toBe('<ul><li><p>один</p></li></ul>')
  })

  it('повернення до попереднього запису показує саме його', async () => {
    await open('<p>А</p>')
    caretToEnd()
    type('1')
    await nextTick()
    await set({ modelValue: '<p>Б</p>' })
    await set({ modelValue: '<p>А1</p>' })
    expect(root().textContent).toBe('А1')
  })

  it('документ іншої будови замінюється цілком', async () => {
    await open('<ul><li><p>один</p></li><li><p>два</p></li></ul>')
    const next = '<table><tbody><tr><td><p>один</p></td><td><p>два</p></td></tr></tbody></table>'
    await set({ modelValue: next })
    expect(editor().getHTML()).toBe(next)
    expect(updates).toEqual([])
  })
})

describe('UiRichTextEditor: ліміт символів', () => {
  const counter = () => document.getElementById(root().getAttribute('aria-describedby')!)!.textContent!.trim()

  it('довший за ліміт документ не обрізається, але й не росте', async () => {
    await open('<p>ABCDEFGHIJ кінець</p>', { maxChars: 12 })
    editor().view.focus()
    caretToEnd()
    type('X')
    expect(updates).toEqual([])
    expect(counter()).toBe('17 / 12')
    press('Backspace')
    editor().commands.deleteRange({ from: 17, to: 18 })
    expect(updates.at(-1)).toBe('<p>ABCDEFGHIJ кінец</p>')
  })

  it('перехід на довший запис показує його, і правка лишається в ньому', async () => {
    await open('<p>Запис А</p>', { maxChars: 10 })
    await set({ modelValue: '<p>Запис Б: дуже довгий текст</p>' })
    expect(root().textContent).toBe('Запис Б: дуже довгий текст')
    editor().commands.deleteRange({ from: 1, to: 7 })
    expect(updates.at(-1)).toBe('<p>Б: дуже довгий текст</p>')
  })

  it('ліміт міняється на ходу', async () => {
    await open('<p>abc</p>', { maxChars: 5 })
    caretToEnd()
    type('defgh')
    expect(root().textContent).toBe('abcde')
    await set({ maxChars: 8 })
    type('fghij')
    expect(root().textContent).toBe('abcdefgh')
    await nextTick()
    expect(counter()).toBe('8 / 8')
    await set({ maxChars: undefined })
    type('ij')
    expect(root().textContent).toBe('abcdefghij')
  })

  it('вставка обрізається до того, що вміщується', async () => {
    await open('<p>abc</p>', { maxChars: 8 })
    caretToEnd()
    editor().view.pasteText('1234567890')
    expect(editor().getHTML()).toBe('<p>abc12345</p>')
    editor().commands.undo()
    expect(editor().getHTML()).toBe('<p>abc</p>')
  })

  it('вставка в середину лишає текст після курсора, а емодзі не ріжеться навпіл', async () => {
    await open('<p>abcd</p>', { maxChars: 9 })
    select(3)
    editor().view.pasteHTML('<p>12</p><p>34😀😀</p>')
    expect(editor().state.doc.textContent).toBe('ab1234cd')
  })

  it('заміна виділеного в повному полі працює', async () => {
    await open('<p>abcde</p>', { maxChars: 5 })
    select(2, 4)
    type('X')
    expect(root().textContent).toBe('aXde')
  })

  it('Backspace після автозаміни на самому ліміті не застрягає', async () => {
    await open('<p>ab</p>', { maxChars: 4 })
    caretToEnd()
    type('...')
    expect(root().textContent).toBe('ab…')
    // Перший скасував би автозаміну, але «ab...» довше за ліміт.
    expect(press('Backspace')).toBe(true)
    expect(root().textContent).toBe('ab…')
    // Другий уже звичайний: його виконує сам браузер.
    expect(press('Backspace')).toBe(false)
  })
})

describe('UiRichTextEditor: панель інструментів', () => {
  const html = () => editor().getHTML()
  const input = (label: string) =>
    Array.from(document.querySelectorAll('label')).find((element) => element.textContent?.trim() === label)?.control as HTMLInputElement

  async function fill(label: string, value: string) {
    input(label).value = value
    input(label).dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
  }

  async function submit() {
    document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await settle()
  }

  it('кнопки накладають і знімають форматування', async () => {
    await open('<p>текст</p>')
    for (const [name, tag] of [['Жирний', 'strong'], ['Курсив', 'em'], ['Підкреслений', 'u'], ['Закреслений', 's'], ['Код', 'code'], ['Верхній індекс', 'sup'], ['Нижній індекс', 'sub']] as const) {
      editor().commands.selectAll()
      await click(name)
      expect(html()).toBe(`<p><${tag}>текст</${tag}></p>`)
      expect(control(name).getAttribute('aria-pressed')).toBe('true')
      await click(name)
      expect(html()).toBe('<p>текст</p>')
    }
  })

  it('верхній і нижній індекс заступають один одного', async () => {
    await open('<p>x2</p>')
    select(2, 3)
    await click('Верхній індекс')
    await click('Нижній індекс')
    expect(html()).toBe('<p>x<sub>2</sub></p>')
  })

  it('меню стилів показує поточний і міняє його, не чіпаючи вирівнювання', async () => {
    await open('<p style="text-align: center;">один</p><p>два</p>')
    editor().commands.selectAll()
    await click('Стиль абзацу: Абзац')
    await click('Вступний')
    expect(html()).toBe('<p class="typography-lead" style="text-align: center;">один</p><p class="typography-lead">два</p>')
    await click('Стиль абзацу: Вступний')
    await click('Заголовок 2')
    expect(html()).toBe('<h2 style="text-align: center;">один</h2><h2>два</h2>')
    await click('Стиль абзацу: Заголовок 2')
    await click('Абзац')
    expect(html()).toBe('<p style="text-align: center;">один</p><p>два</p>')
  })

  it('Enter після вступного абзацу починає звичайний', async () => {
    await open('<p class="typography-lead">вступ</p>')
    caretToEnd()
    press('Enter')
    type('далі')
    expect(html()).toBe('<p class="typography-lead">вступ</p><p>далі</p>')
  })

  it('колір — токеном, маркер — зовні кольору, скидання прибирає обидва', async () => {
    await open('<p>текст</p>')
    editor().commands.selectAll()
    await click('Колір тексту')
    await click('Небезпека')
    await click('Маркер')
    await click('Жовтий')
    expect(html()).toBe('<p><mark style="background-color: #fef08a;"><span style="color: var(--danger);">текст</span></mark></p>')
    await click('Колір тексту')
    await click('Скинути колір')
    await click('Маркер')
    await click('Скинути колір')
    expect(html()).toBe('<p>текст</p>')
  })

  it('цитата: тип, іконка, зняття', async () => {
    await open('<p>один</p><p>два</p>')
    editor().commands.selectAll()
    await click('Цитата')
    await click('Інформація')
    expect(html()).toBe('<blockquote data-blockquote-type="info"><p>один</p><p>два</p></blockquote>')
    await click('Цитата')
    await click('Показувати іконку')
    expect(html()).toContain('data-blockquote-type="info" data-show-icon="false"')
    await click('Цитата')
    await click('Звичайна')
    expect(html()).toBe('<blockquote><p>один</p><p>два</p></blockquote>')
    select(3)
    await click('Цитата')
    await click('Прибрати цитату')
    expect(html()).toBe('<p>один</p><p>два</p>')
  })

  it('цитата навколо списку бере його цілком', async () => {
    await open('<ul><li><p>один</p></li><li><p>два</p></li></ul>', { mode: 'simple' })
    select(4)
    await click('Цитата')
    expect(html()).toBe('<blockquote><ul><li><p>один</p></li><li><p>два</p></li></ul></blockquote>')
    await click('Цитата')
    expect(html()).toBe('<ul><li><p>один</p></li><li><p>два</p></li></ul>')
  })

  it('вирівнювання: по ширині пишеться стилем, типове — ні', async () => {
    await open('<p>текст</p>')
    await click('Вирівнювання')
    await click('По ширині')
    expect(html()).toBe('<p style="text-align: justify;">текст</p>')
    await click('Вирівнювання')
    await click('По лівому краю')
    expect(html()).toBe('<p>текст</p>')
  })

  it('прибирання форматування лишає посилання', async () => {
    await open('<h2 style="text-align: right;"><strong>а</strong> <a href="https://a.ua">сайт</a></h2>')
    editor().commands.selectAll()
    await click('Прибрати форматування')
    expect(html()).toBe('<p>а <a href="https://a.ua">сайт</a></p>')
  })

  it('посилання: перевірка адреси, нова вкладка, текст після нього', async () => {
    await open('<p>наш сайт</p>')
    select(5, 9)
    await click('Посилання')
    await fill('Адреса', 'javascript:alert(1)')
    await submit()
    expect(document.querySelector('[role="alert"]')!.textContent).toContain('Перевірте адресу')
    expect(html()).toBe('<p>наш сайт</p>')
    await fill('Адреса', 'example.com')
    expect(document.querySelector('[role="alert"]')).toBeNull()
    input('Відкривати в новій вкладці').click()
    await submit()
    type('!')
    expect(html()).toBe('<p>наш <a target="_blank" rel="noopener noreferrer nofollow" href="https://example.com">сайт</a>!</p>')
  })

  it('посилання: форма заповнена наявним, зберігає й прибирає його цілком', async () => {
    await open('<p><a href="https://a.ua" target="_blank">довгий <strong>текст</strong></a> далі</p>')
    select(3)
    await click('Посилання')
    expect(input('Адреса').value).toBe('https://a.ua')
    expect(input('Відкривати в новій вкладці').checked).toBe(true)
    await fill('Адреса', '/сторінка')
    input('Відкривати в новій вкладці').click()
    await submit()
    expect(html()).toBe('<p><a href="/сторінка">довгий <strong>текст</strong></a> далі</p>')
    select(3)
    await click('Посилання')
    await click('Прибрати посилання')
    expect(html()).toBe('<p>довгий <strong>текст</strong> далі</p>')
  })

  it('зображення: адреса й опис, заміна виділеного', async () => {
    await open('<p>текст</p>')
    caretToEnd()
    await click('Зображення')
    await fill('Адреса зображення', 'data:image/png;base64,AAAA')
    await submit()
    expect(document.querySelector('[role="alert"]')!.textContent).toContain('Перевірте адресу')
    await fill('Адреса зображення', 'a.ua/x.png')
    await fill('Опис зображення', ' Логотип ')
    await submit()
    expect(html()).toBe('<p>текст<img src="https://a.ua/x.png" alt="Логотип"></p>')
    editor().commands.setNodeSelection(6)
    await click('Зображення')
    expect(input('Опис зображення').value).toBe('Логотип')
    await fill('Опис зображення', '')
    await submit()
    expect(html()).toBe('<p>текст<img src="https://a.ua/x.png" alt=""></p>')
  })

  it('таблиця: вставка, рядки, колонки, заголовки, об’єднання, видалення', async () => {
    const shape = () => Array.from(root().querySelectorAll('tr'), (row) => Array.from(row.children, (cell) => cell.localName).join(' '))
    const act = async (name: string) => {
      await click('Таблиця')
      await click(name)
    }
    await open('<p>текст</p>')
    caretToEnd()
    await click('Вставити таблицю')
    expect(shape()).toEqual(['th th th', 'td td td', 'td td td'])
    // Текст лишився, а під таблицею є рядок, куди поставити курсор.
    expect(html()).toMatch(/^<p>текст<\/p><table>.*<\/table><p><\/p>$/)
    type('а')
    expect(press('Tab')).toBe(true)
    type('б')
    expect(html()).toContain('<tr><th><p>а</p></th><th><p>б</p></th><th><p></p></th></tr>')

    await act('Рядок нижче')
    await act('Колонка праворуч')
    expect(shape()).toEqual(['th th th th', 'td td td td', 'td td td td', 'td td td td'])
    await act('Видалити колонку')
    await act('Рядок заголовків')
    expect(shape()[0]).toBe('td td td')
    const cells: number[] = []
    editor().state.doc.descendants((node, pos) => {
      if (node.type.name === 'tableCell') cells.push(pos)
    })
    editor().commands.setCellSelection({ anchorCell: cells[0]!, headCell: cells[1] })
    await act("Об'єднати або розділити")
    expect(html()).toContain('<td colspan="2">')
    await act('Видалити таблицю')
    expect(html()).toBe('<p>текст</p><p></p>')
  })

  it('клавіші: посилання, блок коду на українській розкладці, індекс — лише у full', async () => {
    await open('<p>текст</p>')
    const ctrl = (key: string, init: KeyboardEventInit = {}) => press(key, { ctrlKey: true, ...init })

    // У Windows Ctrl+Alt+C на українській розкладці дає кириличну «с».
    ctrl('\u0441', { altKey: true })
    expect(html()).toBe('<pre><code>текст</code></pre>')
    ctrl('c', { altKey: true })
    expect(html()).toBe('<p>текст</p>')

    editor().commands.selectAll()
    ctrl('.')
    expect(html()).toBe('<p><sup>текст</sup></p>')
    ctrl('.')
    await set({ mode: 'simple' })
    ctrl('.')
    expect(html()).toBe('<p>текст</p>')

    expect(ctrl('k')).toBe(true)
    await settle()
    expect(input('Адреса')).toBeTruthy()
  })

  it('simple: лише базові інструменти', async () => {
    await open('<p>текст</p>', { mode: 'simple' })
    const names = Array.from(mounted!.host.querySelector('[role="toolbar"]')!.querySelectorAll('button'), (button) => button.getAttribute('aria-label'))
    expect(names).toEqual([
      'Скасувати', 'Повторити', 'Стиль абзацу: Абзац', 'Жирний', 'Курсив', 'Підкреслений', 'Закреслений', 'Код',
      'Посилання', 'Маркований список', 'Нумерований список', 'Цитата', 'Блок коду', 'Роздільник', 'Прибрати форматування',
    ])
  })

  it('телефон: ходові дії — в ряду, посилання відкриває шторку одразу на формі', async () => {
    await open('<p>текст</p>')
    const row = mounted!.host.querySelectorAll('[role="toolbar"]')[1]!
    const buttons = Array.from(row.querySelectorAll('button'))
    expect(buttons.map((button) => button.getAttribute('aria-label')))
      .toEqual(['Скасувати', 'Жирний', 'Курсив', 'Маркований список', 'Посилання', 'Ще'])

    buttons[3]!.click()
    await settle()
    expect(html()).toBe('<ul><li><p>текст</p></li></ul>')
    buttons[0]!.click()
    await settle()
    expect(html()).toBe('<p>текст</p>')

    buttons[4]!.click()
    await settle()
    expect(document.querySelector('[role="dialog"]')!.getAttribute('aria-labelledby')).toBeTruthy()
    expect(input('Адреса')).toBeTruthy()
  })

  it('одна зупинка Tab, далі стрілки, Home і End', async () => {
    await open('<p>текст</p>')
    const bar = mounted!.host.querySelector('[role="toolbar"]')!
    const buttons = Array.from(bar.querySelectorAll('button'))
    const go = (key: string) => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      return buttons.indexOf(document.activeElement as HTMLButtonElement)
    }
    expect(bar.getAttribute('aria-label')).toBe('Форматування')
    expect(buttons.filter((button) => button.tabIndex === 0)).toEqual([buttons[0]])
    buttons[0]!.focus()
    expect(go('ArrowRight')).toBe(1)
    expect(go('End')).toBe(buttons.length - 1)
    expect(go('ArrowRight')).toBe(0)
    expect(go('ArrowLeft')).toBe(buttons.length - 1)
    expect(go('Home')).toBe(0)
    expect(go('ArrowRight')).toBe(1)
    expect(buttons.filter((button) => button.tabIndex === 0)).toEqual([buttons[1]])
  })

  it.each(['disabled', 'readonly'])('%s: ні кнопки, ні клавіші не діють', async (state) => {
    await open('<p>текст</p>', { [state]: true })
    expect(mounted!.host.querySelector('fieldset')!.disabled).toBe(true)
    // happy-dom не знає, що <fieldset> вимикає кнопки, тож тут перевіряється й друга межа — у самих командах.
    for (const button of mounted!.host.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')) button.click()
    root().dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }))
    root().dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true }))
    await settle()
    expect(document.querySelector('form')).toBeNull()
    expect(updates).toEqual([])
  })

  it('відкрита форма зникає, коли поле вимикають', async () => {
    await open('<p>текст</p>')
    await click('Посилання')
    expect(control('Посилання').getAttribute('aria-expanded')).toBe('true')
    await set({ disabled: true })
    await settle()
    expect(control('Посилання').getAttribute('aria-expanded')).toBe('false')
  })

  it('Escape у тексті лишається сторінці: модалка навколо має закритися', async () => {
    await open('<p>текст</p>')
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    root().dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
})

describe('UiRichTextEditor: вставка з буфера', () => {
  const paste = async (html: string, mode: 'simple' | 'full' = 'full') => {
    await open('', { mode })
    editor().view.pasteHTML(html)
    return editor().getHTML()
  }

  it('чужі кольори зникають, форматування лишається', async () => {
    expect(await paste('<p style="color: #000; font-family: Arial"><span style="color: rgb(0,0,0)">а</span> <b>б</b> <span style="color: var(--danger)">в</span></p>'))
      .toBe('<p>а <strong>б</strong> <span style="color: var(--danger);">в</span></p>')
    expect(cleanPastedHtml('<mark style="background-color: #000">а</mark>', 'full')).toBe('<mark>а</mark>')
  })

  it('зображення: адреса лишається, data:, blob: і file: — ні', async () => {
    expect(await paste('<p>а<img src="https://a.ua/x.png"><img src="data:image/png;base64,AA"><img src="blob:https://a.ua/1"><img src="file:///x.png"></p>'))
      .toBe('<p>а<img src="https://a.ua/x.png"></p>')
  })

  it('simple: таблиця стає абзацами, зображення й кольори зникають', async () => {
    expect(await paste('<h2 style="text-align:center">З</h2><table><tr><td>1</td><td><p>2</p></td></tr></table><p class="typography-lead"><mark>м</mark><img src="https://a.ua/x.png"><span style="color: var(--danger)">к</span></p>', 'simple'))
      .toBe('<h2>З</h2><p>1</p><p>2</p><p>мк</p>')
  })

  it('посилання: повна адреса стає посиланням, file.txt і щось.ua — ні', async () => {
    await open('')
    type('https://a.ua/x file.txt щось.ua site.com ')
    expect(editor().getHTML()).toBe('<p><a href="https://a.ua/x">https://a.ua/x</a> file.txt щось.ua site.com </p>')
    await set({ modelValue: '<p>сайт</p>' })
    editor().commands.selectAll()
    editor().view.pasteText('https://b.ua')
    expect(editor().getHTML()).toBe('<p><a href="https://b.ua">сайт</a></p>')
  })
})

describe('UiRichTextEditor: файли', () => {
  const image = (name: string) => new File(['x'], name, { type: 'image/png' })

  function drop(kind: 'paste' | 'drop', files: File[], html = '') {
    const event = new Event(kind, { bubbles: true, cancelable: true })
    const data = { files, types: files.length ? ['Files'] : [], getData: (type: string) => (type === 'text/html' ? html : '') }
    Object.defineProperty(event, kind === 'paste' ? 'clipboardData' : 'dataTransfer', { value: data })
    editor().view.posAtCoords = () => ({ pos: 1, inside: 0 })
    root().dispatchEvent(event)
    return event
  }

  /** `uploadImage`, чиї проміси вирішує сам тест. */
  function uploader() {
    const calls = new Map<string, { resolve: (src: string) => void; reject: (error: Error) => void }>()
    const uploadImage = (file: File) => new Promise<string>((resolve, reject) => calls.set(file.name, { resolve, reject }))
    return { calls, uploadImage }
  }

  const notice = () => mounted!.host.querySelector('[role="status"].flex-1')!.textContent!.trim()

  it('файли стають у порядку вибору, а не в порядку завантаження', async () => {
    const { calls, uploadImage } = uploader()
    await open('<p>текст</p>', { uploadImage })
    caretToEnd()
    expect(drop('paste', [image('1.png'), image('2.png')]).defaultPrevented).toBe(true)
    await nextTick()
    expect(root().querySelectorAll('.rte-upload')).toHaveLength(2)
    expect(notice()).toContain('Завантаження зображення')
    expect(updates).toEqual([])
    type(' далі')
    calls.get('2.png')!.resolve('/2.png')
    await vi.waitFor(() => expect(updates.at(-1)).toBe('<p>текст далі</p>'))
    calls.get('1.png')!.resolve('/1.png')
    await vi.waitFor(() => expect(updates.at(-1)).toBe('<p>текст<img src="/1.png" alt=""><img src="/2.png" alt=""> далі</p>'))
    await nextTick()
    expect(root().querySelector('.rte-upload')).toBeNull()
    expect(notice()).toBe('')
  })

  it('помилку видно, документ не змінюється', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { calls, uploadImage } = uploader()
    await open('<p>текст</p>', { uploadImage })
    drop('drop', [image('1.png')])
    calls.get('1.png')!.reject(new Error('500'))
    await vi.waitFor(() => expect(notice()).toBe('Не вдалося завантажити зображення'))
    expect(root().querySelector('.rte-upload')).toBeNull()
    expect(updates).toEqual([])
    expect(log).toHaveBeenCalled()
    await click('Закрити')
    expect(notice()).toBe('')
    log.mockRestore()
  })

  it('завантаження не влітає в інший запис', async () => {
    const { calls, uploadImage } = uploader()
    await open('<p>А</p>', { uploadImage })
    drop('paste', [image('1.png')])
    await set({ modelValue: '<p>Б</p>' })
    calls.get('1.png')!.resolve('/1.png')
    await settle()
    await settle()
    expect(editor().getHTML()).toBe('<p>Б</p>')
    expect(updates).toEqual([])
  })

  it('у вимкненому полі готове зображення чекає, доки його ввімкнуть', async () => {
    const { calls, uploadImage } = uploader()
    await open('<p>А</p>', { uploadImage })
    caretToEnd()
    drop('paste', [image('1.png')])
    await set({ disabled: true })
    calls.get('1.png')!.resolve('/1.png')
    await settle()
    await settle()
    expect(updates).toEqual([])
    await set({ disabled: false })
    await vi.waitFor(() => expect(updates.at(-1)).toBe('<p>А<img src="/1.png" alt=""></p>'))
  })

  it.each([
    ['без uploadImage', {}, image('1.png'), 'Файл сюди не додати. Вставте зображення за адресою'],
    ['не зображення', { uploadImage: () => Promise.resolve('/x') }, new File(['x'], 'a.pdf', { type: 'application/pdf' }), 'Сюди можна додати лише зображення'],
    ['simple', { mode: 'simple', uploadImage: () => Promise.resolve('/x') }, image('1.png'), 'Файли сюди не додаються'],
  ])('%s: файл не зникає мовчки', async (_name, props, file, text) => {
    await open('<p>текст</p>', props)
    expect(drop('drop', [file]).defaultPrevented).toBe(true)
    await settle()
    expect(notice()).toBe(text)
    expect(updates).toEqual([])
  })

  it('знімок таблиці поруч із її HTML не заступає саму таблицю', async () => {
    const uploadImage = vi.fn(() => Promise.resolve('/x'))
    await open('', { uploadImage })
    drop('paste', [image('excel.png')], '<table><tr><td>1</td></tr></table>')
    expect(uploadImage).not.toHaveBeenCalled()
  })
})

describe('адреси', () => {
  it.each([
    ['example.com', 'https://example.com'],
    ['  example.com/шлях?a=1#b ', 'https://example.com/шлях?a=1#b'],
    ['localhost:3000', 'https://localhost:3000'],
    ['https://a.ua/x y', 'https://a.ua/x%20y'],
    ['HTTP://A.UA', 'HTTP://A.UA'],
    ['mailto:a@b.ua', 'mailto:a@b.ua'],
    ['a@b.ua', 'mailto:a@b.ua'],
    ['tel:+380 44 123 45 67', 'tel:+380441234567'],
    ['/сторінка', '/сторінка'],
    ['../файл', '../файл'],
    ['#розділ', '#розділ'],
    ['?q=1', '?q=1'],
  ])('посилання: %s → %s', (input, expected) => {
    expect(normalizeHref(input)).toBe(expected)
  })

  it.each([
    '', '   ', 'слово', 'два слова', 'javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' java\nscript:alert(1)',
    '\u0001javascript:alert(1)', 'data:text/html,<script>', 'vbscript:x', 'file:///etc/passwd', 'a.b c.d',
  ])('не посилання: %j', (input) => {
    expect(normalizeHref(input)).toBeNull()
  })

  it('зображення — лише http, https і відносні шляхи', () => {
    expect(normalizeImageSrc('a.ua/x.png')).toBe('https://a.ua/x.png')
    expect(normalizeImageSrc('/x.png')).toBe('/x.png')
    for (const src of ['data:image/png;base64,AA', 'blob:https://a.ua/1', 'file:///x.png', 'mailto:a@b.ua', 'x']) {
      expect(normalizeImageSrc(src)).toBeNull()
    }
  })
})

describe('RichTextEditor: сторінка документації й підписи', () => {
  const FOLDER = 'app/components/ui/rich-text-editor'
  const files = [
    'app/components/ui/UiRichTextEditor.vue',
    ...readdirSync(FOLDER, { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.(?:vue|ts)$/.test(name))
      .map((name) => join(FOLDER, name).replaceAll('\\', '/')),
  ]
  const sources = Object.fromEntries(files.map((file) => [file, readFileSync(file, 'utf8')]))
  const page = readFileSync('content/docs/components/rich-text-editor.md', 'utf8')
  const codes = (text: string) => Array.from(text.matchAll(/`([^`]+)`/g), (match) => match[1]!)

  it('команда встановлення — рівно ті пакети, які імпортує код, у версіях проєкту', () => {
    const imported = new Set(['@tiptap/core', '@tiptap/pm'])
    for (const source of Object.values(sources)) {
      for (const match of source.matchAll(/from '(@[\w-]+\/[\w-]+)/g)) imported.add(match[1]!)
    }
    const versions = JSON.parse(readFileSync('package.json', 'utf8')).dependencies as Record<string, string>
    const listed = page.match(/^bun add (.+)$/m)![1]!.split(' ')
    expect(listed.toSorted()).toEqual([...imported].toSorted().map((name) => `${name}@${versions[name]}`))
    expect(JSON.parse(page.match(/^\{ "overrides".+$/m)![0]).overrides).toEqual({
      '@tiptap/core': versions['@tiptap/core'],
      '@tiptap/pm': versions['@tiptap/pm'],
    })
  })

  it('dependsOn містить кожен файл теки редактора', () => {
    for (const file of files.slice(1)) expect(page).toContain(`  - ${file}\n`)
  })

  it('перелік для санітайзера — рівно те, що редактор уміє записати', async () => {
    await open([
      '<p class="typography-lead" style="text-align: center">а</p><p class="typography-small">а</p><p class="typography-muted">а</p><p class="typography-caption">а</p>',
      ...[1, 2, 3, 4, 5, 6].map((level) => `<h${level} style="text-align: right">а</h${level}>`),
      '<p><strong>а</strong><em>а</em><u>а</u><s>а</s><code>а</code><sub>а</sub><sup>а</sup><br>а</p><hr><pre><code class="language-js">а</code></pre>',
      '<ul><li>а</li></ul><ol start="3" type="a"><li>а</li></ol><blockquote data-blockquote-type="info" data-show-icon="false"><p>а</p></blockquote>',
      '<p><span style="color: var(--danger)">а</span><mark style="background-color: #fef08a">а</mark><a href="/а" target="_blank" title="а">а</a></p>',
      '<p><img src="/а" alt="а" title="а" width="10" height="10"></p>',
      '<table><tr><th colspan="2" rowspan="2" style="text-align: center">а</th></tr><tr><td colspan="2" rowspan="2" style="text-align: center">а</td></tr></table>',
    ].join(''))

    // Документ справді містить усе, що є в схемі: нове розширення не пройде повз перелік.
    const used = new Set(['doc', 'text'])
    editor().state.doc.descendants((node) => {
      used.add(node.type.name)
      node.marks.forEach((mark) => used.add(mark.type.name))
    })
    expect([...used].toSorted()).toEqual([...Object.keys(editor().schema.nodes), ...Object.keys(editor().schema.marks)].toSorted())

    const written: Record<string, Set<string>> = {}
    const classes = new Set<string>()
    const properties = new Set<string>()
    for (const element of new DOMParser().parseFromString(editor().getHTML(), 'text/html').body.querySelectorAll<HTMLElement>('*')) {
      const attributes = (written[element.localName] ??= new Set())
      element.getAttributeNames().forEach((name) => attributes.add(name))
      element.classList.forEach((name) => classes.add(name.replace(/^(language-).+/, '$1*')))
      for (const part of (element.getAttribute('style') ?? '').split(';')) if (part.trim()) properties.add(part.split(':')[0]!.trim())
    }

    const section = page.split('\n## Санітизація')[1]!.split('\n## ')[0]!
    const documented: Record<string, string[]> = {}
    for (const [, tags, attributes] of section.matchAll(/^\| (`.+?) \|(.*)\|$/gm)) {
      for (const tag of codes(tags!)) documented[tag] = codes(attributes!).toSorted()
    }
    expect(Object.fromEntries(Object.entries(written).map(([tag, names]) => [tag, [...names].toSorted()]))).toEqual(documented)
    expect(codes(section.match(/\*\*Класи:\*\*([\s\S]+?)\n- /)![1]!).filter((name) => name !== 'code').toSorted()).toEqual([...classes].toSorted())
    expect(codes(section.match(/\*\*Властивості `style`:\*\*(.+)/)![1]!).toSorted()).toEqual([...properties].toSorted())
  })

  it('немає ні підписів, ні іконок, яких ніхто не показує', () => {
    const code = Object.entries(sources).filter(([file]) => !/labels\.ts$|icons\.ts$/.test(file)).map(([, source]) => source).join('\n')
    const unusedLabels = Object.keys(RTE_LABELS_UK).filter((key) => !new RegExp(`\\bl(?:\\.value)?\\.${key}\\b|['"]${key}['"]`).test(code))
    expect(unusedLabels).toEqual([])
    const unusedIcons = Object.keys(RTE_ICONS).filter((name) => !new RegExp(`['"]${name}['"]`).test(code))
    expect(unusedIcons).toEqual([])
  })
})
