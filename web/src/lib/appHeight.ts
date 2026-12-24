// How tall the app is. Normally the browser's own answer (100dvh, in index.css). An iPhone that opened
// Lemody from the home screen says its screen is shorter than it is, by about the status bar: the page then
// ended above the bottom of the screen, with an empty strip under the tab bar. There the real screen is used.

export interface ScreenSize { standalone: boolean; innerWidth: number; innerHeight: number; screenWidth: number; screenHeight: number }

/** The height to use in px, or null to leave it to the browser. */
export function fullHeight(s: ScreenSize): number | null {
  if (!s.standalone) return null
  // iOS gives the screen's size upright, whichever way it is held
  const upright = s.innerHeight >= s.innerWidth
  const short = Math.min(s.screenWidth, s.screenHeight)
  const long = Math.max(s.screenWidth, s.screenHeight)
  const [w, h] = upright ? [short, long] : [long, short]
  const missing = h - s.innerHeight
  // only when the page has the whole width (not an iPad's split screen) and what's missing is a status bar
  return s.innerWidth === w && missing > 0 && missing <= 70 ? h : null
}

export function installAppHeight() {
  const standalone = (navigator as { standalone?: boolean }).standalone === true
  if (!standalone) return
  const root = document.documentElement
  const set = () => {
    const h = fullHeight({ standalone, innerWidth, innerHeight, screenWidth: screen.width, screenHeight: screen.height })
    root.style.minHeight = h ? `${h}px` : '' // (this is what makes iOS paint down to the edge)
    if (h) root.style.setProperty('--app-h', `${h}px`)
    else root.style.removeProperty('--app-h')
  }
  set()
  addEventListener('resize', set)
  addEventListener('orientationchange', () => setTimeout(set, 300))
}
