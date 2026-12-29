<script setup lang="ts">
import { uiLocale, uiText } from '~/composables/useUiText'
import { computed, nextTick, onBeforeUnmount, ref, useAttrs, useId, watch } from 'vue'
import { decimalPlaces, numberSeparators, parseNumber } from '~/utils/numberInput'
import {
  errorTextClass,
  fieldClass,
  helperTextClass,
  labelClass,
  splitFieldAttrs,
} from '~/utils/uiFieldStyles'

// class/style — на обгортку, решта атрибутів — на поле-spinbutton.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** Значення. Порожнє поле — `null`, ніколи не `NaN`. Через `v-model`. */
    modelValue?: number | null
    /** Найменше допустиме значення. */
    min?: number
    /** Найбільше допустиме значення. */
    max?: number
    /** Крок стрілок і кнопок «−»/«+». */
    step?: number
    /** Крок PageUp/PageDown. Типово — `step` × 10. */
    stepFast?: number
    /**
     * Скільки знаків після коми лишати. Типово — стільки, скільки в `step`:
     * з кроком 0.5 — один. Округлюється лише набране, а не те, що дав батько.
     */
    precision?: number
    /**
     * Суфікс одиниці: %, грн, шт. Видно праворуч у полі (зі степерами — перед
     * «+») і потрапляє в `aria-valuetext`. Розрахований на коротку одиницю.
     */
    unit?: string
    /**
     * Групувати тисячі, поки поле поза фокусом. У фокусі — число без груп, з
     * десятковим знаком мови: редагувати рядок із нерозривними пробілами
     * неможливо.
     */
    formatOnBlur?: boolean
    /** Кнопки «−» і «+». Без них лишається чистий числовий ввід. */
    steppers?: boolean
    /** Висота поля. На мобільному кожен розмір вищий за десктопний. */
    size?: 'sm' | 'md' | 'lg'
    /** Текст помилки. Стан помилки вмикає САМА наявність тексту. */
    error?: string
    /** Підказка під полем. Ховається, коли показано помилку. */
    hint?: string
    label?: string
    placeholder?: string
    disabled?: boolean
    readonly?: boolean
    required?: boolean
    id?: string
    name?: string
  }>(),
  {
    modelValue: null,
    step: 1,
    formatOnBlur: true,
    steppers: true,
    size: 'md',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: number | null]
  change: [value: number | null]
}>()

// Слотів немає навмисно: обидва внутрішні краї поля зайняті кнопками
// «−»/«+», і слот leading/trailing зіткнувся б із ними. Одиниця — props.
defineSlots<Record<string, never>>()

const attrs = useAttrs()
const fieldAttrs = computed(() => splitFieldAttrs(attrs))

const generatedId = useId()
const inputId = computed(() => props.id || `${generatedId}-number`)
const hintId = computed(() => (props.hint && !props.error ? `${inputId.value}-hint` : undefined))
const errorId = computed(() => (props.error ? `${inputId.value}-error` : undefined))
// Рівно один опис: інакше скрінрідер зачитає підказку раніше за причину відмови.
const describedBy = computed(() => errorId.value ?? hintId.value)

const hasError = computed(() => !!props.error)
const inputEl = ref<HTMLInputElement | null>(null)
const focused = ref(false)

/*
 * Видимий рядок — НЕ модель.
 *
 * У фокусі поле показує сире число, поза фокусом — згруповане. Якби
 * значення читалося просто з props, батьківський відгук переписував би
 * «1,» на «1» просто під час набору, а каретка стрибала б у кінець.
 * Тому рядок живе окремо, а у фокусі поступається моделі лише тоді, коли та
 * стала іншим числом: форму скинули або батько обрізав значення.
 */
const display = ref('')

/*
 * Чи набирав користувач текст, про який ще не було `change`, і яке значення
 * батько вже знає. На виході поле записувало в модель власний рядок, навіть
 * коли його не чіпали: 99,95 ставало 100, щойно крізь поле пройшов Tab.
 */
let edited = false
let settled: number | null = null

const digits = computed(() => Math.max(0, props.precision ?? decimalPlaces(props.step)))

