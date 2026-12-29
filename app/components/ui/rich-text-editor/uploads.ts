import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { Extension, type Editor } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { loneImageSrc, OUTSIDE } from './content'
import { normalizeImageSrc } from './href'

interface Placeholder {
  id: number
  pos: number
}

type PlaceholderAction = { add: Placeholder } | { remove: number }

const placeholdersKey = new PluginKey<Placeholder[]>('rteUploads')
let lastId = 0

const placeholderPos = (editor: Editor, id: number): number | undefined =>
  placeholdersKey.getState(editor.state)?.find((placeholder) => placeholder.id === id)?.pos

/**
 * Місця, де з'являться зображення, що вантажаться.
 *
 * Декорація, а не вузол: у документ не потрапляє нічого тимчасового, тож
 * збереження посеред завантаження не лишає в базі мертвої заготовки. Місце
 * їде разом із текстом, поки людина друкує вище; зникло разом з абзацом або з
 * усім документом — зображення вже нікуди ставити.
 */
export const UploadPlaceholders = Extension.create<{ label: () => string }>({
  name: 'uploadPlaceholders',
  addOptions() {
    return { label: () => '' }
  },
  addProseMirrorPlugins() {
    const { label } = this.options

    const render = () => {
      const element = document.createElement('span')
      element.className = 'rte-upload'
      element.setAttribute('role', 'img')
      element.setAttribute('aria-label', label())
      return element
    }

    return [
      new Plugin<Placeholder[]>({
        key: placeholdersKey,
        state: {
          init: () => [],
          apply(tr, current) {
            // Інший запис: старе завантаження не має влетіти в чужий документ.
            if (tr.getMeta(OUTSIDE)) return []
            const action = tr.getMeta(placeholdersKey) as PlaceholderAction | undefined
            /*
             * Надруковане в цьому ж місці стає ПІСЛЯ зображення: його вставили
             * раніше. А готове зображення — перед рештою своєї пачки.
             */
            const side = action ? 1 : -1
            const next = tr.docChanged
              ? current.flatMap(({ id, pos }) => {
                  const { pos: mapped, deletedAcross } = tr.mapping.mapResult(pos, side)
                  return deletedAcross ? [] : [{ id, pos: mapped }]
                })
              : current
            if (!action) return next
            return 'add' in action ? [...next, action.add] : next.filter(({ id }) => id !== action.remove)
          },
        },
        props: {
          decorations(state) {
            const placeholders = placeholdersKey.getState(state)
            if (!placeholders?.length) return null
            return DecorationSet.create(
              state.doc,
              placeholders.map(({ id, pos }) => Decoration.widget(pos, render, { side: -1, key: String(id) })),
            )
          },
        },
      }),
    ]
  },
})

/** Ключі підписів: причина, з якої файл не потрапив у документ. */
export type RteNotice = 'imageUploadError' | 'imageOnly' | 'imageByUrlOnly' | 'filesRejected'

interface UploadOptions {
  editor: () => Editor | undefined
  upload: () => ((file: File) => Promise<string>) | undefined
  /** Чи дозволяє режим зображення взагалі. */
  allowed: () => boolean
  editable: () => boolean
}

