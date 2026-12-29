<script setup lang="ts">
import { shallowRef } from 'vue'
import UiNavigationMenu, { type NavigationMenuItem } from '~/components/ui/UiNavigationMenu.vue'
import UiToggleGroup from '~/components/ui/UiToggleGroup.vue'

const openItem = shallowRef<string | null>(null)
type Size = 'sm' | 'md' | 'lg'
type Variant = 'plain' | 'underline' | 'pill'

const size = shallowRef<Size>('md')
const variant = shallowRef<Variant>('plain')
const selected = shallowRef('Огляд')

const items: NavigationMenuItem[] = [
  { id: 'overview', label: 'Огляд', href: '#overview', current: true },
  {
    id: 'products',
    label: 'Продукти',
    children: [
      { id: 'analytics', label: 'Аналітика', description: 'Звіти й продуктові метрики', href: '#analytics' },
      { id: 'automation', label: 'Автоматизація', description: 'Тригери, дії та сценарії', href: '#automation' },
      { id: 'labs', label: 'Labs', description: 'Експериментальні можливості', disabled: true },
    ],
  },
  { id: 'pricing', label: 'Ціни', href: '#pricing' },
]
</script>

<template>
  <div class="flex flex-col items-start gap-6">
    <div class="flex flex-wrap gap-3">
      <UiToggleGroup
        :model-value="size"
        aria-label="Розмір меню"
        :options="[
          { value: 'sm', label: 'sm' },
          { value: 'md', label: 'md' },
          { value: 'lg', label: 'lg' },
        ]"
        @update:model-value="size = $event as Size"
      />
      <UiToggleGroup
        :model-value="variant"
        aria-label="Вигляд меню"
        :options="[
          { value: 'plain', label: 'plain' },
          { value: 'underline', label: 'underline' },
          { value: 'pill', label: 'pill' },
        ]"
        @update:model-value="variant = $event as Variant"
      />
    </div>

    <div class="w-full rounded-card border border-line bg-card px-4 py-3">
      <UiNavigationMenu
        v-model="openItem"
        :size="size"
        :variant="variant"
        :items="items"
        @select="selected = $event.label"
      />
    </div>

    <p class="text-sm text-muted">Останній вибір: {{ selected }}</p>
  </div>
</template>
