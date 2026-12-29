/**
 * Два класи з однієї властивості на одному елементі.
 *
 * Який із них подіє, вирішує порядок у ЗГЕНЕРОВАНОМУ CSS, а не в шаблоні.
 * Так поле з помилкою місяцями мало клас `border-danger` і сіру межу: нижче
 * стояв `border-line`. Перевірка наявності класу такого не бачить, тому
 * властивості беремо з того CSS, який Tailwind справді генерує з наших токенів.
 */

import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { compile } from 'tailwindcss'
import ts from 'typescript'
import { parse } from 'vue/compiler-sfc'

interface Declaration {
  /** Варіант утиліти: псевдоклас, медіазапит. `hover:` не сперечається зі звичайним станом. */
  context: string
  property: string
  value: string
  order: number
}

/** Гілки, з яких на елементі діє рівно одна; гілка — набір класів, що стоять разом. */
export type ClassSlot = string[][]

export interface ClassGroup {
  line: number
  slots: ClassSlot[]
}

const CSS_DIR = resolve(import.meta.dirname, '../../app/assets/css')

/**
 * Властивості, які утиліта сама лишає іншій: `transition-*` бере тривалість із
 * `duration-*`, `text-*` — висоту рядка з `leading-*`. Порядок цих пар Tailwind
 * гарантує.
 */
const LAYERED =
  /^(transition-(duration|timing-function)|line-height|border(-\w+)?-style|--tw-(duration|ease|leading|tracking|font-weight|content|border-style))$/

const splitClasses = (value: string) => value.split(/\s+/).filter(Boolean)
const unescape = (selector: string) => selector.replace(/\\([0-9a-f]{1,6}) ?|\\(.)/gi, (_, hex, char) =>
  hex ? String.fromCodePoint(Number.parseInt(hex, 16)) : char)

