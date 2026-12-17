import type { CSSProperties } from 'react'

/** The tile Google shows for an account with no picture: the first letter, white on one of its deep colours. */
const COLORS = ['#B43318', '#523831', '#0B4338']

function colorOf(key: string): string {
  let h = 0
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return COLORS[h % COLORS.length]
}

const FONT = '"Google Sans", "Product Sans", Roboto, Arial, sans-serif'

export function LetterAvatar({ name, className, style }: { name: string; className?: string; style?: CSSProperties }) {
  const t = name.trim()
  return (
    <span
      className={`${className ?? ''} rounded-full flex items-center justify-center shrink-0 select-none`}
      style={{ background: colorOf(t.toLowerCase()), color: '#fff', fontFamily: FONT, fontWeight: 400, ...style }}
    >
      {t.charAt(0).toUpperCase() || '?'}
    </span>
  )
}
