<script lang="ts">
import { uiText } from '~/composables/useUiText'

/** Кількість кольорів палітри `tone="auto"` (токени `--avatar-N-from/to`). */
export const AVATAR_PALETTE_SIZE = 8

/**
 * Номер кольору за рядком (FNV-1a): той самий рядок завжди дає той самий
 * колір. Передавайте стабільний ідентифікатор (id), а не ім'я — інакше
 * перейменування змінює колір.
 */
export function avatarPaletteIndex(seed: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0) % AVATAR_PALETTE_SIZE
}

/**
 * Кегль ініціалів — частка діаметра (40% для однієї літери, 36% для пари),
 * а не сходинки text-xs/text-sm.
 * Сходинки впиралися в text-sm (13px) на будь-якому розмірі, а плитка «+N»
 * в UiAvatarGroup рахувала кегль пропорційно: на 64px ініціали 13px стояли
 * поруч із «+3» у 23px. Одна формула на обидва — і стек читається рівно.
 */
export function initialsFontSize(size: number, letters = 2): number {
  // Дві широкі літери («МШ», «ЖД») при 40% діаметра впираються в краї кола:
  // для пари — 36%, для однієї літери лишається 40%.
  return Math.max(10, Math.round(size * (letters > 1 ? 0.36 : 0.4)))
}
</script>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    /** URL зображення. Помилка завантаження мовчки падає на ініціали. */
    src?: string
    /** Ім'я людини: джерело ініціалів і доступна назва. */
    name?: string
    /** Розмір у пікселях. */
    size?: number
    /**
     * Палітра заливки, коли картинки немає. `auto` — один із восьми
     * кольорів за `seed` (або за іменем): так учасників групи видно одразу.
     */
    tone?: 'primary' | 'neutral' | 'auto'
    /** Стабільний ідентифікатор для `tone="auto"`; за замовчуванням — `name`. */
    seed?: string
    /**
     * Номер кольору палітри `tone="auto"` (0…7), обраний людиною, — замість
     * обчисленого за `seed`. Поза межами палітри — колір за `seed`.
     */
    colorIndex?: number
    /**
     * Форма. `square` — для компаній, команд і логотипів: коло підказує
     * «людина», і логотип у колі ще й втрачає кути.
     */
    shape?: 'circle' | 'square'
    /**
     * Індикатор присутності у правому нижньому куті. Колір дублюється
     * словом у доступній назві: «Марія, онлайн». Кільце навколо крапки —
     * колір картки; на іншому тлі (активний рядок списку, hover) задайте
     * батькові змінну `--avatar-ring`.
     */
    status?: 'online' | 'offline' | 'busy' | 'away'
  }>(),
  { src: undefined, name: undefined, size: 32, tone: 'primary', seed: undefined, colorIndex: undefined, shape: 'circle', status: undefined },
)

const STATUS: Record<NonNullable<typeof props.status>, { dot: string; label: string }> = {
  online: { dot: 'bg-success', get label() { return uiText("онлайн") } },
  offline: { dot: 'bg-line-strong', get label() { return uiText("офлайн") } },
  busy: { dot: 'bg-danger', get label() { return uiText("зайнятий") } },
  away: { dot: 'bg-warning', get label() { return uiText("відійшов") } },
}

const accessibleName = computed(() => {
  // Порожнє ім'я — теж безіменний: інакше картинка лишалась без назви зовсім.
  const base = props.name?.trim() || uiText('Аватар')
  return props.status ? `${base}, ${STATUS[props.status].label}` : base
})

// Крапка масштабується з аватаром: до 28% діаметра. Нижня межа — 6px, а не 8:
// на аватарі 24px вісім пікселів із кільцем закривали низ другої літери.
const statusSize = computed(() => Math.max(6, Math.floor(props.size * 0.28)))

defineSlots<{
  /** Власний вміст замість картинки й ініціалів (іконка, логотип). */
  default?: () => unknown
}>()

const failed = ref(false)
const loaded = ref(false)
// Нова URL — нова спроба: без цього старий стан помилки «липнув» до src.
watch(
  () => props.src,
  () => {
    failed.value = false
    loaded.value = false
  },
)

// Картинка з кешу вже complete на момент монтування — події load не буде.
function onImageRef(el: unknown) {
  if (el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0) loaded.value = true
}

