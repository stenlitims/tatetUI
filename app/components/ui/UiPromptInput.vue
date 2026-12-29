<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useAttrs, useId, watch } from 'vue'
import UiButton from './UiButton.vue'
import { uiText } from '~/composables/useUiText'
import { errorTextClass, fieldTextSizes, helperTextClass, splitFieldAttrs } from '~/utils/uiFieldStyles'

// class/style — на обгортку, решта (maxlength, autofocus, enterkeyhint…) —
// на <textarea>, як у решті полів.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** Текст повідомлення. Використовуйте через `v-model`. */
    modelValue?: string | null
    placeholder?: string
    /** Доступна назва поля: видимого лейбла в композера немає. */
    ariaLabel?: string
    /**
     * Відповідь ще генерується. Кнопка «Надіслати» стає «Зупинити», Enter
     * не надсилає, але писати наступне повідомлення можна.
     */
    busy?: boolean
    disabled?: boolean
    /** Дозволяє надіслати без тексту — коли прикріплено файл. */
    allowEmpty?: boolean
    /** Стеля висоти в рядках; далі поле прокручується. */
    maxRows?: number
    /** Приймає вставлені з буфера й перетягнуті файли — подія `files`. */
    acceptFiles?: boolean
    /** Текст помилки. Його наявність вмикає стан помилки. */
    error?: string
    /** Підказка під полем. Ховається, коли показано помилку. */
    hint?: string
  }>(),
  { placeholder: 'Напишіть повідомлення…', ariaLabel: 'Повідомлення', maxRows: 8 },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  /** Текст без пробілів по краях. Поле НЕ очищується саме. */
  submit: [value: string]
  /** Натиснуто «Зупинити». */
  stop: []
  /** Файли з буфера обміну чи перетягування. */
  files: [files: File[]]
}>()

defineSlots<{
  /** Прикріплені файли над текстом. */
  attachments?: () => unknown
  /** Кнопки ліворуч унизу: прикріпити, обрати модель. Без слота поле — в один рядок. */
  actions?: () => unknown
  /** Іконка кнопки «Надіслати» замість стрілки вгору. */
  'submit-icon'?: () => unknown
}>()

const attrs = useAttrs()
const fieldAttrs = computed(() => splitFieldAttrs(attrs))

const uid = useId()
const errorId = `${uid}-error`
const hintId = `${uid}-hint`
const describedBy = computed(() => (props.error ? errorId : props.hint ? hintId : undefined))

const el = ref<HTMLTextAreaElement | null>(null)
const buttonEl = ref<HTMLElement | null>(null)

const text = computed(() => (props.modelValue ?? '').trim())
const canSubmit = computed(() => !props.disabled && !props.busy && (props.allowEmpty || text.value !== ''))

function submit() {
  if (canSubmit.value) emit('submit', text.value)
}

function onButton() {
  if (!props.busy) return submit()
  emit('stop')
  el.value?.focus()
}

/*
 * Відповідь дійшла кінця, поки фокус стояв на «Зупинити», або надісланий
 * текст щойно очистили: кнопка вимикається, і фокус провалився б у <body>.
 * flush: 'pre' — поки кнопка ще жива й activeElement вказує на неї.
 */
watch([() => props.busy, canSubmit], ([busy, ready], [wasBusy]) => {
  if (!busy && (wasBusy || !ready) && buttonEl.value?.contains(document.activeElement)) el.value?.focus()
})

/*
 * Enter на дотиковій клавіатурі — новий рядок: Shift+Enter там не
 * натиснути, і повідомлення з двох абзаців інакше не написати. Ctrl/⌘+Enter
 * надсилає скрізь — для планшета зі справжньою клавіатурою.
 */
const isTouchKeyboard = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches

/*
 * Слухач — на обгортці, а не на полі: обробник споживача (@keydown зі
 * списком згадок) стоїть на самому <textarea> і спрацьовує першим. Якщо він
 * забрав Enter собі через preventDefault, повідомлення не йде.
 */
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.target !== el.value || event.defaultPrevented) return
  // Enter підтверджує варіант в IME (японська, китайська), а не надсилає.
  // keyCode 229 — Safari: там isComposing на цьому натиску вже false.
  if (event.isComposing || event.keyCode === 229) return
  const forced = event.ctrlKey || event.metaKey
  if (!forced && (event.shiftKey || event.altKey || isTouchKeyboard())) return
  event.preventDefault()
  // Затиснутий Enter: доки застосунок приймає перше повідомлення, поле ще
  // повне, і кожне автоповторення надіслало б його знову.
  if (!event.repeat) submit()
}

/** Клік по порожньому місцю композера ставить курсор у поле. */
function onShellMousedown(event: MouseEvent) {
  const target = event.target as Element
  if (props.disabled || target.closest('button, a, input, select, textarea, label, [tabindex]')) return
  event.preventDefault()
  el.value?.focus()
}

/* ------------------------------------------------------------------ */
/*  Файли                                                             */
/* ------------------------------------------------------------------ */

const dropActive = ref(false)

function takeFiles(list: FileList | undefined) {
  const files = Array.from(list ?? [])
  if (files.length) emit('files', files)
  return files.length > 0
}

function onPaste(event: ClipboardEvent) {
  const data = event.clipboardData
  if (!props.acceptFiles || props.disabled || !data) return
  // Excel і Word кладуть у буфер і текст, і його картинку. Людина копіювала
  // текст — вкладення-скриншот замість нього було б сюрпризом.
  if (data.types.includes('text/plain')) return
  if (takeFiles(data.files)) event.preventDefault()
}

