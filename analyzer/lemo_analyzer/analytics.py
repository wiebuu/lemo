"""Visitor analytics: who opens Lemody (people vs crawlers), from where, how long, how often.

Privacy:
- A visitor is a random id the browser keeps (localStorage), stored here only as a keyed
  hash. A browser that keeps no id (storage blocked, Do Not Track / Global Privacy
  Control) gets a hash of (address, browser, today's random salt): it can't be followed
  past the day, and the salt is deleted after two days.
- No IP address is stored. It's used while the request is handled — country and network
  (geoip.py), crawler checks (bots.py) — and kept only as that day-salted hash, to see
  how many visitors share an address.
- No names, emails or account ids; the user agent is reduced to device / OS / browser.
- Everything is deleted after RETENTION_DAYS.

An IP address is never a visitor: one address can be many people (mobile carriers in
India share addresses between thousands) and one person can have many addresses.

Days are India time, like the rest of Lemody's stats."""

from __future__ import annotations

import hashlib
import os
import queue
import re
import secrets
import threading
import time
from datetime import date, datetime, timedelta
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from . import bots, geoip, userdata
from .config import CONFIG

IST = ZoneInfo("Asia/Kolkata")
RETENTION_DAYS = 400
SESSION_IDLE = 30 * 60
MAX_RANGE_DAYS = 400

# flags on a session (people only; a flag never makes anything a bot)
HOSTING, WEBDRIVER, FAST, HEADLESS, NO_ID, RELAY = 1, 2, 4, 8, 16, 32
FLAG_NAMES = {HOSTING: "hosting / data-centre network", WEBDRIVER: "browser automation (navigator.webdriver)",
              FAST: "very fast paging (30+ pages in 2 min)", HEADLESS: "headless hints (no screen / languages)",
              NO_ID: "no stored id (storage blocked or DNT)", RELAY: "privacy relay (iCloud / WARP)"}
SUSPICIOUS = HOSTING | WEBDRIVER | FAST | HEADLESS  # "flagged" in reports; NO_ID and RELAY are informational

SCHEMA = """
CREATE TABLE IF NOT EXISTS lemo_visitors (
  vid       text PRIMARY KEY,
  first_day date NOT NULL,
  first_at  double precision NOT NULL,
  last_day  date NOT NULL
);
CREATE TABLE IF NOT EXISTS lemo_sessions (
  sid        text PRIMARY KEY,
  vid        text NOT NULL,
  vid_kind   text NOT NULL,
  day        date NOT NULL,
  started    double precision NOT NULL,
  last_at    double precision NOT NULL,
  pageviews  integer NOT NULL DEFAULT 0,
  entry_path text,
  source     text,
  ref_host   text,
  utm        text,
  country    text,
  asn        integer,
  org        text,
  net        text,
  device     text,
  os         text,
  browser    text,
  cls        text NOT NULL,
  bot        text,
  operator   text,
  verify     text,
  flags      integer NOT NULL DEFAULT 0,
  ip_day     text,
  via        text NOT NULL
);
CREATE INDEX IF NOT EXISTS lemo_sessions_day ON lemo_sessions (day);
CREATE INDEX IF NOT EXISTS lemo_sessions_vid ON lemo_sessions (vid);
CREATE TABLE IF NOT EXISTS lemo_pageviews (
  id   bigserial PRIMARY KEY,
  sid  text NOT NULL,
  day  date NOT NULL,
  at   double precision NOT NULL,
  path text NOT NULL
);
CREATE INDEX IF NOT EXISTS lemo_pageviews_day ON lemo_pageviews (day);
CREATE INDEX IF NOT EXISTS lemo_pageviews_sid ON lemo_pageviews (sid);
-- browsers whose visits are never counted (Lemody's owner and testers: they opted out)
CREATE TABLE IF NOT EXISTS lemo_excluded (
  vid  text PRIMARY KEY,
  at   double precision NOT NULL
);
CREATE TABLE IF NOT EXISTS lemo_salts (
  day  date PRIMARY KEY,
  salt text NOT NULL
);
"""

_ready = {"ok": False}
_lock = threading.Lock()


def _q(sql: str, args: tuple = (), one: bool = False):
    if not _ready["ok"]:
        with _lock:
            if not _ready["ok"]:
                userdata._q(SCHEMA)
                _ready["ok"] = True
    return userdata._q(sql, args, one=one)


def today(now: float | None = None) -> date:
    return datetime.fromtimestamp(now if now is not None else time.time(), IST).date()


# ---- hashing -------------------------------------------------------------------------------------

_secret: dict[str, bytes] = {}


def _key() -> bytes:
    """The key visitor ids are hashed with (env LEMO_ANALYTICS_SECRET, else a file made once)."""
    if "k" not in _secret:
        env = os.environ.get("LEMO_ANALYTICS_SECRET", "").strip()
        if env:
            _secret["k"] = env.encode()
        else:
            f = CONFIG.data_dir / "analytics" / "secret"
            if not f.exists():
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_text(secrets.token_hex(32))
                f.chmod(0o600)
            _secret["k"] = f.read_text().strip().encode()
    return _secret["k"]


def _h(*parts: str, n: int = 20) -> str:
    return hashlib.sha256(_key() + b"\x00" + "\x00".join(parts).encode()).hexdigest()[:n]


_salts: dict[date, str] = {}


def _salt(day: date) -> str:
    """Today's random salt (kept in the database for two days, so restarts agree)."""
    s = _salts.get(day)
    if s:
        return s
    _q("INSERT INTO lemo_salts (day, salt) VALUES (%s, %s) ON CONFLICT (day) DO NOTHING", (day, secrets.token_hex(16)))
    s = _q("SELECT salt FROM lemo_salts WHERE day = %s", (day,), one=True)["salt"]
    if len(_salts) > 4:
        _salts.clear()
    _salts[day] = s
    return s


