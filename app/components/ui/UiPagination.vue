<script setup lang="ts">
import { uiLocale, uiText } from '~/composables/useUiText'
import { computed, nextTick, ref, watch } from 'vue'
import { computeVisiblePages } from '~/utils/pagination'

const props = withDefaults(
  defineProps<{
    /** Поточна сторінка. Використовуйте через `v-model:page`. */
    page: number
    /** Скільки всього сторінок. */
    totalPages: number
    /** Загальна кількість записів — для тексту «1–20 з 437». */
    totalItems?: number | null
    /** Розмір сторінки. Використовуйте через `v-model:pageSize`. */
    pageSize?: number
    /** Варіанти розміру сторінки. Порожньо — селект не рендериться. */
    pageSizeOptions?: number[]
    /** Скільки сусідніх сторінок показувати навколо активної. */
    siblingCount?: number
    disabled?: boolean
  }>(),
  {
    totalItems: null,
    pageSize: undefined,
    pageSizeOptions: undefined,
    siblingCount: 1,
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:page': [value: number]
  'update:pageSize': [value: number]
}>()

defineSlots<Record<string, never>>()

const normalizedTotalPages = computed(() =>
  Number.isFinite(props.totalPages) ? Math.max(1, Math.floor(props.totalPages)) : 1,
)
const normalizedPage = computed(() =>
  Math.min(
    normalizedTotalPages.value,
    Number.isFinite(props.page) ? Math.max(1, Math.floor(props.page)) : 1,
  ),
)

/**
 * Завжди видно першу й останню сторінку, навколо активної —
 * `siblingCount` сусідів, між блоками — розрив «…».
 */
const visiblePages = computed<(number | 'gap')[]>(() =>
  computeVisiblePages(normalizedTotalPages.value, normalizedPage.value, props.siblingCount),
)

const rangeText = computed(() => {
  if (props.totalItems == null) return ''
  if (props.totalItems === 0) return uiText('Немає записів')
  const format = (value: number) => value.toLocaleString(uiLocale())
  if (!props.pageSize) return uiText('Всього: {total}', { total: format(props.totalItems) })
  const start = Math.min((normalizedPage.value - 1) * props.pageSize + 1, props.totalItems)
  const end = Math.min(normalizedPage.value * props.pageSize, props.totalItems)
  // Усі три числа — в одному форматі: «1181–1200 з 1 437» читається як
  // три різні системи запису.
  return uiText('{from}–{to} з {total}', { from: format(start), to: format(end), total: format(props.totalItems) })
})

/*
 * Ключ — сама сторінка, а розрив — за своїм боком. Індекс у ключі
 * (`${p}-${idx}`) міняв ключ кнопки щоразу, коли ряд подовжувався чи
 * скорочувався (4–7 пунктів), і Vue перестворював саме натиснуту кнопку:
 * фокус з клавіатури падав на <body>, і наступний Tab починав зі шапки.
 * Лівий розрив завжди стоїть одразу після першої сторінки.
 */
function pageKey(page: number | 'gap', index: number): number | string {
  if (page !== 'gap') return page
  return index === 1 ? 'gap-start' : 'gap-end'
}

/*
 * Невидима зона 45×45 на дотику — той самий патерн, що в UiButton. На
 * планшеті номери сторінок видно (від sm), а з md вони лише 30px — без
 * зони палець промахувався в сусідню сторінку.
 */
const TOUCH_TARGET =
  'pointer-coarse:after:absolute pointer-coarse:after:left-1/2 pointer-coarse:after:top-1/2 ' +
  'pointer-coarse:after:-translate-x-1/2 pointer-coarse:after:-translate-y-1/2 ' +
  "pointer-coarse:after:content-[''] pointer-coarse:after:h-12 pointer-coarse:after:w-12"

/*
 * `aria-disabled`, а не `disabled`: кнопка, яку щойно натиснули, вимикається
 * на час запиту (або на останній сторінці), і браузер забирав фокус у
 * <body> — гортати далі з клавіатури доводилося від шапки сайту. Сам клік
 * гасить goTo.
 *
 * Наведення — лише на доступній кнопці. Без `not-aria-disabled:` вимкнена
 * пагінація (поки вантажиться сторінка) реагувала на курсор, а номери
 * сторінок узагалі не мали вимкненого вигляду — лише стрілки блякли.
 */
const ARROW_CLASS =
  'relative flex h-9 w-9 items-center justify-center rounded-control border border-line text-muted transition-colors ' +
  'not-aria-disabled:hover:border-line-strong not-aria-disabled:hover:bg-hover not-aria-disabled:hover:text-ink ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-40 md:h-8 md:w-8 ' +
  TOUCH_TARGET

function goTo(target: number) {
  if (props.disabled || target < 1 || target > normalizedTotalPages.value) return
  // Порівняння з props.page, а не з підсвіченою: коли сторінок поменшало,
  // батько ще стоїть на зниклій, і клік по підсвіченій — єдиний шлях назад.
  if (target === props.page) return
  emit('update:page', target)
}

/*
 * Остання сторінка зникла — видалили її єдиний запис. Без цього батько
 * лишався на ній і показував порожню таблицю під підсвіченою попередньою.
 *
 * Лише коли сторінок СПРАВДІ поменшало. На час запиту лічильник часто
 * скидають у нуль, і від «лишилась одна сторінка» це відрізняє тільки
 * `totalItems`; без нього мовчимо, щоб не збити користувача на першу.
 */
let knownTotalPages = normalizedTotalPages.value
watch(normalizedTotalPages, (total) => {
  if (total === 1 && !props.totalItems) return
  const shrank = total < knownTotalPages
  knownTotalPages = total
  if (shrank && props.page > total) emit('update:page', total)
})

function onPageSizeChange(event: Event) {
  const value = Number.parseInt((event.target as HTMLSelectElement).value, 10)
  if (Number.isFinite(value)) emit('update:pageSize', value)
}

/*
 * На <select> aria-disabled не зупиняє вибір, тож тут рідний disabled — і
 * фокус, який він забирає на час запиту, повертаємо самі, щойно список
 * знову доступний.
 */
const sizeEl = ref<HTMLSelectElement | null>(null)
let sizeHadFocus = false
watch(() => props.disabled, (disabled) => {
  const active = document.activeElement
  if (disabled) sizeHadFocus = !!active && active === sizeEl.value
  else if (sizeHadFocus && (active === document.body || active === sizeEl.value)) {
    void nextTick(() => sizeEl.value?.focus({ preventScroll: true }))
  }
})
</script>

<template>
  <!--
    Власного зовнішнього відступу немає навмисно: ритм колонки задає батько
    (`gap-*`), і `mt-4` тут означав би, що під таблицею проміжок інший, ніж
    між усіма іншими блоками тієї самої сторінки.
  -->
  <div v-if="normalizedTotalPages > 1 || pageSizeOptions?.length" class="flex flex-col items-center justify-between gap-3 tabular-nums sm:flex-row">
    <div class="flex items-center gap-3 text-sm text-muted">
      <span v-if="rangeText">{{ rangeText }}</span>
      <label v-if="pageSizeOptions?.length" class="flex items-center gap-1.5 text-xs">
        <!--
          text-[16px], а не text-base: за кореня 15px text-base — це 15px,
          а iOS Safari зумує сторінку при фокусі на полі зі шрифтом меншим
          за 16px. Пікселі тут навмисні — поріг браузера теж у пікселях.

          Шеврон власний, як в UiSelect: стрілка браузера в кожного своя.
        -->
        <span class="relative flex">
          <select
            ref="sizeEl"
            :value="pageSize"
            :disabled="disabled"
            class="peer h-12 cursor-pointer appearance-none rounded-control border border-line bg-input pl-2 pr-7 text-[16px] text-ink transition-[border-color,box-shadow] not-disabled:hover:border-line-strong focus:outline-none focus-visible:border-accent-solid focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 md:h-8 md:text-xs"
            @change="onPageSizeChange"
          >
            <option v-for="option in pageSizeOptions" :key="option" :value="option">{{ option }}</option>
          </select>
          <svg
            class="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted peer-disabled:opacity-50"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </span>
        {{ uiText('на сторінці') }}
      </label>
    </div>

    <nav v-if="normalizedTotalPages > 1" :aria-label="uiText('Пагінація')" class="flex items-center gap-1">
      <!-- Зона дотику 45×45 на дотику — стрілки лишилися компактними. -->
      <button
        type="button"
        :aria-label="uiText('Попередня сторінка')"
        :aria-disabled="normalizedPage <= 1 || disabled || undefined"
        :class="ARROW_CLASS"
        @click="goTo(normalizedPage - 1)"
      >
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      <!-- Мобільний: тільки «X з Y» -->
      <span class="px-3 text-sm text-muted sm:hidden">
        {{ uiText('{current} з {total}', { current: normalizedPage, total: normalizedTotalPages }) }}
      </span>

      <!-- Десктоп: номери -->
      <template v-for="(p, idx) in visiblePages" :key="pageKey(p, idx)">
        <span v-if="p === 'gap'" class="hidden h-8 w-8 items-center justify-center text-xs text-muted sm:flex">…</span>
        <button
          v-else
          type="button"
          :aria-disabled="disabled || undefined"
          :aria-current="p === normalizedPage ? 'page' : undefined"
          class="relative hidden h-9 min-w-9 items-center justify-center rounded-control px-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-40 sm:flex md:h-8 md:min-w-8"
          :class="[
            TOUCH_TARGET,
            p === normalizedPage
              ? 'bg-accent-solid text-accent-contrast shadow-card'
              : 'border border-line text-muted not-aria-disabled:hover:border-line-strong not-aria-disabled:hover:bg-hover not-aria-disabled:hover:text-ink',
          ]"
          @click="goTo(p as number)"
        >
          {{ p }}
        </button>
      </template>

      <button
        type="button"
        :aria-label="uiText('Наступна сторінка')"
        :aria-disabled="normalizedPage >= normalizedTotalPages || disabled || undefined"
        :class="ARROW_CLASS"
        @click="goTo(normalizedPage + 1)"
      >
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </nav>
  </div>
</template>
