// The disco's room, behind the lights, where each thing has one job — and none of them
// brightens the middle of the screen:
//
//   dust in the air (three distances)   how loud the song is
//   mirror-ball specks                  turn with the energy, glint on the kick
//   a dance floor to the horizon        new tiles on every kick
//   speaker meters up both sides        bass at the bottom … hi-hats at the top
//   a rail of lamps along the top       counts the song's beat; the whole rail on beat one
//   two follow-lights at the sides      the melody: up for high notes, down for low
//   a line along the horizon            fills from both sides as a build-up climbs
//   thin lasers up the sides            only the big lines and drops

import type { Sense } from './disco'

export interface Scene {
  ctx: CanvasRenderingContext2D
  W: number
  H: number
  t: number
  dt: number
  hue: number
  glow: number
  calm: boolean
  phone: boolean
  s: Sense
  /** the beat of the song being heard (its analysed grid), or null without one */
  beatIndex: number | null
  beatsPerBar: number
  /** the note the original is singing right now (MIDI), or null */
  midi: number | null
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

/** How much of a light is allowed at (x, y): little in the middle (graph, lyrics), all at the edges. */
export function edgeWeight(x: number, y: number, W: number, H: number): number {
  const d = Math.hypot((x - W / 2) / (W * 0.5), (y - H * 0.46) / (H * 0.48))
  const k = clamp01((d - 0.45) / 0.55)
  return 0.1 + 0.9 * k * k * (3 - 2 * k)
}

/** A steady pseudo-random 0..1 for a pair of whole numbers (floor tiles lit on each beat). */
export const dice = (a: number, b: number) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return v - Math.floor(v)
}

interface Mote { x: number; y: number; z: number; wob: number }

export class DiscoDepth {
  private motes: Mote[] = []
  private meter: number[] = []
  private spin = 0
  private lastBeat: number | null = null
  private flash = 0
  private pitch = 0.5
  private voice = 0
  private trail: number[] = []
  private since = 0

  draw(sc: Scene) {
    const { ctx, W, H, t, dt, hue, glow, calm, phone, s } = sc
    const unit = Math.min(W, H) / 400
    const pr = s.presence

    // dust in the air: near motes are bigger, brighter and rise faster (parallax)
    const want = phone ? 36 : 80
    while (this.motes.length < want) {
      const i = this.motes.length
      this.motes.push({ x: dice(i, 1), y: dice(i, 2), z: 0.25 + 0.75 * dice(i, 3) ** 1.6, wob: dice(i, 4) * 6.28 })
    }
    for (const m of this.motes) {
      if (!calm) {
        m.y -= dt * (0.006 + 0.03 * m.z) * (0.4 + s.energy)
        if (m.y < -0.02) m.y += 1.04
      }
      const x = (m.x + 0.012 * Math.sin(t * 0.35 + m.wob) * m.z) * W, y = m.y * H
      const a = (0.12 + 0.4 * m.z) * (0.35 + 0.65 * s.energy) * edgeWeight(x, y, W, H) * glow
      if (a < 0.015) continue
      ctx.fillStyle = `hsla(${hue + m.z * 70},80%,${70 + 15 * m.z}%,${a})`
      ctx.beginPath()
      ctx.arc(x, y, (0.5 + 1.7 * m.z) * unit, 0, 6.29)
      ctx.fill()
    }

    // the mirror ball overhead: rows of specks turning round the room, flashing a little on the kick
    if (!calm) this.spin += dt * (0.07 + 0.12 * s.energy + 0.2 * s.drop)
    const cx = W / 2, cy = -H * 0.3, big = Math.max(W, H)
    for (let row = 0; row < 4; row++) {
      const r = big * (0.42 + row * 0.22), count = (phone ? 16 : 26) + row * 6
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * 6.2832 + this.spin * (row % 2 ? -1 : 1) * (1 - row * 0.12)
        const x = cx + Math.cos(ang) * r * 1.25, y = cy + Math.sin(ang) * r
        if (x < -4 || x > W + 4 || y < -4 || y > H + 4) continue
        const twinkle = 0.55 + 0.45 * Math.sin(t * 2 + i * 1.7 + row)
        const a = (0.1 + 0.16 * s.kick + 0.12 * s.main) * twinkle * edgeWeight(x, y, W, H) * glow * (1 - row * 0.13)
        if (a < 0.015) continue
        ctx.fillStyle = `hsla(${hue + row * 28 + 30},90%,82%,${a})`
        ctx.beginPath()
        // stretched along its path, like light sliding over a wall
        ctx.ellipse(x, y, (3.4 - row * 0.4) * unit, (1.5 - row * 0.15) * unit, ang + 1.5708, 0, 6.29)
        ctx.fill()
      }
    }