const decimalFormatter = computed(
  () =>
    new Intl.NumberFormat(uiLocale(), {
      minimumFractionDigits: digits.value,
      maximumFractionDigits: digits.value,
    }),
)

function format(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return ''
  return props.formatOnBlur ? decimalFormatter.value.format(value) : plain(value)
}

/** Запис для редагування: без груп, але з комою там, де комою пишуть дроби. */
function plain(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return ''
  const text = String(round(value))
  return numberSeparators(uiLocale()).decimal === ',' ? text.replace('.', ',') : text
}

function round(value: number): number {
  const factor = 10 ** digits.value
  return Math.round(value * factor) / factor
}

/** Що означає рядок у полі: `null` — порожньо, `undefined` — це не число. */
function typedValue() {
  const typed = parseNumber(display.value, uiLocale())
  return typed == null ? typed : clamp(typed)
}

function clamp(value: number): number {
  let next = value
  if (typeof props.min === 'number') next = Math.max(props.min, next)
  if (typeof props.max === 'number') next = Math.min(props.max, next)
  return round(next)
}

watch(
  [() => props.modelValue, decimalFormatter],
  ([value]) => {
    if (!edited) settled = value
    // Відгук на власний ввід: рядок уже означає це число.
    if (focused.value && value === typedValue()) return
    display.value = focused.value ? plain(value) : format(value)
  },
  { immediate: true },
)

function commit(value: number | null) {
  if (value !== props.modelValue) emit('update:modelValue', value)
  return value
}

/** `change` — раз на зміну, і лише коли значення справді інше, ніж було. */
function settle(value: number | null) {
  edited = false
  if (value === settled) return value
  settled = value
  emit('change', value)
  return value
}

function onInput(event: Event) {
  display.value = (event.target as HTMLInputElement).value
  edited = true
  // «-», «,» чи «12г» — не число: модель тримає останнє правильне значення.
  const value = typedValue()
  if (value !== undefined) commit(value)
}

function onFocus() {
  focused.value = true
  // Групування заважає ставити каретку.
  display.value = plain(props.modelValue)
}

/** Набране стає значенням — на виході з поля й на Enter, як у нативного поля. */
function commitTyped() {
  // Рядок, який підставили ми самі, вводом не є: інакше поле записало б у
  // модель власне округлення.
  const typed = display.value === plain(props.modelValue) ? undefined : typedValue()
  show(settle(typed === undefined ? props.modelValue : commit(typed)))
}

function onBlur() {
  focused.value = false
  if (edited) commitTyped()
  else display.value = format(props.modelValue)
}

const fastStep = computed(() => props.stepFast ?? props.step * 10)

/*
 * Одразу показуємо те, що віддали, а за такт — те, що лишив батько: він міг
 * відмовити чи обрізати число по-своєму, і в полі стояло 6, коли в моделі 5.
 */
function show(value: number | null) {
  reflect(value)
  void nextTick(() => {
    if (!edited) reflect(props.modelValue)
  })
}

function reflect(value: number | null) {
  const text = focused.value ? plain(value) : format(value)
  display.value = text
  // Keyboard events відбуваються до наступного render tick. Віддзеркалюємо
  // кероване значення негайно, щоб DOM і accessibility tree не відставали.
  if (!inputEl.value) return
  inputEl.value.value = text
  if (value === null) inputEl.value.removeAttribute('aria-valuenow')
  else inputEl.value.setAttribute('aria-valuenow', String(value))
  if (props.unit && value !== null) inputEl.value.setAttribute('aria-valuetext', `${format(value)} ${props.unit}`)
  else inputEl.value.removeAttribute('aria-valuetext')
}

function nudge(amount: number, done = true) {
  // Під час серії клавіш props може ще чекати наступного render tick.
  // Видимий рядок уже містить останній крок, тому він є надійнішою базою.
  const base = (focused.value ? typedValue() : undefined) ?? props.modelValue ?? props.min ?? 0
  jumpTo(base + amount, done)
}

