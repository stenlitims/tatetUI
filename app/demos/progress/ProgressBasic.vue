<script setup lang="ts">
import { ref } from 'vue'
import UiProgress from '~/components/ui/UiProgress.vue'
import UiSlider from '~/components/ui/UiSlider.vue'

const value = ref(64)
</script>

<template>
  <div class="flex w-full max-w-sm flex-col gap-4">
    <UiProgress :model-value="value" show-value label="Завантаження файлів" />
    <UiProgress :model-value="value" size="md" aria-label="Завантаження без підпису" />
    <UiProgress label="Обробка запиту…" />
    <UiProgress :model-value="92" tone="warning" label="Квота сховища" show-value />
    <UiProgress :model-value="100" tone="success" label="Резервну копію створено" show-value />
    <UiSlider v-model="value" label="Змінити значення перших двох смуг" show-value unit="%" />
  </div>
</template>
