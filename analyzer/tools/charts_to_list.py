"""Real song lists from YouTube Music's own country charts (the top songs of each country), written as
lang|title|artist lines for tools/karaoke_first.list.txt. Only countries YouTube Music publishes a chart for.

  .venv/bin/python tools/charts_to_list.py > lines.txt
"""
from __future__ import annotations

import json
import re
import sys
import time
import urllib.request

CTX = lambda gl: {"client": {"clientName": "WEB_REMIX", "clientVersion": "1.20250101.01.00", "hl": "en", "gl": gl}}
COUNTRIES = {"TR": "tr", "RU": "ru", "EG": "ar", "SA": "ar", "AE": "ar", "MA": "ar", "TW": "zh", "HK": "zh", "TH": "th", "VN": "vi",
             "MY": "ms", "ID": "id", "PH": "tl", "PK": "ur", "BD": "bn", "KR": "ko", "JP": "ja", "BR": "pt", "MX": "es", "ES": "es",
             "FR": "fr", "IT": "it", "DE": "de", "NP": "ne", "GE": "ka"}


def post(ep: str, body: dict) -> dict:
    req = urllib.request.Request(f"https://music.youtube.com/youtubei/v1/{ep}?prettyPrint=false", json.dumps(body).encode(),
                                 {"Content-Type": "application/json", "Origin": "https://music.youtube.com", "User-Agent": "Mozilla/5.0"})
    return json.load(urllib.request.urlopen(req, timeout=30))


def walk(o):
    if isinstance(o, dict):
        if "musicResponsiveListItemRenderer" in o:
            yield o["musicResponsiveListItemRenderer"]
        for v in o.values():
            yield from walk(v)
    elif isinstance(o, list):
        for v in o:
            yield from walk(v)


def runs(col):
    return col.get("musicResponsiveListItemFlexColumnRenderer", {}).get("text", {}).get("runs", [])


def songs(d: dict) -> list[tuple[str, str]]:
    out = []
    for it in walk(d):
        cols = it.get("flexColumns", [])
        if len(cols) < 2 or not it.get("playlistItemData", {}).get("videoId"):
            continue
        title = "".join(r.get("text", "") for r in runs(cols[0]))
        info = [r.get("text", "") for r in runs(cols[1])]
        singers = info[: info.index(" • ")] if " • " in info else info
        artist = ", ".join(t for t in singers if t.strip(" ,&"))
        out.append((title, artist))
    return out


def main() -> None:
    for cc, lang in COUNTRIES.items():
        try:
            d = post("browse", {"context": CTX(cc), "browseId": "FEmusic_charts", "formData": {"selectedValues": [cc]}})
            s = json.dumps(d)
            head = re.findall(r'"title": ?\{"runs": ?\[\{"text": ?"([^"]+)"', s)[:1]
            if head and head[0] in ("Global", "India"):
                print(f"# {cc}: no chart", file=sys.stderr)
                continue
            pls = list(dict.fromkeys(re.findall(r'"browseId": ?"(VLPL[^"]+)"', s)))
            got: list[tuple[str, str]] = []
            for pl in pls[:2]:  # the country's top songs and top videos
                got += songs(post("browse", {"context": CTX(cc), "browseId": pl}))
                time.sleep(0.5)
        except Exception as e:
            print(f"# {cc}: {e}", file=sys.stderr)
            continue
        seen = set()
        n = 0
        for t, a in got:
            if (t, a) in seen or not t or not a:
                continue
            seen.add((t, a))
            print(f"{lang}|{t.replace('|', '/')}|{a.replace('|', '/')}")
            n += 1
        print(f"# {cc} ({lang}): {n}", file=sys.stderr)


if __name__ == "__main__":
    main()
