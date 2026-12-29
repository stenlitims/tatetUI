import {
  Extension,
  InputRule,
  getChangedRanges,
  getStyleProperty,
  type AnyExtension,
  type KeyboardShortcutCommand,
} from '@tiptap/core'
import type { Transaction } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder, Selection } from '@tiptap/extensions'
import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import TextAlign from '@tiptap/extension-text-align'
import { Color, TextStyle } from '@tiptap/extension-text-style'
import Typography from '@tiptap/extension-typography'
import { cleanPastedHtml, OUTSIDE, textLength } from './content'
import { NEW_TAB_REL } from './href'
import { UploadPlaceholders } from './uploads'

/** Стилі абзацу з `ui-prose.css`: клас `typography-<назва>`. */
export const PARAGRAPH_STYLES = ['lead', 'small', 'muted', 'caption'] as const

/** Типи цитат з `ui-prose.css`: атрибут `data-blockquote-type`. */
export const QUOTE_TYPES = ['quote', 'info', 'success', 'warning', 'danger'] as const
export type QuoteType = (typeof QUOTE_TYPES)[number]

/** Назви зі старих документів. Читаються, але зберігаються вже під новою. */
const QUOTE_ALIASES: Record<string, QuoteType> = { note: 'info', tip: 'success', caution: 'warning' }

function parseQuoteType(element: HTMLElement): QuoteType | null {
  const value = element.getAttribute('data-blockquote-type') ?? ''
  return QUOTE_TYPES.find((type) => type === value) ?? QUOTE_ALIASES[value] ?? null
}

/*
 * Атрибути, яких немає в стандартних розширеннях.
 *
 * Без них редактор мовчки зрізав стилі абзаців і типи цитат: документ
 * відкривався вже звичайним, а перша ж літера зберігала його таким.
 */
const ProseAttributes = Extension.create({
  name: 'proseAttributes',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph'],
        attributes: {
          typography: {
            default: null,
            // Після вступного абзацу чи підпису Enter починає звичайний текст.
            keepOnSplit: false,
            parseHTML: (element) =>
              PARAGRAPH_STYLES.find((name) => element.classList.contains(`typography-${name}`)) ?? null,
            renderHTML: ({ typography }) => (typography ? { class: `typography-${typography}` } : {}),
          },
        },
      },
      {
        types: ['blockquote'],
        attributes: {
          quoteType: {
            default: null,
            parseHTML: parseQuoteType,
            renderHTML: ({ quoteType }) => (quoteType ? { 'data-blockquote-type': quoteType } : {}),
          },
          showIcon: {
            default: true,
            parseHTML: (element) => element.getAttribute('data-show-icon') !== 'false',
            renderHTML: ({ quoteType, showIcon }) => (quoteType && !showIcon ? { 'data-show-icon': 'false' } : {}),
          },
        },
      },
      {
        // Чуже посилання з target="_blank", але без rel, віддавало б сторінці opener.
        types: ['link'],
        attributes: {
          rel: {
            default: null,
            parseHTML: (element) =>
              element.getAttribute('rel') ?? (element.getAttribute('target') === '_blank' ? NEW_TAB_REL : null),
          },
        },
      },
    ]
  },
})

/*
 * Маркер ЗОВНІ кольору тексту (`<mark><span>`), тому пріоритет вищий за 101 у
 * TextStyle. Навпаки правило `mark { color }` перебивало б колір, який людина
 * щойно обрала.
 *
 * У стилі — лише тло: типове `color: inherit` повертало тексту колір теми, і в
 * темній він ставав білим по світло-жовтому.
 */
const Marker = Highlight.extend({
  priority: 102,
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('data-color') || getStyleProperty(element, 'background-color') || element.style.backgroundColor || null,
        renderHTML: ({ color }: { color?: string | null }) => (color ? { style: `background-color: ${color}` } : {}),
      },
    }
  },
})

/** Лише `<span>` із кольором: порожня обгортка від чужих стилів у документ не потрапляє. */
const InlineColor = TextStyle.extend({
  parseHTML() {
    return [{
      tag: 'span',
      consuming: false,
      getAttrs: (element) => (element.style.color ? {} : false),
    }]
  },
})

