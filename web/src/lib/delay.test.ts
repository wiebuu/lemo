import { describe, expect, it } from 'vitest'
import { steadyDelay } from './delay'

describe('steadyDelay', () => {
  it('needs three checks', () => expect(steadyDelay([240, 250])).toBeNull())
  it('three alike, big checks: the delay', () => expect(steadyDelay([250, 240, 260])).toBe(250))
  it('works the other way round too (a line ahead of the music)', () => expect(steadyDelay([-180, -190, -170])).toBe(-180))
  it('a small lag is the singer, not the headphones', () => expect(steadyDelay([80, 90, 70])).toBeNull())
  it('checks that disagree are not a steady delay', () => expect(steadyDelay([250, 140, 300])).toBeNull())
  it('a check that flips sign breaks it', () => expect(steadyDelay([250, -240, 250])).toBeNull())
  it('only the last three count', () => expect(steadyDelay([0, 30, 250, 240, 260])).toBe(250))
})
