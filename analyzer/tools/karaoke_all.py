"""Match every song on the VPS to a karaoke video, then drop the stored music there.

Works on the VPS's own catalog (it has songs this Mac's catalog doesn't), skipping what is already
decided in the VPS's karaoke.json. A song is decided when it has a match, or when every video that was
looked at really was judged and none lines up (the site then plays the song's own video with your voice).
A song whose downloads failed (YouTube's bot check) is not decided: it is tried again later, and its music
stays on the VPS until it is.
Every few decided songs: the result is merged into the VPS's karaoke.json, and the decided songs'
backing music (backing.* and variants/backing_*) is deleted from the VPS. Nothing is downloaded for keeps.

  .venv/bin/python -u tools/karaoke_all.py [--shard K --workers N] [--only-vps]
  .venv/bin/python tools/karaoke_all.py --drop-decided      only delete the music of decided songs
"""
from __future__ import annotations

import argparse
import json
import shlex
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from lemo_analyzer import remote  # noqa: E402
import karaoke_match  # noqa: E402

DATA = ROOT / "data"


def vps_json(code_path: str) -> dict:
    out = remote.on_server(f"import json; print(json.dumps(json.load(open({code_path!r}))))", timeout=120)
    return json.loads(out)


def decided(r: dict) -> bool:
    if r.get("match"):
        return True
    if r.get("retry") or r.get("error"):
        return False
    cands = r.get("candidates") or []
    return not any(c.get("error") for c in cands)  # judged, nothing lined up (or no karaoke video exists)


def push(results: dict) -> None:
    """Merge the results into the VPS's karaoke.json, then delete the music of the decided songs."""
    slim = {i: {k: v for k, v in r.items() if k in ("id", "title", "artist", "candidates", "match", "retry", "error")} for i, r in results.items()}
    remote.on_server(f"""
import json, os
from lemo_analyzer.config import CONFIG
f = CONFIG.data_dir / "karaoke.json"
k = json.loads(f.read_text()) if f.exists() else {{}}
k.update(json.loads({json.dumps(json.dumps(slim, ensure_ascii=False))}))
tmp = f.with_name(f.name + ".ka")
tmp.write_text(json.dumps(k, indent=1))
os.replace(tmp, f)
print(len(k))
""", timeout=180)
    drop([i for i, r in results.items() if decided(r)])


def drop(ids: list[str]) -> None:
    _, path = remote._host_path()
    for i in range(0, len(ids), 40):
        rm = " ".join(f"{shlex.quote(path + '/' + s)}/backing.* {shlex.quote(path + '/' + s)}/variants/backing_*" for s in ids[i:i + 40])
        remote._ssh(f"rm -f {rm}", timeout=120)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--shard", type=int, default=0)
    ap.add_argument("--workers", type=int, default=1)
    ap.add_argument("--only-vps", action="store_true", help="songs that are not in this Mac's catalog (the other matchers do those)")
    ap.add_argument("--drop-decided", action="store_true")
    a = ap.parse_args()
    cat = vps_json("/home/wiecodes/lemo/data/catalog.json")
    done = vps_json("/home/wiecodes/lemo/data/karaoke.json")
    if a.drop_decided:
        ids = [i for i, r in done.items() if isinstance(r, dict) and decided(r) and i in cat]
        drop(ids)
        print("music dropped for", len(ids), "decided songs")
        return
    local = set(json.loads((DATA / "catalog.json").read_text()))
    todo = [i for i in cat if i.startswith("yt-") and not (isinstance(done.get(i), dict) and decided(done[i]))]
    if a.only_vps:
        todo = [i for i in todo if i not in local]
    todo = todo[a.shard::a.workers]
    print(len(todo), "songs to match", flush=True)
    part = DATA / f"karaoke.part-all{a.shard}.json"
    mine = json.loads(part.read_text()) if part.exists() else {}
    fresh: dict = {}
    blocked_in_a_row = 0
    for n, sid in enumerate(todo, 1):
        e = cat[sid]
        print(f"\n[{n}/{len(todo)}] {sid}  {e.get('title')} — {e.get('artist')}", flush=True)
        try:
            r = karaoke_match.match_song(sid, {**e, "duration": e.get("duration") or 0})
        except Exception as ex:
            r = {"id": sid, "error": str(ex)[:200]}
        r["id"] = sid
        mine[sid] = r
        part.write_text(json.dumps(mine, indent=1))
        if decided(r):
            blocked_in_a_row = 0
            fresh[sid] = r
            print("   ->", f"MATCH {r['match']['video']} offset {r['match']['offset']}s" if r.get("match") else "no karaoke that lines up", flush=True)
        else:
            blocked_in_a_row += 1
            wait = min(60, 5 * 2 ** blocked_in_a_row)  # minutes
            print(f"   -> not decided ({r.get('error') or 'downloads failed'}); waiting {wait} min", flush=True)
            time.sleep(wait * 60)
        if len(fresh) >= 8:
            try:
                push(fresh)
                fresh = {}
            except Exception as ex:
                print("push failed (kept for the next round):", ex, flush=True)
    if fresh:
        push(fresh)
    print("finished", flush=True)


if __name__ == "__main__":
    main()
