<script setup lang="ts" generic="T">
import { uiText } from '~/composables/useUiText'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useReducedMotion } from '~/composables/useReducedMotion'
import {
  dragAxis,
  loopPlace,
  loopStep,
  rubberBandDelta,
  shouldAdvance,
  swipeDirection,
} from '~/utils/carousel'
import { claimSwipe, swipeClaimed } from '~/utils/swipe'

const props = withDefaults(
  defineProps<{
    /** Слайди. Рендер кожного — слот `slide`. */
    items: T[]
    /** Індекс поточного слайда. Використовуйте через `v-model`. */
    modelValue?: number
    /** З останнього слайда — на перший і навпаки, далі в той самий бік, без перемотування. */
    loop?: boolean
    /**
     * Автоматичне гортання. Вимикається саме собою при
     * `prefers-reduced-motion`, на час наведення чи фокуса і доки
     * вкладка у фоні.
     */
    autoplay?: boolean
    /** Пауза між автоматичними переходами, мс. */
    interval?: number
    /** Спинати автогортання під курсором. */
    pauseOnHover?: boolean
    /**
     * Перетягування слайда пальцем або мишею. Вимикайте, коли всередині
     * слайда є текст для виділення або поля вводу.
     */
    draggable?: boolean
    /** Доступна назва каруселі. */
    ariaLabel?: string
  }>(),
  {
    modelValue: 0,
    loop: false,
    autoplay: false,
    interval: 5000,
    pauseOnHover: true,
    draggable: true,
    ariaLabel: 'Карусель',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: number]
  change: [value: number]
}>()

defineSlots<{
  /** Вміст слайда. */
  slide: (props: { item: T; index: number; active: boolean }) => unknown
  /** Іконка кнопки «Назад». */
  previous?: (props: { disabled: boolean }) => unknown
  /** Іконка кнопки «Вперед». */
  next?: (props: { disabled: boolean }) => unknown
}>()

const reducedMotion = useReducedMotion()
const sectionEl = ref<HTMLElement | null>(null)
const viewportEl = ref<HTMLElement | null>(null)
const trackEl = ref<HTMLElement | null>(null)
const previousEl = ref<HTMLElement | null>(null)
const nextEl = ref<HTMLElement | null>(null)
const hovering = shallowRef(false)
const focused = shallowRef(false)
const autoplayPaused = shallowRef(false)
const documentPaused = shallowRef(false)
const dragging = shallowRef(false)
const dragOffset = shallowRef(0)
let timer: number | null = null

/*
 * Стан активного жесту. Реактивні тут лише ті величини, що впливають на
 * рендер (dragOffset, dragging); raw-поля — навпаки: зайвий ререндер від
 * змінення pointerId чи часової мітки нікому не потрібен.
 */
let activePointerId: number | null = null
let startX = 0
let startY = 0
let startStamp = 0
let trackWidth = 0
/** 'x' — ведемо слайд, 'y' — жест віддали скролу сторінки, null — не вирішено. */
let axis: 'x' | 'y' | null = null
// Відстань останнього завершеного перетягування: клік одразу після неї —
// продовження жесту, а не навігація. NaN — «проковтнути наступний клік
// безумовно» (вертикальний скрол теж може синтезувати клік).
let lastDragDistance = 0

const count = computed(() => props.items.length)
const current = computed(() => count.value ? Math.max(0, Math.min(count.value - 1, Math.floor(props.modelValue))) : 0)
const previousDisabled = computed(() => count.value < 2 || (!props.loop && current.value === 0))
const nextDisabled = computed(() => count.value < 2 || (!props.loop && current.value === count.value - 1))
const shouldAutoplay = computed(() =>
  props.autoplay
  && !autoplayPaused.value
  && !documentPaused.value
  && !reducedMotion.value
  && count.value > 1
  && !(props.pauseOnHover && hovering.value)
  && !focused.value
  // Палець веде слайд: перехід за таймером вирвав би його з-під пальця.
  && !dragging.value,
)

// Поріг свайпу від ширини треку + флік: «недотягнуті» змахи на телефоні —
// найпоширеніша скарга на каруселі з фіксованим порогом у пікселях.

