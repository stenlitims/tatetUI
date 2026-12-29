<script setup lang="ts">
import { uiLocale, uiText } from '~/composables/useUiText'
import { computed } from 'vue'

export interface TimelineItem {
  /** Стабільний ключ для `:key`. */
  id: string | number
  /** Що сталося. Формулюйте як подію, а не як стан. */
  title: string
  /** Подробиці під заголовком. */
  description?: string
  /**
   * Машинна мітка ISO 8601 для `<time datetime>`. Джерело і семантики, і —
   * якщо немає `time` — видимого підпису. Момент у UTC пишіть із `Z`: час без
   * зсуву друкується рівно тими цифрами, що в рядку.
   */
  datetime?: string
  /** Готовий видимий підпис часу. Перекриває форматування `datetime`. */
  time?: string
  /** Смисловий колір крапки. */
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'neutral'
}

const props = withDefaults(
  defineProps<{
    /** Події в порядку показу. */
    items: TimelineItem[]
    /** Тег кореня. `ol` — хронологія, `ul` — набір подій без порядку. */
    as?: 'ol' | 'ul'
    /** Щільність. `sm` для довгих стрічок. */
    density?: 'sm' | 'md'
    /** Лінія-конектор між крапками. */
    connector?: boolean
    /**
     * Що саме друкувати з `datetime`. У `datetime` року немає — у стрічці за
     * останні тижні він зайвий; для старших подій беріть `full`, де є і рік, і
     * час. Дата без часу завжди друкується датою.
     */
    dateFormat?: 'date' | 'datetime' | 'full' | 'time'
    /**
     * Часовий пояс форматування — ЯВНИЙ навмисно. Діє для моментів: міток із
     * `Z` чи зсувом.
     *
     * Сторінки прередеряться в Node, а гідратуються в браузері. Без
     * фіксованого поясу `Intl` бере пояс процесу, і сервер із клієнтом
     * друкують різний час — гідратаційний розсинхрон на кожній події.
     */
    timeZone?: string
    /** Локаль форматування дати. Типово — мова з `setUiLocale()`, а без неї `uk-UA`. */
    locale?: string
    /** Текст, коли подій немає. */
    emptyText?: string
  }>(),
  {
    as: 'ol',
    density: 'md',
    connector: true,
    dateFormat: 'datetime',
    timeZone: 'Europe/Kyiv',
    emptyText: 'Подій немає',
  },
)

type Density = NonNullable<typeof props.density>
type DateFormat = NonNullable<typeof props.dateFormat>
type Tone = NonNullable<TimelineItem['tone']>

defineSlots<{
  /** Повний рендер однієї події замість заголовка й опису. */
  item?: (props: { item: TimelineItem; index: number; last: boolean }) => unknown
  /** Вміст маркера: іконка замість крапки. */
  dot?: (props: { item: TimelineItem; index: number }) => unknown
  /** Показується замість `emptyText`, коли подій немає. */
  empty?: () => unknown
}>()

const DOT_TONE: Record<Tone, string> = {
  accent: 'bg-accent-solid',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
  neutral: 'bg-neutral',
}

/*
 * Одна константа на щільність — і крапка, і відступ, і межі лінії рахуються
 * з неї: лінія тягнеться вниз рівно на відступ під подією (`-bottom` = `pad`).
 */
const DENSITY: Record<Density, { gap: string; pad: string; dot: string; line: string; text: string }> = {
  sm: { gap: 'gap-3', pad: 'pb-4', dot: 'h-2 w-2 mt-1.5', line: 'top-4 -bottom-4', text: 'text-sm' },
  md: { gap: 'gap-4', pad: 'pb-6', dot: 'h-2.5 w-2.5 mt-1.5', line: 'top-5 -bottom-6', text: 'text-sm' },
}

