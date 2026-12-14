// The 10-second preview of a song: its own video, from the best part of the song, in a small
// window that pops up in a corner. One at a time. (The same on every list: search, shelves, explore.)

import { useSyncExternalStore } from 'react'
import { PreviewPlayer } from './previewPlayer'

export const PREVIEW_SECONDS = 10

export interface PreviewState {
  id: string | null
  /** the video's id and where in it to start (s) */
  video: string | null
  at: number
  /** the button that was pressed: the window opens beside it, never over it */
  anchor: HTMLElement | null
  loading: boolean
  playing: boolean
  progress: number
  error: string | null
  /** playing without sound: the browser wants one more tap for it */
  silent: boolean
}

const idle: PreviewState = { id: null, video: null, at: 0, anchor: null, loading: false, playing: false, progress: 0, error: null, silent: false }
let state = idle
const subs = new Set<() => void>()
const set = (p: Partial<PreviewState>) => {
  state = { ...state, ...p }
  subs.forEach((f) => f())
}

const times = new Map<string, number>()
/** From the catalog: where each song's chorus starts. */
export function rememberPreviewTimes(items: { id: string; previewAt?: number | null }[]) {
  for (const it of items) if (typeof it.previewAt === 'number') times.set(it.id, it.previewAt)
}

/** A video to have in the player before anything is pressed. */
export const firstPreview = () => [...times.keys()].find(canPreview)?.slice(3) ?? null

let volume = 0.8
/** The volume set for songs: previews play at it too. */
export const setPreviewVolume = (v: number) => void (volume = v)
export const previewPlayer = new PreviewPlayer(() => volume)

/** A song from YouTube can be previewed with its video. */
export const canPreview = (id: string) => id.startsWith('yt-')

/** `from`: the button that was pressed (the window opens beside its card). */
export function playPreview(id: string, from?: HTMLElement | null) {
  if (!canPreview(id)) return
  const el = from ?? (document.activeElement as HTMLElement | null)
  const video = id.slice(3)
  const at = Math.max(0, Math.floor(times.get(id) ?? 45))
  // at once, inside the press: the browser allows the sound only then
  previewPlayer.open(video, at, PREVIEW_SECONDS, { report: set, ended: stopPreview, failed: stopPreview })
  set({ ...idle, id, video, at, anchor: el && el !== document.body ? el : null, loading: true })
}

export function stopPreview() {
  if (!state.id) return
  previewPlayer.close()
  set(idle)
}

export function usePreviewState(): PreviewState {
  return useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => state)
}
