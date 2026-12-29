import { h, ref, Suspense } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NuxtComponentMeta } from 'nuxt-component-meta'
import ComponentApi from '~/components/content/ComponentApi.vue'
import DocsText from '~/components/docs/DocsText.vue'
import { readSurface, restoreSourceTypes } from '../build/component-surface'
import { findUnknownApi, readExamples } from '../scripts/examples'
import { mountComponent } from './helpers/mountComponent'

const SAMPLE = `<script setup lang="ts" generic="T">
const props = withDefaults(defineProps<{
  /** Значення. */
  modelValue: string | number | null
  /** Розмір. */
  size?:
    | 'sm' // дрібний
    | 'md'
}>(), { size: 'md' })
const emit = defineEmits<{ 'update:modelValue': [value: string | null]; rowClick: [item: T] }>()
defineSlots<{
  /** \`cell-<value>\` — власний рендер комірки. */
  [key: \`cell-\${string}\`]: (props: { item: T; menu: { open: boolean; close: () => void } }) => unknown
  /** Порожній стан. */
  empty?: () => unknown
}>()
defineExpose({
  /** Ставить фокус. */
  focus: () => {},
  reset,
})
</script>`

describe('таблиці API', () => {
  it('беруть типи з коду: з null, у порядку автора й без коментарів', () => {
    const { props, events } = readSurface(SAMPLE)

    expect(props).toEqual([
      { name: 'modelValue', type: 'string | number | null', required: true },
      { name: 'size', type: `'sm' | 'md'`, required: false },
    ])
    expect(events).toEqual([
      { name: 'update:modelValue', type: '[value: string | null]' },
      { name: 'rowClick', type: '[item: T]' },
    ])
  })

  it('показують слот зі змінною назвою і те, що він віддає', () => {
    const { slots, exposed } = readSurface(SAMPLE)

    expect(slots[0]).toMatchObject({
      name: 'cell-<value>',
      prefix: 'cell-',
      fields: ['item: T', 'menu: { open: boolean; close: () => void; }'],
      description: 'Власний рендер комірки.',
    })
    expect(slots[1]).toMatchObject({ name: 'empty', fields: [], description: 'Порожній стан.' })
    expect(exposed).toEqual([{ name: 'focus', description: 'Ставить фокус.' }, { name: 'reset', description: '' }])
  })

  it('виправляють те, що nuxt-component-meta переказує неточно', () => {
    const row = (name: string, type: string) => ({ name, type, description: `опис ${name}` })
    const schema = {
      UiInput: { meta: { props: [row('size', '"md" | "sm" | "lg"'), row('disabled', 'boolean'), row('modelValue', 'string | number')], events: [row('update:modelValue', '[value: string]')], slots: [] } },
      UiTable: { meta: { props: [], events: [], slots: [row('empty', 'any')] } },
      NuxtLink: { meta: { props: [row('to', 'string')], events: [], slots: [] } },
    } as unknown as NuxtComponentMeta

    const fixed = restoreSourceTypes(schema, process.cwd())

    expect(fixed.UiInput!.meta.props).toMatchObject([
      { name: 'modelValue', type: 'string | number | null', description: 'опис modelValue' },
      { name: 'size', type: `'sm' | 'md' | 'lg'` },
      // Пропущений булевий пропс Vue сам робить false.
      { name: 'disabled', type: 'boolean', default: 'false' },
    ])
    expect(fixed.UiInput!.meta.events[0]!.type).toContain('null')
    expect(fixed.UiTable!.meta.slots.map(({ name }) => name)).toEqual(expect.arrayContaining(['cell-<value>', 'header-<value>', 'empty']))
    expect(fixed.NuxtLink!.meta.props[0]!.type).toBe('string')
  })

  it('опис: код — кодом, перенос рядка — пробілом, новий абзац — лише після порожнього рядка', async () => {
    const view = await mountComponent(DocsText, { text: 'Через `v-model`. Рядок\nдовший за файл.\n\nДругий абзац.' })
    expect(view.host.querySelectorAll('p')).toHaveLength(2)
    expect(view.host.querySelector('code')?.textContent).toBe('v-model')
    expect(view.host.querySelector('p')?.textContent).toBe('Через v-model. Рядок\nдовший за файл.')

    await view.update({ text: undefined })
    expect(view.host.textContent).toBe('—')
    view.unmount()
  })

  describe('рядки таблиці', () => {
    afterEach(() => vi.unstubAllGlobals())

    async function showApi(meta: Record<string, unknown[]>) {
      vi.stubGlobal('useAsyncData', async (_key: unknown, load: () => Promise<unknown>) => ({ data: ref(await load()) }))
      vi.stubGlobal('$fetch', async () => ({ meta }))
      const view = await mountComponent(() => h(Suspense, null, { default: () => h(ComponentApi, { name: 'UiThing' }) }))
      await new Promise((resolve) => setTimeout(resolve))
      return view
    }

    it('показують значення по одному, дані без дужок кортежу, а «не задано» — рискою', async () => {
      const view = await showApi({
        props: [
          { name: 'size', type: `'sm' | 'md'`, default: '"md"', description: 'Розмір.' },
          { name: 'items', type: 'T[]', required: true },
          { name: 'label', type: 'string | null', default: 'undefined' },
        ],
        events: [{ name: 'close', type: '[]' }, { name: 'pick', type: '[files: File[]]' }],
        slots: [{ name: 'item', fields: ['item: T', 'open: boolean'] }, { name: 'empty' }],
        exposed: [],
      })
      const text = (node: Element) => node.textContent!.replace(/\s+/g, ' ').trim()
      const rows = [...view.host.querySelectorAll('tbody tr')].map((row) => [...row.querySelectorAll('td')].map((cell) => {
        const chips = [...cell.querySelectorAll('code')].map(text)
        return chips.length > 1 ? chips : text(cell)
      }))

      expect(rows).toEqual([
        ['size', ['sm', 'md'], 'типово "md"', 'Розмір.'],
        ['items', 'T[]', `обов'язковий`, '—'],
        ['label', 'string | null', '—', '—'],
        ['close', '—', '—'],
        ['pick', 'files: File[]', '—'],
        ['item', ['item: T', 'open: boolean'], '—'],
        ['empty', '—', '—'],
      ])
      // Порожнього розділу «Доступно через ref» немає.
      expect([...view.host.querySelectorAll('h3')].map(text)).toEqual(['Props', 'Події', 'Слоти'])
      view.unmount()
    })

    it('компонент без пропсів, подій і слотів так і каже, а не лишає порожній розділ', async () => {
      const view = await showApi({ props: [], events: [], slots: [], exposed: [] })
      expect(view.host.textContent).toContain('Пропсів, подій і слотів компонент не має.')
      view.unmount()
    })
  })
})

