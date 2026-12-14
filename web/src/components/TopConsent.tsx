import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Trophy } from 'lucide-react'
import { studio } from '../state/studio'
import { useStudio } from './ui'

/** Before a take first goes on today's top: tick that you're 13 or older and agree, or say no. */
export function TopConsent() {
  const open = useStudio().topConsentAsk
  const [age, setAge] = useState(false)
  if (!open) return null
  return createPortal(
    <div data-page-dialog className="overlay-in fixed inset-0 z-[85] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4">
      <div role="dialog" aria-modal aria-label="today's top"
        className="modal-in modal-card relative w-full sm:max-w-[21rem] rounded-t-3xl sm:rounded-3xl shadow-2xl px-6 pt-7 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 text-center">
        <span className="mx-auto w-11 h-11 rounded-2xl bg-main/12 text-main flex items-center justify-center"><Trophy size={19} /></span>
        <div className="mt-3.5 text-[16px] font-semibold tracking-tight text-text">Put this take on today's top?</div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-sub text-balance">
          It's one of the day's best. Your result goes on the board, and your recording is stored until midnight (India time). Only you can hear it unless you choose to share it. You can turn this off any time in settings.
        </p>
        <label className="mt-4 flex items-start gap-2.5 text-left text-[12.5px] leading-snug text-text cursor-pointer">
          <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[var(--main)] shrink-0" />
          <span>I'm 13 or older and I agree to this, as described in the <a href="/privacy" target="_blank" rel="noreferrer" className="underline">privacy policy</a>.</span>
        </label>
        <button type="button" disabled={!age} onClick={() => { studio.answerTopConsent(true); setAge(false) }}
          className="mt-4 w-full h-11 rounded-full bg-text text-bg text-[13.5px] font-medium disabled:opacity-35 hover:opacity-90 active:scale-[.98] transition-all">
          Put it on today's top
        </button>
        <button type="button" onClick={() => { studio.answerTopConsent(false); setAge(false) }} className="mt-1 w-full h-9 text-[12.5px] text-sub hover:text-text">No thanks, don't ask again</button>
      </div>
    </div>,
    document.body,
  )
}
