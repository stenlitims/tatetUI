import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { knownClasses } from './helpers/classConflicts'

/**
 * Компоненти написані під Tailwind v4, а копіюють їх і в проєкти на v3. Клас,
 * якого v3 не знає, помилки не дає — він просто не генерується. Тому кожен
 * такий випадок має бути на сторінці «Токени»: у конфігу або в таблиці замін.
 */
const ROOT = resolve(import.meta.dirname, '..')

const V3_SPACING = new Set(
  '0 0.5 1 1.5 2 2.5 3 3.5 4 5 6 7 8 9 10 11 12 14 16 20 24 28 32 36 40 44 48 52 56 60 64 72 80 96'.split(' '),
)
const SPACED =
  /^-?(?:[mp][xytblrse]?|[wh]|(?:min|max)-[wh]|size|gap(?:-[xy])?|space-[xy]|top|right|bottom|left|start|end|inset(?:-[xy])?|basis|translate-[xy]|scroll-[mp][xytblrse]?)-(\d+(?:\.\d+)?)$/
const NEW_VARIANT = /^(?:not|in|nth|pointer|any-pointer)-|^(?:inert|starting)$|^@/
const NEW_UTILITY =
  /^(?:wrap-(?:anywhere|break-word)|outline-hidden|(?:bg-(?:linear|radial|conic)|mask|text-shadow|field-sizing|inset-(?:shadow|ring)|scheme|font-stretch|perspective)-.+|(?:rounded|shadow|blur|drop-shadow)-2?xs)$/

/** Що сторінка мусить назвати, аби цей клас запрацював на v3. */
function neededOnV3(className: string): string[] {
  const parts = className.split(/:(?![^[(]*[\])])/)
  const utility = parts.pop()!
  const name = utility.replace(/!$/, '')
  const needed = parts.filter((variant) => NEW_VARIANT.test(variant)).map((variant) => `addVariant('${variant}'`)
  if (utility.endsWith('!')) needed.push('знак оклику')
  if (NEW_UTILITY.test(name)) needed.push(name)
  if (name === '@container') needed.push(`'${name}'`)
  // Решту анімацій v3 має з коробки.
  if (/^animate-(?!none$|spin$|ping$|pulse$|bounce$)/.test(name)) needed.push(`'${name.slice(8)}'`)
  const variable = name.match(/^([\w-]+-)\(--/)
  if (variable) needed.push(`${variable[1]}(--`)
  const step = name.match(SPACED)?.[1]
  if (step && !V3_SPACING.has(step)) needed.push(`'${step}':`)
  const fraction = name.match(/^(?:min|max)-[wh]-(\d+\/\d+)$/)?.[1]
  if (fraction) needed.push(`'${fraction}':`)
  const moved = name.startsWith('transition-[') && name.match(/\b(translate|scale|rotate)\b/)?.[1]
  if (moved) needed.push(`transition-[${moved}]`)
  return needed
}

async function readSources(directory: string): Promise<string[]> {
  const files = await readdir(resolve(ROOT, directory), { recursive: true })
  return Promise.all(files.filter((file) => /\.(?:vue|ts)$/.test(file)).map((file) => readFile(resolve(ROOT, directory, file), 'utf8')))
}

describe('Tailwind v3', () => {
  it('бачить те, чого v3 не згенерує', () => {
    expect(neededOnV3('md:hover:bg-card')).toEqual([])
    expect(neededOnV3('pointer-coarse:after:h-12')).toEqual(["addVariant('pointer-coarse'"])
    expect(neededOnV3('duration-(--duration-fast)')).toEqual(['duration-(--'])
    expect(neededOnV3('min-h-13')).toEqual(["'13':"])
    expect(neededOnV3('w-[calc(100%-4.5rem)]')).toEqual([])
    expect(neededOnV3('[&:not(:last-child)]:mb-2')).toEqual([])
    expect(neededOnV3('transition-[color,scale]')).toEqual(['transition-[scale]'])
  })

  it('сторінка «Токени» називає кожен клас v4, що є в компонентах', async () => {
    const sources = (await Promise.all(['app/components/ui', 'app/utils', 'app/composables'].map(readSources))).flat()
    const classes = await knownClasses(new Set(sources.join('\n').split(/[\s'"`]+/)))
    const page = await readFile(resolve(ROOT, 'content/docs/foundations/tokens.md'), 'utf8')
    const guide = page.slice(page.indexOf('## Конфіг для Tailwind v3'))
    const missing = classes.flatMap((name) => neededOnV3(name).filter((key) => !guide.includes(key)).map((key) => `${name} → ${key}`))
    expect([...new Set(missing)].sort()).toEqual([])
  })
})
