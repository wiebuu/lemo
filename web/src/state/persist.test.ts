import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size
  },
})

const { persist, DEFAULT_SETTINGS } = await import('./persist')

describe('the line by default', () => {
  it('natural, for new singers and once for everyone; a later pick stays', () => {
    expect(persist.settings().lineDetail).toBe('natural')
    store.set('lemo.settings', JSON.stringify({ lineDetail: 'smooth', layersVersion: 4 }))
    expect(persist.settings().lineDetail).toBe('natural')
    persist.saveSettings({ ...DEFAULT_SETTINGS, lineDetail: 'smooth' }, { fromCloud: true })
    expect(persist.settings().lineDetail).toBe('smooth')
  })
})

describe('graph layers by default', () => {
  beforeEach(() => store.clear())

  it('new singers: real pitch on, timing off, the loudness graph closed', () => {
    const s = persist.settings()
    expect(s.layers.timing).toBe(false)
    expect(s.layers.exact).toBe(true)
    expect(s.layers.loudness).toBe(false)
  })

  it('settings saved before the change are switched over once', () => {
    store.set('lemo.settings', JSON.stringify({ layers: { shape: true, loudness: false, exact: false, timing: true }, layersVersion: 2 }))
    const s = persist.settings()
    expect(s.layers).toEqual({ shape: true, loudness: false, exact: true, timing: false })
  })
  it('saved with the loudness graph open by default: closed once, other picks kept', () => {
    store.set('lemo.settings', JSON.stringify({ layers: { shape: true, loudness: true, exact: false, timing: true }, layersVersion: 3 }))
    expect(persist.settings().layers).toEqual({ shape: true, loudness: false, exact: false, timing: true })
  })
  it('opened again by you: it stays open', () => {
    persist.saveSettings({ ...DEFAULT_SETTINGS, layers: { ...DEFAULT_SETTINGS.layers, loudness: true } }, { fromCloud: true })
    expect(persist.settings().layers.loudness).toBe(true)
  })

  it('after that, what you pick stays', () => {
    persist.saveSettings({ ...DEFAULT_SETTINGS, layers: { ...DEFAULT_SETTINGS.layers, timing: true, exact: false } }, { fromCloud: true })
    const s = persist.settings()
    expect(s.layers.timing).toBe(true)
    expect(s.layers.exact).toBe(false)
  })
})
