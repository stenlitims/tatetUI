<script setup lang="ts">
import { ref, watch } from 'vue'
import UiButton from '../UiButton.vue'
import UiInput from '../UiInput.vue'
import { normalizeImageSrc } from './href'
import { useRteLabels } from './labels'

const props = defineProps<{
  /** Виділене зображення. Порожнє — додаємо нове. */
  src: string
  alt: string
  /** Виділено зображення: міняємо його, а не вставляємо ще одне. */
  active: boolean
  /** Застосунок уміє приймати файли (`uploadImage`). */
  canUpload: boolean
}>()

const emit = defineEmits<{
  apply: [image: { src: string; alt: string }]
  files: [files: File[], alt: string]
}>()

defineSlots<Record<string, never>>()

const l = useRteLabels()
const input = ref<InstanceType<typeof UiInput> | null>(null)
const picker = ref<HTMLInputElement | null>(null)
const url = ref(props.src)
const description = ref(props.alt)
const error = ref('')

watch(url, () => (error.value = ''))

const altText = () => String(description.value ?? '').trim()

function submit() {
  const text = String(url.value ?? '').trim()
  // Адресу, якої не торкалися, не перевіряємо: у старому документі це може бути data:.
  const src = text && text === props.src ? text : normalizeImageSrc(text)
  if (src) return emit('apply', { src, alt: altText() })
  error.value = l.value.imageInvalid
  input.value?.focus()
}

function onPick(event: Event) {
  const files = Array.from((event.target as HTMLInputElement).files ?? [])
  if (files.length) emit('files', files, altText())
}
</script>

<template>
  <form class="space-y-3" novalidate @submit.prevent="submit">
    <UiInput
      ref="input"
      v-model="url"
      :label="l.imageUrl"
      :error="error"
      placeholder="https://"
      inputmode="url"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      @focus.once="input?.select()"
    />
    <UiInput v-model="description" :label="l.imageAlt" :hint="l.imageAltHint" autocomplete="off" />
    <div class="flex flex-wrap items-center justify-end gap-2">
      <template v-if="canUpload">
        <input ref="picker" type="file" accept="image/*" class="hidden" @change="onPick" />
        <UiButton class="mr-auto" variant="outline" size="sm" @click="picker?.click()">{{ l.imageUpload }}</UiButton>
      </template>
      <UiButton type="submit" size="sm">{{ active ? l.save : l.insert }}</UiButton>
    </div>
  </form>
</template>
