/**
 * Українські підписи компонента, які не проходять через `uiText()`.
 *
 * Такий підпис неможливо перекласти в чужому проєкті, а помітити пропуск на
 * око важко: українською все виглядає правильно. Тому шукаємо в розібраному
 * коді, а не регуляркою, яка не відрізняє рядок від коментаря чи типу.
 */

import { parse } from 'vue/compiler-sfc'
import ts from 'typescript'

export interface UntranslatedLabel {
  line: number
  text: string
}

const CYRILLIC = /[а-яіїєґ]/i

/** Частини розібраного шаблону, якими ходимо. Числа — NodeTypes компілятора Vue. */
interface TemplateNode {
  type: number
  loc: { start: { line: number }; source: string }
  content?: string | TemplateNode
  name?: string
  value?: { content: string }
  exp?: TemplateNode
  props?: TemplateNode[]
  children?: TemplateNode[]
}

const TEXT = 2
const INTERPOLATION = 5
const ATTRIBUTE = 6
const DIRECTIVE = 7

const parseCode = (code: string) => ts.createSourceFile('part.ts', code, ts.ScriptTarget.Latest, true)

const isUiTextCall = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'uiText'

/** Усі імена, що стоять у першому аргументі `uiText(...)`: пропси, константи, поля. */
function collectTranslatedNames(root: ts.Node, names: Set<string>) {
  const inside = (node: ts.Node) => {
    if (ts.isIdentifier(node)) names.add(node.text)
    ts.forEachChild(node, inside)
  }
  const visit = (node: ts.Node) => {
    if (isUiTextCall(node) && node.arguments[0]) inside(node.arguments[0])
    ts.forEachChild(node, visit)
  }
  visit(root)
}

/** Повідомлення розробнику (`console.warn`, `throw`) перекладати не треба. */
const isDeveloperMessage = (node: ts.Node) =>
  ts.isThrowStatement(node) || (ts.isCallExpression(node) && node.expression.getText().startsWith('console.'))

function findLiterals(root: ts.SourceFile, names: Set<string>, firstLine: number): UntranslatedLabel[] {
  const found: UntranslatedLabel[] = []
  const visit = (node: ts.Node) => {
    if (isDeveloperMessage(node) || ts.isTypeNode(node)) return
    // Перший аргумент перекладено; у решті — значення, і рядок там знову підпис.
    if (isUiTextCall(node)) {
      node.arguments.slice(1).forEach(visit)
      return
    }
    // Типове значення пропса чи словник форм: важить, чи загорнуте місце вжитку.
    if ((ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node)) && names.has(node.name.getText())) return
    // У шаблонному рядку дивимось лише на текст між підстановками, а самі
    // підстановки обходимо далі: `— ${uiText('…')}` написано правильно.
    const isText = ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)
    if (isText && CYRILLIC.test(node.text)) {
      found.push({
        line: firstLine + root.getLineAndCharacterOfPosition(node.getStart()).line,
        text: node.text.trim(),
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(root)
  return found
}

/**
 * @param translatedElsewhere Константи, які загортає інший файл у місці вжитку.
 */
export function findUntranslated(
  source: string,
  path: string,
  translatedElsewhere: readonly string[] = [],
): UntranslatedLabel[] {
  const names = new Set<string>(translatedElsewhere)
  if (!path.endsWith('.vue')) {
    const root = parseCode(source)
    collectTranslatedNames(root, names)
    return findLiterals(root, names, 1)
  }

  const { descriptor } = parse(source)
  const scripts = [descriptor.scriptSetup, descriptor.script]
    .filter((block) => block !== null)
    .map((block) => ({ root: parseCode(block.content), line: block.loc.start.line }))
  const expressions: { root: ts.SourceFile; line: number }[] = []
  const found: UntranslatedLabel[] = []

  const walk = (node: TemplateNode) => {
    if (node.type === TEXT && CYRILLIC.test(String(node.content))) {
      found.push({ line: node.loc.start.line, text: String(node.content).trim() })
    }
    const code = node.type === INTERPOLATION ? (node.content as TemplateNode) : undefined
    if (code) expressions.push({ root: parseCode(`(${code.loc.source})`), line: code.loc.start.line })
    for (const prop of node.props ?? []) {
      if (prop.type === ATTRIBUTE && prop.value && CYRILLIC.test(prop.value.content)) {
        found.push({ line: prop.loc.start.line, text: `${prop.name}="${prop.value.content}"` })
      }
      if (prop.type === DIRECTIVE && prop.exp && prop.name !== 'for') {
        const { source: expression, start } = prop.exp.loc
        expressions.push({ root: parseCode(prop.name === 'on' ? expression : `(${expression})`), line: start.line })
      }
    }
    node.children?.forEach(walk)
  }
  if (descriptor.template?.ast) walk(descriptor.template.ast as unknown as TemplateNode)

  const parts = [...scripts, ...expressions]
  for (const { root } of parts) collectTranslatedNames(root, names)
  for (const { root, line } of parts) found.push(...findLiterals(root, names, line))
  return found.sort((a, b) => a.line - b.line)
}
