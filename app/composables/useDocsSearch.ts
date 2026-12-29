import { ref, shallowRef } from 'vue'
import { docsNav } from '~/config/docsNav'
import type { DocsSearch, SearchHit, SearchSection } from '~/utils/docsSearchIndex'

const isOpen = ref(false)
const isReady = ref(false)
const error = ref<string | null>(null)

const engine = shallowRef<DocsSearch | null>(null)

let loading: Promise<void> | null = null

async function buildIndex() {
  const [{ createDocsSearch }, sections] = await Promise.all([
    import('~/utils/docsSearchIndex'),
    $fetch<SearchSection[]>('/api/search.json'),
  ])

  const aliases = Object.fromEntries(
    docsNav.flatMap((group) => group.items.map((item) => [item.to, item.aliases])),
  )
  engine.value = createDocsSearch(sections, aliases)
  isReady.value = true
}

/**
 * Пошук по документації.
 *
 * Індекс і сам MiniSearch підвантажуються ЛИШЕ при першому відкритті —
 * бібліотека й понад 90 КБ стисненого JSON не мають їхати на сторінку, де
 * пошук так і не відкрили. Повторні виклики чекають на ту саму обіцянку, тож
 * паралельні відкриття не тягнуть індекс двічі.
 */
export function useDocsSearch() {
  /*
   * Невдача мусить скидати `loading`, інакше пошук глухне НАЗАВЖДИ.
   *
   * Поки проміс лишався в змінній, кожен наступний ensureIndex() повертав
   * той самий уже відхилений об'єкт: isReady ніколи не ставав true, а
   * викликають це через `void open()` — тобто відмова була ще й мовчазна.
   * Користувач бачив модалку, яка назавжди пише «Введіть щонайменше дві
   * літери», і жодного способу дізнатися, що індекс просто не завантажився.
   *
   * await всередині try, а не `return loading`: інакше паралельні виклики
   * дістали б сирий відхилений проміс в обхід цього ж обробника.
   */
  async function ensureIndex() {
    if (isReady.value) return

    if (!loading) {
      error.value = null
      loading = buildIndex()
    }

    try {
      await loading
    } catch (cause) {
      loading = null
      error.value = 'Не вдалося завантажити індекс пошуку.'
      console.error('[docs-search] індекс не завантажився', cause)
    }
  }

  const search = (query: string, limit?: number): SearchHit[] => engine.value?.(query, limit) ?? []

  async function open() {
    isOpen.value = true
    await ensureIndex()
  }

  return {
    isOpen,
    isReady,
    error,
    open,
    /** Повторна спроба після невдалого завантаження індексу. */
    retry: ensureIndex,
    close: () => (isOpen.value = false),
    search,
  }
}
