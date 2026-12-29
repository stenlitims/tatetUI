<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'

const enabled = ref(true)
const saving = ref(false)
let request: ReturnType<typeof setTimeout> | undefined

// Стан міняємо одразу, а `loading` каже, що сервер ще не відповів.
function save(value: boolean) {
  enabled.value = value
  saving.value = true
  request = setTimeout(() => (saving.value = false), 1200)
}
onBeforeUnmount(() => clearTimeout(request))
</script>

<template>
  <label class="flex w-full max-w-sm items-center justify-between gap-4 pointer-coarse:min-h-12">
    <span>
      <span class="block text-sm font-medium text-ink">Двофакторний вхід</span>
      <span class="block text-xs text-muted">Код із застосунку під час кожного входу</span>
    </span>
    <UiSwitch :model-value="enabled" :loading="saving" label="Двофакторний вхід" @update:model-value="save" />
  </label>
</template>
