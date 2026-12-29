<!--
  `Record<string, any>`, а не `Record<string, unknown>`: під `unknown`
  жоден `interface` рядка не проходив обмеження. Те саме, що в UiVirtualList.
-->
<script setup lang="ts" generic="T extends Record<string, any>">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { readDurationToken, useReducedMotion } from '~/composables/useReducedMotion'
import { uiText } from '~/composables/useUiText'
import { clampDelta, edgeScrollSpeed, limitScroll, moveItem, sortShift, sortTarget } from '~/utils/sortable'
import type { SortRect } from '~/utils/sortable'
import { touchTargetClass } from '~/utils/uiFieldStyles'

type Key = string | number

const props = withDefaults(
  defineProps<{
    /** Елементи в поточному порядку. Використовуйте через `v-model`. */
    modelValue: T[]
    /** Поле-ідентифікатор елемента для `:key`. */
    keyField?: string
    /**
     * Поле з назвою елемента: з неї складаються підпис ручки
     * («Перемістити: Дизайн») і оголошення для скрінрідера.
     */
    labelField?: string
    /** Доступна назва списку. */
    ariaLabel?: string
    /** Ховає ручки: порядок видно, але змінити його не можна. */
    disabled?: boolean
  }>(),
  { keyField: 'id', labelField: 'title', ariaLabel: undefined, disabled: false },
)

const emit = defineEmits<{
  /** Новий порядок. З клавіатури — на кожен крок, вказівником — раз, після відпускання. */
  'update:modelValue': [value: T[]]
  /** Переміщення завершено й порядок справді змінився. */
  reorder: [move: { from: number; to: number }]
}>()

/*
 * defineSlots із generic="T" обов'язковий: для генеричних компонентів
 * vue-component-meta не читає слоти з шаблону (language-tools#3429).
 */
defineSlots<{
  /** Вміст рядка праворуч від ручки. `active` — рядок зараз переміщують. */
  default?: (props: { item: T; index: number; active: boolean }) => unknown
  /** Власна іконка ручки замість шести крапок. */
  handle?: () => unknown
}>()

const listEl = ref<HTMLElement | null>(null)
const hintId = useId()
const announcement = ref('')
const reducedMotion = useReducedMotion()

const keyOf = (item: T): Key => item[props.keyField] as Key
const indexOfKey = (key: Key | null) => props.modelValue.findIndex((item) => keyOf(item) === key)
const labelOf = (item: T, index: number) =>
  String(item[props.labelField] ?? '') || uiText('Елемент {position}', { position: index + 1 })

const rowAt = (index: number) => listEl.value?.children[index] as HTMLElement | undefined

/** Чим доповнюється кожне оголошення: назва рядка і його місце у списку. */
const place = (index: number) => ({
  name: labelOf(props.modelValue[index]!, index),
  position: index + 1,
  total: props.modelValue.length,
})

/* ------------------------------------------------------------------ */
/*  Плавна зміна порядку (FLIP)                                       */
/*                                                                    */
/*  Міряємо, де рядки ВИДНО зараз, міняємо порядок і програємо різницю.*/
/*  Один механізм на три шляхи: крок з клавіатури, відпускання й      */
/*  скасування. Web Animations, а не <TransitionGroup>: той рахує     */
/*  зсув від місця в розкладці й не знає, що рядок тримали під пальцем.*/
/* ------------------------------------------------------------------ */

/** `items` — порядок, який зараз у DOM: після зміни ззовні modelValue вже новий. */
function captureTops(items = props.modelValue) {
  const tops = new Map<Key, number>()
  items.forEach((item, index) => {
    const row = rowAt(index)
    if (row) tops.set(keyOf(item), row.getBoundingClientRect().top)
  })
  return tops
}

function playFrom(tops: Map<Key, number>) {
  if (reducedMotion.value) return
  const duration = readDurationToken('--duration-base', 200)
  props.modelValue.forEach((item, index) => {
    const row = rowAt(index)
    const before = tops.get(keyOf(item))
    if (!row || before === undefined || typeof row.animate !== 'function') return
    // Затиснута стрілка: попередній крок ще грає, і міряли б не місце рядка,
    // а кадр анімації — рядок смикався на пів кроку.
    row.getAnimations?.().forEach((animation) => animation.cancel())
    const delta = before - row.getBoundingClientRect().top
    if (Math.abs(delta) < 1) return
    row.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], { duration, easing: 'ease-out' })
  })
}

