<script setup lang="ts">
import { computed, onMounted, shallowRef, watch, type ComponentPublicInstance } from 'vue'
import { NuxtLink } from '#components'
import UiLoadingDots from './UiLoadingDots.vue'

const props = withDefaults(
  defineProps<{
    /**
     * Візуальна вага. `solid` — головна дія на екрані, вона має бути одна.
     * `tonal` — звичайна вторинна дія поруч із головною («Скасувати»,
     * «Назад»): нейтральна напівпрозора заливка без рамки, як типова кнопка
     * GNOME. `link` — виглядає як посилання в тексті, але лишається кнопкою:
     * «Показати ще», «Скинути фільтри» посеред абзацу чи підвалу картки.
     */
    variant?: 'solid' | 'soft' | 'tonal' | 'outline' | 'ghost' | 'danger' | 'link'
    /**
     * Висота кнопки. На мобільному ієрархія лишається: `sm` 9, `md` 10,
     * `lg` 12 (у rem за кореня 15px), а точність дотику тримає невидима
     * зона 44×44 (`pointer-coarse:`, див. нижче). `icon` і `icon-sm` —
     * квадратні, для кнопок без тексту.
     */
    size?: 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm'
    /**
     * Блокує кліки й показує індикатор, зберігаючи ширину кнопки. Фокус
     * лишається на ній: стан оголошує `aria-disabled`, а не нативний
     * `disabled`, з яким фокус падав би на початок сторінки.
     */
    loading?: boolean
    /**
     * Блокує кліки й виводить кнопку з обходу Tab. На відміну від `loading`,
     * не показує індикатора.
     */
    disabled?: boolean
    /**
     * Робить кнопку посиланням: корінь стає `NuxtLink` замість `button`.
     * Потрібно, коли дія веде на іншу сторінку — інакше зникає
     * середній клік, Ctrl+клік і пункт «відкрити в новій вкладці».
     */
    to?: string | Record<string, unknown>
    /** Тип нативної кнопки. Ігнорується, коли задано `to`. */
    type?: 'button' | 'submit' | 'reset'
    /**
     * Доступна назва. ОБОВ'ЯЗКОВИЙ для кнопок без тексту — інакше кнопка
     * для скрінрідера безіменна.
     */
    label?: string
    /** Розтягує кнопку на всю ширину контейнера. */
    block?: boolean
    /** Нативна підказка при наведенні. Не замінює `label` для скрінрідера. */
    title?: string
  }>(),
  { variant: 'solid', size: 'md', type: 'button' },
)

/**
 * Аліаси виводяться З типу props, а не оголошуються окремо перед ним.
 *
 * Це не стилістика. nuxt-component-meta друкує в таблиці API те, що
 * бачить у defineProps: якщо там стоїть посилання на аліас, у колонку
 * «Тип» потрапляє слово «Variant», а не перелік значень — тобто саме те,
 * заради чого читач і відкрив таблицю. Інлайновий union розкривається
 * повністю (перевірено на /api/component-meta/UiButton).
 */
type Variant = NonNullable<typeof props.variant>
type Size = NonNullable<typeof props.size>

/*
 * JSDoc на подіях nuxt-component-meta НЕ витягує — на відміну від props і
 * слотів, поле description для events повертається порожнім за будь-якого
 * синтаксису (перевірено і кортежний `click: [e]`, і call-signature
 * `(e: 'click'): void`). Тому опис подій у таблиці API береться з
 * frontmatter сторінки, а наявність цього коментаря стереже check-docs,
 * читаючи сам SFC. У редакторі підказка все одно працює.
 */
const emit = defineEmits<{
  /** Клік по кнопці. Не спрацьовує, поки вона `disabled` або `loading`. */
  click: [event: MouseEvent]
}>()

defineSlots<{
  /** Вміст кнопки — зазвичай текст. */
  default?: () => unknown
  /** Іконка перед текстом. */
  leading?: () => unknown
  /** Іконка після тексту. */
  trailing?: () => unknown
}>()

/**
 * `accent-solid`, а не `primary-600`: заливка й акцентний текст — різні
 * токени, бо той самий відтінок не може бути водночас читабельним текстом
 * і достатньо контрастною заливкою під білим.
 *
 * `active:` тут не декоративний. Preflight Tailwind скидає
 * -webkit-tap-highlight-color у прозорий, а :hover на дотику не настає
 * взагалі — без явного стану натискання кнопка на телефоні не дає ЖОДНОГО
 * відгуку, і користувач тисне вдруге, бо не зрозумів, чи спрацювало.
 *
 * `tonal` — `ink` під 10% альфи, а не непрозорий токен поверхні. Заливка
 * бере відтінок того, на чому лежить (картка, тло сторінки, підкладка
 * алерту), і однаково читається в обох темах без `dark:`. `outline` тримає
 * форму рамкою і непрозорим `bg-card`: у вікні це ще одна лінія, а на будь-
 * якому тлі, крім картки, — окрема біла коробка. Кроки 10 → 15 → 20 ті самі,
 * що в хрестика UiModal і UiDrawer: вторинна кнопка й хрестик одного вікна
 * відгукуються однаково.
 */
