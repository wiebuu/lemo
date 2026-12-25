import { useEffect, useMemo, useRef, type MouseEvent, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Wordmark } from '../components/Brand'
import { isPlace, TabBar, TopNav } from '../components/Nav'
import { cx, usePhone } from '../components/ui'

import { SiteFooter } from './Footer'
import { StatsPage, TopPage } from './Board'
import { ComingPage } from './Coming'
import { ProfilePage, UserPage } from './Profile'
import { VoicePage } from './Voice'
import { back, go, navigate } from './router'
import { ARTICLES, GUIDES, SITE, UPDATED, withToc, type Article } from './content.js'

export const PAGES: Record<string, { title: string; seoTitle?: string; description?: string; body: () => ReactNode; /** smaller text and spacing on phones (lists and numbers, not reading) */ compact?: boolean; /** the page draws its own heading */ bare?: boolean; /** fills the screen, the footer at its foot (it scrolls only when the screen is too small) */ fit?: boolean; /** drawn by the page itself, without the reading styles */ plain?: boolean }> = {
  '/top': { title: 'Leaderboard', seoTitle: 'Leaderboard: today’s best singers · Lemody', description: 'Today’s best singers on Lemody: a top 100 for easy, normal and strict, and who practised the most today and of all time.', body: TopPage, compact: true, fit: true, bare: true },
  '/stats': { title: 'Stats', body: StatsPage, plain: true, bare: true },
  '/coming': { title: 'Song requests', body: ComingPage, plain: true, bare: true },
  '/voice': { title: 'Your voice', seoTitle: 'Find your voice type and the songs that fit it · Lemody', description: 'A one-minute singing test: your vocal range, your voice type (bass to soprano) and the karaoke songs that fit your voice best.', body: VoicePage, plain: true, bare: true },
  '/profile': { title: 'Profile', body: ProfilePage, plain: true, bare: true },
}

/** /u/<username>: a singer's public profile. */
function pageFor(path: string): (typeof PAGES)[string] | undefined {
  if (PAGES[path]) return PAGES[path]
  const m = /^\/u\/([A-Za-z0-9_.-]{3,20})\/?$/.exec(path)
  if (!m) return undefined
  const name = m[1]
  return { title: name, seoTitle: `${name} · Lemody singer`, description: `The days ${name} sang on Lemody.`, body: () => <UserPage username={name} />, plain: true, bare: true }
}
for (const a of ARTICLES) PAGES[a.path] = { title: a.title, seoTitle: a.seoTitle, description: a.description, body: () => <ArticleBody article={a} />, bare: true }

/** While a page is open: its own title, description and canonical address (put back on leaving). */
function useHead(path: string, page: (typeof PAGES)[string] | undefined) {
  useEffect(() => {
    const desc = document.querySelector<HTMLMetaElement>('meta[name=description]')
    const canon = document.querySelector<HTMLLinkElement>('link[rel=canonical]')
    const before = { title: document.title, desc: desc?.content, canon: canon?.href }
    document.title = page ? (page.seoTitle ?? `${page.title} · Lemody`) : 'Page not found · Lemody'
    if (desc && page?.description) desc.content = page.description
    if (canon) canon.href = SITE + path
    return () => {
      document.title = before.title
      if (desc && before.desc) desc.content = before.desc
      if (canon && before.canon) canon.href = before.canon
    }
  }, [path, page])
}

