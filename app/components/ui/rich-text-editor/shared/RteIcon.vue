<script setup lang="ts">
import { computed } from 'vue'
import { RTE_ICONS, type RteIconName } from './icons'

const props = withDefaults(
  defineProps<{
    name: RteIconName
    size?: 'sm' | 'md'
    /** Колір смужки під іконкою (`bar`). Без нього смужка — кольору іконки. */
    barColor?: string | null
  }>(),
  { size: 'md', barColor: null },
)

/*
 * Літерали, а не інтерполяція `h-${size}`.
 *
 * JIT Tailwind сканує вихідний код рядками — зібраного `h-4` він у
 * шаблонному рядку не побачить, і клас просто не згенерується. Помилки при
 * цьому не буде: іконка мовчки втратить розмір.
 */
const SIZES = { sm: 'h-3 w-3', md: 'h-4 w-4' } as const

defineSlots<Record<string, never>>()

const icon = computed(() => RTE_ICONS[props.name])
</script>

<template>
  <svg
    class="shrink-0"
    :class="SIZES[size]"
    viewBox="0 0 24 24"
    :fill="icon.fill ? 'currentColor' : 'none'"
    :stroke="icon.fill ? 'none' : 'currentColor'"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="icon.d" />
    <!-- style, а не атрибут stroke: атрибут не розуміє var(--token). -->
    <path v-if="icon.bar" d="M4 21h16" stroke-width="4" stroke-linecap="butt" :style="{ stroke: barColor ?? 'currentColor' }" />
  </svg>
</template>
