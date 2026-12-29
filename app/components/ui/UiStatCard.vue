<script setup lang="ts">
import { uiLocale, uiText } from '~/composables/useUiText'
import { computed } from 'vue'
import { NuxtLink } from '#components'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'

const props = withDefaults(
  defineProps<{
    /** Назва метрики. Коротка іменна група: «Замовлення», не «Скільки замовлень». */
    label: string
    /** Головне число. Форматування — на боці споживача, компонент друкує рядок як є. */
    value?: string | number | null
    /**
     * Зміна відносно попереднього періоду. ЗНАК визначає стрілку, а тон —
     * `deltaGood`, і розводити їх обов'язково: для «Відмов» падіння зелене,
     * для «Виручки» — червоне. Друкується до двох знаків після коми; зміна,
     * що округлилась до нуля, показується як «без змін».
     */
    delta?: number | null
    /** Як друкувати `delta`: `12` → «+12 %» або «+12». */
    deltaFormat?: 'percent' | 'absolute'
    /**
     * Який напрям вважати добрим. `none` лишає стрілку, але прибирає колір:
     * метрика змінилась, а «краще» для неї не визначено.
     */
    deltaGood?: 'up' | 'down' | 'none'
    /** Підпис під дельтою: «проти минулого тижня». */
    hint?: string
    /**
     * Повне значення для скрінрідера, коли видиме скорочене («1,2 млн»).
     * Без нього буде зачитано саме скорочення.
     */
    valueLabel?: string
    /** Показує скелетони, зберігаючи висоту плитки — сітка не перебудовується. */
    loading?: boolean
    /** Робить плитку посиланням. Зберігає Ctrl+клік і середній клік. */
    to?: string
    /** Щільність плитки. */
    size?: 'sm' | 'md'
  }>(),
  { deltaFormat: 'percent', deltaGood: 'up', size: 'md' },
)

type DeltaGood = NonNullable<typeof props.deltaGood>
type Size = NonNullable<typeof props.size>

defineSlots<{
  /** Іконка у верхньому правому куті плитки. */
  icon?: () => unknown
  /** Спарклайн або міні-графік під значенням. Компонент нічого не малює сам. */
  trend?: () => unknown
  /** Власний рендер значення: чип, посилання, дві величини поруч. */
  value?: (props: { value: string | number | null }) => unknown
  /** Рядок під дельтою замість `hint`. */
  footer?: () => unknown
}>()

const PADDING: Record<Size, string> = { sm: 'p-4', md: 'p-5' }
/*
 * Кегль — від ширини плитки, а не екрана. У двох колонках на телефоні
 * «₴1 284 300» було ширше за плитку й вилазило за її край: нерозривні пробіли
 * між групами цифр перенести число не дають, а рвати його будь-де не можна:
 * половина числа читається як інше число. Висота рядка при цьому стала, тож
 * плитки різної ширини лишаються однаково високими.
 */
const VALUE_SIZE: Record<Size, string> = {
  sm: 'text-[clamp(1.125rem,13cqi,1.5rem)] leading-8',
  md: 'text-[clamp(1.125rem,13cqi,1.875rem)] leading-9',
}
// Разом із відступом — рівно рядок значення: з однаковим скелетоном щільна
// плитка підскакувала, коли приходили дані.
const VALUE_SKELETON: Record<Size, string> = { sm: 'h-7', md: 'h-8' }

const hasDelta = computed(() => typeof props.delta === 'number' && Number.isFinite(props.delta))

/*
 * Тон — таблиця, а не ланцюжок if. З ланцюжком `deltaGood: 'none'` рано чи
 * пізно провалюється у гілку «зростання = добре» і фарбує нейтральну
 * метрику зеленим.
 */
const TONE: Record<DeltaGood, Record<'up' | 'down' | 'flat', string>> = {
  up: { up: 'bg-success-bg text-success', down: 'bg-danger-bg text-danger', flat: 'bg-neutral-bg text-muted' },
  down: { up: 'bg-danger-bg text-danger', down: 'bg-success-bg text-success', flat: 'bg-neutral-bg text-muted' },
  none: { up: 'bg-neutral-bg text-muted', down: 'bg-neutral-bg text-muted', flat: 'bg-neutral-bg text-muted' },
}

/*
 * Модуль зміни — через Intl, а не сирим числом JS.
 * `${12.4}` давало «+12.4 %» з крапкою, а українською десятковий знак —
 * кома: «+12,4 %». Два знаки після коми — межа: 12.456 не має тягнути
 * плаваючий хвіст 12.456000000000001 з арифметики споживача.
 */
const deltaFormatter = computed(() => new Intl.NumberFormat(uiLocale(), { maximumFractionDigits: 2 }))
const magnitude = computed(() => (hasDelta.value ? deltaFormatter.value.format(Math.abs(props.delta!)) : ''))

