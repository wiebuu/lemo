// The site's reading pages (about, guides, policies, landing pages), written once as plain
// HTML. The app shows them over itself (Pages.tsx), and the build writes each one as a
// static page too (scripts/seo-pages.mjs), so search engines and ad reviewers can read
// them without running the app. Plain JS so both can import it.

export const SITE = 'https://www.lemodysounds.online'
export const EMAIL = 'wiecodes@gmail.com'
export const UPDATED = '23 December 2026'
export const UPDATED_ISO = '2026-12-23'

import { MORE_GUIDES } from './guides-more.js'

const mail = `<a href="mailto:${EMAIL}">${EMAIL}</a>`

/**
 * @typedef {{ path: string, title: string, seoTitle: string, description: string,
 *   kind: 'site' | 'guide' | 'landing', html: string, dated?: boolean, faq?: [string, string][] }} Article
 */

/** The help page's questions, by subject. @type {[string, [string, string][]][]} */
const HELP = [
  ['Getting started', [
    ['Do I need to sign up?', 'No. Anyone can search a song and sing. Sign in with Google only if you want your songs, settings and scores saved to your account.'],
    ['Do I need headphones?', 'Yes, please. Without them the song plays out of the speaker and back into the mic, and Lemody can end up hearing the singer on the recording instead of you. Wired headphones are best. Bluetooth works too after a quick calibration (Settings → Sound → Voice delay).'],
    ['Which browsers work?', 'Recent Chrome, Edge, Safari and Firefox, on phones and computers.'],
    ['Does Lemody cost anything?', 'No. Everything in Lemody is free right now, with no ads. It’s a one-person project; <a href="/free">here’s how it’s paid for</a>.'],
    ['Can I change how Lemody looks?', 'Yes. Settings → look has fifteen themes, five calm ones and ten colourful ones (sunset, ocean, aurora, …), each in dark or light. You can also show the melody as a line or as blocks, and turn on disco lights that pulse with the beat.'],
  ]],
  ['Microphone and sound', [
    ['The mic doesn’t work.', 'Allow microphone access when your browser asks. If you said no earlier, tap the lock or site-settings icon next to the address, allow the microphone, then reload. On iPhone, also check Settings → Safari → Microphone.'],
    ['It says there’s background noise.', 'A fan, traffic, a TV or people talking get picked up along with your voice and can pull your score down. A quieter room, or holding the phone closer to your mouth, fixes it.'],
    ['My voice line is a little behind the music.', 'That’s a delay, common with Bluetooth. Open Settings → Sound → Voice delay, press Calibrate once and it lines up.'],
    ['Why can’t I turn the singer’s voice down?', 'While you practise, the sound is the song’s own video, where the voice and the music are one. On the results, where a karaoke version of the song exists, you hear your voice over the music alone.'],
  ]],
  ['Songs and lyrics', [
    ['Can I hear a song before opening it?', 'Yes. Press ▶ next to a song to watch 10 seconds of its video.'],
    ['Can I find a song by its lyrics?', 'Yes. Type a line you remember, spelled any way (Hindi in English letters works too), and the search finds the song.'],
    ['Why does a YouTube video play now?', 'Because of copyright. While you sing, the music comes from the song’s own YouTube video. On a phone the video is above the graph; on a computer it’s behind it. If a video can’t be played on other sites, Lemody plays the song itself.'],
    ['Why does a new song take a few minutes?', 'The first time a song is added, Lemody separates the voice from the music and works out the melody note by note. It takes about one and a half times the song’s length, and only happens once: after that the song opens instantly for everyone.'],
    ['What is “analyse on this device”?', 'Instead of waiting for Lemody’s server, your phone or computer can analyse a new song itself, with the same models. The first time, it downloads the analyser (about 263 MB, kept by your browser for next time). Keep Lemody open and the screen on until it’s done.'],
    ['Which speeds can I practise at?', 'With a song that plays from its video: 0.5, 0.75, 1 and 1.25 times. The pitch stays the same.'],
    ['The lyrics are wrong or out of time.', 'Open Lyrics above the song and choose Fix wrong lyrics to pick another version, edit the words, or paste your own. Your edits are saved to your account.'],
    ['Does Lemody store songs on my phone?', 'No. Songs play from YouTube’s own videos, and on the results your take is heard with a karaoke version of the song from YouTube (or the song’s own video when there is none). Lemody keeps no music files on your phone. Your song list, settings and scores are kept in your account and follow you to any device you sign in on.'],
  ]],
  ['Scores', [
    ['What do the scores mean?', 'Melody: how closely you follow the tune. In key: whether you sang in tune with the music. Rhythm: whether notes start and end on time. Steady: how steadily you hold notes. Tone and dynamics: how your loudness and expression follow the original. They’re a practice guide, not a verdict on your voice.'],
    ['Do I have to sing in the original key?', 'No. In the default “melody shape” mode you can sing in any key or octave; only the shape of the melody counts. Switch to “Exact notes” in Settings → Scoring to have the original notes checked too.'],
  ]],
  ['The singing course', [
    ['What is the singing course?', 'More than sixty short lessons that teach you to hit a note and hold it in tune, one note at a time, the way a typing course adds one key at a time. Each lesson has four stages: meet the note, a drill where every note is played for you, practice where you ask for help only when stuck, and a test on your own. After the first notes come long notes, jumps, patterns, low notes, flats and sharps, and other scales and ragas. There’s also Note run, a game with endless levels where you sing each note as it comes. Open it from the practice button at the top, or go to <a href="/learn-to-sing">learn to sing</a>.'],
    ['Sa Re Ga or Do Re Mi?', 'Both, and more. The singing course writes notes the way you learned them: Do Re Mi (solfège), Sa Re Ga (sargam), C D E (note names) or 1 2 3 (numbers). Switch at any time; your progress stays.'],
    ['What is my home note?', 'The note the whole scale is built on (your Sa or Do). The first time you open the course, sing an easy “aah” and Lemody picks a home note that suits your voice. A low or high voice both fit. Change it any time from the note at the top of the course.'],
  ]],
  ['Profile and sharing', [
    ['What’s on my profile?', 'Sign in and your profile shows the days you sang, your time singing, your tests and a chart of your scores. Others can see your name, picture, numbers and activity at your public profile — never which songs you sang, and never your voice.'],
    ['Can I challenge a friend?', 'Yes. After a test, press share: you get a picture of your score and a link to the same song. Your friend sees the score to beat while they sing.'],
    ['Can I share a song?', 'Yes. With a song open, press the share icon next to its name, or copy the address bar: the link opens that song for anyone, ready to practise. Your own uploads stay private and can’t be shared.'],
    ['Can I keep a recording of my singing?', 'If a take makes today’s top and you’re signed in, you can play it back and download your cover from there. Other takes stay only in your device’s memory until you close the page.'],
  ]],
]
/** @type {[string, string][]} */
const HELP_FAQ = HELP.flatMap(([, qs]) => qs)

const faqHtml = (faq) =>
  `<div class="faq">${faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`

/**
 * An article's text with an address on each heading, and the list of them for "On this page".
 * @param {string} html @returns {{ html: string, toc: { id: string, text: string }[] }}
 */
export function withToc(html) {
  const toc = []
  const out = html.replace(/<h2>(.*?)<\/h2>/g, (_, inner) => {
    const text = inner.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')
    const id = text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `part-${toc.length + 1}`
    toc.push({ id, text })
    return `<h2 id="${id}">${inner}</h2>`
  })
  return { html: out, toc }
}

