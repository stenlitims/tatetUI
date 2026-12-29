<script setup lang="ts">
import type { Component } from 'vue'

const props = withDefaults(
  defineProps<{
    /**
     * Корінь: HTML-тег (`section`, `article`, `li`…) або компонент. З
     * `NuxtLink` чи `RouterLink` картка веде на сторінку застосунку без
     * перезавантаження.
     */
    as?: string | Component
    /** Внутрішні відступи тіла. Шапка й підвал мають власні. */
    padding?: 'none' | 'sm' | 'md'
    /**
     * Підйом при наведенні й кільце фокуса — для карток, клікабельних
     * цілком. Корінь тоді має бути посиланням чи кнопкою (`as`).
     */
    hoverable?: boolean
  }>(),
  { as: 'div', padding: 'md', hoverable: false },
)

defineSlots<{
  /** Тіло картки. */
  default?: () => unknown
  /** Шапка з нижньою межею: заголовок, дії. */
  header?: () => unknown
  /** Підвал з верхньою межею: кнопки, метадані. У ряду карток однакової висоти стоїть унизу. */
  footer?: () => unknown
}>()

const paddings = {
  none: '',
  sm: 'p-3',
  md: 'p-4 sm:p-5',
} as const

/*
 * Бічні поля шапки й підвалу — з того самого `padding`, що й тіло. Раніше
 * вони завжди були px-4/sm:px-5, і з `padding="sm"` заголовок стояв на
 * 4–7.5px правіше за текст тіла під ним. `none` лишає звичайні поля: тіло
 * без відступу — це таблиця чи список зі своїми, і вони рівняються саме
 * на px-4/sm:px-5.
 */
const edgePaddings = {
  none: 'px-4 py-3 sm:px-5',
  sm: 'px-3 py-2.5',
  md: 'px-4 py-3 sm:px-5',
} as const

/*
 * Перехід — на `translate`: у Tailwind v4 це окрема властивість, і з
 * `transform` у переліку картка підстрибувала замість піднятися.
 *
 * ::after під піднятою карткою тримає наведення. Вона від'їжджає на 2px, і
 * курсор на нижньому краї опинявся поза нею: картка падала, знову ловила
 * курсор — і тремтіла, доки миша стоїть. Якір ::after — сама картка: ненульовий
 * translate робить її опорним блоком без `relative`.
 */
const HOVERABLE =
  'transition-[translate,box-shadow,border-color] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-raised ' +
  "hover:after:absolute hover:after:inset-x-0 hover:after:top-full hover:after:h-1 hover:after:content-[''] " +
  'active:translate-y-0 active:shadow-card ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset'
</script>

<template>
  <!-- Колонка flex, а не звичайний блок, з двох причин. <a> сам по собі рядковий,
       і поза сіткою картка-посилання розпадалася на кілька рамок. А в сітці
       коротша картка розтягується до сусідньої, і вільна висота має дістатися
       тілу: інакше під підвалом лишалася порожня смуга. -->
  <component
    :is="as"
    class="flex flex-col rounded-card border border-line bg-card shadow-card"
    :class="hoverable ? HOVERABLE : ''"
  >
    <div v-if="$slots.header" class="border-b border-line" :class="edgePaddings[padding]">
      <slot name="header" />
    </div>
    <div class="grow" :class="paddings[padding]">
      <slot />
    </div>
    <div v-if="$slots.footer" class="border-t border-line" :class="edgePaddings[padding]">
      <slot name="footer" />
    </div>
  </component>
</template>