<script setup lang="ts">
import { ref } from 'vue'
import UiMenu from '../UiMenu.vue'
import RteActionList from './RteActionList.vue'
import { useReturnToText } from './shared/returnToText'
import type { RteAction } from './actions'

/**
 * Меню тулбара: UiMenu, пункти якого — дії редактора.
 *
 * Без дій меню немає: кнопка тоді працює сама. Так «Таблиця» вставляє
 * таблицю одним кліком, а всередині неї показує рядки й колонки.
 */
defineProps<{
  /** Доступна назва меню. */
  label: string
  groups: RteAction[][]
  /** Редактор вимкнено: відкрите меню закривається. */
  disabled?: boolean
  width?: string
}>()

const emit = defineEmits<{
  run: [action: RteAction]
  /** Меню закрили, не обравши: фокус — назад у текст. */
  text: []
}>()

defineSlots<{
  /** Кнопка. `attrs` — на неї через `v-bind`. */
  default: (props: { attrs: Record<string, unknown> }) => unknown
}>()

const menu = ref<InstanceType<typeof UiMenu> | null>(null)
const onToggle = useReturnToText(() => menu.value?.$el as HTMLElement | undefined, () => emit('text'))

function run(action: RteAction) {
  menu.value?.close(false)
  emit('run', action)
}
</script>

<template>
  <UiMenu ref="menu" placement="bottom-start" :width="width" :disabled="disabled || !groups.length" :aria-label="label" @update:open="onToggle">
    <template #trigger="{ toggle, triggerAttrs }">
      <slot :attrs="groups.length ? { ...triggerAttrs, onClick: toggle } : {}" />
    </template>
    <template #content>
      <RteActionList menu :groups="groups" @run="run" />
    </template>
  </UiMenu>
</template>
