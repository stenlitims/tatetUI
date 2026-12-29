<script setup lang="ts">
import { uiText } from '~/composables/useUiText'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { errorTextClass, fieldClass } from '~/utils/uiFieldStyles'

/**
 * Редагування на місці: текст у таблиці/картці, який перетворюється на
 * поле за кліком. Джерело патерну — три незалежні реалізації InlineEdit
 * (Author/Number/Date), зведені в один компонент.
 */
const props = withDefaults(
  defineProps<{
    /** Значення. Використовуйте через `v-model`. */
    modelValue?: string | number | null
    /**
     * Тип редагування. `text` — довільний рядок, `number` — число з
     * валідацією NaN, `date` — нативне date-поле (формат `YYYY-MM-DD`).
     */
    type?: 'text' | 'number' | 'date'
    /** Порожнє значення — що показувати, коли нічого не введено. */
    emptyText?: string
    placeholder?: string
    /**
     * Зберігати, коли поле втрачає фокус, — звична поведінка рядків таблиць.
     * З `false` клік поза полем скасовує правку, а зберігає лише Enter.
     */
    saveOnBlur?: boolean
    /** Лише показ: значення видно, але клік не відкриває поле. */
    disabled?: boolean
    /**
     * Текст помилки. Поки він є, Enter і blur не зберігають: перевіряйте
     * чернетку на події `draft`. Помилка, що з'явилася після `save`,
     * відкриває поле знову — з відхиленим значенням. Помилку, задану ще до
     * правки, видно й під закритим полем.
     */
    error?: string
    /** Доступна назва. Обов'язкова — кнопка без тексту. */
    ariaLabel?: string
  }>(),
  {
    emptyText: '—',
    placeholder: 'Введіть значення',
    saveOnBlur: true,
    disabled: false,
    error: undefined,
    ariaLabel: 'Редагувати',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string | number | null]
  /** Редагування почалось. */
  edit: []
  /** Чернетка змінилась. */
  draft: [value: string | number | null]
  /** Зміну підтверджено. */
  save: [value: string | number | null]
  /** Редагування скасовано — значення не змінилось. */
  cancel: []
}>()

defineSlots<{
  /** Власний рендер відображуваного значення. */
  display?: (props: { value: string | number | null }) => unknown
}>()

const editing = ref(false)
const draft = ref<string | number | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)
const displayEl = ref<HTMLButtonElement | null>(null)
const errorId = `${useId()}-error`

/** Значення, з якого почали. `undefined` — після відмови: повтор того самого — теж збереження. */
let initial: string | number | null | undefined
/** Останнє збережене, поки батько ще може його відхилити. `undefined` — нічого не зберігали. */
let saved: string | number | null | undefined

/*
 * Про що помилка: про чернетку чи про саме значення. Після Escape чернетки
 * немає, і скарга на неї лише збивала б. А помилку, задану до правки, —
 * скажімо, після імпорту — видно завжди, інакше про неї ніхто не дізнається.
 */
const draftError = ref(false)
const shownError = computed(() => (editing.value || !draftError.value ? props.error : undefined))
watch(() => props.error, () => {
  draftError.value = editing.value || saved !== undefined
})

const displayText = computed(() =>
  props.modelValue == null || props.modelValue === '' ? props.emptyText : String(props.modelValue),
)

function startEdit() {
  if (editing.value) return
  editing.value = true
  draft.value = props.modelValue ?? null
  initial = readDraft()
  saved = undefined
  emit('edit')
  void focusInput()
}

/** Фокус і виділення — після монтування input. */
async function focusInput() {
  await nextTick()
  inputEl.value?.focus()
  inputEl.value?.select()
}

function restoreDisplayFocus() {
  void nextTick(() => displayEl.value?.focus())
}

