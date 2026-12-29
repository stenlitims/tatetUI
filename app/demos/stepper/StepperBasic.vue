<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiStepper from '~/components/ui/UiStepper.vue'

const steps = [
  { id: 'site', label: 'Сайт', description: 'Базові поля' },
  { id: 'content', label: 'Контент' },
  { id: 'publish', label: 'Публікація' },
]
const step = ref(1)

// step === steps.length — майстер пройдено: усі кроки з галочками.
const finished = computed(() => step.value === steps.length)
</script>

<template>
  <div class="w-full max-w-xl">
    <UiStepper v-model="step" :steps="steps" />
    <div class="mt-6 flex flex-wrap items-center justify-between gap-3">
      <p class="text-sm text-muted" role="status">
        {{ finished ? 'Сайт опубліковано' : `Крок ${step + 1} з ${steps.length}` }}
      </p>
      <div class="flex gap-2">
        <UiButton v-if="finished" variant="tonal" size="sm" @click="step = 0">До першого кроку</UiButton>
        <template v-else>
          <UiButton variant="tonal" size="sm" :disabled="step === 0" @click="step -= 1">Назад</UiButton>
          <UiButton size="sm" @click="step += 1">{{ step === steps.length - 1 ? 'Опублікувати' : 'Далі' }}</UiButton>
        </template>
      </div>
    </div>
  </div>
</template>
