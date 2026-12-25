import { describe, expect, it } from 'vitest'
import { readyAlike, type Listed } from './alike'

const s = (id: string, artist: string, lang: string, more: Partial<Listed> = {}): Listed => ({ id: `yt-${id}`, title: id, artist, lang, ...more })

describe('readyAlike', () => {
  const song = s('a', 'Arijit Singh, Pritam', 'hi', { light: true })
  const all = [s('pop', 'Adele', 'en', { views: 9e9 }), s('hin', 'Kishore Kumar', 'hi', { views: 10 }), s('same', 'arijit singh', 'hi'), s('wait', 'Arijit Singh', 'hi', { light: true }), song]

  it('puts the same singer first, then the same language, then what is best known', () => {
    expect(readyAlike(song, all).map((x) => x.title)).toEqual(['same', 'hin', 'pop'])
  })
  it('goes to a nearby language before a far one', () => {
    expect(readyAlike(s('m', 'Ajay-Atul', 'mr', { light: true }), all).map((x) => x.title)).toEqual(['hin', 'same', 'pop'])
  })
  it('never offers a song that is not ready, or the song itself', () => {
    expect(readyAlike(song, all).some((x) => x.light || x.id === song.id)).toBe(false)
  })
  it('still offers songs when the song is unknown', () => {
    expect(readyAlike(undefined, all, 1)[0].title).toBe('pop')
  })
})
