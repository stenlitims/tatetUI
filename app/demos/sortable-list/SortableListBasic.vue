<script setup lang="ts">
import { ref } from 'vue'
import UiSortableList from '~/components/ui/UiSortableList.vue'

const stages = ref([
  { id: 1, title: 'Нова заявка', count: 24 },
  { id: 2, title: 'Перемовини', count: 11 },
  { id: 3, title: 'Договір', count: 6 },
  { id: 4, title: 'Оплата', count: 3 },
  { id: 5, title: 'Відвантаження', count: 8 },
])
const last = ref('порядок ще не змінювали')

function onReorder({ from, to }: { from: number; to: number }) {
  last.value = `«${stages.value[to]!.title}»: ${from + 1} → ${to + 1}`
}
</script>

<template>
  <div class="w-full max-w-sm">
    <UiSortableList v-model="stages" aria-label="Етапи угоди" @reorder="onReorder">
      <template #default="{ item }">
        <div class="flex items-center justify-between gap-3 text-sm">
          <span class="truncate font-medium">{{ item.title }}</span>
          <span class="tabular-nums text-muted">{{ item.count }}</span>
        </div>
      </template>
    </UiSortableList>
    <p class="mt-3 text-sm text-muted">Останній крок: {{ last }}</p>
  </div>
</template>