describe('приклади показують лише те, що є', () => {
  const components = new Map([['UiThing', readSurface(SAMPLE)]])
  const complaintsAbout = (code: string) => findUnknownApi(code, components).map(({ line, message }) => `${line}: ${message}`)

  it('справний приклад не викликає скарг', () => {
    expect(complaintsAbout(`<UiThing v-model="value" size="sm" class="mt-2" aria-label="Назва" @row-click="open" @click="log">
  <template #cell-status="{ item }">{{ item }}</template>
  <template v-if="isEmpty" #empty>Порожньо</template>
</UiThing>`)).toEqual([])
  })

  it.each([
    ['пропс', `<UiThing :model-value="1" :items="[]" />`, '1: <UiThing> немає пропса «items»'],
    ['подію', `<UiThing :model-value="1" @select="pick" />`, '1: <UiThing> немає події «select»'],
    ['слот', `<UiThing :model-value="1">\n  <template #footer>Низ</template>\n</UiThing>`, '2: <UiThing> немає слота «footer»'],
    ['v-model', `<UiThing :model-value="1" v-model:size="size" />`, '1: <UiThing> немає v-model для «size»'],
    ['обов\'язковий пропс', `<UiThing size="sm" />`, `1: <UiThing> не передано обов'язковий пропс «modelValue»`],
    ['компонент', `<UiOther />`, '1: <UiOther> такого компонента немає'],
  ])('ловить %s', (_what, code, message) => {
    expect(complaintsAbout(code)).toEqual([message])
  })

  it('решту атрибутів віддає тому, чим компонент став через as', () => {
    const card = new Map([['UiCard', readSurface('<script setup lang="ts">defineProps<{ as?: string }>()</script>')]])
    expect(findUnknownApi('<UiCard :as="NuxtLink" to="/orders" />', card)).toEqual([])
    expect(findUnknownApi('<UiCard to="/orders" />', card)).toHaveLength(1)
  })

  it('знаходить блоки на сторінці й рахує рядки від її початку', () => {
    const page = 'Вступ\n\n```ts\nconst a = 1\n```\n\n```vue\n<UiThing />\n```\n'
    expect(readExamples(page)).toEqual([{ code: '<UiThing />\n', line: 8 }])
  })

  it('повний .vue читається як є: рядки не зсунуто', () => {
    expect(complaintsAbout(`<script setup lang="ts">\nconst a = 1\n</script>\n\n<template>\n  <UiOther />\n</template>`)).toEqual(['6: <UiOther> такого компонента немає'])
  })
})
