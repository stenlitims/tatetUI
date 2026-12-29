<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import UiChatLog from '~/components/ui/UiChatLog.vue'
import UiChatMessage from '~/components/ui/UiChatMessage.vue'
import UiCopyButton from '~/components/ui/UiCopyButton.vue'
import UiPromptInput from '~/components/ui/UiPromptInput.vue'

interface Message {
  id: number
  from: 'user' | 'assistant'
  text: string
  state: 'pending' | 'streaming' | 'done'
}

const ANSWER = `За вересень 879 замовлень на 1 284 300 ₴ — на 12,4 % більше, ніж у серпні.

Найбільше додали вази: 214 замовлень замість 151. Чашки лишилися на рівні серпня, а миски просіли на 8 %.

Повернень 2,1 %, і майже всі — через пошкодження в дорозі. Варто перевірити пакування для великих ваз: саме вони дали 11 із 18 повернень.`

const log = ref<{ scrollToBottom: () => void } | null>(null)
const text = ref('')
const busy = ref(false)
const messages = ref<Message[]>([
  { id: 1, from: 'user', text: 'Скільки в нас активних клієнтів?', state: 'done' },
  { id: 2, from: 'assistant', text: 'Зараз 412. За місяць додалося 87, пішло 9.', state: 'done' },
])

let timer: ReturnType<typeof setTimeout> | undefined

function finish() {
  clearTimeout(timer)
  const answer = messages.value.at(-1)!
  // Зупинили ще до першого слова — порожній рядок у стрічці не лишаємо.
  if (answer.text) answer.state = 'done'
  else messages.value.pop()
  busy.value = false
}

function send(value: string) {
  const id = messages.value.length + 1
  messages.value.push(
    { id, from: 'user', text: value, state: 'done' },
    { id: id + 1, from: 'assistant', text: '', state: 'pending' },
  )
  text.value = ''
  busy.value = true
  // Своє повідомлення людина має побачити, навіть якщо гортала вгору.
  log.value?.scrollToBottom()

  const words = ANSWER.split(/(?<=\s)/)
  const next = () => {
    const answer = messages.value.at(-1)!
    answer.state = 'streaming'
    answer.text += words.shift()
    if (words.length) timer = setTimeout(next, 45)
    else finish()
  }
  timer = setTimeout(next, 900)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <section class="flex h-112 w-full max-w-xl flex-col overflow-clip rounded-card border border-line bg-card shadow-card">
    <UiChatLog ref="log" :busy="busy" aria-label="Розмова з асистентом" class="flex-1">
      <UiChatMessage v-for="message in messages" :key="message.id" :from="message.from" :text="message.text" :state="message.state">
        <template v-if="message.from === 'assistant'" #actions>
          <UiCopyButton :text="message.text" aria-label="Копіювати відповідь" />
        </template>
      </UiChatMessage>
    </UiChatLog>
    <div class="p-3 pt-0">
      <UiPromptInput v-model="text" :busy="busy" placeholder="Запитайте про продажі…" @submit="send" @stop="finish" />
    </div>
  </section>
</template>