function jumpTo(value: number, done = true) {
  if (props.disabled || props.readonly) return
  const next = commit(clamp(value))
  if (done) settle(next)
  else edited = true
  show(next)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && edited) commitTyped()
  // Cmd+↑ веде каретку на початок, а Ctrl+Home — сторінку: числа це не міняє.
  if (event.ctrlKey || event.metaKey) return
  const map: Record<string, number> = {
    ArrowUp: props.step,
    ArrowDown: -props.step,
    PageUp: fastStep.value,
    PageDown: -fastStep.value,
  }
  if (event.key in map) {
    event.preventDefault()
    nudge(map[event.key]!)
    return
  }
  // Shift+Home і Shift+End виділяють текст — це не стрибок до межі.
  if (event.shiftKey) return
  if (event.key === 'Home' && typeof props.min === 'number') {
    event.preventDefault()
    jumpTo(props.min)
  } else if (event.key === 'End' && typeof props.max === 'number') {
    event.preventDefault()
    jumpTo(props.max)
  }
}

/*
 * Крок робить click, а не pointerdown. Палець, що гортає сторінку й почав рух
 * на кнопці, дає pointerdown і pointercancel, але не click — раніше прокрутка
 * міняла число. Права кнопка миші click теж не дає, а скрінрідер і
 * програмний click() — дають. Фокус у полі тримає скасований mousedown, а не
 * pointerdown: після скасованого pointerdown WebKit на дотику не шле click.
 *
 * Утримання повторює крок, а `change` приходить один — на відпусканні. Таймери
 * знімаються на pointerup, pointercancel, pointerleave і на приховуванні
 * вкладки: пропустити хоч один шлях — і значення продовжує рости у фоновій
 * вкладці.
 */
let holdTimer: ReturnType<typeof setTimeout> | null = null
let repeatTimer: ReturnType<typeof setInterval> | null = null
let repeated = false

function stopHold() {
  if (holdTimer) clearTimeout(holdTimer)
  if (repeatTimer) clearInterval(repeatTimer)
  if (repeatTimer && edited) commitTyped()
  holdTimer = null
  repeatTimer = null
}

function startHold(event: PointerEvent, amount: number) {
  stopHold()
  repeated = false
  if (event.button !== 0) return
  holdTimer = setTimeout(() => {
    repeated = true
    repeatTimer = setInterval(() => nudge(amount, false), 60)
  }, 500)
}

function onStepperClick(event: MouseEvent, amount: number) {
  // Після утримання click зайвий: кроки вже зроблено.
  const held = repeated && event.detail > 0
  repeated = false
  if (!held) nudge(amount)
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', stopHold)
}
onBeforeUnmount(() => {
  stopHold()
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', stopHold)
})

/*
 * Межа досягнута лише тоді, коли значення Є. Порожнє поле трактувалося як
 * уже рівне min/max: з обома межами вимикалися обидві кнопки, хоча nudge()
 * уміє стартувати з порожнього — від min або від 0.
 */
const atMin = computed(
  () => typeof props.min === 'number' && props.modelValue !== null && props.modelValue <= props.min,
)
const atMax = computed(
  () => typeof props.max === 'number' && props.modelValue !== null && props.modelValue >= props.max,
)

const valueText = computed(() => {
  if (props.modelValue === null) return undefined
  return props.unit ? `${format(props.modelValue)} ${props.unit}` : undefined
})

const inputClasses = computed(() =>
  fieldClass(props.size, {
    error: hasError.value,
    disabled: props.disabled,
    padLeft: props.steppers ? 'pl-12 md:pl-9' : undefined,
    // Зі степерами одиниця стоїть перед «+», тож справа місця треба на обох.
    padRight: props.steppers
      ? props.unit ? 'pr-24 md:pr-20' : 'pr-12 md:pr-9'
      : props.unit ? 'pr-10' : undefined,
    extra: 'text-center tabular-nums',
  }),
)

/*
 * Кнопка лишається в межах поля (h-12 на мобільному = 45px — ціль і так
 * 44+), на десктопі h-9 усередині поля md:h-9, зону дотику на дотику
 * добудовує невидимий ::after, як у UiSwitch.
 */
