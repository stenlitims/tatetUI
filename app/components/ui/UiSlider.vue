<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useAttrs, useId } from 'vue'
import { uiLocale, uiText } from '~/composables/useUiText'
import { errorTextClass, helperTextClass, labelClass, splitFieldAttrs } from '~/utils/uiFieldStyles'

// class/style — на обгортку, решта атрибутів (data-*, aria-*) — на сам range,
// а в діапазоні з його двома ручками — на групу.
defineOptions({ inheritAttrs: false })

/**
 * Повзунок з однією ручкою або з двома — «від» і «до». Клавіатура (стрілки,
 * Home/End, PageUp/Down), дотик і захоплення рідні: під малюнком лежить
 * справжній <input type="range">. Власні — лише смуга, ручка й підписи.
 */
const props = withDefaults(
  defineProps<{
    /** Значення, а разом із `to` — нижня межа діапазону. Використовуйте через `v-model`. */
    modelValue?: number | null
    /**
     * Верхня межа діапазону: з нею з'являється друга ручка. Через
     * `v-model:to`. `null` — межі немає, ручка стоїть на максимумі.
     */
    to?: number | null
    /** Мінімум шкали. */
    min?: number
    /** Максимум шкали. */
    max?: number
    /** Крок стрілками. */
    step?: number
    /** Показувати підписи min/max під смугою. */
    showBounds?: boolean
    /** Показувати числове значення праворуч від лейбла. */
    showValue?: boolean
    /** Суфікс значення: %, px, ℃… */
    unit?: string
    /**
     * Власний запис числа — валюта, тривалість: `(value) => string`. Діє на
     * значення, підписи меж і `aria-valuetext`; `unit` тоді не додається.
     */
    format?: (value: number) => string
    /** Видимий лейбл. Обов'язковий, якщо немає `ariaLabel`. */
    label?: string
    /** Доступна назва — коли лейбла немає. */
    ariaLabel?: string
    disabled?: boolean
    /** Текст помилки. Сама його наявність вмикає стан помилки. */
    error?: string
    /** Підказка під полем. Ховається, коли показано помилку. */
    hint?: string
    /** Стабільний DOM id. `name` використовується лише для форми. */
    id?: string
    /** Ім'я поля форми. Діапазон надсилає два значення під одним іменем: «від», потім «до». */
    name?: string
  }>(),
  {
    modelValue: null,
    to: undefined,
    min: 0,
    max: 100,
    step: 1,
    showBounds: false,
    showValue: false,
    unit: undefined,
    format: undefined,
    label: undefined,
    ariaLabel: undefined,
    disabled: false,
    error: undefined,
    hint: undefined,
    name: undefined,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: number]
  'update:to': [value: number]
  change: [value: number, to?: number]
}>()

defineSlots<Record<string, never>>()

type ThumbKey = 'from' | 'to'

const attrs = useAttrs()
const fieldAttrs = computed(() => splitFieldAttrs(attrs))

const generatedId = useId()
const inputId = computed(() => props.id ?? `${generatedId}-slider`)
const labelId = `${generatedId}-label`
const errorId = `${generatedId}-error`
const hintId = `${generatedId}-hint`
const inputEls = ref<HTMLInputElement[]>([])

const hasError = computed(() => !!props.error)

const describedBy = computed(() => {
  if (hasError.value) return errorId
  if (props.hint) return hintId
  return undefined
})

/* ------------------------------------------------------------------ */
/*  Шкала                                                             */
/* ------------------------------------------------------------------ */

const isRange = computed(() => props.to !== undefined)

const normalizedMin = computed(() => (Number.isFinite(props.min) ? props.min : 0))
const normalizedMax = computed(() =>
  Number.isFinite(props.max) && props.max > normalizedMin.value
    ? props.max
    : normalizedMin.value + 1,
)
const normalizedStep = computed(() =>
  Number.isFinite(props.step) && props.step > 0 ? props.step : 1,
)

function onScale(raw: number | null | undefined, fallback: number) {
  if (raw == null || !Number.isFinite(raw)) return fallback
  return Math.min(normalizedMax.value, Math.max(normalizedMin.value, raw))
}

const values = computed<Record<ThumbKey, number>>(() => ({
  from: onScale(props.modelValue, normalizedMin.value),
  to: onScale(props.to, normalizedMax.value),
}))

/** Частка шкали: 0 — мінімум, 1 — максимум. */
function fraction(value: number) {
  return (value - normalizedMin.value) / (normalizedMax.value - normalizedMin.value)
}

// Рідна ручка не виходить за смугу: на краях її центр — за півручки від краю.
// Намальована мусить стояти рівно там само.
const center = (share: number) => `calc(${share} * (100% - 1rem) + 0.5rem)`

