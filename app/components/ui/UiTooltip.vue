<script setup lang="ts">
import {
  nextTick,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  ref,
  useId,
  watch,
} from 'vue'
import { useLazyTeleport } from '~/composables/useLazyTeleport'
import { useFloatingLayer } from '~/composables/useOverlayStack'
import { computeTooltipPosition } from '~/utils/tooltip'
import { getOverlayChildZIndex, observePanelSize } from '~/utils/overlayPosition'

const props = withDefaults(
  defineProps<{
    /**
     * Текст підказки. Для складнішого вмісту є слот `content`. Без тексту й
     * без слота підказка не з'являється.
     */
    content?: string
    /** Звідки з'являється підказка відносно тригера. */
    placement?: 'top' | 'bottom' | 'left' | 'right'
    /** Затримка показу при наведенні, мс. Фокус із клавіатури показує одразу. */
    delay?: number
    /**
     * Скільки чекати, перш ніж сховати підказку, коли курсор пішов із
     * тригера, мс. Цього вистачає, щоб перевести курсор на саму підказку й
     * дочитати її.
     */
    closeDelay?: number
    disabled?: boolean
  }>(),
  { content: undefined, placement: 'top', delay: 200, closeDelay: 100, disabled: false },
)

const slots = defineSlots<{
  /**
   * Тригер. Отримує `describedBy` — ПРОКИНЬТЕ його на інтерактивний
   * елемент усередині, інакше скрінрідер не зв'яже підказку з елементом.
   */
  default: (props: { describedBy: string | undefined }) => unknown
  /** Багатий вміст замість `content`. */
  content?: () => unknown
}>()

const ORIGIN: Record<NonNullable<typeof props.placement>, string> = {
  top: 'origin-bottom',
  bottom: 'origin-top',
  left: 'origin-right',
  right: 'origin-left',
}

const wrapperEl = ref<HTMLElement | null>(null)
const tooltipEl = ref<HTMLElement | null>(null)
const visible = ref(false)
const style = ref<Record<string, string>>({})

const tooltipId = `${useId()}-tooltip`
const describedBy = ref<string | undefined>(undefined)
// Teleport — з першим відкриттям, без повторного рендеру після монтування.
const teleportReady = useLazyTeleport(() => visible.value, () => hide())

let showTimer: ReturnType<typeof setTimeout> | undefined
let hideTimer: ReturnType<typeof setTimeout> | undefined
let overTrigger = false
let overTooltip = false
/** Фокус із клавіатури всередині тригера: поки він там, підказка не ховається. */
let keyboardFocus = false

/*
 * Пасивний шар: Escape спершу ховає підказку і далі не йде — раніше той
 * самий натиск закривав ще й модалку під нею разом із формою. Водночас
 * `isTopmost` оверлея під підказкою не змінюється: стрілки в галереї
 * гортають, поки над кнопкою висить підказка.
 */
const layer = useFloatingLayer({
  elements: () => [wrapperEl.value, tooltipEl.value],
  onEscape: () => hide(),
  onPointerDownOutside: () => hide(),
  passive: true,
})

/** Без тексту показувати нічого: лишалася порожня темна пляма біля тригера. */
function isInactive() {
  return props.disabled || (!props.content && !slots.content)
}

function clearTimers() {
  if (showTimer) clearTimeout(showTimer)
  if (hideTimer) clearTimeout(hideTimer)
  showTimer = undefined
  hideTimer = undefined
}

function show() {
  clearTimers()
  if (isInactive()) return
  if (!visible.value) {
    visible.value = true
    layer.activate()
  }
  // describedBy — у тому ж такті, що й показ: скрінрідер читає опис одразу
  // після події фокуса, і атрибут, що з'явився пізніше, вже не оголосить.
  describedBy.value = tooltipId
  void nextTick(updatePosition)
}

function hide() {
  clearTimers()
  overTooltip = false
  keyboardFocus = false
  describedBy.value = undefined
  if (!visible.value) return
  visible.value = false
  layer.deactivate()
}

