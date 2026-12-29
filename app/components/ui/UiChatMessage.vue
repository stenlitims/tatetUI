<script setup lang="ts">
import { computed } from 'vue'
import UiLoadingDots from './UiLoadingDots.vue'
import { uiText } from '~/composables/useUiText'

const props = withDefaults(
  defineProps<{
    /** Хто пише. `user` стоїть праворуч, `assistant` — ліворуч. */
    from?: 'user' | 'assistant'
    /** Текст повідомлення. Для розмітки (Markdown) — слот за замовчуванням. */
    text?: string
    /**
     * Ім'я автора. Скрінрідер чує його завжди: сторону екрана, за якою
     * автора впізнає око, він не передає. Типово «Ви» й «Асистент».
     */
    author?: string
    /** Показати ім'я автора над повідомленням — для групового чату. */
    showAuthor?: boolean
    /**
     * `bubble` — бульбашка, `plain` — текст на всю ширину. Типово користувач
     * у бульбашці, асистент без неї: довгій відповіді з кодом і таблицями
     * бульбашка лише забирає ширину. Для месенджера задайте `bubble` обом.
     */
    variant?: 'bubble' | 'plain'
    /**
     * `pending` — відповіді ще немає (крапки), `streaming` — текст
     * надходить (курсор у кінці), `done` — завершено.
     */
    state?: 'pending' | 'streaming' | 'done'
    /** Текст помилки під повідомленням. Його наявність вмикає стан помилки. */
    error?: string
    /** Готовий підпис часу: «14:32». */
    time?: string
    /** Машинна мітка ISO 8601 для `<time datetime>`. */
    datetime?: string
  }>(),
  {
    from: 'assistant',
    text: '',
    author: undefined,
    variant: undefined,
    state: 'done',
    error: undefined,
    time: undefined,
    datetime: undefined,
  },
)

defineSlots<{
  /** Відрендерений вміст замість `text`. */
  default?: (props: { streaming: boolean }) => unknown
  /** Аватар збоку від повідомлення. */
  avatar?: () => unknown
  /** Дії під повідомленням — іконкові кнопки: копіювати, повторити. З'являються, коли текст завершено. */
  actions?: () => unknown
}>()

const isUser = computed(() => props.from === 'user')
const isBubble = computed(() => (props.variant ?? (isUser.value ? 'bubble' : 'plain')) === 'bubble')
const authorName = computed(() => props.author ?? uiText(isUser.value ? 'Ви' : 'Асистент'))

/*
 * Кут біля автора — менший радіус, решта — великий. По класу на кожен кут:
 * `rounded-overlay` плюс `rounded-br-control` на одному вузлі сперечалися б
 * порядком у згенерованому CSS.
 */
const contentClass = computed(() => [
  'break-words text-base leading-relaxed text-ink md:text-sm md:leading-relaxed',
  !isBubble.value
    ? ''
    : isUser.value
      ? 'rounded-tl-overlay rounded-tr-overlay rounded-bl-overlay rounded-br-control bg-ink/10 px-3.5 py-2'
      : 'rounded-tl-overlay rounded-tr-overlay rounded-br-overlay rounded-bl-control border border-line bg-card px-3.5 py-2',
  // Курсор — псевдоелемент останнього блока, а не символ у тексті: його не
  // копіюють разом із відповіддю й не зачитує скрінрідер.
  props.state === 'streaming'
    ? "[&>:last-child]:after:ml-1 [&>:last-child]:after:inline-block [&>:last-child]:after:h-[1em] [&>:last-child]:after:w-1.5 [&>:last-child]:after:animate-pulse [&>:last-child]:after:rounded-[2px] [&>:last-child]:after:bg-accent-solid [&>:last-child]:after:align-[-0.125em] [&>:last-child]:after:content-['']"
    : '',
])
</script>

<template>
  <div class="flex w-full gap-3" :class="isUser ? 'flex-row-reverse' : 'flex-row'">
    <div v-if="$slots.avatar" class="shrink-0">
      <slot name="avatar" />
    </div>

    <div
      class="flex min-w-0 flex-col"
      :class="[isUser ? 'items-end' : 'items-start', isBubble ? 'max-w-[85%]' : 'flex-1']"
    >
      <!-- aria-hidden: ім'я вже звучить у прихованому префіксі нижче. -->
      <p v-if="showAuthor" class="mb-1 text-xs font-medium text-muted" aria-hidden="true">{{ authorName }}</p>

      <!-- data-chat-content читає UiChatLog, щоб оголосити готову відповідь
           без підписів кнопок і часу. Значення — автор: власну репліку
           людині не зачитують. -->
      <div :data-chat-content="from" class="max-w-full" :class="[contentClass, isBubble ? '' : 'w-full']">
        <span class="sr-only">{{ authorName }}: </span>
        <span v-if="state === 'pending'" class="inline-flex h-6 items-center text-muted" aria-hidden="true">
          <UiLoadingDots size="0.375rem" />
        </span>
        <slot v-else :streaming="state === 'streaming'">
          <p class="m-0 whitespace-pre-wrap">{{ text }}</p>
        </slot>
      </div>

      <p v-if="error" class="mt-1.5 text-sm text-danger" role="alert">{{ error }}</p>

      <div
        v-if="time || ($slots.actions && state === 'done')"
        class="mt-1 flex min-h-7 items-center gap-1 text-xs text-muted"
        :class="isBubble || time ? '' : '-ml-2'"
      >
        <time v-if="time" :datetime="datetime" class="tabular-nums">{{ time }}</time>
        <slot v-if="state === 'done'" name="actions" />
      </div>
    </div>
  </div>
</template>
