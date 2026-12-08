"""Today's top: each singer's best take of each song today, the best 100 kept, so anyone can open
the full result — and hear how they sang it, if the singer shared their voice (a voice
kept private is still saved: its singer can play it, and so can Lemody's admin panel).

Storage stays small: a take that drops out of the 100 (or is from an earlier day) is
deleted, files and all. A day runs midnight to midnight, India time."""

from __future__ import annotations

import gzip
import hashlib
import hmac
import json
import secrets
import time
import shutil
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import userdata
from .config import CONFIG, FFMPEG

IST = timezone(timedelta(hours=5, minutes=30))
MIN_SECONDS = 45  # at least 45 seconds of the song
EASY_MIN_SCORE = 0.5  # on easy, a take needs at least 50
MIN_SCORE = 0.35  # on normal and strict, at least 35
# of the time the original singer sings in the part you sang, how much you must sing too
# (the same on every difficulty; a chorus you mostly sat out doesn't count)
SUNG_SHARE = {100: 0.5, 50: 0.5, 25: 0.5}
VOICE = "voice.m4a"
PRIVATE = "private"  # marker: the voice is kept for its singer only
COVER = "cover.m4a"  # the whole song with the singer's voice in it (made on first download)
FRAMES = "frames.json.gz"


class Rejected(Exception):
    pass


def today() -> str:
    return datetime.now(IST).date().isoformat()


def resets_at() -> float:
    """When today's top starts again (unix seconds)."""
    now = datetime.now(IST)
    return (now.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)).timestamp()


def root() -> Path:
    d = CONFIG.data_dir / "top"
    d.mkdir(parents=True, exist_ok=True)
    return d


def take_dir(take_id: str) -> Path:
    if not take_id.isalnum():
        raise Rejected("invalid take")
    return root() / take_id


def _delete(ids: list[str]) -> None:
    for i in ids:
        if i.isalnum():
            shutil.rmtree(root() / i, ignore_errors=True)


def tidy() -> None:
    """Drop earlier days, and any files the database no longer lists (e.g. after a crash)."""
    _delete(userdata.top_prune(today()))
    keep = userdata.top_ids()
    for d in root().iterdir():
        if d.name in keep:
            continue
        if d.is_dir():
            shutil.rmtree(d, ignore_errors=True)
        else:
            d.unlink(missing_ok=True)


def check(uid: str, score: float, song_id: str | None = None) -> dict:
    return userdata.top_rank(today(), uid, score, song_id)


def _frames(raw: bytes) -> dict:
    """{t, m, c, l}: the pitch line, as parallel lists (checked, then kept gzipped)."""
    try:
        f = json.loads(raw)
        n = len(f["t"])
        if not (10 <= n <= 200_000) or any(len(f[k]) != n for k in ("m", "c")) or ("l" in f and len(f["l"]) != n):
            raise ValueError
        return f
    except Exception as e:
        raise Rejected("the pitch line couldn't be read") from e


def _encode(voice_wav: Path, d: Path) -> None:
    """The voice as small AAC (plays in every browser): ~0.5 MB a minute."""
    r = subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(voice_wav), "-ac", "1", "-ar", "24000",
                        "-c:a", "aac", "-b:a", "48k", "-movflags", "+faststart", str(d / (VOICE + ".tmp.m4a"))],
                       capture_output=True, timeout=120)
    tmp = d / (VOICE + ".tmp.m4a")
    if r.returncode != 0 or not tmp.exists():
        tmp.unlink(missing_ok=True)
        raise Rejected("the recording couldn't be read")
    tmp.replace(d / VOICE)
    (d / COVER).unlink(missing_ok=True)  # made again from the new voice


def vocal_spans(notes: list[dict]) -> list[list[float]]:
    """When the original singer sings: their notes joined into spans (gaps under 0.15 s closed)."""
    out: list[list[float]] = []
    for n in sorted((n for n in notes if n.get("sung", True)), key=lambda n: n["startTime"]):
        a, b = float(n["startTime"]), float(n["endTime"])
        if out and a - out[-1][1] < 0.15:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return [[round(a, 2), round(b, 2)] for a, b in out]