/** Завантаження зображень: кнопка, вставка з буфера й перетягування — один шлях. */
export function useRteUploads({ editor, upload, allowed, editable }: UploadOptions): {
  pending: Ref<number>
  notice: Ref<RteNotice | null>
  addFiles: (files: File[], options?: { at?: number; alt?: string }) => void
  onPaste: (event: ClipboardEvent) => void
  onDragOver: (event: DragEvent) => void
  onDrop: (event: DragEvent) => void
} {
  const pending = ref(0)
  const notice = ref<RteNotice | null>(null)
  let alive = true
  onBeforeUnmount(() => (alive = false))

  /*
   * Поле вимкнули посеред завантаження (форма зберігається) — зображення
   * чекає, доки його знову ввімкнуть. Інакше документ змінювався б у полі, яке
   * людина не може редагувати, а втратити вже завантажене — ще гірше.
   */
  let waiting: Array<() => void> = []
  watch(editable, (value) => {
    if (!value) return
    const ready = waiting
    waiting = []
    ready.forEach((resolve) => resolve())
  })
  const whenEditable = () => (editable() ? Promise.resolve() : new Promise<void>((resolve) => waiting.push(resolve)))

  async function send(file: File, uploadImage: (file: File) => Promise<string>): Promise<string | null> {
    try {
      const src = await uploadImage(file)
      // data: роздув би кожне збереження документа на мегабайти.
      if (typeof src !== 'string' || !src || /^\s*data:/i.test(src)) throw new Error('uploadImage has to resolve to a URL')
      return src
    } catch (error) {
      console.error('[rich-text-editor]', error)
      notice.value = 'imageUploadError'
      return null
    }
  }

  /** `before` — попереднє зображення з тієї ж пачки: швидший файл не має стати першим. */
  async function place(id: number, uploaded: Promise<string | null>, alt: string, before: Promise<void>): Promise<void> {
    const src = await uploaded
    await before
    await whenEditable()
    pending.value -= 1
    const instance = editor()
    if (!alive || !instance || instance.isDestroyed) return
    const at = placeholderPos(instance, id)
    const tr = instance.state.tr.setMeta(placeholdersKey, { remove: id })
    if (src && at !== undefined) tr.replaceRangeWith(at, at, instance.schema.nodes.image!.create({ src, alt }))
    instance.view.dispatch(tr)
  }

  function addFiles(files: File[], options: { at?: number; alt?: string } = {}) {
    const instance = editor()
    if (!instance || !editable() || !files.length) return
    const uploadImage = upload()
    const images = files.filter((file) => file.type.startsWith('image/'))
    notice.value = !allowed() ? 'filesRejected' : !uploadImage ? 'imageByUrlOnly' : images.length < files.length ? 'imageOnly' : null
    if (!uploadImage || !allowed()) return

    const pos = options.at ?? instance.state.selection.to
    let last = Promise.resolve()
    for (const file of images) {
      const id = (lastId += 1)
      instance.view.dispatch(instance.state.tr.setMeta(placeholdersKey, { add: { id, pos } }))
      pending.value += 1
      last = place(id, send(file, uploadImage), options.alt ?? '', last)
    }
  }

  function onPaste(event: ClipboardEvent) {
    const files = Array.from(event.clipboardData?.files ?? [])
    if (!files.length || !editable()) return
    /*
     * Excel і Word кладуть у буфер і таблицю, і її знімок. Людина копіювала
     * комірки, а не картинку, тож текст важливіший за файл. Скопійоване з
     * браузера зображення — теж HTML, але там, крім `<img>`, нічого немає: без
     * `uploadImage` його за адресою вставить сам редактор.
     */
    const html = event.clipboardData?.getData('text/html') ?? ''
    if (html) {
      const src = loneImageSrc(html)
      if (src === null || (!upload() && normalizeImageSrc(src))) return
    }
    event.preventDefault()
    addFiles(files)
  }

  /** Файли з-поза сторінки. Перетягування всередині редактора веде сам ProseMirror. */
  const carriesFiles = (event: DragEvent) =>
    !!event.dataTransfer?.types.includes('Files') && !editor()?.view.dragging

  function onDragOver(event: DragEvent) {
    if (!carriesFiles(event)) return
    // Без цього браузер на дроп відкрив би файл замість сторінки з незбереженою формою.
    event.preventDefault()
    if (!editable()) event.dataTransfer!.dropEffect = 'none'
  }

  function onDrop(event: DragEvent) {
    if (!carriesFiles(event)) return
    // Зображення з іншої сторінки без `uploadImage` вставить сам редактор, за адресою.
    const src = loneImageSrc(event.dataTransfer?.getData('text/html') ?? '')
    if (src && !upload() && allowed() && editable() && normalizeImageSrc(src)) return
    event.preventDefault()
    const at = editor()?.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
    addFiles(Array.from(event.dataTransfer?.files ?? []), { at })
  }

  return { pending, notice, addFiles, onPaste, onDragOver, onDrop }
}
