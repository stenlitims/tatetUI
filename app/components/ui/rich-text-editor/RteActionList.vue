<script setup lang="ts">
import { menuItemClass } from '~/utils/uiFieldStyles'
import RteIcon from './shared/RteIcon.vue'
import type { RteAction } from './actions'

/**
 * Ті самі дії двома виглядами: пункти меню на десктопі й кнопки в шторці на
 * телефоні. Розмітка одна, тож нова дія з'являється одразу в обох.
 */
const props = defineProps<{
  /** Групи дій: у меню між ними — лінія, у шторці кожна з нового рядка. */
  groups: RteAction[][]
  /** Пункти всередині `role="menu"`, а не самостійні кнопки. */
  menu?: boolean
}>()

const emit = defineEmits<{
  run: [action: RteAction]
}>()

defineSlots<Record<string, never>>()

function itemRole(action: RteAction) {
  if (!props.menu) return undefined
  return action.kind ? `menuitem${action.kind === 'check' ? 'checkbox' : 'radio'}` : 'menuitem'
}

function sheetClass(action: RteAction) {
  const tone = action.active
    ? 'border-accent-solid bg-primary-50 text-accent'
    : `border-line active:bg-hover ${action.danger ? 'text-danger' : 'text-ink'}`
  return 'inline-flex min-h-12 items-center gap-2 rounded-control border px-3.5 py-2 text-left text-base transition-colors ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-40 ' + tone
}
</script>

<template>
  <div :class="menu ? '' : 'space-y-2'">
    <template v-for="(group, index) in groups.filter((list) => list.length)" :key="index">
      <div v-if="menu && index > 0" role="separator" class="mx-1 my-1 h-px bg-line" />
      <div :class="menu ? '' : 'flex flex-wrap gap-2'">
        <!-- mousedown.prevent: фокус лишається в тексті, і виділення не блимає. -->
        <button
          v-for="action in group"
          :key="action.label"
          type="button"
          :role="itemRole(action)"
          :aria-checked="menu && action.kind ? !!action.active : undefined"
          :aria-pressed="menu ? undefined : action.active"
          :aria-disabled="action.disabled || undefined"
          :class="menu ? [menuItemClass, action.danger ? 'text-danger' : 'text-ink'] : sheetClass(action)"
          @mousedown.prevent
          @click="!action.disabled && emit('run', action)"
        >
          <span v-if="action.swatch" class="h-4 w-1 shrink-0 rounded-full" :class="action.swatch" aria-hidden="true" />
          <RteIcon v-if="action.icon" :name="action.icon" />
          <span class="min-w-0 flex-1" :class="action.textClass">{{ action.label }}</span>
          <RteIcon v-if="menu && action.kind" name="check" :class="action.active ? 'text-accent' : 'invisible'" />
        </button>
      </div>
    </template>
  </div>
</template>