    // the dance floor, running away to a horizon: thin lines, tiles lighting on each beat
    const top = H * 0.78, cols = phone ? 8 : 14, rows = 6
    const yAt = (k: number) => top + (H - top) * (k / rows) ** 1.7
    const xAt = (c: number, y: number) => cx + (c / cols - 0.5) * W * (0.55 + 1.55 * ((y - top) / (H - top)))
    for (let k = 0; k < rows; k++) {
      const y0 = yAt(k), y1 = yAt(k + 1)
      for (let c = 0; c < cols; c++) {
        const lit = dice(c + s.beat * 7, k + s.beat * 3)
        if (lit < 0.78) continue
        const side = 0.25 + 0.75 * Math.abs((c + 0.5) / cols - 0.5) * 2 // dimmer under the lyrics
        const a = (0.03 + 0.17 * s.kick) * side * ((k + 1) / rows) * glow * (calm ? 0.3 : 1)
        ctx.fillStyle = `hsla(${hue + (lit - 0.78) * 600},92%,62%,${a})`
        ctx.beginPath()
        ctx.moveTo(xAt(c, y0), y0)
        ctx.lineTo(xAt(c + 1, y0), y0)
        ctx.lineTo(xAt(c + 1, y1), y1)
        ctx.lineTo(xAt(c, y1), y1)
        ctx.closePath()
        ctx.fill()
      }
    }
    const fade = ctx.createLinearGradient(0, top, 0, H)
    fade.addColorStop(0, `hsla(${hue + 20},90%,70%,0)`)
    fade.addColorStop(1, `hsla(${hue + 20},90%,70%,${(0.1 + 0.08 * s.energy) * glow})`)
    ctx.strokeStyle = fade
    ctx.lineWidth = Math.max(0.6, 0.8 * unit)
    ctx.beginPath()
    for (let c = 0; c <= cols; c++) {
      ctx.moveTo(xAt(c, top), top)
      ctx.lineTo(xAt(c, H), H)
    }
    for (let k = 1; k <= rows; k++) {
      ctx.moveTo(0, yAt(k))
      ctx.lineTo(W, yAt(k))
    }
    ctx.stroke()

    // speaker meters up both sides: bass at the bottom, hats at the top
    const bars = phone ? 14 : 18
    const span = H * 0.5, base = H * 0.76, step = span / bars
    for (let i = 0; i < bars; i++) {
      const p = i / (bars - 1)
      const v = p < 0.25 ? pr.sub * (0.35 + 0.65 * s.kick) : p < 0.5 ? pr.bass : p < 0.75 ? pr.mid * (0.5 + 0.5 * s.snare) : pr.high * (0.5 + 0.5 * s.hat)
      const target = calm ? 0.2 : clamp01(v * (0.75 + 0.5 * dice(i, Math.floor(t * 9))))
      const was = this.meter[i] ?? 0
      this.meter[i] = was + (target - was) * Math.min(1, dt * (target > was ? 18 : 5))
      const len = (0.005 + (phone ? 0.036 : 0.06) * this.meter[i]) * W // clear of the note names
      const y = base - (i + 1) * step
      ctx.fillStyle = `hsla(${hue + p * 110},92%,66%,${(0.12 + 0.3 * this.meter[i]) * glow})`
      ctx.fillRect(0, y, len, step * 0.42)
      ctx.fillRect(W - len, y, len, step * 0.42)
    }

