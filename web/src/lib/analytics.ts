// Lemody's own visitor counting (no third-party analytics): page views, how long a visit
// lasts, and whether it's a returning visitor. Sent to the analyzer's /api/a/hit.
//
// What's sent: a random visitor id kept in this browser (none with Do Not Track / Global
// Privacy Control), a random id for this visit, the page path (no query), where the visit
// came from (the referring site, utm_source), touch points / screen size / language count
// and navigator.webdriver (to spot automated browsers). The server keeps no IP address.

export const VISITOR_KEY = 'lemo.vid'
/** this browser is never counted (Lemody's owner / testers): set by opening the site with ?lemoNoCount=1 */
export const NO_COUNT_KEY = 'lemo.noCount'
export const SESSION_KEY = 'lemo.sid'
export const SESSION_IDLE_MS = 30 * 60 * 1000
const PING_MS = 60 * 1000

export interface KV {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
}

export function randomId(): string {
  const b = new Uint8Array(16)
  crypto.getRandomValues(b)
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

/** The browser's visitor id (made once), or null when it shouldn't / can't keep one. */
export function visitorId(store: KV | null, optOut: boolean): string | null {
  if (!store || optOut) return null
  try {
    let v = store.getItem(VISITOR_KEY)
    if (!v || !/^[a-f0-9]{32}$/.test(v)) {
      v = randomId()
      store.setItem(VISITOR_KEY, v)
    }
    return v
  } catch {
    return null
  }
}

/** This visit's id: the same while active, a new one after 30 minutes away. `isNew`: it just started. */
export function sessionId(store: KV | null, now: number): { id: string; isNew: boolean } {
  try {
    const saved = store ? (JSON.parse(store.getItem(SESSION_KEY) ?? 'null') as { id?: string; at?: number } | null) : null
    const fresh = !saved?.id || typeof saved.at !== 'number' || now - saved.at > SESSION_IDLE_MS || now < saved.at - 60_000
    const id = fresh ? randomId() : saved!.id!
    store?.setItem(SESSION_KEY, JSON.stringify({ id, at: now }))
    return { id, isNew: fresh }
  } catch {
    return { id: randomId(), isNew: true }
  }
}

/** The page's path for counting: no query or hash, and a profile is one page whoever's it is. */
export function cleanPath(path: string): string {
  const p = (path.split(/[?#]/)[0] || '/').slice(0, 200)
  return p.replace(/^\/u\/[^/]+/, '/u/:name')
}

export interface Env {
  path: string
  referrer: string
  search: string
  touchPoints: number
  webdriver: boolean
  screenW: number
  screenH: number
  languages: number
}

/** A page view's event. The referrer and utm_source only on a visit's first page. */
export function pageView(env: Env, vid: string | null, sid: string, first: boolean) {
  const utm = first ? new URLSearchParams(env.search).get('utm_source')?.slice(0, 60) : undefined
  return {
    t: 'pv' as const,
    v: vid,
    s: sid,
    p: cleanPath(env.path),
    r: first && env.referrer ? env.referrer.slice(0, 500) : undefined,
    u: utm || undefined,
    tp: env.touchPoints,
    wd: env.webdriver,
    sw: env.screenW,
    sh: env.screenH,
    lc: env.languages,
  }
}

/** ?lemoNoCount=1 → 'out' (stop counting this browser), =0 → 'in' (count it again), else null. */
export function noCountParam(search: string): 'out' | 'in' | null {
  const v = new URLSearchParams(search).get('lemoNoCount')
  return v === '1' ? 'out' : v === '0' ? 'in' : null
}

// ---- in the browser ----------------------------------------------------------------------------

function storage(): KV | null {
  try {
    const s = window.localStorage
    s.setItem('lemo.t', '1')
    s.removeItem('lemo.t')
    return s
  } catch {
    return null
  }
}

function optedOut(): boolean {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean; doNotTrack?: string | null }
  return n.globalPrivacyControl === true || n.doNotTrack === '1' || (window as Window & { doNotTrack?: string }).doNotTrack === '1'
}

/** Start counting: a page view now and on every page change (subscribe), pings while visible. */
export function startAnalytics(endpoint: string, subscribe: (fn: () => void) => void) {
  const store = storage()
  const send = (body: object) => {
    const data = JSON.stringify(body)
    try {
      // text/plain: a "simple" request, no CORS preflight
      if (navigator.sendBeacon?.(endpoint, new Blob([data], { type: 'text/plain' }))) return
    } catch {
      /* fall through */
    }
    fetch(endpoint, { method: 'POST', body: data, keepalive: true, headers: { 'Content-Type': 'text/plain' }, credentials: 'omit' }).catch(() => undefined)
  }
  // Lemody's owner: /?lemoNoCount=1 stops counting this browser for good (and deletes what it already did)
  const asked = noCountParam(location.search)
  if (asked) {
    const q = new URLSearchParams(location.search)
    q.delete('lemoNoCount')
    history.replaceState(history.state, '', location.pathname + (q.size ? `?${q}` : '') + location.hash)
    const own = visitorId(store, false) // its id even with Do Not Track: that's what the server forgets
    try {
      if (asked === 'out') store?.setItem(NO_COUNT_KEY, '1')
      else store?.setItem(NO_COUNT_KEY, '0')
    } catch {
      /* storage blocked */
    }
    if (own) send({ t: asked === 'out' ? 'optout' : 'optin', v: own })
    console.info(asked === 'out' ? 'Lemody: this browser is no longer counted in visitor stats.' : 'Lemody: this browser is counted again.')
  }
  try {
    if (store?.getItem(NO_COUNT_KEY) === '1') return
  } catch {
    /* storage blocked: counted as usual */
  }
  const vid = visitorId(store, optedOut())
  let lastPath = ''
  let sid = ''
  const view = () => {
    const path = cleanPath(location.pathname)
    if (path === lastPath) return
    lastPath = path
    const s = sessionId(store, Date.now())
    sid = s.id
    send(
      pageView(
        {
          path: location.pathname,
          referrer: document.referrer,
          search: location.search,
          touchPoints: navigator.maxTouchPoints ?? 0,
          webdriver: navigator.webdriver === true,
          screenW: screen?.width ?? 0,
          screenH: screen?.height ?? 0,
          languages: navigator.languages?.length ?? 0,
        },
        vid,
        sid,
        s.isNew,
      ),
    )
  }
  // while the tab is in front: the visit is still going (a long song counts in full)
  const ping = (t: 'ping' | 'leave') => {
    if (!sid) return
    const s = sessionId(store, Date.now())
    if (s.isNew) {
      // away too long: the next thing done starts a new visit
      lastPath = ''
      return
    }
    send({ t, s: sid })
  }
  setInterval(() => document.visibilityState === 'visible' && ping('ping'), PING_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') ping('leave')
    else if (!lastPath) view()
  })
  window.addEventListener('pagehide', () => ping('leave'))
  subscribe(view)
  view()
}
