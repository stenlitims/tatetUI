<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import UiDrawer from '../UiDrawer.vue'
import RteColorPalette from './RteColorPalette.vue'
import RteImageForm from './RteImageForm.vue'
import RteLinkForm from './RteLinkForm.vue'
import RteMenu from './RteMenu.vue'
import RtePopover from './RtePopover.vue'
import RteSheet from './RteSheet.vue'
import RteBar from './shared/RteBar.vue'
import RteIcon from './shared/RteIcon.vue'
import RteIconBtn from './shared/RteIconBtn.vue'
import { removeLink, setImage, setLink, setMarker, setTextColor, useRteActions, type RteAction, type RteCommand } from './actions'
import { useRteLabels } from './labels'
import { MARKER_COLORS, TEXT_COLORS } from './palette'

const props = defineProps<{
  editor: Editor | undefined
  /** Лічильник транзакцій із кореня — робить стан кнопок реактивним. */
  tick: number
  mode: 'simple' | 'full'
  disabled?: boolean
  /** Застосунок уміє приймати файли (`uploadImage`). */
  canUpload: boolean
}>()

const emit = defineEmits<{
  /** Файли, обрані у формі зображення. */
  files: [files: File[], alt: string]
}>()

defineSlots<Record<string, never>>()

const l = useRteLabels()
const actions = useRteActions(() => props.editor, () => props.tick, l)
const { history, paragraph, paragraphStyles, headings, blockName, inCode, marks, scripts, link, image, textColor, marker, clear, lists, blocks, plainQuote, quotes, aligns, table } = actions

const isFull = computed(() => props.mode === 'full')
const alignIcon = computed(() => aligns.value.find((action) => action.active)?.icon ?? 'alignLeft')

/* ------------------------------------------------------------------ */
/*  Команди                                                            */
/* ------------------------------------------------------------------ */

function focusText() {
  props.editor?.view.focus()
}

function exec(command: RteCommand) {
  if (!props.editor || props.disabled) return
  command(props.editor.chain()).run()
}

/**
 * Кнопка ряду. Мишею — фокус у тексті, можна друкувати далі. З клавіатури
 * (`detail === 0`) він лишається на кнопці: жирний і курсив поспіль — це два
 * натиски, а не дві подорожі від тексту до панелі.
 */
function press(action: RteAction, event: MouseEvent) {
  exec(action.run)
  if (event.detail > 0 || action.leaves) focusText()
}

/** Пункт меню чи форма: панель закрилася, далі — текст. */
function finish(command: RteCommand) {
  exec(command)
  focusText()
}

/* ------------------------------------------------------------------ */
/*  Панелі                                                             */
/* ------------------------------------------------------------------ */

const panels = reactive({ link: false, image: false, textColor: false, marker: false })
const bar = ref<InstanceType<typeof RteBar> | null>(null)
const phoneBar = ref<InstanceType<typeof RteBar> | null>(null)

const closePanels = () => Object.assign(panels, { link: false, image: false, textColor: false, marker: false })

/** Спершу команда й фокус, потім закриття: інакше поповер повернув би фокус на свою кнопку. */
function submit(command: RteCommand) {
  finish(command)
  closePanels()
}

function upload(files: File[], alt: string) {
  emit('files', files, alt)
  focusText()
  closePanels()
}

/* ------------------------------------------------------------------ */
/*  Шторка на телефоні                                                 */
/* ------------------------------------------------------------------ */

const sheetOpen = ref(false)
const sheetView = ref<'link' | 'image' | null>(null)
const sheetTitle = computed(() => (sheetView.value ? l.value[sheetView.value] : l.value.formatting))

function openSheet(view: 'link' | null = null) {
  sheetView.value = view
  sheetOpen.value = true
}

function leaveSheet() {
  sheetOpen.value = false
  // Пастка фокуса шторки спершу повертає його туди, звідки шторку відкрили.
  void nextTick(focusText)
}

function onSheetExec(command: RteCommand, leave: boolean) {
  exec(command)
  if (leave) leaveSheet()
}

function onSheetFiles(files: File[], alt: string) {
  emit('files', files, alt)
  leaveSheet()
}

// Поле вимкнули з відкритою шторкою. Меню й поповери закриваються самі.
watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) sheetOpen.value = false
  },
)

