"""Light catalog: every song of tools/karaoke_first.list.txt resolved to its studio recording on YouTube Music,
written to data/light.json (id, title, artist, lang) for the site to list before the song is analysed.
Opening a listed song asks for it; the analysis and karaoke match happen later in the background queue.
Only YouTube Music searches (one per song, paced); nothing is downloaded. Resumable: data/light_state.json.

  .venv/bin/python -u tools/light_catalog.py [--max 5000]
  (then copy data/light.json to ~/lemo/data/light.json on the VPS)
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import karaoke_first as kf  # noqa: E402

STATE = ROOT / "data" / "light_state.json"
OUT = ROOT / "data" / "light.json"


def write(state: dict, rows: list, limit: int) -> int:
    seen, out = set(), []
    for lang, title, artist in rows:
        r = state.get(f"{lang}|{title}|{artist}")
        if not r or r["id"] in seen:
            continue
        seen.add(r["id"])
        out.append(r)
        if len(out) >= limit:
            break
    tmp = OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(out, ensure_ascii=False))
    tmp.replace(OUT)
    return len(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--max", type=int, default=5000)
    a = ap.parse_args()
    rows = kf.read_list(None, 10**6)
    # round-robin over the languages so every country is covered early
    queues: dict[str, list] = {}
    for r in rows:
        queues.setdefault(r[0], []).append(r)
    order = []
    while any(queues.values()):
        for lang in sorted(queues):
            if queues[lang]:
                order.append(queues[lang].pop(0))
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    have, have_ids = kf.existing(), kf.ids_have()
    done = 0
    from concurrent.futures import ThreadPoolExecutor

    def resolve(row):
        lang, title, artist = row
        key = f"{lang}|{title}|{artist}"
        if (kf.n(kf.BRACKETS.sub("", title)), kf.n(artist.split(",")[0])) in have:
            return key, None, True
        singers = [x.strip() for x in artist.split(",") if x.strip()]
        try:
            hit = kf.pick(kf.music_search(f"{title} {artist}", *kf.LOCALE[lang]), title, singers, lang)
        except Exception:
            time.sleep(5)
            return key, None, False  # tried again on the next run
        time.sleep(0.3)
        sid = f"yt-{hit['videoId']}" if hit else None
        if not hit or sid in have_ids:
            return key, None, True
        shown = kf.BRACKETS.sub("", hit["track"]).strip() or hit["track"]
        return key, {"id": sid, "title": title if lang in kf.NATIVE_TITLES else shown,
                     "artist": artist if lang in kf.NATIVE_TITLES else ", ".join(hit["artists"]),
                     "lang": lang, "duration": hit["duration"]}, True

    todo = [r for r in order if f"{r[0]}|{r[1]}|{r[2]}" not in state]
    with ThreadPoolExecutor(4) as pool:
        for i in range(0, len(todo), 100):
            for key, val, ok in pool.map(resolve, todo[i:i + 100]):
                if ok:
                    state[key] = val
            done += 100
            STATE.write_text(json.dumps(state, ensure_ascii=False))
            print(time.strftime("%H:%M"), done, "searched;", write(state, order, a.max), "songs listed", flush=True)
    STATE.write_text(json.dumps(state, ensure_ascii=False))
    print("finished:", write(state, order, a.max), "songs in data/light.json", flush=True)


if __name__ == "__main__":
    main()