// Напрям — за надрукованим числом, а не за сирим: 0.001 з арифметики
// споживача показувалось як зелене «+0 %» і озвучувалось «зростання на 0».
const direction = computed<'up' | 'down' | 'flat'>(() => {
  if (!hasDelta.value || magnitude.value === deltaFormatter.value.format(0)) return 'flat'
  return props.delta! > 0 ? 'up' : 'down'
})
const deltaTone = computed(() => TONE[props.deltaGood][direction.value])

const SIGN = { up: '+', down: '−', flat: '' }
const deltaText = computed(() => {
  if (!hasDelta.value) return ''
  const signed = `${SIGN[direction.value]}${magnitude.value}`
  return props.deltaFormat === 'percent' ? `${signed} %` : signed
})

// «на 1 відсоток / 2 відсотки / 5 відсотків / 12,4 відсотка»: категорії
// множини Intl збігаються з відмінками після «на». Завжди «відсотків»
// звучало б як «на 12,4 відсотків» — помилка, яку чує кожен носій.
// Ті самі два знаки, що й у deltaFormatter: 12.001 друкується як «12», тож і
// слово мусить узгоджуватися з «12», а не з дробом.
const plural = computed(() => new Intl.PluralRules(uiLocale(), { maximumFractionDigits: 2 }))
// zero і two є в арабській чи валлійській, але не в українській: туди йде other.
const PERCENT_WORD: { other: string } & Partial<Record<Intl.LDMLPluralRule, string>> = {
  one: 'відсоток',
  few: 'відсотки',
  many: 'відсотків',
  other: 'відсотка',
}

// Стрілка — символ, і скрінрідер зачитав би її як «трикутник вгору».
// Тому вона aria-hidden, а поруч стоїть словесний еквівалент — з тим самим
// числом, що й на екрані.
const deltaLabel = computed(() => {
  if (!hasDelta.value) return ''
  if (direction.value === 'flat') return uiText('без змін')
  const up = direction.value === 'up'
  const value = magnitude.value
  if (props.deltaFormat !== 'percent') return uiText(up ? 'зростання на {value}' : 'падіння на {value}', { value })
  const unit = uiText(PERCENT_WORD[plural.value.select(Math.abs(props.delta!))] ?? PERCENT_WORD.other)
  return uiText(up ? 'зростання на {value} {unit}' : 'падіння на {value} {unit}', { value, unit })
})

/**
 * Компонент, а НЕ рядок 'NuxtLink' — те саме правило, що в UiButton: рядок
 * у `<component :is>` резолвиться лише проти глобально зареєстрованих
 * компонентів, інакше Vue рендерить літеральний тег <nuxtlink> і плитка
 * перестає бути посиланням.
 */
const rootTag = computed(() => (props.to ? NuxtLink : 'div'))

const rootClass = computed(() => [
  'block rounded-card border border-line bg-card shadow-card transition-colors',
  PADDING[props.size],
  props.to
    ? 'hover:border-line-strong hover:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset'
    : '',
])
</script>

<template>
  <!-- aria-busy: скелетони нижче aria-hidden (див. UiSkeleton), і без нього
       скрінрідер зачитував підпис метрики без значення — ніби його немає. -->
  <component :is="rootTag" :to="to || undefined" :class="rootClass" :aria-busy="loading || undefined">
    <div class="flex items-start justify-between gap-3">
      <p class="text-sm font-medium wrap-anywhere text-muted">{{ label }}</p>
      <span v-if="$slots.icon" class="shrink-0 text-muted" aria-hidden="true">
        <slot name="icon" />
      </span>
    </div>

    <UiSkeleton v-if="loading" class="mt-3 w-28" :class="VALUE_SKELETON[size]" />
    <div v-else class="@container mt-2">
      <p class="font-semibold tabular-nums tracking-tight text-ink" :class="VALUE_SIZE[size]">
        <span v-if="valueLabel" class="sr-only">{{ valueLabel }}</span>
        <span :aria-hidden="valueLabel ? 'true' : undefined">
          <slot name="value" :value="value ?? null">{{ value ?? '—' }}</slot>
        </span>
      </p>
    </div>

    <div v-if="$slots.trend" class="mt-3">
      <slot name="trend" />
    </div>

    <UiSkeleton v-if="loading" class="mt-3 h-4 w-36" />
    <div v-else-if="hasDelta || hint || $slots.footer" class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <!-- Дельта — пігулка зі стрілкою-SVG: текстові ▲▼ кожен шрифт малює
           по-своєму й не на базовій лінії. -->
      <span
        v-if="hasDelta"
        class="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-medium tabular-nums"
        :class="deltaTone"
      >
        <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path v-if="direction === 'up'" d="M7 17 17 7M8 7h9v9" />
          <path v-else-if="direction === 'down'" d="M7 7l10 10M17 8v9H8" />
          <path v-else d="M5 12h14" />
        </svg>
        <span aria-hidden="true">{{ deltaText }}</span>
        <span class="sr-only">{{ deltaLabel }}</span>
      </span>
      <span v-if="hint" class="wrap-anywhere text-muted">{{ hint }}</span>
      <slot name="footer" />
    </div>
  </component>
</template>
