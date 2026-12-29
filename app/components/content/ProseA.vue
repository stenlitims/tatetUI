<script setup lang="ts">
import { computed } from 'vue'

/**
 * Посилання в тексті документації.
 *
 * Типовий ProseA віддає все NuxtLink'у, а той вважає внутрішнім будь-який
 * шлях від кореня. `/llms.txt` і `/registry/index.json` — статичні файли, а
 * не маршрути: клік по них ішов через роутер і показував 404, хоча та сама
 * адреса, відкрита в новій вкладці, працювала.
 */
const props = defineProps<{
  /** Адреса з Markdown. */
  href?: string
  /** Значення `target`, якщо його задано в Markdown. */
  target?: string
}>()

defineSlots<{
  /** Текст посилання. */
  default?: () => unknown
}>()

/** Останній сегмент із розширенням — файл, а не сторінка. */
const isFile = computed(() => /^\/[^?#]*\.[a-z0-9]+(?:[?#]|$)/i.test(props.href ?? ''))
</script>

<template>
  <a v-if="isFile" :href="href" :target="target"><slot /></a>
  <NuxtLink v-else :to="href" :target="target"><slot /></NuxtLink>
</template>
