// What each song's page says about singing it, from the facts Lemody measured in its
// melody (scripts/song-facts.json, made by scripts/song-facts.py): range, top note, key,
// tempo, long notes, jumps, the hardest stretch, and how hard it is next to the others.
// Every sentence comes from that song's own numbers, so no two pages say the same.

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const noteName = (m) => `${NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

export const LEVELS = ['easy', 'fairly easy', 'medium', 'challenging', 'hard']

/** Grades every song 1–5 against all the others (by its raw score), so the levels spread out. */
export function gradeAll(facts) {
  const scores = Object.values(facts).map((f) => f.score).sort((a, b) => a - b)
  const at = (q) => scores[Math.min(scores.length - 1, Math.floor(q * scores.length))]
  const cuts = [at(0.12), at(0.36), at(0.68), at(0.9)]
  for (const f of Object.values(facts)) {
    f.level = 1 + cuts.filter((c) => f.score > c).length
    // the beat tracker sometimes counts double time on a slow song: a slow-moving melody at 135+ BPM is half that
    if (f.tempo >= 135 && f.notesPerSec < 3.5) f.tempo = Math.round(f.tempo / 2)
    if (f.hardestAt != null) f.hardestAt = Math.min(f.hardestAt, Math.max(0, f.duration - 20))
  }
  return facts
}

/** "an octave and a half", "just under two octaves", "9 semitones" */
export function spanWords(n) {
  if (n < 12) return `${n} semitones (less than an octave)`
  const oct = n / 12
  const words = (o) => (o === 1 ? 'an octave' : o === 1.5 ? 'an octave and a half' : o === 2 ? 'two octaves' : `${o} octaves`)
  const near = Math.round(oct * 2) / 2
  const lead = Math.abs(oct - near) < 0.09 ? 'about' : oct < near ? 'just under' : 'just over'
  return `${n} semitones (${lead} ${words(near)})`
}

const tempoWord = (t) => (t < 80 ? 'slow' : t < 108 ? 'easy-going' : t < 130 ? 'lively' : 'fast')

/** Where the melody sits for most of the song. */
function sits(f) {
  if (f.median < 55) return { where: 'low', who: 'deeper voices' }
  if (f.median < 61) return { where: 'in the lower middle', who: 'most men and lower female voices' }
  if (f.median < 66) return { where: 'in the middle', who: 'higher male voices and most female voices' }
  return { where: 'high', who: 'higher voices' }
}

/** How many semitones to move the key so the song sits around `target` (a comfortable centre). */
const shiftTo = (f, target) => Math.max(-7, Math.min(7, Math.round(target - f.median)))
const signed = (n) => (n > 0 ? `+${n}` : `${n}`)

/** The facts as table rows [label, value]. */
export function factRows(f) {
  const rows = [
    ['Vocal range', `${noteName(f.low)} to ${noteName(f.high)} · ${spanWords(f.span)}`],
    ['Highest note', `${noteName(f.top)}${f.topAt != null ? ` at ${clock(f.topAt)}` : ''}`],
  ]
  if (f.key && f.key.margin >= 0.05) rows.push(['Key', `${f.key.tonic} ${f.key.mode}`])
  if (f.tempo) rows.push(['Tempo', `${f.tempo} BPM (${tempoWord(f.tempo)})`])
  rows.push(['Longest held note', `${f.longest} s at ${clock(f.longestAt)}`])
  rows.push(['Difficulty', `${f.level} of 5 · ${LEVELS[f.level - 1]}`])
  rows.push(['Singing starts', `${clock(f.firstVoice)} · voice in ${Math.round(f.vocalShare * 100)}% of the song`])
  return rows
}

/** "How hard is it to sing?" — a paragraph from the numbers. */
export function hardnessText(title, f) {
  const s = sits(f)
  const parts = []
  const lvl = LEVELS[f.level - 1]
  parts.push(`${title} is ${/^[aeiou]/.test(lvl) ? 'an' : 'a'} ${lvl} song to sing (${f.level} of 5, measured against every song on Lemody).`)
  parts.push(`The melody covers ${spanWords(f.span)}, from ${noteName(f.low)} up to ${noteName(f.high)}, and sits ${s.where} for most of the song, which suits ${s.who}.`)
  const busy = f.notesPerSec >= 4 ? 'The words come quickly' : f.notesPerSec <= 2.3 ? 'The notes are long and unhurried' : 'The notes move at a steady pace'
  const jumps = f.leapsPerMin >= 14 ? 'with a lot of big jumps between notes' : f.leapsPerMin >= 8 ? 'with a few wide jumps to land cleanly' : 'and the tune mostly moves in small steps'
  parts.push(`${busy} (about ${f.notesPerSec.toFixed(1)} notes a second while singing), ${jumps}.`)
  if (f.longest >= 2.5) parts.push(`The longest held note lasts ${f.longest} seconds, at ${clock(f.longestAt)}, so plan a breath before it.`)
  return parts.join(' ')
}

/** Tips that apply to this song only (3–5 of them). */
export function tips(title, f) {
  const out = []
  const s = sits(f)
  const down = Math.max(-5, shiftTo(f, 56)) // a deeper, relaxed centre
  const up = Math.min(5, shiftTo(f, 64)) // a lighter, higher centre
  const at = f.topAt != null ? ` at ${clock(f.topAt)}` : ''
  if (f.top >= 75) {
    const n = Math.min(5, Math.max(2, f.top - 72))
    out.push(`The top note, ${noteName(f.top)}${at}, is high for most untrained voices. If it strains, lower the key in Lemody: ${signed(-n)} brings it down to ${noteName(f.top - n)}. The music and the target notes move together, so your score still counts.`)
  } else if (f.top >= 70 && down <= -2) {
    out.push(`The highest note is ${noteName(f.top)}${at}: comfortable for higher voices, a stretch for deeper ones. A deeper voice can start at ${signed(down)} in the key control, which brings it to ${noteName(f.top + down)}.`)
  } else if (f.low <= 47) {
    out.push(`The lowest notes go down to ${noteName(f.low)}. If they fade into a rumble, raise the key${up > 0 ? ` (try ${signed(up)})` : ''} so they get some tone.`)
  }
  if (up >= 3 && f.top + up <= 76) out.push(`For a higher voice the melody may feel low: try ${signed(up)} so it sits where your voice rings (the top note becomes ${noteName(f.top + up)}).`)
  if (f.hardestAt != null) out.push(`The hardest stretch is around ${clock(f.hardestAt)}–${clock(f.hardestAt + 20)}. Loop that phrase on its own (press L) until it sits right, then sing the whole song.`)
  if (f.leapsPerMin >= 12) out.push(`The tune jumps around a lot. Watch the line on the graph: it shows each jump coming before you sing it, so you can aim for the note instead of sliding to it.`)
  if (f.notesPerSec >= 4) out.push(`The words come fast. Slow the song to 0.75× while you learn it; the pitch stays the same.`)
  if (f.longest >= 3) out.push(`Take a full breath before ${clock(f.longestAt)}: the note there is held for ${f.longest} seconds.`)
  if (f.tempo && f.tempo < 80 && out.length < 5) out.push(`At ${f.tempo} BPM it is slow, so every note is exposed: aim to hold each one steady rather than sliding into it.`)
  if (f.firstVoice >= 20 && out.length < 5) out.push(`The voice comes in at ${clock(f.firstVoice)}: use the intro to settle and find the first note.`)
  return out.slice(0, 5)
}

/** Songs that ask about as much of the voice (same language when possible). */
export function similar(song, all, facts, n = 6) {
  const f = facts[song.id]
  if (!f) return []
  const dist = (o) => {
    const g = facts[o.id]
    return Math.abs(g.level - f.level) * 3 + Math.abs(g.median - f.median) * 0.6 + Math.abs(g.span - f.span) * 0.25 + (o.lang === song.lang ? 0 : 4)
  }
  return all
    .filter((o) => o !== song && facts[o.id] && !o.people.some((p) => song.people.includes(p)))
    .map((o) => [dist(o), o])
    .sort((a, b) => a[0] - b[0])
    .slice(0, n)
    .map(([, o]) => o)
}