const thumbs = computed(() => {
  const single = { key: 'from' as ThumbKey, name: props.ariaLabel }
  const list = isRange.value
    ? [{ ...single, name: uiText('Від') }, { key: 'to' as ThumbKey, name: uiText('До') }]
    : [single]
  return list.map((thumb, index) => ({
    ...thumb,
    id: index ? `${inputId.value}-${thumb.key}` : inputId.value,
    value: values.value[thumb.key],
    left: center(fraction(values.value[thumb.key])),
  }))
})

const fillStyle = computed(() => {
  const end = isRange.value ? values.value.to : values.value.from
  return {
    left: isRange.value ? center(fraction(values.value.from)) : '0px',
    right: `calc(100% - ${center(fraction(end))})`,
  }
})

/*
 * Дві ручки — два <input> один на одному. Кожен бере натискання лише до
 * середини між ручками: обрізана `clip-path` частина їх не отримує. Тож дотик
 * будь-де на смузі рухає ближчу ручку, а захоплення й перетягування далі
 * робить сам браузер.
 *
 * Коли обидві стоять на одному краї, рухатися може лише одна — їй і вся
 * смуга. Інакше зведені докупи ручки можна було б уже не розвести.
 */
const split = computed(() => {
  const from = fraction(values.value.from)
  const to = fraction(values.value.to)
  if (from >= 1) return '100%'
  if (to <= 0) return '0%'
  return center((from + to) / 2)
})

function hitArea(key: ThumbKey) {
  if (!isRange.value) return undefined
  return { clipPath: key === 'from' ? `inset(0 calc(100% - ${split.value}) 0 0)` : `inset(0 0 0 ${split.value})` }
}

/* ------------------------------------------------------------------ */
/*  Підписи                                                           */
/* ------------------------------------------------------------------ */

// «5 000 – 50 000» — розряди відокремлено, коли шкала сягає десяти тисяч.
// Коротша лишається без пробілів: «2026» буває роком не рідше, ніж ціною.
const numberFormat = computed(
  () =>
    new Intl.NumberFormat(uiLocale(), {
      maximumFractionDigits: 20,
      useGrouping: Math.max(Math.abs(props.min), Math.abs(props.max)) >= 10000,
    }),
)

const formatNumber = (value: number) => props.format?.(value) ?? numberFormat.value.format(value)

const valueText = computed(() => {
  const text = thumbs.value.map((thumb) => formatNumber(thumb.value)).join(' – ')
  return props.format ? text : `${text}${props.unit ?? ''}`
})

// aria-valuetext робить читання людським: не «47», а «47 %».
function ariaValueText(value: number) {
  if (props.format) return props.format(value)
  return props.unit ? `${formatNumber(value)} ${props.unit.trim()}` : undefined
}

// Відступ під рядком дає сам рядок. Із mb-1 на лейблі, але не на значенні,
// вони стояли на різних лініях.
const labelTextClass = labelClass.replace(/\s*\bmb-\S+/g, '')

/* ------------------------------------------------------------------ */
/*  Зміна                                                             */
/* ------------------------------------------------------------------ */

/** Останнє, про що просила людина і про що ще не було `change`. */
let asked: Record<ThumbKey, number> | null = null

function ask(key: ThumbKey, value: number) {
  if (value === values.value[key]) return
  asked = { ...values.value, [key]: value }
  if (key === 'to') emit('update:to', value)
  else emit('update:modelValue', value)
}

function settle() {
  if (!asked) return
  const { from, to } = asked
  asked = null
  if (isRange.value) emit('change', from, to)
  else emit('change', from)
}

/** Ручки не перестрибують одна одну: «від» завжди не більше за «до». */
function inOrder(key: ThumbKey, value: number) {
  if (key === 'to') return Math.max(value, values.value.from)
  return isRange.value ? Math.min(value, values.value.to) : value
}

function onInput(event: Event, key: ThumbKey) {
  ask(key, inOrder(key, Number((event.target as HTMLInputElement).value)))
}

function onChange(event: Event, key: ThumbKey) {
  settle()
  // Рідна ручка вже там, де її відпустили. Якщо батько відмовив, Vue різниці
  // не бачить, і наступне натискання почалося б не з того місця.
  void nextTick(() => {
    (event.target as HTMLInputElement).value = String(values.value[key])
  })
}

/*
 * Кінець жесту слухаємо ще й самі. Коли ручка впирається в сусідню, її значення
 * править Vue, і Safari вважає, що людина нічого не змінила: подія `change` не
 * приходила. Хто б не сказав першим, `settle` віддає її один раз.
 */
let gesture: { key: ThumbKey; value: number } | null = null

function onPointerDown(key: ThumbKey) {
  gesture = { key, value: values.value[key] }
  document.addEventListener('pointerup', onPointerUp, { once: true })
}

function onPointerUp() {
  const started = gesture
  gesture = null
  setTimeout(() => {
    // Повернули туди, звідки почали, — нічого не змінилося.
    if (started && asked?.[started.key] === started.value) asked = null
    settle()
  })
}

/*
 * Палець, що гортає сторінку й почав рух на доріжці, встигає переставити
 * повзунок: браузер бачить прокрутку вже після pointerdown. Про неї каже
 * pointercancel — тоді повертаємо значення, яке було до дотику.
 */