/*
 * З `loop` трек їде нескінченною стрічкою: з останнього слайда на перший —
 * крок уперед, а не назад крізь усі. Слайди не дублюються (копія повторила б
 * id і зачиталася б двічі): кожен переставляється власним transform на
 * потрібне місце, поки його не видно. Коли трек доїхав, стрічка
 * повертається до початкових місць — без анімації, на екрані той самий слайд.
 */
const looping = computed(() => props.loop && count.value > 1)
const position = shallowRef(current.value)
const windowStart = shallowRef(0)
const snapped = shallowRef(false)
/** Місця, які трек ще може показати, доки їде. */
let reach = { low: position.value, high: position.value }
/** Бік останньої команди: для двох слайдів «вперед» і «назад» — той самий індекс. */
let direction = 0

watch(current, (to, from) => {
  const side = direction
  direction = 0
  snapped.value = false
  if (!looping.value || reducedMotion.value) return rest(to)
  const start = position.value
  const end = start + loopStep(from, to, count.value, side || undefined)
  reach = { low: Math.min(reach.low, start, end), high: Math.max(reach.high, start, end) }
  if (reach.high - reach.low >= count.value) {
    // Кліки швидші за анімацію: слайдів не вистачає на весь шлях, і позаду
    // зяяла б порожнеча. Доводимо попередній крок одразу.
    finishMotion()
    reach = { low: Math.min(start, end), high: Math.max(start, end) }
  }
  position.value = end
  windowStart.value = reach.low
})

function finishMotion() {
  const track = trackEl.value
  if (!track) return
  track.style.transition = 'none'
  void track.offsetWidth
  track.style.transition = ''
}

/** Кожен слайд — на своєму початковому місці. */
function rest(index: number) {
  position.value = index
  windowStart.value = 0
  reach = { low: index, high: index }
}

function settle() {
  if (!looping.value) return
  snapped.value = true
  rest(current.value)
}

const trackStyle = computed(() => ({
  transform: `translate3d(calc(${-(looping.value ? position.value : current.value) * 100}% + ${dragOffset.value}px), 0, 0)`,
}))

function slideStyle(index: number) {
  if (!looping.value) return undefined
  const shift = loopPlace(position.value + index - current.value, windowStart.value, count.value) - index
  return shift ? { transform: `translateX(${shift * 100}%)` } : undefined
}

function moveTo(index: number, side: -1 | 0 | 1) {
  if (!count.value) return
  let next = index
  if (props.loop) next = (index + count.value) % count.value
  else next = Math.max(0, Math.min(count.value - 1, index))
  if (next === current.value) return
  direction = side
  emit('update:modelValue', next)
  emit('change', next)
}

function goTo(index: number) {
  moveTo(index, 0)
}

function previous() {
  if (!previousDisabled.value) moveTo(current.value - 1, -1)
}

function next() {
  if (!nextDisabled.value) moveTo(current.value + 1, 1)
}

function clearTimer() {
  if (timer === null) return
  window.clearInterval(timer)
  timer = null
}

function syncTimer() {
  clearTimer()
  if (!shouldAutoplay.value || typeof window === 'undefined') return
  timer = window.setInterval(() => {
    if (!props.loop && current.value === count.value - 1) goTo(0)
    else next()
  }, Math.max(1000, props.interval))
}

function toggleAutoplay() {
  autoplayPaused.value = !autoplayPaused.value
}

/*
 * Клавіші обробляються лише на самій каруселі та її власних контролах.
 * keydown спливає з усього вмісту слайда: стрілка в полі вводу чи на
 * посиланні всередині слайда гортала карусель, preventDefault не давав
 * рухати курсор, а слайд із фокусом ставав inert — фокус падав у <body>.
 */
function isOwnKeyTarget(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  return target === event.currentTarget || !!target?.hasAttribute('data-carousel-control')
}

function onKeydown(event: KeyboardEvent) {
  // Alt+← і ⌘+← — «назад» у браузері, а не попередній слайд.
  if (!isOwnKeyTarget(event) || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key === 'ArrowLeft') previous()
  else if (event.key === 'ArrowRight') next()
  else if (event.key === 'Home') goTo(0)
  else if (event.key === 'End') goTo(count.value - 1)
  else return
  event.preventDefault()
}

