import { beforeAll, describe, expect, it } from 'vitest'
import { findMissingImports, readStandardGlobals } from '../scripts/missing-imports'

let globals: Set<string>
beforeAll(async () => {
  globals = await readStandardGlobals()
})

const sfc = (script: string, template: string, attrs = '') =>
  `<script setup lang="ts"${attrs}>\n${script}\n</script>\n\n<template>\n${template}\n</template>\n`
const names = (source: string, path = 'UiExample.vue') =>
  findMissingImports(source, path, globals).map((found) => found.name)

describe('findMissingImports', () => {
  it('бачить те, що підставляє Nuxt: функцію, тип, компонент, виклик у шаблоні', () => {
    expect(names(sfc('const open = ref(false)', '<p>{{ open }}</p>'))).toEqual(['ref'])
    expect(names(sfc('let el: ComputedRef<string>', '<p />'))).toEqual(['ComputedRef'])
    expect(names(sfc('', '<UiButton><NuxtLink /></UiButton>'))).toEqual(['UiButton', 'NuxtLink'])
    expect(names(sfc('', '<p :title="uiText(\'x\')" />'))).toEqual(['uiText'])
    expect(names('export const doubled = computed(() => 2)', 'double.ts')).toEqual(['computed'])
  })

  it('вказує рядок і називає кожне імʼя один раз', () => {
    expect(findMissingImports(sfc('const a = ref(1)\nconst b = ref(2)', '<p />'), 'UiExample.vue', globals))
      .toEqual([{ line: 2, name: 'ref' }])
  })

  it('приймає імпорт, власні змінні, пропси, змінні циклу й слота', () => {
    const script = `import { computed as derived } from 'vue'
import type { Item } from './items'
const props = defineProps<{ items?: Item[]; label?: string }>()
const { items: list = [] as const, ...rest } = props
const total = derived(() => list.length + Object.keys(rest).length)
const pick = <K extends keyof Item>({ id }: Item, key: K) => ({ id, key })`
    const template = `<UiExample v-for="({ id }, index) in items" :key="id" v-slot="{ close }" @click="close(index, $event)">
  {{ label }} {{ total }} {{ pick(items[index], 'id') }}
</UiExample>`
    expect(names(sfc(script, template))).toEqual([])
  })

  it('параметр generic — теж оголошення', () => {
    expect(names(sfc('defineProps<{ rows: T[] }>()', '<p />', ' generic="T extends object"'))).toEqual([])
  })

  it('глобальні імена браузера не потребують імпорту', () => {
    expect(names(sfc('const observer = new ResizeObserver(() => requestAnimationFrame(() => window.scrollTo(0, 0)))', '<p />')))
      .toEqual([])
  })
})