const tryIt = (label = 'Start singing', href = '/') => `<p><a class="button" href="${href}">${label}</a></p>`

/** @type {Article[]} */
export const ARTICLES = [
  // ---------------------------------------------------------------- site pages
  {
    path: '/about',
    kind: 'site',
    title: 'About Lemody',
    seoTitle: 'About Lemody · free online karaoke, singing lessons and practice',
    description: 'Lemody is a free singing app by Wiecodes: karaoke in 24 languages with live pitch and honest scores, and lessons to learn to sing in tune, Sa Re Ga or Do Re Mi.',
    html: `
<p class="lead">Lemody is a free place to practise singing along to the songs you love, to see, note by note, how close you are, and to learn to sing in tune from the very first note.</p>
<h2>How it works</h2>
<ol>
<li><b>Pick a song.</b> Search the songs already in Lemody, or paste a YouTube link to add a new one. A new song is analysed once: the voice is separated from the music and its melody is drawn. From then on it opens instantly for everyone.</li>
<li><b>Sing along.</b> Put on headphones and turn on the mic. The song plays from its own YouTube video, above the graph on a phone and behind it on a computer. The original melody scrolls past as a line, and your voice is drawn on top of it as you sing.</li>
<li><b>See how it went.</b> After a test you get one overall score and separate ones for melody, key, rhythm, steadiness, tone and dynamics. You can replay any phrase to hear yourself against the original.</li>
</ol>
<h2>Practice tools</h2>
<ul>
<li>Slow the song down without changing its pitch.</li>
<li>Loop a single phrase until it sits right.</li>
<li>Synced lyrics in their own script, in Hindi or Urdu script, or written in English letters for any language (Hinglish, romaji, …).</li>
<li>Live hints when the mic can’t hear you, the room is noisy, or you’re too loud.</li>
<li>Sing in any key or octave: by default only the shape of the melody counts.</li>
<li>Hear yourself next to the original on any phrase, with breath marks to lean on.</li>
<li>Lyrics that follow the singer’s own voice, a lyrics-only view you can pinch bigger, and a lyrics editor for fixes.</li>
<li>Find a song by a line of its lyrics, spelled any way.</li>
<li>Fifteen themes in dark or light, and disco lights that pulse with the beat.</li>
<li>When the last line is sung, the lyrics fade away and the song’s name and singer appear.</li>
</ul>
<h2>A singing course</h2>
<p>Never sung before? The <a href="/learn-to-sing">singing course</a> teaches the most important skill first: hitting a note and holding it in tune. It starts by adding one note at a time, like a typing course adds one key, and grows into more than sixty lessons and an endless note game. Lemody plays the note, listens, and shows whether you’re high or low until you land it. Write the notes as Do Re Mi, Sa Re Ga, C D E or 1 2 3, and the course sets itself to your own voice.</p>
<h2>Sing with others</h2>
<ul>
<li><a href="/top">Today’s top</a>: the 100 best takes of the day. Make the board and you can keep your cover.</li>
<li>Challenge a friend: share a picture of your score with a link to the same song.</li>
<li>Your profile: the days you sang, your time singing and every test, with a public page others can visit.</li>
</ul>
<h2>Songs in 24 languages</h2>
<p>Over a thousand songs: Hindi and Bollywood, English, Punjabi, Haryanvi, Garhwali, Urdu and Bengali, and Indonesian, Japanese, Korean, Spanish, French, Italian, Portuguese, German, Vietnamese, Filipino, Malay, Thai and more. See <a href="/songs">all songs</a>, paste a YouTube link to add any song, or ask for one on <a href="/coming">song requests</a>.</p>
<h2>Learn as you go</h2>
<p>Short <a href="/guides">guides</a> explain how to read the pitch graph, build a daily practice routine, find your vocal range and improve your singing voice.</p>
<h2>Free, with no ads</h2>
<p>Every part of Lemody is free to use, with no ads and no sign-up needed. It’s a solo project, and keeping it running costs real money: <a href="/free">here’s where it goes and who makes it</a>.</p>
<h2>Who makes it</h2>
<p>Lemody is a solo project by Vishwas Singh, made under <a href="https://wiecodes.com/about">Wiecodes</a>. Write any time at ${mail}. Own a song on Lemody? See <a href="/rights">rights holders</a>.</p>`,
  },
  {
    path: '/help',
    kind: 'site',
    title: 'Help & questions',
    seoTitle: 'Help · Lemody singing app questions',
    description: 'Answers to common Lemody questions: the singing course, headphones, microphone access, scores, sharing a challenge, your profile, voice delay, lyrics and browsers.',
    faq: HELP_FAQ,
    html: `
<p class="lead">Quick answers to the things people ask most.</p>
${HELP.map(([name, qs]) => `<h2>${name}</h2>${faqHtml(qs)}`).join('\n')}
<p>New to Lemody? Start with <a href="/guides/how-to-read-the-pitch-graph">how to read the pitch graph</a>. Still stuck? <a href="/contact">Get in touch</a>.</p>`,
  },
  {
    path: '/privacy',
    kind: 'site',
    dated: true,
    title: 'Privacy policy',
    seoTitle: 'Privacy policy · Lemody',
    description: 'How Lemody handles your data: your voice stays on your device, Google sign-in, cookies, no ads or ad tracking, and your rights to access and delete your data.',
    html: `
<p class="lead">Short version: your singing is scored on your device. We keep only what’s needed to run your account. There are no ads and no advertising cookies. You can ask us to delete your data at any time.</p>
<p>Lemody (lemodysounds.online) is run by Wiecodes. Contact: ${mail}.</p>

<h2>Your voice</h2>
<p>Your microphone is processed in your browser to draw your pitch and work out your scores. Your last take stays in your device’s memory so you can listen back. It’s gone when you close the page. Your voice is personal data, so we treat it with care: it is uploaded only if a take makes today’s top 100 and you haven’t turned sharing off. It’s kept private unless you choose to share it (see below): if you’re signed in, you can play it back and download it; if you sang as a guest, no one else can hear it but Lemody’s administrator reviewing today’s top.</p>

<h2>Your account</h2>
<p>You can use Lemody without an account. If you sign in with Google (through Firebase Authentication, a Google service), we receive your name, email address, profile picture and a Google account ID. We use them to sign you in and show who’s signed in.</p>

<h2>What we store</h2>
<ul>
<li>Your settings (theme, scoring options and so on).</li>
<li>Your song list, liked songs, lyric edits, breath marks and scores.</li>
</ul>
<p>This is kept in our database (Google Firebase) so it follows you across devices. Your browser keeps a small copy of your settings so the app works smoothly.</p>

<h2>The singing course</h2>
<p>The singing course listens through your microphone in your browser, exactly like the rest of Lemody: nothing you sing is recorded or uploaded. Your progress (lessons done, stars, game scores, minutes practised, your home note and how notes are written) is kept in your browser, and saved to your account when you’re signed in.</p>

<h2>Your profile</h2>
<p>If you sign in, you get a username and a profile with the days you sang, your time singing, your tests and your scores. Your public profile (at /u/your-username) shows others your username, picture, when you joined, your numbers and the days you sang. It never shows which songs you sang or your voice. You can change your username at any time.</p>

<h2>Songs you ask for</h2>
<p>When you ask Lemody to add a song, it’s listed on <a href="/coming">song requests</a> for signed-in singers: the song, its link, when it was asked for, and the first name of everyone who asked. If someone adds it by analysing it on their own device, their first name is shown with it. Cancel a request and your name comes off the list.</p>

<h2>Today’s top</h2>
<p><b>Your consent.</b> The first time a take of yours is good enough for today’s top, Lemody asks. You tick that you’re 13 or older and agree, and only then is your result listed and your recording stored for that day as described below. If you say no, nothing is uploaded and you aren’t asked again. You can change your mind any time in Settings → scoring → today’s top, and withdraw consent by writing to ${mail}.</p>
<p>If a take scores among the best 100 of the day on its difficulty, it is shown on <a href="/top">today’s top</a> with your Lemody username and photo (as “a guest singer” if you’re not signed in), the song, your result and your pitch line. Your recording of that take is stored too, so you can play it back and download your cover; it stays private (only you, and Lemody’s administrator reviewing today’s top, can hear it) unless you choose to let others hear it. Takes are deleted when they drop out of the 100, and all takes are deleted at the end of the day (midnight, India time). To stay off the board, choose Settings → scoring → today’s top → don’t share.</p>

<h2>Songs</h2>
<p>A song added by YouTube link is analysed once and the result is stored, so it opens instantly for everyone. Others can find it in search but can’t see who added it. An audio file you upload is stored for you only, and deleted when you remove it from your list.</p>

<h2>Cookies and local storage</h2>
<p>Cookies are small files a website stores in your browser. Lemody uses:</p>
<ul>
<li><b>Essential storage</b> — keeps you signed in and remembers your settings. The app can’t work without it.</li>
<li><b>Visit counting</b> — a random id that tells us a browser has been here before, and the id of the current visit (see “Analytics and logs”).</li>
</ul>
<p>You can clear or block cookies in your browser settings. Blocking essential storage may sign you out.</p>

<h2>No advertising</h2>
<p>Lemody shows no ads and uses no advertising cookies. Earlier versions showed Google AdSense ads; they were removed on 1 December 2026, and Google’s ad script is no longer loaded.</p>

<h2>Analytics and logs</h2>
<p>We count visits ourselves; we don’t use a separate analytics or tracking service. When you open a page, Lemody’s server records: a random visitor id kept in your browser (so a returning visitor isn’t counted twice), the current visit’s id, the page (without anything after “?”), the site you came from, how long the visit lasts, your device type, operating system and browser, your country and internet provider (worked out from your IP address), and a few signs used to tell people from automated programs. We don’t store your IP address for this: it’s only used while the request is handled, and kept as a one-way code that changes every day. The visitor id isn’t linked to your Google account, name or email, and these records are deleted after about 13 months. If your browser sends Do Not Track or Global Privacy Control, no visitor id is kept, and your visits are counted one day at a time.</p>
<p>Our hosting and servers also keep standard logs (such as IP address, browser and pages requested) for a short time to keep the service secure and working. Country and provider information comes from <a href="https://db-ip.com">IP Geolocation by DB-IP</a>.</p>

<h2>Other services</h2>
<ul>
<li><b>Google / Firebase</b> — sign-in and the database.</li>
<li><b>YouTube</b> — songs added by link are played through YouTube’s embedded player, so YouTube serves the video and sound. Lemody uses YouTube API Services, and by using Lemody you agree to be bound by the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>. YouTube (Google) may set cookies and collect data such as your IP address and what you watch when a video or preview plays. The pictures beside songs are YouTube’s own thumbnails, so they load from YouTube (without cookies) when a list of songs shows. See the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>. You can manage or revoke what YouTube holds through the <a href="https://security.google.com/settings/security/permissions">Google security settings</a>. Songs analysed from YouTube links are also processed to draw their melody.</li>
<li><b>Lyrics sources</b> (LRCLIB, NetEase, lyrics.ovh, YouTube captions) — receive a song’s title, singer and length when lyrics are looked up. Nothing about you.</li>
</ul>
<p>We don’t sell your personal data.</p>

<h2>Your rights</h2>
<p>You can ask to see the data we hold about you, correct it, get a copy, or have it deleted. Write to ${mail} and we’ll reply within 30 days. You can also complain to your local data protection authority.</p>

<h2>Children</h2>
<p>Lemody is for people aged 13 and over. It is not directed at children under 13, and we don’t knowingly collect their data. A voice recording, a username or a profile is never created for someone we know is under 13. If you are under 13 (or under the age of digital consent where you live, which can be up to 16), don’t sign in and don’t let a take be shared on today’s top; ask a parent or guardian first. If you think a child has given us data, write to ${mail} and we’ll delete it, and the recording, straight away.</p>

<h2>Changes</h2>
<p>If this policy changes, the date at the top changes with it.</p>`,
  },
  {
    path: '/terms',
    kind: 'site',
    dated: true,
    title: 'Terms of use',
    seoTitle: 'Terms of use · Lemody',
    description: 'The terms for using Lemody, the free online karaoke and singing practice app made by Wiecodes.',
    html: `
<p class="lead">Lemody is a free tool for practising singing. By using it, you agree to these terms.</p>
<h2>Using Lemody</h2>
<p>Lemody is for personal, non-commercial singing practice. Please don’t misuse it, for example by trying to break it, overload it, or get at other people’s data.</p>
<h2>Songs and lyrics</h2>
<p>Songs and lyrics belong to their artists and rights holders. Lemody analyses songs so you can practise along to them; it gives you no rights to the music. Only add songs you’re allowed to use, and only upload files you have the right to upload. We may remove any song, for example when a rights holder asks: see <a href="/rights">rights holders</a>.</p>
<h2>What you share</h2>
<p>If you share a take on today’s top, other signed-in singers can see it (and hear it, if you allow). Don’t share anything offensive or that isn’t yours. Your voice recording is your own: you allow Lemody to store and play it as described in the <a href="/privacy">privacy policy</a>, and you can have it deleted at any time.</p>
<h2>Who can use Lemody</h2>
<p>You must be 13 or older (or older if the law where you live requires it) to use Lemody. If you’re younger, ask a parent or guardian to use it with you and don’t sign in or share recordings.</p>
<h2>YouTube</h2>
<p>Songs added from YouTube are played with YouTube’s embedded player and YouTube API Services. By using them you agree to the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>, and Google’s <a href="https://policies.google.com/privacy">Privacy Policy</a> applies to what YouTube collects. Please don’t hide, cover, record or download the video or its sound.</p>
<h2>Free to use</h2>
<p>Lemody is free, with no ads. If paid features are ever added, they’ll be clearly marked, optional, and never take away what is free today.</p>
<h2>Scores</h2>
<p>Scores are an automatic practice guide. They can be wrong, and they are not a judgement of your voice or ability.</p>
<h2>Availability</h2>
<p>Lemody is provided “as is”, without warranties. Features may change and the service may sometimes be unavailable. To the extent the law allows, we aren’t liable for losses from using Lemody.</p>
<h2>Your account</h2>
<p>You’re responsible for your account. You can stop using Lemody at any time and ask us to delete your data (see the <a href="/privacy">privacy policy</a>).</p>
<h2>Changes</h2>
<p>We may update these terms; the date at the top shows when. Using Lemody after a change means you accept the new terms.</p>
<h2>Contact</h2>
<p>Lemody is made by <a href="https://wiecodes.com/about">Wiecodes</a>. Questions? <a href="https://wiecodes.com/contact">Contact Wiecodes</a> or write to ${mail}.</p>`,
  },
  {
    path: '/contact',
    kind: 'site',
    title: 'Contact',
    seoTitle: 'Contact Lemody',
    description: 'Contact the Lemody team at Wiecodes: bugs, ideas, song requests, rights questions or deleting your data.',
    html: `
<p class="lead">Found a bug, have an idea, or want your data deleted? We’d love to hear from you.</p>
<div class="card">
<div class="card-title">Email</div>
<p>Lemody is built and run by one person, Vishwas Singh, under Wiecodes. Replies usually come within two days.</p>
<a class="button" href="mailto:${EMAIL}">${EMAIL}</a>
</div>
<h2>Helpful to include</h2>
<ul>
<li>The song you were singing (its name or YouTube link).</li>
<li>Your phone or computer and browser.</li>
<li>What you expected, and what happened instead.</li>
</ul>
<h2>Rights holders</h2>
<p>If you own a song or lyrics on Lemody and want them removed, see <a href="/rights">rights holders</a>: what to send, and how fast we act.</p>
<p>Many common questions are answered on the <a href="/help">help page</a>. More about us: <a href="https://wiecodes.com/about">about Wiecodes</a>.</p>`,
  },

  {
    path: '/free',
    kind: 'site',
    title: 'Lemody is free',
    seoTitle: 'Why Lemody is free · a solo project by Wiecodes',
    description: 'Lemody is completely free to use, with no ads. What it costs to run, who makes it (one person, under Wiecodes), and what might change in the future.',
    html: `
<p class="lead">Everything in Lemody is free to use right now: every song, the live pitch graph, scores, the singing course, today’s top and your profile. There are no ads, and you don’t need an account to sing.</p>
<h2>A one-person project</h2>
<p>Lemody isn’t made by a company with a team. It’s built, run and looked after by one person, <b>Vishwas Singh</b>, under <a href="https://wiecodes.com/about">Wiecodes</a>, his small independent studio. The design, the code, the song analysis, the singing course, the guides, the server and the replies to your emails all come from the same desk.</p>
<p>It started from a simple wish: to see, honestly and note by note, how close your voice is to the song you love, and to get better at it a little every day.</p>
<h2>What it costs to run</h2>
<p>Free for you doesn’t mean free to run. Here’s where the money goes:</p>
<ul>
<li><b>The server.</b> Every song’s melody and lyrics data are stored and served from Lemody’s own server (for some songs also a music-only copy), along with accounts, scores and today’s top. The songs themselves and their karaoke versions play from YouTube. Over a thousand songs still take storage and bandwidth.</li>
<li><b>Analysing songs.</b> Each new song goes through AI models that separate the voice from the music and trace the melody note by note. That takes serious computing power for every single song.</li>
<li><b>The website.</b> Hosting for the site, the domain name, and the sign-in and email services.</li>
<li><b>Time.</b> The biggest cost of all: building new features, adding songs, fixing lyrics and answering messages.</li>
</ul>
<p>Right now all of this is paid for by Wiecodes, out of pocket.</p>
<h2>Will it stay free?</h2>
<p>Singing songs on Lemody will stay free. In the future there may be an optional paid plan for extra features built entirely by Lemody, such as deeper progress tracking or more of the singing course. If that happens it will be clearly marked, optional, and it won’t take away anything that’s free today. There are no ads, and there are no plans to sell your data, ever.</p>
<h2>How you can help</h2>
<ul>
<li><b>Tell a friend</b> who sings. Sharing a score challenge is the easiest way.</li>
<li><b>Report problems:</b> wrong lyrics, a song out of sync, a bug. Every message helps.</li>
<li><b>Suggest songs</b> on <a href="/coming">song requests</a>.</li>
</ul>
<p>Say hello any time at ${mail}.</p>
${tryIt('Start singing')}`,
  },
  {
    path: '/rights',
    kind: 'site',
    title: 'Rights holders',
    seoTitle: 'Rights holders and song removal · Lemody',
    description: 'For music rights holders: how Lemody uses songs, and how to ask for a song or its lyrics to be removed. We act on every request quickly.',
    html: `
<p class="lead">Lemody respects the rights of artists, songwriters, labels and publishers. If you own a song or its lyrics and don’t want it on Lemody, we’ll remove it.</p>
<h2>How Lemody uses songs</h2>
<ul>
<li>Lemody is a free singing practice tool. It doesn’t sell songs or charge for access to them, and it shows no ads.</li>
<li>To let people practise, a song is analysed once: its melody is traced as notes, which are drawn on a graph that singers follow. The song’s sound plays from its own YouTube video, and on the results a karaoke version from YouTube plays under your take where one exists.</li>
<li>Song audio is only played inside the practice app. It can’t be downloaded from Lemody.</li>
<li>Lyrics are shown only inside the practice app, in time with the song. The public song pages show facts about the melody (such as its range and difficulty), not lyrics.</li>
<li>Every song is credited to its artists.</li>
</ul>
<h2>Asking for removal</h2>
<p>Email ${mail} with the subject <b>“Removal request”</b> and include:</p>
<ol>
<li>Your name and the organisation you represent, if any.</li>
<li>The song or songs, ideally with their Lemody links (for example <i>lemodysounds.online/sing/…</i>) or the song title and artist.</li>
<li>What you own (the recording, the composition, the lyrics) and a short statement that you are the owner or authorised to act for them.</li>
<li>What you’d like: removal of the song, or only of its lyrics.</li>
</ol>
<h2>What happens next</h2>
<ul>
<li>We reply to confirm we have your request, usually within one working day.</li>
<li>The song is removed from Lemody, including its page and its audio on our server, within two working days.</li>
<li>Once removed, it isn’t added back, even if a user asks for it.</li>
</ul>
<p>If you’d rather work together, for example to make your music officially available for singing practice, we’d love to hear that too.</p>
<p>Lemody is run by Vishwas Singh under <a href="https://wiecodes.com/about">Wiecodes</a>. See also the <a href="/terms">terms of use</a>.</p>`,
  },

  // ---------------------------------------------------------------- landing pages
  {
    path: '/karaoke-online',
    kind: 'landing',
    title: 'Free online karaoke with lyrics',
    seoTitle: 'Free online karaoke with lyrics and scores · no sign-up | Lemody',
    description: 'Sing karaoke online free: songs in 24 languages, Hindi, English, Punjabi and more, with synced lyrics, your pitch live on the melody and a score. No sign-up.',
    faq: [
      ['Is it really free?', 'Yes. Lemody is free and runs in your browser, with no ads. <a href="/free">Why it’s free</a>.'],
      ['Do I need to download an app?', 'No. It works in Chrome, Safari, Edge and Firefox, on phones and computers.'],
      ['Which languages can I sing in?', 'Over a thousand songs in 24 languages: Hindi and Bollywood, English, Punjabi, Haryanvi, Garhwali, Indonesian, Japanese, Korean, Spanish, French and more. Paste a YouTube link to add any song.'],
      ['I’ve never sung before. Where do I start?', 'Start with the free <a href="/learn-to-sing">singing course</a>: short lessons that teach you to hit and hold a note in tune before you take on a whole song.'],
      ['Does it give a score?', 'Yes. After a test you get scores for melody, rhythm, stability, tone and dynamics.'],
    ],
    html: `
<p class="lead">Pick a song, put on headphones and sing. Lemody shows the lyrics, draws your voice on the original melody and scores you at the end. No sign-up, no download.</p>
${tryIt('Sing karaoke now')}
<h2>What makes it different</h2>
<ul>
<li><b>You see your pitch.</b> The singer’s melody scrolls past as a line. Your voice appears on top, so you see where you’re sharp or flat.</li>
<li><b>Synced lyrics.</b> Words light up as they’re sung, in Hindi or Urdu script, or in English letters for any language (Hinglish, romaji, …).</li>
<li><b>An honest score.</b> Separate marks for melody, rhythm, stability and dynamics, not one random number.</li>
<li><b>Any key.</b> Sing higher or lower than the original. Only the shape of the melody counts.</li>
<li><b>Practice tools.</b> Slow the song down, loop one line.</li>
<li><b>Challenge friends.</b> Share your score with a link to the same song, and try for <a href="/top">today’s top</a>.</li>
</ul>
<h2>Songs to sing</h2>
<p>Bollywood hits, old Hindi classics, Punjabi, Haryanvi and Garhwali songs, English pop, and songs from Indonesia, Japan, Korea, Latin America and Europe. Browse by language:</p>
<p class="tags"><a href="/karaoke/hindi">Hindi karaoke</a><a href="/karaoke/english">English karaoke</a><a href="/karaoke/punjabi">Punjabi karaoke</a><a href="/karaoke/indonesian">Indonesian karaoke</a><a href="/karaoke/japanese">Japanese karaoke</a><a href="/karaoke/korean">Korean karaoke</a><a href="/karaoke/spanish">Spanish karaoke</a><a href="/karaoke/haryanvi">Haryanvi karaoke</a><a href="/karaoke/garhwali">Garhwali karaoke</a><a href="/songs">All songs</a></p>
<p>Can’t find yours? Paste its YouTube link in Lemody and it’s added for everyone.</p>
<h2>How to sing karaoke online</h2>
<ol>
<li>Open Lemody and search for a song.</li>
<li>Plug in headphones so the music doesn’t leak into the mic.</li>
<li>Turn on the mic and start a test.</li>
<li>Sing, then read your score and replay the lines you missed.</li>
</ol>
<p>New to singing along? Read our <a href="/guides/karaoke-tips">karaoke tips</a>.</p>
<h2>Questions</h2>`,
  },
  {
    path: '/pitch-checker',
    kind: 'landing',
    title: 'Singing pitch checker',
    seoTitle: 'Online singing pitch checker · see if you sing in tune | Lemody',
    description: 'Check your singing pitch online for free. Sing along to a real song and see your voice on the original melody, note by note, with cents sharp or flat.',
    faq: [
      ['How does the pitch checker work?', 'Your browser listens through the mic, finds the note you’re singing many times a second, and draws it on the song’s melody. Nothing is uploaded.'],
      ['What are cents?', 'A cent is a hundredth of a semitone. Within about ±20 cents sounds in tune to most listeners.'],
      ['Can I check my pitch without a song?', 'Yes: the <a href="/learn-to-sing">singing course</a> plays one note at a time and shows whether you’re high or low until you hold it in tune. With a song, Lemody compares you with the original singer, which tells you even more.'],
    ],
    html: `
<p class="lead">Want to know if you’re singing in tune? Sing along to a real song and Lemody draws your pitch right on the original singer’s melody.</p>
${tryIt('Check my pitch')}
<h2>What you see</h2>
<ul>
<li><b>Grey pills</b> are the notes of the melody, with the lyric above each one.</li>
<li><b>Your coloured line</b> is your voice, drawn live.</li>
<li><b>Orange</b> means you’re above the note: go lower. <b>Blue</b> means you’re below: go higher.</li>
<li>The number shows how far off you are, in cents. 100 cents is one semitone.</li>
</ul>
<p>More detail: <a href="/guides/how-to-read-the-pitch-graph">how to read the pitch graph</a>.</p>
<h2>Better than a tuner</h2>
<p>A tuner tells you one note. Singing is about moving between notes in time. Lemody checks the whole line: whether you land on each note, hold it steady, and move on time.</p>
<h2>Sing in your own key</h2>
<p>By default, Lemody moves your line into the song’s key. A low voice can sing a high song and still be checked fairly. Turn on exact notes in settings when you want the original pitch checked too.</p>
<h2>Private by design</h2>
<p>Your voice is analysed in your browser. It isn’t recorded on our servers.</p>
<h2>Questions</h2>`,
  },
  {
    path: '/singing-test',
    kind: 'landing',
    title: 'Online singing test',
    seoTitle: 'Singing test online free · test your singing voice with real songs | Lemody',
    description: 'Take a free online singing test with a real song. Get scores for melody, rhythm, stability and dynamics, and hear yourself next to the original singer.',
    faq: [
      ['How long is a test?', 'As long as you like. Sing a full song, or a part of it. Today’s top needs just 10 seconds of a song, and any score counts.'],
      ['Is the score accurate?', 'It’s an automatic practice guide. It’s most accurate with headphones in a quiet room.'],
      ['Can I compare my scores over time?', 'Yes. Sign in and Lemody keeps your scores for every song.'],
    ],
    html: `
<p class="lead">Pick a song you know, sing it, and find out how close you are to the original. Free, in your browser.</p>
${tryIt('Take the singing test')}
<h2>Your results</h2>
<ul>
<li><b>Melody</b> — how closely you follow the tune.</li>
<li><b>Rhythm</b> — whether your notes start and end on time.</li>
<li><b>Stability</b> — how steadily you hold notes.</li>
<li><b>Tone and dynamics</b> — whether your loudness rises and falls like the original.</li>
</ul>
<p>Then replay any phrase: hear yourself, then the original, and see both lines on the graph.</p>
<h2>Tips for a fair result</h2>
<ul>
<li>Use headphones, so the song doesn’t leak into the mic.</li>
<li>Find a quiet room.</li>
<li>Pick a song you know well for your first test.</li>
<li>Warm up for a few minutes first. See the <a href="/guides/daily-vocal-practice-routine">daily practice routine</a>.</li>
</ul>
<h2>Make the board</h2>
<p>The best 100 takes of the day on each difficulty go on the <a href="/top">leaderboard</a>: easy, normal and strict each have their own, so you’re only ranked against takes sung on the same one. Sing at least 10 seconds of a song to qualify; any score counts.</p>
<h2>Questions</h2>`,
  },

  {
    path: '/learn-to-sing',
    kind: 'landing',
    title: 'Learn to sing in tune',
    seoTitle: 'Learn to sing online free · Sa Re Ga Ma and Do Re Mi lessons | Lemody',
    description: 'Free online singing lessons for beginners: hear a note, sing it and hold it in tune while Lemody shows if you’re high or low. Sa Re Ga Ma, Do Re Mi, C D E or 1 2 3.',
    faq: [
      ['I’ve never sung. Can I start here?', 'Yes. Lesson 1 is a single note. Each lesson adds one more, so you never face more than one new thing at a time.'],
      ['Do I need to know music?', 'No. You only need to hear a note and match it. The course shows you whether to go higher or lower.'],
      ['Sa Re Ga Ma or Do Re Mi?', 'Whichever you know. Pick Sa Re Ga (sargam), Do Re Mi (solfège), C D E (note names) or 1 2 3, and switch any time.'],
      ['Is my voice too low or too high?', 'Neither. Before the first lesson you sing one easy note, and the course builds its scale from a home note that suits your voice.'],
      ['Is it free?', 'Yes. It runs in your browser, nothing to install, and nothing you sing is recorded.'],
    ],
    html: `
<p class="lead">Singing in tune comes down to one skill: hearing a note, landing on it, and holding it there. Lemody’s free course teaches exactly that, one note at a time, the way a typing course teaches one key at a time.</p>
${tryIt('Start the singing course', '/practice')}
<h2>How a lesson works</h2>
<p>Every lesson adds a new note and runs in four stages, each with a little less help:</p>
<ol>
<li><b>Meet the note.</b> Lemody plays it. You sing it back and hold it until the ring fills.</li>
<li><b>Drill.</b> A short line of notes, each one played for you first.</li>
<li><b>Practice.</b> Only the first note is played. Ask to hear one when you’re stuck.</li>
<li><b>Test.</b> You hear your home note, then find the rest by ear. That’s the skill that carries into real songs.</li>
</ol>
<p>Hold a note in tune for a second and the next one lights up. If you drift, an arrow says “a little higher” or “a little lower”, and a line shows your voice against the note.</p>
<h2>Ten units, more than sixty lessons</h2>
<ul>
<li><b>The scale, note by note</b> and <b>moving around it</b>: up and down, skips and leaps.</li>
<li><b>A steady voice:</b> holding notes for up to five seconds without wobbling.</li>
<li><b>Jumps and patterns:</b> every distance from home, and the classic alankars.</li>
<li><b>Below home and in between:</b> low notes, then flats and sharps (komal and tivra).</li>
<li><b>Moods and ragas:</b> pentatonic (Bhoopali), minor (Asavari), Kafi, Khamaj, Kalyan, Bhairavi and Bhairav.</li>
<li><b>Sharp ear and mastery:</b> stricter tuning and long lines.</li>
</ul>
<p>Each test gives you stars for how close you were and how quickly you found each note. The last lesson of a unit needs two stars to open the next.</p>
<h2>Note run: the game</h2>
<p>Notes slide across the screen and you sing each one while it crosses the line; the block fills while you’re on it. Score 60% to open the next level. The levels never end: they get faster, wider and stricter.</p>
<h2>Your notes, your way</h2>
<ul>
<li><b>Sa Re Ga Ma Pa Dha Ni</b>: sargam, as in Indian classical music and riyaz.</li>
<li><b>Do Re Mi Fa Sol La Ti</b>: solfège, how most of the world learns to sing.</li>
<li><b>C D E F G A B</b>: note names, as on a piano.</li>
<li><b>1 2 3 4 5 6 7</b>: the steps of the scale.</li>
</ul>
<p>Free practice lets you type any line of notes, like <i>sa re ga ma</i> or <i>do mi sol do’</i>, and sing it.</p>
<h2>Fits your voice</h2>
<p>Sing one easy “aah” and the course picks a home note to suit you, so a deep voice and a high voice both sing comfortably. Any octave counts.</p>
<h2>Then sing real songs</h2>
<p>Once you can hold a note, take it into a song: <a href="/karaoke-online">free online karaoke</a> shows your pitch on the original melody, line by line. For a daily habit, try the <a href="/guides/daily-vocal-practice-routine">15-minute practice routine</a>.</p>
<h2>Questions</h2>`,
  },

  // ---------------------------------------------------------------- guides
  {
    path: '/guides/how-to-read-the-pitch-graph',
    kind: 'guide',
    title: 'How to read the pitch graph',
    seoTitle: 'How to read a singing pitch graph · Lemody guide',
    description: 'A simple guide to Lemody’s pitch graph: melody notes, your voice line, sharp and flat colours, cents, and the loudness lane.',
    html: `
<p class="lead">The pitch graph is the heart of Lemody. Once you can read it, you can see exactly what to fix.</p>
<h2>Time and pitch</h2>
<p>Time moves from right to left. The line in the middle is “now”. Higher on the graph means a higher note. Note names, like C4 or E4, sit on the left.</p>
<h2>The melody</h2>
<p>The grey pills are the notes of the original singer. Each one shows the syllable sung on it. A long pill is a held note. A pill that lights up is the one being sung right now.</p>
<h2>Your voice</h2>
<p>Turn on the mic and sing. Your voice appears as a coloured line. If it sits on the pills, you’re in tune.</p>
<h2>Sharp and flat</h2>
<ul>
<li><b>Orange</b>: you’re above the note (sharp). Bring it down.</li>
<li><b>Blue</b>: you’re below the note (flat). Lift it up.</li>
</ul>
<p>The small number shows how far off you are, in cents. 100 cents is one semitone. Most people hear anything within about 20 cents as in tune.</p>
<h2>Your own key</h2>
<p>You don’t have to sing in the original key. In melody-shape mode, Lemody shifts your line into the song’s key. Only the shape of the melody counts, so a low voice can sing a high song.</p>
<h2>The loudness lane</h2>
<p>The thin lane at the bottom compares your loudness with the original. It is relative to you, so your mic volume doesn’t matter. It shows whether you get louder and softer in the same places as the singer.</p>
<h2>What patterns mean</h2>
<ul>
<li><b>Line always a bit high or low:</b> you’re hearing the note but aiming off. Slow the song down and match one note at a time.</li>
<li><b>Line wobbling around the pill:</b> breath support. See <a href="/guides/how-to-improve-your-singing-voice">how to improve your singing voice</a>.</li>
<li><b>Line starting late:</b> you’re following the singer instead of the beat. Tap the beat with your foot and start with it.</li>
<li><b>Line sliding into notes:</b> common on big jumps. Loop the phrase and aim for the note’s start.</li>
</ul>
${tryIt('Try it on a song')}`,
  },
  {
    path: '/guides/how-to-improve-your-singing-voice',
    kind: 'guide',
    title: 'How to improve your singing voice',
    seoTitle: 'How to improve your singing voice at home · 8 simple steps | Lemody',
    description: 'Eight simple, practical ways to improve your singing voice at home: breathing, posture, warm-ups, pitch, recording yourself and practising little and often.',
    html: `
<p class="lead">A better singing voice comes from small habits, practised often. You don’t need a studio. You need a quiet room, a few minutes a day, and honest feedback.</p>
<h2>1. Breathe low</h2>
<p>Put a hand on your belly. Breathe in through your nose and feel it move out, not your shoulders up. Low breath gives you steady air, and steady air gives steady notes.</p>
<h2>2. Stand tall</h2>
<p>Feet apart, knees soft, chest open, chin level. A slumped body squeezes your breath. If you sit, sit at the front of the chair.</p>
<h2>3. Warm up first</h2>
<p>Five minutes is enough. Hum, do lip trills, then slide gently from low to high and back. Never start on your hardest song.</p>
<h2>4. Train your ear</h2>
<p>Singing in tune starts with hearing. Sing one note, hold it, and check it. The free <a href="/learn-to-sing">singing course</a> does exactly this, one note at a time. Then try short phrases on a <a href="/pitch-checker">pitch checker</a>. The more you see your pitch, the faster your ear learns.</p>
<h2>5. Slow it down</h2>
<p>Hard line? Slow the song down without changing its key, loop just that line, and sing it five times. Then speed it back up.</p>
<h2>6. Record and listen</h2>
<p>You sound different from the inside. Listen back to your take next to the original. Notice one thing to fix, not ten.</p>
<h2>7. Look after your voice</h2>
<ul>
<li>Drink water through the day.</li>
<li>Don’t shout or whisper for long.</li>
<li>Stop if it hurts. Strain is not progress.</li>
<li>Sleep. A tired voice is a flat voice.</li>
</ul>
<h2>8. Little and often</h2>
<p>Fifteen minutes a day beats two hours on Sunday. Follow a <a href="/guides/daily-vocal-practice-routine">daily practice routine</a> and track your scores. Small gains add up fast.</p>
<h2>When to get a teacher</h2>
<p>An app shows you what happened. A good teacher shows you why. If you feel strain, keep hitting the same wall, or want to sing seriously, a few lessons are worth it.</p>
${tryIt('Start practising')}`,
  },
  {
    path: '/guides/daily-vocal-practice-routine',
    kind: 'guide',
    title: 'A 15-minute daily vocal practice routine',
    seoTitle: '15-minute daily vocal practice routine for beginners | Lemody',
    description: 'A simple 15-minute vocal practice routine for beginners: warm-ups, pitch exercises, one song section, and a short cool-down. Do it every day.',
    html: `
<p class="lead">Fifteen minutes, every day. That’s all a beginner needs to hear real progress in a month.</p>
<h2>Minutes 0–3: breathe and hum</h2>
<ul>
<li>Breathe in for 4 counts, out on a slow “sss” for 8. Repeat four times.</li>
<li>Hum a comfortable note. Feel it buzz in your lips and nose.</li>
</ul>
<h2>Minutes 3–6: wake the voice</h2>
<ul>
<li>Lip trills: blow through loose lips like a motorboat, sliding up and down.</li>
<li>Sirens on “ng” or “oo”, from your lowest easy note to your highest easy note.</li>
</ul>
<h2>Minutes 6–9: pitch</h2>
<ul>
<li>Sing five notes up and down a scale on “ma”: do-re-mi-fa-sol-fa-mi-re-do.</li>
<li>Move it up a step each time, and stop before it strains.</li>
<li>Check yourself: the <a href="/learn-to-sing">singing course</a> listens to each note and tells you if you’re high or low. Do one lesson a day.</li>
</ul>
<h2>Minutes 9–14: one song section</h2>
<p>Pick one verse or chorus, not the whole song.</p>
<ol>
<li>Listen once while reading the lyrics.</li>
<li>Loop it and sing it three times. Slow it down if needed.</li>
<li>Do one test take. Note your score.</li>
</ol>
<h2>Minutes 14–15: cool down</h2>
<p>Gentle humming, sliding downwards. Then a sip of water.</p>
<h2>Each week</h2>
<ul>
<li>Keep the same song for the whole week and watch the score climb.</li>
<li>Next week, pick a slightly harder one.</li>
<li>Once a week, try a song in a new language or style.</li>
</ul>
<p>Want to know where to start? <a href="/guides/find-your-vocal-range">Find your vocal range</a> first.</p>
${tryIt('Pick a song')}`,
  },
  {
    path: '/guides/find-your-vocal-range',
    kind: 'guide',
    title: 'How to find your vocal range',
    seoTitle: 'How to find your vocal range and the right key for you | Lemody',
    description: 'Find your vocal range in a few minutes, learn what bass, tenor, alto and soprano mean, and how to pick a song key that suits your voice.',
    html: `
<p class="lead">Your range is the span from your lowest to your highest comfortable note. Knowing it helps you pick songs, and keys, that suit you.</p>
<h2>Find it in three minutes</h2>
<ol>
<li>Warm up first with a little humming.</li>
<li>Sing “ah” on a comfortable note. Slide down slowly until the note gets weak or croaky. The last clear note is your lowest.</li>
<li>Slide up the same way until it strains or cracks. The last easy note is your highest.</li>
<li>Read both notes on a pitch graph, like Lemody’s note names on the left.</li>
</ol>
<p>Count only notes you can sing with ease. A squeezed high note doesn’t count.</p>
<p>Quicker: the “find your voice” step of the <a href="/learn-to-sing">singing course</a> listens to one easy note and picks a home note that suits you.</p>
<h2>Common voice types</h2>
<ul>
<li><b>Bass</b>: about E2 to E4.</li>
<li><b>Baritone</b>: about A2 to A4. The most common male voice.</li>
<li><b>Tenor</b>: about C3 to C5.</li>
<li><b>Alto</b>: about F3 to F5. The most common female voice.</li>
<li><b>Mezzo-soprano</b>: about A3 to A5.</li>
<li><b>Soprano</b>: about C4 to C6.</li>
</ul>
<p>These are rough guides, not boxes. Range grows with practice.</p>
<h2>Pick the right key</h2>
<p>If a song sits too high or too low, change its key. In Lemody, move the key up or down a few steps until the chorus feels easy. Men singing songs by female singers often go down about 5 steps; women singing male songs often go up about 5.</p>
<p>In melody-shape mode, you can also just sing an octave lower or higher. Lemody scores the shape of the melody, not the exact notes.</p>
<h2>Stretch it safely</h2>
<p>Work near the edges of your range for a minute or two a day, gently. See <a href="/guides/how-to-sing-high-notes">how to sing high notes</a>.</p>
${tryIt('Find a song in your range')}`,
  },
  {
    path: '/guides/how-to-sing-high-notes',
    kind: 'guide',
    title: 'How to sing high notes without strain',
    seoTitle: 'How to sing high notes without straining · Lemody guide',
    description: 'Practical ways to sing high notes without straining: breath support, staying relaxed, vowel shapes, head voice, and practising in small steps.',
    html: `
<p class="lead">High notes don’t come from pushing harder. They come from staying relaxed while your breath does the work.</p>
<h2>Why high notes hurt</h2>
<p>Most strain comes from three things: too much air pushed too hard, a tight throat or jaw, and reaching up with your chin. Fix these and the note often just appears.</p>
<h2>1. Support with breath</h2>
<p>Breathe low before the phrase. As you go up, keep a gentle, steady flow, as if blowing out a candle slowly. Don’t blast it.</p>
<h2>2. Stay loose</h2>
<ul>
<li>Keep your jaw soft and your tongue forward.</li>
<li>Keep your chin level. Don’t reach up.</li>
<li>Check your neck and shoulders in a mirror.</li>
</ul>
<h2>3. Open the vowel</h2>
<p>Tight vowels like “ee” are hard up high. Shade them open: “ee” towards “ih”, “ay” towards “eh”. It still sounds right in the song.</p>
<h2>4. Use head voice</h2>
<p>Your head voice is the lighter sound you use for a gentle “woo” like an owl. Slide from your normal voice into it on a siren. Smoothing that change is what lets you reach high notes without shouting.</p>
<h2>5. Climb in small steps</h2>
<p>Lower the song’s key until the high line is easy. Sing it there a few times. Raise the key one step and repeat. Stop the moment it hurts.</p>
<h2>6. Check your pitch</h2>
<p>High notes often go flat when you get tired. Watch the <a href="/guides/how-to-read-the-pitch-graph">pitch graph</a>: if your line turns blue on the top note, rest, then try it softer.</p>
${tryIt('Practise a high line')}`,
  },
  {
    path: '/guides/karaoke-tips',
    kind: 'guide',
    title: 'Karaoke tips: sound better tonight',
    seoTitle: 'Karaoke tips for beginners · how to sound better singing karaoke | Lemody',
    description: 'Simple karaoke tips for beginners: picking the right song and key, using the mic, breathing, handling nerves, and practising before the night.',
    html: `
<p class="lead">Good karaoke isn’t about a perfect voice. It’s about picking the right song, knowing it well, and enjoying it.</p>
<h2>Pick the right song</h2>
<ul>
<li>Choose a song you know by heart, not one you just like.</li>
<li>Check the range: if the chorus is a struggle in the car, it will be on stage too.</li>
<li>Mid-tempo songs are easier than very fast or very slow ones.</li>
<li>Duets are a great first song. Half the pressure.</li>
</ul>
<h2>Fix the key</h2>
<p>Most karaoke apps let you change the key. Move it until the highest line feels easy. Nobody in the room will notice, but they will notice a strained note.</p>
<h2>Practise first</h2>
<p>Sing it at home a few times with the lyrics and a <a href="/pitch-checker">pitch checker</a>. Find the two or three lines where you go off and loop just those.</p>
<h2>Use the mic well</h2>
<ul>
<li>Hold it a fist’s width from your mouth, pointing at your mouth.</li>
<li>Pull it back a little on loud notes.</li>
<li>Don’t cover the top of the mic with your hand.</li>
</ul>
<h2>Breathe at the commas</h2>
<p>Plan where you’ll breathe, usually at the end of lines. Running out of air is the main reason notes go flat.</p>
<h2>Handle nerves</h2>
<p>Breathe out slowly before you start. Look at friends, not the screen. If you miss a line, smile and carry on. Energy beats accuracy at karaoke.</p>
<h2>Try it online</h2>
<p>Practise any time with <a href="/karaoke-online">free online karaoke</a>: Hindi, Punjabi and English songs with lyrics and a score.</p>
${tryIt('Sing a song now')}`,
  },
]

