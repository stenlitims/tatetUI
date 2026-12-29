<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'
import UiButton from './UiButton.vue'
import { useReducedMotion } from '~/composables/useReducedMotion'
import { uiText } from '~/composables/useUiText'

const props = withDefaults(
  defineProps<{
    /**
     * Відповідь надходить частинами. Поки `true`, скрінрідер мовчить, а по
     * завершенні чує відповідь цілою — інакше він читав би її по слову,
     * щоразу перебиваючи сам себе.
     */
    busy?: boolean
    /** Доступна назва стрічки. */
    ariaLabel?: string
    /**
     * На якій відстані від краю, px, стрічка ще вважається «внизу» — а для
     * події `reachStart` уже «на початку».
     */
    threshold?: number
  }>(),
  { ariaLabel: 'Повідомлення', threshold: 48 },
)

const emit = defineEmits<{
  /** Догорнули до початку: час довантажити старіші повідомлення. */
  reachStart: []
}>()

defineSlots<{
  /** Повідомлення від старого до нового. */
  default?: () => unknown
}>()

const scrollEl = ref<HTMLElement | null>(null)
const contentEl = ref<HTMLElement | null>(null)
const pinned = ref(true)
const hasNew = ref(false)
const reducedMotion = useReducedMotion()

let lastTop = 0
let contentHeight = 0
let startReported = false
let observer: ResizeObserver | null = null

const firstMessage = () => contentEl.value?.querySelector('[data-chat-content]') ?? contentEl.value?.firstElementChild

/*
 * За крайніми повідомленнями видно, з якого боку виросла стрічка:
 * довантажена вгорі історія чи картинка посередині — не «Нові повідомлення».
 */
function readEdges() {
  const messages = contentEl.value?.querySelectorAll('[data-chat-content]')
  const last = messages?.[messages.length - 1] ?? contentEl.value?.lastElementChild
  return { first: firstMessage(), last, lastHeight: last?.clientHeight ?? 0 }
}
let edges: ReturnType<typeof readEdges> = { first: undefined, last: undefined, lastHeight: 0 }

function scrollToBottom(behavior: ScrollBehavior = 'instant') {
  const node = scrollEl.value
  if (!node) return
  pinned.value = true
  hasNew.value = false
  node.scrollTo({ top: node.scrollHeight, behavior })
  // Не чекаємо на подію scroll: якщо людина рушить угору раніше за неї,
  // onScroll порівняв би нове місце зі старим lastTop і руху не помітив би.
  if (behavior === 'instant') lastTop = node.scrollTop
}

/*
 * «Прилипання» знімає лише рух УГОРУ, а не відстань до низу. За самою
 * відстанню стрічка або відлипала б сама (відповідь виросла на абзац між
 * прокруткою та подією scroll), або смикала б людину назад, поки та
 * намагається відгорнути перші 48px.
 */
function onScroll() {
  const node = scrollEl.value
  if (!node) return
  const top = node.scrollTop
  const distance = node.scrollHeight - node.clientHeight - top
  if (distance <= 1) pinned.value = true
  else if (top < lastTop) pinned.value = false
  else if (top > lastTop && distance <= props.threshold) pinned.value = true
  if (pinned.value) hasNew.value = false
  // Один раз на підхід: поки історія їде, кожен дрібний рух просив би її ще.
  // Рахуємо від першого повідомлення, а не від scrollTop: індикатор
  // завантаження над ним теж зсуває прокрутку, і подія йшла б двічі.
  const above = node.getBoundingClientRect().top - (firstMessage()?.getBoundingClientRect().top ?? 0)
  if (above > props.threshold) startReported = false
  else if (top < lastTop && distance > 1 && !startReported) {
    startReported = true
    emit('reachStart')
  }
  lastTop = top
}

/** Виросла стрічка чи змінилося вікно (клавіатура на телефоні). */
function onResize() {
  const node = scrollEl.value
  // Стрічку сховали (v-show, вкладка): розміри нульові, рівняти нема з чим.
  if (!node?.clientHeight) return
  const height = contentEl.value?.offsetHeight ?? 0
  const now = readEdges()
  const prepended = now.first !== edges.first && !!edges.first?.isConnected
  if (now.first !== edges.first) startReported = false
  // Прокручувати нічого (розмову очистили) — це теж «внизу».
  if (pinned.value || node.scrollHeight - node.clientHeight <= 1) scrollToBottom()
  else {
    if (now.last !== edges.last || now.lastHeight > edges.lastHeight) hasNew.value = true
    // Історія лягла над тим, що читають. Від стрибка береже сам браузер, але
    // не на самому початку стрічки, а старіші Safari — ніде.
    const anchored = lastTop > 0 && globalThis.CSS?.supports?.('overflow-anchor', 'auto')
    if (prepended && !anchored && node.scrollTop === lastTop) lastTop = node.scrollTop += height - contentHeight
  }
  contentHeight = height
  edges = now
}

