// The look and the small script of the plain pages (scripts/seo-pages.mjs), written once to
// /assets/pages-<hash>.css and .js and shared by all of them, so each page stays light.

export const css = (font) => `${font}
:root{--bg:#111415;--card:#171b1c;--card-2:#1f2425;--text:#e2f1f3;--sub:#8a9b9f;--line:#262c2d;--main:#5fd6c9;--main-2:#5aa9e8;color-scheme:dark}
*{box-sizing:border-box}
html{scroll-padding-top:24px;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.65 "Geist Sans",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:1104px;margin:0 auto;padding:18px 16px 48px}
@media(min-width:640px){.wrap{padding:22px 40px 56px}}
header{display:flex;align-items:center;gap:6px 26px;margin-bottom:24px}
@media(min-width:640px){header{margin-bottom:40px}}
.logo{display:flex;align-items:center;gap:10px;color:var(--text);text-decoration:none;font-weight:600;font-size:20px;letter-spacing:-.02em}
.logo svg{width:34px;height:17px}
nav a{color:var(--sub);text-decoration:none;font-size:14px}
header nav{display:flex;flex:1;align-items:center;gap:20px;white-space:nowrap}
header nav .open{margin-left:auto;color:var(--text);background:var(--card-2);border-radius:999px;padding:6px 16px;font-weight:500}
header nav .open:hover{background:var(--line)}
@media(max-width:700px){header nav{gap:16px;justify-content:flex-end}header nav a.w{display:none}header nav .open{margin-left:0;padding:6px 14px}}
@media(max-width:480px){header{gap:12px}header nav{gap:14px}.logo{gap:8px}.logo svg{width:28px}}
@media(max-width:380px){header nav a{font-size:13px}.logo svg{display:none}}
nav a:hover,a:hover{color:var(--text)}
a{color:var(--text);text-decoration-color:color-mix(in srgb,var(--main) 60%,transparent);text-underline-offset:3px}
h1{font-size:clamp(27px,5vw,38px);line-height:1.1;letter-spacing:-.035em;font-weight:600;margin:0 0 14px;overflow-wrap:anywhere}
h2{font-size:19px;line-height:1.3;margin:36px 0 10px;letter-spacing:-.02em;font-weight:600}
p,li{color:#b4c2c5}
p{margin:0 0 14px}
li{margin:6px 0}
b{color:var(--text);font-weight:600}
main>p,main>ol,main>ul:not([class]),main>.faq,main>.card,main>.short{max-width:44rem}
.lead{color:var(--text);font-size:17px;opacity:.92}
.updated{color:var(--sub);font-size:13px}
.by{color:var(--sub);margin:0 0 18px}
.by a{color:var(--text);text-decoration:none}.by a:hover{text-decoration:underline}
.cta,.button{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:linear-gradient(90deg,var(--main),var(--main-2));color:#0b1213;text-decoration:none;font-weight:600;font-size:15px;line-height:1.3;padding:13px 28px;border-radius:999px;margin:6px 0 4px}
.cta:hover,.button:hover{color:#0b1213;opacity:.9}
.note{color:var(--sub);font-size:13.5px}.cta+.note{margin-top:10px}
.short{width:100%;max-width:300px;aspect-ratio:9/16;margin:12px 0;border-radius:14px;overflow:hidden;background:#000}
.short iframe{width:100%;height:100%;border:0;display:block}
.card,.panel{background:var(--card);border-radius:16px;padding:18px 20px;margin:20px 0}
.card-title{font-weight:600}
.faq{margin:12px 0 24px;border-radius:16px;background:var(--card)}
details{padding:0 18px}details+details{border-top:1px solid var(--line)}
summary{cursor:pointer;font-weight:500;line-height:1.45;padding:13px 28px 13px 0;list-style:none;position:relative}
summary::after{content:"+";position:absolute;right:2px;top:50%;transform:translateY(-50%);color:var(--sub);font-size:18px;font-weight:400}
details[open] summary::after{transform:translateY(-50%) rotate(45deg);color:var(--main)}
summary::-webkit-details-marker{display:none}
details p{margin:0 0 14px;font-size:15px}
/* lists of songs: cover, name, singer, sing */
ul.songs,ul.guide-list{list-style:none;padding:0;margin:0}
@media(min-width:760px){main>ul.songs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:36px}}
ul.songs li{display:grid;grid-template-columns:44px minmax(0,1fr) auto;align-items:center;column-gap:12px;padding:6px 0;margin:0;line-height:1.35}
ul.songs .cv{grid-row:1/span 2;grid-column:1;width:44px;height:44px;border-radius:9px;background:var(--card-2);overflow:hidden}
.cv img{width:100%;height:100%;object-fit:cover;display:block}
ul.songs li a,.guide-list a{text-decoration:none}
ul.songs li>a:not(.sing){grid-column:2;font-size:15px;font-weight:500;align-self:end;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
ul.songs li>a:nth-last-child(2):not(.sing){align-self:center;grid-row:1/span 2}
ul.songs li span{grid-column:2;grid-row:2;align-self:start;color:var(--sub);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
ul.songs li a.sing{grid-column:3;grid-row:1/span 2}
a.sing{background:var(--card-2);color:var(--text);font-weight:500;font-size:13px;line-height:1;padding:9px 15px;border-radius:999px;text-decoration:none;white-space:nowrap}
a.sing:hover{background:var(--line)}
a.sing.ask{background:none;color:var(--sub);box-shadow:inset 0 0 0 1px var(--line)}
table.cmp td.go{text-align:right;padding-right:0;white-space:nowrap}
.guide-list{display:grid;gap:12px}
@media(min-width:640px){.guide-list{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}}
@media(min-width:1000px){main>.guide-list{grid-template-columns:repeat(3,minmax(0,1fr))}}
.guide-list li{position:relative;padding:18px 20px;margin:0;border-radius:16px;background:var(--card)}
.guide-list li:hover{background:var(--card-2)}
.guide-list a{font-weight:600;line-height:1.35}.guide-list a::after{content:"";position:absolute;inset:0}
.guide-list span{display:block;color:var(--sub);font-size:14px;line-height:1.5;margin-top:4px}
.tags{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}
.tags a,.tags b{padding:5px 14px;border-radius:999px;text-decoration:none;font-size:14px;font-weight:400;background:var(--card);color:var(--text)}
.tags a:hover{background:var(--card-2)}.tags b{background:var(--text);color:var(--bg);font-weight:500}
footer{margin-top:56px;padding-top:20px;border-top:1px solid var(--line);color:var(--sub);font-size:13px;line-height:2.1}
footer a{color:var(--sub);margin-right:16px;text-decoration:none;display:inline-block}
[hidden]{display:none!important}
.pager{display:flex;justify-content:center;align-items:center;gap:4px;margin:14px 0 4px;font-size:13px}
.pager button{min-width:34px;height:34px;padding:0 6px;border:0;border-radius:999px;background:none;color:var(--sub);font:inherit;cursor:pointer}
.pager button:hover{color:var(--text)}
.pager button[aria-current]{background:var(--text);color:var(--bg);font-weight:600}
.pager button:disabled{opacity:.3;cursor:default}
.pager span{width:24px;text-align:center;color:var(--sub)}
table.facts{width:100%;border-collapse:collapse;margin:8px 0 4px;font-size:15px}
table.facts th,table.facts td{text-align:left;padding:10px 0;border-bottom:1px solid var(--line);vertical-align:top;line-height:1.45}
table.facts tr:last-child>*{border-bottom:0}
table.facts th{color:var(--sub);font-weight:400;width:40%;padding-right:12px}
table.facts td{color:var(--text);overflow-wrap:anywhere}
table.cmp{width:100%;border-collapse:collapse;font-size:14.5px;margin:8px 0}
table.cmp th,table.cmp td{text-align:left;padding:9px 8px 9px 0;border-bottom:1px solid var(--line)}
table.cmp th{color:var(--sub);font-weight:400;font-size:13px}
table.cmp td{color:#b4c2c5}
table.cmp td:not(:first-child){white-space:nowrap}
table.cmp td:first-child{overflow-wrap:anywhere}
@media(max-width:520px){table.cmp{font-size:13.5px}table.cmp th:last-child,table.cmp td:last-child{padding-right:0}table.cmp.s th:nth-child(4),table.cmp.s td:nth-child(4){display:none}}
table.cmp a{text-decoration:none;font-weight:500}
.lvl{display:inline-block;min-width:1.7em;text-align:center;background:var(--card-2);color:var(--text);border-radius:999px;padding:1px 7px;font-size:13px}
/* a song's page */
.hero{display:grid;gap:18px;margin-bottom:22px}
.hero h1{margin:0}.hero h1 small{display:block;font-size:.5em;font-weight:500;letter-spacing:-.01em;color:var(--sub);margin-top:7px}
.hero h1.long{font-size:23px;line-height:1.2}.hero h1.long small{font-size:15px}
.hero .by{margin:9px 0 0;font-size:16px}
.hero .cta{margin:20px 0 0}
.hero .note{margin:12px 0 0;max-width:30rem;line-height:1.55}
.vid{position:relative;aspect-ratio:16/9;border-radius:18px;overflow:hidden;background:var(--card-2);width:100%}
.vid img,.vid iframe{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border:0;display:block}
.vid button{position:absolute;inset:0;width:100%;border:0;background:linear-gradient(0deg,rgba(0,0,0,.38),transparent 55%);cursor:pointer;padding:0}
.vid button svg{position:absolute;left:14px;bottom:14px;width:46px;height:46px}
@media(min-width:760px){.hero h1.long{font-size:30px}}
@media(max-width:759px){.hero .cta{width:100%}.vid button svg{width:40px;height:40px}}
@media(min-width:760px){.hero{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:40px;align-items:center;margin-bottom:30px}.hero .vid{order:2}.hero h1{font-size:clamp(32px,4.2vw,46px)}}
.tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:0 0 12px}
@media(min-width:760px){.tiles{grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-bottom:16px}}
.tile{background:var(--card);border-radius:16px;padding:13px 16px 14px;min-width:0}
.tile span{display:block;color:var(--sub);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tile strong{display:block;font-size:22px;font-weight:600;letter-spacing:-.025em;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dots{display:flex;gap:4px;margin:7px 0 0}.dots i{flex:1;height:4px;border-radius:4px;background:var(--line);max-width:26px}.dots i.on{background:var(--main)}
.keys{position:relative;height:4px;border-radius:4px;background:var(--line);margin-top:7px}.keys i{position:absolute;top:0;bottom:0;border-radius:4px;background:var(--main)}
.map{margin:0 0 8px}.map h2{margin:0 0 14px;font-size:16px}
.map .plot{position:relative;padding-left:34px}
.map svg{display:block;width:100%;height:132px}
@media(min-width:760px){.map svg{height:180px}}
.map .y{position:absolute;left:0;font-size:12px;line-height:1;color:var(--sub)}
.map .x{display:flex;justify-content:space-between;padding-left:34px;margin-top:8px;font-size:12px;line-height:1;color:var(--sub);font-variant-numeric:tabular-nums}
.map .key{display:flex;flex-wrap:wrap;gap:4px 20px;margin:14px 0 0;font-size:13px;color:var(--sub);line-height:1.5}
.map .key b{font-weight:500}.map .key i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:7px;vertical-align:-1px}
.cols{display:block}
@media(min-width:960px){.cols{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:56px;align-items:start}.cols.read{grid-template-columns:minmax(0,42rem) 14rem;justify-content:space-between}.cols>aside>.stick{position:sticky;top:24px}}
.cols>aside h2{font-size:16px}
@media(max-width:959px){.cols.read>aside{display:none}}
.toc a{display:block;color:var(--sub);text-decoration:none;font-size:14px;line-height:1.4;padding:5px 0}.toc a:hover{color:var(--text)}
#q{width:100%;max-width:26rem;padding:12px 18px;border-radius:999px;border:0;background:var(--card-2);color:var(--text);font:inherit;outline-offset:2px}
#ck{position:fixed;z-index:50;left:50%;bottom:12px;transform:translateX(-50%);width:calc(100% - 32px);max-width:440px;display:flex;align-items:center;gap:12px;background:var(--card-2);border-radius:999px;padding:6px 6px 6px 16px;font-size:12px;color:var(--sub);box-shadow:0 8px 30px rgba(0,0,0,.4)}
#ck span{flex:1}#ck a{color:var(--sub)}
#ck button{border:0;border-radius:999px;background:var(--text);color:var(--bg);font:600 12px inherit;padding:7px 15px;cursor:pointer}
`

