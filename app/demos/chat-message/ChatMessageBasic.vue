<script setup lang="ts">
import UiAvatar from '~/components/ui/UiAvatar.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiChatMessage from '~/components/ui/UiChatMessage.vue'
import UiCopyButton from '~/components/ui/UiCopyButton.vue'

const code = 'orders.filter((order) => !order.paid)'
</script>

<template>
  <div class="flex w-full max-w-xl flex-col gap-5">
    <UiChatMessage from="user" text="Як вибрати неоплачені замовлення?" time="14:31" datetime="2026-09-18T14:31" />

    <UiChatMessage>
      <template #avatar><UiAvatar name="Асистент" :size="28" tone="neutral" /></template>
      <p>Відфільтруйте список за полем оплати:</p>
      <pre class="mt-2 overflow-x-auto rounded-control border border-line bg-subtle p-3 text-xs text-ink"><code>{{ code }}</code></pre>
      <template #actions>
        <UiCopyButton :text="code" aria-label="Копіювати відповідь" />
      </template>
    </UiChatMessage>

    <UiChatMessage state="streaming" text="Якщо замовлень багато, краще фільтрувати на сервері, бо">
      <template #avatar><UiAvatar name="Асистент" :size="28" tone="neutral" /></template>
    </UiChatMessage>

    <UiChatMessage state="pending">
      <template #avatar><UiAvatar name="Асистент" :size="28" tone="neutral" /></template>
    </UiChatMessage>

    <UiChatMessage from="user" text="А якщо їх мільйон?" error="Не надіслано: немає з'єднання.">
      <template #actions><UiButton variant="link" size="sm">Повторити</UiButton></template>
    </UiChatMessage>
  </div>
</template>
