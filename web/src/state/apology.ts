// The note about the new look: shown when someone opens Lemody, for three days, unless they said not again.

const HIDE = 'lemo.apology.hide'
const SEEN = 'lemo.apology.seen'
/** The end of 18 December 2026, India time. */
export const APOLOGY_UNTIL = Date.parse('2026-12-18T23:59:59+05:30')

const read = (s: () => Storage, k: string) => {
  try {
    return s().getItem(k) !== null
  } catch {
    return false // storage blocked
  }
}
const write = (s: () => Storage, k: string) => {
  try {
    s().setItem(k, '1')
  } catch {
    /* storage blocked: it just shows again */
  }
}

/** Guests and signed-in singers alike: once each time they open the site, not on every reload. */
export const apologyDue = (now = Date.now()) =>
  now < APOLOGY_UNTIL && !read(() => localStorage, HIDE) && !read(() => sessionStorage, SEEN)

export const apologyShown = () => write(() => sessionStorage, SEEN)
/** Never again on this device. */
export const hideApology = () => write(() => localStorage, HIDE)
