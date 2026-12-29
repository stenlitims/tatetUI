import { nextTick, type Component } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountComponent } from './helpers/mountComponent'

/**
 * Клавіші з модифікатором належать браузеру.
 *
 * Alt+← (Windows) і Cmd+← (macOS) — це «Назад», Cmd+↑ і Ctrl+Home — на початок
 * сторінки. Компонент, який ловить стрілку й не дивиться на модифікатор, не
 * просто ламає ці команди: група перемикачів чи рейтинг ще й МІНЯЛИ значення,
 * коли людина хотіла повернутися на попередню сторінку.
 *
 * Помилка повторювалася в кожному новому обробнику, тож перевіряється на всіх
 * демо одразу, а не в тесті окремого компонента.
 */

const demos = import.meta.glob<{ default: Component }>('../app/demos/**/*.vue')

const CONTROLS = 'button, a[href], input, textarea, [role=combobox], [tabindex]'

/** Комбінації, які щось означають у самому браузері. */
const browserKeys: KeyboardEventInit[] = [
  { key: 'ArrowLeft', altKey: true },
  { key: 'ArrowRight', altKey: true },
  ...['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map((key) => ({ key, metaKey: true })),
  { key: 'Home', ctrlKey: true },
  { key: 'End', ctrlKey: true },
]

const title = (init: KeyboardEventInit) => `${init.altKey ? 'Alt' : init.metaKey ? 'Cmd' : init.ctrlKey ? 'Ctrl' : 'Shift'}+${init.key}`
const pause = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

function swallowedBy(control: HTMLElement, keys = browserKeys): string[] {
  return keys
    .filter((init) => {
      control.focus()
      return !control.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }))
    })
    .map((init) => `${title(init)} на ${(control.cloneNode(false) as Element).outerHTML.replace(/ (class|style)="[^"]*"/g, '').slice(0, 140)}`)
}

/** Відкрите меню перекриває сторінку: стрілки там його, хоч би що натиснули разом. Текст редактора має власні клавіші. */
const controls = () => [...document.body.querySelectorAll<HTMLElement>(CONTROLS)].filter((control) => !control.closest('[role=menu], [contenteditable="true"]'))

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

describe('клавіші з модифікатором лишаються браузеру', () => {
  it.each(Object.entries(demos))('%s', async (_path, load) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mounted = await mountComponent((await load()).default)
    await pause()
    const found = new Set<string>()
    const collect = () => controls().slice(0, 40).forEach((control) => swallowedBy(control).forEach((line) => found.add(line)))

    collect()
    // І те саме з відкритими панелями: кожен тригер відкриває свою.
    for (const trigger of controls().filter((control) => control.matches('[aria-haspopup], [role=combobox]')).slice(0, 4)) {
      trigger.focus()
      trigger.click()
      await nextTick()
      await pause()
      collect()
    }

    mounted.unmount()
    await nextTick()
    expect([...found]).toEqual([])
  })
})
