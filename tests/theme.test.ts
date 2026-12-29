import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mountComponent } from './helpers/mountComponent'

const KEY = 'tatetui-theme'
let systemDark = false
let onSystemChange: ((event: { matches: boolean }) => void) | undefined

/** Модуль щоразу новий: слухачі й вибір живуть у ньому, а не в компоненті. */
async function mountTheme() {
  vi.resetModules()
  const { useTheme } = await import('~/composables/useTheme')
  let theme!: ReturnType<typeof useTheme>
  const mounted = await mountComponent(defineComponent({ setup() { theme = useTheme(); return () => h('div') } }))
  return { theme, mounted }
}

const isDark = () => document.documentElement.classList.contains('dark')
const setSystem = (dark: boolean) => { systemDark = dark; onSystemChange?.({ matches: dark }) }
/** Подія, яку браузер шле решті вкладок. */
const fromOtherTab = (value: string | null) => {
  if (value === null) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, value)
  window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: value }))
}

beforeEach(() => {
  systemDark = false
  onSystemChange = undefined
  localStorage.clear()
  document.documentElement.className = ''
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return query.includes('dark') ? systemDark : query.includes('reduce') },
    addEventListener: (_: string, listener: typeof onSystemChange) => { if (query.includes('dark')) onSystemChange = listener },
    removeEventListener: () => {},
  }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); document.documentElement.className = '' })

describe('useTheme', () => {
  it('«як у системі» слідує за ОС, явний вибір — ні', async () => {
    const { theme, mounted } = await mountTheme()
    setSystem(true)
    expect(isDark()).toBe(true)
    theme.setPreference('light')
    expect(isDark()).toBe(false)
    setSystem(false); setSystem(true)
    expect(isDark()).toBe(false)
    theme.setPreference('system')
    expect(isDark()).toBe(true)
    expect(localStorage.getItem(KEY)).toBeNull()
    mounted.unmount()
  })

  it('вибір в іншій вкладці діє і тут', async () => {
    const { theme, mounted } = await mountTheme()
    fromOtherTab('dark')
    expect([isDark(), theme.preference.value, theme.isDark.value]).toEqual([true, 'dark', true])
    fromOtherTab(null)
    expect([isDark(), theme.preference.value]).toEqual([false, 'system'])
    // Чужий ключ того самого домену теми не чіпає.
    localStorage.setItem(KEY, 'dark')
    window.dispatchEvent(new StorageEvent('storage', { key: 'cart', newValue: '1' }))
    expect(isDark()).toBe(false)
    mounted.unmount()
  })

  it('без доступу до сховища тема все одно перемикається', async () => {
    const { theme, mounted } = await mountTheme()
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') }, removeItem: () => { throw new Error('denied') } })
    theme.setPreference('dark')
    expect(isDark()).toBe(true)
    theme.toggle()
    expect(isDark()).toBe(false)
    mounted.unmount()
  })
})
