<script setup lang="ts">
import { computed, nextTick, onBeforeUpdate, shallowRef, useId } from 'vue'
import { errorTextClass, helperTextClass, labelClass } from '~/utils/uiFieldStyles'

export interface RadioOption {
  value: string | number
  label: string
  description?: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    /** Обране значення. Використовуйте через `v-model`. */
    modelValue?: string | number | null
    /**
     * Варіанти вибору. Група розрахована на 2–7 видимих варіантів; більше
     * — це вже `UiSelect`.
     */
    options: RadioOption[]
    label?: string
    /**
     * Напрям розкладки. Впливає і на стрілки: у вертикальній групі
     * працюють ↑/↓, у горизонтальній — ←/→.
     */
    orientation?: 'horizontal' | 'vertical'
    disabled?: boolean
    required?: boolean
    /** Текст помилки. Стан помилки вмикає САМА наявність тексту. */
    error?: string
    /** Підказка під групою. Ховається, коли показано помилку. */
    hint?: string
    id?: string
    name?: string
  }>(),
  { modelValue: null, orientation: 'vertical' },
)

const emit = defineEmits<{
  'update:modelValue': [value: string | number]
  change: [value: string | number]
}>()

defineSlots<{
  /** Вміст варіанта замість підпису й опису. Кружечок лишається на місці. */
  option?: (props: { option: RadioOption; selected: boolean }) => unknown
}>()

const generatedId = useId()
const groupId = computed(() => props.id ?? `${generatedId}-radio-group`)
const labelId = `${generatedId}-label`
const errorId = `${generatedId}-error`
const hintId = `${generatedId}-hint`
const inputs = shallowRef<(HTMLInputElement | null)[]>([])

/*
 * Радіо без name — це окрема група з ОДНІЄЇ кнопки. З `required` кожна
 * необрана кнопка лишалася «незаповненою», тож форма з
 * `<UiRadioGroup required>` без name не проходила нативну перевірку
 * ніколи, хоч би що обрав користувач. Згенероване ім'я збирає їх у групу.
 */
const groupName = computed(() => props.name || `${generatedId}-radio`)

/*
 * Обраний, але вимкнений варіант лишається без name — поза нативною групою.
 * Safari веде Tab до позначеного радіо групи, а вимкнене фокуса не приймає,
 * тож Tab перестрибував усю групу. `required` тоді теж знято: значення є,
 * хоч група про нього й не знає.
 */
const lockedChoice = computed(() =>
  props.options.some((option) => option.disabled && option.value === props.modelValue),
)

onBeforeUpdate(() => {
  inputs.value = []
})

const enabled = computed(() =>
  props.options.map((option, index) => ({ option, index })).filter(({ option }) => !option.disabled),
)
const tabStop = computed(() => {
  const selected = enabled.value.find(({ option }) => option.value === props.modelValue)
  return selected?.index ?? enabled.value[0]?.index ?? -1
})
const describedBy = computed(() => props.error ? errorId : props.hint ? hintId : undefined)

function select(option: RadioOption) {
  if (props.disabled || option.disabled || option.value === props.modelValue) return
  emit('update:modelValue', option.value)
  emit('change', option.value)
  void nextTick(syncChecked)
}

/*
 * Клік уже переставив позначку в самому DOM. Якщо батько відмовив, Vue різниці
 * не бачить і DOM не чіпає: позначеним лишався не той варіант, що в моделі, а
 * повторний клік по ньому не давав події.
 */
function syncChecked() {
  props.options.forEach((option, index) => {
    const input = inputs.value[index]
    if (input) input.checked = option.value === props.modelValue
  })
}

function onKeydown(event: KeyboardEvent, index: number) {
  // Alt+← чи Cmd+← — це «Назад» браузера: вибір вони міняти не мають.
  if (event.altKey || event.ctrlKey || event.metaKey) return
  if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  if (!enabled.value.length) return
  event.preventDefault()
  let position = enabled.value.findIndex((entry) => entry.index === index)
  if (position < 0) position = 0
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') position = (position + 1) % enabled.value.length
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') position = (position - 1 + enabled.value.length) % enabled.value.length
  else if (event.key === 'Home') position = 0
  else position = enabled.value.length - 1
  const target = enabled.value[position]
  if (!target) return
  select(target.option)
  void nextTick(() => inputs.value[target.index]?.focus())
}

defineExpose({
  /** Ставить фокус на обраний варіант, а якщо його немає — на перший доступний. */
  focus: () => inputs.value[tabStop.value]?.focus(),
})
</script>

<template>
  <!-- role="radiogroup" — на самому fieldset. Поки він стояв на вкладеному
       <div>, скрінрідер оголошував дві групи поспіль з однією назвою, а
       aria-label споживача діставав лише зовнішню. -->
  <fieldset
    :id="groupId"
    role="radiogroup"
    :disabled="disabled"
    class="min-w-0"
    :aria-labelledby="label ? labelId : undefined"
    :aria-describedby="describedBy"
    :aria-invalid="!!error || undefined"
    :aria-required="required || undefined"
    :aria-orientation="orientation"
  >
    <legend v-if="label" :id="labelId" :class="labelClass">
      {{ label }}<span v-if="required" class="text-danger" aria-hidden="true"> *</span>
    </legend>
    <div :class="orientation === 'horizontal' ? 'flex flex-wrap gap-2' : 'space-y-2'">
      <label
        v-for="(option, index) in options"
        :key="option.value"
        class="relative flex min-h-12 items-start gap-2.5 rounded-control border px-3 py-2.5 transition-[border-color,background-color,box-shadow] md:min-h-11"
        :class="[
          option.value === modelValue
            ? 'border-accent-solid bg-primary-50 ring-[3px] ring-ring/10'
            : 'border-line bg-card hover:border-line-strong hover:bg-hover',
          disabled || option.disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
          orientation === 'horizontal' ? 'min-w-36 flex-1' : 'w-full',
        ]"
      >
        <!-- Радіо намальовано власним стилем, а не accent-color: нативний
             кружечок у кожній ОС свій і не збігається з чекбоксом поруч.
             Крапка — це товста межа (border-[5px]) без зайвих елементів. -->
        <input
          :ref="(el) => (inputs[index] = el as HTMLInputElement)"
          type="radio"
          :name="lockedChoice && option.value === modelValue ? undefined : groupName"
          :value="option.value"
          :checked="option.value === modelValue"
          :disabled="disabled || option.disabled"
          :required="required && !lockedChoice"
          :tabindex="disabled ? -1 : index === tabStop ? 0 : -1"
          class="peer mt-0.5 h-4 w-4 shrink-0 appearance-none rounded-full border border-line-control bg-input transition-[border-color,border-width,box-shadow] not-disabled:hover:border-accent checked:border-[5px] checked:border-accent-solid checked:not-disabled:hover:border-accent-solid focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset"
          @change="select(option)"
          @keydown="onKeydown($event, index)"
        />
        <span class="min-w-0">
          <slot name="option" :option="option" :selected="option.value === modelValue">
            <span class="block text-sm font-medium text-ink">{{ option.label }}</span>
            <span v-if="option.description" class="mt-0.5 block text-xs text-muted">{{ option.description }}</span>
          </slot>
        </span>
      </label>
    </div>
    <p v-if="error" :id="errorId" :class="errorTextClass" role="alert">{{ error }}</p>
    <p v-else-if="hint" :id="hintId" :class="helperTextClass">{{ hint }}</p>
  </fieldset>
</template>