function onPointerDown(event: PointerEvent) {
  if (!props.draggable) return
  if (event.pointerType === 'mouse' && event.button !== 0) return
  // Другий палець не перезапускає жест: триває той, що почався першим.
  if (activePointerId !== null) return
  // Клік, синтезований попереднім скрол-жестом, міг не відбутися: прапорець
  // не сміє дожити до наступного справжнього кліку користувача.
  swallowNextClick = false
  lastDragDistance = 0
  activePointerId = event.pointerId
  startX = event.clientX
  startY = event.clientY
  startStamp = event.timeStamp
  axis = null
  trackWidth = trackEl.value?.getBoundingClientRect().width ?? 0
}

/*
 * Осьове блокування: перші ~8px жест нічого не рухають — класифікуємо
 * домінантну вісь. Горизонталь — карусель веде слайд і захоплює вказівник
 * (setPointerCapture: палець, що з'їхав за межі компонента на 5px, більше
 * не обриває перетягування pointerleave'ом). Вертикаль — жест цілком
 * віддаємо скролу сторінки.
 */
function onPointerMove(event: PointerEvent) {
  if (activePointerId === null || event.pointerId !== activePointerId) return

  if (axis === null) {
    // Рух уже веде вкладена карусель чи свайп усередині слайда.
    if (swipeClaimed(event)) {
      activePointerId = null
      return
    }
    const judged = dragAxis(event.clientX - startX, event.clientY - startY)
    if (judged === null) return
    axis = judged
    if (axis === 'y') {
      lastDragDistance = Number.NaN // скрол теж може синтезувати клік
      return
    }
    dragging.value = true
    snapped.value = false
    // Вказівник іде за пальцем навіть поза компонентом: без capture палець,
    // що з'їхав на 5px убік, обривав перетягування pointerleave'ом і трек
    // різко смикався назад.
    const section = event.currentTarget as HTMLElement | null
    try {
      section?.setPointerCapture(event.pointerId)
    } catch {
      // Вказівник уже пішов — жест завершиться на pointerup/cancel природно.
    }
  }
  if (axis === 'y') return
  // Екран стеку чи шторка навколо каруселі не їде разом зі слайдом.
  claimSwipe(event)

  const delta = rubberBandDelta(event.clientX - startX, {
    atStart: !looping.value && current.value === 0,
    atEnd: !looping.value && current.value === count.value - 1,
  })
  if (!looping.value) {
    dragOffset.value = delta
    return
  }
  // Сусіди — по обидва боки; єдиний сусід — з того, куди тягнуть. Далі за
  // них стрічки немає, тож і тягнути далі за ширину слайда нікуди.
  windowStart.value = count.value > 2 || delta > 0 ? position.value - 1 : position.value
  reach = { low: position.value, high: position.value }
  const limit = trackWidth || Infinity
  dragOffset.value = Math.max(-limit, Math.min(limit, delta))
}

function endDrag(event: PointerEvent) {
  if (activePointerId === null || event.pointerId !== activePointerId) return
  const wasHorizontal = axis === 'x'
  const dx = event.clientX - startX
  const elapsed = event.timeStamp - startStamp
  activePointerId = null
  axis = null
  dragging.value = false
  dragOffset.value = 0

  if (!wasHorizontal) {
    // Вертикальний жест або рух менший за поріг класифікації — це не свайп:
    // клік після нього має залишитися кліком. Гасимо його лише тоді, коли
    // вертикальний скрол упевнено почався (він синтезує click сам).
    if (Number.isNaN(lastDragDistance)) {
      lastDragDistance = 0
      swallowNextClick = true
    }
    return
  }

  lastDragDistance = Math.abs(dx) >= 8 ? dx : 0
  if (shouldAdvance({ dx, elapsedMs: elapsed, width: trackWidth })) {
    swipeDirection(dx) === 'previous' ? previous() : next()
  }
}

function cancelDrag(event: PointerEvent) {
  if (activePointerId === null || event.pointerId !== activePointerId) return
  activePointerId = null
  axis = null
  dragging.value = false
  dragOffset.value = 0
  lastDragDistance = 0
}

let swallowNextClick = false

/*
 * Клік одразу після перетягування — це закінчення жесту, а не вибір того,
 * що було під пальцем на момент відпускання. Без цього drag на 200px,
 * відпущений над посиланням усередині слайда, відкривав би його.
 */
