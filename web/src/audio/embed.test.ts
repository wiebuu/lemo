import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { EmbedAudio, EmbedPair } from './embed'

// A video's player can go away at any moment (another song opens): nothing that is still
// running for it may touch it afterwards.
const calls: string[] = []
const player = () => new Proxy({}, { get: (_, name: string) => () => (calls.push(name), name === 'getPlayerState' ? 2 : 0) })
const ready = () => {
  const e = new EmbedAudio('dQw4w9WgXcQ')
  Object.assign(e, { p: player(), ready: true })
  return e
}

beforeEach(() => {
  calls.length = 0
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

test('a crossfade still running when the song closes ends quietly', () => {
  const cover = ready()
  const song = ready()
  const pair = new EmbedPair(cover, song)
  pair.show(false)
  vi.advanceTimersByTime(60)
  cover.destroy()
  song.destroy()
  calls.length = 0
  expect(() => vi.advanceTimersByTime(2000)).not.toThrow()
  expect(calls).toEqual([])
  expect(vi.getTimerCount()).toBe(0) // (the fade is over, not failing again and again)
})

test('a closed player can still be asked to pause, seek and change its volume', () => {
  const e = ready()
  e.destroy()
  calls.length = 0
  expect(() => {
    e.pause()
    e.seek(12)
    e.rate(0.75)
    e.volume(0.5)
  }).not.toThrow()
  expect(calls).toEqual([])
})
