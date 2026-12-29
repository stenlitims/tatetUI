<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** Прогрес 0–max. `null` — невизначений стан (смуга бігає). */
    modelValue?: number | null
    /** Максимум шкали. */
    max?: number
    /** Товщина смуги. */
    size?: 'sm' | 'md'
    /** Підпис над смугою. Він же — доступна назва. */
    label?: string
    /** Доступна назва, коли видимого підпису немає або він стоїть окремо. */
    ariaLabel?: string
    /** Показати числове значення праворуч від підпису. */
    showValue?: boolean
    /**
     * Колір смуги. `accent` — звичайний перебіг; статусні тони — коли
     * смуга сама є повідомленням: квота на 90% — `warning`, невдалий
     * upload — `danger`.
     */
    tone?: 'accent' | 'success' | 'warning' | 'danger'
  }>(),
  { modelValue: null, max: 100, size: 'sm', label: undefined, ariaLabel: undefined, showValue: false, tone: 'accent' },
)

/*
 * accent — `bg-accent`, а не `bg-accent-solid`. Смуга — графічний об'єкт, і
 * від доріжки `bg-line` вона мусить відрізнятися на 3:1 (WCAG 1.4.11). У
 * темній темі accent-solid (#2563eb) на доріжці #262a31 дає 2.8:1 —
 * заповнену частину ледве видно; accent тримає 5.3:1 в обох темах.
 */
const BAR_TONE: Record<NonNullable<typeof props.tone>, string> = {
  accent: 'bg-accent',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
}

defineSlots<Record<string, never>>()

const normalizedMax = computed(() =>
  Number.isFinite(props.max) && props.max > 0 ? props.max : 100,
)

const normalizedValue = computed(() => {
  if (props.modelValue == null) return null
  if (!Number.isFinite(props.modelValue)) return 0
  return Math.min(Math.max(props.modelValue, 0), normalizedMax.value)
})

// 100% — лише коли справді все: 1999 із 2000 округлювалося до «100%», і
// людина йшла від завантаження, яке ще триває.
const percent = computed(() => {
  if (normalizedValue.value == null) return null
  const share = (normalizedValue.value / normalizedMax.value) * 100
  return share >= 100 ? 100 : Math.min(99, Math.round(share))
})
</script>

<template>
  <div>
    <div v-if="label || showValue" class="mb-1 flex items-center justify-between gap-2 text-xs text-muted">
      <!-- wrap-anywhere: назва файлу без пробілів інакше виштовхувала
           відсоток за край картки. -->
      <span v-if="label" class="wrap-anywhere">{{ label }}</span>
      <span v-if="showValue && percent != null" class="tabular-nums">{{ percent }}%</span>
    </div>
    <div
      role="progressbar"
      :aria-label="ariaLabel ?? label"
      :aria-valuemin="0"
      :aria-valuemax="normalizedMax"
      :aria-valuenow="normalizedValue ?? undefined"
      class="w-full overflow-hidden rounded-full bg-line"
      :class="size === 'md' ? 'h-2.5' : 'h-1.5'"
    >
      <div
        v-if="percent == null"
        class="ui-progress-indeterminate h-full w-1/3 rounded-full"
        :class="BAR_TONE[tone]"
      />
      <div
        v-else
        class="h-full rounded-full transition-[width,background-color] duration-(--duration-slow) ease-out"
        :class="BAR_TONE[tone]"
        :style="{ width: `${percent}%` }"
      />
    </div>
  </div>
</template>

<style scoped>
@keyframes ui-progress-slide {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(300%);
  }
}

.ui-progress-indeterminate {
  animation: ui-progress-slide 1.4s ease-in-out infinite;
}

/*
 * Глобальний reduced-motion вимикає анімацію тривалістю 0.01ms — без
 * явного фолбеку смуга застигла б за межами контейнера (translateX(-100%))
 * і прогрес «зникав» би. Тому тут стан вимкнених анімацій описано явно.
 */
@media (prefers-reduced-motion: reduce) {
  .ui-progress-indeterminate {
    animation: none;
    width: 100%;
    opacity: 0.5;
  }
}
</style>