def _ip_day(ip: str, day: date) -> str:
    return hashlib.sha256(f"{_salt(day)}|ip|{ip}".encode()).hexdigest()[:16]


# ---- where a visit came from --------------------------------------------------------------------

SEARCH = re.compile(r"(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.[a-z.]+|yahoo\.[a-z.]+|yandex\.[a-z.]+|"
                    r"baidu\.com|ecosia\.org|naver\.com|search\.brave\.com|qwant\.com|startpage\.com|seznam\.cz|sogou\.com)$")
SOCIAL = re.compile(r"(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|threads\.net|t\.co|twitter\.com|x\.com|youtube\.com|youtu\.be|"
                    r"reddit\.com|whatsapp\.com|wa\.me|linkedin\.com|lnkd\.in|pinterest\.[a-z.]+|t\.me|telegram\.org|tiktok\.com|"
                    r"discord\.com|snapchat\.com|quora\.com|vk\.com|line\.me|sharechat\.com|moj\.app|bsky\.app)$")
AI = re.compile(r"(^|\.)(chatgpt\.com|chat\.openai\.com|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com|claude\.ai|"
                r"you\.com|phind\.com|meta\.ai|deepseek\.com)$")
OWN = re.compile(r"(^|\.)(lemodysounds\.online|localhost|127\.0\.0\.1)$")
SOURCES = ("direct", "search", "social", "ai", "referral", "campaign", "internal")


def ref_host(ref: str | None) -> str | None:
    if not ref or not isinstance(ref, str):
        return None
    try:
        host = (urlsplit(ref[:500]).hostname or "").lower()
    except ValueError:
        return None
    return host.removeprefix("www.").removeprefix("m.").removeprefix("l.").removeprefix("lm.")[:100] or None


def source_of(host: str | None, utm: str | None = None, in_app: bool = False) -> str:
    """direct | search | social | ai | referral | campaign | internal"""
    if utm:
        u = utm.lower()
        if any(k in u for k in ("google", "bing", "duck", "yahoo")):
            return "search"
        if any(k in u for k in ("facebook", "fb", "instagram", "ig", "whatsapp", "youtube", "yt", "twitter", "reddit", "telegram", "threads", "tiktok")):
            return "social"
        if any(k in u for k in ("chatgpt", "openai", "perplexity", "gemini", "claude", "copilot")):
            return "ai"
        return "campaign"
    if not host:
        return "social" if in_app else "direct"
    if OWN.search(host):
        return "internal"
    if AI.search(host):
        return "ai"
    if SEARCH.search(host):
        return "search"
    if SOCIAL.search(host):
        return "social"
    return "referral"


# ---- taking a visit in ---------------------------------------------------------------------------

ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
PATH = re.compile(r"^/[^\s?#]{0,200}")
_rate: dict[str, list[float]] = {}  # address -> [window start, count]: in memory only
RATE_PER_MIN = 90


def _allowed(ip: str, now: float) -> bool:
    w = _rate.get(ip)
    if not w or now - w[0] > 60:
        if len(_rate) > 50000:
            _rate.clear()
        _rate[ip] = [now, 1]
        return True
    w[1] += 1
    return w[1] <= RATE_PER_MIN


def _clean_path(p) -> str:
    m = PATH.match(p) if isinstance(p, str) else None
    path = m.group(0) if m else "/"
    # a song's own page counts as one page, whichever song
    return re.sub(r"^/(u)/[^/]+", r"/\1/:name", path)[:200]


def _verdict_later(ip: str, sid: str, op: str) -> None:
    """A crawler whose address needs a DNS check: checked in the background, then marked."""
    def done(host):
        ok = bots.host_matches(host, bots.RDNS.get(op, ()))
        _q("UPDATE lemo_sessions SET cls = %s, verify = %s WHERE sid = %s AND verify = 'pending'",
           ("verified_bot" if ok else "spoofed_bot", "dns" if ok else "failed", sid))

    bots.dns_check_later(ip, done)


_last_tidy = {"day": None}


# ---- not counting Lemody's owner -----------------------------------------------------------------
# By browser: /?lemoNoCount=1 on the site opts that browser out (its past visits are deleted too).
# By address: LEMO_ANALYTICS_EXCLUDE_IPS in analyzer/.env (addresses or ranges, comma-separated).
# Only for an address that is yours alone: on a shared mobile address it would hide other people.

_excl = {"at": 0.0, "vids": set()}


def excluded_ips() -> list:
    import ipaddress

    nets = []
    for part in os.environ.get("LEMO_ANALYTICS_EXCLUDE_IPS", "").replace(";", ",").split(","):
        try:
            if part.strip():
                nets.append(ipaddress.ip_network(part.strip(), strict=False))
        except ValueError:
            print(f"analytics: LEMO_ANALYTICS_EXCLUDE_IPS: not an address: {part.strip()!r}", flush=True)
    return nets


def ip_excluded(ip: str) -> bool:
    import ipaddress

    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return False
    if a.version == 6 and a.ipv4_mapped:
        a = a.ipv4_mapped
    return any(a.version == n.version and a in n for n in excluded_ips())


def _excluded_vids(now: float) -> set:
    if now - _excl["at"] > 60:
        _excl["vids"] = {r["vid"] for r in _q("SELECT vid FROM lemo_excluded")}
        _excl["at"] = now
    return _excl["vids"]


