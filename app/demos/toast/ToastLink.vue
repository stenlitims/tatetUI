<script setup lang="ts">
import { ref } from 'vue'
import UiButton from '~/components/ui/UiButton.vue'
import { useToast } from '~/composables/useToast'

const toast = useToast()
const opened = ref('')

// Тост-посилання: клік по картці веде до того, про що тост, і закриває його.
// Хрестик і дії працюють як завжди й посиланням не є.
function showMention() {
  toast.info('@Ігор глянь, будь ласка, новий макет головної до обіду.', {
    title: 'Олена Коваль · Дизайн',
    onClick: () => (opened.value = 'Відкрито повідомлення Олени в «Дизайн»'),
  })
}

function showReminder() {
  const id = toast.info('«Ранкова зустріч» почнеться за 10 хв', {
    title: 'Нагадування про зустріч',
    duration: 0,
    onClick: () => (opened.value = 'Відкрито картку «Ранкова зустріч» у чаті'),
    actions: [
      {
        label: 'Приєднатися',
        onClick: () => {
          toast.dismiss(id)
          opened.value = 'Ви в зустрічі'
        },
      },
    ],
  })
}
</script>

<template>
  <div class="w-full max-w-lg space-y-3">
    <div class="flex flex-wrap gap-2">
      <UiButton size="sm" variant="outline" @click="showMention">Згадка</UiButton>
      <UiButton size="sm" variant="outline" @click="showReminder">Нагадування з дією</UiButton>
    </div>
    <p class="text-sm text-muted" aria-live="polite">{{ opened || 'Клацніть по картці тосту.' }}</p>
  </div>
</template>
