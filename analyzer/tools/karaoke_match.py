"""Find a karaoke / instrumental YouTube video for a song and work out how it lines up with the original.

For one song (or the first N): search YouTube, download each likely candidate's audio to a temp
folder, compare it with the song's own music (the stored backing stem) and keep the best one:
which video, how many seconds it starts later or earlier than the original, and how sure we are.
The downloads are deleted straight after; only the answer is kept (data/karaoke.json).

  .venv/bin/python tools/karaoke_match.py yt-S15GwOj_1us          one song
  .venv/bin/python tools/karaoke_match.py --first 10              the first ten songs
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import librosa
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from lemo_analyzer import config, youtube  # noqa: E402,F401  (config reads analyzer/.env: the YouTube cookies)

DATA = ROOT / "data"
OUT = DATA / "karaoke.json"
SR = 16000
HOP = 1600  # 0.1 s
FFMPEG = shutil.which("ffmpeg") or "ffmpeg"
GOOD = ("karaoke", "instrumental", "backing", "no vocals", "without vocals", "minus one", "off vocal", "sing king")
BAD = ("cover", "live", "reaction", "lesson", "tutorial", "remix", "slowed", "reverb", "nightcore", "8d",
       "with vocal", "backing vocal", "lead vocal", "guide vocal", "with melody", "duet with")
# channels whose uploads are the music alone (no lead or guide melody), tried first and preferred
PREFERRED = ("sing king", "sing2piano", "sing2guitar", "party tyme", "stingray", "saregama")
INDIAN = {"hi", "pa", "ur", "bn", "ta", "te", "ml", "kn", "mr", "gu", "hr", "gw", "bho"}


def preferred(c: dict) -> bool:
    return any(p in f"{c.get('channel') or ''} {c.get('title') or ''}".lower() for p in PREFERRED)
# accepted when the pieces of the song line up this well and the key is the same
MIN_SCORE = 0.62
MAX_DRIFT = 0.35  # seconds of disagreement between the start, middle and end of the song
MAX_OFFSET = 0.3  # a video that starts with LESS than the original can't be played from the original's start
VPS = "wiecodes@143.244.128.206"
VPS_SONGS = "/var/www/lemo-songs"


def run(cmd: list[str], timeout: float = 300) -> str:
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if r.returncode != 0:
        raise RuntimeError((r.stderr.strip().splitlines() or ["failed"])[-1])
    return r.stdout


def decode(src: Path, dst: Path) -> None:
    run([FFMPEG, "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", str(SR), str(dst)])


def chroma(wav: Path) -> np.ndarray:
    y, _ = librosa.load(str(wav), sr=SR, mono=True)
    c = librosa.feature.chroma_stft(y=y, sr=SR, hop_length=HOP, n_fft=4096, tuning=0.0)
    c = c / (np.linalg.norm(c, axis=0, keepdims=True) + 1e-9)
    return c  # (12, frames)


def best_lag(a: np.ndarray, b: np.ndarray, max_lag: int) -> tuple[int, float]:
    """Lag (frames) at which b lines up with a, and the mean agreement there. b[t] ~ a[t + lag]."""
    best = (0, -1.0)
    n = min(a.shape[1], b.shape[1])
    for lag in range(-max_lag, max_lag + 1):
        if lag >= 0:
            x, y = a[:, lag:n], b[:, : n - lag]
        else:
            x, y = a[:, : n + lag], b[:, -lag:n]
        m = min(x.shape[1], y.shape[1])
        if m < 200:
            continue
        s = float((x[:, :m] * y[:, :m]).sum(0).mean())
        if s > best[1]:
            best = (lag, s)
    return best


def compare(orig: np.ndarray, cand: np.ndarray) -> dict:
    """How the candidate lines up with the original: key, start offset and agreement."""
    max_lag = int(40 / 0.1)
    # whole song, all twelve keys, coarse: the key is the rotation that agrees best
    coarse = [(k, *best_lag(orig[:, ::2], np.roll(cand, k, axis=0)[:, ::2], max_lag // 2)) for k in range(12)]
    k, lag2, s = max(coarse, key=lambda r: r[2])
    lag = lag2 * 2
    # the same offset checked in three stretches (start, middle, end): equal in all three means the same tempo
    cand = np.roll(cand, k, axis=0)
    parts = []
    n = min(orig.shape[1], cand.shape[1])
    for i in range(3):
        a0, a1 = int(n * (0.05 + i * 0.3)), int(n * (0.35 + i * 0.3))
        sub_o = orig[:, a0:a1]
        sub_c = cand[:, max(0, a0 - lag): max(0, a0 - lag) + (a1 - a0)] if True else None
        l, sc = best_lag(sub_o, sub_c, int(6 / 0.1)) if sub_c is not None and sub_c.shape[1] > 200 else (0, 0.0)
        parts.append((lag + l, sc))
    offs = [p[0] * 0.1 for p in parts]
    score = float(np.mean([p[1] for p in parts]))
    return {"keyShift": int(k), "offset": round(float(np.median(offs)), 2), "drift": round(float(max(offs) - min(offs)), 2), "score": round(score, 3)}


def refine(orig_wav: Path, cand_wav: Path, offset: float) -> float:
    """The offset to 0.01 s: cross-correlate the two onset curves around the coarse answer."""
    def onsets(p: Path) -> np.ndarray:
        y, _ = librosa.load(str(p), sr=SR, mono=True)
        return librosa.onset.onset_strength(y=y, sr=SR, hop_length=160, n_fft=1024)
    a, b = onsets(orig_wav), onsets(cand_wav)
    best = (offset, -1e9)
    for step in range(-25, 26):  # +-0.25 s in 0.01 s
        o = offset + step * 0.01
        lag = int(round(o * 100))  # frames of 0.01 s: orig time = cand time + o
        x = a[max(0, lag):] if lag >= 0 else a
        y = b[: len(x)] if lag >= 0 else b[-lag:]
        m = min(len(x), len(y))
        if m < 1000:
            continue
        x, y = x[:m] - x[:m].mean(), y[:m] - y[:m].mean()
        sc = float((x * y).sum() / (np.linalg.norm(x) * np.linalg.norm(y) + 1e-9))
        if sc > best[1]:
            best = (o, sc)
    return round(best[0], 2)


def search(title: str, artist: str | None, duration: float, lang: str | None = None) -> list[dict]:
    name = f"{title} {artist or ''}".strip()
    # the channels with music-only versions first (Saregama for Indian songs), then a plain search
    queries = [f"{name} Saregama karaoke"] if lang in INDIAN else [f"{name} Sing King karaoke", f"{name} Stingray karaoke"]
    queries.append(f"{name} karaoke instrumental")
    found, seen = [], set()
    for q in queries:
        try:
            out = run([*youtube._base(), "-J", "--flat-playlist", f"ytsearch8:{q}"], timeout=120)
        except Exception:
            continue
        for e in json.loads(out).get("entries") or []:
            t = (e.get("title") or "").lower()
            d = float(e.get("duration") or 0)
            c = {"video": e.get("id"), "title": e.get("title"), "channel": e.get("channel") or e.get("uploader"), "duration": d}
            if not c["video"] or c["video"] in seen or any(b in t for b in BAD):
                continue
            if not (any(g in t for g in GOOD) or preferred(c)):
                continue
            if not duration * 0.8 <= d <= duration * 1.3 + 30:
                continue
            seen.add(c["video"])
            found.append(c)
    found.sort(key=lambda c: not preferred(c))  # (stable: each keeps its search order)
    return found[:6]


def embeddable(video: str) -> bool:
    try:
        meta = json.loads(run([*youtube._base(), "-J", f"https://www.youtube.com/watch?v={video}"], timeout=120))
        return meta.get("playable_in_embed") is not False
    except Exception:
        return False


def match_song(song_id: str, entry: dict) -> dict:
    d = DATA / "songs" / song_id
    backing = d / "backing.m4a"
    fetched = None
    if not backing.exists():  # on the VPS only: a copy, deleted when done
        fetched = Path(tempfile.mkdtemp(prefix="karaoke-src-"))
        backing = fetched / "backing.m4a"
        err = None
        for wait in (0, 20, 60, 180):  # the server sometimes closes a connection: try again a little later
            time.sleep(wait)
            try:
                run(["scp", "-q", "-o", "BatchMode=yes", f"{VPS}:{VPS_SONGS}/{song_id}/backing.m4a", str(backing)], timeout=300)
                err = None
                break
            except Exception as e:
                err = e
        if err:
            shutil.rmtree(fetched, ignore_errors=True)
            return {"id": song_id, "retry": True, "error": f"no music: {err}"}
    result = {"id": song_id, "title": entry.get("title"), "artist": entry.get("artist"), "candidates": []}
    with tempfile.TemporaryDirectory(prefix="karaoke-") as tmp:
        tmp = Path(tmp)
        decode(backing, tmp / "orig.wav")
        orig = chroma(tmp / "orig.wav")
        for c in search(entry.get("title") or "", entry.get("artist"), float(entry.get("duration") or 0), entry.get("lang")):
            try:
                run([*youtube._base(), "-f", "bestaudio", "-o", str(tmp / "cand.%(ext)s"), f"https://www.youtube.com/watch?v={c['video']}"], timeout=300)
                src = next(tmp.glob("cand.*"))
                decode(src, tmp / "cand.wav")
                m = compare(orig, chroma(tmp / "cand.wav"))
                if m["keyShift"] == 0 and m["score"] >= MIN_SCORE:
                    m["offset"] = refine(tmp / "orig.wav", tmp / "cand.wav", m["offset"])
                c.update(m)
            except Exception as e:
                c["error"] = str(e)[:120]
            for f in tmp.glob("cand.*"):
                f.unlink()
            result["candidates"].append(c)
    if fetched:
        shutil.rmtree(fetched, ignore_errors=True)
    cands = result["candidates"]
    if cands and all("error" in c for c in cands):  # every candidate failed (YouTube refusing downloads): not a verdict
        result["retry"] = True
        result["error"] = "downloads blocked: " + str(cands[0].get("error"))[:100]
        return result
    ok = [c for c in result["candidates"] if "score" in c and c["keyShift"] == 0 and c["score"] >= MIN_SCORE and c["drift"] <= MAX_DRIFT and c["offset"] <= MAX_OFFSET]
    ok.sort(key=lambda c: (not preferred(c), -c["score"]))  # a music-only channel's version first
    for c in ok:
        if embeddable(c["video"]):
            result["match"] = c
            break
    return result


def merge(write: bool) -> dict:
    """karaoke.json plus every worker's part file (a part is newer, so it wins)."""
    out = json.loads(OUT.read_text()) if OUT.exists() else {}
    for f in sorted(OUT.parent.glob("karaoke.part*.json")):
        out.update(json.loads(f.read_text()))
    if write:
        OUT.write_text(json.dumps(out, indent=1))
        print(f"{len(out)} songs, {sum(1 for r in out.values() if r.get('match'))} matched")
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--first", type=int, default=0)
    ap.add_argument("--workers", type=int, default=1, help="how many matchers run at once (each is started with its own --shard 0..n-1)")
    ap.add_argument("--shard", type=int, default=0)
    ap.add_argument("--merge", action="store_true", help="write karaoke.json from the workers' part files")
    ap.add_argument("--all", action="store_true", help="every song (resumes where it stopped)")
    a = ap.parse_args()
    cat = json.loads((DATA / "catalog.json").read_text())
    if a.merge:
        merge(write=True)
        return
    done = merge(write=False)
    part = OUT.with_name(f"karaoke.part{a.shard}.json") if a.workers > 1 else OUT
    mine = json.loads(part.read_text()) if part.exists() else {}
    if a.all:  # every song, in the order of the catalog, skipping what is already done
        ids = [i for i in cat if i.startswith("yt-") and (i not in done or done[i].get("retry") or str(done[i].get("error", "")).startswith("no music: scp"))]
    else:
        ids = a.ids or [i for i in cat if (DATA / "songs" / i / "backing.m4a").exists()][: a.first]
    if a.workers > 1:  # the songs are shared out between the workers
        ids = ids[a.shard :: a.workers]
    for i in ids:
        print(f"\n{i}  {cat[i].get('title')} — {cat[i].get('artist')}", flush=True)
        wait = 15 * 60
        while True:
            try:
                r = match_song(i, cat[i])
            except Exception as e:  # one bad song never stops the run
                r = {"id": i, "error": str(e)[:200]}
            if r.get("retry") and "blocked" in str(r.get("error")):
                # YouTube is refusing downloads: nothing is recorded for this song; wait (15, 30, 60 min) and try it again
                print(f"   blocked by YouTube: waiting {wait // 60} min", flush=True)
                time.sleep(wait)
                wait = min(wait * 2, 3600)
                continue
            break
        for c in r.get("candidates", []):
            print(f"   {c['video']}  {c.get('title','')[:60]!r:64} key {c.get('keyShift')} offset {c.get('offset')}s drift {c.get('drift')} score {c.get('score')} {c.get('error','')}", flush=True)
        print("   ->", ("MATCH " + r["match"]["video"] + f" offset {r['match']['offset']}s") if r.get("match") else "no match", flush=True)
        mine[i] = r
        part.write_text(json.dumps(mine, indent=1))


if __name__ == "__main__":
    main()