ARTICLES.push(...MORE_GUIDES)

/** The guides, in the order shown on /guides. */
export const GUIDES = ARTICLES.filter((a) => a.kind === 'guide')

ARTICLES.push({
  path: '/guides',
  kind: 'site',
  title: 'Singing guides',
  seoTitle: 'Singing guides: practice, pitch and karaoke tips | Lemody',
  description: 'Practical singing guides: breathing, warm-ups, singing in tune, sargam, Bollywood style, long notes, choosing your key, and easy songs to start with.',
  html: `
<p class="lead">Short, practical guides to help you sing better. Read one, then try it on a song.</p>
<ul class="guide-list">${GUIDES.map((g) => `<li><a href="${g.path}">${g.title}</a><span>${g.description}</span></li>`).join('')}</ul>
<h2>Song lists</h2>
<ul class="guide-list">
<li><a href="/songs/easy">Easy songs to sing</a><span>The easiest songs on Lemody, measured from their melodies: a small range, few jumps, steady notes.</span></li>
<li><a href="/songs/low-voice">Songs for low voices</a><span>Songs whose melody sits low, for deeper voices.</span></li>
<li><a href="/songs/high-voice">Songs for high voices</a><span>Songs whose melody sits high, for lighter, higher voices.</span></li>
</ul>
<h2>Tools</h2>
<ul class="guide-list">
<li><a href="/learn-to-sing">Singing course</a><span>Learn to hit and hold a note in tune, one note at a time.</span></li>
<li><a href="/karaoke-online">Free online karaoke</a><span>Songs with lyrics, live pitch and a score.</span></li>
<li><a href="/pitch-checker">Singing pitch checker</a><span>See if you sing in tune, note by note.</span></li>
<li><a href="/singing-test">Online singing test</a><span>Score your singing against the original.</span></li>
</ul>`,
})