const variants: Record<Variant, string> = {
  solid:
    'bg-accent-solid text-accent-contrast hover:bg-accent-solid-hover active:bg-accent-solid-hover shadow-solid',
  soft: 'bg-primary-50 text-accent hover:bg-primary-100 active:bg-primary-100 border border-primary-200',
  tonal: 'bg-ink/10 text-ink hover:bg-ink/15 active:bg-ink/20',
  outline: 'border border-line bg-card text-ink hover:border-line-strong hover:bg-hover active:bg-hover',
  ghost: 'text-muted hover:text-ink hover:bg-hover active:bg-hover active:text-ink',
  danger:
    'bg-danger-solid text-danger-contrast hover:bg-danger-solid-hover active:bg-danger-solid-hover shadow-solid',
  link: 'h-auto px-0 text-accent underline-offset-4 hover:underline active:opacity-80',
}

/*
 * Мобільний масштаб — ієрархічний, а не «всі однакові».
 *
 * Раніше всі розміри зводилися до h-12 (45px): `sm`-кнопка була фізично
 * більшою за десктопний `lg`, ієрархія зникала, а рядок дрібних дій у
 * панелі списку займав п'ять рядів по висоті. Тепер на дотику `sm` 9,
 * `md` 10, `lg` 12 (rem за кореня 15px) — ієрархія і щільність лишилися,
 * а точність дотику тримає НЕ висота, а невидима зона 44×44 через
 * `pointer-coarse:after:` (той самий патерн, що в UiSwitch).
 *
 * `sm` на мобільному теж тримає `text-base` — той самий, що в полі поруч,
 * щоб текст дрібних дій не був дрібнішим за введений. `md:` повертає
 * щільні розміри.
 */
const sizes: Record<Size, string> = {
  sm: 'h-9 px-3 text-base gap-1.5 md:h-8 md:px-2.5 md:text-xs',
  md: 'h-10 px-4 text-base gap-2 md:h-9 md:px-3.5 md:text-sm',
  lg: 'h-12 px-5 text-base gap-2 md:h-11',
  icon: 'h-10 w-10 md:h-9 md:w-9',
  'icon-sm': 'h-9 w-9 text-base md:h-7 md:w-7 md:text-xs',
}

/*
 * link не має власної висоти й паддінгу — розмір дає лише шрифт. Окрема
 * таблиця, а не «перекрити» класи з `sizes`: `px-0` поверх `px-4`
 * вирішувався порядком у ЗГЕНЕРОВАНОМУ CSS, а Tailwind ставить `.px-0`
 * раніше за `.px-3/.px-4/.px-5` (і `active:scale-100` раніше за
 * `active:scale-[0.98]`). Перекриття мовчки програвало: посилання посеред
 * абзацу мало 11–19px полів з боків і стискалося при натисканні.
 */
const linkSizes: Record<Size, string> = {
  sm: 'text-base gap-1.5 md:text-xs',
  md: 'text-base gap-2 md:text-sm',
  lg: 'text-base gap-2',
  icon: '',
  'icon-sm': 'text-base md:text-xs',
}

/*
 * Невидима зона дотику 45×45 навколо дрібних кнопок.
 *
 * Точність дотику вимірюється по цільовій зоні, а не по заливці (W3C
 * 2.5.8 Target Size). Самі цілі нижче 44px (h-9 = 33.75px), тому на
 * пристрої з грубим основним вказівником — телефон, планшет без
 * стилуса — `::after` добудовує зону до 45×45 (h-12 за кореня 15px) навколо центру кнопки. Той самий патерн, що в UiSwitch,
 * лише утилітами Tailwind v4 (`pointer-coarse:` = медіазапит
 * `(pointer: coarse)`), без власного CSS у компоненті.
 *
 * На стилус-пристроях (primary pointer: fine) зони немає — і не треба:
 * прицілювання там точне. Сусідні іконкові кнопки з `gap-1.5` можуть
 * торкатися зонами по краях — це штатна ситуація (Material 48dp теж
 * торкаються), клік у смужці перекриття бере кнопка, ближча до точки
 * дотику в DOM-порядку.
 */
const touchTargetClass =
  'pointer-coarse:after:absolute pointer-coarse:after:left-1/2 pointer-coarse:after:top-1/2 ' +
  'pointer-coarse:after:-translate-x-1/2 pointer-coarse:after:-translate-y-1/2 ' +
  "pointer-coarse:after:content-[''] pointer-coarse:after:h-12 pointer-coarse:after:w-12"

const isDisabled = computed(() => props.disabled || props.loading)
const isLink = computed(() => props.variant === 'link')