const DAY = { day: 'numeric', month: 'long' } as const
const CLOCK = { hour: '2-digit', minute: '2-digit' } as const
const PARTS: Record<DateFormat, Intl.DateTimeFormatOptions> = {
  date: { ...DAY, year: 'numeric' },
  datetime: { ...DAY, ...CLOCK },
  full: { ...DAY, year: 'numeric', ...CLOCK },
  time: CLOCK,
}

const formatters = computed(() => {
  const format = (parts: Intl.DateTimeFormatOptions, timeZone: string) =>
    new Intl.DateTimeFormat(props.locale || uiLocale(), { ...parts, timeZone })
  const parts = PARTS[props.dateFormat]
  return { moment: format(parts, props.timeZone), wall: format(parts, 'UTC'), day: format(PARTS.date, 'UTC') }
})

/*
 * Мітка без зсуву — «стінний» час: «2026-08-17T16:40» друкується як 16:40.
 * `new Date` читає її в поясі ПРОЦЕСУ, тож сервер в UTC і браузер у Києві
 * показували різні години — той самий розсинхрон, від якого береже timeZone.
 * Дату без часу він, навпаки, вважає північчю UTC, і в Києві до неї
 * дописувалося вигадане «03:00». Тому цифри рядка читаємо й друкуємо в UTC.
 */
const WALL_CLOCK = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?))?$/

function visibleTime(item: TimelineItem): string {
  if (item.time) return item.time
  if (!item.datetime) return ''
  const [, day, clock] = WALL_CLOCK.exec(item.datetime) ?? []
  const parsed = new Date(day ? `${day}T${clock ?? '00:00'}Z` : item.datetime)
  if (Number.isNaN(parsed.getTime())) return ''
  if (!day) return formatters.value.moment.format(parsed)
  return (clock ? formatters.value.wall : formatters.value.day).format(parsed)
}
</script>

<template>
  <div v-if="!items.length">
    <slot name="empty">
      <p class="text-sm text-muted">{{ uiText(emptyText) }}</p>
    </slot>
  </div>

  <component :is="as" v-else class="list-none">
    <li
      v-for="(item, index) in items"
      :key="item.id"
      class="flex"
      :class="[DENSITY[density].gap, index === items.length - 1 ? '' : DENSITY[density].pad]"
    >
      <div class="relative shrink-0">
        <!--
          Конектор — окремий сегмент на кожній події, крім останньої. Одна
          наскрізна лінія на контейнері звисала б нижче останньої крапки
          щоразу, коли остання подія коротша за попередні.

          Він — у колонці маркера й по її центру: порахований під крапку, біля
          ширшої іконки зі слота `dot` він ішов уздовж її лівого краю.
        -->
        <span
          v-if="connector && index !== items.length - 1"
          aria-hidden="true"
          class="absolute left-[calc(50%-0.5px)] w-px bg-line"
          :class="DENSITY[density].line"
        />
        <!-- relative без z-index: вище за лінію, бо йде після неї. Маркер із
             z-10 лягав і поверх липкої шапки сторінки. -->
        <div class="relative">
          <slot name="dot" :item="item" :index="index">
            <!-- ring-card відриває крапку від лінії конектора: без просвіту
                 крапка й лінія зливаються в одну паличку з потовщенням. -->
            <span
              aria-hidden="true"
              class="block rounded-full ring-4 ring-card"
              :class="[DENSITY[density].dot, DOT_TONE[item.tone ?? 'neutral']]"
            />
          </slot>
        </div>
      </div>

      <div class="min-w-0 flex-1">
        <slot name="item" :item="item" :index="index" :last="index === items.length - 1">
          <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <p class="font-medium wrap-anywhere text-ink" :class="DENSITY[density].text">{{ item.title }}</p>
            <time v-if="visibleTime(item)" :datetime="item.datetime" class="shrink-0 text-xs text-muted">
              {{ visibleTime(item) }}
            </time>
          </div>
          <p v-if="item.description" class="mt-1 text-sm leading-relaxed break-words text-muted">
            {{ item.description }}
          </p>
        </slot>
      </div>
    </li>
  </component>
</template>
