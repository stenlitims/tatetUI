<script setup lang="ts">
import UiVirtualList from '~/components/ui/UiVirtualList.vue'

interface Order extends Record<string, unknown> {
  id: number
  title: string
  total: number
}

// 10 000 замовлень. Суми детерміновані: (i * 7919) % 4880, а не Math.random()
// — інакше прередер і клієнт показали б різні числа.
const orders: Order[] = Array.from({ length: 10_000 }, (_, i) => ({
  id: i,
  title: `Замовлення ${20_001 + i}`,
  total: 120 + ((i * 7919) % 4880),
}))

const money = new Intl.NumberFormat('uk-UA')
</script>

<template>
  <UiVirtualList :items="orders" :item-height="36" height="16rem">
    <template #item="{ item, index }">
      <div class="flex h-full items-center gap-3 border-b border-line px-3">
        <span class="w-12 shrink-0 text-xs tabular-nums text-muted">{{ index + 1 }}</span>
        <span class="min-w-0 flex-1 truncate text-sm">{{ item.title }}</span>
        <span class="shrink-0 text-sm tabular-nums">{{ money.format(item.total) }} ₴</span>
      </div>
    </template>
  </UiVirtualList>
</template>
