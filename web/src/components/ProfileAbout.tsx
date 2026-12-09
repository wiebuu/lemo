import { useState, type ReactNode } from 'react'
import { AtSign, ChevronDown, Cloud, Ghost, Link2 } from 'lucide-react'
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
    <div className="mt-3 sm:mt-2.5 min-w-0">
      {bio && <p className="text-[13px] sm:text-sm text-text/90 leading-snug whitespace-pre-line break-words" style={{ margin: 0 }}>{bio}</p>}
      {links.length > 0 && (
        <div className={cx('flex flex-wrap gap-1.5', bio && 'mt-2')}>
          {links.map((l) => {
            const Icon = kindOf(l.kind).icon
            return (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc" title={l.url}
                style={{ textDecoration: 'none', color: 'var(--text)' }} /* the page's link style (underline, accent) isn't for these */
                className="no-underline inline-flex items-center gap-1.5 max-w-full rounded-full bg-sub-alt/60 hover:bg-sub-alt h-7 px-2.5 text-[12px] sm:text-[12.5px] text-text transition-colors">
                <span className="text-sub shrink-0 flex"><Icon size={12} /></span>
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
  // inputs stay 16px on phones (smaller makes iPhones zoom in); everything around them is small
  const field = 'w-full bg-sub-alt/50 rounded-lg outline-none focus:ring-1 focus:ring-main/70 text-text placeholder:text-sub/70 text-[16px] sm:text-[13.5px]'
  const label = 'block mb-1 text-[10.5px] uppercase tracking-[0.12em] text-sub'
  return (
    <form className="mt-3.5 sm:mt-3 max-w-lg flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save() }}
      onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onClose())}>
      <div>
        <label className={label} htmlFor="pe-name">Username</label>
        <input id="pe-name" value={name} maxLength={20} spellCheck={false} autoCapitalize="none" placeholder="username"
          onChange={(e) => { setName(e.target.value); setErr(null) }} className={cx(field, 'h-9 px-3')} />
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <label className={label} htmlFor="pe-bio">Bio</label>
          <span className="text-[10.5px] text-sub tabular-nums">{text.length}/{BIO_MAX}</span>
        </div>
        <textarea id="pe-bio" value={text} maxLength={BIO_MAX} rows={2} placeholder="What you sing, where you're from…"
          onChange={(e) => { setText(e.target.value); setErr(null) }}
          className={cx(field, 'block resize-none px-3 py-2 leading-snug')} />
      </div>
      <div>
        <span className={label}>Links</span>
        <div className="flex flex-col gap-1.5">
          {rows.map((l, i) => {
            const Icon = kindOf(l.kind).icon
            return (
              <div key={i} className="flex items-center gap-1.5">
                {/* the site: its mark, with the list under it */}
                <label className="relative shrink-0 h-9 w-12 rounded-lg bg-sub-alt/50 flex items-center justify-center gap-0.5 text-sub focus-within:ring-1 focus-within:ring-main/70"
                  title={kindOf(l.kind).label}>
                  <Icon size={14} />
                  <ChevronDown size={10} className="opacity-60" />
                  <select value={l.kind} aria-label={`link ${i + 1}: which site`}
                    onChange={(e) => setRows((r) => r.map((x, j) => (j === i ? { ...x, kind: e.target.value as Kind } : x)))}
                    className="absolute inset-0 opacity-0 cursor-pointer">
                    {LINK_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                  </select>
                </label>
                <input value={l.url} inputMode="url" autoCapitalize="none" spellCheck={false} placeholder={i ? 'another link (optional)' : 'paste a link'} aria-label={`link ${i + 1}`}
                  onChange={(e) => {
                    const url = e.target.value
                    setErr(null)
                    // pasted a link from a known site: pick that site for them
                    setRows((r) => r.map((x, j) => (j === i ? { url, kind: url.includes('.') && guess(url) !== 'website' ? guess(url) : x.kind } : x)))
                  }}
                  className={cx(field, 'min-w-0 h-9 px-3')} />
              </div>
            )
          })}
        </div>
      </div>
      <div className="flex items-center justify-end gap-1 pt-0.5">
        {err && <span className="mr-auto text-[11.5px] text-error truncate">{err}</span>}
        <button type="button" onClick={onClose} className="h-8 px-3 rounded-full text-[12.5px] text-sub hover:text-text">Cancel</button>
        <button type="submit" disabled={saving} className="h-8 px-4 rounded-full bg-main text-bg text-[12.5px] font-medium disabled:opacity-60">
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}