const hasDraggedFiles = (event: DragEvent) =>
  props.acceptFiles && !props.disabled && !!event.dataTransfer?.types.includes('Files')

function onDragover(event: DragEvent) {
  if (!hasDraggedFiles(event)) return
  // Без preventDefault на dragover подія drop не настає взагалі.
  event.preventDefault()
  dropActive.value = true
}

function onDragleave(event: DragEvent) {
  const shell = event.currentTarget as HTMLElement
  // dragleave летить і на межі з дитиною — поле тоді блимало б.
  if (event.relatedTarget instanceof Node && shell.contains(event.relatedTarget)) return
  dropActive.value = false
}

function onDrop(event: DragEvent) {
  dropActive.value = false
  if (!hasDraggedFiles(event)) return
  event.preventDefault()
  takeFiles(event.dataTransfer?.files)
}

/* ------------------------------------------------------------------ */
/*  Висота                                                            */
/* ------------------------------------------------------------------ */

/** Скидання в 'auto' перед виміром — див. UiTextarea: інакше поле не меншає. */
function resize() {
  const node = el.value
  if (!node) return
  node.style.height = 'auto'
  const styles = getComputedStyle(node)
  const px = (value: string) => Number.parseFloat(value) || 0
  const max =
    (px(styles.lineHeight) || 20) * Math.max(1, props.maxRows) + px(styles.paddingTop) + px(styles.paddingBottom)
  node.style.height = `${Math.min(node.scrollHeight, max)}px`
}

watch([() => props.modelValue, () => props.maxRows], () => void nextTick(resize))

/*
 * Рядки переносяться й без вводу: повернули телефон, згорнули бічну панель,
 * показали вкладку, де поле змонтувалося схованим і міряти було нічого.
 * Через кадр, а не одразу: зміна висоти просто в ResizeObserver — це
 * помилка «loop completed» у Safari.
 */
let width = 0
let observer: ResizeObserver | null = null
onMounted(() => {
  resize()
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(() => {
    const next = el.value?.clientWidth ?? 0
    if (next === width) return
    width = next
    if (next) requestAnimationFrame(resize)
  })
  observer.observe(el.value!)
})
onBeforeUnmount(() => observer?.disconnect())

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
}

const shellClass = computed(() => [
  'rounded-card border shadow-card transition-[border-color,box-shadow,background-color]',
  // :has(textarea), а не focus-within: кнопка в панелі має власне кільце, і
  // два вкладені кільця сперечалися б, що саме у фокусі.
  'has-[textarea:focus-visible]:ring-[3px]',
  dropActive.value ? 'bg-primary-50' : 'bg-input',
  props.error
    ? 'border-danger has-[textarea:focus-visible]:ring-danger/30'
    : dropActive.value
      ? 'border-accent-solid'
      : 'border-line has-[textarea:focus-visible]:border-accent-solid has-[textarea:focus-visible]:ring-ring/30',
  props.disabled ? 'cursor-not-allowed opacity-50' : 'cursor-text',
])

defineExpose({
  /** Ставить фокус у поле. */
  focus: () => el.value?.focus(),
})
</script>

<template>
  <div v-bind="fieldAttrs.root">
    <div
      :class="shellClass"
      @keydown="onKeydown"
      @mousedown="onShellMousedown"
      @paste="onPaste"
      @dragover="onDragover"
      @dragleave="onDragleave"
      @drop="onDrop"
    >
      <!-- empty:hidden: слот є, а вкладень ще немає — без відступу згори. -->
      <div v-if="$slots.attachments" class="flex flex-wrap gap-2 px-3 pt-3 empty:hidden">
        <slot name="attachments" />
      </div>

      <div :class="$slots.actions ? 'block' : 'flex items-end'">
        <textarea
          ref="el"
          rows="1"
          :value="modelValue ?? ''"
          :placeholder="uiText(placeholder)"
          :disabled="disabled"
          :aria-label="uiText(ariaLabel)"
          :aria-invalid="!!error || undefined"
          :aria-describedby="describedBy"
          class="scrollbar-thin block min-h-12 w-full min-w-0 flex-1 resize-none overflow-y-auto bg-transparent px-3.5 py-3 text-ink placeholder:text-muted focus:outline-none disabled:cursor-not-allowed"
          :class="fieldTextSizes.md"
          v-bind="fieldAttrs.control"
          @input="onInput"
        />

        <div class="flex shrink-0 items-center gap-2 p-1.5">
          <div v-if="$slots.actions" class="flex min-w-0 flex-1 items-center gap-1">
            <slot name="actions" />
          </div>
          <!-- mousedown.prevent: фокус лишається в полі. Інакше після кліку на
               «Надіслати» він падав у <body>, а на телефоні ховалася клавіатура. -->
          <span ref="buttonEl" class="inline-flex" @mousedown.prevent>
            <!-- Одна кнопка на два стани, а не v-if на дві: вузол лишається
                 той самий, тож фокус не губиться, коли відповідь почалась. -->
            <UiButton
              size="icon"
              :label="busy ? uiText('Зупинити') : uiText('Надіслати')"
              :disabled="busy ? false : !canSubmit"
              @click="onButton"
            >
              <svg v-if="busy" class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="4" />
              </svg>
              <slot v-else name="submit-icon">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 19V5m-6 6 6-6 6 6" />
                </svg>
              </slot>
            </UiButton>
          </span>
        </div>
      </div>
    </div>

    <p v-if="error" :id="errorId" :class="errorTextClass" role="alert">{{ error }}</p>
    <p v-else-if="hint" :id="hintId" :class="helperTextClass">{{ hint }}</p>
  </div>
</template>