function onPointerCancel() {
  if (gesture) ask(gesture.key, gesture.value)
  asked = null
  stopListening()
}

function stopListening() {
  gesture = null
  if (typeof document !== 'undefined') document.removeEventListener('pointerup', onPointerUp)
}
onBeforeUnmount(stopListening)

defineExpose({
  /** Ставить фокус на ручку, а в діапазоні — на першу. */
  focus: () => inputEls.value[0]?.focus(),
})
</script>

<template>
  <div
    v-bind="{ ...fieldAttrs.root, ...(isRange ? fieldAttrs.control : {}) }"
    :role="isRange ? 'group' : undefined"
    :aria-labelledby="isRange && label ? labelId : undefined"
    :aria-label="isRange && !label ? ariaLabel : undefined"
    :aria-describedby="isRange ? describedBy : undefined"
  >
    <div v-if="label || showValue" class="mb-1 flex items-baseline justify-between gap-2">
      <!-- Підпис діапазону називає групу, а не першу ручку: у ручок свої назви. -->
      <component :is="isRange ? 'span' : 'label'" v-if="label" :id="labelId" :for="isRange ? undefined : inputId" :class="labelTextClass">
        {{ label }}
      </component>
      <span v-if="showValue" class="text-xs tabular-nums text-muted">{{ valueText }}</span>
    </div>

    <!-- На дотику ряд заввишки 45px, хоч смуга візуально тонка: пальцю є в що
         влучити. На десктопі висота повертається до md:h-6. -->
    <div class="ui-slider relative isolate h-12 md:h-6" :class="disabled ? 'opacity-50' : ''">
      <div aria-hidden="true" class="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line">
        <div class="absolute inset-y-0 rounded-full bg-accent-solid" :style="fillStyle" />
      </div>

      <!-- contents: ручка реагує лише на власний <input> поруч, а не на сусідній. -->
      <div v-for="thumb in thumbs" :key="thumb.key" class="contents">
        <!-- v-bind останнім: атрибут споживача перемагає, як у звичайному fallthrough. -->
        <input
          :id="thumb.id"
          ref="inputEls"
          type="range"
          :min="normalizedMin"
          :max="normalizedMax"
          :step="normalizedStep"
          :value="thumb.value"
          :name="name"
          :disabled="disabled"
          :aria-label="thumb.name"
          :aria-valuetext="ariaValueText(thumb.value)"
          :aria-invalid="hasError || undefined"
          :aria-describedby="isRange ? undefined : describedBy"
          :style="hitArea(thumb.key)"
          class="ui-slider-input peer absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"
          v-bind="isRange ? {} : fieldAttrs.control"
          @input="onInput($event, thumb.key)"
          @change="onChange($event, thumb.key)"
          @pointerdown="onPointerDown(thumb.key)"
          @pointercancel="onPointerCancel"
        />
        <!-- Ручка росте на наведенні й отримує ореол, поки її тягнуть або поле у
             фокусі. Ореол — це і є фокус-кільце: рідний outline ліг би навколо
             всієї смуги, а не навколо ручки. -->
        <span
          aria-hidden="true"
          class="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent-solid bg-card shadow-card transition-[scale,box-shadow] duration-(--duration-fast) peer-focus:z-10 peer-focus-visible:scale-[1.15] peer-focus-visible:ring-4 peer-focus-visible:ring-ring/30 peer-enabled:peer-hover:scale-[1.15] peer-enabled:peer-active:scale-[1.15] peer-enabled:peer-active:ring-4 peer-enabled:peer-active:ring-ring/30"
          :style="{ left: thumb.left }"
        />
      </div>
    </div>

    <div v-if="showBounds" class="mt-0.5 flex justify-between text-xs tabular-nums text-muted">
      <span>{{ formatNumber(normalizedMin) }}</span>
      <span>{{ formatNumber(normalizedMax) }}</span>
    </div>

    <p v-if="error" :id="errorId" :class="errorTextClass" role="alert">{{ error }}</p>
    <p v-else-if="hint" :id="hintId" :class="helperTextClass">{{ hint }}</p>
  </div>
</template>

<style scoped>
/*
 * Рідна ручка невидима, але розмір мусить мати той самий, що й намальована:
 * натискання просто на ручку не зсуває значення, а поруч із нею — зсуває, і
 * межу між ними рушій рахує від СВОЄЇ ручки.
 */
.ui-slider-input::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  height: 1rem;
  width: 1rem;
}

.ui-slider-input::-moz-range-thumb {
  height: 1rem;
  width: 1rem;
  border: 0;
}

/*
 * Режим примусових кольорів стирає тло, і смуга зникала цілком — лишалася
 * кулька в порожнечі. Кольори тут і так системні: їх дає tokens.css.
 */
@media (forced-colors: active) {
  .ui-slider {
    forced-color-adjust: none;
  }
}
</style>