/*
 * Старіші повідомлення, довантажені вгорі, — не новини. Без паузи скрінрідер
 * зачитав би всю сторінку історії поверх того, що людина саме читає.
 * onUpdated — ще до того, як браузер розповість про зміну: він дивиться на
 * aria-live у мить оголошення, а не вставлення.
 */
const historyArrived = ref(false)
let historyTimer: ReturnType<typeof setTimeout> | undefined
let oldest: Element | null | undefined

onUpdated(() => {
  const first = firstMessage()
  if (first === oldest) return
  const prepended = !!oldest?.isConnected
  oldest = first
  if (!prepended) return
  historyArrived.value = true
  clearTimeout(historyTimer)
  historyTimer = setTimeout(() => (historyArrived.value = false), 1000)
})

onMounted(() => {
  contentHeight = contentEl.value?.offsetHeight ?? 0
  edges = readEdges()
  oldest = edges.first
  scrollToBottom()
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(onResize)
  observer.observe(scrollEl.value!)
  observer.observe(contentEl.value!)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  clearTimeout(historyTimer)
})

function onJump() {
  // Кнопка зараз зникне разом із фокусом — віддаємо його самій стрічці.
  scrollEl.value?.focus({ preventScroll: true })
  // Явний 'smooth' не зважає на prefers-reduced-motion — перевіряємо самі.
  scrollToBottom(reducedMotion.value ? 'instant' : 'smooth')
}

/* ------------------------------------------------------------------ */
/*  Оголошення                                                        */
/* ------------------------------------------------------------------ */

/*
 * Окремий завжди змонтований регіон. Текст, що надійшов, поки на стрічці
 * стояв aria-live="off", вона сама вже не оголосить: скрінрідер зачитує
 * зміни в момент, коли вони стаються, а не накопичені.
 */
const announcement = ref('')

watch(
  () => props.busy,
  async (busy) => {
    if (busy) {
      announcement.value = uiText('Відповідь готується')
      return
    }
    await nextTick()
    const { last } = readEdges()
    // Зупинили до першого слова: останнім стоїть власне запитання людини.
    const own = last?.getAttribute('data-chat-content') === 'user'
    announcement.value = own ? '' : (last?.textContent?.trim() ?? '')
  },
)

defineExpose({
  /** Прокручує до останнього повідомлення. Викликайте, коли людина надіслала своє. */
  scrollToBottom,
})
</script>

<template>
  <div class="relative flex min-h-0 flex-col">
    <!-- tabindex="0": без нього довгу стрічку без посилань і кнопок не
         прогорнути з клавіатури. -->
    <div
      ref="scrollEl"
      role="log"
      tabindex="0"
      :aria-label="uiText(ariaLabel)"
      :aria-live="busy || historyArrived ? 'off' : 'polite'"
      class="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      @scroll.passive="onScroll"
    >
      <div ref="contentEl" class="flex flex-col gap-5 p-4">
        <slot />
      </div>
    </div>

    <!-- pointer-events-none на смузі: клацати крізь неї по повідомленнях. -->
    <div class="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
      <Transition
        enter-active-class="transition duration-(--duration-base) ease-out"
        enter-from-class="translate-y-2 opacity-0"
        leave-active-class="transition duration-(--duration-fast) ease-in"
        leave-to-class="translate-y-2 opacity-0"
      >
        <span v-if="!pinned" class="pointer-events-auto rounded-control shadow-raised">
          <UiButton variant="outline" size="sm" @click="onJump">
            <template #leading>
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 5v14m-6-6 6 6 6-6" />
              </svg>
            </template>
            {{ hasNew ? uiText('Нові повідомлення') : uiText('Донизу') }}
          </UiButton>
        </span>
      </Transition>
    </div>

    <p class="sr-only" role="status">{{ announcement }}</p>
  </div>
</template>
