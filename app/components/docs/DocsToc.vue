<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

interface TocLink {
  id: string
  text: string
  depth: number
  children?: TocLink[]
}

const props = defineProps<{
  links: TocLink[]
}>()

const activeId = ref<string>('')

// Плоский список: у розмітці зміст двоярусний, але підсвічувати треба
// будь-який заголовок.
const flatLinks = computed<TocLink[]>(() =>
  props.links.flatMap((link) => [link, ...(link.children ?? [])]),
)

let headings: HTMLElement[] = []
let frame = 0

/*
 * Активний — останній заголовок, що дійшов до місця, куди його ставить
 * перехід за посиланням (scroll-margin-top). Вища межа помилялася на
 * коротких розділах: у неї встигав зайти й наступний заголовок.
 *
 * Останні розділи туди не дістають, бо сторінка скінчилася раніше. Тому на
 * самому дні активний той, на який перейшли посиланням, а без посилання —
 * останній.
 */
function update() {
  frame = 0
  const page = document.documentElement
  const top = (heading: HTMLElement) => heading.getBoundingClientRect().top
  let active = headings
    .filter((heading) => top(heading) <= Number.parseFloat(getComputedStyle(heading).scrollMarginTop) + 8)
    .at(-1)
  if (page.scrollTop > 0 && page.scrollTop + page.clientHeight >= page.scrollHeight - 2) {
    const linked = headings.find((heading) => heading.id === linkedId())
    active = linked && top(linked) > 0 ? linked : headings.at(-1)
  }
  activeId.value = active?.id ?? ''
}

function linkedId() {
  try {
    return decodeURIComponent(location.hash.slice(1))
  } catch {
    // Обірваний відсоток у вставленій адресі: такого заголовка однаково немає.
    return ''
  }
}

function schedule() {
  frame ||= requestAnimationFrame(update)
}

onMounted(() => {
  headings = flatLinks.value
    .map((link) => document.getElementById(link.id))
    .filter((el): el is HTMLElement => !!el)
  if (!headings.length) return
  update()
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule)
  // Перехід за посиланням на дні сторінки не прокручує, тож і події scroll немає.
  window.addEventListener('hashchange', schedule)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('scroll', schedule)
  window.removeEventListener('resize', schedule)
  window.removeEventListener('hashchange', schedule)
})
</script>

<template>
  <nav v-if="flatLinks.length" aria-label="Зміст сторінки" class="text-sm">
    <p class="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">На цій сторінці</p>
    <ul class="space-y-1 border-l border-line">
      <li v-for="link in flatLinks" :key="link.id">
        <a
          :href="`#${link.id}`"
          class="-ml-px block border-l-2 py-0.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :class="[
            link.depth > 2 ? 'pl-6' : 'pl-3',
            activeId === link.id
              ? 'border-accent font-medium text-accent'
              : 'border-transparent text-muted hover:text-ink',
          ]"
          :aria-current="activeId === link.id ? 'location' : undefined"
        >
          {{ link.text }}
        </a>
      </li>
    </ul>
  </nav>
</template>
