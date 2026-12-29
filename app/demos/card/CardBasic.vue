<script setup lang="ts">
import UiButton from '~/components/ui/UiButton.vue'
import UiCard from '~/components/ui/UiCard.vue'
import UiChip from '~/components/ui/UiChip.vue'
</script>

<template>
  <div class="grid w-full gap-4 sm:grid-cols-2">
    <!-- Дії всередині — картка сама не клікабельна. -->
    <UiCard>
      <template #header>
        <div class="flex items-center justify-between gap-3">
          <h4 class="text-sm font-semibold text-ink">Рахунок № 0841</h4>
          <UiChip tone="warning" dot>Очікує</UiChip>
        </div>
      </template>
      <p class="text-2xl font-semibold tabular-nums text-ink">₴12 480</p>
      <p class="mt-1 text-sm text-muted">Тариф «Команда», вересень. Сплатити до 5 вересня.</p>
      <template #footer>
        <div class="flex justify-end gap-2">
          <UiButton variant="ghost" size="sm">Завантажити</UiButton>
          <UiButton size="sm">Сплатити</UiButton>
        </div>
      </template>
    </UiCard>

    <!-- Уся картка — посилання: Tab, Enter і Ctrl+клік працюють самі. -->
    <UiCard as="a" href="#invoice-0790" hoverable>
      <template #header>
        <div class="flex items-center justify-between gap-3">
          <h4 class="text-sm font-semibold text-ink">Рахунок № 0790</h4>
          <UiChip tone="success" dot>Сплачено</UiChip>
        </div>
      </template>
      <p class="text-2xl font-semibold tabular-nums text-ink">₴12 480</p>
      <p class="mt-1 text-sm text-muted">Тариф «Команда», серпень. Сплачено 3 серпня карткою.</p>
      <template #footer>
        <div class="flex h-9 items-center justify-between text-sm md:h-8">
          <span class="text-muted">Квитанція надіслана</span>
          <span class="font-medium text-accent">Відкрити</span>
        </div>
      </template>
    </UiCard>
  </div>
</template>