export const js = String.raw`
/* covers: each row names its video; the picture is fetched when the row is near the screen */
document.querySelectorAll('ul.songs li[data-y]').forEach(function(li){var s=document.createElement('i'),m=document.createElement('img');s.className='cv';m.loading='lazy';m.decoding='async';m.alt='';m.referrerPolicy='no-referrer';m.onload=function(){if(m.naturalWidth<=120)m.remove()};m.onerror=function(){m.remove()};m.src='https://i.ytimg.com/vi/'+li.dataset.y+'/mqdefault.jpg';s.append(m);li.prepend(s)});
/* the song's video: loads only when you press play */
document.querySelectorAll('.vid button').forEach(function(b){b.onclick=function(){var v=b.parentNode,f=document.createElement('iframe');f.src='https://www.youtube-nocookie.com/embed/'+v.dataset.y+'?autoplay=1&playsinline=1&rel=0';f.allow='autoplay; encrypted-media; picture-in-picture';f.allowFullscreen=true;f.referrerPolicy='strict-origin-when-cross-origin';f.title=b.getAttribute('aria-label');v.textContent='';v.append(f)}});
/* long lists: 24 at a time (every link stays in the page for search engines) */
(function(){var N=24;document.querySelectorAll('ul.songs,ul.guide-list,table.cmp').forEach(function(ul){var li=[].slice.call(ul.tagName==='TABLE'?ul.rows:ul.children);if(ul.tagName==='TABLE')li.shift();if(li.length<=N)return;var pages=Math.ceil(li.length/N),at=0,nav=document.createElement('nav');nav.className='pager';nav.setAttribute('aria-label','pages');ul.after(nav);
function list(){var keep=[0,pages-1,at-1,at,at+1].filter(function(p,i,a){return p>=0&&p<pages&&a.indexOf(p)===i}).sort(function(a,b){return a-b}),out=[];keep.forEach(function(p,i){if(i&&p-keep[i-1]>1)out.push(-1);out.push(p)});return out}
function btn(label,p,cur,dis,aria){var b=document.createElement('button');b.type='button';b.textContent=label;if(aria)b.setAttribute('aria-label',aria);if(cur)b.setAttribute('aria-current','page');b.disabled=!!dis;b.onclick=function(){go(p,true)};return b}
function go(p,scroll){at=p;li.forEach(function(l,i){l.hidden=i<at*N||i>=(at+1)*N});nav.textContent='';nav.append(btn('‹',at-1,0,at===0,'previous page'));list().forEach(function(q){if(q<0){var s=document.createElement('span');s.textContent='…';nav.append(s)}else nav.append(btn(String(q+1),q,q===at))});nav.append(btn('›',at+1,0,at===pages-1,'next page'));if(scroll&&ul.getBoundingClientRect().top<0)ul.scrollIntoView({block:'start'})}
go(0);ul.show=function(on){nav.hidden=!on;if(on)go(0)}})})();
/* the BPM table's search */
(function(){var q=document.getElementById('q'),t=document.getElementById('bpm');if(!q||!t)return;var r=[].slice.call(t.querySelectorAll('tr')).slice(1);q.oninput=function(){var v=q.value.toLowerCase().trim(),n=0;if(t.show)t.show(!v);if(v)r.forEach(function(x){x.hidden=x.textContent.toLowerCase().indexOf(v)<0||++n>60})}})();
/* the cookie note, once */
try{var k='lemo.cookieNote',c=document.getElementById('ck');if(!localStorage.getItem(k)){c.hidden=false;localStorage.setItem(k,'seen');c.querySelector('button').onclick=function(){try{localStorage.setItem(k,'1')}catch(e){}c.hidden=true}}}catch(e){}
`
