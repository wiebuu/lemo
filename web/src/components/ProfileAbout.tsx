import { useState, type ReactNode } from 'react'
import { AtSign, Check, Cloud, Ghost, Link2, X } from 'lucide-react'
import { analyzer, type ProfileLink } from '../api/analyzer'
import { cx } from './ui'

const BIO_MAX = 160

/** Small outline marks for the platforms (24 × 24, drawn with the current colour). */
const svg = (d: ReactNode) => ({ size = 13 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>
)
const Instagram = svg(<><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r=".6" fill="currentColor" /></>)
const XMark = svg(<path d="M4 4l16 16M20 4 4 20" />)
const YouTube = svg(<><rect x="2.5" y="5.5" width="19" height="13" rx="4" /><path d="m10 9.5 5 2.5-5 2.5z" fill="currentColor" /></>)
const Facebook = svg(<path d="M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V21M6 11h8" />)
const TikTok = svg(<path d="M14 3v11.5a4 4 0 1 1-4-4M14 3c.4 2.6 2.4 4.4 5 4.6" />)
const Spotify = svg(<><circle cx="12" cy="12" r="9" /><path d="M7.5 9.5c3-1 6.5-.7 9 .8M8 12.6c2.5-.7 5.2-.4 7.3.8M8.6 15.5c1.9-.5 3.8-.3 5.4.6" /></>)
const LinkedIn = svg(<><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M8 10v7M8 7v.01M12 17v-4a2 2 0 0 1 4 0v4M12 10v7" /></>)

type Kind = ProfileLink['kind']
export const LINK_KINDS: { id: Kind; label: string; icon: (p: { size?: number }) => ReactNode; host?: RegExp }[] = [
  { id: 'instagram', label: 'Instagram', icon: Instagram, host: /instagram\.com|instagr\.am/ },
  { id: 'youtube', label: 'YouTube', icon: YouTube, host: /youtube\.com|youtu\.be/ },
  { id: 'x', label: 'X', icon: XMark, host: /(^|\.)x\.com|twitter\.com/ },
  { id: 'tiktok', label: 'TikTok', icon: TikTok, host: /tiktok\.com/ },
  { id: 'facebook', label: 'Facebook', icon: Facebook, host: /facebook\.com|fb\.com/ },
  { id: 'spotify', label: 'Spotify', icon: Spotify, host: /spotify\.com/ },
  { id: 'soundcloud', label: 'SoundCloud', icon: ({ size = 13 }) => <Cloud size={size} />, host: /soundcloud\.com/ },
  { id: 'threads', label: 'Threads', icon: ({ size = 13 }) => <AtSign size={size} />, host: /threads\.(net|com)/ },
  { id: 'snapchat', label: 'Snapchat', icon: ({ size = 13 }) => <Ghost size={size} />, host: /snapchat\.com/ },
  { id: 'linkedin', label: 'LinkedIn', icon: LinkedIn, host: /linkedin\.com/ },
  { id: 'website', label: 'Other link', icon: ({ size = 13 }) => <Link2 size={size} /> },
]
const kindOf = (id: Kind) => LINK_KINDS.find((k) => k.id === id) ?? LINK_KINDS[LINK_KINDS.length - 1]
/** The platform a pasted link is from (an unknown site: "other link"). */
const guess = (url: string): Kind => {
  const host = url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0].toLowerCase()
  return LINK_KINDS.find((k) => k.host?.test(host))?.id ?? 'website'
}

/** What a link shows: @handle on a social site, else the site's name. */
function linkText(l: ProfileLink): string {
  try {
    const u = new URL(l.url)
    const host = u.hostname.replace(/^www\./, '')
    const first = u.pathname.split('/').filter(Boolean)[0]
    if (l.kind !== 'website' && first && !['channel', 'user', 'c', 'profile.php', 'in', 'artist'].includes(first)) return `@${first.replace(/^@/, '')}`
    if (l.kind !== 'website') return kindOf(l.kind).label
    return host + (u.pathname.length > 1 ? u.pathname.replace(/\/$/, '') : '')
  } catch {
    return l.url
  }
}

/** A bio and up to two links: a line or two of text and small pills. */
export function About({ bio, links }: { bio: string; links: ProfileLink[] }) {
  if (!bio && !links.length) return null
  return (
    <div className="mt-2 sm:mt-2.5 min-w-0">
      {bio && <p className="text-[12.5px] sm:text-sm text-text/90 leading-snug whitespace-pre-line break-words">{bio}</p>}
      {links.length > 0 && (
        <div className={cx('flex flex-wrap gap-1.5', bio && 'mt-2')}>
          {links.map((l) => {
            const Icon = kindOf(l.kind).icon
            return (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc" title={l.url}
                style={{ textDecoration: 'none', color: 'var(--text)' }} /* the page's link style (underline, accent) isn't for these */
                className="no-underline inline-flex items-center gap-1.5 max-w-full rounded-full bg-sub-alt/60 hover:bg-sub-alt px-2.5 py-1 text-[11.5px] sm:text-xs text-text transition-colors">
                <span className="text-sub shrink-0 flex"><Icon size={13} /></span>
                <span className="truncate">{linkText(l)}</span>
              </a>
            )
          })}
        </div>
      )}
    </div>
  )
}

/**
 * Your profile's one editor: your name, bio and links together (opened by the pencil by your
 * name). Closed, it shows just the bio and links.
 */
export function AboutEditor({ username, bio, links, editing, onClose, onSaved }: {
  username: string
  bio: string
  links: ProfileLink[]
  editing: boolean
  onClose: () => void
  onSaved: (v: { username: string; bio: string; links: ProfileLink[] }) => void
}) {
  const [name, setName] = useState(username)
  const [text, setText] = useState(bio)
  const [rows, setRows] = useState<ProfileLink[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [opened, setOpened] = useState(false)
  if (editing && !opened) {
    // fresh copies each time it opens
    setOpened(true)
    setName(username)
    setText(bio)
    setRows([0, 1].map((i) => links[i] ?? { kind: 'instagram', url: '' }))
    setErr(null)
  } else if (!editing && opened) setOpened(false)
  const save = async () => {
    setSaving(true)
    try {
      let n = username
      if (name.trim() !== username) n = (await analyzer.setUsername(name.trim())).username
      const r = await analyzer.setAbout(text, rows.filter((l) => l.url.trim()))
      onSaved({ username: n, ...r })
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  if (!editing) return <About bio={bio} links={links} />
  const field = 'bg-sub-alt/60 rounded-lg outline-none focus:ring-1 focus:ring-main text-text placeholder:text-sub'
  return (
    <form className="mt-3 flex flex-col gap-2 max-w-md" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <input value={name} maxLength={20} spellCheck={false} autoCapitalize="none" aria-label="username" placeholder="username"
        onChange={(e) => { setName(e.target.value); setErr(null) }}
        onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onClose())}
        className={cx(field, 'h-9 px-2.5 text-[16px] sm:text-sm font-medium')} />
      <div className="relative">
        <textarea value={text} maxLength={BIO_MAX} rows={2} placeholder="A few words about you: what you sing, where you're from…"
          onChange={(e) => { setText(e.target.value); setErr(null) }}
          className={cx(field, 'w-full resize-none px-2.5 py-2 pr-12 text-[16px] sm:text-sm leading-snug')} aria-label="bio" />
        <span className="absolute right-2 bottom-2 text-[10px] text-sub tabular-nums">{text.length}/{BIO_MAX}</span>
      </div>
      {rows.map((l, i) => {
        const Icon = kindOf(l.kind).icon
        return (
          <div key={i} className="flex items-center gap-1.5">
            <label className={cx(field, 'relative shrink-0 flex items-center gap-1 pl-2 pr-1 h-9')}>
              <span className="text-sub flex"><Icon size={13} /></span>
              <select value={l.kind} aria-label={`link ${i + 1}: which site`}
                onChange={(e) => setRows((r) => r.map((x, j) => (j === i ? { ...x, kind: e.target.value as Kind } : x)))}
                className="bg-transparent outline-none text-[13px] sm:text-xs text-text pr-1 max-w-[7.5rem] cursor-pointer">
                {LINK_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            </label>
            <input value={l.url} inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="paste the link" aria-label={`link ${i + 1}`}
              onChange={(e) => {
                const url = e.target.value
                setErr(null)
                // pasted a link from a known site: pick that site for them
                setRows((r) => r.map((x, j) => (j === i ? { url, kind: url.includes('.') && guess(url) !== 'website' ? guess(url) : x.kind } : x)))
              }}
              className={cx(field, 'min-w-0 flex-1 h-9 px-2.5 text-[16px] sm:text-sm')} />
          </div>
        )
      })}
      <div className="flex items-center gap-2 mt-0.5">
        <button type="submit" disabled={saving} className="inline-flex items-center gap-1 rounded-full bg-main text-bg text-xs font-medium px-3.5 py-1.5 disabled:opacity-60">
          <Check size={13} /> save
        </button>
        <button type="button" onClick={onClose} className="inline-flex items-center gap-1 text-xs text-sub hover:text-text px-2 py-1.5"><X size={13} /> cancel</button>
        {err && <span className="text-[11px] text-error truncate">{err}</span>}
      </div>
    </form>
  )
}