def sung_share(frames: dict, spans: list[list[float]], start: float, end: float) -> float:
    """Of the time the original singer sings between start and end, the share the singer sang
    too (a pitch heard while the original sings). 0 when the original doesn't sing there."""
    part = [(max(a, start), min(b, end)) for a, b in spans if b > start and a < end]
    total = sum(b - a for a, b in part)
    if total <= 0:
        return 0.0
    ts, ms = frames["t"], frames["m"]
    gaps = sorted(ts[i + 1] - ts[i] for i in range(min(len(ts) - 1, 2000)) if ts[i + 1] > ts[i])
    step = min(0.05, max(0.005, gaps[len(gaps) // 2])) if gaps else 0.01
    i, n = 0, 0
    for t, m in sorted((t, m) for t, m in zip(ts, ms) if m is not None):
        while i < len(part) and part[i][1] < t:
            i += 1
        if i == len(part):
            break
        if part[i][0] <= t <= part[i][1]:
            n += 1
    return min(1.0, n * step / total)


def add(uid: str, meta: dict, frames_raw: bytes, voice_wav: Path | None = None, spans: list[list[float]] | None = None) -> dict:
    """Keep a take if it makes today's 100 (the voice only if the singer shares it, now or
    later). Returns {rank, id} (rank None: it didn't make it)."""
    score, seconds = meta.get("score"), meta.get("seconds")
    if not isinstance(score, (int, float)) or not 0 <= score <= 1:
        raise Rejected("invalid score")
    if not isinstance(seconds, (int, float)) or seconds < MIN_SECONDS or seconds > 1200:
        raise Rejected(f"a take needs at least {MIN_SECONDS} seconds of the song")
    tol = meta.get("toleranceCents", 50)
    if not isinstance(tol, (int, float)) or tol > 100 or tol <= 0:
        raise Rejected("invalid difficulty")
    if tol >= 100 and score < EASY_MIN_SCORE:
        raise Rejected(f"on easy, a take needs at least {round(EASY_MIN_SCORE * 100)} for today's top")
    if score < MIN_SCORE:
        raise Rejected(f"a take needs a score of at least {round(MIN_SCORE * 100)} for today's top")
    day = today()
    if not isinstance(meta.get("songId"), str) or not meta["songId"]:
        raise Rejected("which song?")
    frames = _frames(frames_raw)
    if spans is not None:
        need = SUNG_SHARE.get(int(tol), 0.5)
        start, end = _num(meta.get("from"), 0), _num(meta.get("to"), 0)
        if sung_share(frames, spans, start, end) < need:
            raise Rejected(f"sing at least {round(need * 100)}% of the original singer's lines in the part you sang to make today's top")
    if userdata.top_rank(day, uid, float(score), meta["songId"])["rank"] is None:
        return {"rank": None, "id": None}
    take_id = secrets.token_hex(8)
    d = take_dir(take_id)
    d.mkdir(parents=True)
    try:
        if voice_wav is not None:
            _encode(voice_wav, d)
        (d / FRAMES).write_bytes(gzip.compress(json.dumps(frames, separators=(",", ":")).encode()))
        keep = {k: meta.get(k) for k in ("from", "to", "start", "keyOffset", "scores", "toleranceCents", "scoringMode")}
        rank, gone = userdata.top_add({"id": take_id, "day": day, "uid": uid, "songId": meta["songId"], "title": meta.get("title"),
                                       "artist": meta.get("artist"), "score": float(score), "seconds": float(seconds), "meta": keep})
    except Exception:
        shutil.rmtree(d, ignore_errors=True)
        raise
    _delete(gone)
    return {"rank": rank, "id": take_id if rank else None}


def add_voice(uid: str, take_id: str, voice_wav: Path | None = None, private: bool = False) -> None:
    """The singer's voice for their take on today's top: shared with everyone, or kept
    private (then only they can play it). With no recording, only the choice changes."""
    d = take_dir(take_id)
    if userdata.top_owner(take_id) != uid or not d.exists():
        raise Rejected("this take is no longer in today's top")
    if voice_wav is not None:
        _encode(voice_wav, d)
    elif not (d / VOICE).exists():
        raise Rejected("send the recording")
    if private:
        (d / PRIVATE).touch()
    else:
        (d / PRIVATE).unlink(missing_ok=True)


def has_voice(take_id: str) -> bool:
    """A voice everyone may hear."""
    d = take_dir(take_id)
    return (d / VOICE).exists() and not (d / PRIVATE).exists()


def voice_private(take_id: str) -> bool:
    """A voice its singer kept for themselves."""
    d = take_dir(take_id)
    return (d / VOICE).exists() and (d / PRIVATE).exists()


def can_hear(take_id: str, uid: str | None) -> bool:
    """Everyone hears a shared voice; a private one only its singer (uid None: Lemody's admin)."""
    if has_voice(take_id):
        return True
    return voice_private(take_id) and (uid is None or userdata.top_owner(take_id) == uid)


def get(take_id: str) -> dict | None:
    e = userdata.top_get(take_id)
    d = take_dir(take_id)
    if not e or not (d / FRAMES).exists():
        return None
    return {**e, "hasVoice": has_voice(take_id), "voicePrivate": voice_private(take_id), "frames": json.loads(gzip.decompress((d / FRAMES).read_bytes()))}


def voice(take_id: str, uid: str | None) -> Path | None:
    """The voice file, for someone allowed to hear it (see can_hear)."""
    f = take_dir(take_id) / VOICE
    return f if f.exists() and can_hear(take_id, uid) else None


FADE = 0.6  # seconds: the original singer fades out where the take starts, and back in after


def _num(v, default: float) -> float:
    return float(v) if isinstance(v, (int, float)) else default


def cover(take_id: str, uid: str | None, backing: Path, vocals: Path) -> Path | None:
    """The singer's cover, for someone allowed to hear their voice: the WHOLE song, not just
    the stretch they sang. The original plays before and after; where they sang, the
    original singer fades out and their voice comes in over the music. Made once, kept
    with the take (and deleted with it)."""
    f = voice(take_id, uid)
    e = userdata.top_get(take_id)
    if not f or not e:
        return None
    out = take_dir(take_id) / COVER
    if out.exists() and out.stat().st_mtime >= f.stat().st_mtime:
        return out
    m = e.get("meta") or {}
    start = _num(m.get("start"), 0.0)  # song time of the voice's first sample
    a = _num(m.get("from"), start)
    b = _num(m.get("to"), a + _num(e.get("seconds"), 0.0))
    F = FADE
    # the original singer: silent while the take is sung (with fades), the voice the opposite
    orig = f"max(clip(({a:.3f}-t)/{F},0,1),clip((t-{b:.3f})/{F},0,1))"
    mine = f"clip(min((t-{a - F:.3f})/{F},({b + F:.3f}-t)/{F}),0,1)"
    if start >= 0:
        place = f"adelay={round(start * 1000)}:all=1"
    else:  # the recording began before the song: drop that part
        place = f"atrim=start={-start:.3f},asetpts=PTS-STARTPTS"
    fmt = "aformat=sample_rates=44100:channel_layouts=stereo"
    graph = (
        f"[0:a]{fmt}[bk];"
        f"[1:a]{fmt},volume='{orig}':eval=frame[ov];"
        f"[2:a]highpass=f=80,acompressor=threshold=0.1:ratio=3:attack=10:release=200,"
        f"loudnorm=I=-14:TP=-2,{fmt},aecho=0.8:0.5:70:0.18,{place},volume='{mine}':eval=frame[vo];"  # as loud as a vocal stem
        f"[bk][ov][vo]amix=inputs=3:duration=first:normalize=0,volume=0.7,alimiter=limit=0.63:level=0[out]"  # headroom: no clipping after AAC
    )
    tmp = out.with_suffix(".tmp.m4a")
    r = subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(backing), "-i", str(vocals), "-i", str(f),
                        "-filter_complex", graph, "-map", "[out]", "-c:a", "aac", "-b:a", "192k",
                        "-movflags", "+faststart", str(tmp)], capture_output=True, timeout=300)
    if r.returncode != 0 or not tmp.exists():
        tmp.unlink(missing_ok=True)
        raise Rejected(f"the cover couldn't be made: {r.stderr.decode(errors='replace').strip()[-200:]}")
    tmp.replace(out)
    return out


def cover_file(take_id: str, uid: str | None) -> Path | None:
    """cover(), with the song's music found here (fetched back from the song store if needed).
    uid None: Lemody's admin panel."""
    from . import audio, jobs, remote

    e = userdata.top_get(take_id)
    if not e or not voice(take_id, uid):
        return None
    d = jobs.song_dir(e["songId"])
    if (audio.stem_file(d, "backing") is None or audio.stem_file(d, "vocals") is None) and not remote.pull(d):
        raise Rejected("this song's music isn't available right now")
    backing, vocals = audio.stem_file(d, "backing"), audio.stem_file(d, "vocals")
    if backing is None or vocals is None:
        raise Rejected("this song's music isn't available right now")
    return cover(take_id, uid, backing, vocals)


# ---- Lemody's admin: open any take (private voice too), and lower its score -----------------

ADMIN_VIEW_SECONDS = 4 * 3600


def _admin_key() -> bytes:
    from . import analytics  # the server's own secret (data/analytics/secret)

    return hashlib.sha256(b"lemo-admin-view\x00" + analytics._key()).digest()


def admin_view_token(take_id: str, now: float | None = None) -> str:
    """A key that lets the website open this one take as the admin (hear a private voice),
    for a few hours. Made only on the server (the admin panel asks for it over SSH)."""
    exp = int((now or time.time()) + ADMIN_VIEW_SECONDS)
    sig = hmac.new(_admin_key(), f"{take_id}.{exp}".encode(), hashlib.sha256).hexdigest()[:32]
    return f"{exp}.{sig}"


def admin_view_ok(take_id: str, token: str | None, now: float | None = None) -> bool:
    try:
        exp_s, sig = (token or "").split(".", 1)
        exp = int(exp_s)
    except ValueError:
        return False
    if exp < (now or time.time()):
        return False
    want = hmac.new(_admin_key(), f"{take_id}.{exp}".encode(), hashlib.sha256).hexdigest()[:32]
    return hmac.compare_digest(want, sig)


def adjust(take_id: str, score: float, reason: str, scores: dict | None = None, email: bool = True) -> dict:
    """The admin changes a take's score, up or down (overall, and any of its parts), saying why. The new
    score is what everyone sees (the board, the take's result); the singer gets a notice in
    the app with the reason, and an email if they're signed in and `email`."""
    e = userdata.top_get(take_id)
    if not e:
        raise Rejected("this take is no longer in today's top")
    reason = " ".join(str(reason or "").split())
    if not 5 <= len(reason) <= 500:
        raise Rejected("say why, in 5 to 500 characters (the singer sees it)")
    old = float(e["score"])
    if not isinstance(score, (int, float)) or isinstance(score, bool) or not 0 <= score <= 1:
        raise Rejected("the score is a number from 0 to 100")
    score = round(float(score), 4)
    meta = dict(e["meta"] or {})
    parts = dict(meta.get("scores") or {})
    changed = {}
    for k, v in (scores or {}).items():
        if k == "overall" or k not in parts:
            continue
        if not isinstance(v, (int, float)) or isinstance(v, bool) or not 0 <= v <= 1:
            raise Rejected(f"{k}: a number from 0 to 100")
        cur = parts[k]
        if cur is None or abs(v - cur) > 1e-9:
            changed[k] = [cur, round(float(v), 4)]
            parts[k] = round(float(v), 4)
    if abs(score - old) < 1e-9 and not changed:
        raise Rejected("nothing was changed")
    parts["overall"] = score
    at = time.time()
    history = list(meta.get("adjustments") or []) + [{"at": at, "from": old, "to": score, "reason": reason, "scores": changed}]
    touched = sorted({k for a in history for k in (a.get("scores") or {})})  # the parts Lemody changed (shown instead of the line's)
    meta.update(scores=parts, adjustments=history, adjusted={"original": history[0]["from"], "reason": reason, "at": at, "parts": touched})
    userdata.top_set_score(take_id, score, meta)

    uid = userdata.top_owner(take_id)
    song = " · ".join(x for x in (e.get("title"), e.get("artist")) if x) or "your song"
    body = f"{song}: {old * 100:.2f}% → {score * 100:.2f}%. Why: {reason}"
    userdata.add_notice(uid, "score-changed", "Your score on today's top was changed", body, "/top")
    emailed = False
    if email and uid and not uid.startswith(userdata.GUEST):
        c = userdata.user_contact(uid)
        from . import mailer

        emailed = mailer.notify_score_changed(c["email"], c["name"], song, old, score, reason)
    after = userdata.top_get(take_id) or {}
    return {"ok": True, "score": score, "from": old, "rank": after.get("rank"), "emailed": emailed, "guest": bool(uid and uid.startswith(userdata.GUEST))}