function onClickCapture(event: MouseEvent) {
  // Enter чи пробіл на кнопці: жесту перед таким кліком не було.
  if (event.detail === 0) return
  if (swallowNextClick) {
    swallowNextClick = false
    event.preventDefault()
    event.stopPropagation()
    return
  }
  if (Math.abs(lastDragDistance) < 8) return
  lastDragDistance = 0
  event.preventDefault()
  event.stopPropagation()
}

/** Картинку й посилання браузер тягне сам — і обриває жест pointercancel'ом. */
function onDragstart(event: DragEvent) {
  if (props.draggable) event.preventDefault()
}

function onVisibilityChange() {
  // Вкладка у фоні — таймер усе одно тікає в більшості браузерів, тож
  // користувач повертався б на слайд, що сам застрибнув у бік. Пауза
  // без «залишити на паузі назавжди»: повернення відновлює автопрокрутку.
  documentPaused.value = document.hidden
}

watch([shouldAutoplay, () => props.interval], syncTimer)
watch([count, () => props.modelValue], () => {
  // Слайди ще вантажаться: обрізати індекс нема чим, а збережений загубився б.
  if (count.value && props.modelValue !== current.value) emit('update:modelValue', current.value)
}, { immediate: true })

/*
 * Слайд із фокусом стає inert, а стрілка на краю — disabled: фокус падав у
 * <body>, де ← і → уже нічого не гортають. Забираємо його на саму карусель
 * до того, як оновиться DOM.
 */
watch([current, previousDisabled, nextDisabled], ([index], [oldIndex]) => {
  const active = document.activeElement
  if (!active) return
  const lost =
    (active === previousEl.value && previousDisabled.value)
    || (active === nextEl.value && nextDisabled.value)
    || (index !== oldIndex && trackEl.value?.contains(active))
  if (lost) sectionEl.value?.focus({ preventScroll: true })
})

onMounted(() => {
  // Не @click.capture: подію, яку вже бачив один обробник Vue, наступний,
  // повішений у ту саму мілісекунду, пропускає. Клік одразу після монтування
  // не доходив би до кнопки споживача в слайді.
  viewportEl.value?.addEventListener('click', onClickCapture, true)
  syncTimer()
  document.addEventListener('visibilitychange', onVisibilityChange)
})
onBeforeUnmount(() => {
  viewportEl.value?.removeEventListener('click', onClickCapture, true)
  clearTimer()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})

defineExpose({
  /** Попередній слайд. На першому без `loop` не робить нічого. */
  previous,
  /** Наступний слайд. На останньому без `loop` не робить нічого. */
  next,
  /** Перехід до слайда за індексом, від нуля. */
  goTo,
  /** Призупиняє автопрокрутку, як і кнопка паузи. */
  pause: () => { autoplayPaused.value = true },
  /** Продовжує автопрокрутку. */
  play: () => { autoplayPaused.value = false },
})
</script>

