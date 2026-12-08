// The singing course: how notes are written (Sa Re Ga, Do Re Mi, C D E, 1 2 3) and the
// lessons, one new note at a time — the way a typing course adds one key at a time.
// Everything is in semitones above your home note (Sa / Do / 1), so any voice fits.

import { midiToNoteName } from '../lib/music'

export type Notation = 'sargam' | 'solfege' | 'letters' | 'numbers'

export const NOTATIONS: { id: Notation; label: string; tip: string }[] = [
  { id: 'solfege', label: 'Do Re Mi', tip: 'Solfège — how most of the world learns to sing' },
  { id: 'sargam', label: 'Sa Re Ga', tip: 'Sargam — Indian classical' },
  { id: 'letters', label: 'C D E', tip: 'Note names — as on a piano' },
  { id: 'numbers', label: '1 2 3', tip: 'Numbers — the steps of the scale' },
]

/** India (and nearby) learns with Sa Re Ga; everyone else gets Do Re Mi first. */
export function defaultNotation(): Notation {
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language]
  return langs.some((l) => /-(IN|NP|PK|BD|LK)$/i.test(l) || /^(hi|bn|mr|ta|te|kn|ml|gu|pa|ne|ur)\b/i.test(l)) ? 'sargam' : 'solfege'
}

/** The major scale, in semitones above home: the 8 notes the course climbs. */
export const SCALE = [0, 2, 4, 5, 7, 9, 11, 12]

const NAMES: Record<Exclude<Notation, 'letters'>, string[]> = {
  sargam: ['Sa', 'Re', 'Ga', 'Ma', 'Pa', 'Dha', 'Ni'],
  solfege: ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Ti'],
  numbers: ['1', '2', '3', '4', '5', '6', '7'],
}

/** The five notes between the scale's: komal / tivra swaras, the chromatic syllables, flats. */
const BETWEEN: Record<Exclude<Notation, 'letters'>, Record<number, string>> = {
  sargam: { 1: 'Re♭', 3: 'Ga♭', 6: 'Ma♯', 8: 'Dha♭', 10: 'Ni♭' },
  solfege: { 1: 'Ra', 3: 'Me', 6: 'Fi', 8: 'Le', 10: 'Te' },
  numbers: { 1: '2♭', 3: '3♭', 6: '4♯', 8: '6♭', 10: '7♭' },
}

export interface Label {
  text: string
  /** -1 the octave below home, 0, 1 the octave above (drawn as a dot below / above, as written) */
  oct: number
}

/** How a note (semitones above home) is written in this notation. */
export function label(semis: number, notation: Notation, home: number): Label {
  const oct = Math.floor(semis / 12)
  const within = semis - oct * 12
  if (notation === 'letters') return { text: midiToNoteName(home + semis).replace(/-?\d+$/, ''), oct }
  const deg = SCALE.indexOf(within)
  if (deg < 0) return { text: BETWEEN[notation][within], oct }
  return { text: NAMES[notation][deg], oct }
}

/** The home note's name, for sentences ("Sa", "Do", "1", "D"). */
export const homeName = (notation: Notation, home: number) => label(0, notation, home).text

// ---------------------------------------------------------------- reading a typed line

const WORDS: Record<string, number> = {
  sa: 0, re: 2, ri: 2, ga: 4, ma: 5, pa: 7, dha: 9, dh: 9, da: 9, ni: 11,
  do: 0, mi: 4, fa: 5, so: 7, sol: 7, la: 9, ti: 11, si: 11,
  ra: 1, me: 3, fi: 6, le: 8, te: 10,
}
const LETTERS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }

/**
 * "do re mi do'" / "sa re ga" / "1 2 3 8" / "c d e" → semitones above home.
 * A ' after a note is the one above, a , after it (or . before) the one below.
 * Letters are real note names, placed in the octave from home upward.
 */
