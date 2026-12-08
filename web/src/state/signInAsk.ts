// "Sign in first": one small popup for whatever a guest tried that needs an account.

import { useSyncExternalStore } from 'react'

export type AskReason = 'results' | 'request'

let reason: AskReason | null = null
const listeners = new Set<() => void>()
const publish = () => listeners.forEach((l) => l())

export function askSignIn(r: AskReason) {
  reason = r
  publish()
}

export function closeSignInAsk() {
  reason = null
  publish()
}

export function useSignInAsk(): AskReason | null {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => reason)
}

const ASKED = 'lemo.askedSaveResults'

/** A guest's first result this visit: ask once to sign in and keep results (never again this visit). */
export function askToSaveResultsOnce() {
  try {
    if (sessionStorage.getItem(ASKED)) return
    sessionStorage.setItem(ASKED, '1')
  } catch {
    /* storage blocked: still ask, just this once in memory */
    if (askedHere) return
  }
  askedHere = true
  askSignIn('results')
}
let askedHere = false
