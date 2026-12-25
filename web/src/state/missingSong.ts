// A song that's listed in Lemody but not ready to sing yet: opening one (from a search, a song's
// page or a friend's link) shows a small window to ask for it, not an error.

import { useSyncExternalStore } from 'react'

let song: string | null = null
const listeners = new Set<() => void>()

/** Show the window for this song (null closes it). */
export function showMissing(id: string | null) {
  song = id
  listeners.forEach((l) => l())
}

export function useMissing(): string | null {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => song)
}
