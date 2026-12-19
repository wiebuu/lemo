// A pasted link: Lemody takes YouTube videos of songs only. Every other link (another
// app or website, a YouTube channel or playlist) gets YOUTUBE_ONLY instead.

import { youtubeId } from './songSearch'

export type SongLink =
  | { kind: 'youtube'; url: string; videoId: string }
  | { kind: 'other'; url: string }

export const YOUTUBE_ONLY = 'Please paste a YouTube link of the song. Links from other apps and websites aren’t accepted.'

/** null when the text isn't a link. */
export function songLink(text: string): SongLink | null {
  const s = text.trim()
  if (!/^(https?:\/\/)?[\w-]+(\.[\w-]+)+\/?\S*$/i.test(s) || /\s/.test(s)) return null
  const videoId = youtubeId(s)
  const url = /^https?:\/\//i.test(s) ? s : `https://${s}`
  return videoId ? { kind: 'youtube', url, videoId } : { kind: 'other', url }
}
