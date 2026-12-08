// The guided tour: which step is showing (shared by the tour itself and whoever starts it).

import { useSyncExternalStore } from 'react'

let step: number | null = null
const listeners = new Set<() => void>()
const publish = () => listeners.forEach((l) => l())

export function startTour(from = 0) {
  step = from
  publish()
}
export function tourStep(n: number | null) {
  step = n
  publish()
}
export function endTour() {
  step = null
  publish()
}
export function useTour(): number | null {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => step)
}
