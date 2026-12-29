import { computed, type ComputedRef } from 'vue'
import { findParentNode, type ChainedCommands, type Editor } from '@tiptap/core'
import { setBlockType } from '@tiptap/pm/commands'
import type { NodeType } from '@tiptap/pm/model'
import { NodeSelection } from '@tiptap/pm/state'
import { findWrapping, liftTarget } from '@tiptap/pm/transform'
import { QUOTE_TYPES, type QuoteType } from './extensions'
import { NEW_TAB_REL } from './href'
import type { RteLabels } from './labels'
import type { RteIconName } from './shared/icons'

export interface RteAction {
  label: string
  icon?: RteIconName
  /** Перемикач увімкнено. Без значення — разова дія, а не стан. */
  active?: boolean
  /** `radio` — рівно один зі списку, `check` — незалежний перемикач. */
  kind?: 'radio' | 'check'
  disabled?: boolean
  danger?: boolean
  /** Клас заливки смужки перед назвою: тип цитати впізнають за кольором. */
  swatch?: string
  /** Класи напису: рівень заголовка в меню впізнають за розміром, а не за номером. */
  textClass?: string
  /** Дія додає щось у текст або прибирає ціле — далі людина працює вже в тексті. */
  leaves?: boolean
  run: RteCommand
}

type QuoteAttrs = { quoteType: QuoteType | null; showIcon: boolean }

const HEADING_CLASSES = {
  1: 'text-lg font-bold',
  2: 'text-base font-bold',
  3: 'text-sm font-bold',
  4: 'text-sm font-semibold',
} as const

const QUOTE_SWATCHES: Record<QuoteType, string> = {
  quote: 'bg-line-strong',
  info: 'bg-info',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
}

/**
 * Стиль блока зі збереженням вирівнювання. `setNode` з TipTap губить його,
 * щойно виділено більше одного абзацу. У списку заголовок стояти не може, тож
 * пункт спершу виходить зі списку, як і в `setHeading`.
 */
function setBlock(chain: ChainedCommands, name: 'paragraph' | 'heading', attrs: Record<string, unknown>): ChainedCommands {
  return chain
    .command(({ state, commands }) => setBlockType(state.schema.nodes[name]!, attrs)(state) || commands.clearNodes())
    .command(({ state, tr }) => {
      const type = state.schema.nodes[name] as NodeType
      for (const { $from, $to } of tr.selection.ranges) {
        tr.setBlockType($from.pos, $to.pos, type, (node) => ({ textAlign: node.attrs.textAlign ?? null, ...attrs }))
      }
      return true
    })
}

/** Вставка — після виділеного, а не замість нього: виділення могли лишити випадково. */
const afterSelection = (chain: ChainedCommands): ChainedCommands =>
  chain.command(({ tr, commands }) => commands.setTextSelection(tr.selection.to))

/** У пункті списку цитата стояти не може — тоді вона обгортає весь список. */
const wrapInQuote = (chain: ChainedCommands, attrs: QuoteAttrs): ChainedCommands =>
  chain.command(({ state, tr, commands }) => {
    if (commands.wrapIn('blockquote', attrs)) return true
    const { $from, $to } = tr.selection
    const range = $from.blockRange($to, ({ type }) => !/^(?:listItem|bulletList|orderedList)$/.test(type.name))
    const wrapping = range && findWrapping(range, state.schema.nodes.blockquote!, attrs)
    if (!wrapping) return false
    tr.wrap(range, wrapping)
    return true
  })

/** Знімає цитату цілком. `lift` виймав би з неї лише абзац під курсором, а зі списку в ній — пункт. */
const unwrapQuote = (chain: ChainedCommands): ChainedCommands =>
  chain.command(({ tr }) => {
    const quote = findParentNode(({ type }) => type.name === 'blockquote')(tr.selection)
    if (!quote) return false
    const range = tr.doc.resolve(quote.start).blockRange(tr.doc.resolve(quote.start + quote.node.content.size))
    const target = range && liftTarget(range)
    if (target == null) return false
    tr.lift(range!, target)
    return true
  })

/** Зображення без власного вирівнювання стоїть по центру (`ui-prose.css`), текст — ліворуч. */
function currentAlign(editor: Editor): { value: string; fallback: string } {
  const { parent } = editor.state.selection.$from
  const fallback = parent.childCount === 1 && parent.firstChild?.type.name === 'image' ? 'center' : 'left'
  return { value: (parent.attrs.textAlign as string | null | undefined) ?? fallback, fallback }
}

