<script setup lang="ts">
import { computed } from 'vue'

/**
 * Опис із JSDoc чи frontmatter.
 *
 * Перенос рядка в JSDoc — це ширина файлу, а не кінець речення, тож абзац
 * починає лише порожній рядок. Те, що в лапках `…`, показується кодом.
 */
const props = defineProps<{
  /** Текст опису. Порожній показується рискою. */
  text?: string
}>()

defineSlots<Record<string, never>>()

/** Непарні шматки між лапками — код. */
const paragraphs = computed(() => (props.text || '—').split(/\n\s*\n/).map((paragraph) => paragraph.split('`')))
</script>

<template>
  <div class="space-y-2">
    <p v-for="(parts, row) in paragraphs" :key="row">
      <template v-for="(part, index) in parts" :key="index">
        <code v-if="index % 2">{{ part }}</code>
        <template v-else>{{ part }}</template>
      </template>
    </p>
  </div>
</template>
