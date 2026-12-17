/** The tile Google shows for an account with no picture: the first letter, white on one of its deep colours. */
const COLORS = ['#B43318', '#523831', '#0B4338']

function colorOf(key: string): string {
  let h = 0
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return COLORS[h % COLORS.length]
}

const FONT = '"Google Sans", "Product Sans", Roboto, Arial, sans-serif'

/** Drawn as a picture so the capital sits exactly in the middle of the circle, whatever the font's spacing (cap height ≈ 0.71 em). */
export function LetterAvatar({ name, className }: { name: string; className?: string }) {
  const t = name.trim()
  const letter = (Array.from(t)[0] ?? '?').toUpperCase()
  return (
    <svg viewBox="0 0 100 100" className={`${className ?? ''} shrink-0 select-none`} style={{ fontSize: 0 }} aria-hidden="true">
      <circle cx="50" cy="50" r="50" fill={colorOf(t.toLowerCase())} />
      <text x="50" y="50" dy="0.355em" textAnchor="middle" fill="#fff" fontFamily={FONT} fontWeight="400" fontSize="50">{letter}</text>
    </svg>
  )
}
