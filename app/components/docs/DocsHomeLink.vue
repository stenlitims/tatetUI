<script setup lang="ts">
import DocsLogo from '~/components/docs/DocsLogo.vue'
import { touchTargetClass } from '~/utils/uiFieldStyles'

/** Знак сайту як посилання на головну — однаковий у всіх шапках. */
defineSlots<Record<string, never>>()
</script>

<template>
  <NuxtLink
    to="/"
    class="relative rounded-control focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    :class="touchTargetClass"
    aria-label="tatetUI — на головну"
  >
    <DocsLogo />
  </NuxtLink>
</template>
