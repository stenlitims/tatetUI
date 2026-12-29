<script setup lang="ts">
import { uiText } from '~/composables/useUiText'
import { computed, nextTick, onBeforeUnmount, ref, useAttrs, useId, watch } from 'vue'
import { errorTextClass, helperTextClass, labelClass, splitFieldAttrs } from '~/utils/uiFieldStyles'

// class/style — на обгортку, решта атрибутів — на єдине справжнє поле вводу.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** Введений код. Використовуйте через `v-model`. */
    modelValue?: string
    /** Кількість символів коду. */
    length?: number
    /**
     * Які символи приймати. `numeric` вмикає й числову клавіатуру на
     * телефоні — літерна розкладка для коду з цифр коштує зайвого дотику.
     */
    type?: 'numeric' | 'alphanumeric'
    /** Ховати введені символи, як у полі пароля. */
    mask?: boolean
    disabled?: boolean
    required?: boolean
    id?: string
    name?: string
    label?: string
    /** Підказка під полем. Ховається, коли показано помилку. */
    hint?: string
    /** Текст помилки. Стан помилки вмикає САМА наявність тексту. */
    error?: string
    /**
     * Значення autocomplete. `one-time-code` дозволяє браузеру підставити
     * код зі свіжої SMS — заради цього компонент і побудований на ОДНОМУ
     * полі вводу замість шести окремих.
     */
    autocomplete?: string
  }>(),
  {
    modelValue: '',
    length: 6,
    type: 'numeric',
    mask: false,
    disabled: false,
    required: false,
    autocomplete: 'one-time-code',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  complete: [value: string]
}>()

// Слотів немає свідомо: комірки коду малює сам компонент, а єдине поле
// вводу під ними лишається невидимим — вставити туди чужу розмітку
// означало б зламати і вставку з SMS, і позицію каретки.
defineSlots<Record<string, never>>()

const attrs = useAttrs()
const fieldAttrs = computed(() => splitFieldAttrs(attrs))

const generatedId = useId()
const inputId = computed(() => props.id || `${generatedId}-otp`)
const hintId = computed(() => props.hint && !props.error ? `${inputId.value}-hint` : undefined)
const errorId = computed(() => props.error ? `${inputId.value}-error` : undefined)
const inputEl = ref<HTMLInputElement | null>(null)
const safeLength = computed(() => Math.max(1, Math.floor(props.length)))

/*
 * Підсвічується КОМІРКА, куди піде наступний символ, а не вся група.
 * Кільце навколо шести клітинок каже лише «поле у фокусі»; кільце на
 * одній — ще й «ось тут каретка», і це головне, що треба знати, набираючи
 * код із SMS.
 */
const focused = ref(false)
/** Каретка справжнього поля. Стрілками її можна відвести назад, і кільце йде за нею. */
const caret = ref<number | null>(null)
const activeIndex = computed(() => {
  const end = sanitize(props.modelValue).length
  return Math.min(caret.value ?? end, end, safeLength.value - 1)
})

function sanitize(value: string) {
  const normalized = props.type === 'numeric'
    ? value.replace(/\D/g, '')
    : value.replace(/[^a-z0-9]/gi, '').toUpperCase()
  return normalized.slice(0, safeLength.value)
}

const cells = computed(() => {
  const value = sanitize(props.modelValue)
  return Array.from({ length: safeLength.value }, (_, index) => value[index] || '')
})

// Зайва цифра в повному полі нічого не міняє — а `complete` ішов знову, і
// форма вдруге надсилала той самий код на перевірку.
function update(value: string) {
  if (value === sanitize(props.modelValue)) return
  emit('update:modelValue', value)
  if (value.length === safeLength.value) emit('complete', value)
}

function onInput(event: Event) {
  const input = event.target as HTMLInputElement
  const value = sanitize(input.value)
  if (input.value !== value) input.value = value
  // Не чекаємо на selectionchange: до нього кільце ще кадр стояло б на
  // щойно заповненій комірці.
  trackCaret()
  update(value)
  // Батько не прийняв символ: комірки показують модель, а в невидимому полі
  // він лишився б — і потрапив би в наступний код.
  void nextTick(() => {
    const kept = sanitize(props.modelValue)
    if (input.value !== kept) input.value = kept
  })
}

/*
 * Цифра посеред коду замінює ту, на якій стоїть кільце. Рідне поле вставляло б
 * її перед нею: решта зсувалася, а остання мовчки зникала.
 */
function onKeydown(event: KeyboardEvent) {
  const input = event.target as HTMLInputElement
  const start = input.selectionStart
  if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey || !sanitize(event.key)) return
  if (start === null || start !== input.selectionEnd || start >= input.value.length) return
  input.setSelectionRange(start, start + 1)
}

/*
 * Повний код зі вставки замінює старий цілком. Нативна вставка дописувала
 * його в кінець, зайве відрізалося — і людина, вставивши новий код, далі
 * бачила старий.
 */
function onPaste(event: ClipboardEvent) {
  const code = sanitize(event.clipboardData?.getData('text') ?? '')
  const full = sanitize(props.modelValue).length === safeLength.value
  if (!code || (code.length < safeLength.value && !full)) return
  event.preventDefault()
  update(code)
}