def forget(where: str, args: tuple) -> int:
    """Delete these sessions, their page views, and visitors left with no session. Returns sessions deleted."""
    sids = [r["sid"] for r in _q(f"SELECT sid FROM lemo_sessions WHERE {where}", args)]
    if not sids:
        return 0
    vids = [r["vid"] for r in _q("SELECT DISTINCT vid FROM lemo_sessions WHERE sid = ANY(%s)", (sids,))]
    _q("DELETE FROM lemo_pageviews WHERE sid = ANY(%s)", (sids,))
    _q("DELETE FROM lemo_sessions WHERE sid = ANY(%s)", (sids,))
    _q("DELETE FROM lemo_visitors v WHERE v.vid = ANY(%s) AND NOT EXISTS (SELECT 1 FROM lemo_sessions s WHERE s.vid = v.vid)", (vids,))
    return len(sids)


def exclude_browser(raw_vid: str, now: float | None = None) -> int:
    """This browser is never counted again, and its visits so far are deleted."""
    now = time.time() if now is None else now
    vid = "v:" + _h("v", raw_vid)
    _q("INSERT INTO lemo_excluded (vid, at) VALUES (%s, %s) ON CONFLICT (vid) DO NOTHING", (vid, now))
    _excl["at"] = 0.0
    return forget("vid = %s", (vid,))


def include_browser(raw_vid: str) -> None:
    _q("DELETE FROM lemo_excluded WHERE vid = %s", ("v:" + _h("v", raw_vid),))
    _excl["at"] = 0.0


def forget_ip(ip: str, now: float | None = None) -> int:
    """Delete today's and yesterday's visits from this address (older days can't be found:
    the address was never stored, and those days' salts are gone)."""
    d = today(now)
    hashes = [_ip_day(ip, x) for x in (d, d - timedelta(days=1))]
    return forget("ip_day = ANY(%s) AND cls = 'human'", (hashes,))


