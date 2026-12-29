<script setup lang="ts">
import { ref } from 'vue'
import UiRichTextEditor from '~/components/ui/UiRichTextEditor.vue'

const html = ref('<p>Перетягніть сюди зображення, вставте його з буфера або оберіть файл кнопкою «Зображення».</p>')

/** У справжньому застосунку тут запит до сервера, а він повертає адресу файлу. */
async function uploadImage(file: File): Promise<string> {
  await new Promise((resolve) => setTimeout(resolve, 1200))
  return URL.createObjectURL(file)
}
</script>

<template>
  <UiRichTextEditor v-model="html" class="w-full" :upload-image="uploadImage" aria-label="Опис товару" />
</template>