/* ------------------------------------------------------------------ */
/*  Клавіатура й дотик без перетягування                              */
/*                                                                    */
/*  Натискання ручки «піднімає» рядок: далі стрілки, або кнопки       */
/*  вгору/вниз поруч. Кнопки — не дублювання стрілок, а вимога WCAG   */
/*  2.5.7: дія перетягуванням мусить мати шлях одним дотиком.         */
/* ------------------------------------------------------------------ */

const liftedKey = ref<Key | null>(null)
let originIndex = -1
// Vue переставляє вузол у DOM, і браузер знімає з нього фокус. Без позначки
// цей blur читався б як «людина пішла» й опускав рядок після першого кроку.
let movingFocus = false

function lift(index: number) {
  originIndex = index
  liftedKey.value = keyOf(props.modelValue[index]!)
  announcement.value = uiText('Піднято «{name}». Позиція {position} із {total}.', place(index))
}

function drop() {
  const index = indexOfKey(liftedKey.value)
  liftedKey.value = null
  if (index < 0) return
  announcement.value = uiText('Опущено «{name}». Позиція {position} із {total}.', place(index))
  if (index !== originIndex) emit('reorder', { from: originIndex, to: index })
}

async function changeOrder(items: T[]) {
  const key = liftedKey.value
  const tops = captureTops()
  movingFocus = true
  emit('update:modelValue', items)
  await nextTick()
  const row = rowAt(indexOfKey(key))
  row?.querySelector<HTMLElement>('[data-sortable-handle]')?.focus()
  movingFocus = false
  playFrom(tops)
}

async function moveLifted(to: number) {
  const from = indexOfKey(liftedKey.value)
  const target = Math.min(Math.max(to, 0), props.modelValue.length - 1)
  if (from < 0 || target === from) return
  await changeOrder(moveItem(props.modelValue, from, target))
  const index = indexOfKey(liftedKey.value)
  if (index >= 0) announcement.value = uiText('«{name}»: позиція {position} із {total}.', place(index))
}

async function cancelLift() {
  const key = liftedKey.value
  const from = indexOfKey(key)
  const home = Math.min(originIndex, props.modelValue.length - 1)
  // Назад їде лише цей рядок. Повернути весь збережений список не можна:
  // рядки, які батько додав, поки цей тримали, зникли б.
  if (from !== home) await changeOrder(moveItem(props.modelValue, from, home))
  liftedKey.value = null
  const index = indexOfKey(key)
  if (index >= 0) {
    announcement.value = uiText('Переміщення скасовано. «{name}» — позиція {position} із {total}.', place(index))
  }
}

function onHandleKeydown(event: KeyboardEvent, index: number) {
  // Escape посеред перетягування обробляє onDragKeydown.
  if (liftedKey.value === null || liftedKey.value !== keyOf(props.modelValue[index]!)) return
  const steps: Record<string, () => unknown> = {
    ArrowUp: () => moveLifted(index - 1),
    ArrowDown: () => moveLifted(index + 1),
    Home: () => moveLifted(0),
    End: () => moveLifted(props.modelValue.length - 1),
    Escape: cancelLift,
  }
  const step = steps[event.key]
  if (!step) return
  event.preventDefault()
  // Інакше той самий Escape закрив би діалог, у якому стоїть список.
  event.stopPropagation()
  void step()
}

/*
 * click, а не keydown на Enter і пробіл: скрінрідер у режимі перегляду
 * натискає кнопку саме подією click, без жодної клавіші.
 */
function onHandleClick(event: MouseEvent, index: number) {
  const afterDrag = suppressClick
  suppressClick = false
  // detail 0 — клавіатура чи скрінрідер: такий клік жестом бути не міг, а
  // скасований жест (pointercancel) свого кліку може й не дочекатися.
  if (afterDrag && event.detail !== 0) return
  // Safari не фокусує кнопку від кліку, а стрілкам потрібен фокус на ній.
  ;(event.currentTarget as HTMLElement).focus()
  const wasLifted = liftedKey.value === keyOf(props.modelValue[index]!)
  if (liftedKey.value !== null) drop()
  if (!wasLifted) lift(index)
}

function onRowFocusout(event: FocusEvent) {
  if (movingFocus || liftedKey.value === null) return
  const row = event.currentTarget as HTMLElement
  if (event.relatedTarget instanceof Node && row.contains(event.relatedTarget)) return
  drop()
}

/* ------------------------------------------------------------------ */
/*  Перетягування вказівником                                         */
/*                                                                    */
/*  Pointer Events, а не HTML5 drag and drop: той не працює на дотику */
/*  взагалі й малює напівпрозору копію, якою не можна керувати.       */
/* ------------------------------------------------------------------ */

const DRAG_THRESHOLD = 4

