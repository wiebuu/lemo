import { beforeEach, describe, expect, it, vi } from 'vitest'
import { APOLOGY_UNTIL, apologyDue, apologyShown, hideApology } from './apology'

const store = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('the apology note', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', store())
    vi.stubGlobal('sessionStorage', store())
  })
  const during = APOLOGY_UNTIL - 1000

  it('shows until its last day, then never', () => {
    expect(apologyDue(during)).toBe(true)
    expect(apologyDue(APOLOGY_UNTIL + 1)).toBe(false)
  })
  it('shows once a visit, and again on the next one', () => {
    apologyShown()
    expect(apologyDue(during)).toBe(false)
    vi.stubGlobal('sessionStorage', store())
    expect(apologyDue(during)).toBe(true)
  })
  it('stays away after "don’t show again"', () => {
    hideApology()
    vi.stubGlobal('sessionStorage', store())
    expect(apologyDue(during)).toBe(false)
  })
})