const STEPPER_CLASS =
  'ui-number-stepper absolute top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-control text-muted transition-colors hover:bg-hover hover:text-ink active:bg-line focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 md:h-9 md:w-9'

defineExpose({
  /** Ставить фокус на поле. */
  focus: () => inputEl.value?.focus(),
  /** Виділяє весь текст у полі. */
  select: () => inputEl.value?.select(),
})
</script>

<template>
  <div v-bind="fieldAttrs.root">
    <label v-if="label" :for="inputId" :class="labelClass">
      {{ label }}
      <span v-if="required" class="text-danger" aria-hidden="true">*</span>
    </label>

    <div class="relative">
      <button
        v-if="steppers"
        type="button"
        :class="[STEPPER_CLASS, 'left-0.5']"
        :disabled="disabled || readonly || atMin"
        :aria-label="uiText('Зменшити')"
        tabindex="-1"
        @click="onStepperClick($event, -step)"
        @mousedown.prevent
        @pointerdown="startHold($event, -step)"
        @pointerup="stopHold"
        @pointercancel="stopHold"
        @pointerleave="stopHold"
      >
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>

      <!--
        type="text", а не number. Нативний number відкидає згрупований
        рядок, малює власні стрілки поруч із нашими й повертає порожній
        рядок і для «пусто», і для «невалідно» — розрізнити їх неможливо.
        role="spinbutton" повертає семантику, яку ми при цьому втрачаємо.
      -->
      <input
        :id="inputId"
        ref="inputEl"
        type="text"
        inputmode="decimal"
        role="spinbutton"
        :value="display"
        :placeholder="placeholder"
        :disabled="disabled"
        :readonly="readonly"
        :required="required"
        :aria-valuenow="modelValue ?? undefined"
        :aria-valuemin="min"
        :aria-valuemax="max"
        :aria-valuetext="valueText"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy"
        :class="inputClasses"
        v-bind="fieldAttrs.control"
        @input="onInput"
        @focus="onFocus"
        @blur="onBlur"
        @keydown="onKeydown"
      >

      <!-- Одиниця видима завжди. Раніше вона ховалася разом зі степерами
           (а вони типово ввімкнені), і «кг» чи «грн» знав лише скрінрідер.
           aria-hidden: для нього одиниця вже є в aria-valuetext. -->
      <span
        v-if="unit"
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 -translate-y-1/2 text-sm text-muted"
        :class="steppers ? 'right-14 md:right-11' : 'right-3'"
      >{{ unit }}</span>

      <button
        v-if="steppers"
        type="button"
        :class="[STEPPER_CLASS, 'right-0.5']"
        :disabled="disabled || readonly || atMax"
        :aria-label="uiText('Збільшити')"
        tabindex="-1"
        @click="onStepperClick($event, step)"
        @mousedown.prevent
        @pointerdown="startHold($event, step)"
        @pointerup="stopHold"
        @pointercancel="stopHold"
        @pointerleave="stopHold"
      >
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <!-- У форму йде число, а не його запис: «14 762,50» сервер не розбере. -->
    <input v-if="name" type="hidden" :name="name" :form="(fieldAttrs.control.form as string | undefined)" :value="modelValue ?? ''" :disabled="disabled">

    <p v-if="error" :id="errorId" :class="errorTextClass" role="alert">{{ error }}</p>
    <p v-else-if="hint" :id="hintId" :class="helperTextClass">{{ hint }}</p>
  </div>
</template>

<style scoped>
/*
 * Невидима зона натискання 44×44 навколо кнопок «−» і «+».
 *
 * Той самий прийом, що в UiSwitch: сама кнопка мусить лишатися в межах
 * висоти поля (41.25px при корені 15px), а палець має влучати в 44.
 */
@media (hover: none) and (pointer: coarse) {
  .ui-number-stepper::after {
    content: '';
    position: absolute;
    inset: 50% auto auto 50%;
    width: max(100%, 44px);
    height: max(100%, 44px);
    transform: translate(-50%, -50%);
  }
}
</style>
