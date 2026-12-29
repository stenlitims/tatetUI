<script setup lang="ts">
import UiAvatar from '~/components/ui/UiAvatar.vue'
import UiChatMessage from '~/components/ui/UiChatMessage.vue'
</script>

<template>
  <div class="flex w-full max-w-md flex-col gap-3">
    <UiChatMessage variant="bubble" author="Олена Бондар" show-author time="10:02" text="Привезли вази, дві з тріщинами.">
      <template #avatar><UiAvatar name="Олена Бондар" tone="auto" :size="32" /></template>
    </UiChatMessage>
    <UiChatMessage variant="bubble" author="Тарас Мельник" show-author time="10:04" text="Сфотографуй, оформлю повернення.">
      <template #avatar><UiAvatar name="Тарас Мельник" tone="auto" :size="32" /></template>
    </UiChatMessage>
    <UiChatMessage from="user" time="10:05" text="Я напишу постачальнику." />
  </div>
</template>
