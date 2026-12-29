/**
 * Чисті функції вибору UiMultiSelect.
 *
 * Винесено з toggleOption і clearAll в UiMultiSelect.vue, щоб перевіряти
 * поведінку (стабільний порядок віддачі, фільтроване знімання) тестом,
 * а не рендером: компонент викликає функції зі своїм станом.
 */

/** Пункт списку мультиселекту. Джерело істини — UiMultiSelect.vue. */
export interface MultiSelectOption {
  value: string | number
  label: string
  disabled?: boolean
}

/**
 * Порядок віддачі = порядок options, а не порядок кліків: споживач
 * отримує стабільний масив, навіть коли клікає з кінця списку.
 */
export function orderSelection(options: MultiSelectOption[], selectedSet: Set<string | number>): (string | number)[] {
  return options.filter((o) => selectedSet.has(o.value)).map((o) => o.value)
}

/**
 * Новий вибір у порядку options. Обрані значення, яких серед `options` немає
 * (статус пішов в архів, пункт знайшов попередній запит на сервері), лишаються
 * на своїх місцях: збереження форми не має губити їх лише тому, що людина
 * клацнула сусідній пункт.
 */
export function mergeSelection(
  options: MultiSelectOption[],
  selectedSet: Set<string | number>,
  previous: (string | number)[],
): (string | number)[] {
  const known = new Set(options.map((o) => o.value))
  const next = orderSelection(options, selectedSet)
  previous.forEach((value, index) => {
    if (selectedSet.has(value) && !known.has(value)) next.splice(index, 0, value)
  })
  return next
}

/**
 * «Зняти все» з активним пошуком: знімаються лише відфільтровані пункти,
 * вибране поза фільтром має вижити.
 */
export function clearFiltered(
  internalValue: (string | number)[],
  filteredOptions: MultiSelectOption[],
): (string | number)[] {
  const filteredSet = new Set(filteredOptions.map((o) => o.value))
  return internalValue.filter((v) => !filteredSet.has(v))
}
