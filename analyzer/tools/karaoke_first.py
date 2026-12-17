"""Fill Lemody with popular songs that have a karaoke video on YouTube (resumable, paced).

For every song of tools/karaoke_first.list.txt (lang|title|artist):
  1. resolve   its plain studio recording on YouTube Music (one search request);
  2. look      for a karaoke / instrumental video (one YouTube search): none -> the song is skipped;
  3. analyse   it on this Mac through the admin panel (localhost:8790), a few at a time;
  4. match     the karaoke video to the song's own music (tools/karaoke_match.py): no match -> the song
               is deleted again (here, on the VPS, in the catalog);
  5. publish   a matched song: featured.json (here and on the VPS), the VPS catalog with its language,
               the match in the VPS's karaoke.json, and the stored music on the VPS is removed
               (the results play the karaoke video, so nothing needs it there).
No audio is kept: the matcher's downloads are temporary and deleted straight after.
State is kept in data/karaoke_first.json; run it again to carry on.

  .venv/bin/python -u tools/karaoke_first.py --langs hi,en --per 10 --chunk 5
  .venv/bin/python tools/karaoke_first.py --report
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
import unicodedata
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from lemo_analyzer import catalog, remote, storage  # noqa: E402
import karaoke_match  # noqa: E402

LIST = Path(__file__).with_suffix(".list.txt")
STATE = ROOT / "data" / "karaoke_first.json"
PART = ROOT / "data" / "karaoke.part-new.json"  # picked up by karaoke_match --merge
ADMIN = "http://localhost:8790"
SONGS_ONLY = "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D"
LOCALE = {"hi": ("en", "IN"), "en": ("en", "US"), "pa": ("en", "IN"), "hr": ("en", "IN"), "id": ("id", "ID"), "ja": ("ja", "JP"),
          "fr": ("fr", "FR"), "it": ("it", "IT"), "pt": ("pt", "BR"), "es": ("es", "MX"), "ko": ("ko", "KR"), "tl": ("en", "PH"), "ta": ("en", "IN"), "te": ("en", "IN"), "mr": ("en", "IN"), "gu": ("en", "IN"), "kn": ("en", "IN"), "ml": ("en", "IN"), "ne": ("en", "NP"), "ru": ("ru", "RU"), "ar": ("ar", "EG"), "tr": ("tr", "TR"), "zh": ("zh", "TW"), "ka": ("en", "GE"), "vi": ("vi", "VN"), "th": ("th", "TH"), "ms": ("ms", "MY"), "ur": ("en", "PK"), "bn": ("en", "BD"), "gw": ("en", "IN"), "de": ("de", "DE")}
NATIVE_TITLES = ("ja", "ko", "zh", "ru", "ar", "ka", "th")  # their YouTube Music names are in the native script: the list's own names are kept
OTHER = re.compile(r"remix|\blive\b|cover|instrumental|karaoke|off ?vocal|acoustic|sped|slowed|reverb|piano|orchestra|"
                   r"tv ?size|movie ver|ライブ|カラオケ|インスト|オルゴール", re.I)
BRACKETS = re.compile(r"[\(\[（【〔<＜].*?[\)\]）】〕>＞]")


def n(s: str | None) -> str:
    s = unicodedata.normalize("NFKD", s or "").lower()
    return "".join(c for c in s if unicodedata.category(c)[0] in "LN")


# ---- 1. the studio recording on YouTube Music -------------------------------------------------

def _walk(o):
    if isinstance(o, dict):
        if "musicResponsiveListItemRenderer" in o:
            yield o["musicResponsiveListItemRenderer"]
        for v in o.values():
            yield from _walk(v)
    elif isinstance(o, list):
        for v in o:
            yield from _walk(v)


def _runs(col: dict) -> list[dict]:
    return col.get("musicResponsiveListItemFlexColumnRenderer", {}).get("text", {}).get("runs", [])


def music_search(q: str, hl: str, gl: str) -> list[dict]:
    body = {"context": {"client": {"clientName": "WEB_REMIX", "clientVersion": "1.20250101.01.00", "hl": hl, "gl": gl}}, "query": q, "params": SONGS_ONLY}
    req = urllib.request.Request("https://music.youtube.com/youtubei/v1/search?prettyPrint=false", json.dumps(body).encode(),
                                 {"Content-Type": "application/json", "Origin": "https://music.youtube.com", "User-Agent": "Mozilla/5.0"})
    data = json.load(urllib.request.urlopen(req, timeout=30))
    out = []
    for it in _walk(data):
        vid = it.get("playlistItemData", {}).get("videoId")
        cols = it.get("flexColumns", [])
        if not vid or len(cols) < 2:
            continue
        info = [r.get("text", "") for c in cols[1:] for r in _runs(c)]
        dur = next((t for t in info if re.fullmatch(r"\d{1,2}:\d{2}", t)), None)
        first = [r.get("text", "") for r in _runs(cols[1])]
        singers = first[: first.index(" • ")] if " • " in first else first
        out.append({"videoId": vid, "track": "".join(r.get("text", "") for r in _runs(cols[0])),
                    "artists": [t for t in singers if t.strip(" ,&、と")],
                    "duration": sum(int(x) * 60 ** i for i, x in enumerate(reversed(dur.split(":")))) if dur else 0})
    return out


def pick(hits: list[dict], title: str, singers: list[str], lang: str) -> dict | None:
    for h in hits[:8]:
        if OTHER.search(h["track"]) and not OTHER.search(title):
            continue
        if not 90 <= h["duration"] <= 600:
            continue
        base = n(BRACKETS.sub(" ", re.split(r"\s+(?:feat\.|ft\.|- from )", h["track"], flags=re.I)[0]))
        same_title = n(title) in (n(h["track"]), base) or (len(n(title)) > 4 and n(title) in n(h["track"]))
        theirs = [n(a) for a in h["artists"] if n(a)]
        same_singer = any(o in a or (len(a) > 2 and a in o) for o in (n(s) for s in singers if n(s)) for a in theirs)
        if lang in NATIVE_TITLES:  # titles and names are in another script: the audio check later catches a wrong song
            if same_title or not re.search(r"[A-Za-z]", h["track"]):
                return h
        elif same_title and same_singer:
            return h
    return None


# ---- the admin panel ----------------------------------------------------------------------------

def admin(path: str, body: dict | None = None):
    req = urllib.request.Request(ADMIN + path, json.dumps(body).encode() if body is not None else None, {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=60))


def retrying(fn, *args, tries: int = 4):
    for i in range(tries):
        try:
            return fn(*args)
        except Exception as e:
            if i == tries - 1:
                raise
            print("   retry after", str(e)[:100], flush=True)
            time.sleep(10 * 3 ** i)


# ---- state ----------------------------------------------------------------------------------------

def load_state() -> dict:
    return json.loads(STATE.read_text()) if STATE.exists() else {}


def save(state: dict) -> None:
    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=1))


def read_list(langs: list[str] | None, per: int) -> list[tuple[str, str, str]]:
    rows, count = [], {}
    for line in LIST.read_text().splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        lang, title, artist = (line.split("|") + ["", ""])[:3]
        if langs and lang not in langs:
            continue
        count[lang] = count.get(lang, 0) + 1
        if count[lang] <= per:
            rows.append((lang, title.strip(), artist.strip()))
    return rows


def existing() -> set[tuple[str, str]]:
    have = {(n(BRACKETS.sub("", e.get("title") or "")), n((e.get("artist") or "").split(",")[0])) for e in catalog.load().values()}
    have |= {(n(BRACKETS.sub("", f.get("title") or "")), n((f.get("artist") or "").split(",")[0])) for f in storage.prepare_list()}
    return have


def ids_have() -> set[str]:
    return set(catalog.load()) | {f"yt-{f['videoId']}" for f in storage.prepare_list() if f.get("videoId")}


# ---- 1-2: resolve and look for a karaoke video ------------------------------------------------------

def prepare(state: dict, rows: list[tuple[str, str, str]]) -> None:
    have, have_ids = existing(), ids_have()
    for lang, title, artist in rows:
        key = f"{lang}|{title}|{artist}"
        r = state.setdefault(key, {"lang": lang, "title": title, "artist": artist, "status": "new"})
        if r["status"] != "new":
            continue
        if (n(BRACKETS.sub("", title)), n(artist.split(",")[0])) in have:
            r["status"] = "have"
            continue
        singers = [x.strip() for x in artist.split(",") if x.strip()]
        try:
            hit = pick(music_search(f"{title} {artist}", *LOCALE[lang]), title, singers, lang)
        except Exception as e:
            print("ERR", title, e, flush=True)
            time.sleep(5)
            continue
        time.sleep(0.7)
        if not hit:
            r["status"] = "unresolved"
            print("MISS ", lang, title, "-", artist, flush=True)
            save(state)
            continue
        if f"yt-{hit['videoId']}" in have_ids:
            r["status"] = "have"
            save(state)
            continue
        shown = BRACKETS.sub("", hit["track"]).strip() or hit["track"]
        r |= {"videoId": hit["videoId"], "duration": hit["duration"],
              "shownTitle": title if lang in NATIVE_TITLES else shown,
              "shownArtist": artist if lang in NATIVE_TITLES else ", ".join(hit["artists"])}
        try:
            cands = karaoke_match.search(title, artist, float(hit["duration"]), lang)
        except Exception as e:
            print("ERR karaoke search", title, str(e)[:120], flush=True)
            time.sleep(30)
            continue
        time.sleep(4)  # paced: YouTube answers a search at this speed without limiting
        r["status"] = "searched" if cands else "nokaraoke"
        r["candidates"] = [c["video"] for c in cands]
        print("KARA " if cands else "none ", lang, title, "-", artist, f"({len(cands)} candidates)", flush=True)
        save(state)
    save(state)


# ---- 3-5: analyse, match, publish -----------------------------------------------------------------------

def publish(done: list[dict]) -> None:
    """Put matched songs live: featured.json, catalog and karaoke.json on the VPS; no stored music there."""
    items = storage.prepare_list()
    if not items:
        raise SystemExit("featured.json couldn't be read: nothing changed")
    by = {f.get("videoId"): f for f in items}
    for r in done:
        f = by.get(r["videoId"])
        if f:
            f.pop("hidden", None)
            f.update(title=r["shownTitle"], artist=r["shownArtist"], lang=r["lang"])
        else:
            items.append({"title": r["shownTitle"], "artist": r["shownArtist"], "lang": r["lang"], "videoId": r["videoId"]})
    storage.FEATURED_FILE.write_text("[\n" + ",\n".join("  " + json.dumps(x, ensure_ascii=False) for x in items) + "\n]\n")
    host, _ = remote._host_path()
    subprocess.run(["scp", "-q", *remote.SSH_OPTS.split(), str(storage.FEATURED_FILE), f"{host}:/tmp/lemo-featured-kf.json"], check=True, timeout=90)
    subprocess.run(["ssh", *remote.SSH_OPTS.split(), host, "cp /tmp/lemo-featured-kf.json ~/lemo/analyzer/featured.json && rm /tmp/lemo-featured-kf.json"],
                   check=True, timeout=90)
    local = catalog.load()
    entries = {f"yt-{r['videoId']}": {**local.get(f"yt-{r['videoId']}", {}), "title": r["shownTitle"], "artist": r["shownArtist"], "lang": r["lang"],
                                      "featured": True} for r in done}
    matches = {f"yt-{r['videoId']}": {"id": f"yt-{r['videoId']}", "title": r["shownTitle"], "artist": r["shownArtist"], "match": r["match"]} for r in done}
    remote.on_server(f"""
