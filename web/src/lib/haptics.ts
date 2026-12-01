// A light tap you can feel on phones, for buttons and other presses.
//
// Android (Chrome, Samsung Internet …): the Vibration API, a few milliseconds long.
// iPhone: Safari has no Vibration API, but since iOS 18 a system switch
// (<input type="checkbox" switch>) gives the phone's own light tick when it's flipped —
// so a hidden one is flipped, through its label, from inside the tap. Older iPhones
// simply feel nothing. Computers never vibrate.
//
// Like the sound effects, never while a test records or the mic is open with the song
// playing: the motor's buzz would land in the take.

export type Haptic = 'tap' | 'select' | 'success' | 'warning'

const PATTERNS: Record<Haptic, number | number[]> = {
  tap: 8,
  select: 5,
  success: [10, 60, 14],
  warning: [18, 70, 18],
}

let enabled = true
let blocked: () => boolean = () => false
let iosSwitch: HTMLLabelElement | null = null
let flipping = false
let lastAt = 0

const touch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
const canVibrate = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
const isIOS = () => typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

/** The hidden iOS switch: made once, off screen, never focusable or read out. */
function iosLabel(): HTMLLabelElement {
  if (iosSwitch) return iosSwitch
  const label = document.createElement('label')
  label.setAttribute('aria-hidden', 'true')
  label.dataset.haptic = ''
  label.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  input.tabIndex = -1
  label.appendChild(input)
  document.body.appendChild(label)
  iosSwitch = label
  return label
}

export const haptics = {
  configure(on: boolean | undefined) {
    enabled = on !== false // settings saved before this existed: on
  },
  setBlocked(fn: () => boolean) {
    blocked = fn
  },
  /** Is this click the hidden switch being flipped (not a real tap)? */
  isOwn(el: Element | null): boolean {
    return flipping || !!el?.closest?.('[data-haptic]')
  },
  /** A light tap; call it from inside the tap itself (iPhones only allow it there). */
  play(kind: Haptic = 'tap') {
    if (!enabled || !touch() || blocked() || document.hidden) return
    const now = performance.now()
    if (now - lastAt < 40) return // one tap, one tick
    lastAt = now
    try {
      if (canVibrate()) {
        navigator.vibrate(PATTERNS[kind])
      } else if (isIOS()) {
        flipping = true
        iosLabel().click()
        if (kind === 'success' || kind === 'warning') setTimeout(() => iosLabel().click(), 90)
      }
    } catch {
      /* not allowed here: no tick */
    } finally {
      flipping = false
    }
  },
}
