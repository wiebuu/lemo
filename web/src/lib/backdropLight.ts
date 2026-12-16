// How bright a song's video is, place by place, so the graph's lines can turn dark over the light
// parts of the picture and stay light over the dark ones. The player is another site's frame (its
// pixels can't be read), so this looks at the video's thumbnails instead: its cover and three
// frames from along the way.

export const GRID_W = 32
export const GRID_H = 18
/** Brightness of the picture in a 32 × 18 grid (16:9), 0 (black) to 1 (white). */
export interface Backdrop { grid: number[]; bg: number }

const cache = new Map<string, Promise<number[] | null>>()

const load = (src: string) =>
  new Promise<HTMLImageElement | null>((done) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => done(img)
    img.onerror = () => done(null)
    img.src = src
  })

/** One picture's brightness grid. */
function gridOf(img: HTMLImageElement): number[] | null {
  try {
    const c = document.createElement('canvas')
    c.width = GRID_W
    c.height = GRID_H
    const x = c.getContext('2d', { willReadFrequently: true })!
    x.drawImage(img, 0, 0, GRID_W, GRID_H)
    const d = x.getImageData(0, 0, GRID_W, GRID_H).data
    const out: number[] = []
    for (let i = 0; i < d.length; i += 4) out.push((0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255)
    return out
  } catch {
    return null // the picture can't be read
  }
}

/** The video's pictures (16:9 ones only, so they line up with the player) averaged into one grid, or null when none could be read. */
export function backdropGrid(video: string): Promise<number[] | null> {
  let p = cache.get(video)
  if (!p) {
    p = Promise.all(['mqdefault', 'mq1', 'mq2', 'mq3'].map((n) => load(`https://i.ytimg.com/vi/${video}/${n}.jpg`))).then((imgs) => {
      const grids = imgs.map((i) => (i ? gridOf(i) : null)).filter((g): g is number[] => g !== null)
      return grids.length ? grids[0].map((_, k) => grids.reduce((a, g) => a + g[k], 0) / grids.length) : null
    })
    cache.set(video, p)
  }
  return p
}

/** The page's own background, 0 to 1: it is laid over the video, so it counts. */
export function bgLight(): number {
  const c = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
  if (!c.startsWith('#')) return 0.2
  const h = c.slice(1)
  const n = parseInt((h.length === 3 ? h.split('').map((x) => x + x).join('') : h).slice(0, 6), 16)
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255
}

/** Columns across the graph the picture is judged in. */
export const SHADE_STOPS = 40

/**
 * How far to darken the lines in each column of the graph, 0 (leave light) to 1 (dark). The video
 * covers the whole window (16:9, centred), with the page's colour laid over it at about half.
 */
export function shadeUnder(
  b: Backdrop,
  graph: { left: number; top: number; width: number; height: number },
  view: { width: number; height: number },
): number[] {
  const k = Math.max(view.width / 16, view.height / 9)
  const vw = 16 * k, vh = 9 * k
  const x0 = (view.width - vw) / 2, y0 = (view.height - vh) / 2
  const cell = (f: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(f * n)))
  const top = cell((graph.top + graph.height * 0.15 - y0) / vh, GRID_H)
  const bottom = cell((graph.top + graph.height * 0.85 - y0) / vh, GRID_H)
  const raw = Array.from({ length: SHADE_STOPS }, (_, i) => {
    const gx = cell((graph.left + (graph.width * (i + 0.5)) / SHADE_STOPS - x0) / vw, GRID_W)
    let sum = 0
    for (let y = top; y <= bottom; y++) sum += b.grid[y * GRID_W + gx]
    const seen = (sum / (bottom - top + 1)) * 0.54 + b.bg * 0.46
    const t = Math.min(1, Math.max(0, (seen - 0.3) / 0.14))
    return t * t * (3 - 2 * t)
  })
  // one column of blur, so a hard edge in the picture becomes a short transition in the line
  return raw.map((v, i) => ((raw[i - 1] ?? v) + 2 * v + (raw[i + 1] ?? v)) / 4)
}
