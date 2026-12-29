/**
 * Чиста арифметика перетягування для UiSortableList: без DOM і Vue, тож
 * перевіряється звичайними тестами, а не симуляцією жесту.
 */

export interface SortRect {
  top: number
  height: number
}

/** Нова копія списку з перенесеним елементом. Вихідний масив не змінює. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list]
  if (from < 0 || from >= next.length) return next
  const [item] = next.splice(from, 1)
  next.splice(Math.min(Math.max(to, 0), next.length), 0, item!)
  return next
}

/**
 * Куди стане рядок, зсунутий на `delta`.
 *
 * Порівнюється КРАЙ рядка, що рухається, із серединою сусіда, а не середина
 * із серединою: інакше високий рядок над низькими мусив би проїхати повз
 * них цілком, перш ніж вони поступляться.
 */
export function sortTarget(rects: readonly SortRect[], from: number, delta: number): number {
  const moving = rects[from]
  if (!moving) return from
  const top = moving.top + delta
  const bottom = top + moving.height
  let target = from
  for (let index = from + 1; index < rects.length; index += 1) {
    if (bottom > rects[index]!.top + rects[index]!.height / 2) target = index
  }
  for (let index = from - 1; index >= 0; index -= 1) {
    if (top < rects[index]!.top + rects[index]!.height / 2) target = index
  }
  return target
}

/** Зсув рядка `index`, поки `from` тримають над позицією `to`. */
export function sortShift(index: number, from: number, to: number, size: number): number {
  if (index > from && index <= to) return -size
  if (index < from && index >= to) return size
  return 0
}

/** Рядок не виїжджає за межі списку — інакше він сам подовжував би прокрутку. */
export function clampDelta(rects: readonly SortRect[], from: number, delta: number): number {
  const moving = rects[from]
  const last = rects[rects.length - 1]
  if (!moving || !last) return 0
  const min = rects[0]!.top - moving.top
  const max = last.top + last.height - (moving.top + moving.height)
  return Math.min(Math.max(delta, min), max)
}

/** Швидкість автопрокрутки, px за кадр: 0 поза краєм, `max` на самому краї. */
export function edgeScrollSpeed(
  pointer: number,
  top: number,
  bottom: number,
  edge = 48,
  max = 14,
): number {
  if (pointer < top + edge) return -max * Math.min(1, (top + edge - pointer) / edge)
  if (pointer > bottom - edge) return max * Math.min(1, (pointer - (bottom - edge)) / edge)
  return 0
}

/**
 * Гортаємо, лише доки край списку не з'явиться у вікні: далі рядку їхати
 * нікуди, а сторінка прокручувалася б сама й забирала його з екрана.
 */
export function limitScroll(
  speed: number,
  list: { top: number; bottom: number },
  view: { top: number; bottom: number },
  edge = 48,
): number {
  return speed < 0
    ? Math.min(0, Math.max(speed, list.top - edge - view.top))
    : Math.max(0, Math.min(speed, list.bottom + edge - view.bottom))
}
