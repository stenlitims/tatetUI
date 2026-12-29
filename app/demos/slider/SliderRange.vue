<script setup lang="ts">
import { computed, ref } from 'vue'
import UiSlider from '~/components/ui/UiSlider.vue'

/** Скільки товарів у кожному проміжку по 500 ₴. */
const stock = [3, 6, 11, 17, 20, 16, 12, 13, 8, 6, 4, 2]
const STEP = 500
const MAX = stock.length * STEP

const from = ref(1000)
const to = ref(4000)

const bars = computed(() =>
  stock.map((count, index) => ({
    count,
    inside: index * STEP >= from.value && (index + 1) * STEP <= to.value,
  })),
)
const found = computed(() => bars.value.reduce((sum, bar) => sum + (bar.inside ? bar.count : 0), 0))
const money = (value: number) => `₴${value.toLocaleString('uk-UA')}`
</script>

<template>
  <div class="w-full max-w-sm">
    <!-- px-2 — пів ручки: стовпчики стоять рівно над своїм проміжком шкали. -->
    <div class="flex h-16 items-end gap-0.5 px-2" aria-hidden="true">
      <span
        v-for="(bar, index) in bars"
        :key="index"
        class="flex-1 rounded-t-sm transition-colors"
        :class="bar.inside ? 'bg-accent-solid/50' : 'bg-line'"
        :style="{ height: `${bar.count * 5}%` }"
      />
    </div>
    <UiSlider
      v-model="from"
      v-model:to="to"
      aria-label="Ціна"
      :max="MAX"
      :step="STEP"
      :format="money"
      show-bounds
      class="-mt-6 md:-mt-3"
    />
    <p class="mt-3 text-sm text-muted">
      {{ money(from) }} – {{ money(to) }} · товарів:
      <span class="font-medium tabular-nums text-ink">{{ found }}</span>
    </p>
  </div>
</template>
