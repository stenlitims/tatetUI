import { nextTick, onActivated, onDeactivated, onMounted, shallowRef, watch, type ShallowRef } from 'vue'

/**
 * Готовність `<Teleport to="body">` плаваючої панелі чи оверлея: вмикається,
 * коли панель відкривають уперше, а не в `onMounted`.
 *
 * На сервері Teleport вимкнений — SSR і гідратація збігаються. Раніше його
 * вмикали в `onMounted`, і кожен екземпляр одразу після монтування
 * рендерився вдруге — разом зі слотом-тригером. З меню, підказкою чи
 * селектом у кожному рядку довгого списку це подвоювало вартість появи
 * списку. Поки панель закрита, телепортувати нічого.
 *
 * Спостерігач — `flush: 'pre'`: прапорець стає `true` ДО рендеру, що вперше
 * показує панель, тож вона одразу з'являється в `<body>`, а не на мить у
 * своєму місці в дереві (де `position: fixed` під предком із `transform`
 * поїхав би не туди).
 *
 * `<KeepAlive>` ховає сторінку, але телепортованого не чіпає: відкрита панель
 * лишалася в `<body>` поверх наступної сторінки. Тому на `onDeactivated`
 * Teleport вимикається — вміст повертається у приховане дерево, — а `close`
 * просить власника закрити панель. Без `close` або після відмови вона
 * з'явиться знову разом зі своєю сторінкою.
 *
 * ```ts
 * const teleportReady = useLazyTeleport(
 *   () => props.modelValue,
 *   () => emit('update:modelValue', false),
 * )
 * // <Teleport to="body" :disabled="!teleportReady">
 * ```
 */
export function useLazyTeleport(open: () => boolean, close?: () => void): ShallowRef<boolean> {
  const ready = shallowRef(false)
  let hidden = false

  const sync = () => {
    if (open() && !hidden) ready.value = true
  }

  watch(open, sync, { flush: 'pre' })
  // Панель, відкрита вже під час серверного рендеру, — одразу в <body>.
  onMounted(sync)

  onActivated(() => {
    hidden = false
    sync()
  })
  onDeactivated(() => {
    hidden = true
    ready.value = false
    // Аж після рендеру, що забрав панель із <body>: інакше анімація виходу
    // догравала б поверх нової сторінки.
    if (close) void nextTick(() => {
      if (hidden && open()) close()
    })
  })

  return ready
}