/*
 * Зображення — частина рядка, а не окремий блок: так `<p>текст <img></p>` і
 * зображення в посиланні відкриваються без втрат, а вирівнює їх абзац.
 *
 * `allowBase64` стосується лише того, що вже лежить у базі: без нього старий
 * документ відкривався без картинок, і перша правка стирала їх назавжди. Нові
 * `data:` не потрапляють: вставку чистить `cleanPastedHtml`, форма їх відхиляє.
 */
const InlineImage = Image.extend({
  // `![опис](адреса)` обходив би перевірку адреси.
  addInputRules: () => [],
}).configure({ inline: true, allowBase64: true })

/*
 * Таблиця без службової розмітки. Стандартний вивід додає `min-width`,
 * `<colgroup>` і `colspan="1"` на кожну комірку, а в редакторі ще й обгортку,
 * якої на публічній сторінці немає, — тобто виглядала б там інакше.
 */
const PlainTable = Table.extend({
  renderHTML: ({ HTMLAttributes }) => ['table', HTMLAttributes, ['tbody', 0]],
}).configure({ View: null })

function plainCell<T extends typeof TableCell | typeof TableHeader>(cell: T): T {
  return cell.extend({
    addAttributes() {
      const attributes: Record<string, object> = this.parent?.() ?? {}
      const span = (name: 'colspan' | 'rowspan') => ({
        ...attributes[name],
        renderHTML: (values: Record<string, unknown>) => (Number(values[name]) > 1 ? { [name]: values[name] } : {}),
      })
      return { ...attributes, colspan: span('colspan'), rowspan: span('rowspan') }
    },
  }) as T
}

/** Відрізає від щойно вставленого `excess` символів з кінця. `false` — нічого не лишилося. */
function trimInserted(tr: Transaction, excess: number): boolean {
  const ranges = getChangedRanges(tr).map((range) => range.newRange)
  const from = Math.min(...ranges.map((range) => range.from))
  const to = Math.max(...ranges.map((range) => range.to))
  const inserted = tr.doc.textBetween(from, to)
  let keep = inserted.length - excess
  // Емодзі — дві одиниці: половина показалася б як «�».
  if (keep > 0 && /[\ud800-\udbff]/.test(inserted.charAt(keep - 1))) keep -= 1
  if (keep <= 0) return false

  let cut = to
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (keep <= 0 || !node.isText) return keep > 0
    const start = Math.max(pos, from)
    const size = Math.min(pos + node.nodeSize, to) - start
    if (keep <= size) cut = start + keep
    keep -= size
  })
  tr.delete(cut, to)
  return true
}

/*
 * Власний ліміт замість `CharacterCount`. Той обрізав уже збережений текст до
 * ліміту від самого кліку в поле, а довший запис із бази не показував узагалі:
 * на екрані лишався попередній, і правка зберігала його в новий.
 *
 * Тут ліміт стосується лише того, що додає людина. Документ ззовні й
 * «Скасувати» проходять завжди, скорочення — теж, навіть якщо текст досі
 * довший за ліміт. Ліміт читається щоразу, тож його можна змінити на ходу.
 */
const CharLimit = Extension.create<{ limit: () => number | undefined }>({
  name: 'charLimit',
  addOptions() {
    return { limit: () => undefined }
  },
  dispatchTransaction({ transaction, next }) {
    const limit = this.options.limit()
    if (!limit || !transaction.docChanged || transaction.getMeta(OUTSIDE) || transaction.getMeta('history$')) {
      return next(transaction)
    }
    const excess = textLength(transaction.doc) - Math.max(limit, textLength(transaction.before))
    if (excess <= 0) return next(transaction)
    // Вставка вміщується частиною; друк понад ліміт просто не відбувається.
    if (['paste', 'drop'].includes(transaction.getMeta('uiEvent')) && trimInserted(transaction, excess)) return next(transaction)
    /*
     * Порожня зміна замість відхиленої. Без неї Backspace після автозаміни
     * («...» → «…») щоразу намагався б її скасувати, отримував ту саму
     * відмову, і стерти останній символ було б неможливо.
     */
    const { state } = this.editor
    next(state.tr.setSelection(state.selection))
  },
})

