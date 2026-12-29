<script setup lang="ts">
import { ref } from 'vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'

const notifications = ref(true)
const digest = ref(false)
</script>

<template>
  <!-- На дотику рядок — 45px: зона навколо перемикача вища за сам рядок
       тексту, і сусідні зони накладалися б. -->
  <div class="w-full max-w-sm space-y-3 pointer-coarse:space-y-0">
    <label class="flex items-center justify-between gap-4 pointer-coarse:min-h-12">
      <span class="text-sm text-ink">Сповіщення в браузері</span>
      <UiSwitch v-model="notifications" label="Сповіщення в браузері" />
    </label>
    <label class="flex items-center justify-between gap-4 pointer-coarse:min-h-12">
      <span class="text-sm text-ink">Щотижневий дайджест</span>
      <UiSwitch v-model="digest" label="Щотижневий дайджест" />
    </label>
    <label class="flex items-center justify-between gap-4 opacity-60 pointer-coarse:min-h-12">
      <span class="text-sm text-ink">SMS (недоступно на тарифі)</span>
      <UiSwitch :model-value="false" disabled label="SMS" />
    </label>
  </div>
</template>
