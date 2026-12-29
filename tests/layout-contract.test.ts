import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { h } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { describe, expect, it } from 'vitest'
import UiButton from '~/components/ui/UiButton.vue'
import UiMultiSelect from '~/components/ui/UiMultiSelect.vue'
import UiPageHeader from '~/components/ui/UiPageHeader.vue'
import { mountComponent } from './helpers/mountComponent'

const UI = resolve(import.meta.dirname, '../app/components/ui')
const MARGIN = /(?:^|[\s'"`:])-?m[xytblrse]?-(?!auto)[\w.[\]()-]+/

/** Класи кореневих елементів шаблону: статичні й вирази `:class` разом. */
function rootClasses(source: string): string[] {
  const children = parse(source).descriptor.template?.ast?.children ?? []
  return children.flatMap((node) => {
    if (!('props' in node)) return []
    return node.props.flatMap((prop) => {
      if ('value' in prop) return prop.name === 'class' ? [prop.value?.content ?? ''] : []
      const argument = 'arg' in prop && prop.arg && 'content' in prop.arg ? prop.arg.content : ''
      return argument === 'class' && prop.exp && 'content' in prop.exp ? [prop.exp.content] : []
    })
  })
}

describe('компонент у чужій розкладці', () => {
  it('корінь не має власних зовнішніх відступів: вони перебивають space-y батька', () => {
    expect(rootClasses('<template><nav class="-my-3.5 px-1" /></template>').some((item) => MARGIN.test(item))).toBe(true)

    const found = readdirSync(UI)
      .filter((file) => file.endsWith('.vue'))
      .flatMap((file) => rootClasses(readFileSync(resolve(UI, file), 'utf8')).filter((item) => MARGIN.test(item)).map((item) => `${file}: ${item}`))
    expect(found).toEqual([])
  })

  it('поле в сітці стискається, а не розсуває її своїм текстом', async () => {
    const options = ['Опубліковано', 'Чернетка', 'Заплановано'].map((label) => ({ value: label, label }))
    const mounted = await mountComponent(UiMultiSelect, {
      modelValue: options.map((option) => option.value),
      options,
      class: 'sm:w-64',
    })
    expect([...mounted.host.firstElementChild!.classList]).toEqual(['min-w-0', 'sm:w-64'])
    mounted.unmount()
  })

  it('кнопка, розтягнута класом, тримає підпис по центру', async () => {
    const mounted = await mountComponent(UiButton, { class: 'flex-1' }, { default: () => 'Додати в кошик' })
    expect(mounted.host.querySelector('button')!.classList.contains('justify-center')).toBe(true)
    mounted.unmount()
  })

  it('дії в шапці сторінки переносяться, коли не вміщаються в рядок', async () => {
    const mounted = await mountComponent(UiPageHeader, { title: 'Клієнт' }, { actions: () => h('button', 'Нова угода') })
    const actions = mounted.host.querySelector('button')!.parentElement!
    expect(actions.classList.contains('flex-wrap')).toBe(true)
    expect(actions.classList.contains('max-w-full')).toBe(true)
    mounted.unmount()
  })
})