/** Значення чернетки: порожня — `null`, `undefined` — недописана дата чи не число. */
function readDraft() {
  const value = draft.value
  if (typeof value === 'string' && value.trim() === '') {
    // Нативне поле віддає '' і для порожнього, і для «12-»: без цієї перевірки
    // описка в числі зберігалася як null.
    return inputEl.value?.validity.badInput ? undefined : null
  }
  if (props.type !== 'number' || value === null) return value
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

function onInput(event: Event) {
  draft.value = (event.target as HTMLInputElement).value
  const value = readDraft()
  if (value !== undefined) emit('draft', value)
}

/*
 * «Те саме значення» з урахуванням того, що в полі завжди рядок: 5 і «5» —
 * одне й те саме. Порівнюємо з тим, що було на початку, а не з моделлю: поки
 * поле відкрите, її могли оновити ззовні, і blur без жодної правки
 * записував поверх старе значення.
 */
function isUnchanged(value: string | number | null) {
  if (value === initial) return true
  return value !== null && initial != null && String(value) === String(initial)
}

function commit(restoreFocus = false) {
  if (!editing.value) return
  const value = readDraft()
  if (value === undefined) return // не число — не зберігаємо
  /*
   * Незмінене значення — це скасування, а не збереження. Інакше таблиця,
   * що шле PATCH на `save`, робила запит щоразу, коли користувач просто
   * клацнув у комірку й пішов (saveOnBlur типово ввімкнений).
   */
  if (isUnchanged(value)) {
    cancel(restoreFocus)
    return
  }
  if (props.error) return
  editing.value = false
  saved = draft.value
  emit('update:modelValue', value)
  emit('save', value)
  if (restoreFocus) restoreDisplayFocus()
}

/*
 * Батько відхилив збережене. Поле вже закрите, тож помилки не було видно
 * взагалі: відкриваємо його знову з тим самим текстом. `edit` не емітимо —
 * на ньому споживач знімає стару помилку, і нова зникла б одразу. Фокус
 * забираємо лише з власної кнопки, що саме зникає.
 */
watch([() => props.modelValue, () => props.error, () => props.disabled], ([value, error, disabled], [previous]) => {
  if (disabled) cancel()
  if (editing.value || saved === undefined) return
  if (!error) {
    // Прийнято або змінено ззовні: далі йдеться вже про це значення.
    if (value !== previous) saved = value ?? null
    return
  }
  if (disabled) return
  draft.value = saved
  saved = undefined
  initial = undefined
  editing.value = true
  if (displayEl.value && document.activeElement === displayEl.value) void focusInput()
})

function cancel(restoreFocus = false) {
  if (!editing.value) return
  editing.value = false
  draft.value = props.modelValue ?? null
  emit('cancel')
  if (restoreFocus) restoreDisplayFocus()
}

function onBlur() {
  if (props.saveOnBlur) commit(false)
  else cancel(false)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    commit(true)
  } else if (event.key === 'Escape') {
    event.stopPropagation()
    cancel(true)
  }
}

defineExpose({
  /** Відкриває поле — наприклад, з пункту меню «Перейменувати». */
  edit: () => {
    if (!props.disabled) startEdit()
  },
  /** Ставить фокус на значення, а під час правки — на поле. */
  focus: () => (inputEl.value ?? displayEl.value)?.focus(),
})
</script>

<template>
  <!-- Один корінь: з двома (поле/кнопка + помилка) Vue не мав куди покласти
       class чи data-* споживача й лише попереджав у консоль. -->
  <div class="min-w-0">
    <!-- Від'ємний відступ гасить внутрішній: текст стоїть рівно під назвою
         колонки чи підписом, а тло на наведенні виступає за нього. -->
    <div class="-ml-1.5">
      <input
        v-if="editing"
        ref="inputEl"
        :value="draft ?? ''"
        :type="type === 'number' ? 'number' : type === 'date' ? 'date' : 'text'"
        :placeholder="uiText(placeholder)"
        :class="fieldClass('sm', { error: !!error })"
        :aria-label="uiText(ariaLabel)"
        :aria-invalid="!!error || undefined"
        :aria-describedby="error ? errorId : undefined"
        @input="onInput"
        @keydown="onKeydown"
        @blur="onBlur"
      />
      <button
        v-else
        ref="displayEl"
        type="button"
        class="group inline-flex min-h-12 w-full cursor-text items-center gap-2 rounded-control px-1.5 text-left text-base transition-colors not-disabled:hover:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:min-h-0 md:py-1 md:text-sm"
        :disabled="disabled"
        :title="disabled ? undefined : uiText('Клікніть, щоб редагувати')"
        :aria-label="`${uiText(ariaLabel)}: ${displayText}`"
        :aria-describedby="shownError ? errorId : undefined"
        @click="startEdit"
      >
        <span class="min-w-0 flex-1">
          <slot name="display" :value="modelValue ?? null">
            <span :class="modelValue == null ? 'text-muted' : 'text-ink'">{{ displayText }}</span>
          </slot>
        </span>
        <!-- Олівець проявляється на наведенні й фокусі: без нього текст, який
             можна редагувати, нічим не відрізняється від того, який не можна.
             На дотику наведення немає, тож там він видний завжди. -->
        <svg
          v-if="!disabled"
          class="h-3.5 w-3.5 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
          <path d="m13.5 6.5 3 3" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <p v-if="shownError" :id="errorId" :class="errorTextClass" role="alert">{{ shownError }}</p>
  </div>
</template>