import json, os
from lemo_analyzer import catalog
from lemo_analyzer.config import CONFIG
new = json.loads({json.dumps(json.dumps(entries, ensure_ascii=False))})
cat = catalog.load()
for sid, e in new.items():
    cat[sid] = {{**cat.get(sid, {{}}), **e, **({{"plays": cat[sid]["plays"]}} if cat.get(sid, {{}}).get("plays") else {{}})}}
catalog._save(cat)
f = CONFIG.data_dir / "karaoke.json"
k = json.loads(f.read_text()) if f.exists() else {{}}
k.update(json.loads({json.dumps(json.dumps(matches, ensure_ascii=False))}))
tmp = f.with_name(f.name + ".kf")
tmp.write_text(json.dumps(k, indent=1))
os.replace(tmp, f)
print(len(new))
""", timeout=180)
    _, path = remote._host_path()
    for r in done:  # the music is not kept: the results play the karaoke video
        remote._ssh(f"rm -f {path}/yt-{r['videoId']}/backing.* ; rm -rf {path}/yt-{r['videoId']}/variants", timeout=60)
    remote._usage["at"] = 0


def process(state: dict, batch: list[dict]) -> None:
    for r in batch:
        r["sid"] = f"yt-{r['videoId']}"
        r["status"] = "queued"
        retrying(admin, "/api/add-link", {"url": f"https://www.youtube.com/watch?v={r['videoId']}", "title": r["shownTitle"],
                                          "artist": r["shownArtist"], "start": False})
    save(state)
    retrying(admin, "/api/start", {})
    pending = {r["sid"]: r for r in batch}
    while pending:
        time.sleep(30)
        try:
            q = {x["sid"]: x for x in admin("/api/state")["queue"]}
        except Exception as e:
            print(time.strftime("%H:%M"), "admin not answering:", e, flush=True)
            continue
        for sid, r in list(pending.items()):
            st = q.get(sid, {}).get("status")
            if st == "failed":
                r["status"] = "failed"
                r["error"] = (q[sid].get("error") or "")[:200]
                print("FAIL ", r["title"], r["error"], flush=True)
                try:
                    admin("/api/remove", {"sid": sid})
                except Exception:
                    pass
                del pending[sid]
            elif st == "done":
                del pending[sid]
                judge(state, r, q.get(sid, {}).get("karaoke"))
        save(state)
        blocked = [r for r in batch if r["status"] == "blocked"]
        if blocked and not pending:
            for tries in range(4):  # 30, 60, 90, 120 minutes
                print(time.strftime("%H:%M"), f"YouTube is limiting downloads: waiting {30 * (tries + 1)} min", flush=True)
                time.sleep(1800 * (tries + 1))
                for r in [r for r in blocked if r["status"] == "blocked"]:
                    judge(state, r)
                    save(state)
                if not any(r["status"] == "blocked" for r in blocked):
                    break
        if pending and not admin("/api/state").get("running"):
            retrying(admin, "/api/start", {})


def judge(state: dict, r: dict, admin_result: dict | None = None) -> None:
    sid = r["sid"]
    entry = catalog.load().get(sid)
    if not entry:
        r["status"] = "failed"
        r["error"] = "not in the catalog after analysis"
        return
    print("match", r["title"], "-", r["artist"], flush=True)
    if admin_result and admin_result.get("state") in ("matched", "none", "waiting"):
        # the admin panel already matched it (and wrote data/karaoke.part-admin.json and the VPS karaoke.json)
        st = admin_result["state"]
        if st == "waiting":
            r["status"], r["error"] = "blocked", "waiting for YouTube"
            return
        if st == "matched":
            r["match"] = {"video": admin_result["video"], "offset": admin_result["offset"]}
            r["status"] = "matched"
            print("  MATCH (admin)", r["match"]["video"], "offset", r["match"]["offset"], flush=True)
            return
        r["match"], r["status"] = None, "nomatch"
        print("  no match (admin): deleting", sid, flush=True)
        try:
            admin("/api/song/delete", {"sid": sid})
        except Exception as e:
            print("  could not delete:", e, flush=True)
            r["status"] = "nomatch-undeleted"
        return
    res = karaoke_match.match_song(sid, entry)
    r["match"] = res.get("match")
    errs = [str(c.get("error")) for c in res.get("candidates", []) if c.get("error")]
    if not r["match"] and errs and len(errs) >= len(res.get("candidates", [])):
        # every video failed to download (YouTube's bot check): that says nothing about the song
        r["status"] = "blocked"
        r["error"] = errs[0][:160]
        print("  YouTube refused the downloads; will try this song again later", flush=True)
        return
    if res.get("retry") or (res.get("error") and not res.get("match")):
        r["status"] = "failed"
        r["error"] = str(res.get("error"))[:200]
        return
    part = json.loads(PART.read_text()) if PART.exists() else {}
    part[sid] = res
    PART.write_text(json.dumps(part, indent=1))
    if r["match"]:
        r["status"] = "matched"
        print("  MATCH", r["match"]["video"], "offset", r["match"]["offset"], flush=True)
    else:
        r["status"] = "nomatch"
        print("  no match: deleting", sid, flush=True)
        try:
            admin("/api/song/delete", {"sid": sid})
        except Exception as e:
            print("  could not delete:", e, flush=True)
            r["status"] = "nomatch-undeleted"


def report(state: dict) -> None:
    langs = sorted({r["lang"] for r in state.values()})
    cols = ("have", "unresolved", "nokaraoke", "searched", "queued", "failed", "nomatch", "matched", "live")
    print("lang  " + "  ".join(f"{c:>10}" for c in cols))
    for L in langs:
        print(f"{L:5} " + "  ".join(f"{sum(1 for r in state.values() if r['lang'] == L and r['status'] == c):>10}" for c in cols))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--langs", default="", help="comma separated, default all")
    ap.add_argument("--per", type=int, default=100, help="the first N songs of each language's list")
    ap.add_argument("--chunk", type=int, default=5, help="songs analysed and matched at a time")
    ap.add_argument("--report", action="store_true")
    ap.add_argument("--until", default="", help="HH:MM: no new songs are started after this time")
    ap.add_argument("--prepare-only", action="store_true", help="only resolve songs and look for karaoke videos")
    a = ap.parse_args()
    state = load_state()
    if a.report:
        report(state)
        return
    langs = [x for x in a.langs.split(",") if x]
    rows = read_list(langs, a.per)
    if a.prepare_only:
        prepare(state, rows)
        report(state)
        return
    # the languages that rank easiest on Google (Filipino first) get two songs per round, the others one
    first = ("tl", "gw", "hr", "pa", "id", "ja")
    queues: dict[str, list] = {}
    for row in rows:
        queues.setdefault(row[0], []).append(row)
    order_rows = []
    while any(queues.values()):
        for lang in [*first, *sorted(k for k in queues if k not in first)]:
            for _ in range(2 if lang in first else 1):
                if queues.get(lang):
                    order_rows.append(queues[lang].pop(0))
    stop_at = None
    if a.until:
        h, m = map(int, a.until.split(":"))
        now = time.localtime()
        t = time.mktime((now.tm_year, now.tm_mon, now.tm_mday, h, m, 0, 0, 0, -1))
        stop_at = t if t > time.time() else t + 86400
    step = a.chunk * 3
    for g in range(0, len(order_rows), step):
        if stop_at and time.time() > stop_at:
            print("deadline reached", flush=True)
            break
        group = order_rows[g:g + step]
        prepare(state, group)  # resolved and looked up only when its turn comes
        todo = [state[f"{l}|{t}|{ar}"] for l, t, ar in group
                if state.get(f"{l}|{t}|{ar}", {}).get("status") in ("searched", "queued", "matched")]
        for i in range(0, len(todo), a.chunk):
            if stop_at and time.time() > stop_at:
                break
            batch = todo[i:i + a.chunk]
            # a matched song of an earlier, interrupted run is published again below
            process(state, [r for r in batch if r["status"] != "matched"])
            ready = [r for r in batch if r["status"] == "matched"]
            if ready:
                try:
                    retrying(publish, ready)
                    for r in ready:
                        r["status"] = "live"
                    print(time.strftime("%H:%M"), f"{len(ready)} live:", "; ".join(r["title"] for r in ready), flush=True)
                except Exception as e:
                    print("publish failed (matched songs stay for the next run):", e, flush=True)
            save(state)
        report(state)
    print("finished", flush=True)


if __name__ == "__main__":
    main()