function hasHeaderRow(editor: Editor): boolean {
  const table = findParentNode(({ type }) => type.name === 'table')(editor.state.selection)
  let headers = !!table
  table?.node.firstChild?.forEach((cell) => (headers &&= cell.type.name === 'tableHeader'))
  return headers
}

/* ------------------------------------------------------------------ */
/*  Команди з параметрами: їх викликають форми й палітри               */
/* ------------------------------------------------------------------ */

export type RteCommand = (chain: ChainedCommands) => ChainedCommands

/**
 * Посилання на виділене; курсор у посиланні міняє його цілком. Без виділення
 * вставляється сама адреса — так, як її надрукували.
 *
 * Наприкінці курсор стоїть ПІСЛЯ посилання й поза ним: інакше все, що людина
 * друкує далі, ставало б його продовженням.
 */
export const setLink = (href: string, newTab: boolean, text: string): RteCommand => (chain) => {
  const attrs = { href, target: newTab ? '_blank' : null, rel: newTab ? NEW_TAB_REL : null }
  return chain
    .extendMarkRange('link')
    .command(({ tr, commands }) => (tr.selection.empty
      ? commands.insertContent({ type: 'text', text, marks: [{ type: 'link', attrs }] })
      : commands.setMark('link', attrs)))
    .command(({ tr, commands }) => commands.setTextSelection(tr.selection.to))
    .unsetMark('link')
}

export const removeLink: RteCommand = (chain) => chain.extendMarkRange('link').unsetMark('link')

/** Нове зображення — після виділеного тексту, а виділене — змінюється на місці. */
export const setImage = (src: string, alt: string): RteCommand => (chain) =>
  chain.command(({ state, commands }) => {
    const { selection } = state
    const current = selection instanceof NodeSelection && selection.node.type.name === 'image'
    return current
      ? commands.updateAttributes('image', { src, alt })
      : commands.insertContentAt(selection.to, { type: 'image', attrs: { src, alt } })
  }).scrollIntoView()

export const setTextColor = (color: string | null): RteCommand => (chain) =>
  color ? chain.setColor(color) : chain.unsetColor()

export const setMarker = (color: string | null): RteCommand => (chain) =>
  color ? chain.setHighlight({ color }) : chain.unsetHighlight()

/* ------------------------------------------------------------------ */
/*  Кнопки й пункти меню                                               */
/* ------------------------------------------------------------------ */

/**
 * Усе, що вміє панель, — у вигляді даних. Ряд на десктопі й шторка на телефоні
 * малюють ті самі дії, тож розійтися їхні можливості не можуть.
 *
 * `isActive()` і `can()` — звичайні методи, а не реактивні джерела. `tick`
 * читається першим саме щоб зробити computed залежним від транзакцій; без
 * нього кнопки застигають у стані на момент монтування.
 */
