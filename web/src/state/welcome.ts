// When the welcome guide shows: a visitor's very first visit, and once for a new account.

import type { AuthState } from '../auth/firebase'
import type { Settings } from './persist'

/** First visit: the guide (and the old song tutorial) never shown on this device. */
export const firstVisitWelcome = (s: Settings) => !s.welcomeDone && !s.tutorialDone

/** An account made in the last 15 minutes, not yet greeted on this device: its first name. */
export function freshAccount(a: AuthState): { name?: string } | null {
  if (a.status !== 'signed-in') return null
  const made = Date.parse(a.user.metadata.creationTime ?? '')
  if (!(Date.now() - made < 15 * 60 * 1000)) return null
  const key = `lemo.welcomed.${a.user.uid}`
  try {
    if (localStorage.getItem(key)) return null
    localStorage.setItem(key, '1')
  } catch {
    /* blocked: greet anyway, this once */
  }
  return { name: a.user.displayName?.split(' ')[0] || undefined }
}
