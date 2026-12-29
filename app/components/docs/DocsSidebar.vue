<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { docsNav } from '~/config/docsNav'

const route = useRoute()

const navEl = ref<HTMLElement | null>(null)

/*
 * Активний пункт має бути видно одразу. У сайдбарі ~80 посилань, і після
 * переходу на сторінку з кінця списку (Kbd, Prose) активний пункт лишався
 * за нижнім краєм — треба було прокручувати меню, щоб зрозуміти, де ти.
 *
 * Шукаємо у ВЛАСНОМУ меню: на сторінці їх два, і document.querySelector
 * знаходив приховане бічне, а шухляда на телефоні відкривалася згори.
 */
function revealActive() {
  navEl.value?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
}

onMounted(revealActive)
// Перехід із пошуку чи кнопки «Наступне» меню не перемонтовує.
watch(() => route.path, revealActive, { flush: 'post' })

const emit = defineEmits<{
  /** Клік по посиланню. Мобільна навігація на цьому закривається. */
  navigate: []
}>()

function isActive(to: string) {
  return route.path === to || route.path === `${to}/`
}
</script>

<template>
  <nav ref="navEl" aria-label="Розділи документації" class="text-base lg:text-sm" data-docs-nav>
    <div v-for="group in docsNav" :key="group.title" class="mb-6">
      <p class="mb-2 px-3 text-xs font-semibold tracking-wide text-muted uppercase">
        {{ group.title }}
      </p>
      <ul class="space-y-0.5">
        <li v-for="item in group.items" :key="item.to">
          <NuxtLink
            :to="item.to"
            class="flex scroll-my-16 items-center justify-between gap-2 rounded-control px-3 py-3 transition-colors lg:py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="
              isActive(item.to)
                ? 'bg-primary-50 font-medium text-accent'
                : 'text-muted hover:bg-hover hover:text-ink'
            "
            :aria-current="isActive(item.to) ? 'page' : undefined"
            @click="emit('navigate')"
          >
            <span>{{ item.title }}</span>
            <span
              v-if="item.status && item.status !== 'stable'"
              class="rounded-full bg-warning-bg px-1.5 py-0.5 text-[10px] font-medium text-warning"
            >
              {{ item.status }}
            </span>
            <span
              v-else-if="item.fresh"
              class="rounded-full bg-primary-50 px-1.5 py-0.5 text-[10px] font-medium text-accent"
            >
              нове
            </span>
          </NuxtLink>
        </li>
      </ul>
    </div>
  </nav>
</template>
