<script setup lang="ts">
import { uiText } from '~/composables/useUiText'
import { computed, ref, useId, watch } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import UiLoadingDots from './UiLoadingDots.vue'
import RteToolbar from './rich-text-editor/RteToolbar.vue'
import RteIcon from './rich-text-editor/shared/RteIcon.vue'
import { parseOptionsFor, showOutsideHtml, textLength } from './rich-text-editor/content'
import { createRteExtensions } from './rich-text-editor/extensions'
import { provideRteLabels, type RteLabels } from './rich-text-editor/labels'
import { useRteUploads } from './rich-text-editor/uploads'
import { clearButtonClass } from '~/utils/uiFieldStyles'

/**
 * Редактор форматованого тексту на TipTap.
 *
 * ЄДИНИЙ компонент бібліотеки із зовнішніми залежностями. Перелік пакетів
 * і причину винятку описано на сторінці /docs/components/rich-text-editor.
 * ProseMirror переписати неможливо, а редактор без нього — не редактор.
 *
 * Корінь ProseMirror несе клас `ui-prose` — той самий, що й UiProse. Саме
 * тому написане в редакторі виглядає на публічній сторінці точно так само.
 */

const props = withDefaults(
  defineProps<{
    /** HTML-рядок. Використовуйте через `v-model`. */
    modelValue?: string | null
    /**
     * Набір інструментів. `simple` — заголовки, списки, цитата, посилання;
     * `full` — ще й зображення, таблиці, кольори, вирівнювання та стилі
     * абзаців. Режим обмежує те, що можна додати: уже наявна в тексті таблиця
     * чи колір лишається на місці й у `simple`.
     */
    mode?: 'simple' | 'full'
    placeholder?: string
    /** Тільки читання, але з можливістю виділяти й копіювати. */
    readonly?: boolean
    disabled?: boolean
    /**
     * Ліміт символів тексту, без розмітки. Друк понад ліміт не відбувається,
     * зі вставленого лишається те, що вміщується. Уже збережений довший текст
     * показується цілим і не обрізається.
     */
    maxChars?: number
    /** Мінімальна висота поля, напр. `"12rem"`. */
    minHeight?: string
    /**
     * Завантажує файл зображення й повертає його адресу. Вмикає кнопку вибору
     * файлу, вставку зображень із буфера й перетягування. Без цієї функції
     * зображення додаються лише за адресою.
     */
    uploadImage?: (file: File) => Promise<string>
    /**
     * Перекриття підписів. Задавайте лише ключі, що змінюються.
     *
     * У проєкті з i18n передайте об'єкт із `t()`: зміна мови оновить підписи
     * без перемонтування редактора.
     */
    labels?: Partial<RteLabels>
    /** Доступна назва області редагування. */
    ariaLabel?: string
  }>(),
  {
    mode: 'full',
    minHeight: '10rem',
    placeholder: 'Почніть писати…',
    ariaLabel: 'Редактор тексту',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  focus: []
  blur: []
}>()

defineSlots<{
  /** Панель інструментів. Поки не задано — рендериться типова. */
  toolbar?: (props: { editor: unknown; editable: boolean }) => unknown
}>()

const isEditable = computed(() => !props.readonly && !props.disabled)
const counterId = `${useId()}-counter`

/*
 * Лічильник транзакцій — явна залежність для всього, що читає СТАН
 * редактора: кількість символів, активність кнопок тулбара.
 *
 * `editor.isActive()` і `editor.state` — звичайні методи й об'єкти, а не
 * реактивні джерела. Computed, що читає лише їх, не має від чого
 * перерахуватись і застигає назавжди. Виміряно на зібраній сторінці:
 * текст у полі змінювався, а лічильник показував 164/600 і не рухався.
 *
 * Власна реактивність @tiptap/vue-3 тут не рятує — вона дебаунсена через
 * два вкладені requestAnimationFrame, тож у невидимій вкладці не спрацьовує
 * взагалі. Це той самий клас артефакту, що вже описаний у CLAUDE.md
 * для <Transition>.
 */
const uiTick = ref(0)

const l = provideRteLabels(() => props.labels)
const toolbar = ref<InstanceType<typeof RteToolbar> | null>(null)

/** Значення моделі, яке редактор зараз показує: останнє віддане або останнє прийняте. */
let shown = props.modelValue ?? ''

/*
 * ClientOnly тут НЕ потрібен, і це перевірено, а не припущено.
 *
 * useEditor створює Editor усередині onMounted, а EditorContent на сервері
 * рендерить порожній <div>. Тобто надісланий HTML і перший клієнтський
 * рендер збігаються — гідрація чиста. Обгортка в ClientOnly не лише зайва,
 * а й шкідлива: це специфіка Nuxt, а бібліотеку копіюють і у Vite-проєкти.
 */
const editor = useEditor({
  content: shown,
  parseOptions: parseOptionsFor(shown),
  editable: isEditable.value,
  extensions: createRteExtensions({
    placeholder: () => uiText(props.placeholder),
    maxChars: () => props.maxChars,
    mode: () => props.mode,
    uploadingLabel: () => l.value.imageUploading,
    onLink: () => {
      toolbar.value?.openLink()
      return !!toolbar.value
    },
    onToolbar: () => {
      toolbar.value?.focus()
      return !!toolbar.value
    },
  }),
  /*
   * Функція, а не об'єкт: ProseMirror викликає її на кожне оновлення, тож
   * назва й стан не застигають на значеннях часу монтування. Раніше їх
   * дописували в DOM ззовні, і перша ж літера затирала зміну старою назвою.
   */
  editorProps: {
    attributes: rootAttributes,
    /*
     * ProseMirror гасить Escape завжди, хоч сам нічого з ним не робить, — і
     * модалка, у якій стоїть редактор, на нього не закривалася. `true` лишає
     * клавішу сторінці.
     */
    handleDOMEvents: { keydown: (_view, event) => event.key === 'Escape' },
  },
  onUpdate: ({ editor: instance }) => {
    shown = instance.getHTML()
    emit('update:modelValue', shown)
  },
  // transaction, а не update: update не спрацьовує на зміну лише виділення,
  // а стан кнопок тулбара від нього залежить.
  onTransaction: () => (uiTick.value += 1),
  onFocus: () => emit('focus'),
  onBlur: () => emit('blur'),
})

function rootAttributes(): Record<string, string> {
  return {
    /*
     * ui-prose — той самий клас, що й у UiProse. Це і є контракт WYSIWYG: якби
     * оформлення жило у scoped-стилях редактора, публічній сторінці довелося
     * б мати власну копію — і копії розійшлися б за тиждень.
     *
     * max-md:text-[16px]: iOS Safari зумує сторінку при фокусі на
     * будь-якому редагованому елементі з font-size < 16px, і contenteditable
     * тут не виняток. Корінь сайту 15px, тож без цього кожен дотик до
     * редактора на iPhone збільшував сторінку. Заголовки в ui-prose — у em,
     * тож масштабуються разом.
     *
     * Відступи й висота — на самому полі, а не на обгортці: клік у порожнє
     * місце під текстом має ставити курсор, а не зникати безслідно.
     */
    class: 'ui-prose px-4 py-3 focus:outline-none max-md:text-[16px]',
    style: `min-height: ${props.minHeight}`,
    // Без ролі скрінрідер бачив безіменну групу абзаців, а не поле вводу.
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-label': uiText(props.ariaLabel),
    ...(props.maxChars ? { 'aria-describedby': counterId } : {}),
    ...(props.disabled ? { 'aria-disabled': 'true' } : {}),
    // tabindex: нередаговане поле випадає з Tab, а прочитати й прокрутити
    // його з клавіатури треба.
    ...(props.readonly && !props.disabled ? { 'aria-readonly': 'true', tabindex: '0' } : {}),
  }
}

/*
 * Зовнішня зміна значення. Відлуння власного emit пропускається до розбору:
 * інакше кожна літера розбирала б увесь документ удруге.
 */
watch(
  () => props.modelValue,
  (value) => {
    const next = value ?? ''
    if (!editor.value || next === shown) return
    shown = next
    if (showOutsideHtml(editor.value, next)) uiTick.value += 1
  },
)

/*
 * Стан, назва й плейсхолдер: `setEditable` заразом змушує ProseMirror
 * перечитати атрибути. `false` — без події update: типово TipTap шле її на
 * кожну зміну editable, і форма, що вимикає поле на час збереження,
 * отримувала «правку», якої ніхто не робив.
 */
watch(
  () => [isEditable.value, uiText(props.placeholder), rootAttributes()],
  () => editor.value?.setEditable(isEditable.value, false),
)

const charCount = computed(() => {
  // Читаємо uiTick першим: саме він робить цей computed залежним від
  // транзакцій редактора.
  void uiTick.value
  return editor.value ? textLength(editor.value.state.doc) : 0
})

const uploads = useRteUploads({
  editor: () => editor.value,
  upload: () => props.uploadImage,
  allowed: () => props.mode === 'full',
  editable: () => isEditable.value,
})
const { pending, notice } = uploads

const focusText = () => editor.value?.view.focus()

/**
 * TipTap ставить поле на сторінку на мить пізніше, ніж монтується компонент:
 * `focus()` з `onMounted` сторінки чи щойно відкритої модалки ще не мав куди
 * стати й мовчки губився. Подія `create` настає, коли поле вже на місці.
 */
function focus() {
  const instance = editor.value
  if (!instance || instance.view.dom.isConnected) focusText()
  else instance.once('create', focusText)
}

/** Кнопка зникає разом із повідомленням: з клавіатури фокус упав би на початок сторінки. */
function closeNotice(event: MouseEvent) {
  notice.value = null
  if (event.detail === 0) focusText()
}

/** Вимкнене поле не веде геть зі сторінки: форма навколо може саме зберігатися. */
function onContentClick(event: MouseEvent) {
  if (props.disabled && (event.target as Element).closest('a')) event.preventDefault()
}

defineExpose({
  /** Інстанс TipTap — для власних команд. До монтування — `undefined`. */
  editor,
  /** Ставить фокус у текст. Можна викликати вже з `onMounted`. */
  focus,
})
</script>

<template>
  <!-- border-line — в обох станах. Коли він був лише в гілці «увімкнено»,
       вимкнений редактор отримував межу кольору currentColor (типовий
       колір межі в Tailwind v4), тобто темнішу, ніж у активного. -->
  <div
    class="overflow-clip rounded-card border border-line bg-card transition-colors"
    :class="disabled ? 'opacity-50' : 'focus-within:border-accent-solid'"
    @dragover="uploads.onDragOver"
    @drop.capture="uploads.onDrop"
  >
    <slot name="toolbar" :editor="editor" :editable="isEditable">
      <RteToolbar
        ref="toolbar"
        :class="readonly && !disabled ? 'opacity-50' : ''"
        :editor="editor"
        :tick="uiTick"
        :mode="mode"
        :disabled="!isEditable"
        :can-upload="!!uploadImage"
        @files="(files, alt) => uploads.addFiles(files, { alt })"
      />
    </slot>

    <!-- capture: файли забираємо раніше за ProseMirror, решту вставляє він сам. -->
    <EditorContent
      :editor="editor"
      class="scrollbar-thin overflow-y-auto"
      :style="{ minHeight }"
      @click="onContentClick"
      @paste.capture="uploads.onPaste"
    />

    <!--
      Усе, що з'являється під час роботи, — ПІД текстом: рядок над ним зсував
      би текст з-під курсора. Обгортка статусу стоїть у DOM завжди, інакше
      скрінрідер не оголосив би того, що з'явилося разом із нею.
    -->
    <div
      class="flex items-center gap-2 text-xs"
      :class="maxChars || pending || notice ? 'border-t border-line bg-subtle px-3 py-1.5' : ''"
    >
      <div role="status" class="min-w-0 flex-1">
        <span v-if="pending" class="inline-flex items-center gap-2 text-muted">
          <span aria-hidden="true"><UiLoadingDots /></span>
          {{ l.imageUploading }}
        </span>
        <span v-else-if="notice" class="text-danger">{{ l[notice] }}</span>
      </div>
      <button
        v-if="notice && !pending"
        type="button"
        class="relative"
        :class="clearButtonClass"
        :aria-label="l.close"
        @mousedown.prevent
        @click="closeNotice"
      >
        <RteIcon name="close" />
      </button>
      <span
        v-if="maxChars"
        :id="counterId"
        class="shrink-0 tabular-nums"
        :class="charCount >= maxChars ? 'text-danger' : 'text-muted'"
      >
        {{ charCount }} / {{ maxChars }}
      </span>
    </div>
  </div>
</template>

<style>
/*
 * Блок НЕ scoped навмисно.
 *
 * Плейсхолдер, виділення й заготовки зображень малює сам ProseMirror через
 * декорації — у вузлів немає data-v-атрибута цього SFC, тож scoped-правило
 * до них не дійшло б.
 *
 * І без @apply: у Tailwind v4 він усередині <style> компонента вимагає
 * @reference на таблицю стилів проєкту, а шлях до неї в чужому проєкті
 * невідомий. Прості var(--token) працюють скрізь, де скопійовано tokens.css.
 */
.ui-prose p.is-editor-empty:first-child::before {
  content: attr(data-placeholder);
  float: left;
  height: 0;
  pointer-events: none;
  color: var(--ink-muted);
}

/* Виділення, поки фокус у формі посилання: видно, до чого вона стосується. */
.ui-prose .rte-selection,
.ui-prose .selectedCell::after {
  background-color: color-mix(in oklab, var(--accent-solid) 25%, transparent);
}

.ui-prose .selectedCell {
  position: relative;
}

.ui-prose .selectedCell::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.ui-prose .ProseMirror-selectednode {
  outline: 2px solid var(--accent-solid);
  outline-offset: 2px;
}

/* Курсор між блоками, де текстового рядка немає: типовий — чорний, у темній темі невидимий. */
.ui-prose .ProseMirror-gapcursor::after {
  border-top-color: var(--ink);
}

/* Місце зображення, що вантажиться. */
.ui-prose .rte-upload {
  display: inline-block;
  width: 6rem;
  height: 4rem;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-control);
  background-color: var(--bg-subtle);
  vertical-align: middle;
  animation: rte-upload 1.4s ease-in-out infinite;
}

@keyframes rte-upload {
  50% { opacity: 0.5; }
}

@media (prefers-reduced-motion: reduce) {
  .ui-prose .rte-upload { animation: none; }
}
</style>
