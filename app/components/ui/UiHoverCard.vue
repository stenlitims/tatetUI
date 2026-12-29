<script setup lang="ts">
import { uiText } from '~/composables/useUiText'
import { computed, nextTick, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { useLazyTeleport } from '~/composables/useLazyTeleport'
import { focusNextAfter, getTabbable } from '~/composables/useFocusTrap'
import { swallowClicks, useFloatingLayer } from '~/composables/useOverlayStack'
import {
  getOverlayChildZIndex,
  getVisibleViewport,
  listenViewportChanges,
  observePanelSize,
  placeAnchoredPanel,
  viewportMaxWidth,
} from '~/utils/overlayPosition'

const props = withDefaults(
  defineProps<{
    /** Відкрито. Через `v-model`; без нього картка тримає стан сама. */
    modelValue?: boolean
    /** Бажана позиція картки. Не вміщається — перевертається. */
    placement?: 'bottom-start' | 'bottom' | 'bottom-end' | 'top-start' | 'top' | 'top-end' | 'left' | 'right'
    /**
     * Затримка перед показом, мс. Без неї картка блимає при кожному
     * проході курсора повз посилання.
     */
    openDelay?: number
    /**
     * Затримка перед приховуванням, мс. Дає час довести курсор від
     * тригера до самої картки.
     */
    closeDelay?: number
    /** Ширина картки, будь-яка CSS-величина. */
    width?: string
    disabled?: boolean
    /** Доступна назва картки. */
    ariaLabel?: string
  }>(),
  {
    modelValue: undefined,
    placement: 'bottom-start',
    openDelay: 400,
    closeDelay: 250,
    width: '20rem',
    disabled: false,
    ariaLabel: 'Додаткова інформація',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  open: []
  close: []
}>()

defineSlots<{
  /**
   * Тригер (зазвичай посилання). `triggerAttrs` — через `v-bind`: у них
   * наведення, фокус і Tab, що веде у відкриту картку.
   */
  trigger: (props: {
    open: boolean
    triggerAttrs: {
      'aria-expanded': boolean
      'aria-controls': string | undefined
      'aria-describedby': string | undefined
      onMouseenter: (event: MouseEvent) => void
      onMouseleave: () => void
      onFocus: (event: FocusEvent) => void
      onBlur: () => void
      onKeydown: (event: KeyboardEvent) => void
    }
  }) => unknown
  /** Вміст картки. `close` ховає її. */
  default: (props: { close: () => void }) => unknown
}>()

const rootEl = ref<HTMLElement | null>(null)
const triggerEl = ref<HTMLElement | null>(null)
const panelEl = ref<HTMLElement | null>(null)

const innerOpen = shallowRef(false)
const isOpen = computed(() => props.modelValue ?? innerOpen.value)

function setOpen(value: boolean) {
  innerOpen.value = value
  emit('update:modelValue', value)
}

// Teleport — з першим відкриттям, без повторного рендеру після монтування.
const teleportReady = useLazyTeleport(() => isOpen.value, () => setOpen(false))
// Курсор над карткою і фокус у ній — нарізно: за спільного прапорця клік по
// тексту забирав фокус із кнопки, і картка закривалася просто під курсором.
const panelHovered = shallowRef(false)
const panelFocused = shallowRef(false)
const triggerFocused = shallowRef(false)
const position = shallowRef<Record<string, string>>({ top: '0px', left: '0px', zIndex: '1100' })
const panelId = `${useId()}-hover-card`
let openTimer: number | null = null
let stopViewport: (() => void) | null = null
let closeTimer: number | null = null

/*
 * Пасивний шар: Escape і клік «повз» закривають картку, але вона не
 * відбирає `isTopmost` у модалки чи галереї під собою — картка
 * з'являється від простого наведення, і стрілки там мають лишатися
 * робочими.
 */
const layer = useFloatingLayer({
  elements: () => [rootEl.value, triggerEl.value, panelEl.value],
  onEscape: () => close(),
  onPointerDownOutside: () => close(false),
  passive: true,
})

const triggerAttrs = computed(() => ({
  'aria-expanded': isOpen.value,
  'aria-controls': isOpen.value ? panelId : undefined,
  'aria-describedby': isOpen.value ? panelId : undefined,
  onMouseenter: onTriggerMouseenter,
  onMouseleave: scheduleClose,
  onFocus: onTriggerFocus,
  onBlur: onTriggerBlur,
  onKeydown: onTriggerKeydown,
}))

function clearTimers() {
  if (openTimer !== null) window.clearTimeout(openTimer)
  if (closeTimer !== null) window.clearTimeout(closeTimer)
  openTimer = null
  closeTimer = null
}

function findTrigger() {
  return rootEl.value?.querySelector<HTMLElement>('a, button, [tabindex]') ?? null
}

function updatePosition() {
  // Відкрили через `v-model`: на тригер іще не наводили, і без пошуку картка
  // лишалася в лівому верхньому куті вікна.
  const trigger = (triggerEl.value ??= findTrigger())
  if (!trigger || typeof window === 'undefined') return
  const rect = trigger.getBoundingClientRect()
  const viewport = getVisibleViewport()
  const point = placeAnchoredPanel(rect, panelEl.value, viewport, props.placement, {
    fallback: { width: 320, height: 160 },
  })
  position.value = {
    top: `${Math.round(point.top)}px`,
    left: `${Math.round(point.left)}px`,
    maxWidth: viewportMaxWidth(viewport),
    // Вища за місце до краю картка прокручується, а не ховає низ за вікном.
    ...(point.fits ? {} : { maxHeight: `${Math.floor(point.maxHeight)}px`, overflowY: 'auto' }),
    zIndex: String(getOverlayChildZIndex(trigger)),
  }
}

/*
 * Закрита картка не рахує нічого: слухачі прокрутки висять на кожному
 * екземплярі, і без цієї перевірки кожна картка, яку колись навели,
 * змушувала браузер перераховувати розкладку на кожен тік скролу.
 */
function onViewportChange() {
  if (isOpen.value) updatePosition()
}

async function open() {
  if (props.disabled) return
  clearTimers()
  if (!isOpen.value) {
    setOpen(true)
    emit('open')
  }
  await nextTick()
  updatePosition()
  await nextTick()
  updatePosition()
}

/** Натиснули «повз» — фокус іде туди, куди натиснули, а не на тригер. */
let restoreFocus = true

function close(restore = true) {
  clearTimers()
  if (!isOpen.value) return
  restoreFocus = restore
  setOpen(false)
  emit('close')
  // Після подій, а не до них: інакше скидання випередило б перерахунок.
  void nextTick(() => (restoreFocus = true))
}

let returningFocus = false

/** Фокус був у картці, що зникає, — на тригер, і картку це не відкриває знову. */
function returnFocus() {
  // За id, а не за ref: картка вже згасає, і ref порожній.
  if (!restoreFocus || !document.getElementById(panelId)?.contains(document.activeElement)) return
  returningFocus = true
  triggerEl.value?.focus()
  returningFocus = false
}

function scheduleOpen() {
  if (props.disabled) return
  // Курсор повернувся на тригер раніше, ніж картка сховалася, — вона лишається.
  clearTimers()
  if (isOpen.value) return
  openTimer = window.setTimeout(() => void open(), Math.max(0, props.openDelay))
}

function isHeld() {
  return triggerFocused.value || panelHovered.value || panelFocused.value
}

function scheduleClose() {
  if (isHeld()) return
  // Курсор пішов раніше, ніж минула затримка показу, — картка не має
  // з'явитися, коли людина вже проїхала далі. Раніше відкладене відкриття
  // ще й скасовувало відкладене закриття, і картка лишалася висіти назавжди.
  if (openTimer !== null) {
    window.clearTimeout(openTimer)
    openTimer = null
  }
  if (closeTimer !== null) window.clearTimeout(closeTimer)
  closeTimer = window.setTimeout(() => {
    closeTimer = null
    if (!isHeld()) close()
  }, Math.max(0, props.closeDelay))
}

/*
 * Дотик картку НЕ відкриває. Наведення на телефоні немає, а сумісні
 * mouseenter і фокус, які браузер шле слідом за тапом по посиланню,
 * відкривали картку поверх переходу — вона блимала на мить перед новою
 * сторінкою або лишалася висіти, якщо посилання вело в межах сторінки.
 * Вміст картки — додатковий (у тригера є власна дія), тож на дотику його
 * просто немає, як і в нативних прев'ю посилань.
 */
let lastTouchAt = Number.NEGATIVE_INFINITY

function onRootTouchstart(event: TouchEvent) {
  lastTouchAt = event.timeStamp
}

function fromTouch(event: Event) {
  return event.timeStamp - lastTouchAt < 1000
}

/** Фокус від кліку мишею картку не тримає: курсор пішов, а вона лишалася висіти. */
function isKeyboardFocus(event: FocusEvent) {
  return event.target instanceof Element && event.target.matches(':focus-visible')
}

function onTriggerFocus(event: FocusEvent) {
  triggerEl.value = event.currentTarget as HTMLElement
  triggerFocused.value = isKeyboardFocus(event)
  if (triggerFocused.value && !returningFocus && !fromTouch(event)) scheduleOpen()
}

function onTriggerMouseenter(event: MouseEvent) {
  if (fromTouch(event)) return
  triggerEl.value = event.currentTarget as HTMLElement
  scheduleOpen()
}

function onTriggerBlur() {
  triggerFocused.value = false
  scheduleClose()
}

/**
 * Картка телепортована в кінець <body>: без цього Tab із тригера йшов до
 * наступного елемента сторінки, і посилання в картці («Підписатися»)
 * лишалися недосяжними з клавіатури. Фокус у картку не стрибає сам по
 * собі — лише коли людина тисне Tab, інакше прохід Tab'ом по списку
 * посилань застрягав би в кожній картці.
 */
function onTriggerKeydown(event: KeyboardEvent) {
  if (event.key !== 'Tab' || event.shiftKey || !isOpen.value || !panelEl.value) return
  const first = getTabbable(panelEl.value)[0]
  if (!first) return
  event.preventDefault()
  first.focus()
}

function onPanelKeydown(event: KeyboardEvent) {
  const panel = panelEl.value
  if (event.key !== 'Tab' || !panel) return
  const items = getTabbable(panel)
  const active = document.activeElement
  const trigger = triggerEl.value

  if (event.shiftKey) {
    if (items.length && active !== items[0]) return
    event.preventDefault()
    trigger?.focus()
    return
  }

  if (items.length && active !== items[items.length - 1]) return
  // Далі — те, що йде за тригером на сторінці, а не кінець документа.
  event.preventDefault()
  close(false)
  if (trigger && !focusNextAfter(trigger, [panel])) trigger.focus()
}

function onPanelEnter() {
  panelHovered.value = true
  clearTimers()
}

function onPanelLeave() {
  panelHovered.value = false
  scheduleClose()
}

function onPanelFocusin(event: FocusEvent) {
  panelFocused.value = isKeyboardFocus(event)
  if (panelFocused.value) clearTimers()
}

function onPanelFocusout(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && panelEl.value?.contains(event.relatedTarget)) return
  panelFocused.value = false
  scheduleClose()
}

function onRootMouseenter(event: MouseEvent) {
  if (fromTouch(event)) return
  triggerEl.value = findTrigger()
    ?? (event.target instanceof HTMLElement ? event.target : rootEl.value)
  scheduleOpen()
}

async function onOpened() {
  layer.activate()
  await nextTick()
  updatePosition()
}

watch(isOpen, (visible) => {
  if (visible) return void onOpened()
  layer.deactivate()
  // Елемент, що зник під курсором, mouseleave не шле — без скидання наступна
  // картка вважала б, що курсор досі на ній, і не закрилася б.
  panelHovered.value = false
  panelFocused.value = false
})

// `post` — раніше за будь-який nextTick: діалог, відкритий із картки, саме там
// запам'ятовує, куди повернути фокус, і має побачити тригер, а не її кнопку.
watch(isOpen, (visible) => {
  if (!visible) returnFocus()
}, { flush: 'post' })

watch(() => props.disabled, (disabled) => {
  if (disabled) close()
})

// Дані, підвантажені у відкриту картку, інакше йшли б за нижній край вікна.
let stopPanelSize: (() => void) | null = null
watch(panelEl, (panel) => {
  stopPanelSize?.()
  stopPanelSize = panel ? observePanelSize(panel, updatePosition) : null
})

// Слухачі вікна — лише поки картку видно.
watch(isOpen, (visible) => {
  stopViewport?.()
  stopViewport = visible ? listenViewportChanges(onViewportChange) : null
}, { immediate: true })

onMounted(() => {
  if (isOpen.value) void onOpened()
})

// Перехід за посиланням швидший за затримку показу: на сторінці під KeepAlive
// картка відкрилася б уже після неї й зустріла б на поверненні.
onDeactivated(clearTimers)

onBeforeUnmount(() => {
  clearTimers()
  stopViewport?.()
  stopPanelSize?.()
})

defineExpose({
  /** Показує картку одразу, без затримки. */
  open,
  /** Ховає картку. `close(false)` не повертає фокус на тригер. */
  close,
})
</script>

<template>
  <span ref="rootEl" class="contents" @mouseenter="onRootMouseenter" @touchstart.passive="onRootTouchstart">
    <slot name="trigger" :open="isOpen" :trigger-attrs="triggerAttrs" />
  </span>

  <Teleport to="body" :disabled="!teleportReady">
    <Transition
      enter-active-class="transition duration-(--duration-base) ease-out"
      enter-from-class="translate-y-1 scale-[0.98] opacity-0"
      leave-active-class="transition duration-(--duration-fast) ease-in"
      leave-to-class="translate-y-1 scale-[0.98] opacity-0"
      @before-leave="swallowClicks"
    >
      <div
        v-if="isOpen"
        :id="panelId"
        ref="panelEl"
        role="dialog"
        :aria-label="uiText(ariaLabel)"
        class="fixed rounded-overlay border border-line bg-dropdown p-4 text-ink shadow-overlay"
        :class="placement.startsWith('top') ? 'origin-bottom' : 'origin-top'"
        :style="{ ...position, width }"
        @mouseenter="onPanelEnter"
        @mouseleave="onPanelLeave"
        @focusin="onPanelFocusin"
        @focusout="onPanelFocusout"
        @keydown="onPanelKeydown"
      >
        <slot :close="() => close()" />
      </div>
    </Transition>
  </Teleport>
</template>
