import { describe, expect, it } from 'vitest'
import { cleanPath, noCountParam, pageView, sessionId, SESSION_IDLE_MS, SESSION_KEY, visitorId, VISITOR_KEY, type KV } from './analytics'

const mem = (): KV & { data: Record<string, string> } => {
  const data: Record<string, string> = {}
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) }
}

describe('visitor id', () => {
  it('is made once and kept', () => {
    const s = mem()
    const a = visitorId(s, false)
    expect(a).toMatch(/^[a-f0-9]{32}$/)
    expect(visitorId(s, false)).toBe(a)
    expect(s.data[VISITOR_KEY]).toBe(a)
  })
  it('is not kept with Do Not Track / GPC, or without storage', () => {
    const s = mem()
    expect(visitorId(s, true)).toBeNull()
    expect(s.data[VISITOR_KEY]).toBeUndefined()
    expect(visitorId(null, false)).toBeNull()
  })
  it('replaces a malformed id', () => {
    const s = mem()
    s.setItem(VISITOR_KEY, 'tampered<script>')
    expect(visitorId(s, false)).toMatch(/^[a-f0-9]{32}$/)
  })
})

describe('visit (session) id', () => {
  it('stays the same while active and starts again after 30 minutes away', () => {
    const s = mem()
    const t = 1_700_000_000_000
    const a = sessionId(s, t)
    expect(a.isNew).toBe(true)
    const b = sessionId(s, t + 10 * 60_000)
    expect(b).toEqual({ id: a.id, isNew: false })
    const c = sessionId(s, t + 10 * 60_000 + SESSION_IDLE_MS + 1)
    expect(c.isNew).toBe(true)
    expect(c.id).not.toBe(a.id)
  })
  it('survives junk in storage', () => {
    const s = mem()
    s.setItem(SESSION_KEY, '{not json')
    expect(sessionId(s, 1).isNew).toBe(true)
  })
})

describe('page views', () => {
  const env = { path: '/help', referrer: 'https://www.google.com/', search: '?utm_source=instagram&x=1', touchPoints: 5, webdriver: false, screenW: 390, screenH: 844, languages: 2 }
  it('send the referrer and utm only on a visit’s first page', () => {
    const first = pageView(env, 'v', 's', true)
    expect(first).toMatchObject({ t: 'pv', v: 'v', s: 's', p: '/help', r: 'https://www.google.com/', u: 'instagram', tp: 5 })
    const later = pageView(env, 'v', 's', false)
    expect(later.r).toBeUndefined()
    expect(later.u).toBeUndefined()
  })
  it('keep only the path, and count profiles as one page', () => {
    expect(cleanPath('/u/someone?x=1#y')).toBe('/u/:name')
    expect(cleanPath('/privacy?ref=abc')).toBe('/privacy')
    expect(cleanPath('')).toBe('/')
  })
})

describe('owner opt-out link', () => {
  it('reads ?lemoNoCount', () => {
    expect(noCountParam('?lemoNoCount=1')).toBe('out')
    expect(noCountParam('?x=2&lemoNoCount=0')).toBe('in')
    expect(noCountParam('?lemoNoCount=yes')).toBeNull()
    expect(noCountParam('')).toBeNull()
  })
})
