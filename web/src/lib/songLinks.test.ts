import { describe, expect, it } from 'vitest'
import { songLink } from './songLinks'

describe('pasted links', () => {
  it('YouTube videos are taken', () => {
    expect(songLink('https://youtu.be/0hS7ti5PS5A')).toMatchObject({ kind: 'youtube', videoId: '0hS7ti5PS5A' })
    expect(songLink('youtube.com/watch?v=0hS7ti5PS5A')).toMatchObject({ kind: 'youtube', videoId: '0hS7ti5PS5A' })
  })
  it('every other link is turned away', () => {
    for (const url of [
      'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=x',
      'https://www.jiosaavn.com/song/kesariya/abc',
      'https://drive.google.com/file/d/1AbCdEf/view',
      'https://www.dropbox.com/scl/fi/x/song.mp3?dl=0',
      'example.com/music/song.m4a',
      'https://www.youtube.com/@channel',
    ]) expect(songLink(url), url).toMatchObject({ kind: 'other' })
  })
  it('words are a search, not a link', () => {
    expect(songLink('tum hi ho')).toBeNull()
    expect(songLink('arijit singh')).toBeNull()
  })
})