const dragFrom = ref(-1)
const dragTo = ref(-1)
const dragSize = ref(0)
const dragging = computed(() => dragFrom.value >= 0)

let suppressClick = false
let pointerId: number | null = null
let pressedIndex = -1
let startY = 0
let pointerY = 0
let startScroll = 0
let lastScroll = 0
let rects: SortRect[] = []
let scroller: HTMLElement | null = null
let frame = 0

function findScroller(node: HTMLElement): HTMLElement {
  for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent)
    if (/auto|scroll/.test(overflowY) && parent.scrollHeight > parent.clientHeight) return parent
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement
}

function onPointerdown(event: PointerEvent, index: number) {
  suppressClick = false
  if (event.button !== 0 || pointerId !== null || props.modelValue.length < 2) return
  pointerId = event.pointerId
  pressedIndex = index
  startY = pointerY = event.clientY
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}

function startDrag() {
  const list = listEl.value
  if (!list) return
  if (liftedKey.value !== null) drop()
  rects = Array.from(list.children, (row) => {
    const { top, height } = row.getBoundingClientRect()
    return { top, height }
  })
  const gap = Math.max(0, rects[1]!.top - rects[0]!.top - rects[0]!.height)
  dragSize.value = rects[pressedIndex]!.height + gap
  scroller = findScroller(list)
  startScroll = lastScroll = scroller.scrollTop
  dragFrom.value = dragTo.value = pressedIndex
  window.addEventListener('keydown', onDragKeydown, true)
  frame = requestAnimationFrame(tick)
}

function updateDrag() {
  const row = rowAt(dragFrom.value)
  if (!row || !scroller) return
  const delta = clampDelta(rects, dragFrom.value, pointerY - startY + scroller.scrollTop - startScroll)
  // Повз реактивність: рендер усього списку на кожен піксель руху —
  // найдорожча частина перетягування, а міняється один transform.
  row.style.transform = `translateY(${delta}px)`
  dragTo.value = sortTarget(rects, dragFrom.value, delta)
}

/** Кадр автопрокрутки біля краю; він же підхоплює прокрутку колесом. */
function tick() {
  if (!dragging.value || !scroller) return
  const isPage = scroller === document.scrollingElement || scroller === document.documentElement
  const box = isPage ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect()
  const list = listEl.value!.getBoundingClientRect()
  const speed = limitScroll(edgeScrollSpeed(pointerY, box.top, box.bottom), list, box)
  // behavior: 'instant' — на сайтах зі scroll-behavior: smooth кожен кадр
  // інакше запускав би нову плавну прокрутку.
  if (speed) scroller.scrollBy({ top: speed, behavior: 'instant' })
  if (scroller.scrollTop !== lastScroll) {
    lastScroll = scroller.scrollTop
    updateDrag()
  }
  frame = requestAnimationFrame(tick)
}

function onPointermove(event: PointerEvent) {
  if (event.pointerId !== pointerId) return
  pointerY = event.clientY
  if (!dragging.value) {
    if (Math.abs(pointerY - startY) < DRAG_THRESHOLD) return
    startDrag()
  }
  updateDrag()
}

function onPointerup(event: PointerEvent) {
  if (event.pointerId === pointerId) endDrag(true)
}

function onDragKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  endDrag(false)
}

function endDrag(commit: boolean, shown = props.modelValue) {
  pointerId = null
  if (!dragging.value) return
  const from = dragFrom.value
  const to = dragTo.value
  const tops = captureTops(shown)
  stopDrag()
  // Відпускання вказівника дає ще й click по ручці — він підняв би рядок.
  suppressClick = true
  if (commit && from !== to) {
    emit('update:modelValue', moveItem(props.modelValue, from, to))
    emit('reorder', { from, to })
  }
  void nextTick(() => {
    playFrom(tops)
    if (commit && from !== to && props.modelValue[to]) {
      announcement.value = uiText('Опущено «{name}». Позиція {position} із {total}.', place(to))
    }
  })
}

function stopDrag() {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onDragKeydown, true)
  const row = rowAt(dragFrom.value)
  if (row) row.style.transform = ''
  dragFrom.value = dragTo.value = -1
  scroller = null
}

// Список змінили ззовні посеред жесту: виміряні місця рядків уже не ті.
// Копія, а не сам масив: батько може дописати рядок і на місці, через push.
watch(
  () => [...props.modelValue],
  (_, shown) => {
    endDrag(false, shown)
    if (liftedKey.value !== null && indexOfKey(liftedKey.value) < 0) liftedKey.value = null
  },
  { flush: 'sync' },
)

