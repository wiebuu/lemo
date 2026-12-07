// "Show me my place": say which take before opening today's top, and the page scrolls to it.

import { navigate } from './router'

let wanted: string | null = null

export function showOnTop(takeId: string | null) {
  wanted = takeId
  navigate('/top')
}

export function takeWanted(): string | null {
  const w = wanted
  wanted = null
  return w
}