export interface RteExtensionOptions {
  placeholder: () => string
  maxChars: () => number | undefined
  mode: () => 'simple' | 'full'
  uploadingLabel: () => string
  /** Mod+K. `false` — форми посилання немає, і клавіша лишається браузеру. */
  onLink: () => boolean
  /** Alt+F10 — фокус на панель інструментів. */
  onToolbar: () => boolean
}

/**
 * Схема однакова в обох режимах: документ, написаний у `full`, у полі
 * `simple` відкривається з таблицями й кольорами, а не втрачає їх на першій
 * літері. Режим обмежує лише те, що людина може ДОДАТИ, — тому клавіші й
 * автозаміна цих розширень у `simple` мовчать.
 */
function onlyInFull(isFull: () => boolean, extension: AnyExtension): AnyExtension {
  return extension.extend({
    addKeyboardShortcuts() {
      const shortcuts = (this.parent?.() ?? {}) as Record<string, KeyboardShortcutCommand>
      return Object.fromEntries(
        Object.entries(shortcuts).map(([key, run]) => [key, (props: Parameters<KeyboardShortcutCommand>[0]) => isFull() && run(props)]),
      )
    },
    addInputRules() {
      return ((this.parent?.() ?? []) as InputRule[]).map(
        (rule) => new InputRule({
          find: rule.find,
          undoable: rule.undoable,
          handler: (props) => (isFull() ? rule.handler(props) : null),
        }),
      )
    },
  })
}

export function createRteExtensions(options: RteExtensionOptions): AnyExtension[] {
  const full = (extension: AnyExtension) => onlyInFull(() => options.mode() === 'full', extension)

  return [
    StarterKit.configure({
      /*
       * TrailingNode дописує порожній абзац після списку чи таблиці першою ж
       * транзакцією, навіть фокусом: клік у поле вже змінював документ.
       */
      trailingNode: false,
      dropcursor: { color: 'var(--accent-solid)', width: 2 },
      link: {
        openOnClick: false,
        defaultProtocol: 'https',
        // Лише повна адреса: типове правило робить посилання з `file.txt` і `щось.ua`.
        shouldAutoLink: (url) => /^https?:\/\//i.test(url),
        HTMLAttributes: { target: null, rel: null },
      },
    }),
    ProseAttributes,
    Placeholder.configure({ placeholder: options.placeholder }),
    // Виділення видно й тоді, коли фокус у формі посилання.
    Selection.configure({ className: 'rte-selection' }),
    // Друкарські лапки й тире прямо під час набору.
    Typography,
    InlineColor,
    Color,
    full(Marker),
    full(Subscript),
    full(Superscript),
    full(TextAlign.configure({ types: ['heading', 'paragraph'] })),
    InlineImage,
    PlainTable,
    TableRow,
    plainCell(TableHeader),
    plainCell(TableCell),
    UploadPlaceholders.configure({ label: options.uploadingLabel }),
    CharLimit.configure({ limit: options.maxChars }),
    Extension.create({
      name: 'rteInput',
      addKeyboardShortcuts: () => ({
        'Mod-k': () => options.onLink(),
        'Alt-F10': () => options.onToolbar(),
        /*
         * Блок коду на українській розкладці у Windows, де ця клавіша дає
         * кириличну «с». Решту комбінацій ProseMirror упізнає за місцем клавіші,
         * але Ctrl+Alt там — це ще й AltGr, і його він не чіпає. Код замість
         * літери — бо на око вона така сама, як латинська.
         */
        [`Mod-Alt-${String.fromCharCode(0x441)}`]: ({ editor }) => editor.commands.toggleCodeBlock(),
      }),
      transformPastedHTML: (html) => cleanPastedHtml(html, options.mode()),
    }),
  ]
}
