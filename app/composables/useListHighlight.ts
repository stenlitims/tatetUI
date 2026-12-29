import { computed, ref } from 'vue'

interface HighlightOption {
  value: string | number
  disabled?: boolean
}

/**
 * Підсвічений пункт списку для UiSelect, UiCombobox і UiMultiSelect: той, що
 * його обере Enter і на який вказує `aria-activedescendant`.
 *
 * Пам'ятаємо ЗНАЧЕННЯ пункту, а не номер рядка. Поки список відкритий,
 * `options` міняються самі — відповідь сервера, новий запис із сокета, — і
 * той самий номер показував уже на сусідній пункт або за кінець списку: Enter
 * обирав не те, що людина підсвітила.
 *
 * Доки нічого не підсвічено (або пункт зник зі списку), активний перший
 * доступний. `options` віддає рядки, які ЗАРАЗ на екрані: порожній масив, коли
 * список закритий чи вантажиться, — тоді й обирати нічого.
 */
export function useListHighlight<T extends HighlightOption>(options: () => T[]) {
  const active = ref<string | number | null>(null)

  /** Номер першого (або останнього) доступного пункту, -1 — таких немає. */
  function edge(fromEnd = false): number {
    const enabled = options().map((option) => !option.disabled)
    return fromEnd ? enabled.lastIndexOf(true) : enabled.indexOf(true)
  }

  const index = computed(() => {
    const found = options().findIndex((option) => option.value === active.value && !option.disabled)
    return found >= 0 ? found : edge()
  })

  /** Номер наступного доступного пункту в цей бік: по колу, повз вимкнені. */
  function next(step: 1 | -1): number {
    const list = options()
    let position = index.value
    for (let count = 0; count < list.length; count++) {
      position = (position + step + list.length) % list.length
      if (!list[position]?.disabled) return position
    }
    return -1
  }

  /** Підсвітити пункт за номером; без номера — знову перший доступний. */
  function highlight(position = -1) {
    active.value = options()[position]?.value ?? null
  }

  return { active, index, edge, next, highlight }
}
