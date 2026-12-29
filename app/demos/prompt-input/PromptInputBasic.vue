<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiChip from '~/components/ui/UiChip.vue'
import UiPromptInput from '~/components/ui/UiPromptInput.vue'

const text = ref('')
const busy = ref(false)
const files = ref<string[]>([])
const last = ref('ще нічого')
const picker = ref<HTMLInputElement | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined

function addFiles(added: File[]) {
  files.value = [...files.value, ...added.map((file) => file.name)]
}

function onPick(event: Event) {
  const input = event.target as HTMLInputElement
  addFiles(Array.from(input.files ?? []))
  // Інакше той самий файл удруге не дав би події change.
  input.value = ''
}

function send(value: string) {
  last.value = value || `файлів: ${files.value.length}`
  // Поле очищує застосунок, а не компонент: якщо запит упав, текст лишається.
  text.value = ''
  files.value = []
  busy.value = true
  timer = setTimeout(() => (busy.value = false), 4000)
}

function stop() {
  clearTimeout(timer)
  busy.value = false
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="w-full max-w-lg">
    <UiPromptInput
      v-model="text"
      :busy="busy"
      :allow-empty="files.length > 0"
      accept-files
      hint="Файл можна вставити з буфера або перетягнути."
      @submit="send"
      @stop="stop"
      @files="addFiles"
    >
      <template #attachments>
        <UiChip
          v-for="(name, index) in files"
          :key="`${name}-${index}`"
          size="sm"
          removable
          @remove="files.splice(index, 1)"
        >
          {{ name }}
        </UiChip>
      </template>
      <template #actions>
        <input ref="picker" type="file" multiple hidden @change="onPick" />
        <UiButton variant="ghost" size="icon" label="Прикріпити файл" @click="picker?.click()">
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m21 11-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" />
          </svg>
        </UiButton>
      </template>
    </UiPromptInput>
    <p class="mt-3 text-sm text-muted">Надіслано: {{ last }}</p>
  </div>
</template>
