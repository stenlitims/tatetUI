<script setup lang="ts">
import { shallowRef } from 'vue'
import UiCarousel from '~/components/ui/UiCarousel.vue'

const active = shallowRef(0)
const slides = [
  {
    eyebrow: 'Компоненти',
    title: 'Copy-first без lock-in',
    text: 'Код компонента живе у вашому проєкті й лишається повністю редагованим.',
    meta: '0 залежностей',
  },
  {
    eyebrow: 'Доступність',
    title: 'Клавіатура як контракт',
    text: 'ARIA, focus і reduced motion перевіряються разом із поведінкою.',
    meta: 'Перевірено тестами',
  },
  {
    eyebrow: 'Теми',
    title: 'Семантичні токени',
    text: 'Light і dark використовують один набір ролей, а не сирі кольори.',
    meta: '2 теми',
  },
]
</script>

<template>
  <UiCarousel v-model="active" :items="slides" loop autoplay aria-label="Переваги tatetUI">
    <template #slide="{ item }">
      <article class="min-h-52 overflow-hidden rounded-overlay border border-line bg-card shadow-card">
        <!-- Верхня акцентна смуга: тонкий слід бренду, що не конкурує з
             контентом, але прибирає «порожнє» відчуття плоского слайда. -->
        <div class="h-1 bg-gradient-to-r from-primary-400 to-primary-600" aria-hidden="true" />
        <!-- На мобільному: менші відступи, текст 16px щоб iOS Safari
             не зумував сторінку при взаємодії, і заголовок без md-стрибків
             розміру. Зростає тільки до lg — там уже екран для десктопу.
             px-16 — місце для стрілок каруселі, що лежать поверх слайда; на
             дотику стрілок немає. -->
        <div class="flex flex-col justify-center px-16 py-5 pointer-coarse:px-6 sm:py-8 lg:py-10">
          <p class="text-xs font-semibold uppercase tracking-widest text-accent">{{ item.eyebrow }}</p>
          <h3 class="mt-2 text-xl font-bold text-ink sm:mt-3 sm:text-2xl lg:text-3xl">{{ item.title }}</h3>
          <p class="mt-2 max-w-xl text-base leading-6 text-muted sm:mt-3 md:leading-7">{{ item.text }}</p>
          <p class="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-muted sm:mt-6">
            <span class="inline-block size-1.5 rounded-full bg-success" aria-hidden="true" />
            {{ item.meta }}
          </p>
        </div>
      </article>
    </template>
  </UiCarousel>
</template>