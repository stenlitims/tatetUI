/**
 * Чи існує те, що показують приклади.
 *
 * Приклад копіюють дослівно. Пропс, якого немає, Vue мовчки вішає атрибутом
 * на корінь, слот — просто не показує: ні збірка, ні перевірка типів цього не
 * помічають. Так у документації стояв `<UiMenu :items>`, хоча меню складають
 * слотами.
 */

import { parse } from 'vue/compiler-sfc'
import type { ComponentSurface } from '../build/component-surface'

export interface UnknownApi {
  line: number
  message: string
}

interface Expression { content: string; isStatic?: boolean }
interface TemplateNode {
  type: number
  tag?: string
  name?: string
  arg?: Expression
  loc: { start: { line: number } }
  props?: TemplateNode[]
  children?: TemplateNode[]
}

const ELEMENT = 1
const ATTRIBUTE = 6

/** Те, що компонент віддає на свій корінь: атрибути HTML і події DOM. */
const HTML_ATTRIBUTE = /^(?:(?:aria|data)-.+|class|style|id|key|ref|role|title|tabindex|type|name|autocomplete|autocapitalize|inputmode|spellcheck|maxlength|form|href|target)$/
const DOM_EVENT = /^(?:click|focus|blur|focusin|focusout|change|input|submit|paste|scroll|wheel|contextmenu|key\w+|drag\w*|drop|(?:pointer|mouse|touch)\w+|vue:.+)$/

const camelize = (name: string) => name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())

/** Увесь `.vue`, блок зі `<script>` чи `<template>` або сам фрагмент розмітки. */
function readTemplate(code: string) {
  const whole = /^\s*<(?:script|template(?! [#v:]))[\s>]/.test(code)
  const { descriptor } = parse(whole ? code : `<template>\n${code}\n</template>`)
  return { root: descriptor.template?.ast as unknown as TemplateNode | undefined, shift: whole ? 0 : -1 }
}

export function findUnknownApi(code: string, components: ReadonlyMap<string, ComponentSurface>): UnknownApi[] {
  const { root, shift } = readTemplate(code)
  const found: UnknownApi[] = []

  function checkTag(node: TemplateNode, tag: string, say: (message: string) => void) {
    const component = components.get(tag)
    if (!component) return say('такого компонента немає')
    const props = new Set(component.props.map((prop) => prop.name))
    const events = new Set(component.events.map((event) => event.name))
    const given = new Set<string>()
    let isSpread = false

    for (const { type, name = '', arg } of node.props ?? []) {
      if (arg && arg.isStatic === false) continue
      if (type === ATTRIBUTE || (name === 'bind' && arg)) {
        const attribute = arg?.content ?? name
        given.add(camelize(attribute))
        // `as` віддає корінь іншому компоненту, і решта атрибутів — уже його.
        const isForeign = node.props!.some((prop) => (prop.arg?.content ?? prop.name) === 'as')
        if (!props.has(camelize(attribute)) && !HTML_ATTRIBUTE.test(attribute) && !isForeign) say(`немає пропса «${attribute}»`)
      } else if (name === 'bind') {
        isSpread = true
      } else if (name === 'model') {
        const model = camelize(arg?.content ?? 'modelValue')
        given.add(model)
        if (!props.has(model) || !events.has(`update:${model}`)) say(`немає v-model для «${model}»`)
      } else if (name === 'on' && arg && !DOM_EVENT.test(arg.content)) {
        // `@row-click` і `@rowClick` для Vue — те саме.
        if (!events.has(arg.content) && !events.has(camelize(arg.content))) say(`немає події «${arg.content}»`)
      }
    }
    for (const { name, required } of component.props) {
      if (required && !isSpread && !given.has(name)) say(`не передано обов'язковий пропс «${name}»`)
    }
  }

  function checkSlot(node: TemplateNode, owner: string, say: (message: string) => void) {
    const slot = node.props?.find((prop) => prop.type !== ATTRIBUTE && prop.name === 'slot')
    const name = slot?.arg?.content ?? 'default'
    if (!slot || slot.arg?.isStatic === false) return
    const isKnown = components.get(owner)?.slots.some((known) => (known.prefix ? name.startsWith(known.prefix) : known.name === name))
    if (!isKnown) say(`немає слота «${name}»`)
  }

  function visit(node: TemplateNode, owner: string | null) {
    const isElement = node.type === ELEMENT
    const tag = isElement && /^Ui[A-Z]/.test(node.tag!) ? node.tag! : null
    const say = (name: string) => (message: string) => found.push({ line: node.loc.start.line + shift, message: `<${name}> ${message}` })
    if (tag) {
      checkTag(node, tag, say(tag))
      checkSlot(node, tag, say(tag))
    } else if (node.tag === 'template' && owner) {
      checkSlot(node, owner, say(owner))
    }
    // `<template v-if>` навколо слотів власника не міняє.
    const next = tag ?? (node.tag === 'template' ? owner : null)
    node.children?.forEach((child) => visit(child, next))
  }

  if (root) visit(root, null)
  return found
}

/** Блоки ` ```vue ` і ` ```html ` зі сторінки разом із рядком, на якому починається код. */
export function readExamples(markdown: string): Array<{ code: string; line: number }> {
  return [...markdown.matchAll(/^```(?:vue|html)[^\n]*\n([\s\S]*?)^```/gm)].map((match) => ({
    code: match[1]!,
    line: markdown.slice(0, match.index).split('\n').length + 1,
  }))
}
