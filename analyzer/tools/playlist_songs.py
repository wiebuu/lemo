"""Songs of the playlists YouTube Music finds for "top <language> songs" (read-only, nothing downloaded), as
lang|title|artist lines for tools/karaoke_first.list.txt. The filler later checks each one again on YouTube Music.

  .venv/bin/python tools/playlist_songs.py ta,te,mr > lines.txt
"""
from __future__ import annotations

import json
import re
import sys
import time

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
from charts_to_list import CTX, post, songs  # noqa: E402

NAMES = {"ta": "Tamil", "te": "Telugu", "mr": "Marathi", "gu": "Gujarati", "kn": "Kannada", "ml": "Malayalam", "ne": "Nepali",
         "ka": "Georgian", "gw": "Garhwali", "hr": "Haryanvi", "pa": "Punjabi", "bn": "Bengali", "ur": "Urdu", "hi": "Hindi", "en": "English", "ja": "Japanese", "ko": "Korean", "id": "Indonesian", "es": "Spanish", "pt": "Portuguese", "fr": "French", "it": "Italian", "de": "German", "tl": "Filipino", "vi": "Vietnamese", "th": "Thai", "ms": "Malay", "zh": "Chinese", "ru": "Russian", "ar": "Arabic", "tr": "Turkish"}
QUERIES = ("top 100 {} songs", "{} hit songs", "best {} songs of all time", "{} evergreen hits", "most popular {} songs")


def playlists(query: str) -> list[tuple[str, str]]:
    d = post("search", {"context": CTX("IN"), "query": query})
    out = []

    def walk(o):
        if isinstance(o, dict):
            if "musicResponsiveListItemRenderer" in o:
                it = o["musicResponsiveListItemRenderer"]
                bid = it.get("navigationEndpoint", {}).get("browseEndpoint", {}).get("browseId", "")
                if bid.startswith("VL"):
                    cols = it.get("flexColumns", [])
                    title = "".join(r.get("text", "") for r in cols[0].get("musicResponsiveListItemFlexColumnRenderer", {}).get("text", {}).get("runs", [])) if cols else ""
                    out.append((bid, title))
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)

    walk(d)
    return out


def main() -> None:
    for lang in sys.argv[1].split(","):
        name = NAMES[lang]
        seen, lists = set(), []
        for q in QUERIES:
            try:
                for bid, title in playlists(q.format(name)):
                    if bid not in seen and name.lower() in title.lower():
                        seen.add(bid)
                        lists.append((bid, title))
            except Exception as e:
                print(f"# {lang} search: {e}", file=sys.stderr)
            time.sleep(0.5)
        got, ok = [], set()
        for bid, title in lists[:8]:
            try:
                s = songs(post("browse", {"context": CTX("IN"), "browseId": bid}))
            except Exception as e:
                print(f"# {lang} {title}: {e}", file=sys.stderr)
                continue
            print(f"# {lang} playlist {title!r}: {len(s)}", file=sys.stderr)
            got += s
            time.sleep(0.5)
        n = 0
        for t, a in got:
            if (t, a) in ok or not t or not a:
                continue
            ok.add((t, a))
            print(f"{lang}|{t.replace('|', '/')}|{a.replace('|', '/')}")
            n += 1
        print(f"# {lang}: {n} songs from {len(lists)} playlists", file=sys.stderr)


if __name__ == "__main__":
    main()