defineExpose({
  /** Відкриває форму посилання (Mod+K). */
  openLink() {
    if (props.disabled || inCode.value) return
    if (bar.value?.isShown()) panels.link = true
    else openSheet('link')
  },
  /** Фокус на панель (Alt+F10). */
  focus: () => (bar.value?.isShown() ? bar.value : phoneBar.value)?.focus(),
})

/*
 * Лінія ліворуч від кожної групи. Група, що почала новий рядок, стоїть на
 * самому краю, а ряд зсунуто на піксель за нього — і лінія обрізається разом
 * із краєм. Так роздільник ніколи не висить на початку чи в кінці рядка,
 * скільки б рядків не вийшло.
 */
const groupClass =
  'relative flex items-center gap-0.5 pl-1.5 before:absolute before:top-1/2 before:left-0 before:h-5 before:w-px before:-translate-y-1/2 before:bg-line'
</script>

<template>
  <!-- role="presentation": <fieldset> потрібен лише заради disabled, а назву
       й роль має сама панель інструментів. -->
  <fieldset role="presentation" :disabled="disabled" class="m-0 min-w-0 border-0 border-b border-line bg-subtle p-0">
    <!-- Десктоп: повний ряд -->
    <RteBar ref="bar" :label="l.formatting" class="hidden overflow-clip md:block">
      <div class="-ml-px flex flex-wrap gap-x-1.5 gap-y-1 py-1.5 pr-1.5">
        <div :class="groupClass">
          <RteIconBtn v-for="action in history" :key="action.label" :icon="action.icon!" :title="action.label" :disabled="action.disabled" @click="press(action, $event)" />
        </div>

        <div :class="groupClass">
          <RteMenu
            :label="l.blockStyle"
            :disabled="disabled"
            :groups="isFull ? [[paragraph, ...paragraphStyles], headings] : [[paragraph, ...headings]]"
            width="13rem"
            @run="finish($event.run)"
            @text="focusText"
          >
            <template #default="{ attrs }">
              <button
                type="button"
                v-bind="attrs"
                class="flex h-8 w-32 items-center gap-1 rounded-control pl-2 pr-1.5 text-left text-sm text-ink transition-colors enabled:hover:bg-hover disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-hover pointer-coarse:h-12"
                :title="l.blockStyle"
                :aria-label="`${l.blockStyle}: ${blockName}`"
                @mousedown.prevent
              >
                <span class="min-w-0 flex-1 truncate">{{ blockName }}</span>
                <RteIcon name="chevronDown" size="sm" class="opacity-70" />
              </button>
            </template>
          </RteMenu>
        </div>

        <div :class="groupClass">
          <RteIconBtn
            v-for="action in isFull ? [...marks, ...scripts] : marks"
            :key="action.label"
            :icon="action.icon!"
            :title="action.label"
            :active="action.active"
            :disabled="action.disabled"
            @click="press(action, $event)"
          />
        </div>

        <div v-if="isFull" :class="groupClass">
          <RtePopover
            v-model:open="panels.textColor"
            icon="textColor"
            :title="l.textColor"
            :bar-color="textColor"
            :disabled="disabled || inCode"
            caret
            @text="focusText"
          >
            <RteColorPalette :label="l.textColor" :colors="TEXT_COLORS" :current="textColor" @select="submit(setTextColor($event))" />
          </RtePopover>
          <RtePopover
            v-model:open="panels.marker"
            icon="highlight"
            :title="l.highlight"
            :bar-color="marker"
            :disabled="disabled || inCode"
            caret
            @text="focusText"
          >
            <RteColorPalette :label="l.highlight" :colors="MARKER_COLORS" :current="marker" @select="submit(setMarker($event))" />
          </RtePopover>
        </div>

        <div :class="groupClass">
          <RtePopover
            v-model:open="panels.link"
            icon="link"
            :title="l.link"
            :active="link.active"
            :disabled="disabled || inCode"
            width="20rem"
            initial-focus="input"
            @text="focusText"
          >
            <RteLinkForm v-bind="link" @apply="submit(setLink($event.href, $event.newTab, $event.text))" @remove="submit(removeLink)" />
          </RtePopover>
          <template v-if="isFull">
            <RtePopover
              v-model:open="panels.image"
              icon="image"
              :title="l.image"
              :active="image.active"
              :disabled="disabled || inCode"
              width="22rem"
              initial-focus="input"
              @text="focusText"
            >
              <RteImageForm v-bind="image" :can-upload="canUpload" @apply="submit(setImage($event.src, $event.alt))" @files="upload" />
            </RtePopover>
            <!-- Поза таблицею кнопка вставляє її одразу, в таблиці — стає меню дій. -->
            <RteMenu :label="l.table" :groups="table.groups" :disabled="disabled" @run="finish($event.run)" @text="focusText">
              <template #default="{ attrs }">
                <RteIconBtn
                  v-bind="attrs"
                  icon="table"
                  :title="table.inside ? l.table : l.insertTable"
                  :active="table.inside"
                  :caret="table.inside"
                  @click="!table.inside && press(table.insert, $event)"
                />
              </template>
            </RteMenu>
          </template>
        </div>

        <div :class="groupClass">
          <RteIconBtn v-for="action in lists" :key="action.label" :icon="action.icon!" :title="action.label" :active="action.active" @click="press(action, $event)" />
          <RteMenu v-if="isFull" :label="l.blockquote" :disabled="disabled" :groups="[quotes.types, quotes.options]" @run="finish($event.run)" @text="focusText">
            <template #default="{ attrs }">
              <RteIconBtn v-bind="attrs" icon="blockquote" :title="l.blockquote" :active="quotes.inside" caret />
            </template>
          </RteMenu>
          <RteIconBtn v-else icon="blockquote" :title="plainQuote.label" :active="plainQuote.active" @click="press(plainQuote, $event)" />
          <RteIconBtn v-for="action in blocks" :key="action.label" :icon="action.icon!" :title="action.label" :active="action.active" @click="press(action, $event)" />
        </div>

        <div :class="groupClass">
          <RteMenu v-if="isFull" :label="l.align" :disabled="disabled" :groups="[aligns]" @run="finish($event.run)" @text="focusText">
            <template #default="{ attrs }">
              <RteIconBtn v-bind="attrs" :icon="alignIcon" :title="l.align" caret />
            </template>
          </RteMenu>
          <RteIconBtn :icon="clear.icon!" :title="clear.label" @click="press(clear, $event)" />
        </div>
      </div>
    </RteBar>

    <!--
      Мобільний: у ряду — найчастіше, решта — у шторці.
      Двадцять кнопок по 44px на телефон не поміщаються ніяк, а зменшувати
      їх до розміру десктопних означає зробити тулбар незручним саме там,
      де точність дотику найгірша. Скасування — перше: Ctrl+Z на телефоні немає.
      Список і посилання з'являються, коли для них є місце: у вузькій модалці
      вони випихали б за край кнопку «Ще».
    -->
    <RteBar ref="phoneBar" :label="l.formatting" class="@container flex items-center gap-2 px-2 py-1.5 md:hidden">
      <RteIconBtn
        v-for="action in [...history.slice(0, 1), ...marks.slice(0, 2)]"
        :key="action.label"
        size="row"
        :icon="action.icon!"
        :title="action.label"
        :active="action.active"
        :disabled="action.disabled"
        @click="press(action, $event)"
      />
      <span v-for="action in lists.slice(0, 1)" :key="action.label" class="hidden @3xs:contents">
        <RteIconBtn size="row" :icon="action.icon!" :title="action.label" :active="action.active" @click="press(action, $event)" />
      </span>
      <span class="hidden @2xs:contents">
        <RteIconBtn size="row" icon="link" :title="l.link" :active="link.active" :disabled="inCode" @click="openSheet('link')" />
      </span>
      <RteIconBtn size="row" class="ml-auto" icon="more" :title="l.more" aria-haspopup="dialog" :aria-expanded="sheetOpen" @click="openSheet()" />
    </RteBar>

    <UiDrawer
      v-model="sheetOpen"
      position="bottom"
      size="auto"
      :title="sheetTitle"
      :initial-focus="sheetView ? 'input' : undefined"
      close-on-backdrop
    >
      <RteSheet v-model:view="sheetView" :actions="actions" :mode="mode" :can-upload="canUpload" @exec="onSheetExec" @files="onSheetFiles" />
    </UiDrawer>
  </fieldset>
</template>
