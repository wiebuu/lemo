import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

/**
 * "Sign in to …" — one look for every time a guest needs an account: a small centred card
 * (a sheet from the bottom on phones), the reason, one clear button, and a way to say no.
 */
export function SignInCard({ icon, title, body, onSignIn, onClose }: {
  icon: ReactNode; title: string; body: string; onSignIn: () => void; onClose: () => void
}) {
  // on top of everything, site pages included
  return createPortal(
    <div data-page-dialog className="overlay-in fixed inset-0 z-[85] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal aria-label={title}
        className="modal-in modal-card relative w-full sm:max-w-[20rem] rounded-t-3xl sm:rounded-3xl shadow-2xl px-4 sm:px-6 pt-5 sm:pt-7 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-4 text-center">
        <button type="button" onClick={onClose} aria-label="close" className="absolute top-3 right-3 w-7 h-7 rounded-full flex items-center justify-center text-sub hover:text-text hover:bg-sub-alt"><X size={15} /></button>
        <span className="mx-auto w-9 h-9 sm:w-11 sm:h-11 rounded-2xl bg-main/12 text-main flex items-center justify-center">{icon}</span>
        <div className="mt-2.5 sm:mt-3.5 text-[14px] sm:text-[16px] font-semibold tracking-tight text-text">{title}</div>
        <p className="mt-1 sm:mt-1.5 text-[12px] sm:text-[13px] leading-snug sm:leading-relaxed text-sub text-balance">{body}</p>
        <button type="button" onClick={onSignIn}
          className="mt-3.5 sm:mt-5 w-full h-10 sm:h-11 rounded-full bg-text text-bg text-[13.5px] font-medium flex items-center justify-center gap-2.5 hover:opacity-90 active:scale-[.98] transition-all">
          <Google /> Continue with Google
        </button>
        <button type="button" onClick={onClose} className="mt-0.5 sm:mt-1 w-full h-8 sm:h-9 text-[12px] sm:text-[12.5px] text-sub hover:text-text">Not now</button>
      </div>
    </div>,
    document.body,
  )
}

/** Google's mark, as their sign-in buttons carry it. */
export function Google() {
  return (
    <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0" aria-hidden>
      <svg viewBox="0 0 18 18" width="13" height="13">
        <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
        <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
        <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1z" />
        <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
      </svg>
    </span>
  )
}
