import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Component } from 'vue'
import { nextTick } from 'vue'
import { fieldClass, fieldShellClass } from '~/utils/uiFieldStyles'
import { createConflictFinder, createMotionFinder, readClassGroups } from './helpers/classConflicts'
import { mountComponent } from './helpers/mountComponent'

const APP = resolve(import.meta.dirname, '../app')

/**
 * Пари, які пошук бачить, але які разом не стоять: умови залежать одна від
 * одної, а він розглядає кожну окремо.
 */
const NEVER_TOGETHER: Record<string, RegExp> = {
  // `link` бере розмір із linkSizes, а не з sizes; іконкова кнопка на всю ширину — w-full.
  'UiButton.vue': /^(h-auto|px-0|w-(9|10)) \+/,
  // Ширина — лише для бічних панелей, висота — лише для верхньої й нижньої.
  'UiDrawer.vue': /^(w-\S+ \+ w-full|h-\S+ \+ h-full):/,
}
const splitClasses = (value: string) => value.split(/\s+/).filter(Boolean)

/** Усі елементи всіх шаблонів бібліотеки з їхніми класами. */
async function readLibrary() {
  const shared = await readFile(resolve(APP, 'utils/uiFieldStyles.ts'), 'utf8')
  const groups = []
  for (const file of await readdir(resolve(APP, 'components/ui'), { recursive: true })) {
    if (!file.endsWith('.vue')) continue
    const source = await readFile(resolve(APP, 'components/ui', file), 'utf8')
    groups.push(...readClassGroups(source, shared).map((group) => ({ ...group, file })))
  }
  return groups
}

const demos = import.meta.glob<{ default: Component }>('../app/demos/**/*.vue')

describe('один клас на властивість', () => {
  it('бачить конфлікт, якого не видно за самою наявністю класу', async () => {
    const example = `
      <template>
        <div class="border border-line" :class="error ? 'border-danger' : ''" />
        <div class="border" :class="error ? 'border-danger' : 'border-line'" />
        <div class="text-sm leading-tight transition-colors duration-(--duration-slow) hover:border-danger border-line" />
      </template>`
    const groups = readClassGroups(example)
    const conflicts = await createConflictFinder(groups.flatMap((group) => group.slots.flat(2)))
    expect(groups.map((group) => conflicts(group.slots))).toEqual([
      ['border-line + border-danger: border-color бере з border-line'],
      [],
      [],
    ])
  })

  it('читає класи, зібрані обчислюваною змінною, словником і функцією', async () => {
    const example = `
      <script setup lang="ts">
      const SIZES = { sm: 'h-8 px-2', md: 'h-9 px-4' }
      const classes = computed(() => ['text-muted', SIZES[props.size], failed.value ? 'text-danger' : ''])
      function cell(active: boolean) {
        if (active) return 'bg-hover'
        return 'bg-card'
      }
      </script>
      <template>
        <button :class="classes" />
        <button class="px-3" :class="SIZES[size]" />
        <td :class="cell(active)" />
      </template>`
    const groups = readClassGroups(example)
    const conflicts = await createConflictFinder(groups.flatMap((group) => group.slots.flat(2)))
    expect(groups.map((group) => conflicts(group.slots))).toEqual([
      ['text-muted + text-danger: color бере з text-muted'],
      ['px-3 + px-2: padding-inline бере з px-3', 'px-3 + px-4: padding-inline бере з px-4'],
      [],
    ])
  })

  it('шаблони компонентів: жодна гілка не сперечається з іншою', async () => {
    const groups = await readLibrary()
    const conflicts = await createConflictFinder(groups.flatMap((group) => group.slots.flat(2)))
    const found = groups.flatMap(({ file, line, slots }) =>
      conflicts(slots)
        .filter((text) => !NEVER_TOGETHER[file]?.test(text))
        .map((text) => `${file}:${line} ${text}`))
    expect(found).toEqual([])
  })

  it('анімація вказує саме ту властивість, яку змінює клас', async () => {
    const example = readClassGroups(`
      <template>
        <i class="transition-[transform,color]" :class="open ? 'rotate-180' : ''" />
        <i class="transition-[rotate,color]" :class="open ? 'rotate-180' : ''" />
        <i class="transition-transform active:scale-95" />
        <i class="transition-[transform,width]" :style="{ transform }" />
      </template>`)
    const groups = await readLibrary()
    const still = await createMotionFinder([...example, ...groups].flatMap((group) => group.slots.flat(2)))
    expect(example.map((group) => still(group.slots))).toEqual([['rotate-180: rotate не анімується'], [], [], []])
    expect(groups.flatMap(({ file, line, slots }) => still(slots).map((text) => `${file}:${line} ${text}`))).toEqual([])
  })

  it('поля в кожному стані: помилка справді фарбує межу', async () => {
    const states = [{}, { error: true }, { disabled: true }, { error: true, disabled: true }]
    const lists = states.flatMap((state) => [
      fieldShellClass(state),
      ...(['sm', 'md', 'lg'] as const).flatMap((size) => [
        fieldClass(size, state),
        fieldClass(size, { ...state, padLeft: 'pl-9', padRight: 'pr-9' }),
      ]),
    ]).map(splitClasses)
    const conflicts = await createConflictFinder(lists.flat())
    expect(lists.flatMap((classes) => conflicts([[classes]]))).toEqual([])
  })

  // Монтує всі демо бібліотеки, тож на зайнятій машині типових 5 секунд не вистачає.
  it('демо: класи, які склалися в рантаймі', { timeout: 60_000 }, async () => {
    const seen = new Map<string, string>()
    const loaded = await Promise.all(
      Object.entries(demos).map(async ([path, load]) => [path, (await load()).default] as const),
    )
    for (const [path, demo] of loaded) {
      const mounted = await mountComponent(demo)
      const collect = () => {
        for (const element of document.querySelectorAll('[class]')) {
          seen.set(splitClasses(element.getAttribute('class')!).join(' '), path.split('/').at(-1)!)
        }
      }
      collect()
      // Відкриті панелі й підсвічений пункт: у закритому демо їх просто немає.
      for (const trigger of mounted.host.querySelectorAll<HTMLElement>('button[aria-expanded="false"], input[aria-expanded="false"]')) {
        trigger.click()
        await nextTick()
        await nextTick()
        const target = document.activeElement ?? trigger
        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
        await nextTick()
        collect()
      }
      mounted.unmount()
      document.body.replaceChildren()
    }
    const conflicts = await createConflictFinder([...seen.keys()].flatMap(splitClasses))
    const found = [...seen].flatMap(([classes, file]) => conflicts([[splitClasses(classes)]]).map((text) => `${file} ${text}`))
    expect([...new Set(found)]).toEqual([])
  })
})