/*
 * Дотик. Наведення на телефоні немає, але браузер після тапу шле сумісні
 * mouseenter — і підказка з'являлася через 200 мс ПІСЛЯ натискання та
 * лишалася висіти, поки не торкнешся чогось іншого. Тому наведення
 * слухаємо через pointer-події й дотик із них відкидаємо, а для дотику є
 * власний жест, як на Android: довге натискання показує підказку, відпускання
 * ховає її через паузу на дочитування. Клік, що йде слідом за довгим
 * натисканням, гаситься: людина хотіла прочитати, а не натиснути.
 */
const LONG_PRESS_MS = 500
const TOUCH_LINGER_MS = 1500
let longPressTimer: ReturnType<typeof setTimeout> | undefined
let lingerTimer: ReturnType<typeof setTimeout> | undefined
let shownByTouch = false

function clearTouchTimers() {
  if (longPressTimer) clearTimeout(longPressTimer)
  if (lingerTimer) clearTimeout(lingerTimer)
  longPressTimer = undefined
  lingerTimer = undefined
}

function onPointerEnter(event: PointerEvent) {
  if (event.pointerType !== 'touch') onTriggerEnter()
}

function onPointerLeave(event: PointerEvent) {
  if (event.pointerType !== 'touch') onTriggerLeave()
}

function onTouchEnd() {
  if (longPressTimer) {
    clearTimeout(longPressTimer)
    longPressTimer = undefined
  }
  if (!shownByTouch) return
  if (lingerTimer) clearTimeout(lingerTimer)
  lingerTimer = setTimeout(() => {
    lingerTimer = undefined
    shownByTouch = false
    hide()
  }, TOUCH_LINGER_MS)
}

function onClickCapture(event: MouseEvent) {
  if (!shownByTouch) return
  event.preventDefault()
  event.stopPropagation()
}

function onContextMenu(event: MouseEvent) {
  // Android на довгому натисканні шле contextmenu — системне меню виділення
  // тексту поверх підказки ні до чого.
  if (shownByTouch || longPressTimer) event.preventDefault()
}

function onTriggerEnter() {
  overTrigger = true
  if (hideTimer) {
    clearTimeout(hideTimer)
    hideTimer = undefined
  }
  if (isInactive() || visible.value || showTimer) return
  showTimer = setTimeout(show, props.delay)
}

function onTriggerLeave() {
  overTrigger = false
  scheduleHide()
}

/**
 * Не ховаємо одразу: між тригером і підказкою є зазор, і курсор, що йде на
 * неї, на мить не над жодним із них. Без паузи підказку неможливо навести,
 * а WCAG 1.4.13 вимагає, щоб її можна було навести й дочитати.
 */
function scheduleHide() {
  if (showTimer) {
    clearTimeout(showTimer)
    showTimer = undefined
  }
  if (!visible.value || keyboardFocus || hideTimer) return
  hideTimer = setTimeout(() => {
    hideTimer = undefined
    if (!overTrigger && !overTooltip && !keyboardFocus) hide()
  }, props.closeDelay)
}

function onTooltipEnter() {
  overTooltip = true
  if (hideTimer) {
    clearTimeout(hideTimer)
    hideTimer = undefined
  }
}

function onTooltipLeave() {
  overTooltip = false
  scheduleHide()
}

/**
 * Фокус із клавіатури показує підказку ОДРАЗУ, без затримки наведення:
 * інакше скрінрідер встигав оголосити кнопку раніше, ніж з'являвся її опис.
 * Фокус від кліку мишею (не :focus-visible) нічого не показує — підказка
 * вистрибувала б на кожне натискання.
 */
function onFocusIn(event: FocusEvent) {
  if (isInactive()) return
  const target = event.target
  if (!(target instanceof Element)) return
  let fromKeyboard = true
  try {
    fromKeyboard = target.matches(':focus-visible')
  } catch {
    // Браузер без :focus-visible — показуємо, як і раніше, на будь-який фокус.
  }
  if (!fromKeyboard) return
  keyboardFocus = true
  show()
}

function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget
  if (next instanceof Node && wrapperEl.value?.contains(next)) return
  keyboardFocus = false
  if (!overTrigger && !overTooltip) hide()
}

/** Натискання ховає підказку: людина вже діє, підказка лише заступає результат. */
function onPointerDown(event: PointerEvent) {
  clearTouchTimers()
  shownByTouch = false
  hide()
  if (event.pointerType !== 'touch' || isInactive()) return
  longPressTimer = setTimeout(() => {
    longPressTimer = undefined
    shownByTouch = true
    show()
  }, LONG_PRESS_MS)
}

