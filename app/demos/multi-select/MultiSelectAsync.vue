<script setup lang="ts">
import { ref } from 'vue'
import UiMultiSelect from '~/components/ui/UiMultiSelect.vue'
import type { MultiSelectOption } from '~/components/ui/UiMultiSelect.vue'

/*
 * Фейковий сервер шукає і за кодом, якого в назві немає: спробуйте «4011».
 * Локальний фільтр такий збіг сховав би — тому serverSearch.
 */
const CLIENTS = [
  { value: 1, label: 'Нова пекарня', code: '40112233' },
  { value: 2, label: 'Склад «Захід»', code: '38554120' },
  { value: 3, label: 'Аптека на розі', code: '40119876' },
  { value: 4, label: 'Молочна ферма', code: '31220045' },
  { value: 5, label: 'Технопобут', code: '37005518' },
  { value: 6, label: 'Квіти щодня', code: '42870011' },
  { value: 7, label: 'Північна логістика', code: '39441207' },
]
const PAGE = 4

const options = ref<MultiSelectOption[]>(CLIENTS.slice(0, PAGE))
const loading = ref(false)
const selected = ref<number[]>([1])
let timer: ReturnType<typeof setTimeout> | undefined

// Затримка — і дебаунс набору, і час відповіді. Запит бере на себе споживач.
function onSearch(query: string) {
  clearTimeout(timer)
  loading.value = true
  timer = setTimeout(() => {
    const needle = query.trim().toLowerCase()
    options.value = CLIENTS.filter(
      ({ label, code }) => label.toLowerCase().includes(needle) || code.startsWith(needle),
    ).slice(0, PAGE)
    loading.value = false
  }, 400)
}
</script>

<template>
  <div class="w-full max-w-md">
    <UiMultiSelect
      v-model="selected"
      :options="options"
      :loading="loading"
      server-search
      label="Клієнти"
      placeholder="Оберіть клієнтів"
      hint="Назва або код — шукає сервер."
      @search="onSearch"
    />
  </div>
</template>
