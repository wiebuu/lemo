// Tell Bing, Yandex, Seznam and Naver (IndexNow) about every page in the live sitemaps.
// Run after a deploy:  node scripts/indexnow.mjs
const SITE = 'https://www.lemodysounds.online'
const KEY = 'e0355af2d3e87eb56b51801db2959db7' // public/e0355af2d3e87eb56b51801db2959db7.txt proves the site is ours
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
const get = async (u) => (await fetch(u)).text()
const top = await get(`${SITE}/sitemap.xml`)
// sitemap.xml is an index of sitemaps (pages, songs, artists); an older one is a plain list
const urlList = top.includes('<sitemapindex') ? (await Promise.all(locs(top).map(get))).flatMap(locs) : locs(top)
for (let i = 0; i < urlList.length; i += 10000) {
  const part = urlList.slice(i, i + 10000)
  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: 'www.lemodysounds.online', key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: part }),
  })
  console.log(`indexnow: ${part.length} urls -> ${res.status} ${res.statusText}`)
}
