<script setup lang="ts">
import { computed, inject, useId } from 'vue'
import DocsText from '~/components/docs/DocsText.vue'

/**
 * Таблиця API компонента.
 *
 * Дані беруться з nuxt-component-meta, тобто з самого SFC. Рукописних
 * таблиць тут немає навмисно: у двох вихідних проєктах довідники описують
 * props, яких у компонентах уже немає, — саме цей дрейф ми й прибираємо.
 */

const props = defineProps<{
  /**
   * Ім'я компонента. Зазвичай НЕ задається: береться з `component:` у
   * frontmatter сторінки, щоб назва не дублювалась у markdown.
   */
  name?: string
}>()

defineSlots<Record<string, never>>()

// До першого await: після нього екземпляр компонента вже недоступний.
const uid = useId()

const pageComponent = inject<string | undefined>('docsPageComponent', undefined)
const pageEmitDescriptions = inject<Record<string, string>>('docsPageEmitDescriptions', {})

const target = computed(() => props.name ?? pageComponent)

interface MetaProp {
  name: string
  type: string
  default?: string
  required?: boolean
  description?: string
}
interface MetaNamed {
  name: string
  type?: string
  description?: string
}
interface MetaSlot extends MetaNamed {
  /**
   * Те, що слот віддає в шаблон, по одному полю. Суцільний `{ … }` на дев'ять
   * полів в одній комірці ніхто не читає.
   */
  fields?: string[]
}

const { data: meta } = await useAsyncData(
  () => `component-meta:${target.value}`,
  async () => {
    if (!target.value) return null
    return await $fetch<{
      meta?: { props?: MetaProp[]; events?: MetaNamed[]; slots?: MetaSlot[]; exposed?: MetaNamed[] }
    }>(`/api/component-meta/${target.value}`)
  },
  { watch: [target] },
)

interface ApiRow {
  name: string
  /** Перелік значень, поля слота чи один суцільний тип — кожен окремим чипом. */
  types: string[]
  default?: string
  required?: boolean
  description?: string
}
interface ApiSection {
  id: 'props' | 'events' | 'slots' | 'exposed'
  title: string
  typeTitle: string
  rows: ApiRow[]
}

/**
 * Літеральний union розбиваємо на чипи.
 *
 * Саме заради цього і робилася автогенерація: перелік допустимих значень —
 * те, по що читач відкриває таблицю. Аліас (`Variant`) сюди не потрапляє,
 * бо в компонентах union оголошується інлайново в defineProps.
 */
function typeChips(type = ''): string[] {
  const parts = type.split('|').map((part) => part.trim())
  return parts.length > 1 && parts.every((part) => /^["'].*["']$/.test(part)) ? parts.map((part) => part.slice(1, -1)) : [type]
}

/** Аргументи події записано кортежем: `[value: string]`. Без даних він порожній. */
function eventData(type = '[]'): string[] {
  const inner = type.replace(/^\[|\]$/g, '').trim()
  return inner ? [inner] : []
}

const sections = computed(() => {
  const { props: own = [], events = [], slots = [], exposed = [] } = meta.value?.meta ?? {}
  const all: ApiSection[] = [
    {
      id: 'props',
      title: 'Props',
      typeTitle: 'Тип',
      rows: own.map((row) => ({
        ...row,
        types: typeChips(row.type),
        // Явне undefined у withDefaults означає «не задано» — читачеві це не значення.
        default: row.default === 'undefined' ? undefined : row.default,
      })),
    },
    {
      id: 'events',
      title: 'Події',
      typeTitle: 'Дані',
      rows: events.map(({ name, type }) => ({ name, types: eventData(type), description: pageEmitDescriptions[name] })),
    },
    {
      id: 'slots',
      title: 'Слоти',
      typeTitle: 'Дані',
      rows: slots.map(({ name, fields = [], description }) => ({ name, types: fields, description })),
    },
    {
      id: 'exposed',
      title: 'Доступно через ref',
      typeTitle: 'Тип',
      rows: exposed.map(({ name, type, description }) => ({ name, types: type ? [type] : [], description })),
    },
  ]
  return all.filter(({ rows }) => rows.length)
})
</script>

<template>
  <div v-if="target" class="not-prose my-6 space-y-8">
    <p v-if="meta && !sections.length" class="text-sm text-muted">Пропсів, подій і слотів компонент не має.</p>

    <section v-for="{ id, title, typeTitle, rows } in sections" :key="id">
      <h3 :id="`${uid}-${id}`" class="mb-3 text-base font-semibold text-ink">{{ title }}</h3>
      <!--
        На телефоні рядок — картка: назва з типовим значенням зверху, опис на
        всю ширину. Чотирма колонками опис виїжджав за екран, а він тут
        головний. Ролі виписано явно: зі зміненим display Safari перестає
        вважати <table> таблицею.
      -->
      <div class="overflow-x-auto rounded-card border border-line">
        <table role="table" :aria-labelledby="`${uid}-${id}`" class="block w-full text-sm md:table md:min-w-[36rem]">
          <thead role="rowgroup" class="sr-only md:not-sr-only md:table-header-group">
            <tr role="row" class="border-b border-line bg-subtle text-left">
              <th role="columnheader" class="px-3 py-2 font-medium">Назва</th>
              <th role="columnheader" class="px-3 py-2 font-medium">{{ typeTitle }}</th>
              <th v-if="id === 'props'" role="columnheader" class="px-3 py-2 font-medium">Типово</th>
              <th role="columnheader" class="px-3 py-2 font-medium">Опис</th>
            </tr>
          </thead>
          <tbody role="rowgroup" class="block md:table-row-group">
            <tr
              v-for="row in rows"
              :key="row.name"
              role="row"
              class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 border-b border-line p-3 last:border-0 md:table-row"
            >
              <td role="cell" class="md:px-3 md:py-2 md:align-top">
                <code class="font-mono text-xs text-accent">{{ row.name }}</code>
              </td>
              <td role="cell" class="max-md:order-1 max-md:col-span-2 md:px-3 md:py-2 md:align-top" :class="{ 'max-md:hidden': !row.types.length }">
                <!-- Значення — в рядок, поля слота — одне під одним. -->
                <div v-if="row.types.length" class="flex gap-1" :class="id === 'slots' ? 'flex-col items-start' : 'flex-wrap'">
                  <code v-for="type in row.types" :key="type" class="min-w-0 font-mono text-xs text-muted">{{ type }}</code>
                </div>
                <span v-else class="text-xs text-muted">—</span>
              </td>
              <td v-if="id === 'props'" role="cell" class="md:px-3 md:py-2 md:align-top">
                <span v-if="row.required" class="text-xs text-danger">обов'язковий</span>
                <template v-else-if="row.default">
                  <span class="text-xs text-muted md:hidden">типово&nbsp;</span>
                  <code class="font-mono text-xs text-muted">{{ row.default }}</code>
                </template>
                <span v-else class="text-xs text-muted max-md:hidden">—</span>
              </td>
              <td role="cell" class="text-muted max-md:order-2 max-md:col-span-2 md:px-3 md:py-2 md:align-top">
                <DocsText :text="row.description" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
