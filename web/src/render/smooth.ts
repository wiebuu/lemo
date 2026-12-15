// What keeps the graph's movement calm: a song clock that glides between the audio clock's
// steps, and a spring for the view's height and zoom (it eases out and in, never lurches).

/**
 * The audio clock moves in small jumps (a few to a few tens of milliseconds), which shows as
 * a shiver when drawn directly. This follows it with the screen's own clock, nudged gently
 * back into step. A seek, a loop or a pause is taken at once.
 */
export class SongClock {
  private shown = 0
  private raw = 0
  private at = 0
  private movedAt = 0
  private movedRaw = 0
  private rate = 1
  /** the song is moving: keep drawing every frame */
  running = false

  /** `raw`: the audio clock's song time; `now`: the screen's clock, seconds. */
  read(raw: number, now: number): number {
    const dt = now - this.at
    this.at = now
    // a seek or a loop is a real jump; a small step back (the clock being nudged into step with the video) is eased, not snapped
    const jumped = Math.abs(raw - this.shown) > 0.25 || (raw < this.raw - 0.03 && Math.abs(raw - this.shown) > 0.1)
    if (raw !== this.raw) {
      const span = now - this.movedAt
      // the speed it really plays at (0.75× practice included), measured over a short stretch
      if (!jumped && span >= 0.2 && span < 0.6) this.rate += 0.3 * (Math.max(0, Math.min(2, (raw - this.movedRaw) / span)) - this.rate)
      if (jumped || span >= 0.2) {
        this.movedAt = now
        this.movedRaw = raw
      }
      this.raw = raw
      this.running = true
    } else if (now - this.movedAt > 0.35) this.running = false
    if (jumped || !this.running || dt > 0.2) return (this.shown = raw)
    const next = this.shown + this.rate * dt + (raw - this.shown) * (1 - Math.exp(-dt / 0.25))
    return (this.shown = Math.max(this.shown, next)) // never steps backwards while playing
  }
}

/** A critically damped spring: starts gently, arrives gently, no overshoot. */
export class Spring {
  x: number
  private v = 0
  private omega: number

  constructor(x: number, omega: number) {
    this.x = x
    this.omega = omega
  }

  snap(x: number) {
    this.x = x
    this.v = 0
  }

  step(target: number, dt: number): number {
    const w = this.omega
    const d = this.x - target
    const e = Math.exp(-w * dt)
    const k = (this.v + w * d) * dt
    this.x = target + (d + k) * e
    this.v = (this.v - w * k) * e
    return this.x
  }

  moving(target: number) {
    return Math.abs(this.x - target) > 0.02 || Math.abs(this.v) > 0.02
  }
}
