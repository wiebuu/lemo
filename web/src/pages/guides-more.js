// More singing guides (added December 2026). Plain HTML like content.js, which adds them
// to ARTICLES. Written for beginners, practical, and tied to what Lemody can show you.

const tryIt = (label = 'Start singing', href = '/') => `<p><a class="button" href="${href}">${label}</a></p>`

/** @type {import('./content.js').Article[]} */
export const MORE_GUIDES = [
  {
    path: '/guides/breathing-for-singing',
    kind: 'guide',
    title: 'Breathing for singing: steady air, steady notes',
    seoTitle: 'Breathing for singing: breath support exercises for beginners | Lemody',
    description: 'How singers breathe: low breathing, breath support, where to breathe in a song, and four short exercises to make your notes steadier and longer.',
    html: `
<p class="lead">Most wobbly, flat or short notes aren’t a pitch problem. They’re an air problem. Fix the breath and half of your singing problems go with it.</p>
<h2>Why breath matters so much</h2>
<p>Your voice is made by air passing through your vocal folds. When the air comes out in an even stream, the note stays put. When it comes in bursts, or runs out, the note shakes, drops in pitch or cracks. On a pitch graph this shows up as a line that wobbles around the note or sags at the end of every phrase.</p>
<h2>Breathe low, not high</h2>
<p>Stand up and put one hand on your chest and one on your stomach, just above the belt. Breathe in slowly through your nose. If the top hand rises and your shoulders lift, you’re breathing high, into the top of your lungs. Try again and let the bottom hand move out instead, with your shoulders still. That’s a low breath. It fills your lungs from the bottom and gives you far more air to work with.</p>
<p>It feels strange at first because most of us breathe high when we’re nervous. Practise it a few times a day, not only when you sing.</p>
<h2>Support: spending the air slowly</h2>
<p>“Breath support” only means controlling how fast the air leaves. After a low breath, keep the feeling of width around your waist as you sing, as if you’re gently resisting the urge to let it collapse. You’re not pushing; you’re slowing the release down. A supported note sounds fuller and stays in tune longer.</p>
<h2>Four short exercises</h2>
<ol>
<li><b>The slow hiss.</b> Breathe in low for 4 counts, then let it out on a thin “sss” for 8 counts. When 8 is easy, go to 12, then 16. This trains slow, even release.</li>
<li><b>Hold and hum.</b> Breathe in, then hum one comfortable note for as long as it stays steady. Stop before it shakes. Note the time and try to beat it next week.</li>
<li><b>Staccato “ha”.</b> Say short, light “ha-ha-ha-ha” notes, feeling your stomach bounce in on each one. This wakes up the muscles that support the breath.</li>
<li><b>One breath, one line.</b> Take a line of a song you know, breathe once, and sing the whole line on that breath. If you run out, slow down the release rather than breathing bigger.</li>
</ol>
<h2>Where to breathe in a song</h2>
<p>Singers plan their breaths like a runner plans water stops. Read through the lyrics and mark a breath at the end of most lines and before every long note. Never breathe in the middle of a word, and don’t wait until you’re empty: a quick top-up breath at a comma is better than gasping later.</p>
<p>In Lemody you can add your own breath marks to a song (press B at the spot) and they’ll appear on the graph every time you sing it. Each song’s page also tells you where its longest held note is, so you know where you’ll need a full breath.</p>
<h2>Signs you’re getting better</h2>
<ul>
<li>Long notes stay level on the graph instead of drooping at the end.</li>
<li>Your stability score goes up.</li>
<li>You stop running out of air before the end of a line.</li>
<li>Your shoulders stay down when you breathe in.</li>
</ul>
<p>Pair this with a <a href="/guides/how-to-warm-up-your-voice">five-minute warm-up</a> and the <a href="/guides/daily-vocal-practice-routine">daily practice routine</a>.</p>
${tryIt('Practise on a song')}`,
  },
  {
    path: '/guides/how-to-warm-up-your-voice',
    kind: 'guide',
    title: 'How to warm up your voice in 5 minutes',
    seoTitle: 'How to warm up your voice before singing: a 5-minute routine | Lemody',
    description: 'A quick vocal warm-up you can do anywhere: lip trills, humming, sirens and easy scales. Why warming up matters and what to avoid.',
    html: `
<p class="lead">You wouldn’t sprint without stretching. Your voice is a set of small muscles too, and five minutes of warming up makes the first song sound like your third.</p>
<h2>Why warm up?</h2>
<p>Cold vocal folds are stiff. Notes at the top of your range crack, the bottom notes sound breathy, and pitch drifts. A warm-up gets the air flowing, loosens your jaw and tongue, and gently stretches your range so you don’t have to force anything later.</p>
<h2>The 5-minute routine</h2>
<h3>1. Loosen up (30 seconds)</h3>
<p>Roll your shoulders back a few times. Gently massage your jaw just in front of your ears and let it hang open. Yawn once or twice: a real yawn opens the throat better than any instruction can.</p>
<h3>2. Lip trills (1 minute)</h3>
<p>Close your lips loosely and blow air through them so they flutter, like a motorboat, while making a sound. Slide up and down on it. If your lips won’t flutter, press a finger into each cheek. Lip trills are the safest warm-up there is: they keep the air even without strain.</p>
<h3>3. Humming (1 minute)</h3>
<p>Hum a comfortable note with your lips closed and your teeth apart. You should feel a buzz on your lips and nose. Then hum five notes going up and back down, like do-re-mi-fa-so-fa-mi-re-do, starting a little higher each time.</p>
<h3>4. Sirens (1 minute)</h3>
<p>On an “ng” (the end of “sing”) or an “oo”, slide smoothly from your lowest comfortable note to your highest and back, like a siren. Don’t push at the top; let it get light and thin. This connects your low and high voice.</p>
<h3>5. Easy scales on vowels (1 minute 30)</h3>
<p>Sing “mah-meh-mee-moh-moo” on one note, then move up a step and repeat. Keep the jaw loose and the sound easy. If you use sargam, sing <i>sa re ga ma pa ma ga re sa</i> slowly. Lemody’s <a href="/learn-to-sing">singing course</a> can play the notes and check you as you go.</p>
<h2>What to avoid</h2>
<ul>
<li>Starting with your hardest song or your highest note.</li>
<li>Loud singing in the warm-up. Keep it at speaking volume.</li>
<li>Clearing your throat hard. Swallow or sip water instead.</li>
<li>Cold drinks right before singing. Room temperature is best.</li>
</ul>
<h2>Cool down too</h2>
<p>After a long session, finish with a minute of gentle humming and a few slow sirens downward. It helps your voice settle, especially if you sang high or loud.</p>
<p>Next: <a href="/guides/breathing-for-singing">breathing for singing</a>, then the <a href="/guides/daily-vocal-practice-routine">15-minute daily routine</a>.</p>
${tryIt('Warm up, then sing')}`,
  },
  {
    path: '/guides/why-you-sing-flat-or-sharp',
    kind: 'guide',
    title: 'Why you sing flat or sharp, and how to fix it',
    seoTitle: 'Why do I sing flat or sharp? Causes and fixes for off-key singing | Lemody',
    description: 'The common reasons singers go flat or sharp: breath, ear, tension, nerves and the wrong key. How to spot each one on a pitch graph and fix it.',
    html: `
<p class="lead">Almost nobody is truly tone-deaf. If you sing off key, there’s usually a specific reason, and each reason has a fix.</p>
<h2>Flat and sharp, in plain words</h2>
<p><b>Flat</b> means slightly below the right note; <b>sharp</b> means slightly above it. The difference is measured in cents: 100 cents make one semitone, the step between two piano keys. Most listeners hear anything within about 20 to 25 cents as in tune. Lemody colours your line blue when you’re flat and orange when you’re sharp, so you can see which way you lean.</p>
<h2>Reason 1: running out of air (usually flat)</h2>
<p>The most common cause of flat singing is breath. As the air runs out, the note sags. On the graph, your line starts on the note and drifts down towards the end of each phrase. <b>Fix:</b> breathe earlier and lower, and spend the air slowly. See <a href="/guides/breathing-for-singing">breathing for singing</a>.</p>
<h2>Reason 2: the song is in the wrong key (flat on high notes)</h2>
<p>If you’re fine in the verse and flat only in the chorus, the high notes are simply out of comfortable reach. Your voice reaches for them and falls short. <b>Fix:</b> sing it an octave lower, or pick a song that sits lower. It’s not cheating; professional singers change keys all the time. Read <a href="/guides/choose-the-right-key">how to choose the right key</a>.</p>
<h2>Reason 3: pushing (often sharp)</h2>
<p>Singing too loud, or squeezing the throat to sound powerful, pulls notes sharp. It’s common in excited choruses and on emotional peaks. <b>Fix:</b> sing the line at half volume first. Get it on pitch quietly, then add volume without changing anything else.</p>
<h2>Reason 4: not hearing the note before singing it</h2>
<p>If you’re always a little off in the same direction from the very first moment of a note, your ear hasn’t locked onto the target yet. <b>Fix:</b> slow down, listen to the original line, hum it, then sing it. The <a href="/learn-to-sing">singing course</a> trains exactly this: one note at a time, until you land it without sliding.</p>
<h2>Reason 5: sliding into notes</h2>
<p>A line that starts below the note and curves up into it means you’re scooping. A little scoop is a style; too much sounds flat. It shows up most on big jumps. <b>Fix:</b> loop the phrase and aim for the start of the note, as if you’re jumping onto a step rather than walking up a slope.</p>
<h2>Reason 6: you can’t hear yourself</h2>
<p>With loud music in your headphones you can lose your own voice and drift. <b>Fix:</b> turn the music down, or lift one headphone slightly off one ear. Hearing yourself clearly is half of singing in tune.</p>
<h2>Reason 7: nerves and tension</h2>
<p>A tight jaw, raised shoulders or a stiff neck all pull the voice off. <b>Fix:</b> a short <a href="/guides/how-to-warm-up-your-voice">warm-up</a>, a slow breath out before you start, and a loose jaw.</p>
<h2>How to practise it</h2>
<ol>
<li>Sing a song once and look at your results. Which lines are mostly blue or orange?</li>
<li>Loop the worst line, slow it to 0.75×, and sing it five times.</li>
<li>Watch only the long notes first: get those steady, then the quick ones.</li>
<li>Sing the whole song again and compare scores.</li>
</ol>
<p>Small, specific fixes beat “trying harder” every time.</p>
${tryIt('See your pitch on a song')}`,
  },
  {
    path: '/guides/sargam-sa-re-ga-ma',
    kind: 'guide',
    title: 'Sa Re Ga Ma: sargam for beginners',
    seoTitle: 'Sa Re Ga Ma Pa Dha Ni: sargam for beginners, explained simply | Lemody',
    description: 'What sargam is, the seven swaras, how Sa Re Ga Ma maps to Do Re Mi and C D E, komal and tivra notes, and simple sargam exercises to sing in tune.',
    html: `
<p class="lead">Sargam is the Indian way of naming notes: Sa, Re, Ga, Ma, Pa, Dha, Ni. It’s the first thing every student of Indian music learns, and one of the best ways to train your ear.</p>
<h2>The seven swaras</h2>
<p>Each note is called a <i>swara</i>. Their short names are:</p>
<ul>
<li><b>Sa</b> (Shadja): the home note. Everything is measured from here.</li>
<li><b>Re</b> (Rishabh)</li>
<li><b>Ga</b> (Gandhar)</li>
<li><b>Ma</b> (Madhyam)</li>
<li><b>Pa</b> (Pancham): with Sa, the most stable note.</li>
<li><b>Dha</b> (Dhaivat)</li>
<li><b>Ni</b> (Nishad)</li>
</ul>
<p>After Ni comes Sa again, one octave higher, written <i>Sa’</i> (or taar Sa).</p>
<h2>Sa is wherever you want it</h2>
<p>Unlike a piano’s C, Sa isn’t a fixed pitch. You choose it to suit your voice, and every other note follows from it. That’s why a deep voice and a high voice can sing the same sargam comfortably. Lemody’s singing course does this for you: sing an easy “aah” and it picks a Sa that fits your voice.</p>
<h2>Sargam, Do Re Mi and C D E</h2>
<p>If Sa is C, the major scale lines up like this:</p>
<ul>
<li>Sa = Do = C</li>
<li>Re = Re = D</li>
<li>Ga = Mi = E</li>
<li>Ma = Fa = F</li>
<li>Pa = Sol = G</li>
<li>Dha = La = A</li>
<li>Ni = Ti = B</li>
</ul>
<p>The names differ but the pattern of steps is the same. This scale is called Bilawal thaat in Hindustani music.</p>
<h2>Komal and tivra notes</h2>
<p>Some swaras have a second form. <b>Komal</b> (soft) Re, Ga, Dha and Ni are one semitone lower. <b>Tivra</b> (sharp) Ma is one semitone higher. Sa and Pa never change. With these you get all twelve notes, the same twelve as the piano keys in one octave. Ragas are built by choosing which forms to use.</p>
<h2>Simple sargam exercises</h2>
<ol>
<li><b>Aaroh and avroh.</b> Sing up: Sa Re Ga Ma Pa Dha Ni Sa’. Then down: Sa’ Ni Dha Pa Ma Ga Re Sa. Slowly, holding each note for two beats.</li>
<li><b>Pairs.</b> Sa Re, Re Ga, Ga Ma, Ma Pa … then back down. This trains small steps.</li>
<li><b>Jumps to Pa.</b> Sa Pa, Sa Pa, Sa Pa. Pa is the easiest jump to hear, so it’s a great anchor.</li>
<li><b>Hold Sa.</b> Hold your Sa for ten seconds, perfectly level. It sounds simple; it’s the hardest one to do well.</li>
</ol>
<h2>Why sargam helps with songs</h2>
<p>Once you can feel where Sa is, every melody becomes a pattern of steps from home. You start to hear that a film song’s chorus “goes up to Pa” or “lands on Ga”, and you can pitch it before you sing it. That’s what good intonation is.</p>
<p>Practise it with the free <a href="/learn-to-sing">singing course</a>: it writes the notes in sargam, Do Re Mi, C D E or numbers, and shows you whether you’re high or low on every note.</p>
${tryIt('Start the singing course', '/practice')}`,
  },
  {
    path: '/guides/how-to-sing-bollywood-songs',
    kind: 'guide',
    title: 'How to sing Bollywood songs: style tips',
    seoTitle: 'How to sing Bollywood songs: meend, murki and style tips | Lemody',
    description: 'What makes Hindi film songs feel different to sing: meend, murki, harkat, pronunciation and emotion. Practical tips to sing Bollywood songs well.',
    html: `
<p class="lead">Bollywood songs borrow from Indian classical music, folk, ghazal, qawwali and Western pop, often in the same song. Singing them well means learning a few ornaments that Western pop doesn’t use.</p>
<h2>Meend: the glide</h2>
<p>A <i>meend</i> is a smooth glide from one note to another, without a break. Where a pop singer steps from note to note, a Hindi film singer often slides, especially at the end of a line. On a pitch graph a meend shows as a curve joining two notes. Practise by singing Sa and gliding slowly up to Pa and back, keeping the sound even the whole way.</p>
<h2>Murki and harkat: small turns</h2>
<p>A <i>murki</i> is a quick little turn of two to four notes around the main note, like a sparkle on a word. <i>Harkat</i> is a general word for these small movements. They’re fast and light; if they sound heavy, slow them down until each note is clear, then speed up. Songs by Lata Mangeshkar, Shreya Ghoshal and Sonu Nigam are full of them.</p>
<h2>Gamak and andolan</h2>
<p><i>Gamak</i> is a heavier shake between notes, and <i>andolan</i> a slow sway on one note. You hear them more in classical-style songs. Beginners can skip these at first; get the main melody steady before adding ornaments.</p>
<h2>Pronunciation carries the feeling</h2>
<p>Hindi and Urdu lyrics are sung, not just pronounced. A few things make a big difference:</p>
<ul>
<li>Don’t swallow the ends of words; the last vowel is often held.</li>
<li>Learn the difference between soft and hard sounds (<i>t</i> and <i>ṭ</i>, <i>d</i> and <i>ḍ</i>).</li>
<li>Urdu words like <i>zindagi</i>, <i>khwaab</i> and <i>ishq</i> have sounds that change the feel of a line.</li>
<li>Read the lyrics aloud slowly before you sing them.</li>
</ul>
<p>If the original script is hard to read, Lemody can show the lyrics in English letters (Hinglish) or in Hindi script.</p>
<h2>Match the singer’s style, then find yours</h2>
<p>An Arijit Singh ballad sits low and soft; a Sunidhi Chauhan dance number is bright and loud; Kishore Kumar’s songs are playful and full of character. First copy the original closely, including where the singer breathes and softens. Once it sits right, let your own voice come through.</p>
<h2>Choose songs that fit your range</h2>
<p>Many duets have a male line that sits low and a female line that sits high. Each song’s page on Lemody shows its vocal range and level, so you can pick ones that suit you. For a first song, try one rated easy or fairly easy, and sing it an octave lower if the chorus strains.</p>
<h2>Practise in sections</h2>
<ol>
<li>Learn the mukhda (the opening and refrain) first. It returns several times.</li>
<li>Then each antara (verse) on its own.</li>
<li>Loop the lines with ornaments slowly, at 0.75×.</li>
<li>Sing the whole song, and compare your line with the singer’s on the graph.</li>
</ol>
<p>Browse <a href="/karaoke/hindi">Hindi karaoke songs</a> or read general <a href="/guides/karaoke-tips">karaoke tips</a>.</p>
${tryIt('Sing a Hindi song')}`,
  },
  {
    path: '/guides/how-to-hold-a-long-note',
    kind: 'guide',
    title: 'How to hold a long note steadily',
    seoTitle: 'How to hold a long note when singing (without wobbling) | Lemody',
    description: 'Why long notes wobble, sag or crack, and how to hold them steady: breath, vowel shape, volume and practice drills you can check on a pitch graph.',
    html: `
<p class="lead">The long note at the end of a chorus is the moment everyone remembers. It’s also where most singers wobble, sag or run out of air. Here’s how to hold it.</p>
<h2>What goes wrong</h2>
<ul>
<li><b>It sags:</b> the note starts right and slowly drops flat. That’s air running out.</li>
<li><b>It wobbles:</b> the pitch shakes unevenly. That’s uneven air or tension.</li>
<li><b>It cracks or thins:</b> the note is near the top of your range, or you’re squeezing.</li>
<li><b>It ends early:</b> you didn’t plan the breath before it.</li>
</ul>
<p>On a pitch graph a good long note is a flat, level line. A sagging one tilts down; a wobbly one zig-zags.</p>
<h2>1. Plan the breath before it</h2>
<p>Find the long note in the song and take a full, low breath just before it, even if that means a quicker breath earlier. Every song page on Lemody lists the song’s longest held note and when it comes, so you know where to prepare.</p>
<h2>2. Choose an open vowel</h2>
<p>Long notes are held on vowels, not consonants. Open vowels like “aa” and “oh” are easiest to sustain. If the word ends in a consonant, hold the vowel and add the consonant only at the very end: “ghar” becomes “ghaaaaa-r”.</p>
<h2>3. Don’t start too loud</h2>
<p>If you hit the note at full volume, there’s nowhere to go and you burn your air fast. Start at a medium level. You can grow the note slightly in the middle, which sounds expressive and uses air evenly.</p>
<h2>4. Keep the support on</h2>
<p>Keep the width around your waist as the note goes on. The urge is to collapse as the air runs low; resisting it keeps the pitch up. See <a href="/guides/breathing-for-singing">breathing for singing</a>.</p>
<h2>5. Vibrato comes later</h2>
<p>A natural vibrato is an even, gentle wave in pitch. It appears by itself when the voice is relaxed and supported. Don’t force a shake; aim for a straight, steady note first.</p>
<h2>Drills</h2>
<ol>
<li><b>Timed holds.</b> Hold a comfortable note on “aa” and time it. Stop as soon as it wavers. Aim for 15 seconds, then 20.</li>
<li><b>Swell.</b> Hold a note soft, grow to medium, back to soft, without the pitch moving.</li>
<li><b>Song note only.</b> Loop just the line with the long note. Watch the graph: is your line flat and level?</li>
<li><b>Lower first.</b> If the long note is high, practise it lower first (an octave down if you need) until it’s steady, then go back up.</li>
</ol>
<p>Lemody’s stability score measures exactly this: how steadily you hold your notes.</p>
${tryIt('Practise a long note')}`,
  },
  {
    path: '/guides/choose-the-right-key',
    kind: 'guide',
    title: 'How to choose the right key for your voice',
    seoTitle: 'How to choose the right key to sing a song in (transpose) | Lemody',
    description: 'How to find the best key for a song: check the highest and lowest notes against your range, what semitones mean, and how to transpose a song to suit you.',
    html: `
<p class="lead">If a song feels too high or too low, it isn’t your voice that’s wrong; it’s the key. Changing the key is the single biggest thing you can do to sound better on a song.</p>
<h2>What “key” and “transpose” mean</h2>
<p>A song’s key is the home note its melody is built around. Transposing moves every note up or down by the same amount, so the tune stays the same but sits higher or lower. The step size is a <b>semitone</b>: the distance between two neighbouring piano keys. Twelve semitones make an octave.</p>
<h2>Step 1: know your comfortable range</h2>
<p>Your comfortable range is the stretch of notes you can sing easily and clearly, without strain or breathiness. It’s smaller than your full range. Most untrained voices have about an octave and a half of comfortable notes. If you don’t know yours, read <a href="/guides/find-your-vocal-range">how to find your vocal range</a>.</p>
<h2>Step 2: compare it with the song</h2>
<p>Every song on Lemody has a page with its vocal range: the lowest and highest notes of the melody, the top note and where it comes. Compare those with your comfortable range:</p>
<ul>
<li><b>The top note is above your range:</b> lower the key by that many semitones.</li>
<li><b>The lowest notes rumble or vanish:</b> raise the key.</li>
<li><b>The song’s range is wider than yours:</b> pick the key that keeps the high notes comfortable; low notes are easier to fake than high ones.</li>
</ul>
<h2>Step 3: try it and listen</h2>
<p>Hum the chorus a couple of semitones lower than you hear it, then three. With an instrument or a karaoke player that can change key, set it there. The right key is the one where the highest line feels easy and the song still has energy. Too low and it sounds dull; too high and it sounds strained. Lemody plays songs in their original key, so there an octave lower or higher is the shift that stays in tune with the music.</p>
<h2>Men singing female songs, and the other way round</h2>
<p>Men and women usually sing about five to seven semitones apart, and often a full octave. A man singing a song recorded by a woman can sing it an octave lower (the same notes, just lower), or move the key down about five semitones so it sits in the middle of his voice. The same works the other way round. In Lemody’s default melody-shape scoring, singing an octave lower counts as correct.</p>
<h2>Common mistakes</h2>
<ul>
<li>Choosing the key from the verse. Always test the highest part, usually the chorus or the bridge.</li>
<li>Changing it by one semitone and giving up. Sometimes three or four is right.</li>
<li>Thinking a lower key is “cheating”. Professional singers change keys constantly, live and on record.</li>
</ul>
<p>Once the key is right, see <a href="/guides/how-to-sing-high-notes">how to sing high notes</a> for the few that are still a stretch.</p>
${tryIt('Find your key on a song')}`,
  },
  {
    path: '/guides/singing-at-home-setup',
    kind: 'guide',
    title: 'Singing at home: headphones, mic and room',
    seoTitle: 'Singing practice at home: headphones, microphone and room setup | Lemody',
    description: 'How to set up for singing practice at home: why headphones matter, wired vs Bluetooth latency, phone or laptop mic, and making a quiet room sound good.',
    html: `
<p class="lead">You don’t need a studio to practise singing, but a few minutes of setup makes your practice far more useful and your scores far more honest.</p>
<h2>Use headphones</h2>
<p>When music plays through a speaker, your microphone hears it too. A pitch checker then can’t tell your voice from the original singer’s, and your results get mixed up. With headphones, the mic hears only you. Any headphones work; earphones that came with a phone are fine.</p>
<h2>Wired or Bluetooth?</h2>
<p>Wired headphones are best: the sound reaches your ears almost instantly. Bluetooth headphones add a delay, often 150 to 300 milliseconds, so you hear the music slightly late and sing slightly late. Lemody can correct for it: run the latency calibration once (Settings → sound → calibrate) with the headphones you’ll sing with, and your line lines up again.</p>
<h2>One ear off</h2>
<p>Some singers find it hard to hear themselves with both ears covered. Lift one side of the headphones slightly, or turn the music down a little. If you can hear your own voice clearly, you’ll sing more in tune.</p>
<h2>The microphone</h2>
<ul>
<li><b>Phone:</b> the built-in mic is good enough for practice. Hold it about a hand’s width from your mouth, or prop it up at face height.</li>
<li><b>Laptop:</b> the mic is usually above the screen. Sit facing it, not off to one side.</li>
<li><b>USB or headset mic:</b> better still, and it stays the same distance from your mouth.</li>
</ul>
<p>Don’t sing straight into the mic from very close, especially on loud notes; it distorts. If Lemody warns that you’re too loud, step back a little.</p>
<h2>The room</h2>
<p>Soft rooms are better than echoey ones. A bedroom with curtains, a bed and clothes beats a tiled bathroom or an empty hall. Turn off fans and air conditioners while you sing if you can, and close the window on a busy street: steady background noise gets picked up with your voice and can pull your score down.</p>
<h2>Posture</h2>
<p>Stand if you can. If you sit, sit at the front of the chair with your back straight and feet flat. Keep the screen at eye level so you’re not looking down, which squashes your throat.</p>
<h2>A quick checklist</h2>
<ol>
<li>Headphones on, calibrated if Bluetooth.</li>
<li>Mic at a steady distance, facing you.</li>
<li>Quiet, soft room; fan off.</li>
<li>Water nearby.</li>
<li>A <a href="/guides/how-to-warm-up-your-voice">five-minute warm-up</a> first.</li>
</ol>
<p>Then follow the <a href="/guides/daily-vocal-practice-routine">daily practice routine</a>.</p>
${tryIt('Set up and sing')}`,
  },
]
