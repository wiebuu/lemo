import { CookieNote } from '../components/CookieNote'
import { cx } from '../components/ui'
import { go } from './router'

export const FOOTER_LINKS: [string, string][] = [
  ['/songs', 'Songs'],
  ['/guides', 'Guides'],
  ['/practice', 'Singing course'],
  ['/top', 'Leaderboard'],
  ['/stats', 'Stats'],
  ['/coming', 'Song requests'],
  ['/about', 'About'],
  ['/free', 'Free'],
  ['/help', 'Help'],
  ['/privacy', 'Privacy'],
  ['/terms', 'Terms'],
  ['/rights', 'Rights'],
  ['/contact', 'Contact'],
]

/** Songs · Guides · … · Contact — and who makes Lemody. (The guides page links the guides and landing pages.) */
export function SiteFooter({ className }: { className?: string }) {
  return (
    <nav aria-label="site" className={cx('flex flex-col lg:flex-row items-center justify-center gap-3 lg:gap-x-8 text-[12px] text-sub', className)}>
      <CookieNote />
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-2">
        {FOOTER_LINKS.map(([href, label]) => (
          <a key={href} href={href} onClick={href === '/songs' ? undefined : go /* a page of its own, not in the app */} className="hover:text-text transition-colors">{label}</a>
        ))}
      </div>
      <a href="https://wiecodes.com/about" target="_blank" rel="noopener noreferrer" className="group hover:text-text transition-colors">
        © {new Date().getFullYear()} Lemody by <span className="text-text/90 group-hover:text-main">Wiecodes</span>
      </a>
    </nav>
  )
}
