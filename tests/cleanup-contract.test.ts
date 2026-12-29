import { defineComponent, nextTick, onMounted, type Component } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountComponent } from './helpers/mountComponent'

/**
 * Компонент прибирає за собою.
 *
 * Забутий слухач на `window`, спостерігач чи заблокована прокрутка на сторінці
 * документації непомітні: вона перезавантажується. А в застосунку з
 * маршрутизатором кожен перехід додає ще один, і знаходять це за місяць, коли
 * сторінка вже гальмує.
 *
 * Тому тут кожне демо монтується, у ньому натискається все, що натискається, —
 * і воно зникає посеред роботи, з відкритими меню й вікнами. Після цього на
 * сторінці має бути рівно те, що було до нього.
 */

const demos = import.meta.glob<{ default: Component }>('../app/demos/**/*.vue')

type Listener = Parameters<EventTarget['addEventListener']>
interface Trace { what: string; from: string }

const traces = new Set<Trace>()
const restore: Array<() => void> = []

/** Рядок бібліотеки, який залишив слід: без нього падіння довелося б шукати руками. */
const origin = () => (new Error().stack ?? '').split('\n').find((line) => line.includes('/app/'))?.replace(/^.*\/app\//, 'app/').replace(/\)$/, '') ?? ''

function trackListeners(name: string, target: EventTarget) {
  const { addEventListener: add, removeEventListener: remove } = target
  const list: Array<{ type: string; fn: Listener[1]; capture: boolean; trace: Trace }> = []
  const isCapture = (options: Listener[2]) => (typeof options === 'boolean' ? options : !!options?.capture)
  const find = (type: string, fn: Listener[1], capture: boolean) => list.findIndex((item) => item.type === type && item.fn === fn && item.capture === capture)
  const drop = (type: string, fn: Listener[1], capture: boolean) => {
    const index = find(type, fn, capture)
    if (index >= 0) traces.delete(list.splice(index, 1)[0]!.trace)
  }

  target.addEventListener = (...[type, fn, options]: Listener) => {
    const capture = isCapture(options)
    if (find(type, fn, capture) < 0) {
      const trace = { what: `${name}: слухач ${type}`, from: origin() }
      traces.add(trace)
      list.push({ type, fn, capture, trace })
    }
    if (typeof options === 'object') {
      options.signal?.addEventListener('abort', () => drop(type, fn, capture))
      if (options.once) add.call(target, type, () => drop(type, fn, capture), { once: true, capture })
    }
    add.call(target, type, fn, options)
  }
  target.removeEventListener = (...[type, fn, options]: Listener) => {
    drop(type, fn, isCapture(options as Listener[2]))
    remove.call(target, type, fn, options)
  }
  restore.push(() => Object.assign(target, { addEventListener: add, removeEventListener: remove }))
}

function trackObservers(kind: 'ResizeObserver' | 'IntersectionObserver' | 'MutationObserver') {
  const Base = globalThis[kind] as unknown as new (...args: unknown[]) => { observe(...args: unknown[]): void; unobserve?(node: unknown): void; disconnect(): void }
  class Tracked extends Base {
    trace = { what: kind, from: origin() }
    nodes = new Set<unknown>()
    override observe(...args: unknown[]) {
      this.nodes.add(args[0])
      traces.add(this.trace)
      super.observe(...args)
    }

    override unobserve(node: unknown) {
      this.nodes.delete(node)
      if (!this.nodes.size) traces.delete(this.trace)
      super.unobserve?.(node)
    }

    override disconnect() {
      this.nodes.clear()
      traces.delete(this.trace)
      super.disconnect()
    }
  }
  vi.stubGlobal(kind, Tracked)
}

function trackIntervals() {
  const { setInterval: start, clearInterval: stop } = globalThis
  const running = new Map<unknown, Trace>()
  vi.stubGlobal('setInterval', (...args: Parameters<typeof start>) => {
    const id = start(...args)
    const trace = { what: 'setInterval', from: origin() }
    running.set(id, trace)
    traces.add(trace)
    return id
  })
  vi.stubGlobal('clearInterval', (id: Parameters<typeof stop>[0]) => {
    const trace = running.get(id)
    if (trace) traces.delete(trace)
    stop(id)
  })
}

const pause = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))
/** Відкривний тег: блокування прокрутки, `inert` і класи лишаються саме на ньому. */
const openTag = (element: Element) => (element.cloneNode(false) as Element).outerHTML
const pageTags = () => [document.documentElement, document.body].map(openTag).join(' ')