/*
 * Перша БУКВА чи цифра кожного слова, а не перший символ. Назви компаній
 * починаються з лапок і дужок: «ТОВ «Сігма Трейд»» давало «Т«». Слово без
 * жодної букви («—», «&») пропускається зовсім. NFC — щоб «й», набране
 * двома кодовими точками, не втратило бреве.
 */
const initials = computed(() =>
  (props.name ?? '')
    .normalize('NFC')
    .trim()
    .split(/\s+/)
    .map((word) => word.match(/[\p{L}\p{N}]/u)?.[0])
    .filter((letter): letter is string => !!letter)
    .slice(0, 2)
    .map((letter) => letter.toUpperCase())
    .join(''),
)

/*
 * Градієнти в режимі примусових кольорів система прибирає, тож ініціали
 * там малює звичайний текст у рамці.
 *
 * Градієнт 600→700, а не 400→600: білі ініціали на 400→600 мали 2.5:1 у
 * верхньому куті й 3.6:1 у центрі — нижче 4.5:1 для тексту 11–13px в
 * обох темах. На 600→700 найсвітліша точка дає 5.2:1.
 */
const toneClass = computed(() => {
  if (props.tone === 'neutral') return 'border border-neutral-line bg-neutral-bg text-neutral'
  if (props.tone === 'auto') return 'text-accent-contrast forced-colors:border forced-colors:text-ink'
  return 'bg-gradient-to-br from-primary-600 to-primary-700 text-accent-contrast forced-colors:border forced-colors:text-ink'
})

// Колір `auto` — градієнт зі змінних палітри: обраний номер, інакше за
// ключем; без ключа — перший (синій).
const toneStyle = computed(() => {
  if (props.tone !== 'auto') return undefined
  const picked = props.colorIndex
  const n = picked !== undefined && Number.isInteger(picked) && picked >= 0 && picked < AVATAR_PALETTE_SIZE
    ? picked
    : avatarPaletteIndex(props.seed ?? props.name ?? '')
  return { backgroundImage: `linear-gradient(to bottom right, var(--avatar-${n}-from), var(--avatar-${n}-to))` }
})

const shapeClass = computed(() => (props.shape === 'square' ? 'rounded-card' : 'rounded-full'))

const initialsStyle = computed(() => ({ fontSize: `${initialsFontSize(props.size, initials.value.length)}px` }))
</script>

<template>
  <!-- Обрізання — на внутрішньому колі, а не на корені: індикатор статусу
       виходить за межі кола і не має обрізатись.

       align-middle: базова лінія кола з літерами — у літер, а з картинкою — на
       нижньому краї, тож у рядку тексту аватар підстрибував, щойно фото
       завантажилось. -->
  <span
    class="relative inline-flex shrink-0 align-middle select-none"
    :style="{ width: `${size}px`, height: `${size}px` }"
    role="img"
    :aria-label="accessibleName"
  >
  <!-- --avatar-covered — скільки кола зліва закрив сусід у UiAvatarGroup:
       ініціали стають посередині видимої частини, а не під ним. -->
  <span
    class="relative flex h-full w-full items-center justify-center overflow-hidden ps-[var(--avatar-covered,0px)] font-semibold uppercase"
    :class="[toneClass, shapeClass]"
    :style="toneStyle"
  >
    <!-- Ініціали під картинкою до завантаження: аватар ніколи не порожній,
         а картинка проявляється поверх, а не вмикається стрибком. -->
    <span
      v-if="src && !failed && !loaded && initials && !$slots.default"
      :style="initialsStyle"
      aria-hidden="true"
    >{{ initials }}</span>
    <img
      v-if="src && !failed"
      :ref="onImageRef"
      :src="src"
      alt=""
      loading="lazy"
      decoding="async"
      class="absolute inset-0 h-full w-full object-cover transition-opacity"
      :class="loaded ? 'opacity-100' : 'opacity-0'"
      @load="loaded = true"
      @error="failed = true"
    />
    <slot v-if="!src || failed">
      <span v-if="initials" :style="initialsStyle" aria-hidden="true">{{ initials }}</span>
    </slot>
  </span>
  <span
    v-if="status"
    aria-hidden="true"
    class="absolute right-0 bottom-0 rounded-full ring-2 ring-[color:var(--avatar-ring,var(--bg-card))]"
    :class="STATUS[status].dot"
    :style="{ width: `${statusSize}px`, height: `${statusSize}px` }"
  />
  </span>
</template>