import { nextTick } from 'vue'

/**
 * UiMenu і UiPopover, закриваючись на Escape, повертають фокус на свою
 * кнопку, і з клавіатури це правильно: звідти панель і відкрили. Але мишею
 * чи Mod+K її відкривають просто з тексту — і там людина чекає побачити
 * курсор, а не рамку навколо кнопки.
 *
 * Тому запам'ятовуємо, де стояв фокус перед відкриттям, і за потреби
 * передаємо його з кнопки далі, у текст. Клік деінде не чіпаємо: фокус уже
 * там, куди людина натиснула.
 */
export function useReturnToText(root: () => HTMLElement | null | undefined, focusText: () => void) {
  let openedFromButton = false
  const isOnButton = () => !!document.activeElement && document.activeElement === root()?.querySelector('button')

  return function onToggle(open: boolean): void {
    if (open) openedFromButton = isOnButton()
    else void nextTick(() => {
      if (!openedFromButton && isOnButton()) focusText()
    })
  }
}
