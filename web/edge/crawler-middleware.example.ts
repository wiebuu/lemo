// OPTIONAL, NOT ACTIVE. Crawlers that don't run JavaScript (facebookexternalhit, WhatsApp
// and Twitter link previews, most SEO bots) never send the app's page-view beacon, so the
// dashboard only sees them when they call the API. To count their visits to the website too:
//
//   1. copy this file to web/middleware.ts (Vercel Routing Middleware)
//   2. on Vercel: set LEMO_EDGE_SECRET (any long random string) and LEMO_API_URL=https://api.lemodysounds.online
//   3. on the VPS: put the same LEMO_EDGE_SECRET in ~/lemo/analyzer/.env and restart lemody-api
//
// It runs on every page request (not on /assets or files) and counts toward Vercel's edge
// middleware invocations. People pass straight through: only a crawler's request is reported
// (address, user agent and path), after the response, so nothing waits on it.

const BOT = /bot\b|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-external|WhatsApp\/|Twitterbot|LinkedInBot|Slackbot|Discordbot|TelegramBot|Pinterest|embedly|Google-|GPTBot|ChatGPT|Perplexity|Bytespider|Applebot|curl\/|Wget\/|python-|Go-http-client|HeadlessChrome/i

export const config = { matcher: ['/((?!assets/|.*\\..*).*)'] }

export default function middleware(request: Request, context: { waitUntil(p: Promise<unknown>): void }) {
  const ua = request.headers.get('user-agent') ?? ''
  const secret = process.env.LEMO_EDGE_SECRET
  const api = process.env.LEMO_API_URL
  if (!secret || !api || !BOT.test(ua)) return
  const ip = (request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? '').trim()
  if (!ip) return
  context.waitUntil(
    fetch(`${api}/api/a/edge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Lemo-Edge': secret },
      body: JSON.stringify({ ip, ua: ua.slice(0, 400), path: new URL(request.url).pathname.slice(0, 200) }),
    }).catch(() => undefined),
  )
}
