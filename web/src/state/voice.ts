// The voice test's result, wherever it's needed: read it, save it (with the course's home note,
// and on your account when signed in), and follow changes made elsewhere (another tab, your
// account's copy arriving).

import { useEffect, useState } from 'react'
import { analyzer } from '../api/analyzer'
import { signedIn } from '../auth/firebase'
import { homeFor, type VoiceRange } from '../lib/voice'
import { COURSE_LOADED, COURSE_SAVED, loadProgress, saveProgress } from '../practice/progress'

export const myVoice = (): VoiceRange | null => loadProgress().voice ?? null

/** Your voice on your account, when signed in (your profile shows your voice type). */
export function putVoice(v: VoiceRange) {
  if (signedIn()) void analyzer.setVoice({ low: v.low, high: v.high, mid: v.mid }).catch(() => {})
}

/** Keep a test's result: your voice, and the course's home note set from it. */
export function saveVoice(v: VoiceRange) {
  saveProgress({ ...loadProgress(), voice: v, home: homeFor(v), voiceSet: true })
  putVoice(v)
}

export function useVoice(): VoiceRange | null {
  const [v, setV] = useState(myVoice)
  useEffect(() => {
    const read = () => setV(myVoice())
    window.addEventListener(COURSE_SAVED, read)
    window.addEventListener(COURSE_LOADED, read)
    window.addEventListener('storage', read)
    return () => {
      window.removeEventListener(COURSE_SAVED, read)
      window.removeEventListener(COURSE_LOADED, read)
      window.removeEventListener('storage', read)
    }
  }, [])
  return v
}
