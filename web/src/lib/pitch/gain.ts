// A phone's microphone, with the phone's own automatic gain switched off (it bends the
// pitch), often hears a voice very quietly: the line then keeps breaking, because the
// silence gate sits above the voice. This lifts what the pitch detector listens to — never
// what is recorded or scored — until the voice reaches a healthy level, but no further than
// the room's noise allows, and slowly, so it never pumps.

/** The voice level (RMS) the detector is happy with: at or above this, nothing is changed. */
const TARGET = 0.05
const MAX_GAIN = 16
/** Never lift the room's noise above this (RMS): it would pass for singing. */
const NOISE_CEILING = 0.03

export class InputGain {
  /** typical level of the voice, followed from the loud frames (rises fast, falls over ~13 s) */
  private voice = 0
  /** the room: the quietest the mic gets (falls at once, rises over ~35 s) */
  private floor = -1
  gain = 1

  /** One analysed hop (~94 a second) with its raw RMS: the gain to listen with now. */
  update(rms: number): number {
    if (this.floor < 0) this.floor = rms
    this.floor = rms < this.floor ? rms : this.floor + (rms - this.floor) * 0.0003
    if (rms > Math.max(this.floor * 3, 0.002)) {
      this.voice = rms > this.voice ? this.voice + (rms - this.voice) * 0.3 : this.voice * 0.9992
    } else this.voice *= 0.9992
    let want = 1
    if (this.voice > 0.002) {
      want = Math.min(MAX_GAIN, Math.max(1, TARGET / this.voice), NOISE_CEILING / Math.max(this.floor, 1e-4))
      want = Math.max(1, want)
    }
    this.gain += (want - this.gain) * 0.02
    return this.gain
  }

  reset() {
    this.voice = 0
    this.floor = -1
    this.gain = 1
  }
}
