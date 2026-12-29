<script setup lang="ts">
import { ref } from 'vue'
import UiProse from '~/components/ui/UiProse.vue'
import UiRichTextEditor from '~/components/ui/UiRichTextEditor.vue'

const html = ref(
  '<h2>Спробуйте відредагувати</h2>' +
    '<p>Нижче — той самий HTML, показаний через <code>UiProse</code>. Обидва несуть однаковий клас, тож ' +
    'розійтися не можуть: ні <a href="#залежності">посилання</a>, ні <span style="color: var(--danger)">колір</span>, ' +
    'ні <mark style="background-color: #fef08a">маркер</mark>.</p>' +
    '<blockquote data-blockquote-type="info"><p>Типи цитат, стилі абзаців і таблиці — на панелі.</p></blockquote>' +
    '<table><tbody><tr><th><p>Режим</p></th><th><p>Для чого</p></th></tr>' +
    '<tr><td><p>simple</p></td><td><p>коментар, відповідь клієнту</p></td></tr>' +
    '<tr><td><p>full</p></td><td><p>стаття, опис товару</p></td></tr></tbody></table>',
)
</script>

<template>
  <div class="w-full space-y-3">
    <UiRichTextEditor v-model="html" mode="full" :max-chars="600" min-height="9rem" />

    <div class="rounded-card border border-line bg-subtle p-4">
      <p class="mb-2 text-xs font-medium text-muted">Те саме через UiProse:</p>
      <UiProse :html="html" />
    </div>
  </div>
</template>
