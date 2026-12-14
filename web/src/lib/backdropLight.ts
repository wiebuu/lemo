// How bright a song's video is, so the graph's lines can turn dark over a light picture and
// stay light over a dark one. The player is another site's frame (its pixels can't be read), so
// this looks at the video's thumbnails instead: its cover and three frames from along the way.

const cache = new Map<string, Promise<number | null>>()

const load = (src: string) =>
  new Promise<HTMLImageElement | null>((done) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => done(img)
    img.onerror = () => done(null)
    img.src = src
  })

/** Mean brightness of one picture, 0 (black) to 1 (white). */
function lightOf(img: HTMLImageElement): number | null {
  try {
    const c = document.createElement('canvas')
    c.width = 32
    c.height = 18
    const x = c.getContext('2d', { willReadFrequently: true })!
    x.drawImage(img, 0, 0, 32, 18)
    const d = x.getImageData(0, 0, 32, 18).data
    let sum = 0
    for (let i = 0; i < d.length; i += 4) sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255
    return sum / (d.length / 4)
  } catch {
    return null // the picture can't be read
  }
}

/** 0 to 1 for the video's pictures, or null when none could be read. */
export function backdropBrightness(video: string): Promise<number | null> {
  let p = cache.get(video)
  if (!p) {
    p = Promise.all(['mqdefault', '1', '2', '3'].map((n) => load(`https://i.ytimg.com/vi/${video}/${n}.jpg`))).then((imgs) => {
      const v = imgs.map((i) => (i ? lightOf(i) : null)).filter((n): n is number => n !== null)
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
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

/**
 * Light enough that white lines would get lost on it: the video as the graph sees it, after the
 * page's own colour is laid over it (about half, in the middle where the graph is).
 */
export const isLight = (brightness: number | null, bg = 0.2) => brightness !== null && brightness * 0.54 + bg * 0.46 > 0.38
