"""Telling crawlers and automated clients from people.

A visit is classified from its user agent and IP address:

- verified_bot — the user agent names a crawler AND the address proves it: inside the
  operator's published IP ranges (Google, Bing, Apple, OpenAI, Perplexity), or its reverse
  DNS name is the operator's and that name resolves back to the same address (forward-
  confirmed reverse DNS: Google, Bing, Apple, Yandex, Baidu, Meta …), or for Meta, it
  comes from Meta's own network (AS32934).
- spoofed_bot  — names a crawler that can be verified, but the address isn't theirs.
- declared_bot — says it's a bot / tool (AhrefsBot, curl, HeadlessChrome …) with no way
  to check it, or while its DNS check is still running (verify = "pending").
- human        — no bot signature.

The network is described separately and never makes anything a bot by itself: "hosting"
(a cloud / data-centre network — VPNs and some proxies live there too), "relay" (iCloud
Private Relay / Cloudflare WARP / similar: real people, shared exits) or "isp".
"""

from __future__ import annotations

import ipaddress
import json
import re
import socket
import threading
import time
import urllib.request
from bisect import bisect_right
from concurrent.futures import ThreadPoolExecutor

from .config import CONFIG

# ---- who the crawlers are --------------------------------------------------------------------

# (pattern, name, operator). The first match wins, so the specific ones come first.
SIGNATURES: list[tuple[re.Pattern, str, str]] = [(re.compile(p, re.I), n, o) for p, n, o in [
    (r"Google-InspectionTool", "Google-InspectionTool", "google"),
    (r"Googlebot-Image", "Googlebot-Image", "google"),
    (r"Googlebot-Video", "Googlebot-Video", "google"),
    (r"Googlebot-News", "Googlebot-News", "google"),
    (r"Googlebot", "Googlebot", "google"),
    (r"Storebot-Google", "Storebot-Google", "google"),
    (r"AdsBot-Google", "AdsBot-Google", "google"),
    (r"Mediapartners-Google", "AdSense crawler", "google"),
    (r"GoogleOther", "GoogleOther", "google"),
    (r"Google-Extended|Google-CloudVertexBot", "Google AI crawler", "google"),
    (r"FeedFetcher-Google|Google-Read-Aloud|Google-Site-Verification|GoogleProducer|APIs-Google|Google-Safety", "Google fetcher", "google"),
    (r"bingbot|BingPreview|msnbot|adidxbot", "Bingbot", "bing"),
    (r"facebookexternalhit|facebookcatalog|Facebot", "facebookexternalhit", "meta"),
    (r"meta-externalagent|meta-externalfetcher|meta-webindexer", "Meta crawler", "meta"),
    (r"WhatsApp/", "WhatsApp link preview", "meta"),
    (r"Applebot", "Applebot", "apple"),
    (r"GPTBot|OAI-SearchBot|ChatGPT-User", "OpenAI crawler", "openai"),
    (r"PerplexityBot|Perplexity-User", "Perplexity crawler", "perplexity"),
    (r"YandexBot|YandexImages|YandexMobileBot|YandexRenderResourcesBot|Yandex(?:Metrika|Accessibility)", "YandexBot", "yandex"),
    (r"Baiduspider", "Baiduspider", "baidu"),
    (r"DuckDuckBot|DuckAssistBot", "DuckDuckBot", "duckduckgo"),
    (r"ClaudeBot|Claude-User|Claude-SearchBot|anthropic-ai", "Anthropic crawler", "other"),
    (r"Amazonbot", "Amazonbot", "other"),
    (r"Bytespider|TikTokSpider", "Bytespider", "other"),
    (r"CCBot", "CCBot", "other"),
    (r"PetalBot", "PetalBot", "other"),
    (r"AhrefsBot|AhrefsSiteAudit", "AhrefsBot", "other"),
    (r"SemrushBot|SiteAuditBot", "SemrushBot", "other"),
    (r"MJ12bot", "MJ12bot", "other"),
    (r"DotBot", "DotBot", "other"),
    (r"DataForSeoBot|BLEXBot|serpstatbot|SeznamBot|Sogou|Exabot|Qwantify|coccocbot|MojeekBot", "SEO / search crawler", "other"),
    (r"Twitterbot", "Twitterbot", "other"),
    (r"LinkedInBot", "LinkedInBot", "other"),
    (r"Slackbot|Discordbot|TelegramBot|redditbot|Pinterestbot|SkypeUriPreview|Embedly|vkShare|Iframely", "Link preview", "other"),
    (r"UptimeRobot|Pingdom|StatusCake|Site24x7|BetterUptime|uptime-kuma|Better Stack", "Uptime monitor", "other"),
    (r"archive\.org_bot|ia_archiver", "Internet Archive", "other"),
    (r"HeadlessChrome|PhantomJS|Puppeteer|Playwright|Selenium|webdriver|Cypress", "Headless browser", "automation"),
    (r"^curl/|^Wget/|python-requests|python-urllib|aiohttp|httpx|Go-http-client|^Java/|okhttp|node-fetch|undici|axios|"
     r"libwww-perl|Scrapy|^Ruby|Apache-HttpClient|^PostmanRuntime|^insomnia|^Dart/|^Deno/", "HTTP library / script", "automation"),
    # anything else that says it is one (not phones named "Cubot")
    (r"(?<!cu)bot\b|crawler|spider|scraper|crawl|slurp|fetcher|scanner|^Mozilla/5\.0$|^$", "Other bot", "other"),
]]