/** Клас → усе, що він задає. CSS читаємо по дужках: інших конструкцій у виводі Tailwind немає. */
function readUtilities(css: string): Map<string, Declaration[]> {
  const utilities = new Map<string, Declaration[]>()
  const stack: string[] = []
  let order = 0
  const chunks = css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/((?:\\.|[^{};"'\\]|"[^"]*"|'[^']*')*)([{};])/g)
  for (const [, raw, end] of chunks) {
    const head = raw!.trim()
    if (end === '{') {
      stack.push(head)
      order += 1
      continue
    }
    const selector = stack.find((entry) => entry.startsWith('.'))
    const name = selector?.match(/^\.((?:\\.|[\w-])+)/)?.[1]
    const colon = head.indexOf(':', head.startsWith('--') ? 2 : 0)
    if (name && colon > 0) {
      const className = unescape(name)
      const list = utilities.get(className) ?? []
      utilities.set(className, list)
      list.push({
        context: stack.filter((entry) => !entry.startsWith('@layer')).join(' ').replace(`.${name}`, '&'),
        property: head.slice(0, colon).trim(),
        value: head.slice(colon + 1).trim(),
        order,
      })
    }
    if (end === '}') stack.pop()
  }
  return utilities
}

/** Компілює класи з токенами проєкту: клас → декларації, які він дає. */
async function compileUtilities(classes: Iterable<string>) {
  const require = createRequire(import.meta.url)
  const { build } = await compile(await readFile(resolve(CSS_DIR, 'main.css'), 'utf8'), {
    base: CSS_DIR,
    loadStylesheet: async (id, base) => {
      const path = id === 'tailwindcss' ? require.resolve('tailwindcss/index.css') : resolve(base, id)
      return { path, base: dirname(path), content: await readFile(path, 'utf8') }
    },
  })
  return readUtilities(build([...new Set(classes)]))
}

/** Які з цих слів — справді класи Tailwind. */
export async function knownClasses(words: Iterable<string>) {
  return [...(await compileUtilities(words)).keys()]
}

/**
 * Рух, який не анімується. У Tailwind v4 `translate-*`, `scale-*` і `rotate-*`
 * міняють однойменні властивості, а не `transform`. `transition-[transform]`
 * поруч із ними не дає нічого: елемент стрибає, а не їде.
 */
export async function createMotionFinder(classes: Iterable<string>) {
  const utilities = await compileUtilities(classes)
  const valuesOf = (name: string, property: string) =>
    (utilities.get(name) ?? []).filter((item) => item.property === property).map((item) => item.value)

  return (slots: ClassSlot[]): string[] => {
    const names = [...new Set(slots.flat(2))]
    const animated = names.flatMap((name) => valuesOf(name, 'transition-property')).flatMap((value) => value.split(/\s*,\s*/))
    if (!animated.includes('transform')) return []
    return ['translate', 'scale', 'rotate']
      .filter((property) => !animated.includes(property))
      .flatMap((property) => names.filter((name) => valuesOf(name, property).length).map((name) => `${name}: ${property} не анімується`))
  }
}

/** Повертає функцію, яка шукає серед класів елемента суперечки за одну властивість. */
export async function createConflictFinder(classes: Iterable<string>) {
  const utilities = await compileUtilities(classes)

  function clash(a: string, b: string): string | undefined {
    if (a === b) return undefined
    for (const first of utilities.get(a) ?? []) {
      for (const second of utilities.get(b) ?? []) {
        if (first.property !== second.property || first.context !== second.context) continue
        const internal = first.property.startsWith('--') && !first.property.startsWith('--tw-')
        if (first.value === second.value || internal || LAYERED.test(first.property)) continue
        return `${a} + ${b}: ${first.property} бере з ${first.order > second.order ? a : b}`
      }
    }
    return undefined
  }

  /** Конфлікти між класами, які МОЖУТЬ опинитися на елементі одночасно. */
  return (slots: ClassSlot[]): string[] => {
    const found = new Set<string>()
    const compare = (left: string[], right: string[]) => {
      for (const a of left) for (const b of right) {
        const message = clash(a, b)
        if (message) found.add(message)
      }
    }
    slots.forEach((slot, index) => {
      for (const branch of slot) branch.forEach((name, position) => compare([name], branch.slice(position + 1)))
      for (const other of slots.slice(index + 1)) compare(slot.flat(), other.flat())
    })
    return [...found]
  }
}

/* ------------------------------------------------------------------ */
/*  Класи з шаблону: усі гілки, а не лише ту, що намалювалася          */
/* ------------------------------------------------------------------ */

type Scope = Map<string, ts.Node>

const parseCode = (code: string) => ts.createSourceFile('part.ts', code, ts.ScriptTarget.Latest, true)

function readDeclarations(code: string, scope: Scope) {
  for (const statement of parseCode(code).statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) scope.set(statement.name.text, statement)
    if (!ts.isVariableStatement(statement)) continue
    for (const { name, initializer } of statement.declarationList.declarations) {
      if (ts.isIdentifier(name) && initializer) scope.set(name.text, initializer)
    }
  }
}

/** Гілки, з яких діє одна: кожна з них — усі поєднання своїх наборів. */
const exclusive = (options: ClassSlot[][]): ClassSlot =>
  options.flatMap((slots) => slots.reduce<string[][]>((all, slot) => all.flatMap((a) => slot.map((b) => [...a, ...b])), [[]]))

/** Усе, що може повернути функція. */
function readReturns(fn: ts.SignatureDeclaration & { body?: ts.Node }, scope: Scope): ClassSlot[] {
  const { body } = fn
  if (!body) return []
  if (!ts.isBlock(body)) return readSlots(body, scope)
  const returned: ClassSlot[][] = []
  const visit = (node: ts.Node) => {
    if (ts.isFunctionLike(node)) return
    if (ts.isReturnStatement(node) && node.expression) returned.push(readSlots(node.expression, scope))
    ts.forEachChild(node, visit)
  }
  visit(body)
  return returned.length === 1 ? returned[0]! : [exclusive(returned)]
}

function readSlots(node: ts.Node, scope: Scope): ClassSlot[] {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return readSlots(node.expression, scope)
  if (ts.isStringLiteralLike(node)) return [[splitClasses(node.text)]]
  if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap((item) => readSlots(item, scope))
  if (ts.isIdentifier(node)) return resolveName(node.text, scope)
  if (ts.isFunctionLike(node)) return readReturns(node, scope)
  if (ts.isCallExpression(node)) {
    const callee = node.expression.getText()
    // `computed(() => …)` і виклик власної функції файлу: важить те, що вони повернуть.
    if (callee === 'computed' && node.arguments[0]) return readSlots(node.arguments[0], scope)
    return ts.isIdentifier(node.expression) ? resolveName(callee, scope) : []
  }
  if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression)) {
    // Словник варіантів `SIZES[props.size]`: на елементі завжди рівно одне значення.
    const map = scope.get(node.expression.text)
    if (!map || !ts.isObjectLiteralExpression(map)) return []
    const values = map.properties.flatMap((item) => (ts.isPropertyAssignment(item) ? [readSlots(item.initializer, scope)] : []))
    return [exclusive(values)]
  }
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.flatMap(({ name }) => (name && ts.isStringLiteralLike(name) ? [[splitClasses(name.text), []]] : []))
  }
  if (ts.isTemplateExpression(node)) {
    const text = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].flatMap(splitClasses)
    return [[text], ...node.templateSpans.flatMap((span) => readSlots(span.expression, scope))]
  }
  if (ts.isBinaryExpression(node)) {
    const right = () => readSlots(node.right, scope)
    if (node.operatorToken.kind === ts.SyntaxKind.PlusToken) return [...readSlots(node.left, scope), ...right()]
    if (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return right().map((slot) => [...slot, []])
  }
  if (ts.isConditionalExpression(node)) return [exclusive([readSlots(node.whenTrue, scope), readSlots(node.whenFalse, scope)])]
  return []
}

function resolveName(name: string, scope: Scope): ClassSlot[] {
  const value = scope.get(name)
  if (!value) return []
  // Без самого себе: рекурсивна функція чи константа інакше зациклила б обхід.
  const inner = new Map(scope)
  inner.delete(name)
  return readSlots(value, inner)
}

interface TemplateNode {
  type: number
  loc: { start: { line: number } }
  props?: {
    type: number
    name: string
    value?: { content: string }
    arg?: { content: string }
    exp?: { loc: { source: string } }
  }[]
  children?: TemplateNode[]
}

/** Набори класів кожного елемента `.vue`-файлу: статичний `class` разом із `:class`, хоч би хто їх збирав. */
export function readClassGroups(source: string, shared = ''): ClassGroup[] {
  const { descriptor } = parse(source)
  const scope: Scope = new Map()
  readDeclarations(shared, scope)
  readDeclarations(descriptor.scriptSetup?.content ?? '', scope)
  const groups: ClassGroup[] = []

  const walk = (node: TemplateNode) => {
    const slots = (node.props ?? []).flatMap((prop): ClassSlot[] => {
      if (prop.name === 'class' && prop.value) return [[splitClasses(prop.value.content)]]
      if (prop.name !== 'bind' || prop.arg?.content !== 'class' || !prop.exp) return []
      const [statement] = parseCode(`(${prop.exp.loc.source})`).statements
      return statement && ts.isExpressionStatement(statement) ? readSlots(statement.expression, scope) : []
    })
    if (slots.length) groups.push({ line: node.loc.start.line, slots })
    node.children?.forEach(walk)
  }
  if (descriptor.template?.ast) walk(descriptor.template.ast as unknown as TemplateNode)
  return groups
}
