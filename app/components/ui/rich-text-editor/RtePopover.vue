<script setup lang="ts">
import { ref, watch } from 'vue'
import UiPopover from '../UiPopover.vue'
import RteIconBtn from './shared/RteIconBtn.vue'
import { useReturnToText } from './shared/returnToText'
import type { RteIconName } from './shared/icons'

/** Кнопка тулбара з формою чи палітрою під нею. */
const props = withDefaults(
  defineProps<{
    /** Відкрито. Через `v-model:open`. */
    open: boolean
    icon: RteIconName
    /** Назва кнопки, а через неї — і панелі. */
    title: string
    active?: boolean
    disabled?: boolean
    caret?: boolean
    barColor?: string | null
    width?: string
    /** Селектор поля, яке отримує фокус після відкриття. */
    initialFocus?: string
  }>(),
  { active: undefined, caret: undefined, barColor: null },
)

const emit = defineEmits<{
  'update:open': [open: boolean]
  /** Панель закрили, нічого не змінивши: фокус — назад у текст. */
  text: []
}>()

defineSlots<{
  /** Вміст панелі. Створюється заново з кожним відкриттям. */
  default: () => unknown
}>()

const popover = ref<InstanceType<typeof UiPopover> | null>(null)
watch(() => props.open, useReturnToText(() => popover.value?.$el as HTMLElement | undefined, () => emit('text')))
</script>

<template>
  <UiPopover
    ref="popover"
    :model-value="open"
    :width="width"
    :disabled="disabled"
    :initial-focus="initialFocus"
    @update:model-value="emit('update:open', $event)"
  >
    <template #trigger="{ triggerAttrs }">
      <RteIconBtn v-bind="triggerAttrs" :icon="icon" :title="title" :active="active" :disabled="disabled" :caret="caret" :bar-color="barColor" />
    </template>
    <slot />
  </UiPopover>
</template>
