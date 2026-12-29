<script setup lang="ts">
/*
 * Сортування над мобільними картками — СПІЛЬНЕ для UiTable і UiTreeTable.
 *
 * Шапка таблиці на телефоні схована разом із таблицею, тож без окремого
 * контролу порядок лишався б тим, який встиг обрати десктоп. Нативний
 * <select> — свідомо: на телефоні він відкриває системний вибір (колесо на
 * iOS, аркуш на Android), зручніший за будь-яку власну випадайку.
 *
 * Власної сторінки файл не потребує — як і ColumnSettings поруч.
 */
import { useId } from 'vue'
import { uiText } from '~/composables/useUiText'

type SortDir = 'asc' | 'desc'

const props = defineProps<{
  /** Колонки, за якими можна сортувати. */
  headers: { value: string; text: string; defaultSortDir?: SortDir }[]
  /** Діюче сортування. `null` — порядок даних. */
  sort: { by: string; dir: SortDir } | null
}>()

const emit = defineEmits<{
  'update:sort': [value: { by: string; dir: SortDir } | null]
}>()

defineSlots<Record<string, never>>()

const id = `${useId()}-mobile-sort`

function onColumn(event: Event) {
  const by = (event.target as HTMLSelectElement).value
  const header = props.headers.find((item) => item.value === by)
  emit('update:sort', header ? { by, dir: header.defaultSortDir ?? 'asc' } : null)
}

function flip() {
  if (props.sort) emit('update:sort', { by: props.sort.by, dir: props.sort.dir === 'asc' ? 'desc' : 'asc' })
}
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center gap-2">
    <label :for="id" class="shrink-0 text-sm text-muted">{{ uiText('Сортувати') }}</label>
    <!-- Власний шеврон замість стрілки браузера — як в UiSelect. -->
    <span class="relative flex min-w-0 flex-1">
      <select
        :id="id"
        :value="sort?.by ?? ''"
        class="h-12 w-full min-w-0 cursor-pointer appearance-none rounded-control border border-line bg-input pl-2.5 pr-9 text-[16px] text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        @change="onColumn"
      >
        <option value="">{{ uiText('Як є') }}</option>
        <option v-for="header in headers" :key="header.value" :value="header.value">{{ header.text }}</option>
      </select>
      <svg
        class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </span>
    <button
      type="button"
      class="flex h-12 w-12 shrink-0 items-center justify-center rounded-control border border-line bg-input text-muted transition-colors hover:text-ink active:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
      :disabled="!sort"
      :aria-label="uiText(sort?.dir === 'desc' ? 'За спаданням — змінити на зростання' : 'За зростанням — змінити на спадання')"
      @click="flip"
    >
      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          :d="sort?.dir === 'desc' ? 'M12 5v14m0 0-6-6m6 6 6-6' : 'M12 19V5m0 0-6 6m6-6 6 6'"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
  </div>
</template>
