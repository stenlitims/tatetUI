<script setup lang="ts">
import { onMounted, onUpdated, ref } from 'vue'

/**
 * Панель інструментів за WAI-ARIA APG: одна зупинка Tab на весь ряд, далі
 * стрілки, Home і End. Двадцять кнопок підряд інакше стояли б між назвою
 * матеріалу й самим текстом двадцятьма натисками Tab.
 *
 * `tabindex` ставиться прямо в DOM, а не через provide/inject: кнопки лежать
 * усередині слотів UiMenu й UiPopover, і реєстрація з порядком монтування
 * розійшлася б із порядком на екрані, щойно зміниться режим.
 */
defineProps<{
  /** Доступна назва панелі. */
  label: string
}>()

defineSlots<{
  /** Кнопки. Усі `<button>` усередині стають одним маршрутом стрілок. */
  default?: () => unknown
}>()

const root = ref<HTMLElement | null>(null)
let current: HTMLElement | undefined

const getButtons = () => Array.from(root.value?.querySelectorAll<HTMLElement>('button') ?? [])
/** Кнопці, якій на телефоні забракло місця, фокус не дати: стрілка на ній застрягала б. */
const isVisible = (button: HTMLElement) => button.getClientRects().length > 0

function sync() {
  const buttons = getButtons()
  if (!current || !buttons.includes(current) || !isVisible(current)) current = buttons[0]
  for (const button of buttons) {
    const index = button === current ? 0 : -1
    if (button.getAttribute('tabindex') !== String(index)) button.tabIndex = index
  }
}

onMounted(sync)
onUpdated(sync)

function onFocusIn(event: FocusEvent) {
  current = (event.target as Element).closest('button') ?? current
  sync()
}

function onKeydown(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  const buttons = getButtons().filter(isVisible)
  const index = buttons.indexOf((event.target as Element).closest('button')!)
  if (index < 0) return
  const next = {
    ArrowRight: (index + 1) % buttons.length,
    ArrowLeft: (index - 1 + buttons.length) % buttons.length,
    Home: 0,
    End: buttons.length - 1,
  }[event.key]
  if (next === undefined) return
  event.preventDefault()
  buttons[next]?.focus()
}

defineExpose({
  /** Фокус на кнопку, де він стояв востаннє. */
  focus: () => current?.focus(),
  /** На телефоні десктопний ряд прихований, і навпаки. */
  isShown: () => !!root.value && getComputedStyle(root.value).display !== 'none',
})
</script>

<template>
  <div ref="root" role="toolbar" :aria-label="label" @focusin="onFocusIn" @keydown="onKeydown">
    <slot />
  </div>
</template>