// Ручки зникають разом із вказівником, який вони тримали: pointerup уже не
// прийде, і рядок лишився б висіти зсунутим.
watch(
  () => props.disabled,
  () => {
    endDrag(false)
    if (liftedKey.value !== null) drop()
  },
)

onBeforeUnmount(() => {
  if (dragging.value) stopDrag()
})

/* ------------------------------------------------------------------ */

const isActive = (item: T, index: number) => dragFrom.value === index || liftedKey.value === keyOf(item)

function rowClass(item: T, index: number) {
  return [
    'flex min-h-12 items-center gap-1 rounded-control border bg-card pl-1.5 pr-3 text-ink',
    isActive(item, index) ? 'relative z-10 border-accent-solid shadow-raised' : 'border-line',
    // Сусіди розступаються плавно; рядок під пальцем має йти без затримки.
    dragging.value && dragFrom.value !== index ? 'transition-transform' : '',
  ]
}

function rowStyle(index: number) {
  // Рядок під пальцем рухає updateDrag — тут йому transform не ставимо.
  if (!dragging.value || dragFrom.value === index) return undefined
  const shift = sortShift(index, dragFrom.value, dragTo.value, dragSize.value)
  return shift ? { transform: `translateY(${shift}px)` } : undefined
}

const handleClass =
  'relative flex h-8 w-8 shrink-0 touch-none select-none items-center justify-center rounded-control text-muted transition-colors ' +
  'hover:bg-hover hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-accent ' +
  touchTargetClass

const stepClass =
  'relative flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-muted transition-colors ' +
  'hover:bg-hover hover:text-ink active:bg-hover disabled:opacity-40 pointer-coarse:h-12 pointer-coarse:w-12'
</script>

<template>
  <div>
    <!-- role="list": Safari знімає семантику списку, щойно прибрано маркери. -->
    <ol ref="listEl" role="list" :aria-label="ariaLabel" class="m-0 flex list-none flex-col gap-2 p-0">
      <li
        v-for="(item, index) in modelValue"
        :key="keyOf(item)"
        :class="rowClass(item, index)"
        :style="rowStyle(index)"
        @focusout="onRowFocusout"
      >
        <!-- mousedown.prevent: Safari на натисканні знімає фокус із ручки, і
             другий клік опускав та знову піднімав рядок. dragstart.prevent:
             картинку в слоті браузер тягнув би сам замість рядка. -->
        <button
          v-if="!disabled"
          type="button"
          data-sortable-handle
          :class="[handleClass, dragFrom === index ? 'cursor-grabbing' : 'cursor-grab']"
          :aria-label="uiText('Перемістити: {name}', { name: labelOf(item, index) })"
          :aria-describedby="hintId"
          :aria-pressed="liftedKey === keyOf(item)"
          @click="onHandleClick($event, index)"
          @keydown="onHandleKeydown($event, index)"
          @pointerdown="onPointerdown($event, index)"
          @pointermove="onPointermove"
          @pointerup="onPointerup"
          @pointercancel="endDrag(false)"
          @mousedown.prevent
          @dragstart.prevent
        >
          <slot name="handle">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="9" cy="5" r="1.6" /><circle cx="15" cy="5" r="1.6" />
              <circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" />
              <circle cx="9" cy="19" r="1.6" /><circle cx="15" cy="19" r="1.6" />
            </svg>
          </slot>
        </button>

        <div class="min-w-0 flex-1 py-2">
          <slot :item="item" :index="index" :active="isActive(item, index)">{{ labelOf(item, index) }}</slot>
        </div>

        <!-- mousedown.prevent лишає фокус на ручці: інакше перший же клік по
             стрілці опустив би рядок. tabindex -1 — з клавіатури є стрілки. -->
        <template v-if="!disabled && liftedKey === keyOf(item)">
          <button
            type="button"
            tabindex="-1"
            :class="stepClass"
            :disabled="index === 0"
            :aria-label="uiText('Вище')"
            @mousedown.prevent
            @click="moveLifted(index - 1)"
          >
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m6 15 6-6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            tabindex="-1"
            :class="stepClass"
            :disabled="index === modelValue.length - 1"
            :aria-label="uiText('Нижче')"
            @mousedown.prevent
            @click="moveLifted(index + 1)"
          >
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </template>
      </li>
    </ol>

    <p :id="hintId" hidden>
      {{ uiText('Натисніть, щоб підняти, стрілками перемістіть, натисніть ще раз, щоб опустити. Escape — скасувати.') }}
    </p>
    <p class="sr-only" role="status">{{ announcement }}</p>
  </div>
</template>
