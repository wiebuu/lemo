import { createPortal } from 'react-dom'
import { LogIn, Music2, Trophy, X } from 'lucide-react'
import { signedIn, signInWithGoogle } from '../auth/firebase'
import { closeSignInAsk, useSignInAsk, type AskReason } from '../state/signInAsk'

const TEXT: Record<AskReason, { title: string; body: string; icon: typeof LogIn }> = {
  results: {
    title: 'Save your results',
    body: 'Sign in to keep every test, see your progress and streak, and get your name on today’s top.',
    icon: Trophy,
  },
  request: {
    title: 'Sign in to ask for a song',
    body: 'Song requests are kept in your account, so the song lands in your list once it’s added.',
    icon: Music2,
  },
}

/** A guest did something that needs an account: sign in with Google, or not now. */
export function SignInAsk() {
  const reason = useSignInAsk()
  if (!reason) return null
  const t = TEXT[reason]
  const Icon = t.icon
  const go = async () => {
    await signInWithGoogle()
    if (signedIn()) closeSignInAsk()
  }
  // on top of everything, site pages (song requests) included
  return createPortal(
    <div data-page-dialog className="overlay-in fixed inset-0 z-[85] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && closeSignInAsk()}>
      <div role="dialog" aria-modal aria-label={t.title} className="modal-in modal-card relative w-full max-w-sm rounded-2xl shadow-2xl p-4 sm:p-5">
        <button type="button" onClick={closeSignInAsk} aria-label="close" className="absolute top-3 right-3 p-1 text-sub hover:text-text"><X size={14} /></button>
        <div className="flex gap-3">
          <span className="shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-sub-alt text-main flex items-center justify-center"><Icon size={16} /></span>
          <div className="min-w-0 pr-4">
            <div className="text-[13px] sm:text-sm font-semibold text-text">{t.title}</div>
            <p className="mt-1 text-[12px] sm:text-[13px] text-sub leading-relaxed">{t.body}</p>
            <div className="mt-3 flex items-center gap-3">
              <button type="button" onClick={() => void go()}
                className="rounded-full bg-main text-bg text-xs font-medium px-4 py-1.5 hover:opacity-90 active:scale-[.98]">sign in with Google</button>
              <button type="button" onClick={closeSignInAsk} className="text-xs text-sub hover:text-text">not now</button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
