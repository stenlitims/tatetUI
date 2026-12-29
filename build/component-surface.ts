import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { NuxtComponentMeta } from 'nuxt-component-meta'
import ts from 'typescript'

/**
 * Пропси, події, слоти й методи компонента, прочитані просто з його файлу.
 *
 * За правилом дому все це — літерал у `defineProps`, `defineEmits`,
 * `defineSlots` і `defineExpose`, тож вистачає синтаксичного дерева: без
 * TS-програми, кілька мілісекунд на всю бібліотеку.
 */

export interface ComponentSlot {
  /** `trigger` або, якщо кінець назви дають дані, `cell-<value>`. */
  name: string
  /** Сталий початок такої назви: `cell-`. */
  prefix?: string
  /** Що слот віддає в шаблон, по одному полю: `item: T`. */
  fields: string[]
  type: string
  description: string
}

export interface ComponentSurface {
  props: Array<{ name: string; type: string; required: boolean }>
  events: Array<{ name: string; type: string }>
  slots: ComponentSlot[]
  /** Доступне через `ref`. */
  exposed: Array<{ name: string; description: string }>
}

const printer = ts.createPrinter({ removeComments: true })

/** Код вузла в один рядок і без коментарів. */
const print = (node: ts.Node) =>
  printer.printNode(ts.EmitHint.Unspecified, node, node.getSourceFile()).replace(/\s+/g, ' ').replace(/(?<=\[) | (?=\])/g, '')

const nameOf = (member: ts.TypeElement | ts.ObjectLiteralElementLike) => (member.name as ts.Identifier | ts.StringLiteral).text

const typeOf = (member: ts.TypeElement) => {
  const { type } = member as ts.PropertySignature
  return type ? print(type) : 'any'
}

const jsDocOf = (node: ts.Node) =>
  ts.getJSDocCommentsAndTags(node).map((doc) => ts.getTextOfJSDocComment(doc.comment) ?? '').join('\n')

function readSlot(member: ts.TypeElement): ComponentSlot {
  const { type: render } = member as ts.PropertySignature | ts.IndexSignatureDeclaration
  // Перший параметр функції слота — те, що отримує шаблон.
  const payload = render && ts.isFunctionTypeNode(render) ? render.parameters[0]?.type : undefined
  const type = payload ? print(payload) : 'any'
  const fields = !payload ? [] : ts.isTypeLiteralNode(payload) ? payload.members.map((field) => print(field).replace(/;$/, '')) : [type]
  const description = jsDocOf(member)
  if (!ts.isIndexSignatureDeclaration(member)) return { name: nameOf(member), type, fields, description }

  // [key: `cell-${string}`]: кінець назви підказує опис — «`cell-<value>` — …».
  const key = member.parameters[0]!.type!
  const prefix = ts.isTemplateLiteralTypeNode(key) ? key.head.text : ''
  const [intro = '', named] = description.match(/^`([^`]*<[^`]*>)`(?: — )?/) ?? []
  const text = description.slice(intro.length)
  return { name: named ?? `${prefix}<…>`, prefix, type, fields, description: text.charAt(0).toUpperCase() + text.slice(1) }
}

export function readSurface(source: string): ComponentSurface {
  const surface: ComponentSurface = { props: [], events: [], slots: [], exposed: [] }
  const script = source.match(/<script setup[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? ''

  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const literal = node.typeArguments?.[0]
      const members = literal && ts.isTypeLiteralNode(literal) ? [...literal.members] : []
      const [argument] = node.arguments
      switch (node.expression.getText()) {
        case 'defineProps':
          surface.props = members.map((member) => ({ name: nameOf(member), type: typeOf(member), required: !member.questionToken }))
          break
        case 'defineEmits':
          surface.events = members.map((member) => ({ name: nameOf(member), type: typeOf(member) }))
          break
        case 'defineSlots':
          surface.slots = members.map(readSlot)
          break
        case 'defineExpose':
          if (!argument || !ts.isObjectLiteralExpression(argument)) break
          surface.exposed = argument.properties.map((member) => ({ name: nameOf(member), description: jsDocOf(member) }))
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile('component.ts', script, ts.ScriptTarget.Latest, true))
  return surface
}

/** Рядки таблиці — з типом і в порядку, які задав код. */
function followSource<T extends { name: string; type: string }>(rows: T[], source: Array<{ name: string; type: string }>): T[] {
  const place = new Map(source.map(({ name }, index) => [name, index]))
  return rows
    .map((row) => ({ ...row, type: source[place.get(row.name) ?? -1]?.type ?? row.type }))
    .sort((a, b) => (place.get(a.name) ?? Infinity) - (place.get(b.name) ?? Infinity))
}

/**
 * Повертає в таблиці API те, що написано в коді.
 *
 * nuxt-component-meta читає типи без strict-режиму, і `| null` зникав із
 * кожної моделі; `'sm' | 'md' | 'lg'` він перелічував як `md, sm, lg`, а сам
 * `modelValue` ставив третім; слот зі змінною назвою (`cell-<value>`,
 * `panel-<id>`) пропускав зовсім — тобто саме той, заради якого таблицю й
 * відкривають.
 */
export function restoreSourceTypes(schema: NuxtComponentMeta, root: string): NuxtComponentMeta {
  for (const [name, { meta }] of Object.entries(schema)) {
    const file = join(root, 'app/components/ui', `${name}.vue`)
    if (!meta || !existsSync(file)) continue
    const surface = readSurface(readFileSync(file, 'utf8'))
    meta.props = followSource(meta.props, surface.props).map((prop) => (
      // Пропущений булевий пропс Vue сам робить false. Явне undefined — інша річ: «не задано».
      prop.type === 'boolean' && !prop.required && prop.default === undefined ? { ...prop, default: 'false' } : prop
    ))
    meta.events = followSource(meta.events, surface.events)
    meta.slots = surface.slots.map(({ prefix: _, ...slot }) => ({ ...slot, tags: [], schema: slot.type })) as unknown as typeof meta.slots
  }
  return schema
}