const classes = computed(() => [
  // Перелік властивостей явний: `transition` (all) анімував би ще й width під
  // час зміни тексту, і кнопка «пливла» б. Тривалість — типова з токенів.
  // Саме `scale`, а не `transform`: у Tailwind v4 це окрема властивість, і
  // перехід на transform її не бачить — натискання стрибало.
  // whitespace-nowrap: висота кнопки фіксована (h-10), і підпис, що
  // переносився у вузькому ряду на телефоні, виходив за заливку другим
  // рядком («Завантажити / дані» поверх сусіднього рядка).
  // justify-center — завжди, а не лише з `block`: кнопку розтягують і класом
  // (`flex-1`, `w-full`, `min-w-44`), і її підпис лишався притиснутим ліворуч.
  'relative inline-flex items-center justify-center whitespace-nowrap rounded-control font-medium transition-[color,background-color,border-color,box-shadow,scale,opacity] select-none',
  // Масштаб натискання — лише в кнопок з поверхнею: у link стискати нема
  // чого, і текст посеред абзацу «підстрибував» би. І лише в доступних:
  // натиск, який нічого не робить, не має виглядати спрацьованим.
  isLink.value || isDisabled.value ? '' : 'active:scale-[0.98]',
  touchTargetClass,
  // Видиме фокус-кільце. У всіх чотирьох вихідних проєктах focus:outline-none
  // стоїть майже всюди без заміни — керування з клавіатури стає сліпим.
  // ring-offset відриває кільце від заливки, інакше на solid-кнопці воно
  // зливається з фоном самої кнопки.
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset',
  variants[props.variant],
  isLink.value ? linkSizes[props.size] : sizes[props.size],
  props.block ? 'w-full' : '',
  isDisabled.value ? 'opacity-50 cursor-not-allowed' : '',
])

/**
 * Компонент, а НЕ рядок 'NuxtLink'. Рядок у `<component :is>`
 * резолвиться лише проти глобально зареєстрованих компонентів; інакше Vue
 * рендерить літеральний тег <nuxtlink> і посилання мертве.
 */
const rootTag = computed(() => (props.to ? NuxtLink : 'button'))

/*
 * `disabled` — нативний атрибут, `loading` — лише aria-disabled. Нативно
 * вимкнена кнопка втрачає фокус: людина натиснула «Зберегти» з клавіатури, і
 * після відповіді сервера Tab починав сторінку спочатку. Посилання атрибута
 * `disabled` не має взагалі, тож йому aria-disabled потрібен в обох станах.
 */
const ariaDisabled = computed(() => isDisabled.value && (!!props.to || !props.disabled))

const root = shallowRef<HTMLElement | ComponentPublicInstance | null>(null)

/** Ref на NuxtLink дає інстанс, а не вузол: ні слухача, ні `focus()` в нього немає. */
function rootElement(): HTMLElement | null {
  return root.value && '$el' in root.value ? root.value.$el : root.value
}

/*
 * Клік гаситься у фазі ЗАХОПЛЕННЯ. RouterLink вішає навігацію на той самий
 * <a>, і в черзі вона стоїть раніше за наш @click: недоступне посилання
 * спершу переходило на іншу сторінку, а вже потім «блокувалося». Тим самим
 * шляхом не проходить і submit: Enter у полі форми — це клік по її типовій
 * кнопці, тож форма, що вже надсилається, вдруге не піде.
 */
function onGuard(event: MouseEvent) {
  if (!isDisabled.value) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

/*
 * Слухач нативний, а не `@click.capture`: перший обробник Vue, який бачить
 * подію, ставить на ній час, і Vue минає всі, додані тієї самої мілісекунди.
 * Сторож губив так клік по щойно змонтованій кнопці.
 *
 * Знімати його не треба: він живе рівно стільки, скільки вузол, — і діє, поки
 * кнопка догасає разом із діалогом. Повторне додавання браузер ігнорує.
 */
function guardRoot() {
  const element = rootElement()
  element?.addEventListener('click', onGuard, true)
  // Середня кнопка миші click не дає, а посилання в новій вкладці відкриває.
  element?.addEventListener('auxclick', onGuard, true)
}

onMounted(guardRoot)
// Нова адреса може змінити й сам вузол: button ↔ a, внутрішнє посилання ↔ зовнішнє.
watch(() => props.to, guardRoot, { flush: 'post' })

defineExpose({
  /** Ставить фокус на кнопку. Використовує ConfirmDialog. */
  focus: () => rootElement()?.focus(),
})
</script>

<template>
  <component
    :is="rootTag"
    ref="root"
    :to="to"
    :type="to ? undefined : type"
    :class="classes"
    :disabled="to ? undefined : disabled"
    :aria-disabled="ariaDisabled ? 'true' : undefined"
    :tabindex="to && disabled ? -1 : undefined"
    :aria-label="label"
    :aria-busy="loading || undefined"
    :title="title"
    @click="emit('click', $event)"
  >
    <!-- Індикатор позиційований абсолютно, а вміст лише гасне до opacity-0:
         так кнопка не змінює ширину посеред запиту і сусідні елементи не
         стрибають. -->
    <span v-if="loading" class="absolute inset-0 flex items-center justify-center">
      <UiLoadingDots />
    </span>

    <span class="inline-flex items-center gap-[inherit]" :class="{ 'opacity-0': loading }">
      <slot name="leading" />
      <slot />
      <slot name="trailing" />
    </span>
  </component>
</template>