    // the lamp rail along the top: one step per beat, from both ends inwards; all of it on beat one
    const beatNo = sc.beatIndex ?? s.beat
    if (beatNo !== this.lastBeat) {
      this.lastBeat = beatNo
      this.flash = 1
    }
    this.flash *= Math.exp(-dt / 0.2)
    const per = Math.max(2, sc.beatsPerBar)
    const step4 = ((beatNo % per) + per) % per
    const lamps = phone ? 10 : 18
    for (let i = 0; i < lamps; i++) {
      const fromEnd = Math.min(i, lamps - 1 - i)
      const mine = fromEnd % per === step4
      const bar = step4 === 0 && sc.beatIndex !== null
      const lit = calm ? 0.2 : Math.max(mine ? this.flash : 0, bar ? this.flash * 0.7 : 0)
      const x = ((i + 0.5) / lamps) * W, y = 4 + 5 * unit
      const side = 0.35 + 0.65 * (Math.abs((i + 0.5) / lamps - 0.5) * 2) // the song's name sits in the middle
      const a = (0.1 + 0.7 * lit) * side * glow
      const h = hue + fromEnd * 22
      ctx.fillStyle = `hsla(${h},95%,72%,${a})`
      ctx.beginPath()
      ctx.arc(x, y, 1 + (1.9 + 1.8 * lit) * unit, 0, 6.29)
      ctx.fill()
      if (lit > 0.08) {
        const g = ctx.createLinearGradient(x, y, x, y + 34 * unit)
        g.addColorStop(0, `hsla(${h},95%,65%,${0.28 * lit * side * glow})`)
        g.addColorStop(1, `hsla(${h},95%,65%,0)`)
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(x - 1.5 * unit, y)
        ctx.lineTo(x + 1.5 * unit, y)
        ctx.lineTo(x + 9 * unit, y + 34 * unit)
        ctx.lineTo(x - 9 * unit, y + 34 * unit)
        ctx.closePath()
        ctx.fill()
      }
    }

    // two follow-lights: they ride the melody, high notes high, with a short tail
    if (sc.midi !== null) this.pitch += (clamp01((sc.midi - 45) / 33) - this.pitch) * Math.min(1, dt * 9)
    this.voice += ((sc.midi !== null ? 1 : 0) - this.voice) * Math.min(1, dt * (sc.midi !== null ? 10 : 3))
    this.since += dt
    if (this.since > 0.035) {
      this.since = 0
      this.trail.unshift(this.pitch)
      if (this.trail.length > 12) this.trail.pop()
    }
    if (this.voice > 0.03) {
      const inset = (phone ? 0.095 : 0.1) * W
      for (let i = this.trail.length - 1; i >= 0; i--) {
        const k = 1 - i / this.trail.length
        const y = H * (0.68 - 0.5 * this.trail[i])
        const a = this.voice * k * k * (i ? 0.22 : 0.75) * glow
        const r = (i ? 2.2 * k : 3.6 + 1.5 * pr.vocal) * unit
        for (const x of [inset - i * 1.6 * unit, W - inset + i * 1.6 * unit]) {
          ctx.fillStyle = `hsla(${hue + 15},95%,76%,${a})`
          ctx.beginPath()
          ctx.arc(x, y, r, 0, 6.29)
          ctx.fill()
          if (!i) {
            ctx.fillStyle = `hsla(${hue + 15},95%,70%,${a * 0.2})`
            ctx.beginPath()
            ctx.arc(x, y, r * 3.2, 0, 6.29)
            ctx.fill()
          }
        }
      }
    }

    // the build-up line: grows in from both sides along the horizon; full and bright as the drop lands
    const rise = Math.max(s.build, s.drop)
    if (rise > 0.06) {
      const len = clamp01(rise) * W * 0.5, h = Math.max(1, 1.4 * unit)
      for (const [x0, x1] of [[0, len], [W, W - len]] as const) {
        const g = ctx.createLinearGradient(x0, 0, x1, 0)
        g.addColorStop(0, `hsla(${hue + 120},100%,72%,${0.15 * rise * glow})`)
        g.addColorStop(1, `hsla(${hue + 120},100%,80%,${0.7 * rise * glow})`)
        ctx.fillStyle = g
        ctx.fillRect(Math.min(x0, x1), top - h / 2, Math.abs(x1 - x0), h)
      }
    }

    // thin lasers on the big lines and drops, fanning up the sides (never across the middle)
    const power = Math.max(s.main - 0.35, s.drop)
    if (!calm && power > 0.05) {
      ctx.lineWidth = Math.max(0.6, 0.9 * unit)
      for (let i = 0; i < (phone ? 3 : 5); i++) {
        for (const dir of [1, -1]) {
          const x0 = dir > 0 ? 0 : W, y0 = H * 0.8
          const swing = Math.sin(t * (0.7 + i * 0.17) + i * 2.1 + (dir > 0 ? 0 : 1.3))
          const x1 = x0 + dir * W * (0.04 + 0.07 * i + 0.05 * swing)
          const g = ctx.createLinearGradient(x0, y0, x1, 0)
          g.addColorStop(0, `hsla(${hue + 90 + i * 20},100%,70%,${0.34 * power * glow})`)
          g.addColorStop(1, `hsla(${hue + 90 + i * 20},100%,70%,0)`)
          ctx.strokeStyle = g
          ctx.beginPath()
          ctx.moveTo(x0, y0)
          ctx.lineTo(x1, 0)
          ctx.stroke()
        }
      }
    }
  }
}
