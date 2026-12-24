import { describe, expect, it } from 'vitest'
import { fullHeight } from './appHeight'

const iphone = { standalone: true, innerWidth: 393, innerHeight: 793, screenWidth: 393, screenHeight: 852 }

describe('fullHeight', () => {
  it('uses the whole screen where iOS leaves the status bar out', () => {
    expect(fullHeight(iphone)).toBe(852)
    expect(fullHeight({ ...iphone, innerWidth: 852, innerHeight: 373 })).toBe(393) // on its side
  })
  it('leaves it to the browser everywhere else', () => {
    expect(fullHeight({ ...iphone, standalone: false })).toBeNull() // in Safari, with its bars
    expect(fullHeight({ ...iphone, innerHeight: 852 })).toBeNull() // already right
    expect(fullHeight({ ...iphone, innerHeight: 500 })).toBeNull() // a keyboard, not a status bar
    expect(fullHeight({ standalone: true, innerWidth: 507, innerHeight: 1130, screenWidth: 820, screenHeight: 1180 })).toBeNull() // split screen
  })
})
