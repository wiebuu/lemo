// A quick colour shuffle for the graph's two lines (yours and the original's) and nothing
// else: the page, the theme and the lyrics stay as they are. 0 = the theme's own colours.

import type { ThemeMode } from '../state/persist'

/** [first hue, second hue] — the accent runs from one to the other. */
/** [your line's hue, the original's hue] — two tones that stand apart from each other and from the page. */
export const TINTS: [number, number][] = [
  [32, 200], [350, 168], [140, 300], [50, 262], [188, 18], [282, 62], [100, 330], [214, 42], [320, 124], [4, 188], [162, 340], [244, 84],
]
export const TINT_COUNT = TINTS.length

const VARS = ['--line-you', '--line-ref', '--main', '--main-2', '--bg', '--sub-alt'] as const

function hsl(h: number, s: number, l: number): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('')}`
}

/** Put tint `n` on the graph's two lines (nothing else changes). */
export function applyTint(n: number, mode: ThemeMode) {
  const root = document.documentElement
  for (const v of VARS) root.style.removeProperty(v)
  const pair = TINTS[n - 1]
  if (!pair) return
  const dark = mode !== 'light'
  root.style.setProperty('--line-you', hsl(pair[0], dark ? 88 : 80, dark ? 66 : 38))
  root.style.setProperty('--line-ref', hsl(pair[1], dark ? 72 : 66, dark ? 72 : 34))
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
  return p ? hsl(p[0], 85, 64) : null
}
