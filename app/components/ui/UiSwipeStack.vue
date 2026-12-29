<script setup lang="ts">
import { nextTick, ref, toRef, watch } from 'vue'
import { useSwipeStack } from '~/composables/useSwipeStack'

const props = withDefaults(
  defineProps<{
    /** Верхній екран відкрито: він в'їжджає справа поверх нижнього. */
    open?: boolean
    /**
     * Свайп праворуч з будь-якого місця верхнього екрана повертає назад.
     * Вимкніть для екрана, що сам обробляє горизонтальні жести (полотно,
     * карта) — з таких елементів жест і так не починається.
     */
    swipe?: boolean
    /** На скільки (% ширини) нижній екран відступає під верхній. */
    parallax?: number
    /** Класи нижнього екрана — тло й розкладка вмісту. */
    baseClass?: string
    /** Класи верхнього екрана — тло й розкладка вмісту. */
    pageClass?: string
  }>(),
  { open: false, swipe: true, parallax: 28, baseClass: 'bg-card', pageClass: 'bg-card' },
)

const emit = defineEmits<{
  back: []
}>()

defineSlots<{
  /**
   * Нижній екран — корінь стеку (список). Лишається змонтованим під
   * верхнім: повернення миттєве, прокрутка й пошук на місці.
   */
  base?: () => unknown
  /** Верхній екран (деталі). Рендериться, поки `open`. */
  page?: () => unknown
}>()

const baseEl = ref<HTMLElement | null>(null)
const pageEl = ref<HTMLElement | null>(null)
const stack = useSwipeStack({
  open: toRef(props, 'open'),
  pageEl,
  canStart: () => props.swipe,
  back: () => emit('back'),
  parallax: props.parallax,
})

/** tabindex — лише на час фокуса: інакше клік по тексту забирав би фокус в області прокрутки. */
function focusScreen(el: HTMLElement | null) {
  if (!el) return
  el.tabIndex = -1
  el.addEventListener('blur', () => el.removeAttribute('tabindex'), { once: true })
  el.focus({ preventScroll: true })
}

/*
 * Нижній екран під верхнім — inert, а верхній після закриття зникає: обидва
 * рази фокус падав у <body>, і клавіатура зі скрінрідером починали сторінку
 * спочатку. Переносимо лише втрачений фокус: поле, яке верхній екран
 * сфокусував сам, лишається. На поле пошуку не повертаємося — на телефоні
 * разом із ним вискочила б клавіатура.
 */
let opener: Element | null = null
watch(
  () => props.open,
  async (open) => {
    const leaving = open ? baseEl.value : pageEl.value
    const active = document.activeElement
    if (!leaving?.contains(active)) {
      if (open) opener = null
      return
    }
    if (open) opener = active
    await nextTick()
    const now = document.activeElement
    if (now && now !== document.body && !leaving.contains(now)) return
    if (open) return focusScreen(pageEl.value)
    if (opener instanceof HTMLElement && opener.isConnected && !opener.matches('input, textarea, [contenteditable="true"]')) {
      opener.focus({ preventScroll: true })
    } else focusScreen(baseEl.value)
  },
)

defineExpose({
  /** Скинути стан жесту — наприклад, коли батько закрив екран сам. */
  reset: stack.reset,
})
</script>

<template>
  <div class="relative overflow-clip">
    <!-- inert: поки зверху інший екран, до нижнього не дістають ні Tab, ні скрінрідер. -->
    <div
      ref="baseEl"
      class="absolute inset-0 flex flex-col outline-none"
      :class="[baseClass, stack.underHidden.value ? 'invisible' : '']"
      :style="stack.underStyle.value"
      :inert="open"
    >
      <slot name="base" />
      <div class="absolute inset-0" :style="stack.dimStyle.value" aria-hidden="true" />
    </div>

    <Transition v-bind="stack.transition">
      <div
        v-if="open"
        ref="pageEl"
        data-swipe-stack-page
        class="absolute inset-0 flex flex-col outline-none"
        :class="pageClass"
        :style="stack.pageStyle.value"
      >
        <slot name="page" />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
/*
 * Свайп «назад» починається й над областями прокрутки. Кожна з них знову
 * вмикає панорамування для своїх дітей, тож pan-y з екрана до них не
 * доходить — інакше браузер забирав би горизонтальний рух собі.
 * Горизонтальні (код, вкладки) не зачіпаємо: там палець прокручує вбік.
 */
[data-swipe-stack-page] :deep(.overflow-y-auto) {
  touch-action: pan-y pinch-zoom;
}
</style>
