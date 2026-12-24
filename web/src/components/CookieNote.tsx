import { useEffect, useState } from 'react'
import { go } from '../pages/router'

const KEY = 'lemo.cookieNote'

/** A one-time, one-line note about cookies (sign-in), in the footer — in the page's
 * own flow, so it never covers anything. Shown on the first visit only: gone for good once
 * closed, and from the next page on even if it never was. */
export function CookieNote() {
  const [open, setOpen] = useState(() => {
    try {
      return !localStorage.getItem(KEY)
    } catch {
      return false
    }
  })
  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, 'seen') // seen once is enough: it doesn't come back
    } catch {
      /* private mode */
    }
  }, [])
  if (!open) return null
  const close = () => {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      /* private mode: it just shows again next visit */
    }
    setOpen(false)
  }
  return (
    <div role="note" className="fade-in w-full max-w-md mx-auto lg:mx-0 lg:max-w-[22rem] flex items-center gap-3 rounded-full bg-sub-alt text-sub text-[12px] pl-4 pr-1.5 py-1">
      <span className="flex-1">
        Lemody uses cookies for sign-in. <a href="/privacy" onClick={go} className="underline underline-offset-2 hover:text-text">Privacy</a>
      </span>
      <button type="button" onClick={close} className="rounded-full bg-text text-bg font-medium px-3 h-7">OK</button>
    </div>
  )
}
