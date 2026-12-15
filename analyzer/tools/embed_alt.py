"""
Songs whose own YouTube video won't play on other sites get another upload of the same recording
that does, lined up to the song's timing.

Which songs: those whose video has embedding switched off (YouTube's oEmbed answers 401), and
those visitors' players refused (the site reports them: data/embed_fail.json on the VPS).
For each, uploads of the same song are searched ("official audio", "lyrics", plain), each one's
sound is compared with the song's own video (chroma, as in karaoke_match.py), and the best one
that matches all the way through, in the same key, and plays on other sites is kept with its
offset (song time = its time + offset).

    .venv/bin/python tools/embed_alt.py            # check, match, and send the result to the VPS
    .venv/bin/python tools/embed_alt.py --no-sync  # keep it here
    .venv/bin/python tools/embed_alt.py yt-xxxx    # just these songs

Output: data/embed_alt.json  {song id: {title, artist, reason, candidates, match?}}
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import karaoke_match as km  # noqa: E402

DATA = km.DATA
OUT = DATA / "embed_alt.json"
VPS = km.VPS
MIN_SCORE = 0.75  # the same recording, both full songs: they agree closely
BAD = ("karaoke", "instrumental", "cover", "live", "remix", "slowed", "reverb", "sped", "nightcore", "8d", "reaction",
       "lesson", "tutorial", "1 hour", "lofi", "lo-fi", "mashup", "jukebox", "female version", "male version", "unplugged")
REFUSED = {"100", "101", "150", "152", "153"}  # the codes of a video that won't play on other sites


def plays_elsewhere(video: str) -> int:
    """YouTube's oEmbed answer: 200 plays on other sites, 401 embedding is off, 404 gone."""
    try:
        urllib.request.urlopen(f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={video}&format=json", timeout=20)
        return 200
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:
        return 0


def vps_json(name: str) -> dict:
    with tempfile.TemporaryDirectory() as tmp:
        dst = Path(tmp) / name
        r = subprocess.run(["scp", "-q", "-o", "BatchMode=yes", f"{VPS}:lemo/data/{name}", str(dst)], capture_output=True)
        return json.loads(dst.read_text()) if r.returncode == 0 and dst.exists() else {}


def search(title: str, artist: str | None, duration: float, skip: set[str]) -> list[dict]:
    seen, found = set(skip), []
    for q in (f"{title} {artist or ''} official audio", f"{title} {artist or ''} lyrics", f"{title} {artist or ''}"):
        out = km.run([*km.youtube._base(), "-J", "--flat-playlist", f"ytsearch8:{q.strip()}"], timeout=120)
        for e in json.loads(out).get("entries") or []:
            v, t, d = e.get("id"), (e.get("title") or "").lower(), float(e.get("duration") or 0)
            if not v or v in seen or any(b in t for b in BAD) or not abs(d - duration) <= duration * 0.08 + 10:
                continue
            seen.add(v)
            found.append({"video": v, "title": e.get("title"), "channel": e.get("channel") or e.get("uploader"), "duration": d})
    return found


def download(video: str, tmp: Path, name: str) -> Path:
    km.run([*km.youtube._base(), "-f", "bestaudio", "-o", str(tmp / f"{name}.%(ext)s"), f"https://www.youtube.com/watch?v={video}"], timeout=300)
    src = next(tmp.glob(f"{name}.*"))
    wav = tmp / f"{name}.wav"
    km.decode(src, wav)
    src.unlink()
    return wav


def match_song(song_id: str, entry: dict, failed: set[str]) -> dict:
    result = {"id": song_id, "title": entry.get("title"), "artist": entry.get("artist"), "candidates": []}
    with tempfile.TemporaryDirectory(prefix="embed-alt-") as tmp:
        tmp = Path(tmp)
        try:
            orig_wav = download(song_id[3:], tmp, "orig")
        except Exception as e:
            return {**result, "retry": True, "error": f"downloads blocked: {str(e)[:100]}"}
        orig = km.chroma(orig_wav)
        dur = float(entry.get("duration") or len(orig) / 10)
        for c in search(entry.get("title") or "", entry.get("artist"), dur, {song_id[3:]} | failed)[:6]:
            if plays_elsewhere(c["video"]) != 200:
                c["error"] = "not on other sites"
                result["candidates"].append(c)
                continue
            try:
                wav = download(c["video"], tmp, "cand")
                m = km.compare(orig, km.chroma(wav))
                if m["keyShift"] == 0 and m["score"] >= MIN_SCORE:
                    m["offset"] = km.refine(orig_wav, wav, m["offset"])
                c.update(m)
                wav.unlink()
            except Exception as e:
                c["error"] = str(e)[:120]
            result["candidates"].append(c)
            if c.get("score", 0) >= 0.9 and c.get("keyShift") == 0 and c.get("drift", 9) <= km.MAX_DRIFT and c.get("offset", 9) <= km.MAX_OFFSET:
                break  # as good as it gets
    tried = [c for c in result["candidates"] if c.get("error") != "not on other sites"]
    if tried and all("error" in c for c in tried):
        return {**result, "retry": True, "error": "downloads blocked: " + str(tried[0]["error"])[:100]}
    ok = [c for c in tried if "score" in c and c["keyShift"] == 0 and c["score"] >= MIN_SCORE and c["drift"] <= km.MAX_DRIFT and c["offset"] <= km.MAX_OFFSET]
    if ok:
        result["match"] = max(ok, key=lambda c: c["score"])
    return result


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--no-sync", action="store_true", help="don't send embed_alt.json to the VPS")
    a = ap.parse_args()
    cat = vps_json("catalog.json") or json.loads((DATA / "catalog.json").read_text())
    done = json.loads(OUT.read_text()) if OUT.exists() else {}
    fails = vps_json("embed_fail.json")
    if a.ids:
        todo = {i: "asked" for i in a.ids}
    else:
        ids = [i for i in cat if i.startswith("yt-")]
        with ThreadPoolExecutor(12) as ex:
            codes = dict(zip(ids, ex.map(lambda i: plays_elsewhere(i[3:]), ids)))
        todo = {i: "embedding off" for i, c in codes.items() if c == 401}
        for i, r in fails.items():
            if i in cat and (REFUSED & set(r.get("codes", {}))):
                todo.setdefault(i, "refused in visitors' players")
        # a song already given another upload is looked at again only if that one is refused now
        for i, r in done.items():
            m = r.get("match")
            if m and plays_elsewhere(m["video"]) != 200:
                todo[i] = "its other upload stopped playing"
        todo = {i: why for i, why in todo.items() if i not in done or done[i].get("retry") or why == "its other upload stopped playing"}
    print(f"{len(todo)} songs to find another upload for", flush=True)
    for i, why in todo.items():
        entry = cat.get(i, {})
        print(f"\n{i}  {entry.get('title')} — {entry.get('artist')}  ({why})", flush=True)
        failed = {done[i]["match"]["video"]} if done.get(i, {}).get("match") else set()
        wait = 15 * 60
        while True:
            try:
                r = match_song(i, entry, failed)
            except Exception as e:
                r = {"id": i, "error": str(e)[:200], "retry": True}
            if r.get("retry") and "blocked" in str(r.get("error")):
                print(f"   blocked by YouTube: waiting {wait // 60} min", flush=True)
                time.sleep(wait)
                wait = min(wait * 2, 3600)
                continue
            break
        r["reason"] = why
        for c in r.get("candidates", []):
            print(f"   {c['video']}  {str(c.get('title'))[:60]!r:64} key {c.get('keyShift')} offset {c.get('offset')}s drift {c.get('drift')} score {c.get('score')} {c.get('error', '')}", flush=True)
        print("   ->", f"USE {r['match']['video']} offset {r['match']['offset']}s" if r.get("match") else "none found", flush=True)
        done[i] = r
        OUT.write_text(json.dumps(done, indent=1))
    if not a.no_sync and OUT.exists():
        subprocess.run(["scp", "-q", "-o", "BatchMode=yes", str(OUT), f"{VPS}:lemo/data/embed_alt.json"], check=True)
        print("sent to the VPS", flush=True)


if __name__ == "__main__":
    main()
