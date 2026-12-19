// A quick colour shuffle on top of the chosen theme: a pair of hues for the graph lines,
// the lyrics and the other accents, and the very faintest wash of the first hue on the
// background. 0 = the theme's own colours. Everything reads the CSS variables, so setting
// them on <html> is all it takes.

import type { ThemeMode } from '../state/persist'

/** [first hue, second hue] — the accent runs from one to the other. */
export const TINTS: [number, number][] = [
  [12, 42], [38, 92], [140, 176], [182, 214], [222, 266], [272, 322], [328, 356], [158, 204], [22, 344], [92, 178], [248, 196], [300, 20],
]
export const TINT_COUNT = TINTS.length

const VARS = ['--main', '--main-2', '--bg', '--sub-alt'] as const

function hsl(h: number, s: number, l: number): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('')}`
}

function rgb(c: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(c.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}

/** `a` with a little of `b` washed in (share 0..1). */
function wash(a: string, b: string, share: number): string | null {
  const x = rgb(a)
  const y = rgb(b)
  if (!x || !y) return null
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * share).toString(16).padStart(2, '0')).join('')}`
}

/** Put tint `n` over the current theme (call after the theme and mode are set on <html>). */
export function applyTint(n: number, mode: ThemeMode) {
  const root = document.documentElement
  for (const v of VARS) root.style.removeProperty(v)
  const pair = TINTS[n - 1]
  if (!pair) return
  const dark = mode !== 'light'
  const cs = getComputedStyle(root)
  const bg = cs.getPropertyValue('--bg').trim()
  const alt = cs.getPropertyValue('--sub-alt').trim()
  root.style.setProperty('--main', hsl(pair[0], dark ? 72 : 62, dark ? 71 : 36))
  root.style.setProperty('--main-2', hsl(pair[1], dark ? 72 : 62, dark ? 68 : 38))
  const wash1 = hsl(pair[0], 70, dark ? 45 : 70)
  const b = wash(bg, wash1, dark ? 0.07 : 0.1)
  const a = wash(alt, wash1, dark ? 0.09 : 0.12)
  if (b) root.style.setProperty('--bg', b)
  if (a) root.style.setProperty('--sub-alt', a)
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', b ?? bg)
}

/** A different tint than `now`, chosen at random (0 = the theme's own, now and then). */
export function nextTint(now: number): number {
  let n = now
  while (n === now) n = Math.floor(Math.random() * (TINT_COUNT + 1))
  return n
}

/** The accent of tint `n`, for a small dot on the button (null = the theme's own). */
export function tintDot(n: number): string | null {
  const p = TINTS[n - 1]
  return p ? hsl(p[0], 72, 62) : null
}