OPERATORS = ("google", "bing", "meta", "apple", "openai", "perplexity", "yandex", "baidu", "duckduckgo", "other", "automation")

# reverse-DNS names each operator's crawlers have (checked forward again)
RDNS = {
    "google": ("googlebot.com", "google.com", "googleusercontent.com"),
    "bing": ("search.msn.com",),
    "apple": ("applebot.apple.com",),
    "yandex": ("yandex.ru", "yandex.net", "yandex.com"),
    "baidu": ("baidu.com", "baidu.jp"),
    "meta": ("fbsv.net", "facebook.com", "tfbnw.net"),
    "duckduckgo": ("duckduckgo.com",),
}
# published IP range lists ({"prefixes": [{"ipv4Prefix"|"ipv6Prefix": …}]})
RANGE_URLS = {
    "google": [
        "https://developers.google.com/static/search/apis/ipranges/googlebot.json",
        "https://developers.google.com/static/search/apis/ipranges/special-crawlers.json",
        "https://developers.google.com/static/search/apis/ipranges/user-triggered-fetchers.json",
        "https://developers.google.com/static/search/apis/ipranges/user-triggered-fetchers-google.json",
    ],
    "bing": ["https://www.bing.com/toolbox/bingbot.json"],
    "apple": ["https://search.developer.apple.com/applebot.json"],
    "openai": ["https://openai.com/gptbot.json", "https://openai.com/searchbot.json", "https://openai.com/chatgpt-user.json"],
    "perplexity": ["https://www.perplexity.com/perplexitybot.json", "https://www.perplexity.com/perplexity-user.json"],
}
META_ASN = 32934
VERIFIABLE = set(RDNS) | set(RANGE_URLS)


def match(ua: str) -> tuple[str, str] | None:
    """(name, operator) of the crawler / tool this user agent says it is, else None."""
    ua = (ua or "").strip()
    for pat, name, op in SIGNATURES:
        if pat.search(ua):
            return name, op
    return None


# ---- networks --------------------------------------------------------------------------------

# Clouds, hosting and data centres (well-known ASNs) …
HOSTING_ASNS = {
    16509, 14618, 8987,  # Amazon / AWS
    15169, 396982, 19527, 36492,  # Google, Google Cloud
    8075, 8068, 8069, 12076,  # Microsoft / Azure
    14061,  # DigitalOcean
    16276,  # OVH
    24940, 213230,  # Hetzner
    63949,  # Linode / Akamai cloud
    20473,  # Vultr (Choopa)
    31898,  # Oracle Cloud
    45102, 37963,  # Alibaba
    132203, 45090,  # Tencent
    51167,  # Contabo
    12876,  # Scaleway
    60781, 28753, 59253,  # Leaseweb
    9009,  # M247
    212238, 60068,  # Datacamp / CDN77
    40065, 36352, 8100, 46664, 62904,  # Cnservers, ColoCrossing, QuadraNet, VolumeDrive, Eonix
    47583, 22612, 26496, 398101,  # Hostinger, Namecheap, GoDaddy
    8560, 15395, 20738, 21499,  # IONOS
    197540, 211252, 50673, 49981,  # netcup, Delis, Serverius, WorldStream
    55286, 393406, 174, 3214,  # B2 Net, DigitalOcean (2), Cogent, xTom
    135377, 141995, 9370,  # UCloud, Contabo Asia, Sakura
    4785, 17882,  # xTom/others (APAC)
    32934,  # Meta (its own crawlers; people don't browse from it)
}
# … unless it's a privacy relay: real people share these exits
RELAY_ASNS = {
    36183,  # Akamai — iCloud Private Relay
    13335,  # Cloudflare — WARP, Private Relay
    54113,  # Fastly — iCloud Private Relay
}
HOSTING_WORDS = re.compile(
    r"hosting|host\b|server|cloud|data ?cent(er|re)|datacamp|colo(cation)?\b|vps|dedicated|digitalocean|ovh|hetzner|linode|vultr|"
    r"choopa|contabo|leaseweb|scaleway|amazon|aws|azure|oracle|alibaba|tencent|m247|psychz|quadranet|hostinger|ionos|"
    r"godaddy|namecheap|kamatera|upcloud|netcup|worldstream|serverius|frantech|buyvm|racknerd|hostwinds|interserver|"
    r"zenlayer|gcore|g-core|selectel|timeweb|aeza|stark industries|pq hosting|cdn77|datapacket|tzulo|clouvider",
    re.I,
)


