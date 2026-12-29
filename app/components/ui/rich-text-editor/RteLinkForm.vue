<script setup lang="ts">
import { ref, watch } from 'vue'
import UiButton from '../UiButton.vue'
import UiCheckbox from '../UiCheckbox.vue'
import UiInput from '../UiInput.vue'
import { normalizeHref } from './href'
import { useRteLabels } from './labels'

const props = defineProps<{
  /** Посилання під курсором. Порожнє — створюємо нове. */
  href: string
  newTab: boolean
  /** Курсор уже в посиланні: його можна змінити або прибрати. */
  active: boolean
}>()

const emit = defineEmits<{
  /** `text` — адреса, як її надрукували: вона стає текстом, якщо нічого не виділено. */
  apply: [link: { href: string; newTab: boolean; text: string }]
  remove: []
}>()

defineSlots<Record<string, never>>()

const l = useRteLabels()
const input = ref<InstanceType<typeof UiInput> | null>(null)
// Початкові значення: форма створюється з кожним відкриттям заново.
const url = ref(props.href)
const blank = ref(props.newTab)
const error = ref('')

watch(url, () => (error.value = ''))

function submit() {
  const text = String(url.value ?? '').trim()
  if (!text && props.active) return emit('remove')
  // Чужу адресу (ftp:, sms:), якої не торкалися, не змушуємо переписувати.
  const href = text && text === props.href ? text : normalizeHref(text)
  if (href) return emit('apply', { href, newTab: blank.value, text })
  error.value = l.value.linkInvalid
  input.value?.focus()
}
</script>

<template>
  <!-- novalidate: перевіряє normalizeHref, а не браузер — той не приймає ні
       `example.com`, ні `/сторінка`. -->
  <form class="space-y-3" novalidate @submit.prevent="submit">
    <UiInput
      ref="input"
      v-model="url"
      :label="l.linkUrl"
      :error="error"
      placeholder="https://"
      inputmode="url"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      @focus.once="input?.select()"
    />
    <UiCheckbox v-model="blank" :label="l.linkNewTab" />
    <div class="flex flex-wrap items-center justify-end gap-2">
      <UiButton v-if="active" class="mr-auto" variant="ghost" size="sm" @click="emit('remove')">{{ l.unlink }}</UiButton>
      <UiButton type="submit" size="sm">{{ active ? l.save : l.insert }}</UiButton>
    </div>
  </form>
</template>
