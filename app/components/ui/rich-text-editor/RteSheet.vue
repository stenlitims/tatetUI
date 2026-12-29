<script setup lang="ts">
import { nextTick, ref } from 'vue'
import RteActionList from './RteActionList.vue'
import RteColorPalette from './RteColorPalette.vue'
import RteImageForm from './RteImageForm.vue'
import RteLinkForm from './RteLinkForm.vue'
import RteIcon from './shared/RteIcon.vue'
import RteIconBtn from './shared/RteIconBtn.vue'
import { removeLink, setImage, setLink, setMarker, setTextColor, type RteAction, type RteActions, type RteCommand } from './actions'
import { useRteLabels } from './labels'
import { MARKER_COLORS, TEXT_COLORS } from './palette'

/**
 * Уміст шторки «Ще» на телефоні: усе, що вміє десктопний ряд, тими самими
 * діями. Перемикачі лишають її відкритою — тексту за нею видно, — а вставка,
 * форми й видалення закривають: далі людина працює вже з текстом.
 */
const props = defineProps<{
  /** Дії редактора, спільні з десктопним рядом. */
  actions: RteActions
  mode: 'simple' | 'full'
  canUpload: boolean
  /** Форма замість списку дій. Через `v-model:view`. */
  view: 'link' | 'image' | null
}>()

const emit = defineEmits<{
  /** `leave` — після команди закрити шторку й повернутися в текст. */
  exec: [command: RteCommand, leave: boolean]
  files: [files: File[], alt: string]
  'update:view': [view: 'link' | 'image' | null]
}>()

defineSlots<Record<string, never>>()

const l = useRteLabels()
const root = ref<HTMLElement | null>(null)

const run = (action: RteAction) => emit('exec', action.run, !!action.leaves)
const leave = (command: RteCommand) => emit('exec', command, true)

async function show(next: 'link' | 'image' | null) {
  const previous = props.view
  emit('update:view', next)
  await nextTick()
  // Кнопка, яку щойно натиснули, зникла разом зі списком — і фокус із нею.
  root.value?.querySelector<HTMLElement>(next ? 'input' : `[data-rte-form="${previous}"]`)?.focus()
}
</script>

<template>
  <div ref="root" class="space-y-5">
    <template v-if="view">
      <button
        type="button"
        class="-ml-2 inline-flex h-12 items-center gap-1 rounded-control px-2 text-base text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        @click="show(null)"
      >
        <RteIcon name="chevronLeft" />
        {{ l.back }}
      </button>
      <RteLinkForm
        v-if="view === 'link'"
        v-bind="actions.link.value"
        @apply="leave(setLink($event.href, $event.newTab, $event.text))"
        @remove="leave(removeLink)"
      />
      <RteImageForm
        v-else
        v-bind="actions.image.value"
        :can-upload="canUpload"
        @apply="leave(setImage($event.src, $event.alt))"
        @files="(files, alt) => emit('files', files, alt)"
      />
    </template>

    <template v-else>
      <!-- Дії таблиці — перші: курсор уже в ній. -->
      <section v-if="actions.table.value.inside">
        <h3 class="mb-2 text-sm font-medium text-muted">{{ l.table }}</h3>
        <RteActionList :groups="actions.table.value.groups" @run="run" />
      </section>

      <div class="flex flex-wrap gap-1.5">
        <RteIconBtn
          v-for="action in [...actions.marks.value, ...(mode === 'full' ? actions.scripts.value : [])]"
          :key="action.label"
          size="sheet"
          :icon="action.icon!"
          :title="action.label"
          :active="action.active"
          :disabled="action.disabled"
          @click="run(action)"
        />
      </div>

      <section>
        <h3 class="mb-2 text-sm font-medium text-muted">{{ l.blockStyle }}</h3>
        <RteActionList
          :groups="[[actions.paragraph.value, ...(mode === 'full' ? actions.paragraphStyles.value : [])], actions.headings.value]"
          @run="run"
        />
      </section>

      <section>
        <h3 class="mb-2 text-sm font-medium text-muted">{{ l.insert }}</h3>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="form in mode === 'full' ? (['link', 'image'] as const) : (['link'] as const)"
            :key="form"
            type="button"
            :data-rte-form="form"
            class="inline-flex h-12 items-center gap-2 rounded-control border px-3.5 text-base transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
            :class="actions[form].value.active ? 'border-accent-solid bg-primary-50 text-accent' : 'border-line text-ink active:bg-hover'"
            :disabled="actions.inCode.value"
            @click="show(form)"
          >
            <RteIcon :name="form" />
            {{ l[form] }}
          </button>
          <RteActionList v-if="mode === 'full' && !actions.table.value.inside" :groups="[[actions.table.value.insert]]" @run="run" />
          <RteActionList :groups="[actions.lists.value, actions.blocks.value]" @run="run" />
        </div>
      </section>

      <section>
        <h3 class="mb-2 text-sm font-medium text-muted">{{ l.blockquote }}</h3>
        <RteActionList v-if="mode === 'full'" :groups="[actions.quotes.value.types, actions.quotes.value.options]" @run="run" />
        <RteActionList v-else :groups="[[actions.plainQuote.value]]" @run="run" />
      </section>

      <template v-if="mode === 'full'">
        <section>
          <h3 class="mb-2 text-sm font-medium text-muted">{{ l.align }}</h3>
          <div class="flex flex-wrap gap-1.5">
            <RteIconBtn
              v-for="action in actions.aligns.value"
              :key="action.label"
              size="sheet"
              :icon="action.icon!"
              :title="action.label"
              :active="action.active"
              @click="run(action)"
            />
          </div>
        </section>
        <section>
          <h3 class="mb-2 text-sm font-medium text-muted">{{ l.textColor }}</h3>
          <RteColorPalette large :label="l.textColor" :colors="TEXT_COLORS" :current="actions.textColor.value" @select="emit('exec', setTextColor($event), false)" />
        </section>
        <section>
          <h3 class="mb-2 text-sm font-medium text-muted">{{ l.highlight }}</h3>
          <RteColorPalette large :label="l.highlight" :colors="MARKER_COLORS" :current="actions.marker.value" @select="emit('exec', setMarker($event), false)" />
        </section>
      </template>

      <RteActionList :groups="[actions.history.value, [actions.clear.value]]" @run="run" />
    </template>
  </div>
</template>