/*
 * Каретка — там, де кільце, тобто за останньою цифрою. Поле невидиме, і дотик
 * до першої комірки ставив каретку перед нею: наступна цифра вклинювалася в
 * початок коду. Виділення не чіпаємо — ним код замінюють.
 */
function moveCaretToEnd() {
  const input = inputEl.value
  if (input && input.selectionStart === input.selectionEnd) {
    input.setSelectionRange(input.value.length, input.value.length)
  }
}

function trackCaret() {
  caret.value = inputEl.value?.selectionStart ?? null
}

function onFocus() {
  focused.value = true
  moveCaretToEnd()
  trackCaret()
  document.addEventListener('selectionchange', trackCaret)
}

function onBlur() {
  focused.value = false
  document.removeEventListener('selectionchange', trackCaret)
}

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('selectionchange', trackCaret)
})

function onCellsClick() {
  inputEl.value?.focus()
  moveCaretToEnd()
  trackCaret()
}

watch([() => props.modelValue, safeLength, () => props.type], () => {
  const value = sanitize(props.modelValue)
  if (value !== props.modelValue) emit('update:modelValue', value)
})
// Код підставили ззовні: каретка вже в іншому місці, а selectionchange про
// зміну value каже не кожен браузер.
watch(() => props.modelValue, () => {
  if (focused.value) trackCaret()
}, { flush: 'post' })

defineExpose({
  /** Ставить фокус на поле, каретку — за останню цифру. */
  focus: () => inputEl.value?.focus(),
  /** Виділяє весь код: наступна цифра почне його спочатку. */
  select: () => inputEl.value?.select(),
})
</script>

<template>
  <div class="w-full" v-bind="fieldAttrs.root">
    <label v-if="label" :for="inputId" :class="labelClass">
      {{ label }}<span v-if="required" class="text-danger" aria-hidden="true"> *</span>
    </label>

    <!--
      Колонки minmax(0, 3rem): комірка росте до 45px, але стискається, коли
      місця менше. Із фіксованими size-12 шість комірок і проміжки займали
      310px і виходили за картку на 375px екрані (на 320px — за екран).
    -->
    <div
      class="relative inline-grid max-w-full grid-cols-[repeat(var(--ui-otp-cells),minmax(0,3rem))] gap-1.5 rounded-control sm:gap-2 md:grid-cols-[repeat(var(--ui-otp-cells),2.5rem)]"
      :class="{ 'cursor-not-allowed opacity-50': disabled }"
      :style="{ '--ui-otp-cells': cells.length }"
      @click="onCellsClick"
    >
      <!-- text-[16px]: поле невидиме, але iOS дивиться на його font-size — з
           успадкованими 15px сторінка зумувала на фокусі. v-bind останнім:
           aria-label споживача перебиває типовий. -->
      <input
        :id="inputId"
        ref="inputEl"
        :name="name"
        :value="sanitize(modelValue)"
        :inputmode="type === 'numeric' ? 'numeric' : 'text'"
        :pattern="type === 'numeric' ? `[0-9]{${safeLength}}` : undefined"
        :autocomplete="autocomplete"
        :disabled="disabled"
        :required="required"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="errorId || hintId"
        :aria-label="label ? undefined : uiText('Одноразовий код із {length} символів', { length: safeLength })"
        class="absolute inset-0 z-10 h-full w-full cursor-text text-[16px] opacity-0 disabled:cursor-not-allowed"
        v-bind="fieldAttrs.control"
        @input="onInput"
        @keydown="onKeydown"
        @paste="onPaste"
        @focus="onFocus"
        @blur="onBlur"
      >
      <span
        v-for="(cell, index) in cells"
        :key="index"
        aria-hidden="true"
        class="flex h-12 min-w-0 items-center justify-center rounded-control border bg-input text-lg font-semibold text-ink transition-[border-color,box-shadow] md:h-10"
        :class="[
          // Кільце — це тінь, а примусові кольори її стирають. Загальне
          // правило фокуса тут не діє: справжнє поле прозоре.
          focused && index === activeIndex ? 'forced-colors:[outline:2px_solid_Highlight]' : '',
          focused && index === activeIndex
            ? error
              ? 'border-danger ring-[3px] ring-danger/30'
              : 'border-accent-solid ring-[3px] ring-ring/30'
            : error
              ? 'border-danger'
              : 'border-line',
        ]"
      >
        {{ cell ? (mask ? '•' : cell) : '' }}
        <!-- Каретка в активній порожній комірці: без неї не видно, що поле
             чекає на ввід. Блимає лише тим, хто не просив прибрати рух. -->
        <span
          v-if="focused && index === activeIndex && !cell"
          class="ui-otp-caret h-5 w-px bg-ink forced-colors:bg-[CanvasText] md:h-4"
        />
      </span>
    </div>

    <p v-if="error" :id="errorId" role="alert" :class="errorTextClass">{{ error }}</p>
    <p v-else-if="hint" :id="hintId" :class="helperTextClass">{{ hint }}</p>
  </div>
</template>

<style scoped>
@keyframes ui-otp-blink {
  0%,
  45% {
    opacity: 1;
  }
  55%,
  100% {
    opacity: 0;
  }
}

.ui-otp-caret {
  animation: ui-otp-blink 1.1s steps(1) infinite;
}

@media (prefers-reduced-motion: reduce) {
  .ui-otp-caret {
    animation: none;
  }
}
</style>