// landing pages end with their questions
for (const a of ARTICLES) if (a.kind === 'landing' && a.faq) a.html += faqHtml(a.faq)

/** Language pages built from the song library by the build (scripts/seo-pages.mjs). */
export const KARAOKE_LANGS = {
  Hindi: { slug: 'hindi', intro: 'Bollywood hits, old Hindi classics and new film songs, with synced lyrics in Hindi or Hinglish.' },
  Punjabi: { slug: 'punjabi', intro: 'Punjabi pop, bhangra and romantic songs, with synced lyrics.' },
  English: { slug: 'english', intro: 'English pop, rock and ballads, with synced lyrics.' },
  Haryanvi: { slug: 'haryanvi', intro: 'Popular Haryanvi songs, with synced lyrics.' },
  Garhwali: { slug: 'garhwali', intro: 'Garhwali folk and new songs from Uttarakhand, with synced lyrics.' },
  Urdu: { slug: 'urdu', intro: 'Urdu songs and ghazals, with synced lyrics in Urdu script or English letters.' },
  Bengali: { slug: 'bengali', intro: 'Bengali songs, with synced lyrics.' },
  Indonesian: { slug: 'indonesian', intro: 'Indonesian pop and ballads, with synced lyrics.' },
  Japanese: { slug: 'japanese', intro: 'Japanese pop, anime and rock songs, with synced lyrics in Japanese or romaji.' },
  Korean: { slug: 'korean', intro: 'K-pop and Korean ballads, with synced lyrics in Hangul or English letters.' },
  Spanish: { slug: 'spanish', intro: 'Spanish and Latin pop, with synced lyrics.' },
  French: { slug: 'french', intro: 'French pop and chanson, with synced lyrics.' },
  Italian: { slug: 'italian', intro: 'Italian pop and classics, with synced lyrics.' },
  Portuguese: { slug: 'portuguese', intro: 'Brazilian and Portuguese songs, with synced lyrics.' },
  German: { slug: 'german', intro: 'German pop and rock, with synced lyrics.' },
  Vietnamese: { slug: 'vietnamese', intro: 'Vietnamese pop and ballads, with synced lyrics.' },
  Filipino: { slug: 'filipino', intro: 'OPM and Filipino ballads, with synced lyrics: videoke without a song number.' },
  Malay: { slug: 'malay', intro: 'Malay pop and ballads, with synced lyrics.' },
  Thai: { slug: 'thai', intro: 'Thai pop and ballads, with synced lyrics.' },
  Tamil: { slug: 'tamil', intro: 'Tamil film songs and hits, with synced lyrics.' },
  Telugu: { slug: 'telugu', intro: 'Telugu film songs and hits, with synced lyrics.' },
  Malayalam: { slug: 'malayalam', intro: 'Malayalam film songs and hits, with synced lyrics.' },
  Kannada: { slug: 'kannada', intro: 'Kannada film songs and hits, with synced lyrics.' },
  Marathi: { slug: 'marathi', intro: 'Marathi songs, from film hits to folk, with synced lyrics.' },
  Gujarati: { slug: 'gujarati', intro: 'Gujarati songs, garba and folk hits, with synced lyrics.' },
  Nepali: { slug: 'nepali', intro: 'Nepali pop and folk songs, with synced lyrics.' },
  Chinese: { slug: 'chinese', intro: 'Mandarin and Cantonese pop (C-pop) and ballads, with synced lyrics.' },
  Arabic: { slug: 'arabic', intro: 'Arabic pop and classics, with synced lyrics.' },
  Turkish: { slug: 'turkish', intro: 'Turkish pop and ballads, with synced lyrics.' },
  Russian: { slug: 'russian', intro: 'Russian pop and rock, with synced lyrics.' },
  Georgian: { slug: 'georgian', intro: 'Georgian pop and folk songs, with synced lyrics.' },
}

/** Links in the site footer (static pages show all; the app shows a shorter list). */
export const FOOTER = [
  ['/songs', 'Songs'],
  ['/guides', 'Guides'],
  ['/learn-to-sing', 'Learn to sing'],
  ['/karaoke-online', 'Karaoke online'],
  ['/pitch-checker', 'Pitch checker'],
  ['/singing-test', 'Singing test'],
  ['/about', 'About'],
  ['/free', 'Free to use'],
  ['/help', 'Help'],
  ['/privacy', 'Privacy'],
  ['/terms', 'Terms'],
  ['/rights', 'Rights holders'],
  ['/contact', 'Contact'],
]
