// The 10-second preview of a song: its own video, from the best part of the song, in a small
// window that pops up in a corner. One at a time. (The same on every list: search, shelves, explore.)

import { useSyncExternalStore } from 'react'

export const PREVIEW_SECONDS = 10

export interface PreviewState {
  id: string | null
  /** the video's id and where in it to start (s) */
  video: string | null
  at: number
  /** the button that was pressed: the window goes to a corner it does not cover */
  anchor: { x: number; y: number; w: number; h: number } | null
  loading: boolean
  playing: boolean
  progress: number
  error: string | null
}

const idle: PreviewState = { id: null, video: null, at: 0, anchor: null, loading: false, playing: false, progress: 0, error: null }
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

/** A song from YouTube can be previewed with its video. */
export const canPreview = (id: string) => id.startsWith('yt-')

export function playPreview(id: string) {
  if (!canPreview(id)) return
  const el = document.activeElement as HTMLElement | null
  const r = el && el !== document.body ? el.getBoundingClientRect() : null
  set({
    ...idle, id, video: id.slice(3), at: Math.max(0, Math.floor(times.get(id) ?? 45)),
    anchor: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null, loading: true,
  })
}

export function stopPreview() {
  if (state.id) set(idle)
}

/** The window reports how it is doing. */
export const previewStatus = (p: Partial<Pick<PreviewState, 'loading' | 'playing' | 'progress' | 'error'>>) => set(p)

export function usePreviewState(): PreviewState {
  return useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => state)
}