def network_type(asn: int | None, org: str | None) -> str:
    if asn in RELAY_ASNS:
        return "relay"
    if asn in HOSTING_ASNS or (org and HOSTING_WORDS.search(org)):
        return "hosting"
    return "isp" if asn or org else "unknown"


# ---- published IP ranges ---------------------------------------------------------------------


class Ranges:
    """Sorted integer ranges per operator; contains(op, ip)."""

    def __init__(self, nets: dict[str, list[str]] | None = None):
        self.by: dict[str, tuple[list[int], list[int]]] = {}
        for op, cidrs in (nets or {}).items():
            spans = []
            for c in cidrs:
                try:
                    n = ipaddress.ip_network(c, strict=False)
                except ValueError:
                    continue
                off = 0 if n.version == 4 else 1 << 129  # keep v4 and v6 apart
                spans.append((int(n.network_address) + off, int(n.broadcast_address) + off))
            spans.sort()
            merged: list[list[int]] = []  # overlapping / nested ranges joined, so one bisect answers
            for a, b in spans:
                if merged and a <= merged[-1][1] + 1:
                    merged[-1][1] = max(merged[-1][1], b)
                else:
                    merged.append([a, b])
            self.by[op] = ([a for a, _ in merged], [b for _, b in merged])

    def contains(self, op: str, ip: str) -> bool:
        got = self.by.get(op)
        if not got:
            return False
        try:
            a = ipaddress.ip_address(ip)
        except ValueError:
            return False
        if a.version == 6 and a.ipv4_mapped:
            a = a.ipv4_mapped
        x = int(a) + (0 if a.version == 4 else 1 << 129)
        starts, ends = got
        i = bisect_right(starts, x) - 1
        return i >= 0 and ends[i] >= x

    def has(self, op: str) -> bool:
        return bool(self.by.get(op, ([], []))[0])


def parse_prefixes(doc: dict) -> list[str]:
    out = []
    for p in (doc or {}).get("prefixes", []) or []:
        if isinstance(p, dict):
            v = p.get("ipv4Prefix") or p.get("ipv6Prefix")
            if isinstance(v, str):
                out.append(v)
    return out


RANGES_FILE = CONFIG.data_dir / "analytics" / "crawler-ranges.json"
_ranges = {"at": 0.0, "r": Ranges(), "loading": False}
_rlock = threading.Lock()


def _fetch_ranges() -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for op, urls in RANGE_URLS.items():
        for u in urls:
            try:
                req = urllib.request.Request(u, headers={"User-Agent": "Lemody/1.0 (+https://lemodysounds.online)"})
                with urllib.request.urlopen(req, timeout=20) as r:
                    out.setdefault(op, []).extend(parse_prefixes(json.loads(r.read())))
            except Exception as e:
                print(f"crawler ranges: couldn't get {u}: {e}", flush=True)
    return out


def ranges() -> Ranges:
    """The published ranges: from the file (refreshed in the background once a day)."""
    with _rlock:
        if _ranges["at"] == 0.0 and RANGES_FILE.exists():
            try:
                saved = json.loads(RANGES_FILE.read_text())
                _ranges["r"], _ranges["at"] = Ranges(saved.get("nets")), float(saved.get("at") or 1.0)
            except Exception:
                pass
        stale = time.time() - _ranges["at"] > 86400
        if stale and not _ranges["loading"]:
            _ranges["loading"] = True
            threading.Thread(target=_reload, daemon=True, name="lemo-crawler-ranges").start()
        return _ranges["r"]


def _reload() -> None:
    try:
        nets = _fetch_ranges()
        with _rlock:
            old = json.loads(RANGES_FILE.read_text()).get("nets", {}) if RANGES_FILE.exists() else {}
            for op, cidrs in old.items():  # an operator whose list failed today keeps yesterday's
                nets.setdefault(op, cidrs)
            if nets:
                RANGES_FILE.parent.mkdir(parents=True, exist_ok=True)
                RANGES_FILE.write_text(json.dumps({"at": time.time(), "nets": nets}))
                _ranges["r"] = Ranges(nets)
            _ranges["at"] = time.time()
    finally:
        _ranges["loading"] = False