/** A site page, over the app (which keeps running underneath). Unknown addresses get a friendly 404. */
export function SitePage({ path }: { path: string }) {
  const page = useMemo(() => pageFor(path), [path])
  const scroller = useRef<HTMLDivElement>(null)
  const phone = usePhone()
  useHead(path, page)
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [path])
  useEffect(() => {
    // Esc leaves the page — unless a popup on it is open (that one closes instead)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[data-page-dialog]') && back()
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const footer = (
    <footer className="px-4 pt-6 pb-6 sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] shrink-0">
      <SiteFooter />
    </footer>
  )
  return (
    // the page covers the app at once (no fade of the whole screen); only its content fades in,
    // and the header and the places are the same ones, in the same place, as on the home screen —
    // so they never seem to load again or jump
    <div className="fixed inset-x-0 top-0 h-(--app-h) z-[70] bg-bg flex flex-col">
      <div ref={scroller} data-page-scroller className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div className="min-h-full flex flex-col">
          <div className="sticky top-0 z-10 bg-bg/90 backdrop-blur px-4 sm:px-10 shrink-0">
            <header className="max-w-5xl mx-auto flex items-center gap-2 sm:gap-4 pt-[max(0.75rem,calc(env(safe-area-inset-top)-0.5rem))] pb-1.5 sm:pt-[max(1.25rem,calc(env(safe-area-inset-top)-0.5rem))] sm:pb-3">
              <a href="/" onClick={go} aria-label="Lemody home" className="shrink-0 h-8 flex items-center"><Wordmark /></a>
              <TopNav />
              <span className="flex-1" />
              {!(phone && isPlace(path)) && <BackButton />}
            </header>
          </div>
          {/* the same width and edges as the header, so everything on the page lines up with the logo */}
          <main key={path} className={cx('screen-in flex-1 w-full px-4 sm:px-10', page?.fit ? 'flex flex-col pt-2 sm:pt-5' : 'pt-3 pb-6 sm:pt-9 sm:pb-12')}>
            <div className={cx('w-full max-w-5xl mx-auto', page?.fit && 'flex-1 flex flex-col')}>
            {page ? (
              <article className={cx(page.plain ? 'select-text' : 'prose-lemody', page.compact && 'prose-compact', page.fit && 'flex-1 flex flex-col')}>
                {!page.bare && <h1>{page.title}</h1>}
                <page.body />
              </article>
            ) : (
              <div className="text-center py-16">
                <div className="text-5xl font-semibold text-text tracking-tight">404</div>
                <p className="mt-3 text-sub text-sm">This page doesn’t exist.</p>
                <a href="/" onClick={go} className="inline-block mt-6 rounded-full bg-main text-bg text-sm font-medium px-5 py-2">Go to Lemody</a>
              </div>
            )}
            </div>
          </main>
          {!phone && footer}
        </div>
        {/* phones: under the page, a scroll away; the tab bar has the bottom of the screen */}
        {phone && footer}
      </div>
      <TabBar />
    </div>
  )
}


/** Back a page (to Lemody's home when the page was opened from outside): an arrow, the size of the header's icons. */
export function BackButton() {
  return (
    <button type="button" onClick={back} aria-label="back" title="Back"
      className="w-8 h-8 shrink-0 flex items-center justify-center rounded-full surface text-sub hover:text-text active:scale-95 transition-all">
      <ArrowLeft size={15} />
    </button>
  )
}

/** A reading page from content.js, with its parts listed beside it on a computer. Links to other pages here open in place; the rest load normally. */
function ArticleBody({ article }: { article: Article }) {
  const { html, toc } = useMemo(() => withToc(article.html), [article])
  const text = useRef<HTMLDivElement>(null)
  const list = article.path === '/guides'
  const more = article.kind === 'guide' ? GUIDES.filter((g) => g !== article).slice(0, 5) : []
  const onClick = (e: MouseEvent<HTMLElement>) => {
    const a = (e.target as HTMLElement).closest('a')
    const href = a?.getAttribute('href')
    if (!a || !href || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (href.startsWith('#')) {
      e.preventDefault()
      text.current?.querySelector(`[id="${href.slice(1)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    if (!(href === '/' || href === '/practice' || PAGES[href])) return
    e.preventDefault()
    navigate(href)
  }
  const side = !list && (toc.length >= 3 || more.length > 0)
  return (
    <div onClick={onClick} className={cx(!side && !list && 'max-w-[42rem]', side && 'lg:grid lg:grid-cols-[minmax(0,42rem)_15rem] lg:justify-between lg:gap-12')}>
      <div className="min-w-0">
        <h1>{article.title}</h1>
        {article.dated && <p className="updated">Last updated {UPDATED}</p>}
        {/* our own static text (content.js), not user input */}
        <div ref={text} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
      {side && (
        <aside className="not-prose hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100vh-8rem)] overflow-y-auto text-[13.5px] leading-snug">
            {toc.length >= 3 && <SideLinks title="On this page" links={toc.map((t) => [`#${t.id}`, t.text])} />}
            {more.length > 0 && <SideLinks title="More guides" links={more.map((g) => [g.path, g.title])} />}
          </div>
        </aside>
      )}
    </div>
  )
}

function SideLinks({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <nav aria-label={title} className="mb-7">
      <div className="mb-1.5 text-[13px] font-semibold text-text">{title}</div>
      {links.map(([href, label]) => <a key={href} href={href} className="block py-[5px] transition-colors">{label}</a>)}
    </nav>
  )
}
