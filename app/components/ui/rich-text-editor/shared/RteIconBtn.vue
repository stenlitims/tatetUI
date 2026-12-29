<script setup lang="ts">
import { computed } from 'vue'
import { touchTargetClass } from '~/utils/uiFieldStyles'
import RteIcon from './RteIcon.vue'
import type { RteIconName } from './icons'

/**
 * Кнопка тулбара.
 *
 * Стилі — утилітами Tailwind, а не власним класом `.rte-btn`, як в
 * оригіналі. Причина не стилістична: у SFC-блоці `<style>` правило
 * `color: var(--ink-muted)` переставало реагувати на зміну теми — колір
 * застигав на тому значенні, що діяло при першому обчисленні, тоді як
 * утиліта `text-muted` на тому самому елементі перемикалася коректно.
 *
 * `mousedown.prevent`: натискання мишею не забирає фокус із тексту. Інакше
 * виділення на мить гасло б, а на планшеті ще й ховалася б клавіатура.
 *
 * Недоступна кнопка — `aria-disabled`, а не `disabled`: «Скасувати», що
 * вимкнулося під фокусом, скидало б його на початок сторінки. Справжній
 * `disabled` приходить від `<fieldset>` усієї панелі, і тоді її пригашує
 * сама панель: дві прозорості одна на одній робили б ряд плямистим.
 */
const props = withDefaults(
  defineProps<{
    icon: RteIconName
    /** Підпис для скрінрідера і нативної підказки. Обов'язковий. */
    title: string
    /** Стан під курсором. Без значення кнопка — разова дія, а не перемикач. */
    active?: boolean
    disabled?: boolean
    /**
     * Шеврон: кнопка відкриває панель. `false` — кнопка тієї ж ширини, але без
     * нього: ряд не зсувається, коли вона стає меню.
     */
    caret?: boolean
    /** Колір смужки під іконкою: поточний колір тексту чи маркера. */
    barColor?: string | null
    /** `bar` — щільний ряд десктопа, `row` — ряд на телефоні, `sheet` — шторка. */
    size?: 'bar' | 'row' | 'sheet'
  }>(),
  { active: undefined, disabled: false, caret: undefined, barColor: null, size: 'bar' },
)

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()

defineSlots<Record<string, never>>()

/*
 * Пальцю — справжній розмір, а не невидима зона: кнопки ряду стоять впритул,
 * і зона 45×45 накривала б сусідню. На телефоні в ряду лише три кнопки з
 * проміжком, тож там зони сходяться рівно краями.
 */
const SIZES = {
  bar: 'h-8 min-w-8 pointer-coarse:h-12 pointer-coarse:min-w-12',
  row: `h-10 min-w-10 ${touchTargetClass}`,
  sheet: 'h-12 min-w-12 border',
} as const

const tone = computed(() => {
  const sheet = props.size === 'sheet'
  if (props.active) return sheet ? 'border-accent-solid bg-primary-50 text-accent' : 'bg-hover text-accent'
  return [
    sheet ? 'border-line text-ink' : 'text-muted',
    'enabled:not-aria-disabled:hover:bg-hover enabled:not-aria-disabled:hover:text-ink enabled:not-aria-disabled:active:bg-hover aria-expanded:bg-hover',
  ].join(' ')
})
</script>

<template>
  <!-- aria-pressed — лише перемикачу: у кнопки меню є aria-expanded. -->
  <button
    type="button"
    class="relative inline-flex shrink-0 items-center justify-center rounded-control transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed aria-disabled:cursor-not-allowed not-disabled:aria-disabled:opacity-40"
    :class="[SIZES[size], tone, caret === undefined ? '' : 'w-10 gap-0.5']"
    :title="title"
    :aria-label="title"
    :aria-pressed="caret === undefined && !$attrs['aria-haspopup'] ? active : undefined"
    :aria-disabled="disabled || undefined"
    @mousedown.prevent
    @click="!disabled && emit('click', $event)"
  >
    <RteIcon :name="icon" :bar-color="barColor" />
    <RteIcon v-if="caret" name="chevronDown" size="sm" class="opacity-70" />
  </button>
</template>