# ---- forward-confirmed reverse DNS -----------------------------------------------------------

_dns: dict[str, tuple[float, str | None]] = {}  # ip -> (when, hostname if confirmed) — memory only, 1 day
_dns_lock = threading.Lock()
_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="lemo-rdns")
_pending: set[str] = set()


def fcrdns(ip: str) -> str | None:
    """The address's reverse-DNS name, if that name resolves back to the address."""
    try:
        host = socket.gethostbyaddr(ip)[0].rstrip(".").lower()
        infos = socket.getaddrinfo(host, None)
    except (OSError, UnicodeError):
        return None
    want = ipaddress.ip_address(ip)
    for info in infos:
        try:
            if ipaddress.ip_address(info[4][0].split("%")[0]) == want:
                return host
        except ValueError:
            continue
    return None


def host_matches(host: str | None, suffixes: tuple[str, ...]) -> bool:
    return bool(host) and any(host == s or host.endswith("." + s) for s in suffixes)


def dns_result(ip: str) -> tuple[bool, str | None]:
    """(known, confirmed hostname) from the memory cache."""
    with _dns_lock:
        got = _dns.get(ip)
    if got and time.time() - got[0] < 86400:
        return True, got[1]
    return False, None


def dns_check_later(ip: str, done=None) -> None:
    """Look the address up in the background; done(hostname | None) afterwards."""
    with _dns_lock:
        if ip in _pending:
            return
        _pending.add(ip)

    def run():
        host = None
        try:
            host = fcrdns(ip)
        finally:
            with _dns_lock:
                _pending.discard(ip)
                if len(_dns) > 20000:
                    _dns.clear()
                _dns[ip] = (time.time(), host)
        if done:
            try:
                done(host)
            except Exception as e:
                print(f"rdns follow-up failed: {e}", flush=True)

    _pool.submit(run)


# ---- the verdict -----------------------------------------------------------------------------


def classify(ua: str, ip: str, asn: int | None = None, rng: Ranges | None = None, dns=dns_result) -> dict:
    """{"cls", "bot", "operator", "verify"} — verify: ranges | dns | asn | pending | failed | None.
    Never decides "bot" from the network alone."""
    m = match(ua)
    if not m:
        return {"cls": "human", "bot": None, "operator": None, "verify": None}
    name, op = m
    out = {"cls": "declared_bot", "bot": name, "operator": op, "verify": None}
    if op not in VERIFIABLE:
        return out
    rng = rng if rng is not None else ranges()
    if rng.contains(op, ip):
        return {**out, "cls": "verified_bot", "verify": "ranges"}
    if op == "meta" and asn == META_ASN:
        return {**out, "cls": "verified_bot", "verify": "asn"}
    if op in RDNS:
        known, host = dns(ip)
        if not known:
            return {**out, "verify": "pending"}
        if host_matches(host, RDNS[op]):
            return {**out, "cls": "verified_bot", "verify": "dns"}
    elif not rng.has(op):
        return out  # its list isn't loaded (yet): can't tell
    return {**out, "cls": "spoofed_bot", "verify": "failed"}


# ---- what kind of device / browser (from the user agent; nothing else kept of it) --------------


def device(ua: str, touch_points: int = 0) -> str:
    ua = ua or ""
    if re.search(r"iPad|Tablet|PlayBook|Silk|Kindle", ua) or (re.search(r"Android", ua) and not re.search(r"Mobile", ua)):
        return "tablet"
    if "Macintosh" in ua and touch_points > 1:  # iPadOS asks for desktop sites
        return "tablet"
    if re.search(r"Mobi|iPhone|iPod|Android|Windows Phone|Opera Mini", ua):
        return "mobile"
    return "desktop"


def os_name(ua: str) -> str:
    for pat, name in ((r"Android", "Android"), (r"iPhone|iPad|iPod", "iOS"), (r"Windows", "Windows"), (r"CrOS", "ChromeOS"),
                      (r"Macintosh|Mac OS X", "macOS"), (r"Linux", "Linux")):
        if re.search(pat, ua or ""):
            return name
    return "Other"


def browser(ua: str) -> str:
    for pat, name in ((r"FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Threads", "In-app (Meta)"), (r"Edg/|EdgA/|EdgiOS/", "Edge"),
                      (r"OPR/|Opera", "Opera"), (r"SamsungBrowser", "Samsung Internet"), (r"UCBrowser", "UC Browser"),
                      (r"YaBrowser", "Yandex"), (r"Firefox/|FxiOS/", "Firefox"), (r"CriOS/|Chrome/", "Chrome"),
                      (r"Safari/", "Safari")):
        if re.search(pat, ua or ""):
            return name
    return "Other"