function updatePosition() {
  const anchor = wrapperEl.value
  if (!anchor) return
  const rect = anchor.getBoundingClientRect()
  const w = tooltipEl.value?.offsetWidth ?? 120
  const h = tooltipEl.value?.offsetHeight ?? 30

  // Фліп по обох осях і притискання до країв — в utils/tooltip: чиста
  // функція, щоб поведінку перевіряв тест, а не рендер.
  const { top, left } = computeTooltipPosition(
    rect,
    { width: w, height: h },
    { innerWidth: window.innerWidth, innerHeight: window.innerHeight },
    props.placement,
  )

  style.value = {
    top: `${top}px`,
    left: `${left}px`,
    zIndex: String(getOverlayChildZIndex(anchor)),
  }
}

function onScrollOrResize() {
  if (visible.value) updatePosition()
}

// Панель у body — слухаємо вікно, а не корінь. Лише поки підказку видно:
// підказки на кожній кнопці інакше ловили б кожну подію прокрутки сторінки.
function listenWindow(on: boolean) {
  if (typeof window === 'undefined') return
  const method = on ? 'addEventListener' : 'removeEventListener'
  window[method]('scroll', onScrollOrResize, { passive: true, capture: true })
  window[method]('resize', onScrollOrResize, { passive: true })
}
watch(visible, listenWindow)

watch(isInactive, (inactive) => {
  if (inactive) hide()
})

// Перерахунок, коли панель нарешті має реальні габарити — і коли текст
// змінився вже показаним («Скопійовано»): підказка росла на власний тригер.
let stopPanelSize: (() => void) | null = null
watch(tooltipEl, (el) => {
  stopPanelSize?.()
  stopPanelSize = el ? observePanelSize(el, updatePosition) : null
  if (el) void nextTick(updatePosition)
})

// Не @click.capture: подію, яку вже бачив один обробник Vue, наступний,
// повішений у ту саму мілісекунду, пропускає. Клік одразу після монтування
// не доходив би до кнопки споживача.
onMounted(() => wrapperEl.value?.addEventListener('click', onClickCapture, true))

// Клік по посиланню раніше за затримку показу: на сторінці під KeepAlive
// підказка з'явилася б уже після переходу.
onDeactivated(() => {
  clearTouchTimers()
  clearTimers()
})

onBeforeUnmount(() => {
  wrapperEl.value?.removeEventListener('click', onClickCapture, true)
  clearTouchTimers()
  hide()
  listenWindow(false)
  stopPanelSize?.()
})
</script>

<template>
  <!-- -webkit-touch-callout: інакше iOS на довгому натисканні показує
       власну виноску поверх підказки. -->
  <span
    ref="wrapperEl"
    class="inline-flex [-webkit-touch-callout:none]"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
    @focusin="onFocusIn"
    @focusout="onFocusOut"
    @pointerdown="onPointerDown"
    @pointerup="onTouchEnd"
    @pointercancel="onTouchEnd"
    @contextmenu="onContextMenu"
  >
    <slot :described-by="describedBy" />

    <Teleport to="body" :disabled="!teleportReady">
      <!-- Підказка «виростає» з боку тригера: origin залежить від placement,
           інакше масштабування від центру виглядає як спалах на місці. -->
      <Transition
        enter-active-class="transition duration-(--duration-base) ease-out"
        enter-from-class="scale-95 opacity-0"
        enter-to-class="scale-100 opacity-100"
        leave-active-class="transition duration-(--duration-fast) ease-in"
        leave-from-class="scale-100 opacity-100"
        leave-to-class="scale-95 opacity-0"
      >
        <div
          v-if="visible"
          :id="tooltipId"
          ref="tooltipEl"
          role="tooltip"
          class="fixed w-max max-w-64 rounded-control bg-ink px-2.5 py-1.5 text-xs leading-snug wrap-anywhere text-main shadow-overlay forced-colors:border"
          :class="ORIGIN[placement]"
          :style="style"
          @mouseenter="onTooltipEnter"
          @mouseleave="onTooltipLeave"
        >
          <slot name="content">{{ content }}</slot>
        </div>
      </Transition>
    </Teleport>
  </span>
</template>
