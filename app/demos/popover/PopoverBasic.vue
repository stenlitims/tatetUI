<script setup lang="ts">
import { shallowRef } from 'vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiPopover from '~/components/ui/UiPopover.vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'

const open = shallowRef(false)
const notifications = shallowRef(true)
</script>

<template>
  <UiPopover v-model="open" width="18rem" aria-label="Швидкі налаштування">
    <template #trigger="{ triggerAttrs }">
      <UiButton v-bind="triggerAttrs" variant="outline">Налаштування</UiButton>
    </template>
    <template #default="{ close }">
      <div class="space-y-4">
        <div>
          <p class="font-semibold text-ink">Швидкі налаштування</p>
          <p class="mt-1 text-sm text-muted">Зміни застосовуються одразу.</p>
        </div>
        <label class="flex items-center justify-between gap-4 text-sm text-ink pointer-coarse:min-h-12">
          Сповіщення
          <UiSwitch v-model="notifications" label="Сповіщення" />
        </label>
        <UiButton size="sm" block @click="close">Готово</UiButton>
      </div>
    </template>
  </UiPopover>
</template>