export function useRteActions(
  editor: () => Editor | undefined,
  tick: () => number,
  labels: ComputedRef<RteLabels>,
) {
  function track<T>(build: (l: RteLabels, is: Editor['isActive'], e: Editor | undefined) => T): ComputedRef<T> {
    return computed(() => {
      void tick()
      const e = editor()
      const is = ((...args: Parameters<Editor['isActive']>) => e?.isActive(...args) ?? false) as Editor['isActive']
      return build(labels.value, is, e)
    })
  }

  const history = track<RteAction[]>((l, _is, e) => [
    { label: l.undo, icon: 'undo', disabled: !e?.can().undo(), run: (c) => c.undo() },
    { label: l.redo, icon: 'redo', disabled: !e?.can().redo(), run: (c) => c.redo() },
  ])

  const paragraph = track<RteAction>((l, is) => {
    const active = is('paragraph', { typography: null })
    return { label: l.paragraph, kind: 'radio', active, run: (c) => (active ? c : setBlock(c, 'paragraph', { typography: null })) }
  })

  const paragraphStyles = track<RteAction[]>((l, is) => {
    const style = (name: 'lead' | 'small' | 'muted' | 'caption', textClass: string): RteAction => ({
      label: l[name],
      kind: 'radio',
      active: is('paragraph', { typography: name }),
      textClass,
      run: (c) => setBlock(c, 'paragraph', { typography: name }),
    })
    return [
      style('lead', 'text-base'),
      style('small', 'text-sm text-muted'),
      style('muted', 'text-xs text-muted'),
      style('caption', 'text-xs font-medium uppercase tracking-wide text-muted'),
    ]
  })

  const headings = track<RteAction[]>((l, is) =>
    ([1, 2, 3, 4] as const).map((level) => ({
      label: `${l.heading} ${level}`,
      kind: 'radio',
      active: is('heading', { level }),
      textClass: HEADING_CLASSES[level],
      run: (c) => setBlock(c, 'heading', { level }),
    })),
  )

  /** Назва стилю під курсором. Абзац усередині списку — теж абзац. */
  const blockName = track((l, is, e) => {
    if (is('codeBlock')) return l.codeBlock
    // Рівні 5 і 6 панель не пропонує, але в чужому документі вони трапляються.
    if (is('heading')) return `${l.heading} ${e?.getAttributes('heading').level}`
    return paragraphStyles.value.find((action) => action.active)?.label ?? l.paragraph
  })

  /** У блоці коду немає ні жирного, ні посилань: кнопка, що мовчить, гірша за вимкнену. */
  const inCode = track((_l, is) => is('codeBlock'))

  const marks = track<RteAction[]>((l, is) => [
    { label: l.bold, icon: 'bold', active: is('bold'), disabled: inCode.value, run: (c) => c.toggleBold() },
    { label: l.italic, icon: 'italic', active: is('italic'), disabled: inCode.value, run: (c) => c.toggleItalic() },
    { label: l.underline, icon: 'underline', active: is('underline'), disabled: inCode.value, run: (c) => c.toggleUnderline() },
    { label: l.strike, icon: 'strike', active: is('strike'), disabled: inCode.value, run: (c) => c.toggleStrike() },
    { label: l.code, icon: 'code', active: is('code'), disabled: inCode.value, run: (c) => c.toggleCode() },
  ])

  // Індекс не буває верхнім і нижнім водночас, а схема це дозволяє.
  const scripts = track<RteAction[]>((l, is) => [
    { label: l.superscript, icon: 'superscript', active: is('superscript'), disabled: inCode.value, run: (c) => c.unsetSubscript().toggleSuperscript() },
    { label: l.subscript, icon: 'subscript', active: is('subscript'), disabled: inCode.value, run: (c) => c.unsetSuperscript().toggleSubscript() },
  ])

  const link = track((_l, is, e) => {
    const attrs = is('link') ? e!.getAttributes('link') : {}
    return { active: is('link'), href: String(attrs.href ?? ''), newTab: attrs.target === '_blank' }
  })

  const image = track((_l, is, e) => {
    const attrs = is('image') ? e!.getAttributes('image') : {}
    return { active: is('image'), src: String(attrs.src ?? ''), alt: String(attrs.alt ?? '') }
  })

  const textColor = track<string | null>((_l, _is, e) => e?.getAttributes('textStyle').color ?? null)
  const marker = track<string | null>((_l, _is, e) => e?.getAttributes('highlight').color ?? null)

  const clear = track<RteAction>((l, _is, e) => ({
    label: l.clearFormatting,
    icon: 'clearFormatting',
    // Посилання — вміст, а не форматування: адресу довелося б шукати знову.
    run: (c) => Object.keys(e?.schema.marks ?? {})
      .filter((name) => name !== 'link')
      .reduce((chain, name) => chain.unsetMark(name), c)
      .clearNodes(),
  }))

  const lists = track<RteAction[]>((l, is) => [
    { label: l.bulletList, icon: 'bulletList', active: is('bulletList'), run: (c) => c.toggleBulletList() },
    { label: l.numberedList, icon: 'numberedList', active: is('orderedList'), run: (c) => c.toggleOrderedList() },
  ])

  const blocks = track<RteAction[]>((l, is) => [
    { label: l.codeBlock, icon: 'codeBlock', active: is('codeBlock'), run: (c) => c.toggleCodeBlock() },
    { label: l.horizontalRule, icon: 'horizontalRule', leaves: true, run: (c) => afterSelection(c).setHorizontalRule() },
  ])

  const plainQuote = track<RteAction>((l, is) => {
    const active = is('blockquote')
    return {
      label: l.blockquote,
      icon: 'blockquote',
      active,
      run: (c) => (active ? unwrapQuote(c) : wrapInQuote(c, { quoteType: null, showIcon: true })),
    }
  })

  /*
   * Звичайна цитата без іконки — це `<blockquote>` без атрибутів, а з іконкою —
   * тип `quote`. Людині ця різниця ні до чого: вона бачить п'ять типів і один
   * перемикач іконки.
   */
  const quotes = track((l, is, e) => {
    const inside = is('blockquote')
    const current = (inside ? e!.getAttributes('blockquote') : { quoteType: null, showIcon: true }) as QuoteAttrs
    const withIcon = current.quoteType !== null && current.showIcon
    const apply = (c: ChainedCommands, attrs: QuoteAttrs) =>
      inside ? c.updateAttributes('blockquote', attrs) : wrapInQuote(c, attrs)
    const names: Record<QuoteType, string> = {
      quote: l.quoteQuote,
      info: l.quoteInfo,
      success: l.quoteSuccess,
      warning: l.quoteWarning,
      danger: l.quoteDanger,
    }
    const types: RteAction[] = QUOTE_TYPES.map((type) => ({
      label: names[type],
      swatch: QUOTE_SWATCHES[type],
      kind: 'radio',
      active: inside && (current.quoteType ?? 'quote') === type,
      run: (c) => apply(c, type === 'quote'
        ? { quoteType: withIcon ? 'quote' : null, showIcon: true }
        : { quoteType: type, showIcon: current.quoteType === null || current.showIcon }),
    }))
    const options: RteAction[] = !inside ? [] : [
      {
        label: l.quoteShowIcon,
        kind: 'check',
        active: withIcon,
        run: (c) => apply(c, current.quoteType === null || current.quoteType === 'quote'
          ? { quoteType: withIcon ? null : 'quote', showIcon: true }
          : { quoteType: current.quoteType, showIcon: !current.showIcon }),
      },
      { label: l.quoteRemove, run: unwrapQuote },
    ]
    return { inside, types, options }
  })

  const aligns = track<RteAction[]>((l, _is, e) => {
    const { value: current, fallback } = e ? currentAlign(e) : { value: 'left', fallback: 'left' }
    const align = (value: string, icon: RteIconName, label: string): RteAction => ({
      label,
      icon,
      kind: 'radio',
      active: current === value,
      // Типове вирівнювання — це відсутність стилю, а не ще один стиль у HTML.
      run: (c) => (value === fallback ? c.unsetTextAlign() : c.setTextAlign(value)),
    })
    return [
      align('left', 'alignLeft', l.alignLeft),
      align('center', 'alignCenter', l.alignCenter),
      align('right', 'alignRight', l.alignRight),
      align('justify', 'alignJustify', l.alignJustify),
    ]
  })

  const table = track((l, is, e) => {
    const inside = is('table')
    const insert: RteAction = {
      label: l.insertTable,
      icon: 'table',
      leaves: true,
      run: (c) => afterSelection(c)
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        // Під таблицею в кінці документа не лишалося б рядка, куди поставити курсор.
        .command(({ tr, state }) => {
          const { doc } = tr
          if (doc.lastChild?.type.name === 'table') tr.insert(doc.content.size, state.schema.nodes.paragraph!.create())
          return true
        }),
    }
    const groups: RteAction[][] = !inside || !e ? [] : [
      [
        { label: l.addRowBefore, run: (c) => c.addRowBefore() },
        { label: l.addRowAfter, run: (c) => c.addRowAfter() },
        { label: l.deleteRow, run: (c) => c.deleteRow() },
      ],
      [
        { label: l.addColumnBefore, run: (c) => c.addColumnBefore() },
        { label: l.addColumnAfter, run: (c) => c.addColumnAfter() },
        { label: l.deleteColumn, run: (c) => c.deleteColumn() },
      ],
      [
        { label: l.toggleHeaderRow, kind: 'check', active: hasHeaderRow(e), run: (c) => c.toggleHeaderRow() },
        { label: l.mergeOrSplit, disabled: !e.can().mergeOrSplit(), run: (c) => c.mergeOrSplit() },
      ],
      [{ label: l.deleteTable, danger: true, leaves: true, run: (c) => c.deleteTable() }],
    ]
    return { inside, insert, groups }
  })

  return {
    history,
    paragraph,
    paragraphStyles,
    headings,
    blockName,
    inCode,
    marks,
    scripts,
    link,
    image,
    textColor,
    marker,
    clear,
    lists,
    blocks,
    plainQuote,
    quotes,
    aligns,
    table,
  }
}

export type RteActions = ReturnType<typeof useRteActions>
