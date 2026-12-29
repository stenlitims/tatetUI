import { onBeforeUnmount, ref } from 'vue'

export interface IndicatorRect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Індикатор активного пункту — один елемент, що КОВЗАЄ між кнопками, а не
 * заливка на кожній окремо. Око бачить переміщення, а не зникнення в одному
 * місці й появу в іншому. Спільний для UiTabs і UiToggleGroup.
 *
 * До `start()` (SSR, перший кадр) `rect` порожній — активний пункт малює
 * себе сам, тож прередерений HTML виглядає так само. Після вимірювання
 * компонент віддає заливку індикатору.
 *
 * @param container Предок кнопок із `position: relative` — від нього
 *   рахуються offsetLeft/offsetTop.
 * @param items Усі кнопки з DOM.
 * @param active Активна кнопка, якщо вона є.
 */
export function useSlidingIndicator(
  container: () => HTMLElement | null,
  items: () => HTMLElement[],
  active: () => HTMLElement | undefined,
) {
  const rect = ref<IndicatorRect | null>(null)
  let observer: ResizeObserver | null = null

  function measure() {
    const button = active()
    if (!button || !container()) {
      rect.value = null
      return
    }
    const next = {
      left: button.offsetLeft,
      top: button.offsetTop,
      width: button.offsetWidth,
      height: button.offsetHeight,
    }
    const current = rect.value
    // Observer дзвонить на кожну кнопку окремо — без порівняння кожен
    // дзвінок давав би зайвий ререндер з тими самими числами.
    if (
      current
      && current.left === next.left
      && current.top === next.top
      && current.width === next.width
      && current.height === next.height
    ) return
    rect.value = next
  }

  /*
   * Спостерігаємо КОЖНУ кнопку, а не лише контейнер: коли пункт ширшає
   * (довантажився веб-шрифт, виріс лічильник), розмір контейнера на всю
   * ширину не змінюється, і індикатор лишався б під старою шириною.
   */
  function observe() {
    const root = container()
    if (!observer || !root) return
    observer.disconnect()
    observer.observe(root)
    for (const item of items()) observer.observe(item)
  }

  /** Викликати з onMounted, коли активний пункт уже остаточний. */
  function start() {
    measure()
    if (typeof ResizeObserver === 'undefined') return
    observer = new ResizeObserver(() => measure())
    observe()
  }

  /** Після зміни активного пункту чи складу кнопок — у nextTick. */
  function refresh() {
    observe()
    measure()
  }

  onBeforeUnmount(() => observer?.disconnect())

  return { rect, start, refresh }
}