def collect(body: dict, ip: str, ua: str, now: float | None = None, via: str = "beacon") -> str:
    """One event from the web app: {"t": "pv" | "ping" | "leave", "v": visitor id | null,
    "s": session id, "p": path, "r": referrer, "u": utm_source, "tp": touch points,
    "wd": navigator.webdriver, "sw"/"sh": screen size, "lc": languages}. Returns what was done."""
    now = time.time() if now is None else now
    if not isinstance(body, dict) or not ip:
        return "ignored"
    if not _allowed(ip, now):
        return "rate-limited"
    t = body.get("t")
    raw_sid = body.get("s") if isinstance(body.get("s"), str) and ID.match(body.get("s")) else None
    ua = (ua or "")[:400]
    day = today(now)
    raw_vid = body.get("v") if isinstance(body.get("v"), str) and ID.match(body.get("v")) else None
    if t in ("optout", "optin"):  # /?lemoNoCount=1 (or =0) on the site
        if not raw_vid:
            return "ignored"
        if t == "optout":
            exclude_browser(raw_vid, now)
        else:
            include_browser(raw_vid)
        return t
    if ip_excluded(ip) or (raw_vid and "v:" + _h("v", raw_vid) in _excluded_vids(now)):
        return "excluded"
    if t in ("ping", "leave"):
        if raw_sid:
            _q("UPDATE lemo_sessions SET last_at = GREATEST(last_at, %s) WHERE sid = %s AND %s - last_at < %s AND %s - started < 21600",
               (now, _h("s", raw_sid), now, SESSION_IDLE + 120, now))
        return t
    if t != "pv":
        return "ignored"
    path = _clean_path(body.get("p"))
    ipd = _ip_day(ip, day)
    if raw_vid:
        vid, kind = "v:" + _h("v", raw_vid), "id"
    else:
        vid, kind = "d:" + _h("d", _salt(day), ip, ua), "daily"
    sid = _h("s", raw_sid) if raw_sid else "d:" + _h("ds", vid, str(int(now // SESSION_IDLE)))

    geo = geoip.lookup(ip)
    net = bots.network_type(geo["asn"], geo["org"])
    verdict = bots.classify(ua, ip, geo["asn"])
    tp = body.get("tp") if isinstance(body.get("tp"), int) else 0
    flags = 0
    if net == "hosting":
        flags |= HOSTING
    if net == "relay":
        flags |= RELAY
    if body.get("wd") is True:
        flags |= WEBDRIVER
    if body.get("sw") == 0 or body.get("sh") == 0 or body.get("lc") == 0:
        flags |= HEADLESS
    if kind == "daily":
        flags |= NO_ID
    rh = ref_host(body.get("r"))
    utm = body.get("u")[:60] if isinstance(body.get("u"), str) and body.get("u").strip() else None
    br = bots.browser(ua)
    src = source_of(rh, utm, in_app=br == "In-app (Meta)")

    _q("""INSERT INTO lemo_sessions (sid, vid, vid_kind, day, started, last_at, pageviews, entry_path, source, ref_host, utm,
                                     country, asn, org, net, device, os, browser, cls, bot, operator, verify, flags, ip_day, via)
          VALUES (%s, %s, %s, %s, %s, %s, 1, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
          ON CONFLICT (sid) DO UPDATE SET
            last_at = GREATEST(lemo_sessions.last_at, EXCLUDED.last_at),
            pageviews = lemo_sessions.pageviews + 1,
            flags = lemo_sessions.flags | EXCLUDED.flags
              | CASE WHEN lemo_sessions.pageviews + 1 >= 30 AND EXCLUDED.last_at - lemo_sessions.started < 120 THEN %s ELSE 0 END""",
       (sid, vid, kind, day, now, now, path, src, rh, utm, geo["country"], geo["asn"], (geo["org"] or "")[:120] or None, net,
        bots.device(ua, tp), bots.os_name(ua), br, verdict["cls"], verdict["bot"], verdict["operator"], verdict["verify"],
        flags, ipd, via, FAST))
    _q("INSERT INTO lemo_pageviews (sid, day, at, path) VALUES (%s, %s, %s, %s)", (sid, day, now, path))
    if verdict["cls"] == "human" and kind == "id":
        _q("""INSERT INTO lemo_visitors (vid, first_day, first_at, last_day) VALUES (%s, %s, %s, %s)
              ON CONFLICT (vid) DO UPDATE SET last_day = GREATEST(lemo_visitors.last_day, EXCLUDED.last_day)""",
           (vid, day, now, day))
    if verdict["verify"] == "pending":
        _verdict_later(ip, sid, verdict["operator"])
    if _last_tidy["day"] != day:
        _last_tidy["day"] = day
        threading.Thread(target=tidy, daemon=True, name="lemo-analytics-tidy").start()
        geoip.refresh_later()
    return "pv"


def crawler_hit(ip: str, ua: str, path: str, via: str = "api", now: float | None = None) -> str:
    """A request from something that says it's a crawler / script (seen by the API, or by the
    website's edge): one session per crawler, address and day."""
    now = time.time() if now is None else now
    m = bots.match(ua or "")
    if not m or not ip or not _allowed(ip, now):
        return "ignored"
    day = today(now)
    ipd = _ip_day(ip, day)
    return _crawler_insert(_h("b", ipd, m[0], via), ip, ua, path, via, now, day, ipd)


def _crawler_insert(key: str, ip: str, ua: str, path: str, via: str, now: float, day: date, ipd: str) -> str:
    geo = geoip.lookup(ip)
    verdict = bots.classify(ua, ip, geo["asn"])
    sid = "b:" + key
    path = _clean_path(path)
    _q("""INSERT INTO lemo_sessions (sid, vid, vid_kind, day, started, last_at, pageviews, entry_path, source, country, asn, org,
                                     net, device, os, browser, cls, bot, operator, verify, flags, ip_day, via)
          VALUES (%s, %s, 'crawler', %s, %s, %s, 1, %s, 'direct', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 0, %s, %s)
          ON CONFLICT (sid) DO UPDATE SET last_at = GREATEST(lemo_sessions.last_at, EXCLUDED.last_at),
                                          pageviews = lemo_sessions.pageviews + 1""",
       (sid, sid, day, now, now, path, geo["country"], geo["asn"], (geo["org"] or "")[:120] or None,
        bots.network_type(geo["asn"], geo["org"]), bots.device(ua), bots.os_name(ua), bots.browser(ua),
        verdict["cls"], verdict["bot"], verdict["operator"], verdict["verify"], ipd, via))
    _q("INSERT INTO lemo_pageviews (sid, day, at, path) VALUES (%s, %s, %s, %s)", (sid, day, now, path))
    if verdict["verify"] == "pending":
        _verdict_later(ip, sid, verdict["operator"])
    return "crawler"


# API requests from crawlers are written by one background thread (requests don't wait)
_crawlers: queue.Queue = queue.Queue(maxsize=2000)
_writer = {"on": False}


def crawler_hit_later(ip: str, ua: str, path: str, via: str = "api") -> None:
    if not bots.match(ua or ""):
        return
    try:
        _crawlers.put_nowait((ip, ua, path, via, time.time()))
    except queue.Full:
        return
    if not _writer["on"]:
        _writer["on"] = True

        def run():
            while True:
                ip_, ua_, path_, via_, at = _crawlers.get()
                try:
                    crawler_hit(ip_, ua_, path_, via_, now=at)
                except Exception as e:
                    print(f"analytics: crawler hit not saved: {e}", flush=True)

        threading.Thread(target=run, daemon=True, name="lemo-analytics-crawlers").start()


def tidy(now: float | None = None) -> None:
    """Old visits deleted; day salts older than two days deleted (their hashes can't be redone)."""
    cut = today(now) - timedelta(days=RETENTION_DAYS)
    try:
        _q("DELETE FROM lemo_pageviews WHERE day < %s", (cut,))
        _q("DELETE FROM lemo_sessions WHERE day < %s", (cut,))
        _q("DELETE FROM lemo_visitors WHERE last_day < %s", (cut,))
        _q("DELETE FROM lemo_salts WHERE day < %s", (today(now) - timedelta(days=2),))
    except Exception as e:
        print(f"analytics: tidy failed: {e}", flush=True)


# ---- reports -------------------------------------------------------------------------------------


def _day(v, default: date) -> date:
    try:
        return date.fromisoformat(v) if isinstance(v, str) and v else default
    except ValueError:
        return default


def _filters(country: str | None, source: str | None, device: str | None, quality: str | None, alias: str = "s") -> tuple[str, list]:
    sql, args = [], []
    if country:
        if country == "unknown":
            sql.append(f"{alias}.country IS NULL")
        else:
            sql.append(f"{alias}.country = %s")
            args.append(country.upper()[:2])
    if source in SOURCES:
        sql.append(f"{alias}.source = %s")
        args.append(source)
    if device in ("mobile", "tablet", "desktop"):
        sql.append(f"{alias}.device = %s")
        args.append(device)
    if quality == "clean":
        sql.append(f"({alias}.flags & {SUSPICIOUS}) = 0")
    elif quality == "flagged":
        sql.append(f"({alias}.flags & {SUSPICIOUS}) <> 0")
    return (" AND " + " AND ".join(sql)) if sql else "", args


def _num(v) -> float:
    return float(v) if v is not None else 0.0


RETURN_VISIT = "s.started > v.first_at + 1"  # a visit after the visitor's first one (needs lemo_visitors v)


def report(frm: str | None = None, to: str | None = None, country: str | None = None, source: str | None = None,
           device: str | None = None, quality: str | None = None) -> dict:
    """Everything the admin dashboard shows, for days [frm, to] (India time) and the filters.
    "Visitors" are people (cls = human); crawlers are counted on their own."""
    end = _day(to, today())
    start = _day(frm, end - timedelta(days=29))
    if start > end:
        start, end = end, start
    start = max(start, end - timedelta(days=MAX_RANGE_DAYS))
    f, fa = _filters(country, source, device, quality)
    human = "s.cls = 'human'"
    rng = "s.day BETWEEN %s AND %s"
    base = f"FROM lemo_sessions s WHERE {human} AND {rng}{f}"
    args = (start, end, *fa)

    tot = _q(f"""SELECT COUNT(*) AS sessions, COUNT(DISTINCT s.vid) AS visitors, COALESCE(SUM(s.pageviews), 0) AS pageviews,
                        AVG(s.last_at - s.started) AS avg_dur,
                        percentile_cont(0.5) WITHIN GROUP (ORDER BY s.last_at - s.started) AS med_dur,
                        AVG(s.pageviews) AS pps, AVG((s.pageviews <= 1 AND s.last_at - s.started < 10)::int) AS bounce,
                        COUNT(DISTINCT s.vid) FILTER (WHERE s.vid_kind = 'daily') AS no_id
                 {base}""", args, one=True)
    # new: their first visit ever was in these days; came back: a visit in these days that wasn't
    # their first (a visitor can be both: first seen here, then back again)
    nr = _q(f"""SELECT COUNT(DISTINCT s.vid) FILTER (WHERE v.first_day BETWEEN %s AND %s) AS new,
                       COUNT(DISTINCT s.vid) FILTER (WHERE {RETURN_VISIT}) AS returning,
                       COUNT(*) FILTER (WHERE {RETURN_VISIT}) AS return_visits
                FROM lemo_sessions s JOIN lemo_visitors v ON v.vid = s.vid WHERE {human} AND {rng}{f}""",
            (start, end, *args), one=True)
    daily = _q(f"""SELECT s.day, COUNT(DISTINCT s.vid) AS visitors, COUNT(*) AS sessions, SUM(s.pageviews) AS pageviews,
                          COUNT(DISTINCT s.vid) FILTER (WHERE v.first_day = s.day) AS new,
                          COUNT(DISTINCT s.vid) FILTER (WHERE {RETURN_VISIT}) AS returning
                   FROM lemo_sessions s LEFT JOIN lemo_visitors v ON v.vid = s.vid
                   WHERE {human} AND {rng}{f} GROUP BY s.day ORDER BY s.day""", args)
    # rolling active visitors: each day, distinct visitors over the last 1 / 7 / 30 days
    rolling = _q(f"""SELECT d::date AS day,
                            COUNT(DISTINCT s.vid) FILTER (WHERE s.day = d::date) AS dau,
                            COUNT(DISTINCT s.vid) FILTER (WHERE s.day > d::date - 7) AS wau,
                            COUNT(DISTINCT s.vid) AS mau
                     FROM generate_series(%s::date, %s::date, interval '1 day') d
                     JOIN lemo_sessions s ON s.day > d::date - 30 AND s.day <= d::date AND {human}{f}
                     GROUP BY d ORDER BY d""", (start, end, *fa))
    by_day = {r["day"]: r for r in daily}
    series = []
    for r in rolling:
        dd = by_day.get(r["day"], {})
        series.append({"day": r["day"].isoformat(), "dau": int(r["dau"]), "wau": int(r["wau"]), "mau": int(r["mau"]),
                       "sessions": int(dd.get("sessions") or 0), "pageviews": int(dd.get("pageviews") or 0),
                       "new": int(dd.get("new") or 0), "returning": int(dd.get("returning") or 0)})
    last = series[-1] if series else {"dau": 0, "wau": 0, "mau": 0}

    def group(col: str, limit: int = 50) -> list[dict]:
        rows = _q(f"""SELECT {col} AS k, COUNT(DISTINCT s.vid) AS visitors, COUNT(*) AS sessions, SUM(s.pageviews) AS pageviews,
                             AVG(s.last_at - s.started) AS avg_dur
                      {base} GROUP BY 1 ORDER BY 2 DESC, 3 DESC LIMIT {int(limit)}""", args)
        return [{"key": r["k"], "visitors": int(r["visitors"]), "sessions": int(r["sessions"]), "pageviews": int(r["pageviews"] or 0),
                 "avgDuration": round(_num(r["avg_dur"]), 1)} for r in rows]

    pages = _q(f"""SELECT p.path, COUNT(*) AS views, COUNT(DISTINCT s.vid) AS visitors
                   FROM lemo_pageviews p JOIN lemo_sessions s ON s.sid = p.sid
                   WHERE {human} AND {rng}{f} AND p.day BETWEEN %s AND %s
                   GROUP BY p.path ORDER BY views DESC LIMIT 30""", (*args, start, end))

    # every kind of traffic (date + country only: crawlers have no source / device to speak of)
    fc, fca = _filters(country, None, None, None)
    classes = _q(f"""SELECT s.cls, COUNT(*) AS sessions, SUM(s.pageviews) AS hits, COUNT(DISTINCT s.vid) AS visitors
                     FROM lemo_sessions s WHERE {rng}{fc} GROUP BY s.cls ORDER BY hits DESC""", (start, end, *fca))
    crawlers = _q(f"""SELECT COALESCE(s.operator, 'other') AS operator, s.bot, s.cls, COALESCE(s.verify, '') AS verify,
                             SUM(s.pageviews) AS hits, COUNT(*) AS sessions, COUNT(DISTINCT s.ip_day) AS addresses, MAX(s.last_at) AS last,
                             string_agg(DISTINCT s.via, ',') AS via
                      FROM lemo_sessions s WHERE s.cls <> 'human' AND {rng}{fc}
                      GROUP BY 1, 2, 3, 4 ORDER BY hits DESC LIMIT 100""", (start, end, *fca))
    crawler_days = _q(f"""SELECT s.day, COALESCE(s.operator, 'other') AS operator, SUM(s.pageviews) AS hits
                          FROM lemo_sessions s WHERE s.cls IN ('verified_bot', 'declared_bot') AND {rng}{fc}
                          GROUP BY 1, 2 ORDER BY 1""", (start, end, *fca))

    # flagged people (counted as people; flags are for a closer look)
    fs, fsa = _filters(country, source, device, None)
    flag_rows = _q(f"""SELECT {', '.join(f"COUNT(*) FILTER (WHERE (s.flags & {b}) <> 0) AS f{b}" for b in FLAG_NAMES)},
                              COUNT(*) FILTER (WHERE (s.flags & {SUSPICIOUS}) <> 0) AS flagged, COUNT(*) AS total
                       FROM lemo_sessions s WHERE {human} AND {rng}{fs}""", (start, end, *fsa), one=True)
    networks = _q(f"""SELECT s.org, s.asn, s.net, COUNT(DISTINCT s.vid) AS visitors, COUNT(*) AS sessions, SUM(s.pageviews) AS pageviews,
                             AVG(s.last_at - s.started) AS avg_dur
                      FROM lemo_sessions s WHERE {human} AND {rng}{fs} AND s.net IN ('hosting', 'relay')
                      GROUP BY 1, 2, 3 ORDER BY sessions DESC LIMIT 25""", (start, end, *fsa))
    shared = _q(f"""SELECT s.day, s.ip_day, MAX(s.org) AS org, MAX(s.net) AS net, MAX(s.country) AS country,
                           COUNT(DISTINCT s.vid) AS visitors, COUNT(*) AS sessions
                    FROM lemo_sessions s WHERE {human} AND {rng}{fs} AND s.ip_day IS NOT NULL
                    GROUP BY 1, 2 HAVING COUNT(DISTINCT s.vid) >= 5 ORDER BY visitors DESC LIMIT 20""", (start, end, *fsa))
    options = _q(f"""SELECT array_agg(DISTINCT s.country) FILTER (WHERE s.country IS NOT NULL) AS countries
                     FROM lemo_sessions s WHERE {human} AND {rng}""", (start, end), one=True)

    sessions = int(tot["sessions"] or 0)
    return {
        "from": start.isoformat(), "to": end.isoformat(), "timezone": "Asia/Kolkata",
        "filters": {"country": country, "source": source, "device": device, "quality": quality or "all"},
        "totals": {
            "visitors": int(tot["visitors"] or 0), "sessions": sessions, "pageviews": int(tot["pageviews"] or 0),
            "avgDuration": round(_num(tot["avg_dur"]), 1), "medianDuration": round(_num(tot["med_dur"]), 1),
            "pagesPerSession": round(_num(tot["pps"]), 2), "bounceRate": round(_num(tot["bounce"]), 3),
            "new": int(nr["new"] or 0), "returning": int(nr["returning"] or 0), "returnVisits": int(nr["return_visits"] or 0),
            "withoutId": int(tot["no_id"] or 0),
            "dau": last["dau"], "wau": last["wau"], "mau": last["mau"],
            "stickiness": round(last["dau"] / last["mau"], 3) if last["mau"] else 0.0,
        },
        "series": series,
        "countries": group("COALESCE(s.country, 'unknown')", 80),
        "sources": group("s.source", 20),
        "referrers": group("COALESCE(s.ref_host, '(none)')", 30),
        "devices": group("s.device", 5),
        "os": group("s.os", 10),
        "browsers": group("s.browser", 12),
        "entryPages": group("s.entry_path", 20),
        "pages": [{"path": r["path"], "views": int(r["views"]), "visitors": int(r["visitors"])} for r in pages],
        "traffic": [{"cls": r["cls"], "sessions": int(r["sessions"]), "hits": int(r["hits"] or 0), "visitors": int(r["visitors"])} for r in classes],
        "crawlers": [{"operator": r["operator"], "bot": r["bot"], "cls": r["cls"], "verify": r["verify"] or None, "hits": int(r["hits"] or 0),
                      "sessions": int(r["sessions"]), "addresses": int(r["addresses"]), "last": r["last"], "via": r["via"]} for r in crawlers],
        "crawlerSeries": [{"day": r["day"].isoformat(), "operator": r["operator"], "hits": int(r["hits"] or 0)} for r in crawler_days],
        "flags": {"total": int(flag_rows["total"] or 0), "flagged": int(flag_rows["flagged"] or 0),
                  "byFlag": [{"flag": n, "sessions": int(flag_rows[f"f{b}"] or 0), "suspicious": bool(b & SUSPICIOUS)} for b, n in FLAG_NAMES.items()]},
        "networks": [{"org": r["org"], "asn": r["asn"], "net": r["net"], "visitors": int(r["visitors"]), "sessions": int(r["sessions"]),
                      "pageviews": int(r["pageviews"] or 0), "avgDuration": round(_num(r["avg_dur"]), 1)} for r in networks],
        "sharedAddresses": [{"day": r["day"].isoformat(), "org": r["org"], "net": r["net"], "country": r["country"],
                             "visitors": int(r["visitors"]), "sessions": int(r["sessions"])} for r in shared],
        "options": {"countries": sorted(options["countries"] or []), "sources": list(SOURCES), "devices": ["mobile", "tablet", "desktop"]},
        "excluded": {"browsers": int(_q("SELECT COUNT(*) AS n FROM lemo_excluded", one=True)["n"]), "ips": len(excluded_ips())},
    }


# ---- the visits behind one row of the dashboard (the admin clicks a country, a site, a page …) ----

DIMS = {
    "country": "COALESCE(s.country, 'unknown') = %s",
    "source": "s.source = %s",
    "ref_host": "COALESCE(s.ref_host, '(none)') = %s",
    "device": "s.device = %s",
    "os": "s.os = %s",
    "browser": "s.browser = %s",
    "entry": "s.entry_path = %s",
    "network": "s.org = %s",
    "day": "s.day = %s::date",
    "page": "EXISTS (SELECT 1 FROM lemo_pageviews p WHERE p.sid = s.sid AND p.path = %s)",
    "kind": None,  # new | returning
    "all": None,
}


def visits(dim: str = "all", value: str | None = None, frm: str | None = None, to: str | None = None,
           country: str | None = None, source: str | None = None, device: str | None = None, quality: str | None = None,
           page: int = 1, per: int = 20) -> dict:
    """People's visits matching one dashboard row (and the dashboard's filters), newest first,
    `per` to a page: when, from where, what device, where they came from, the pages they saw."""
    if dim not in DIMS:
        raise ValueError(f"unknown dimension {dim!r}")
    end = _day(to, today())
    start = _day(frm, end - timedelta(days=29))
    if start > end:
        start, end = end, start
    f, fa = _filters(country, source, device, quality)
    where, args = f"s.cls = 'human' AND s.day BETWEEN %s AND %s{f}", [start, end, *fa]
    if DIMS[dim]:
        where += " AND " + DIMS[dim]
        args.append(str(value or "")[:200])
    elif dim == "kind":
        where += " AND " + (f"v.first_day BETWEEN %s AND %s" if value == "new" else RETURN_VISIT)
        if value == "new":
            args += [start, end]
    per = max(5, min(int(per), 100))
    page = max(1, int(page))
    frm_sql = f"FROM lemo_sessions s LEFT JOIN lemo_visitors v ON v.vid = s.vid WHERE {where}"
    head = _q(f"""SELECT COUNT(*) AS visits, COUNT(DISTINCT s.vid) AS visitors, COALESCE(SUM(s.pageviews), 0) AS pageviews,
                         AVG(s.last_at - s.started) AS avg_dur, MIN(s.started) AS first, MAX(s.started) AS last,
                         COUNT(*) FILTER (WHERE {RETURN_VISIT}) AS return_visits {frm_sql}""", tuple(args), one=True)
    days = _q(f"SELECT s.day, COUNT(*) AS visits, COUNT(DISTINCT s.vid) AS visitors {frm_sql} GROUP BY s.day ORDER BY s.day", tuple(args))
    rows = _q(f"""SELECT s.sid, s.vid, s.vid_kind, s.started, s.last_at, s.pageviews, s.country, s.org, s.net, s.device, s.os, s.browser,
                         s.source, s.ref_host, s.utm, s.entry_path, s.flags, v.first_at,
                         (SELECT COUNT(*) FROM lemo_sessions s2 WHERE s2.vid = s.vid AND s2.cls = 'human' AND s2.started <= s.started) AS nth
                  {frm_sql} ORDER BY s.started DESC LIMIT %s OFFSET %s""", (*args, per, (page - 1) * per))
    sids = [r["sid"] for r in rows]
    views: dict[str, list] = {}
    if sids:
        for p in _q("SELECT sid, at, path FROM lemo_pageviews WHERE sid = ANY(%s) ORDER BY at", (sids,)):
            views.setdefault(p["sid"], []).append([p["at"], p["path"]])
    items = []
    for r in rows:
        items.append({
            "at": r["started"], "duration": round(max(0.0, r["last_at"] - r["started"]), 1), "pageviews": int(r["pageviews"]),
            "visitor": r["vid"][2:8] if r["vid_kind"] == "id" else None,  # a short tag, to see the same visitor again
            "visitNo": int(r["nth"]) if r["vid_kind"] == "id" else None,
            "returning": bool(r["first_at"] and r["started"] > r["first_at"] + 1),
            "country": r["country"], "network": r["org"], "net": r["net"],
            "device": r["device"], "os": r["os"], "browser": r["browser"],
            "source": r["source"], "site": r["ref_host"], "utm": r["utm"], "entry": r["entry_path"],
            "flags": [n for b, n in FLAG_NAMES.items() if r["flags"] & b],
            "pages": views.get(r["sid"], [])[:60],
        })
    total = int(head["visits"] or 0)
    return {
        "dim": dim, "value": value, "from": start.isoformat(), "to": end.isoformat(), "page": page, "per": per,
        "pages": max(1, -(-total // per)),
        "summary": {"visits": total, "visitors": int(head["visitors"] or 0), "pageviews": int(head["pageviews"] or 0),
                    "avgDuration": round(_num(head["avg_dur"]), 1), "first": head["first"], "last": head["last"],
                    "returnVisits": int(head["return_visits"] or 0)},
        "days": [{"day": d["day"].isoformat(), "visits": int(d["visits"]), "visitors": int(d["visitors"])} for d in days],
        "items": items,
    }


# ---- "right now vs usual": today so far against the same time of day on other days -----------------

RHYTHM_DAYS = 60
_METRICS = ("visitors", "visits", "pageviews")


def _ist_midnight(d: date) -> float:
    return datetime(d.year, d.month, d.day, tzinfo=IST).timestamp()


def _mean(rows: list[dict]) -> dict:
    n = len(rows)
    return {m: round(sum(r[m] for r in rows) / n, 1) if n else None for m in _METRICS}


def rhythm(country: str | None = None, source: str | None = None, device: str | None = None, quality: str | None = None,
           now: float | None = None) -> dict:
    """How today is going against other days at the same time of day (India time).
    Counts are people (cls = human) who viewed a page: `visitors` different people, `visits`
    visits that had a page view, `pageviews`. Averages cover only days since counting started
    (days with no visitors count as 0), so a young dashboard says how many days it rests on."""
    now = time.time() if now is None else now
    today_ = today(now)
    cutoff = now - _ist_midnight(today_)  # seconds into today (India time)
    f, fa = _filters(country, source, device, quality)
    where = f"s.cls = 'human' AND p.day BETWEEN %s AND %s{f}"
    args = (today_ - timedelta(days=RHYTHM_DAYS), today_, *fa)
    sod = "EXTRACT(EPOCH FROM (to_timestamp(p.at) AT TIME ZONE 'Asia/Kolkata')::time)"
    agg = "COUNT(DISTINCT s.vid) AS visitors, COUNT(DISTINCT s.sid) AS visits, COUNT(*) AS pageviews"
    from_ = "FROM lemo_pageviews p JOIN lemo_sessions s ON s.sid = p.sid"
    first = _q(f"SELECT MIN(p.day) AS d {from_} WHERE {where}", args, one=True)["d"]
    hourly = _q(f"""SELECT p.day, EXTRACT(HOUR FROM (to_timestamp(p.at) AT TIME ZONE 'Asia/Kolkata'))::int AS h, {agg}
                    {from_} WHERE {where} GROUP BY 1, 2""", args)
    upto = _q(f"SELECT p.day, {agg} {from_} WHERE {where} AND {sod} <= %s GROUP BY 1", (*args, cutoff))
    full = _q(f"SELECT p.day, {agg} {from_} WHERE {where} GROUP BY 1", args)

    def table(rows) -> dict:
        return {r["day"]: {m: int(r[m]) for m in _METRICS} for r in rows}

    zero = {m: 0 for m in _METRICS}
    t_upto, t_full = table(upto), table(full)
    by_hour: dict = {}
    for r in hourly:
        by_hour.setdefault(r["day"], {})[r["h"]] = {m: int(r[m]) for m in _METRICS}
    if not first:  # no visits in the period
        return {"now": now, "nowLabel": datetime.fromtimestamp(now, IST).strftime("%-I:%M %p").lower(), "days": 0,
                "today": zero, "windows": [], "tomorrow": None, "hours": [], "lastHour": None, "basedOn": 0}

    def pick(days: list[date]) -> list[date]:
        return [d for d in days if first <= d < today_]

    ago = lambda n: today_ - timedelta(days=n)  # noqa: E731
    tomorrow = today_ + timedelta(days=1)
    wins = [
        ("yesterday", "Yesterday", pick([ago(1)])),
        ("week", "Last 7 days", pick([ago(k) for k in range(1, 8)])),
        ("month", "Last 30 days", pick([ago(k) for k in range(1, 31)])),
        ("weekday", f"Last 8 {today_.strftime('%A')}s", pick([ago(7 * k) for k in range(1, 9)])),
    ]
    windows = []
    for key, label, days in wins:
        windows.append({"key": key, "label": label, "days": len(days),
                        "atNow": _mean([t_upto.get(d, zero) for d in days]), "fullDay": _mean([t_full.get(d, zero) for d in days])})
    wd_days = pick([tomorrow - timedelta(days=7 * k) for k in range(1, 9)])
    tom = {"weekday": tomorrow.strftime("%A"), "date": tomorrow.isoformat(), "days": len(wd_days),
           "atNow": _mean([t_upto.get(d, zero) for d in wd_days]), "fullDay": _mean([t_full.get(d, zero) for d in wd_days])}

    def hour_avg(days: list[date]) -> list[dict]:
        return [_mean([by_hour.get(d, {}).get(h, zero) for d in days]) for h in range(24)]

    sets = {"week": wins[1][2], "month": wins[2][2], "weekday": wins[3][2], "tomorrow": wd_days}
    avg = {k: hour_avg(v) for k, v in sets.items()}
    cur_h = datetime.fromtimestamp(now, IST).hour
    todays = by_hour.get(today_, {})
    hours = [{"hour": h, "today": todays.get(h, zero) if h <= cur_h else None,
              **{k: avg[k][h] for k in sets}} for h in range(24)]
    # the last 60 minutes against the same hour on other days is a sharper "right now" than a whole hour
    part = (cutoff - cur_h * 3600) / 3600  # how much of this hour has passed
    cur = todays.get(cur_h, zero)
    usual = avg["month"][cur_h]
    return {
        "now": now, "nowLabel": datetime.fromtimestamp(now, IST).strftime("%-I:%M %p").lower(), "hour": cur_h,
        "today": t_upto.get(today_, zero), "todayFull": t_full.get(today_, zero),
        "windows": windows, "tomorrow": tom, "hours": hours, "basedOn": len(wins[2][2]),
        "firstDay": first.isoformat(),
        "thisHour": {"hour": cur_h, "soFar": cur, "partOfHour": round(part, 2), "usualWholeHour": usual,
                     "usualSoFar": ({m: round(usual[m] * part, 1) for m in _METRICS} if usual["visitors"] is not None else None)},
    }
