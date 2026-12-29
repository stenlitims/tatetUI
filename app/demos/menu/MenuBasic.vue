<script setup lang="ts">
import { ref } from 'vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiMenu from '~/components/ui/UiMenu.vue'
import { menuItemClass } from '~/utils/uiFieldStyles'

const last = ref('—')

const items = [
  { label: 'Перейменувати', action: 'rename' },
  { label: 'Дублювати', action: 'duplicate' },
  { label: 'Експортувати', action: 'export' },
]
</script>

<template>
  <div class="flex flex-col items-center gap-3">
    <UiMenu width="12rem" placement="bottom-end">
      <template #trigger="{ toggle, isOpen, triggerAttrs }">
        <UiButton v-bind="triggerAttrs" variant="outline" @click="toggle">
          Дії
          <template #trailing>
            <svg
              class="h-4 w-4 transition-transform"
              :class="isOpen ? 'rotate-180' : ''"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
          </template>
        </UiButton>
      </template>

      <template #content="{ toggle }">
        <button
          v-for="item in items"
          :key="item.action"
          type="button"
          role="menuitem"
          :class="[menuItemClass, 'text-ink']"
          @click="last = item.label; toggle()"
        >
          {{ item.label }}
        </button>
        <div role="separator" class="my-1 h-px bg-line" />
        <button
          type="button"
          role="menuitem"
          :class="[menuItemClass, 'text-danger']"
          @click="last = 'Видалити'; toggle()"
        >
          Видалити
        </button>
      </template>
    </UiMenu>

    <p class="text-sm text-muted">Обрано: {{ last }}</p>
  </div>
</template>
