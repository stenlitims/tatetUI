<script setup lang="ts">
import { uiText } from '~/composables/useUiText'
import { computed } from 'vue'
import UiAvatar, { initialsFontSize } from '~/components/ui/UiAvatar.vue'

export interface AvatarGroupItem {
  /** Стабільний ключ для `:key` і джерело кольору за `tone="auto"`. */
  id: string | number
  /** Ім'я: джерело ініціалів і доступної назви. */
  name?: string
  /** Адреса зображення. Немає — буде показано ініціали. */
  src?: string
}

const props = withDefaults(
  defineProps<{
    /** Учасники. Порядок зберігається: перший малюється поверх решти. */
    items: AvatarGroupItem[]
    /**
     * Скільки аватарів показати до плитки «+N». Решта лишається лише в
     * підписі лічильника — саме тому він перелічує їх поіменно.
     */
    max?: number
    /** Розмір кожного аватара в пікселях. Проксується в `UiAvatar`. */
    size?: number
    /**
     * Доступна назва ГРУПИ: «Учасники проєкту». Обов'язкова — інакше
     * скрінрідер зачитає підряд вісім безіменних зображень.
     */
    label: string
    /**
     * Наскільки аватари налазять один на одного. Частка діаметра, яку закриває
     * сусід разом із кільцем: `normal` — 19%, `tight` — 28%.
     */
    overlap?: 'none' | 'tight' | 'normal'
    /**
     * Заливка аватарів без фото. Проксується в `UiAvatar`; `auto` обирає колір
     * за `id`, тож людина має той самий колір скрізь, де її `seed` — цей id.
     */
    tone?: 'primary' | 'neutral' | 'auto'
    /** Форма кожного аватара і плитки «+N». Проксується в `UiAvatar`. */
    shape?: 'circle' | 'square'
  }>(),
  { max: 5, size: 32, overlap: 'normal', tone: 'auto', shape: 'circle' },
)

type Overlap = NonNullable<typeof props.overlap>

defineSlots<{
  /** Власний рендер одного аватара — наприклад, обгортка в посилання. */
  avatar?: (props: { item: AvatarGroupItem; index: number }) => unknown
  /**
   * Лічильник переповнення замість типового «+N». Отримує решту учасників,
   * щоб їх можна було показати в попапі.
   */
  overflow?: (props: { count: number; items: AvatarGroupItem[] }) => unknown
}>()

/** Кільце навколо аватара, px: просвіт між ним і сусідом. */
const RING = 2

/*
 * Саме частка діаметра. Сталий зсув 7.5px разом із кільцем закривав на аватарі
 * 24px понад третину кола — з першою літерою, — а на 64px майже не складав стек.
 */
const COVERED: Record<Overlap, number> = { none: 0, tight: 0.28, normal: 0.19 }
const covered = computed(() => Math.round(props.size * COVERED[props.overlap]))

/**
 * Перший аватар лежить на місці, решта заходить під сусіда зліва.
 * `--avatar-covered` повідомляє, скільки кола той закрив: `UiAvatar` і «+N»
 * центрують вміст у видимій частині, тож ініціали читаються за будь-якого
 * розміру й накладання.
 */
function place(index: number, zIndex: number) {
  if (index === 0 || covered.value === 0) return { zIndex }
  return { zIndex, marginInlineStart: `${RING - covered.value}px`, '--avatar-covered': `${covered.value}px` }
}

const visible = computed(() => props.items.slice(0, Math.max(0, props.max)))
const hidden = computed(() => props.items.slice(Math.max(0, props.max)))

const overflowLabel = computed(() => {
  const names = hidden.value.map((item) => item.name).filter(Boolean)
  if (!names.length) return uiText("Ще {0}", { 0: hidden.value.length })
  return uiText("Ще {0}: {1}", { 0: hidden.value.length, 1: names.join(', ') })
})

const ringStyle = { boxShadow: `0 0 0 ${RING}px var(--bg-card)` }

// Кільце-box-shadow повторює форму аватара: квадратний аватар у круглому
// кільці виглядав би обведеним чужим контуром.
const shapeClass = computed(() => (props.shape === 'square' ? 'rounded-card' : 'rounded-full'))
</script>

<template>
  <ul :aria-label="label" class="isolate flex items-center" :class="overlap === 'none' ? 'gap-1' : ''">
    <!--
      z-index спадає: у DOM пізніший сусід малюється поверх раннього, а
      візуально стек має йти навпаки — перший аватар зверху. Це локальний
      контекст накладання, зі стеком оверлеїв він не пов'язаний; `isolate` на
      списку тримає ці z-index усередині — без нього група з десяти людей
      проступала крізь липку шапку таблиці.

      flex на пункті: у рядку тексту аватар із фото й аватар з ініціалами мають
      різні базові лінії, і фото стояли на 3–4px вище за сусідів.
    -->
    <li
      v-for="(item, index) in visible"
      :key="item.id"
      class="relative flex"
      :style="place(index, items.length - index)"
    >
      <slot name="avatar" :item="item" :index="index">
        <UiAvatar
          :src="item.src"
          :name="item.name"
          :size="size"
          :tone="tone"
          :seed="String(item.id)"
          :shape="shape"
          :class="shapeClass"
          :style="ringStyle"
        />
      </slot>
    </li>

    <li v-if="hidden.length" class="relative flex" :style="place(visible.length, 0)">
      <slot name="overflow" :count="hidden.length" :items="hidden">
        <!-- Кегль — та сама формула, що в ініціалах UiAvatar: інакше «+3»
             поруч із ними виходив удвічі більшим. -->
        <span
          class="inline-flex shrink-0 items-center justify-center bg-neutral-bg ps-[var(--avatar-covered,0px)] font-medium text-neutral"
          :class="shapeClass"
          :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${initialsFontSize(size)}px`, ...ringStyle }"
          role="img"
          :aria-label="overflowLabel"
        >
          <span aria-hidden="true">+{{ hidden.length }}</span>
        </span>
      </slot>
    </li>
  </ul>
</template>
