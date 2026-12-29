/**
 * Чи справді курсор зрушив — для підсвітки рядка під ним у списках, де
 * активний пункт водять і стрілками.
 *
 * `mouseenter` для цього не годиться: браузер шле його й нерухомому курсору,
 * коли список з'явився під ним або прокрутився стрілками. Підсвітка стрибала
 * на рядок під мишею, і Enter обирав не той пункт. WebKit на прокрутці шле ще
 * й `pointermove` з тими самими координатами, тож звіряємо координати, а не
 * довіряємо самій події.
 *
 * Перша подія в новому списку лише запам'ятовує місце: панель щойно
 * відкрилася під курсором, і рядка ще ніхто не обирав.
 *
 * ```ts
 * const pointerMoved = createPointerMoved()
 * // <li @pointermove="pointerMoved($event) && highlight(index)">
 * ```
 */
export function createPointerMoved(): (event: PointerEvent) => boolean {
  let list: ParentNode | null = null
  let last = ''
  return (event) => {
    const parent = event.currentTarget instanceof Element ? event.currentTarget.parentNode : null
    const point = `${event.clientX},${event.clientY}`
    const moved = parent === list && point !== last
    list = parent
    last = point
    return moved
  }
}
