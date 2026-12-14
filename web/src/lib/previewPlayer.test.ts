import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { YTApi } from '../audio/embed'
import { AGAIN_MS, GIVE_UP_MS, PreviewPlayer, SILENT_MS } from './previewPlayer'

/** A stand-in for YouTube's player that writes down what it is asked. */
class Fake {
  static last: Fake
  log: string[] = []
  st = 5
  t = 0
  vid = ''
  ev: Record<string, (e: { data: number }) => void>
  constructor(_: unknown, o: { videoId: string; events: Fake['ev'] }) {
    this.ev = o.events
    this.vid = o.videoId
    Fake.last = this
  }
  loadVideoById(o: { videoId: string }) { this.vid = o.videoId; this.log.push(`load ${o.videoId}`) }
  playVideo() { this.log.push('play') }
  pauseVideo() { this.log.push('pause') }
  stopVideo() { this.log.push('stop') }
  mute() { this.log.push('mute') }
  unMute() { this.log.push('unmute') }
  setVolume() {}
  destroy() {}
  getPlayerState() { return this.st }
  getCurrentTime() { return this.t }
  getVideoData() { return { video_id: this.vid } }
  to(s: number) { this.st = s; this.ev.onStateChange({ data: s }) }
}

vi.stubGlobal('document', { createElement: () => ({ remove() {} }) })
vi.stubGlobal('location', { origin: 'http://localhost' })

const setup = async (ready = true) => {
  const pl = new PreviewPlayer(() => 0.8, async () => ({ Player: Fake }) as unknown as YTApi)
  pl.attach({ appendChild() {} } as unknown as HTMLElement, 'warm')
  await vi.advanceTimersByTimeAsync(0)
  const fake = Fake.last
  if (ready) fake.ev.onReady({ data: 0 })
  const seen: Record<string, unknown> = {}
  const hooks = { report: (r: object) => void Object.assign(seen, r), ended: vi.fn(), failed: vi.fn() }
  return { pl, fake, seen, hooks }
}

describe('the preview player', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'performance'] }))
  afterEach(() => void vi.useRealTimers())

  it('starts inside the press itself when it is ready', async () => {
    const { pl, fake, seen, hooks } = await setup()
    pl.open('a', 30, 10, hooks)
    expect(fake.log).toEqual(['unmute', 'load a', 'play'])
    fake.to(1)
    expect(seen).toMatchObject({ playing: true, loading: false, silent: false })
  })

  it('a press before it is ready starts by itself once it is', async () => {
    const { pl, fake, hooks } = await setup(false)
    pl.open('a', 30, 10, hooks)
    expect(fake.log).toEqual([])
    fake.ev.onReady({ data: 0 })
    expect(fake.log).toContain('play')
  })

  it('blocked by the browser: plays without sound, and a press turns the sound on', async () => {
    const { pl, fake, seen, hooks } = await setup()
    pl.open('a', 30, 10, hooks)
    fake.ev.onAutoplayBlocked({ data: 0 })
    expect(fake.log.slice(-2)).toEqual(['mute', 'play'])
    fake.to(1)
    expect(seen).toMatchObject({ playing: true, silent: true })
    pl.sound()
    expect(fake.log.at(-1)).toBe('unmute')
    expect(seen.silent).toBe(false)
  })

  it('says nothing: it is asked again, then started without sound, then given up', async () => {
    const { pl, fake, hooks } = await setup()
    pl.open('a', 30, 10, hooks)
    fake.log = []
    vi.advanceTimersByTime(AGAIN_MS + 200)
    expect(fake.log).toEqual(['play'])
    vi.advanceTimersByTime(SILENT_MS - AGAIN_MS)
    expect(fake.log).toEqual(['play', 'mute', 'play'])
    vi.advanceTimersByTime(GIVE_UP_MS)
    expect(hooks.failed).toHaveBeenCalled()
  })

  it('a press on play while it has not started plays (it never turns into a pause)', async () => {
    const { pl, fake, hooks } = await setup()
    pl.open('a', 30, 10, hooks)
    fake.log = []
    pl.play()
    expect(fake.log).toEqual(['play'])
    fake.to(1)
    expect(fake.log).not.toContain('pause')
  })

  it('paused stays paused, and one press carries on', async () => {
    const { pl, fake, seen, hooks } = await setup()
    pl.open('a', 30, 10, hooks)
    fake.to(1)
    pl.pause()
    fake.to(2)
    vi.advanceTimersByTime(5000)
    expect(fake.log.at(-1)).toBe('pause')
    expect(seen.playing).toBe(false)
    pl.play()
    fake.to(1)
    expect(seen.playing).toBe(true)
  })

  it('the time of the preview before does not end the next one', async () => {
    const { pl, fake, hooks } = await setup()
    pl.open('a', 200, 10, hooks)
    fake.to(1)
    fake.t = 205
    const next = { ...hooks, ended: vi.fn() }
    pl.open('b', 20, 10, next)
    vi.advanceTimersByTime(600)
    expect(next.ended).not.toHaveBeenCalled()
    fake.t = 21
    fake.to(1)
    vi.advanceTimersByTime(300)
    expect(next.ended).not.toHaveBeenCalled()
    fake.t = 30.1
    vi.advanceTimersByTime(300)
    expect(next.ended).toHaveBeenCalled()
  })
})