async function pressEverything() {
  const find = () => document.body.querySelectorAll<HTMLElement>('button, [role=combobox], input, textarea, summary, [role=slider], [role=treeitem], [role=tab]')
  // Дванадцяти натисків досить: кожне меню, вікно й підказка в демо відкриваються ними.
  for (let index = 0; index < 12; index += 1) {
    const control = find()[index]
    if (!control) return
    control.focus()
    control.dispatchEvent(new MouseEvent('mouseenter'))
    control.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse' }))
    control.click()
    control.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    await nextTick()
    await pause()
  }
}

/** Усе, що лишилося на сторінці після компонента, — і все, на що він поскаржився. */
async function leftoversOf(component: Component): Promise<string[]> {
  const complaints = new Set<string>()
  const complain = (...args: unknown[]) => void complaints.add(args.map(String).join(' ').slice(0, 300))
  vi.spyOn(console, 'warn').mockImplementation(complain)
  vi.spyOn(console, 'error').mockImplementation(complain)

  const before = { nodes: new Set<Node>(document.body.childNodes), traces: new Set(traces), tags: pageTags() }
  const added = () => Array.from(document.body.childNodes).filter((node) => !before.nodes.has(node))

  const mounted = await mountComponent(component)
  await pause()
  await pressEverything()
  mounted.unmount()
  await nextTick()
  await pause(20)
  // Вікно згасає ще кілька кадрів після того, як компонента вже немає.
  for (let turn = 0; turn < 12 && added().length; turn += 1) await pause(25)

  const nodes = added()
  nodes.forEach((node) => node.parentNode?.removeChild(node))
  const tags = pageTags()
  return [
    ...complaints,
    ...[...traces].filter((trace) => !before.traces.has(trace)).map(({ what, from }) => `${what} ← ${from}`),
    ...nodes.map((node) => `вузол ${(node as Element).outerHTML?.slice(0, 120) ?? node.nodeName}`),
    ...(tags === before.tags ? [] : [`сторінка: було ${before.tags}, стало ${tags}`]),
  ]
}

beforeEach(() => {
  trackListeners('window', window)
  trackListeners('document', document)
  trackListeners('html', document.documentElement)
  trackListeners('body', document.body)
  trackObservers('ResizeObserver')
  trackObservers('IntersectionObserver')
  trackObservers('MutationObserver')
  trackIntervals()
})

afterEach(() => {
  restore.splice(0).forEach((undo) => undo())
  vi.unstubAllGlobals()
  traces.clear()
})

describe('компонент прибирає за собою', () => {
  it('сама перевірка бачить кожен вид сліду', async () => {
    const node = document.createElement('i')
    const leaky = defineComponent(() => {
      onMounted(() => {
        window.addEventListener('scroll', () => {})
        document.addEventListener('click', () => {}, true)
        window.setInterval(() => {}, 100_000)
        new ResizeObserver(() => {}).observe(document.body)
        document.body.style.overflow = 'hidden'
        document.body.append(node)
        console.warn('скарга')
      })
      return () => null
    })

    const found = (await leftoversOf(leaky)).join('\n')
    document.body.removeAttribute('style')

    for (const sign of ['скарга', 'window: слухач scroll', 'document: слухач click', 'setInterval', 'ResizeObserver', '<i></i>', 'overflow: hidden']) {
      expect(found).toContain(sign)
    }
  })

  it.each(Object.entries(demos))('%s', async (_path, load) => {
    expect(await leftoversOf((await load()).default)).toEqual([])
  })
})