<template>
  <!--
    w-full min-w-0: карусель — блок на всю ширину батька. У flex-рядку без
    цього її ширину давав max-content слайдів (найдовший абзац у рядок), і
    на 375px вона виходила за край на 38px з кожного боку.
  -->
  <section
    ref="sectionEl"
    role="region"
    :aria-roledescription="uiText('карусель')"
    :aria-label="uiText(ariaLabel)"
    class="relative w-full min-w-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset"
    tabindex="0"
    @keydown="onKeydown"
    @mouseenter="hovering = true"
    @mouseleave="hovering = false"
    @focusin="focused = true"
    @focusout="focused = false"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="endDrag"
    @pointercancel="cancelDrag"
    @pointerleave="cancelDrag"
    @dragstart="onDragstart"
  >
    <!--
      touch-pan-y: горизонтальний рух забирає карусель, вертикальний
      залишається сторінці — разом з осьовим блокуванням у JS жест
      вирішується однаково і в браузері, і в компоненті.
    -->
    <div
      ref="viewportEl"
      :aria-live="shouldAutoplay ? 'off' : 'polite'"
      class="relative isolate touch-pan-y overflow-hidden rounded-overlay"
      :class="dragging ? 'select-none' : ''"
    >
      <div
        ref="trackEl"
        class="flex w-full will-change-transform"
        :class="dragging || snapped ? 'transition-none' : 'transition-transform duration-(--duration-slow) ease-emphasized motion-reduce:transition-none'"
        :style="trackStyle"
        @transitionend.self="settle"
      >
        <div
          v-for="(item, index) in items"
          :key="index"
          class="w-full shrink-0"
          role="group"
          :aria-roledescription="uiText('слайд')"
          :aria-label="uiText('{current} з {total}', { current: index + 1, total: count })"
          :aria-hidden="index === current ? undefined : 'true'"
          :inert="index !== current"
          :style="slideStyle(index)"
        >
          <slot name="slide" :item="item" :index="index" :active="index === current" />
        </div>
      </div>

      <!-- На дотику стрілок немає: свайп із фліком — основний жест, а
           кнопки поверх тексту лиш закривали слайд і конфліктували з
           пальцем. Ховаються за ТИПОМ вказівника, а не шириною: за шириною
           планшет отримував дрібні стрілки без зони дотику, а вузьке вікно
           десктопа — жодних стрілок для миші. Поверх слайда, на вертикальній
           середині: стандарт сучасних каруселей. Кола з напівпрозорим тлом і
           blur читаються на будь-якому наповненні слайда. -->
      <button
        v-if="count > 1"
        ref="previousEl"
        type="button"
        :disabled="previousDisabled"
        :aria-label="uiText('Попередній слайд')"
        class="absolute left-3 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-card/85 text-ink shadow-card backdrop-blur-sm transition-colors hover:bg-card active:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:hidden"
        data-carousel-control
        @click="previous"
      >
        <slot name="previous" :disabled="previousDisabled">
          <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </slot>
      </button>

      <button
        v-if="count > 1"
        ref="nextEl"
        type="button"
        :disabled="nextDisabled"
        :aria-label="uiText('Наступний слайд')"
        class="absolute right-3 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-card/85 text-ink shadow-card backdrop-blur-sm transition-colors hover:bg-card active:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:hidden"
        data-carousel-control
        @click="next"
      >
        <slot name="next" :disabled="nextDisabled">
          <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </slot>
      </button>
    </div>

    <div v-if="count > 1" class="mt-3 flex items-center justify-center gap-1" role="group" :aria-label="uiText('Вибір слайда')">
      <!--
        Індикатор-пігулка: активна розтягується, решта — точки. Видима
        мета 24×24, але на дотику невидима зона 44×44 через ::after
        (стиль нижче) — тим самим патерном, що UiSwitch.
      -->
      <button
        v-for="(_, index) in items"
        :key="index"
        type="button"
        class="ui-carousel-dot group relative flex h-6 w-6 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-carousel-control
        :aria-label="uiText('Перейти до слайда {number}', { number: index + 1 })"
        :aria-current="index === current ? 'true' : undefined"
        @click="goTo(index)"
      >
        <span
          class="block rounded-full transition-[width,background-color] duration-(--duration-base) ease-emphasized"
          :class="index === current ? 'h-2 w-6 bg-accent-solid' : 'h-2 w-2 bg-line-strong group-hover:bg-accent'"
        />
      </button>

      <button
        v-if="autoplay"
        type="button"
        class="pointer-coarse:after:absolute pointer-coarse:after:left-1/2 pointer-coarse:after:top-1/2 pointer-coarse:after:-translate-x-1/2 pointer-coarse:after:-translate-y-1/2 pointer-coarse:after:content-[''] pointer-coarse:after:h-12 pointer-coarse:after:w-12 relative ms-2 flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-carousel-control
        :aria-label="uiText(autoplayPaused ? 'Продовжити автопрокрутку' : 'Призупинити автопрокрутку')"
        @click="toggleAutoplay"
      >
        <svg v-if="autoplayPaused" class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M8 5.5v13l11-6.5z" />
        </svg>
        <svg v-else class="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M9 5v14M15 5v14" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
        </svg>
      </button>
    </div>
  </section>
</template>

<style scoped>
/*
 * Невидима зона натискання 44×44 навколо індикатора.
 *
 * Видима мета — 24×24, бо індикатор стоїть у щільному ряду поруч з
 * сусідніми. Але пальцем у 24px не влучиш, а розтягувати видиму
 * пігулку означає зіпсувати ритм рядка — тож росте зона, не картинка.
 * Той самий патерн, що в UiSwitch.
 */
@media (hover: none) and (pointer: coarse) {
  .ui-carousel-dot::after {
    content: '';
    position: absolute;
    inset: 50% auto auto 50%;
    width: max(100%, 44px);
    height: max(100%, 44px);
    transform: translate(-50%, -50%);
  }
}
</style>