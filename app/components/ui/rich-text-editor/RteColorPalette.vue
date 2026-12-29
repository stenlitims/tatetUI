<script setup lang="ts">
import { useRteLabels } from './labels'
import type { RteColor } from './palette'

/** Палітра з п'яти зразків і «Скинути» — для тексту й маркера однакова. */
defineProps<{
  colors: RteColor[]
  /** Колір під курсором; чужий, не з палітри, не позначається. */
  current: string | null
  /** Доступна назва групи. */
  label: string
  /** Зразки під палець: шторка на телефоні. */
  large?: boolean
}>()

const emit = defineEmits<{
  select: [color: string | null]
}>()

defineSlots<Record<string, never>>()

const l = useRteLabels()
</script>

<template>
  <div role="group" :aria-label="label" class="flex flex-wrap items-center" :class="large ? 'gap-1.5' : 'gap-1'">
    <button
      v-for="color in colors"
      :key="color.value"
      type="button"
      class="flex items-center justify-center rounded-control transition-colors hover:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      :class="large ? 'h-12 w-12 border border-line' : 'h-8 w-8 pointer-coarse:h-12 pointer-coarse:w-12'"
      :title="l[color.label]"
      :aria-label="l[color.label]"
      :aria-pressed="current === color.value"
      @mousedown.prevent
      @click="emit('select', color.value)"
    >
      <!-- forced-color-adjust-none: у контрастному режимі система стирає тло,
           і всі зразки стали б однаковими. -->
      <span
        class="rounded-full border border-line-strong forced-color-adjust-none"
        :class="[large ? 'h-7 w-7' : 'h-5 w-5', current === color.value ? 'outline-2 outline-offset-2 outline-ink' : '']"
        :style="{ backgroundColor: color.value }"
      />
    </button>
    <button
      type="button"
      class="rounded-control text-muted transition-colors hover:bg-hover hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      :class="large ? 'h-12 border border-line px-3.5 text-base' : 'h-8 px-2 text-sm pointer-coarse:h-12'"
      @mousedown.prevent
      @click="emit('select', null)"
    >
      {{ l.clearColor }}
    </button>
  </div>
</template>
