/**
 * Імена, які файл уживає, але ніде не імпортує.
 *
 * Nuxt підставляє `ref`, `computed` і компоненти сам, тож пропущений імпорт у
 * цьому репозиторії не видно ні збірці, ні перевірці типів. А в чужому
 * Vite-проєкті скопійований файл падає з `ref is not defined`.
 */

import { readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import ts from 'typescript'
import { parse } from 'vue/compiler-sfc'

export interface MissingImport {
  line: number
  name: string
}

interface TemplateNode {
  type: number
  tag?: string
  loc: { start: { line: number }; source: string }
  content?: TemplateNode
  name?: string
  exp?: TemplateNode
  props?: TemplateNode[]
  children?: TemplateNode[]
}

const ELEMENT = 1
const INTERPOLATION = 5
const DIRECTIVE = 7

/** Те, що дає сам Vue: макроси компілятора, вбудовані компоненти, `$`-властивості шаблону. */
const VUE_PROVIDES = [
  ...['defineProps', 'withDefaults', 'defineEmits', 'defineSlots', 'defineExpose', 'defineOptions', 'defineModel'],
  ...['Transition', 'TransitionGroup', 'Teleport', 'KeepAlive', 'Suspense'],
  ...['$event', '$attrs', '$slots', '$emit', '$refs', '$el'],
]

/** Глобальні імена браузера й мови — з описів самого TypeScript, а не з рукописного списку. */
export async function readStandardGlobals(): Promise<Set<string>> {
  const lib = dirname(createRequire(import.meta.url).resolve('typescript'))
  const files = (await readdir(lib)).filter((name) => /^lib\.(dom|es\d|esnext|decorators)[\w.]*\.d\.ts$/.test(name))
  // `const` — із запису `as const`: для розбирача це теж ім'я типу.
  const names = new Set([...VUE_PROVIDES, 'undefined', 'arguments', 'globalThis', 'const'])
  for (const source of await Promise.all(files.map((name) => readFile(resolve(lib, name), 'utf8')))) {
    for (const [, name] of source.matchAll(/^\s*(?:declare )?(?:var|function|class|namespace|interface|type|const) (\w+)/gm)) {
      names.add(name!)
    }
  }
  return names
}

const parseCode = (code: string) => ts.createSourceFile('part.ts', code, ts.ScriptTarget.Latest, true)

/** Ім'я вводить змінну, функцію, тип чи параметр. */
const declaresName = (node: ts.Identifier) => {
  const parent = node.parent as ts.Node & { name?: ts.Node }
  return parent.name === node && (
    ts.isVariableDeclaration(parent) || ts.isParameter(parent) || ts.isBindingElement(parent) ||
    ts.isFunctionLike(parent) || ts.isClassLike(parent) || ts.isInterfaceDeclaration(parent) ||
    ts.isTypeAliasDeclaration(parent) || ts.isEnumDeclaration(parent) || ts.isTypeParameterDeclaration(parent) ||
    ts.isImportClause(parent) || ts.isImportSpecifier(parent) || ts.isNamespaceImport(parent) ||
    // Пропси доступні в шаблоні без `props.`.
    ts.isPropertySignature(parent)
  )
}

/** Ім'я властивості чи частина імпорту, а не звертання до змінної. */
const isLabel = (node: ts.Identifier) => {
  const parent = node.parent as ts.Node & { name?: ts.Node; propertyName?: ts.Node; right?: ts.Node }
  if (ts.isShorthandPropertyAssignment(parent)) return false
  return parent.name === node || parent.propertyName === node || ts.isImportSpecifier(parent) ||
    ts.isExportSpecifier(parent) || ts.isLabeledStatement(parent) || (ts.isQualifiedName(parent) && parent.right === node)
}

function readNames(root: ts.SourceFile, firstLine: number, declared: Set<string>, used: MissingImport[]) {
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node)) {
      if (declaresName(node)) declared.add(node.text)
      else if (!isLabel(node)) {
        used.push({ name: node.text, line: firstLine + root.getLineAndCharacterOfPosition(node.getStart()).line })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(root)
}

export function findMissingImports(source: string, path: string, globals: ReadonlySet<string>): MissingImport[] {
  const declared = new Set<string>()
  const used: MissingImport[] = []
  if (path.endsWith('.vue')) {
    const { descriptor } = parse(source)
    // Рекурсивний компонент знає сам себе за назвою файлу.
    declared.add(path.split('/').at(-1)!.slice(0, -'.vue'.length))
    for (const block of [descriptor.scriptSetup, descriptor.script]) {
      if (!block) continue
      if (typeof block.attrs.generic === 'string') {
        readNames(parseCode(`type Generic<${block.attrs.generic}> = 0`), block.loc.start.line, declared, used)
      }
      readNames(parseCode(block.content), block.loc.start.line, declared, used)
    }
    const walk = (node: TemplateNode) => {
      const { line } = node.loc.start
      if (node.type === ELEMENT && /^[A-Z]/.test(node.tag!)) used.push({ name: node.tag!, line })
      if (node.type === INTERPOLATION) readNames(parseCode(`(${node.content!.loc.source})`), line, declared, used)
      for (const { type, name, exp, loc } of node.props ?? []) {
        if (type !== DIRECTIVE || !exp) continue
        const code = exp.loc.source
        // `v-for` і слот оголошують змінні: перетворюємо їх на звичайний код.
        const [, alias, list] = name === 'for' ? code.match(/^([\s\S]*?)\s+(?:in|of)\s+([\s\S]*)$/) ?? [] : []
        const script = alias ? `(${alias.replace(/^\(|\)$/g, '')}) => (${list})`
          : name === 'slot' ? `(${code}) => 0`
            : name === 'on' ? code : `(${code})`
        readNames(parseCode(script), loc.start.line, declared, used)
      }
      node.children?.forEach(walk)
    }
    if (descriptor.template?.ast) walk(descriptor.template.ast as unknown as TemplateNode)
  } else {
    readNames(parseCode(source), 1, declared, used)
  }

  const seen = new Set<string>()
  return used.filter(({ name }) => {
    if (declared.has(name) || globals.has(name) || seen.has(name)) return false
    seen.add(name)
    return true
  })
}