export function parseLine(text: string, home: number): number[] {
  const out: number[] = []
  for (const raw of text.toLowerCase().split(/[\s|/–—-]+/)) {
    const m = /^(\.?)([a-z]+|[1-8])([#♯♭]?)(['’]?)(,?)$/.exec(raw)
    if (!m) continue
    const [, dotBefore, word, acc, up, down] = m
    let s: number | undefined
    if (/^[1-8]$/.test(word)) s = SCALE[Number(word) - 1]
    else if (word in WORDS) s = WORDS[word]
    else if (word.length === 1 && word in LETTERS) s = (((LETTERS[word] - home) % 12) + 12) % 12
    else if (word.length === 2 && word[0] in LETTERS && word[1] === 'b') s = (((LETTERS[word[0]] - 1 - home) % 12) + 12) % 12
    if (s === undefined) continue
    if (acc === '#' || acc === '♯') s += 1
    if (acc === 'b' || acc === '♭') s -= 1
    out.push(s + (up ? 12 : dotBefore || down ? -12 : 0))
  }
  return out
}

/** Notes → a line the person can read back and edit, in their notation. */
export function writeLine(notes: number[], notation: Notation, home: number) {
  return notes.map((s) => {
    const l = label(s, notation, home)
    return l.text + (l.oct > 0 ? "'" : l.oct < 0 ? ',' : '')
  }).join(' ')
}

// ---------------------------------------------------------------- the lessons

export type StepKind = 'intro' | 'drill' | 'practice' | 'test'

export const STEPS: Record<StepKind, { name: string; how: string; /** each note played before you sing it */ autoplay: boolean }> = {
  intro: { name: 'Meet the note', how: 'Listen, sing it back, and hold it until the ring fills.', autoplay: true },
  drill: { name: 'Drill', how: 'Every note is played for you first. Sing it back and hold.', autoplay: true },
  practice: { name: 'Practice', how: 'Only the first note is played. Stuck? Press space to hear the one you’re on.', autoplay: false },
  test: { name: 'Test', how: 'On your own: you hear your home note, then find the rest by ear.', autoplay: false },
}

export interface Lesson {
  id: string
  /** the note this lesson adds, in semitones above home; none for a review lesson */
  adds?: number
  /** title for review lessons (new-note lessons are titled "Meet Re" etc.) */
  title?: string
  about: string
  /** how long each note has to be held in tune, seconds */
  hold: number
  /** how close counts as in tune, cents (30 unless the lesson is stricter) */
  tol?: number
  /** the last lesson of a unit: needs two stars before the next unit opens */
  check?: boolean
  /** lines, in semitones above home */
  drill: number[]
  practice: number[]
  test: number[]
}

export interface Unit {
  title: string
  about: string
  lessons: Lesson[]
}

/** Scale degrees (1–8) → semitones. */
const d = (...degrees: number[]) => degrees.map((x) => SCALE[x - 1])
/** A shape moved up (or down) the scale one step at a time: the classic "alankar" patterns. */
function climb(shape: number[], steps: number, down = false): number[] {
  const out: number[] = []
  for (let k = 0; k < steps; k++) for (const x of shape) out.push(SCALE[down ? x - 1 - k : x - 1 + k])
  return out
}

type Extra = Partial<Pick<Lesson, 'adds' | 'title' | 'hold' | 'tol' | 'check'>>
const L = (id: string, about: string, drill: number[], practice: number[], test: number[], x: Extra = {}): Lesson =>
  ({ id, about, hold: 1, drill, practice, test, ...x })

// ids are what progress is saved under: add new ones, never rename.
export const UNITS: Unit[] = [
  { title: 'The scale, note by note', about: 'One new note at a time.', lessons: [
    L('l1', 'The note everything else is measured from.', d(1, 1, 1, 1), d(1, 1, 1, 1, 1, 1), d(1, 1, 1, 1), { adds: 0 }),
    L('l2', 'The first step up.', d(1, 2, 1, 2, 2, 1), d(1, 2, 1, 1, 2, 2, 1, 2, 1), d(2, 1, 2, 1, 1, 2, 1), { adds: 2 }),
    L('l3', 'Three notes: the start of every tune.', d(2, 3, 2, 3, 3, 2), d(1, 2, 3, 2, 1, 3, 1, 2, 3), d(3, 2, 1, 1, 3, 2, 3, 1), { adds: 4 }),
    L('l4', 'Only half a step above — listen closely.', d(3, 4, 3, 4, 4, 3), d(1, 2, 3, 4, 3, 2, 1, 4, 3, 4), d(4, 3, 2, 1, 2, 4, 3, 1), { adds: 5 }),
    L('l5', 'The strongest note after home.', d(4, 5, 4, 5, 5, 4), d(1, 2, 3, 4, 5, 4, 3, 2, 1, 5, 3, 5), d(5, 4, 3, 5, 1, 3, 5, 1), { adds: 7 }),
    L('l6', 'Past the middle of the scale.', d(5, 6, 5, 6, 6, 5), d(1, 3, 5, 6, 5, 4, 3, 6, 5, 6), d(6, 5, 3, 1, 4, 6, 5, 1), { adds: 9 }),
    L('l7', 'The note that leans up towards home.', d(6, 7, 6, 7, 7, 6), d(5, 6, 7, 6, 5, 3, 7, 6, 5, 7), d(7, 6, 5, 4, 3, 2, 1, 7, 1), { adds: 11 }),
    L('l8', 'Home again, one octave up: the whole scale.', d(7, 8, 7, 8, 8, 7), d(1, 2, 3, 4, 5, 6, 7, 8), d(8, 7, 6, 5, 4, 3, 2, 1), { adds: 12, check: true }),
  ] },
  { title: 'Moving around', about: 'The whole scale, in any order.', lessons: [
    L('l9', 'The full scale, both ways, without stopping.', d(1, 2, 3, 4, 5, 6, 7, 8), d(8, 7, 6, 5, 4, 3, 2, 1), d(1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1), { title: 'Up and down' }),
    L('l10', 'Skip a note each time: one up, one back.', d(1, 3, 2, 4, 3, 5), d(1, 3, 2, 4, 3, 5, 4, 6, 5, 7, 6, 8), d(8, 6, 7, 5, 6, 4, 5, 3, 4, 2, 3, 1), { title: 'Skips' }),
    L('l11', 'Big jumps — hear the note before you sing it.', d(1, 5, 1, 5), d(1, 5, 3, 8, 5, 1), d(1, 8, 5, 3, 1, 4, 6, 8, 1), { title: 'Leaps' }),
    L('l12', 'Hold each one steady for three seconds.', d(1, 3, 5), d(1, 5, 8, 5, 1), d(8, 5, 3, 1), { title: 'Long notes', hold: 3, check: true }),
  ] },
  { title: 'A steady voice', about: 'Longer breaths, no wobble.', lessons: [
    L('s1', 'Two seconds on every step.', d(1, 2, 3), d(1, 2, 3, 4, 5), d(5, 4, 3, 2, 1), { title: 'Steady steps', hold: 2 }),
    L('s2', 'The upper half, held.', d(5, 6, 7), d(5, 6, 7, 8, 7), d(8, 7, 6, 5, 8), { title: 'Steady up high', hold: 2 }),
    L('s3', 'Three seconds on the pillars: home, third, fifth.', d(1, 3, 5), d(5, 3, 1, 5, 3, 1), d(1, 5, 3, 1, 3), { title: 'Three-second pillars', hold: 3 }),
    L('s4', 'Closer than before: stay in the middle of the note.', d(1, 5, 1), d(1, 2, 3, 2, 1), d(3, 5, 4, 2, 1), { title: 'Dead centre', hold: 2, tol: 25 }),
    L('s5', 'Four seconds. Breathe low first.', d(1, 5), d(1, 3, 5, 3), d(5, 8, 5, 1), { title: 'Four seconds', hold: 4 }),
    L('s6', 'Five seconds, as still as you can.', d(1), d(1, 5, 1), d(1, 3, 5, 8), { title: 'Five seconds', hold: 5, check: true }),
  ] },
  { title: 'Jumps', about: 'Every distance from home, until you know it by ear.', lessons: [
    L('j1', 'Next-door notes, both ways.', d(1, 2, 3, 2), d(3, 4, 5, 4, 3, 2), d(2, 3, 4, 3, 5, 4, 2, 1), { title: 'Seconds' }),
    L('j2', 'Home to the third and back.', d(1, 3, 1, 3), d(1, 3, 2, 4, 1, 3), d(3, 1, 5, 3, 4, 2, 3, 1), { title: 'Thirds' }),
    L('j3', 'The sound of “here comes the bride”.', d(1, 4, 1, 4), d(1, 4, 2, 5, 3, 6), d(4, 1, 6, 3, 5, 2, 4, 1), { title: 'Fourths' }),
    L('j4', 'The most open jump.', d(1, 5, 1, 5), d(1, 5, 2, 6, 3, 7), d(5, 1, 7, 3, 6, 2, 5, 1), { title: 'Fifths' }),
    L('j5', 'A wide, sweet jump.', d(1, 6, 1, 6), d(1, 6, 2, 7, 3, 8), d(6, 1, 8, 3, 7, 2, 6, 1), { title: 'Sixths' }),
    L('j6', 'Almost an octave: aim just under home.', d(1, 7, 1, 7), d(1, 7, 2, 8, 7, 1), d(7, 1, 8, 2, 7, 5, 1), { title: 'Sevenths' }),
    L('j7', 'The same note, eight steps apart.', d(1, 8, 1, 8), d(1, 8, 5, 1, 8, 3), d(8, 1, 5, 8, 1, 3, 8, 1), { title: 'Octaves' }),
    L('j8', 'All of them, mixed.', d(1, 3, 1, 5, 1, 8), d(1, 4, 2, 6, 3, 8, 5, 1), d(1, 6, 4, 8, 2, 7, 3, 5, 1), { title: 'Any jump', check: true }),
  ] },
  { title: 'Patterns', about: 'The classic alankars: shapes that climb the scale.', lessons: [
    L('p1', 'Each note twice, up and down.', d(1, 1, 2, 2, 3, 3), climb([1, 1], 8), climb([8, 8], 8, true), { title: 'Pairs' }),
    L('p2', 'Three up, then start one higher.', climb([1, 2, 3], 3), climb([1, 2, 3], 6), climb([1, 2, 3], 6), { title: 'Threes' }),
    L('p3', 'Three down, then start one lower.', climb([8, 7, 6], 3, true), climb([8, 7, 6], 6, true), climb([8, 7, 6], 6, true), { title: 'Threes down' }),
    L('p4', 'Four up, then start one higher.', climb([1, 2, 3, 4], 2), climb([1, 2, 3, 4], 5), climb([1, 2, 3, 4], 5), { title: 'Fours' }),
    L('p5', 'Four down, then start one lower.', climb([8, 7, 6, 5], 2, true), climb([8, 7, 6, 5], 5, true), climb([8, 7, 6, 5], 5, true), { title: 'Fours down' }),
    L('p6', 'Up two, back one.', climb([1, 2, 1], 3), climb([1, 2, 1], 7), climb([2, 1, 2], 7), { title: 'Rocking' }),
    L('p7', 'Skip a note, climbing.', climb([1, 3], 3), climb([1, 3], 6), climb([8, 6], 6, true), { title: 'Skipping ladder' }),
    L('p8', 'A turn around each note.', climb([1, 2, 3, 2], 2), climb([1, 2, 3, 2], 6), climb([1, 2, 3, 2], 6), { title: 'Turns' }),
    L('p9', 'Up three, jump back, climb.', climb([1, 2, 3, 1], 2), climb([1, 2, 3, 1], 6), climb([1, 2, 3, 1], 6), { title: 'Loops' }),
    L('p10', 'The whole climb and the whole way down.', climb([1, 3, 2, 4], 2), climb([1, 3, 2, 4], 5), climb([8, 6, 7, 5], 5, true), { title: 'Zigzag', check: true }),
  ] },
  { title: 'Below home', about: 'The low notes under your home note.', lessons: [
    L('b1', 'Half a step under home.', [0, -1, 0, -1], [0, 2, 0, -1, 0, -1, 0], [0, -1, 0, 2, -1, 0], { adds: -1 }),
    L('b2', 'Lower still — relax, don’t push.', [-1, -3, -1, -3], [0, -1, -3, -1, 0, -3], [-3, -1, 0, 2, 0, -3, 0], { adds: -3 }),
    L('b3', 'The low fifth: loose throat, easy breath.', [-3, -5, -3, -5], [0, -1, -3, -5, -3, -1, 0], [-5, 0, -3, 2, -5, -1, 0], { adds: -5 }),
    L('b4', 'From low to middle and back.', [-5, 0, -5, 0], [-5, -3, -1, 0, 2, 4, 2, 0], [-5, 4, -3, 2, -1, 0], { title: 'Across home' }),
    L('b5', 'Low pattern: three up, climbing.', [-5, -3, -1], [-5, -3, -1, -3, -1, 0, -1, 0, 2, 0, 2, 4], [4, 2, 0, 2, 0, -1, 0, -1, -3, -1, -3, -5, 0], { title: 'Low ladder', check: true }),
  ] },
  { title: 'The in-between notes', about: 'Flats and sharps: half steps by ear.', lessons: [
    L('h1', 'Just under the third.', [3, 4, 3, 4], [0, 2, 3, 2, 0, 3, 4, 3], [3, 0, 4, 3, 2, 3, 0], { adds: 3 }),
    L('h2', 'Just under the seventh.', [10, 11, 10, 11], [7, 9, 10, 9, 7, 10, 12], [10, 7, 12, 11, 10, 9, 7], { adds: 10 }),
    L('h3', 'Just under the sixth.', [8, 9, 8, 9], [7, 8, 7, 5, 8, 7], [8, 7, 9, 8, 5, 8, 7, 0], { adds: 8 }),
    L('h4', 'Just above home: tiny and tricky.', [1, 0, 1, 0], [0, 1, 0, 2, 1, 0], [1, 0, 3, 1, 4, 1, 0], { adds: 1 }),
    L('h5', 'The sharp fourth, leaning into the fifth.', [6, 7, 6, 7], [4, 6, 7, 6, 4, 7], [6, 7, 5, 6, 4, 6, 7, 0], { adds: 6 }),
    L('h6', 'Neighbours, half a step apart.', [4, 5, 11, 12], [0, 1, 2, 3, 4, 5, 6, 7], [7, 6, 5, 4, 3, 2, 1, 0], { title: 'Half-step walk', tol: 28 }),
    L('h7', 'All twelve, up and down.', [7, 8, 9, 10, 11, 12], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], [12, 10, 8, 7, 6, 4, 3, 1, 0], { title: 'Every note', tol: 28, check: true }),
  ] },
  { title: 'Moods and ragas', about: 'Other scales: each has its own feeling.', lessons: [
    L('m1', 'Five notes, no half steps: calm and bright.', [0, 2, 4, 7], [0, 2, 4, 7, 9, 12, 9, 7, 4, 2, 0], [12, 9, 7, 4, 7, 2, 4, 0], { title: 'Pentatonic · Bhoopali' }),
    L('m2', 'The sad scale.', [0, 2, 3, 2, 0], [0, 2, 3, 5, 7, 8, 10, 12], [12, 10, 8, 7, 5, 3, 2, 0], { title: 'Minor · Asavari' }),
    L('m3', 'Soft and thoughtful.', [0, 2, 3, 5], [0, 2, 3, 5, 7, 9, 10, 12], [12, 10, 9, 7, 5, 3, 2, 0, 3, 0], { title: 'Dorian · Kafi' }),
    L('m4', 'Playful: the seventh comes down.', [7, 9, 10, 9], [0, 2, 4, 5, 7, 9, 10, 12], [12, 10, 9, 7, 5, 4, 2, 0], { title: 'Mixolydian · Khamaj' }),
    L('m5', 'Dreamy: the fourth goes up.', [4, 6, 7, 6], [0, 2, 4, 6, 7, 9, 11, 12], [12, 11, 9, 7, 6, 4, 2, 0], { title: 'Lydian · Kalyan' }),
    L('m6', 'Deep and tender.', [0, 1, 3, 1, 0], [0, 1, 3, 5, 7, 8, 10, 12], [12, 10, 8, 7, 5, 3, 1, 0], { title: 'Phrygian · Bhairavi' }),
    L('m7', 'Morning raga: solemn, with wide gaps.', [0, 1, 4, 5], [0, 1, 4, 5, 7, 8, 11, 12], [12, 11, 8, 7, 5, 4, 1, 0], { title: 'Bhairav', check: true }),
  ] },
  { title: 'Sharp ear', about: 'Stricter: only dead on counts.', lessons: [
    L('e1', 'The scale, within a fifth of a half step.', d(1, 2, 3, 4), d(1, 2, 3, 4, 5, 6, 7, 8), d(8, 7, 6, 5, 4, 3, 2, 1), { title: 'Fine scale', tol: 22 }),
    L('e2', 'Jumps, with no room to slide.', d(1, 5, 1, 3), d(1, 3, 5, 8, 5, 3, 1), d(1, 6, 3, 8, 4, 7, 5, 1), { title: 'Fine jumps', tol: 22 }),
    L('e3', 'Half steps, precisely.', [0, 1, 2, 3], [4, 5, 6, 7, 8, 7, 6, 5], [11, 12, 10, 11, 5, 6, 4, 0], { title: 'Fine half steps', tol: 22 }),
    L('e4', 'Long and exact.', d(1, 5), d(1, 3, 5, 8), d(8, 5, 3, 1), { title: 'Fine and long', tol: 22, hold: 3 }),
    L('e5', 'Patterns, precisely.', climb([1, 2, 3], 3), climb([1, 3, 2, 4], 5), climb([8, 7, 6, 5], 5, true), { title: 'Fine patterns', tol: 22 }),
    L('e6', 'Low to high, dead on.', [-5, 0, 4], [-5, -1, 2, 5, 9, 12], [12, -5, 7, -3, 4, -1, 0], { title: 'Fine range', tol: 20, check: true }),
  ] },
  { title: 'Mastery', about: 'Long lines. Everything you know.', lessons: [
    L('x1', 'Two climbing patterns back to back.', climb([1, 2, 3, 4], 3), [...climb([1, 2, 3], 6), ...climb([8, 7, 6], 6, true)], [...climb([1, 2, 3, 4], 5), ...climb([8, 7, 6, 5], 5, true)], { title: 'Marathon', tol: 25 }),
    L('x2', 'Wide leaps across your range.', [-5, 7, 0, 12], [-5, 4, -3, 7, -1, 9, 0, 12], [12, -5, 9, -3, 7, -1, 4, 0], { title: 'Range leaps', tol: 25 }),
    L('x3', 'Surprises from the in-between notes.', [0, 3, 6, 8], [0, 3, 5, 6, 7, 10, 8, 12], [12, 6, 10, 3, 8, 1, 7, 4, 0], { title: 'Chromatic leaps', tol: 25 }),
    L('x4', 'Held notes in a minor mood.', [0, 3, 7], [0, 3, 7, 8, 7, 3], [12, 8, 7, 3, 2, 0], { title: 'Slow minor', tol: 22, hold: 4 }),
    L('x5', 'Every jump from home, twice over.', d(1, 2, 1, 3, 1, 4), d(1, 5, 1, 6, 1, 7, 1, 8), d(1, 3, 1, 6, 1, 2, 1, 8, 1, 4, 1, 7, 1, 5), { title: 'Home and away', tol: 22 }),
    L('x6', 'The final test: long, strict, complete.', [0, 4, 7, 12], [...climb([1, 3, 2, 4], 5), 12, 7, 4, 0], [0, 2, 4, 7, 12, 11, 9, 6, 7, 3, 5, 1, 4, -1, 0, -3, -5, 0], { title: 'The graduation', tol: 20, hold: 2 }),
  ] },
]

export const LESSONS: Lesson[] = UNITS.flatMap((u) => u.lessons)

export function lessonTitle(l: Lesson, notation: Notation, home: number) {
  if (l.adds === undefined) return l.title ?? ''
  if (l.adds === 0) return `Home note: ${homeName(notation, home)}`
  const n = label(l.adds, notation, home)
  return `Meet ${n.text}${n.oct > 0 ? ' (high)' : n.oct < 0 ? ' (low)' : ''}`
}

export function lessonSteps(l: Lesson): { kind: StepKind; notes: number[] }[] {
  const steps: { kind: StepKind; notes: number[] }[] = []
  if (l.adds !== undefined) steps.push({ kind: 'intro', notes: [l.adds, l.adds, l.adds] })
  steps.push({ kind: 'drill', notes: l.drill })
  steps.push({ kind: 'practice', notes: l.practice })
  steps.push({ kind: 'test', notes: l.test })
  return steps
}

/** The notes a lesson uses (for the course map and the stairs). */
export function lessonNotes(l: Lesson): number[] {
  return [...new Set([...l.drill, ...l.practice, ...l.test])].sort((a, b) => a - b)
}

/** The steps a picture of these notes needs: the scale, plus any of them outside it. */
export function stepsFor(notes: number[]): number[] {
  return [...new Set([...SCALE, ...notes])].sort((a, b) => a - b)
}

/** One sentence placing the new note: "Re sits a whole step above Sa." */
export function introText(l: Lesson, notation: Notation, home: number) {
  if (l.adds === undefined) return l.about
  if (l.adds === 0) return `${homeName(notation, home)} is your home note — every other note is measured from it. Listen, sing it back, hold it steady.`
  const name = (s: number) => label(s, notation, home).text
  if (l.adds < 0) return `${name(l.adds)} sits below ${homeName(notation, home)}, your home note. ${l.about}`
  const i = SCALE.indexOf(l.adds)
  if (i < 0) return `${name(l.adds)} sits between ${name(l.adds - 1)} and ${name(l.adds + 1)}. ${l.about}`
  const gap = SCALE[i] - SCALE[i - 1] === 1 ? 'just a half step' : 'a whole step'
  return `${name(l.adds)} sits ${gap} above ${name(SCALE[i - 1])}. ${l.about}`
}

/** A lesson is open once the one before is passed (two stars at the end of a unit). */
export function isOpen(best: Record<string, { stars: number }>, i: number) {
  if (i === 0 || best[LESSONS[i].id]) return true
  const before = LESSONS[i - 1]
  const b = best[before.id]
  return !!b && (!before.check || b.stars >= 2)
}

/** Stars for a stage: how close you were, and how quickly you found each note. */
export function starsFor(accuracy: number, findSeconds: number) {
  if (accuracy >= 88 && findSeconds <= 3) return 3
  if (accuracy >= 78 && findSeconds <= 6) return 2
  return 1
}
