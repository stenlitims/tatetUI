<script setup lang="ts">
import { computed, ref } from 'vue'
import UiChip from '~/components/ui/UiChip.vue'
import UiMultiSelect from '~/components/ui/UiMultiSelect.vue'
import type { MultiSelectOption } from '~/components/ui/UiMultiSelect.vue'

const options: MultiSelectOption[] = [
  { value: 'admin', label: 'Адміністратор' },
  { value: 'editor', label: 'Редактор' },
  { value: 'smm', label: 'SMM' },
  { value: 'viewer', label: 'Спостерігач' },
  { value: 'billing', label: 'Білінг' },
  { value: 'api', label: 'API-доступ' },
]

const selected = ref<string[]>(['editor', 'smm', 'billing', 'api'])
const roles = computed(() => options.filter((option) => selected.value.includes(option.value as string)))

function remove(value: MultiSelectOption['value']) {
  selected.value = selected.value.filter((role) => role !== value)
}
</script>

<template>
  <div class="w-full max-w-sm">
    <UiMultiSelect v-model="selected" :options="options" label="Ролі користувача" />
    <div v-if="roles.length" class="mt-2 flex flex-wrap gap-1.5">
      <UiChip v-for="role in roles" :key="role.value" size="sm" removable @remove="remove(role.value)">
        {{ role.label }}
      </UiChip>
    </div>
  </div>
</template>
