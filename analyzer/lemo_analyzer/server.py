"""lemo analyzer HTTP API (FastAPI). Runs locally; the web app proxies /api here."""

from __future__ import annotations

import hashlib
import os
import hmac
import secrets
import json
import re
import shutil
import tempfile
from pathlib import Path

import threading
import time

from fastapi import Body, FastAPI, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, FileResponse, JSONResponse, RedirectResponse
from starlette.requests import Request

from starlette.concurrency import run_in_threadpool
from . import analytics, audio, auth, catalog, device, jobs, lyrics, lyricsearch, mailer, popularity, remote, storage, top, userdata, worker, youtube, guard
from .config import CONFIG, FFMPEG, RUBBERBAND, device_name

app = FastAPI(title="Lemody analyzer", version="0.1.0")

def _to_store(request: Request, url: str):
    """Send the browser to a file in the song store. Our own app asks for the link itself
    (header X-Lemo-Follow) and fetches it without sign-in headers: Safari won't follow a
    redirect for a request that carried them."""
    if request.headers.get("x-lemo-follow"):
        return JSONResponse({"url": url}, headers={"X-Lemo-Link": "1", "Cache-Control": "no-store"})
    return RedirectResponse(url, status_code=307)


# Only the health check and the stats page's numbers are open to everyone. Someone not
# signed in may also find, open and sing the songs Lemody has (GUEST_READS); everything
# that's theirs — settings, song list, scores, requests, uploads — needs a Google
# sign-in (see auth.py).
OPEN_PATHS = {"/api/health", "/api/stats", "/api/a/hit", "/api/a/edge"}
GUEST_READS = re.compile(
    r"/api/(catalog|featured|search/lyrics|songs/match|lyrics|top(/[\w-]+(/voice)?)?|leaderboard/\w+|requests|requests/all"
    r"|songs/[\w-]+/(preview|status|reference|render-status|audio-key|audio/\w+)|users(/[\w.-]+)?|me/notices)"
)
# counted; a guest's take can go on today's top (as "a guest singer"; its voice kept private);
# and a guest can read the lyrics in Hinglish, Hindi or Urdu script
GUEST_POSTS = re.compile(r"/api/(songs/[\w-]+/(played|embed-fail)|songs/device/report|top/(check|submit|[\w-]+/private-voice)|stats/test|lyrics/script)")


@app.middleware("http")
async def require_google_sign_in(request: Request, call_next):
    path = request.url.path
    if not path.startswith("/api/a/"):  # crawlers and scripts calling the API (counted apart from people)
        analytics.crawler_hit_later(_ip(request), request.headers.get("user-agent") or "", path)
    if path.startswith("/api/") and path not in OPEN_PATHS and request.method != "OPTIONS":
        guest_ok = (request.method == "GET" and GUEST_READS.fullmatch(path)) or (request.method == "POST" and GUEST_POSTS.fullmatch(path))
        header = request.headers.get("authorization")
        if guest_ok and not header:
            request.state.user = None
        else:
            try:
                request.state.user = auth.verify(header)
            except auth.AuthError as e:
                # why, for the log (never the token): an expired or rejected sign-in
                print(f"sign-in refused for {request.method} {path}: {e}", flush=True)
                if not guest_ok:
                    return JSONResponse({"detail": str(e)}, status_code=401)
                request.state.user = None  # something a guest may do anyway: carry on as a guest
    return await call_next(request)


@app.middleware("http")
async def guard_requests(request: Request, call_next):
    """Impostor crawlers refused, floods slowed (guard.py); every answer carries a few
    safety headers."""
    path = request.url.path
    if path.startswith("/api/"):
        ip = _ip(request)
        if guard.impostor(request.headers.get("user-agent") or "", ip):
            return JSONResponse({"detail": "forbidden"}, status_code=403)
        if guard.too_many(ip):
            return JSONResponse({"detail": "too many requests, slow down"}, status_code=429, headers={"Retry-After": "60"})
    res = await call_next(request)
    res.headers.setdefault("X-Content-Type-Options", "nosniff")
    res.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    res.headers.setdefault("X-Frame-Options", "DENY")
    return res


@app.get("/robots.txt", include_in_schema=False)
def robots_txt():
    """The API isn't for search engines: they index the site, not this."""
    return PlainTextResponse("User-agent: *\nDisallow: /\n")


# Added last, so it wraps everything above: every answer — a refused sign-in too — carries
# the CORS headers, and the browser sees the real reply instead of a "blocked by CORS" error.
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(CONFIG.cors_origins),
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Lemo-Link"],
)


@app.on_event("shutdown")
def _shutdown() -> None:
    worker.log("analyzer shutting down (it was asked to stop: Ctrl-C, a closed terminal, or a kill)")


@app.on_event("startup")
def _startup() -> None:
    def tidy() -> None:
        storage.migrate()
        storage.trim()
        # songs not yet on the VPS (from before it was set up, or whose copy failed) — and
        # every 5 minutes after, so a dropped connection sorts itself out
        remote.keep_in_sync(storage.songs_root())
        catalog.backfill()  # previews + search entries for songs from before search existed
        lyricsearch.search("warm up the index")  # the first search shouldn't wait for it
        # songs another machine added to the VPS since: listed within 10 minutes
        def relist() -> None:
            while True:
                time.sleep(600)
                try:
                    catalog.backfill()
                    if mailer.can_send():  # where singers (and the owner) can be emailed
                        deliver_requests()
                        tell_owner()
                    storage.trim()
                except Exception as e:
                    print(f"could not refresh the song list: {e}", flush=True)

        threading.Thread(target=relist, daemon=True, name="lemo-relist").start()

        from . import lyrics_prep

        lyrics_prep.catch_up_forever()  # stored songs still without lyrics, while idle
        from . import align_queue

        align_queue.serve_forever()  # lyrics pasted on the VPS, timed here
        remote.push_models(CONFIG.data_dir / "models")  # for browsers that analyse songs themselves
        if CONFIG.enable_youtube:
            # every song's YouTube views, once a week (between songs being analysed)
            popularity.keep_fresh(lambda: not jobs.MANAGER.busy() and time.time() - _activity["at"] > 600)
        if CONFIG.enable_youtube and CONFIG.server_analysis:
            # resume featured songs that weren't finished, and look again every 10 minutes
            # (newly added ones, or one that failed earlier)
            while True:
                _queue_featured()
                time.sleep(600)

    worker.log("analyzer started")
    if not CONFIG.background:
        return
    threading.Thread(target=tidy, daemon=True, name="lemo-tidy").start()


# When a singer last used the app.
_activity = {"at": 0.0}


def _active() -> None:
    _activity["at"] = time.time()


SONG_ID = re.compile(r"^(yt|up)-[A-Za-z0-9_-]{8,40}$")


def _song(song_id: str) -> Path:
    if not SONG_ID.match(song_id):
        raise HTTPException(400, "invalid song id")
    return jobs.song_dir(song_id)


def _here(d: Path) -> bool:
    """Make sure this machine has the song's files (fetching them back from the VPS if needed)."""
    return (d / "reference.json").exists() or remote.pull(d)


@app.get("/api/health")
def health() -> dict:
    yt_ok, yt_reason = youtube.available()
    if not CONFIG.enable_youtube:
        yt_ok, yt_reason = False, "YouTube import is off. Set LEMO_ENABLE_YOUTUBE=true in analyzer/.env and restart the analyzer."
    import importlib.util

    separation = CONFIG.server_analysis and importlib.util.find_spec("demucs") is not None

    return {
        "ok": True,
        "youtube": yt_ok and bool(FFMPEG),
        "youtubeReason": yt_reason,
        "separation": separation,
        "melody": CONFIG.melody_model,
        "rubberband": bool(RUBBERBAND),
        "ffmpeg": bool(FFMPEG),
        "device": device_name(),
        "storage": {**storage.usage(), "freeMb": round(storage.free_mb())},
        "signIn": "google" if auth.configured() else "not set up",
        "userData": userdata.status(),
        # how long a new song takes here: about this × its length (learned from finished songs)
        "analysisRate": round(sum(jobs.rates().values()), 2),
        "analysisFixedSec": jobs.FETCH_FIXED,
        # songs ahead in the server's queue right now, and roughly how long they'll take
        "queue": jobs.MANAGER.queue(),
    }


def _require_space(song_id: str) -> None:
    """New songs are refused once lemo's song storage reaches its limit (LEMO_SONG_LIMIT_GB).
    A song that's already stored is fine: it doesn't take more space."""
    if (jobs.song_dir(song_id) / "reference.json").exists() or remote.has(song_id) or not storage.full():
        return
    used = storage.songs_bytes() / 1024**3
    raise HTTPException(
        507,
        {
            "code": "storage_full",
            "message": f"Lemody's song storage is full ({used:.1f} of {CONFIG.song_limit_gb:g} GB used), so new songs can't be added right now.",
            "usedGb": round(used, 2),
            "limitGb": CONFIG.song_limit_gb,
        },
    )


def _make_room(song_id: str) -> None:
    """A singer's own song goes first: stop background preparation of a featured
    song (it's picked up again later, when nobody is practising)."""
    _active()
    keep = storage.prepare_ids()
    if song_id in keep:
        return
    for sid, job in list(jobs.MANAGER.jobs.items()):
        if sid in keep and job.stage not in {"done", "failed", "cancelled"}:
            jobs.MANAGER.cancel(sid)


def _no_server_analysis() -> None:
    if not CONFIG.server_analysis:
        raise HTTPException(503, {
            "code": "server_analysis_off",
            "message": "We\u2019re on cheap servers, sorry \U0001F972 They can\u2019t analyse songs \u2014 do it on your device instead.",
        })


@app.post("/api/songs/analyze")
async def analyze(url: str | None = Form(None), file: UploadFile | None = None) -> dict:
    if url:
        if not CONFIG.enable_youtube:
            raise HTTPException(403, "YouTube import is disabled (LEMO_ENABLE_YOUTUBE=false).")
        vid = youtube.video_id(url)
        if not vid:
            raise HTTPException(400, "Not a valid YouTube video URL.")
        if not CONFIG.server_analysis and (st := jobs.MANAGER.status(f"yt-{vid}")) and st["stage"] == "done":
            return st  # already in Lemody
        _no_server_analysis()
        _require_space(f"yt-{vid}")
        _make_room(f"yt-{vid}")
        return jobs.MANAGER.submit(f"yt-{vid}", {"kind": "youtube", "videoId": vid})

    if file is None:
        raise HTTPException(400, "Send either a YouTube `url` or an audio `file`.")
    ext = Path(file.filename or "").suffix.lower()
    if ext not in audio.ALLOWED_EXT and not (file.content_type or "").startswith("audio/"):
        raise HTTPException(415, f"Unsupported file type. Use one of: {', '.join(sorted(audio.ALLOWED_EXT))}")

    limit = CONFIG.max_upload_mb * 1024 * 1024
    h = hashlib.sha1()
    size = 0
    tmp = Path(tempfile.mkstemp(suffix=ext or ".audio", dir=CONFIG.data_dir)[1])
    try:
        with tmp.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > limit:
                    raise HTTPException(413, f"File is larger than {CONFIG.max_upload_mb} MB.")
                h.update(chunk)
                out.write(chunk)
        song_id = f"up-{h.hexdigest()[:16]}"
        d = jobs.song_dir(song_id)
        if (d / "reference.json").exists():
            tmp.unlink()
            return jobs.MANAGER.status(song_id)
        _no_server_analysis()
        _require_space(song_id)  # the upload is discarded (finally below) when storage is full
        d.mkdir(parents=True, exist_ok=True)
        dest = d / f"source{ext or '.audio'}"
        shutil.move(str(tmp), dest)
        _make_room(song_id)
        return jobs.MANAGER.submit(song_id, {"kind": "upload", "path": str(dest), "name": file.filename})
    finally:
        tmp.unlink(missing_ok=True)


# ---- analysing on the singer's own device (no waiting in the queue) — see device.py ----

MODELS = {"htdemucs.onnx", "crepe-full.onnx"}


@app.get("/api/models/{name}")
def model_file(request: Request, name: str):
    """The two models a browser needs to analyse a song itself (~263 MB; the browser keeps them)."""
    if name not in MODELS:
        raise HTTPException(404, "unknown model")
    f = CONFIG.data_dir / "models" / name
    if remote.enabled() and remote.has_model(name, f):
        return _to_store(request, remote.signed_url("_models", name, ttl=3600))
    if not f.exists():
        raise HTTPException(404, "model not installed on the server")
    return FileResponse(f, media_type="application/octet-stream", headers={"Cache-Control": "private, max-age=86400"})


@app.post("/api/songs/device/start")
def device_start(url: str = Form(...)) -> dict:
    """Step 1: the server gets the song's audio (quick, no queue) for the browser to analyse."""
    if not CONFIG.enable_youtube:
        raise HTTPException(403, "YouTube import is disabled (LEMO_ENABLE_YOUTUBE=false).")
    vid = youtube.video_id(url)
    if not vid:
        raise HTTPException(400, "Not a valid YouTube video URL.")
    song_id = f"yt-{vid}"
    d = jobs.song_dir(song_id)
    if (d / "reference.json").exists() or remote.has(song_id):
        return {"id": song_id, "state": "done", "progress": 1, "message": "ready"}
    _require_space(song_id)
    _active()
    job = jobs.MANAGER.jobs.get(song_id)
    if job and job.stage not in {"done", "failed", "cancelled"}:
        if job.stage != "queued":
            return {**job.public(), "state": "server"}  # the server is already on it: just wait for that
        # still waiting in the queue: this device goes ahead; the queued job skips it once it's done
    return device.start(song_id, vid)


@app.post("/api/songs/device/upload")
async def device_upload(file: UploadFile) -> dict:
    """Step 1, from the singer's own audio file: it's kept here (to check the result
    against) and handed back to the browser to analyse."""
    ext = Path(file.filename or "").suffix.lower()
    if ext not in audio.ALLOWED_EXT and not (file.content_type or "").startswith("audio/"):
        raise HTTPException(415, f"Unsupported file type. Use one of: {', '.join(sorted(audio.ALLOWED_EXT))}")
    limit = CONFIG.max_upload_mb * 1024 * 1024
    h = hashlib.sha1()
    size = 0
    tmp = Path(tempfile.mkstemp(suffix=ext or ".audio", dir=CONFIG.data_dir)[1])
    try:
        with tmp.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > limit:
                    raise HTTPException(413, f"File is larger than {CONFIG.max_upload_mb} MB.")
                h.update(chunk)
                out.write(chunk)
        song_id = f"up-{h.hexdigest()[:16]}"
        if (jobs.song_dir(song_id) / "reference.json").exists() or remote.has(song_id):
            return {"id": song_id, "state": "done", "progress": 1, "message": "ready"}
        _require_space(song_id)
        _active()
        return device.start_upload(song_id, tmp, file.filename or "my song")  # takes the file over
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise


@app.post("/api/songs/device/link")
def device_link(url: str = Form(...)) -> dict:
    """Step 1, from a link to an audio file (Google Drive, Dropbox, OneDrive, a direct
    link): fetched here, then handed to the browser to analyse — like an upload."""
    from . import links

    if links.kind(url) is None:
        raise HTTPException(400, {"code": "not_a_file_link", "message": "That isn't a link to an audio file."})
    tmpdir = Path(tempfile.mkdtemp(dir=CONFIG.data_dir))
    try:
        try:
            f, name = links.download(url, tmpdir, CONFIG.max_upload_mb * 1024 * 1024)
        except links.LinkError as e:
            raise HTTPException(422, {"code": "link_failed", "message": str(e)}) from e
        h = hashlib.sha1()
        with f.open("rb") as fh:
            while chunk := fh.read(1 << 20):
                h.update(chunk)
        song_id = f"up-{h.hexdigest()[:16]}"
        if (jobs.song_dir(song_id) / "reference.json").exists() or remote.has(song_id):
            return {"id": song_id, "state": "done", "progress": 1, "message": "ready"}
        _require_space(song_id)
        _active()
        kept = CONFIG.data_dir / f"{song_id}-link{f.suffix}"
        shutil.move(str(f), kept)
        return device.start_upload(song_id, kept, name)  # takes the file over
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)


@app.post("/api/songs/device/report")
def device_report(request: Request, body: dict = Body(...)) -> dict:
    """A device's analysis went wrong (an error, or the page was killed mid-way): logged,
    so problems on phones we can't test on are visible."""
    what = {k: str(body.get(k, ""))[:300] for k in ("kind", "stage", "message", "ua", "song")}
    worker.log(f"device report from {_uid(request)[:8]}: {what['kind']} at {what['stage']}: {what['message']} | {what['ua']} | {what['song']}")
    return {"ok": True}


@app.get("/api/songs/device/{song_id}")
def device_status(song_id: str) -> dict:
    _song(song_id)
    st = device.status(song_id)
    if st is None:
        if (jobs.song_dir(song_id) / "reference.json").exists() or remote.has(song_id):
            return {"id": song_id, "state": "done", "progress": 1, "message": "ready"}
        raise HTTPException(404, "no analysis on a device for this song")
    return st


@app.get("/api/songs/device/{song_id}/audio")
def device_audio(song_id: str) -> FileResponse:
    _song(song_id)
    f = device.source_file(song_id)
    if not f:
        raise HTTPException(404, "the song's audio isn't ready")
    return FileResponse(f, media_type="audio/mp4")


@app.post("/api/songs/device/{song_id}/result")
async def device_result(song_id: str, vocals: UploadFile, backing: UploadFile, f0: UploadFile, periodicity: UploadFile) -> dict:
    """Step 3: the browser's result. Checked against the original before it's kept."""
    _song(song_id)
    limit = CONFIG.max_upload_mb * 1024 * 1024

    async def read(up: UploadFile) -> bytes:
        data = await up.read(limit + 1)
        if len(data) > limit:
            raise HTTPException(413, f"{up.filename} is larger than {CONFIG.max_upload_mb} MB")
        return data

    def ext(up: UploadFile) -> str:
        e = Path(up.filename or "").suffix.lower()
        return e if e in {".m4a", ".mp4", ".webm", ".ogg", ".mp3", ".wav"} else ".audio"

    parts = (await read(vocals), ext(vocals)), (await read(backing), ext(backing))
    pitch, per = await read(f0), await read(periodicity)
    try:
        return await run_in_threadpool(device.accept, song_id, parts[0], parts[1], pitch, per)
    except device.Rejected as e:
        raise HTTPException(422, {"code": "rejected", "message": str(e)}) from e


_light_cache: dict = {"mtime": 0.0, "items": []}


def _light_songs() -> list[dict]:
    """Songs that are listed but not analysed yet (data/light.json: id, title, artist, lang). Opening one asks
    for it (the request queue analyses it on the admin's computer and mails the singer)."""
    f = CONFIG.data_dir / "light.json"
    try:
        m = f.stat().st_mtime
    except OSError:
        return []
    if m != _light_cache["mtime"]:
        try:
            raw = json.loads(f.read_text())
        except (OSError, json.JSONDecodeError):
            return _light_cache["items"]
        _light_cache["items"] = [r for r in raw if isinstance(r, dict) and str(r.get("id", "")).startswith("yt-") and r.get("title")]
        _light_cache["mtime"] = m
    return _light_cache["items"]


@app.get("/api/catalog")
def song_catalog() -> list[dict]:
    """Every stored YouTube song, for search. Opening one never re-analyses it.
    views: YouTube views (last weekly snapshot); sung: tests started on it here."""
    try:
        started = userdata.tests_started()
    except userdata.Unavailable:
        started = {}
    out = []
    licences = catalog._licences()
    for e in catalog.all_songs():
        if not catalog.is_public(e["id"]):
            continue
        plays = int(e.get("plays") or 0)
        out.append({**{k: e.get(k) for k in ("id", "title", "artist", "duration", "lang", "featured", "preview", "addedAt", "range", "previewAt")},
                    "licence": catalog.licence_of(e["id"], licences),
                    # a result is always on a started test (plays from before tests were counted per song)
                    "plays": plays, "sung": max(plays, started.get(e["id"], 0)), "views": popularity.views(e["id"])})
    have = {e["id"] for e in out}
    out += [{"id": r["id"], "title": r["title"], "artist": r.get("artist"), "duration": r.get("duration"), "lang": r.get("lang"),
             "featured": False, "preview": False, "light": True, "plays": 0, "sung": 0, "views": None}
            for r in _light_songs() if r["id"] not in have]
    return out


@app.get("/api/search/lyrics")
def search_lyrics(q: str = "") -> list[dict]:
    """Songs by a bit of their lyrics, typed any way ({id, line}: the line it's on)."""
    return lyricsearch.search(q[:120])


@app.post("/api/songs/{song_id}/played")
def song_played(song_id: str, request: Request) -> dict:
    """A singer got a result on this song: counts towards Explore's "most played"."""
    _song(song_id)
    user = getattr(request.state, "user", None) or {}
    who = str(user.get("uid") or user.get("user_id") or user.get("sub") or _ip(request) or "?")  # a guest: by address
    n = catalog.played(song_id, who)
    return {"counted": n is not None, "plays": n}


_audio_secret: bytes | None = None


def _audio_key(song_id: str, bucket: int) -> str:
    """A key for one song's sound that works for about an hour (the address is the same all that time,
    so the browser can keep what it fetched). Without one a stem or a preview isn't handed out, so
    a link pasted somewhere stops working by itself."""
    global _audio_secret
    if _audio_secret is None:
        f = CONFIG.data_dir / ".audio_secret"
        if not f.exists():
            f.write_bytes(secrets.token_bytes(32))
        _audio_secret = f.read_bytes()
    return hmac.new(_audio_secret, f"{song_id}|{bucket}".encode(), hashlib.sha256).hexdigest()[:32]


def _check_audio_key(song_id: str, k: str | None) -> None:
    now = int(time.time() // 3600)
    if not k or not any(hmac.compare_digest(k, _audio_key(song_id, b)) for b in (now, now - 1)):
        raise HTTPException(403, "this link has expired: open the song again")


@app.get("/api/songs/{song_id}/audio-key")
def audio_key(request: Request, song_id: str):
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(403, "not from here")
    _song(song_id)
    return JSONResponse({"k": _audio_key(song_id, int(time.time() // 3600))}, headers={"Cache-Control": "no-store"})


@app.get("/api/songs/{song_id}/preview")
def preview(request: Request, song_id: str, k: str | None = None):
    """10 seconds of the song (the most-sung part), to check it's the right one."""
    _check_audio_key(song_id, k)
    d = _song(song_id)
    f = d / catalog.PREVIEW
    if not f.exists() and (d / "reference.json").exists():
        catalog.make_preview(d)
    if f.exists():
        return FileResponse(f, media_type="audio/mp4", headers={"Cache-Control": "private, max-age=86400"})
    if remote.has(song_id):
        return _to_store(request, remote.signed_url(song_id, catalog.PREVIEW))
    raise HTTPException(404, "no preview for this song")


@app.get("/api/songs/{song_id}/status")
def status(song_id: str) -> dict:
    _song(song_id)
    st = jobs.MANAGER.status(song_id)
    if not st:
        raise HTTPException(404, "unknown song")
    return st


@app.post("/api/songs/{song_id}/cancel")
def cancel(song_id: str) -> dict:
    _song(song_id)
    st = jobs.MANAGER.cancel(song_id)
    if not st:
        raise HTTPException(404, "unknown song")
    return st


_karaoke_cache: dict = {"at": 0.0, "mtime": 0.0, "map": {}, "none": set()}


def _karaoke() -> dict:
    """{song id: {video, offset}} for the songs with a matched karaoke video (data/karaoke.json)."""
    f = CONFIG.data_dir / "karaoke.json"
    try:
        m = f.stat().st_mtime
    except OSError:
        return {}
    if m != _karaoke_cache["mtime"]:
        try:
            raw = json.loads(f.read_text())
        except (OSError, json.JSONDecodeError):
            return _karaoke_cache["map"]
        _karaoke_cache["map"] = {
            i: {"video": r["match"]["video"], "offset": r["match"]["offset"]}
            for i, r in raw.items()
            if isinstance(r, dict) and isinstance(r.get("match"), dict) and r["match"].get("video")
        }
        # looked for and not found (a song whose music could not be fetched is not one of these)
        _karaoke_cache["none"] = {
            i for i, r in raw.items()
            if isinstance(r, dict) and not r.get("match") and not r.get("error") and not r.get("retry")
            and (not r.get("candidates") or any("score" in c for c in r["candidates"]))  # (every candidate failed: not a verdict)
        }
        _karaoke_cache["mtime"] = m
    return _karaoke_cache["map"]


_alt_cache: dict = {"mtime": 0.0, "map": {}}


def _video_alt() -> dict:
    """{song id: {id, offset}}: another upload of a song whose own video won't play on other sites (tools/embed_alt.py)."""
    f = CONFIG.data_dir / "embed_alt.json"
    try:
        m = f.stat().st_mtime
    except OSError:
        return {}
    if m != _alt_cache["mtime"]:
        try:
            raw = json.loads(f.read_text())
        except (OSError, json.JSONDecodeError):
            return _alt_cache["map"]
        _alt_cache["map"] = {
            i: {"id": r["match"]["video"], "offset": r["match"]["offset"]}
            for i, r in raw.items()
            if isinstance(r, dict) and isinstance(r.get("match"), dict) and r["match"].get("video")
        }
        _alt_cache["mtime"] = m
    return _alt_cache["map"]


_fail_lock = threading.Lock()


@app.post("/api/songs/{song_id}/embed-fail")
def embed_fail(song_id: str, body: dict = Body(default={})) -> dict:
    """A visitor's player refused this song's video (YouTube's error code): noted, so another upload can be found."""
    if not re.fullmatch(r"yt-[A-Za-z0-9_-]{11}", song_id) or not _song(song_id).exists():
        raise HTTPException(404, "no such song")
    code = body.get("code")
    code = str(code) if isinstance(code, int) and 0 <= code < 1000 else "0"
    f = CONFIG.data_dir / "embed_fail.json"
    with _fail_lock:
        try:
            data = json.loads(f.read_text())
        except (OSError, json.JSONDecodeError):
            data = {}
        r = data.setdefault(song_id, {"n": 0, "codes": {}})
        if r["n"] < 1000:
            r["n"] += 1
            r["codes"][code] = r["codes"].get(code, 0) + 1
        r["last"] = int(time.time())
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(data))
        tmp.replace(f)
    return {"ok": True}


@app.get("/api/songs/{song_id}/reference")
def reference(song_id: str) -> dict:
    d = _song(song_id)
    f = d / "reference.json"
    if not _here(d):
        raise HTTPException(404, "analysis not finished")
    ref = json.loads(f.read_text())
    if ref.get("expressionVersion") != 1:
        # Songs analysed before dynamics/harmony existed: upgrade from the cached stems (a few seconds, once).
        from . import melody

        with audio.wav_stems(d) as wd:
            ref = melody.add_expression_data(ref, wd)
        f.write_text(json.dumps(ref))
    storage.touch(d)
    _active()
    ref["featured"] = d.name in storage.featured_ids()
    if v := _video_alt().get(song_id):  # its own video won't play on other sites: another upload of it that does
        ref["video"] = v
    if k := _karaoke().get(song_id):  # a karaoke video that lines up with the music (see tools/karaoke_match.py)
        ref["karaoke"] = k
    elif song_id in _karaoke_cache["none"]:
        ref["karaokeNone"] = True  # none exists: the results play the song's own video with your voice
    try:  # when this song's lyrics were last found / pasted / transcribed (the site reloads newer ones)
        ref["lyricsAt"] = json.loads((d / "lyrics.json").read_text()).get("preparedAt")
    except (OSError, json.JSONDecodeError):
        pass
    return ref


@app.get("/api/songs/{song_id}/audio/{stem}")
def stem_audio(
    request: Request,
    song_id: str,
    stem: str,
    speed: float = Query(1.0, ge=0.5, le=1.25),
    semitones: int = Query(0, ge=-12, le=12),
    k: str | None = None,
):
    _check_audio_key(song_id, k)
    if stem not in {"backing", "vocals"}:
        raise HTTPException(400, "stem must be backing or vocals")
    d = _song(song_id)
    speed = round(speed, 2)
    if audio.stem_file(d, stem) is None:
        if speed == 1 and semitones == 0 and remote.has(song_id):
            # not on this machine: the browser downloads it straight from the VPS (signed link)
            return _to_store(request, remote.signed_url(song_id, f"{stem}{audio.STEM_EXT}"))
        if not remote.pull(d) or audio.stem_file(d, stem) is None:
            raise HTTPException(404, "stem not found")
    try:
        path = audio.render_variant(d, stem, speed, semitones)
    except audio.AudioError as e:
        raise HTTPException(500, str(e)) from e
    storage.touch(d)
    _active()
    if path.parent.name == "variants":
        storage.trim()
    media = "audio/wav" if path.suffix == ".wav" else "audio/mp4"
    # Revalidate (cheap 304 via ETag) rather than trusting a cached copy: a song's
    # files can change under the same address (re-analysis, compression).
    return FileResponse(path, media_type=media, headers={"Cache-Control": "no-cache"})


@app.get("/api/songs/{song_id}/render-status")
def render_status(
    song_id: str,
    stem: str,
    speed: float = Query(1.0, ge=0.5, le=1.25),
    semitones: int = Query(0, ge=-12, le=12),
) -> dict:
    """Progress of a key / speed render (for the progress bar while the audio converts)."""
    if stem not in {"backing", "vocals"}:
        raise HTTPException(400, "stem must be backing or vocals")
    return audio.render_status(_song(song_id), stem, round(speed, 2), semitones)


@app.post("/api/songs/{song_id}/restore")
async def restore(song_id: str, reference: UploadFile, backing: UploadFile, vocals: UploadFile | None = None) -> dict:
    """A browser hands over its old copy of a song (songs used to be kept on phones; they now
    live on the server and the VPS)."""
    d = _song(song_id)
    if remote.has(song_id) or ((d / "reference.json").exists() and audio.stem_file(d, "backing")):
        storage.touch(d)
        return {"ok": True, "restored": False}
    limit = CONFIG.max_upload_mb * 1024 * 1024
    try:
        ref = json.loads(await reference.read(limit + 1))
    except json.JSONDecodeError as e:
        raise HTTPException(400, "reference is not JSON") from e
    if not isinstance(ref, dict) or ref.get("id") != song_id or not isinstance(ref.get("notes"), list):
        raise HTTPException(400, "reference does not match this song")
    d.mkdir(parents=True, exist_ok=True)
    try:
        for stem, up in (("backing", backing),):  # (the singer's voice is not kept)
            data = await up.read(limit + 1)
            if len(data) > limit:
                raise HTTPException(413, f"{stem} is larger than {CONFIG.max_upload_mb} MB")
            (d / f"{stem}{audio.STEM_EXT}").write_bytes(data)
            (d / f"{stem}.wav").unlink(missing_ok=True)
        ref.pop("featured", None)
        (d / "reference.json").write_text(json.dumps(ref))
        try:
            userdata.forget_song_vocal(song_id)  # new notes: today's top works out the singing again
        except Exception:
            pass
    except BaseException:
        if not (d / "reference.json").exists():
            shutil.rmtree(d, ignore_errors=True)
        raise
    storage.touch(d)
    catalog.finish(d)
    remote.push_later(d)  # safe on the VPS from now on
    storage.trim()
    return {"ok": True, "restored": True}


@app.post("/api/activity")
def activity() -> dict:
    """Heartbeat from an open song: background preparation waits while you practise."""
    _active()
    return {"ok": True}


# ---- your own data (local PostgreSQL): settings, song list, per-song edits & scores ----------------------

PREF_KEY = re.compile(r"^[\w.\-: ]{1,200}$")


def _ip(request: Request) -> str:
    """The singer's address (behind nginx, the one it passes on)."""
    return request.headers.get("x-real-ip") or (request.headers.get("x-forwarded-for") or "").split(",")[0].strip() \
        or (request.client.host if request.client else "")


def _uid(request: Request) -> str:
    c = request.state.user
    if c is None:
        # a guest (only on GUEST_READS / GUEST_POSTS), known by their address: one place on
        # today's top per connection, so one person can't fill it
        return userdata.GUEST + hashlib.sha256(f"lemo-guest:{_ip(request)}".encode()).hexdigest()[:16]
    return c.get("uid") or c["user_id"]


def _data(fn):
    """Run a database call; 503 (not a crash) when the database can't be reached."""
    try:
        return fn()
    except userdata.Unavailable as e:
        raise HTTPException(503, str(e)) from e


@app.get("/api/me")
def me(request: Request) -> dict:
    """Your profile is created / refreshed; returns your settings and song list."""
    def run():
        s = userdata.touch_user(request.state.user)
        return {**s, "songs": userdata.list_songs(_uid(request))}

    return _data(run)


@app.put("/api/me/settings")
def me_settings(request: Request, body: dict = Body(...)) -> dict:
    settings, at = body.get("settings"), body.get("updatedAt")
    if not isinstance(settings, dict) or not isinstance(at, (int, float)) or len(json.dumps(settings)) > 50_000:
        raise HTTPException(400, "send {settings: {...}, updatedAt: ms}")
    return _data(lambda: userdata.save_settings(_uid(request), settings, float(at)))


@app.get("/api/me/prefs/{song_id}")
def me_prefs(request: Request, song_id: str) -> dict:
    if not PREF_KEY.match(song_id):
        raise HTTPException(400, "invalid song id")
    doc = _data(lambda: userdata.get_prefs(_uid(request), song_id))
    if not doc:
        raise HTTPException(404, "nothing saved for this song")
    return doc


@app.put("/api/me/prefs/{song_id}")
def me_save_prefs(request: Request, song_id: str, body: dict = Body(...)) -> dict:
    prefs, at = body.get("prefs"), body.get("updatedAt")
    if not PREF_KEY.match(song_id) or not isinstance(prefs, dict) or not isinstance(at, (int, float)):
        raise HTTPException(400, "send {prefs: {...}, updatedAt: ms}")
    if len(json.dumps(prefs)) > userdata.MAX_DOC_BYTES:
        raise HTTPException(413, "too much data for one song")
    return _data(lambda: userdata.save_prefs(_uid(request), song_id, prefs, float(at)))


# ---- asking Lemody to add a song (analysed later, on the machine that can) ----

REQUEST_DAYS = 7  # what the singer is told: ready within a week


REQUEST_ID = re.compile(r"^(yt|rq)-[A-Za-z0-9_-]{8,40}$")
OEMBED = {  # sites with a public oEmbed: the song's name for the list
    "open.spotify.com": "https://open.spotify.com/oembed?url={}",
    "soundcloud.com": "https://soundcloud.com/oembed?format=json&url={}",
}


def _oembed(url: str) -> tuple[str | None, str | None]:
    """The song's name (and channel / artist) for the request list; best effort."""
    import urllib.parse
    import urllib.request

    host = (urllib.parse.urlparse(url).hostname or "").lower().removeprefix("www.").removeprefix("m.")
    vid = youtube.video_id(url)
    api = (f"https://www.youtube.com/oembed?format=json&url={urllib.parse.quote(url, safe='')}" if vid
           else OEMBED.get(host, "").format(urllib.parse.quote(url, safe="")))
    if not api:
        return None, None
    try:
        with urllib.request.urlopen(api, timeout=6) as r:
            d = json.loads(r.read())
        if vid:
            return youtube.clean_title({"title": d.get("title") or "", "channel": d.get("author_name") or "", "uploader": d.get("author_name") or ""})
        return (d.get("title") or None), (d.get("author_name") or None)
    except Exception:
        return None, None


@app.get("/api/songs/match")
def match_link(url: str) -> dict:
    """A link from a site we can't take songs from (YouTube, Spotify, …). "song": Lemody
    has exactly this link (opens it). "similar": songs with the same name — shown as
    suggestions only, since a same-named song may be a cover or a different version."""
    pick = lambda e: {k: e.get(k) for k in ("id", "title", "artist")}  # noqa: E731
    vid = youtube.video_id(url)
    if vid and catalog.is_public(f"yt-{vid}") and (f"yt-{vid}" in catalog.load() or remote.has(f"yt-{vid}")):
        return {"song": pick(catalog.load().get(f"yt-{vid}", {"id": f"yt-{vid}"})), "similar": []}
    title, artist = _oembed(url)
    hits = catalog.similar(title or "", artist or "") if title else []
    return {"song": None, "similar": [pick(e) for e in hits], "title": title}


@app.post("/api/requests")
def request_song(request: Request, url: str = Form(...)) -> dict:
    """Any link to a song (YouTube, Spotify, …): Lemody adds it by hand, within a week."""
    import urllib.parse

    url = url.strip()
    u = urllib.parse.urlparse(url if "://" in url else f"https://{url}")
    if u.scheme not in {"http", "https"} or not u.hostname or len(url) > 2000:
        raise HTTPException(400, "Paste a link to the song.")
    vid = youtube.video_id(url)
    if vid:
        song_id, url = f"yt-{vid}", f"https://www.youtube.com/watch?v={vid}"
        if (jobs.song_dir(song_id) / "reference.json").exists() or remote.has(song_id):
            return {"state": "ready", "id": song_id}  # already in Lemody: just open it
    else:
        clean = urllib.parse.urlunparse(u._replace(fragment=""))
        song_id, url = "rq-" + hashlib.sha1(clean.encode()).hexdigest()[:16], clean
    title, artist = _oembed(url)
    title = title or (u.hostname or "").removeprefix("www.")
    _data(lambda: userdata.request_song(_uid(request), song_id, url, title, artist))
    if mailer.can_send():  # the owner hears about it straight away
        threading.Thread(target=tell_owner, daemon=True, name="lemo-tell-owner").start()
    return {"state": "requested", "id": song_id, "title": title, "artist": artist, "days": REQUEST_DAYS}


_tell_lock = threading.Lock()


def tell_owner() -> None:
    """Email Lemody's owner (LEMO_OWNER_EMAIL) about songs singers asked for and they
    haven't heard about yet. Runs right after each request (and again every 10 minutes,
    in case an email didn't go out). One at a time, so nobody's emailed twice."""
    with _tell_lock:
        try:
            new = userdata.untold_requests()
        except userdata.Unavailable:
            return
        if new and mailer.tell_owner(new):
            userdata.mark_told(new)
            worker.log(f"emailed the owner about {len(new)} song request(s)")


@app.get("/api/requests")
def my_requests(request: Request) -> list[dict]:
    if request.state.user is None:
        return []  # a guest hasn't asked for any
    return _data(lambda: userdata.my_requests(_uid(request)))


@app.get("/api/requests/all")
def all_requests(request: Request) -> dict:
    """Coming soon: every song people asked for (and who), and the ones added this week."""
    return _data(lambda: userdata.public_requests(_uid(request), time.time() - 7 * 86400))


@app.post("/api/requests/{song_id}/fulfil")
async def fulfil_request(request: Request, song_id: str, body: dict = Body(...)) -> dict:
    """A singer analysed a requested song on their own device (the link itself, or their own
    copy of the song): everyone who asked gets it now."""
    target = body.get("target")
    if not REQUEST_ID.match(song_id) or not isinstance(target, str) or not SONG_ID.match(target):
        raise HTTPException(400, "send {target: song id}")
    if not ((jobs.song_dir(target) / "reference.json").exists() or remote.has(target)):
        raise HTTPException(409, "that song isn't stored yet")
    n = _data(lambda: userdata.fulfil(song_id, target, _uid(request)))
    if not n:
        raise HTTPException(404, "this song was already added")
    await run_in_threadpool(deliver_requests)
    return {"ok": True}


@app.delete("/api/requests/{song_id}")
def cancel_request(request: Request, song_id: str) -> dict:
    if not REQUEST_ID.match(song_id):
        raise HTTPException(400, "invalid song id")
    _data(lambda: userdata.cancel_request(_uid(request), song_id))
    return {"ok": True}


def deliver_requests() -> None:
    """Requested songs that are now in Lemody go into the song list of everyone who asked."""
    try:
        waiting = userdata.pending_requests()
    except userdata.Unavailable:
        return
    for r in waiting:
        sid = r["target"]  # a link from another site: the song it was added as (once picked)
        if not sid or not ((jobs.song_dir(sid) / "reference.json").exists() or remote.has(sid)):
            continue
        e = catalog.load().get(sid, {})
        title, artist = e.get("title") or r["title"], e.get("artist") or r["artist"]
        people = userdata.deliver(r["songId"], sid, {"title": title, "artist": artist, "duration": e.get("duration")})
        mailed = mailer.notify_song_added(people, title, artist, sid)
        worker.log(f"request {r['songId']}: ready as {sid}, added to {len(people)} singer(s)' songs, {mailed} emailed")


@app.get("/api/me/likes")
def me_likes(request: Request) -> list[str]:
    """Songs you liked, the newest first."""
    return _data(lambda: userdata.list_likes(_uid(request)))


@app.put("/api/me/likes/{song_id}")
def me_like(request: Request, song_id: str) -> dict:
    _song(song_id)
    _data(lambda: userdata.like(_uid(request), song_id))
    return {"ok": True, "liked": True}


@app.delete("/api/me/likes/{song_id}")
def me_unlike(request: Request, song_id: str) -> dict:
    _song(song_id)
    _data(lambda: userdata.unlike(_uid(request), song_id))
    return {"ok": True, "liked": False}


@app.put("/api/me/songs/{song_id}")
def me_save_song(request: Request, song_id: str, body: dict = Body(...)) -> dict:
    if not PREF_KEY.match(song_id):
        raise HTTPException(400, "invalid song id")
    _data(lambda: userdata.save_song(_uid(request), song_id, body))
    return {"ok": True}


@app.delete("/api/me/songs/{song_id}")
def me_remove_song(request: Request, song_id: str) -> dict:
    if not PREF_KEY.match(song_id):
        raise HTTPException(400, "invalid song id")
    _data(lambda: userdata.remove_song(_uid(request), song_id))
    return {"ok": True}


@app.get("/api/featured")
def featured_list() -> list[dict]:
    out = []
    for f in storage.featured():
        sid = f"yt-{f['videoId']}" if f.get("videoId") else None
        st = jobs.MANAGER.status(sid) if sid else None
        ref = jobs.song_dir(sid) / "reference.json" if sid else None
        dur = None
        if ref and ref.exists():
            try:
                dur = json.loads(ref.read_text()).get("duration")
            except (OSError, json.JSONDecodeError):
                pass
        out.append({
            "id": sid, "title": f["title"], "artist": f.get("artist"), "lang": f.get("lang"), "group": f.get("group"),
            "duration": dur, "ready": bool(st and st["stage"] == "done"),
            "stage": st["stage"] if st else ("waiting" if _prepare_lock.locked() else None),
            "progress": st["progress"] if st else 0,
        })
    return out


_prepare_lock = threading.Lock()
# "prepare now": the singer asked for it, so don't wait for them to stop practising
_prepare_now = {"on": False}


def _queue_featured() -> None:
    """Prepare featured songs one by one, whenever no other song is being analysed."""
    if not _prepare_lock.acquire(blocking=False):
        return  # already running
    try:
        try:
            storage.resolve_featured()
        except Exception as e:  # offline: prepare the ones already resolved
            print(f"could not look up featured songs: {e}", flush=True)
        failed: set[str] = set()
        while True:
            todo = [
                f for f in storage.prepare_list()
                if f.get("videoId") and f"yt-{f['videoId']}" not in failed
                # done = analysed here or safe on the VPS (this machine's copy may have been cleared)
                and not (jobs.song_dir(f"yt-{f['videoId']}") / "reference.json").exists()
                and not remote.has(f"yt-{f['videoId']}")
            ]
            if not todo:
                break
            f = todo[0]
            sid = f"yt-{f['videoId']}"
            if storage.full():
                worker.log("song storage is full: featured songs not prepared")
                break
            while jobs.MANAGER.busy():  # a singer's own song goes first
                time.sleep(5)
            jobs.MANAGER.submit(sid, {"kind": "youtube", "videoId": f["videoId"], "title": f.get("title"), "artist": f.get("artist")})
            while (st := jobs.MANAGER.status(sid)) and st["stage"] not in {"done", "failed", "cancelled"}:
                time.sleep(3)
            if st and st["stage"] == "failed":
                failed.add(sid)  # don't retry in a loop; the next prepare tries again
    finally:
        _prepare_now["on"] = False
        _prepare_lock.release()


@app.post("/api/featured/prepare")
def featured_prepare(now: bool = False) -> dict:
    """Analyse every featured song that isn't ready yet (one at a time, in the background).
    now=true: start right away, even while someone is practising."""
    if not CONFIG.enable_youtube:
        raise HTTPException(403, "YouTube import is disabled (LEMO_ENABLE_YOUTUBE=false).")
    _no_server_analysis()
    if now:
        _prepare_now["on"] = True

    threading.Thread(target=_queue_featured, daemon=True).start()
    return {"ok": True, "message": "preparing featured songs in the background"}


@app.delete("/api/songs/{song_id}")
def delete(song_id: str) -> dict:
    """Songs are shared by everyone (uploads too): nobody deletes one for the others.
    Taking a song off your own list is DELETE /api/me/songs/{id}."""
    _song(song_id)
    raise HTTPException(403, "Songs in Lemody are shared with everyone, so they stay. Remove it from your songs instead.")


@app.get("/api/lyrics")
def find_lyrics(title: str, artist: str = "", duration: float = 0, videoId: str = "", songId: str = "") -> dict:
    """Ask every lyrics source at once; all candidates listed, best first. With the
    song's id, versions are checked against its singing: the ones that fit come first."""
    if not CONFIG.lrclib_enabled:
        raise HTTPException(403, "Online lyrics lookup is disabled (LEMO_ENABLE_LRCLIB=false).")
    vid = videoId if re.fullmatch(r"[A-Za-z0-9_-]{11}", videoId or "") else None
    notes = None
    if songId and SONG_ID.match(songId):
        d = jobs.song_dir(songId)
        if _here(d):
            # found and timed ahead of time (tools/prepare_lyrics.py, where YouTube and the
            # alignment model are available): every source's versions, the best one timed
            try:
                return json.loads((d / "lyrics.json").read_text())
            except (OSError, ValueError):
                pass
            try:
                ref = json.loads((d / "reference.json").read_text())
                notes, duration = ref.get("notes"), float(ref.get("duration") or duration)
            except (OSError, ValueError):
                notes = None
    try:
        return lyrics.find(title.strip(), artist.strip(), duration, vid, notes)
    except Exception as e:
        raise HTTPException(502, f"lyrics lookup failed: {e}") from e


@app.post("/api/lyrics/script")
def lyrics_script(body: dict = Body(...)) -> dict:
    """Lyrics lines in another script: to = latin (Hinglish) | deva (Hindi) | urdu.
    Lines that can't be converted honestly come back as null."""
    from . import translit

    lines, to = body.get("lines"), body.get("to")
    if to not in {"latin", "deva", "urdu"} or not isinstance(lines, list) or len(lines) > 600:
        raise HTTPException(400, "send {lines: [text], to: latin | deva | urdu}")
    return {"lines": translit.convert_lines([str(t) for t in lines], to)}


# ---- word-level lyric alignment -------------------------------------------------

_align_lock = threading.Lock()
_align_jobs: dict[str, dict] = {}


@app.post("/api/songs/{song_id}/align-plain")
def align_plain_lyrics(song_id: str, body: dict = Body(...)) -> dict:
    """Lyrics with no timing (pasted, or from a video's description): time every line to
    the singer. Call again with the same lines to poll."""
    d = _song(song_id)
    lines = [str(x) for x in (body.get("lines") or []) if str(x).strip()]
    if not lines or len(lines) > 400:
        raise HTTPException(400, "send {lines: [text, …]}")
    if not _here(d):
        raise HTTPException(404, "unknown song")
    if audio.stem_file(d, "vocals") is None and not (remote.pull(d) and audio.stem_file(d, "vocals")):
        raise HTTPException(404, "no vocal stem for this song")
    ref = json.loads((d / "reference.json").read_text())
    sung = [n for n in ref.get("notes", []) if n.get("sung", True)]
    span = (sung[0]["startTime"], sung[-1]["endTime"]) if sung else (0.0, float(ref.get("duration") or 0))
    storage.touch(d)
    _active()
    key = "plain-" + hashlib.sha1(json.dumps(lines).encode()).hexdigest()[:16]
    cache = d / f"align-{key}.json"
    if cache.exists():
        return {"status": "done", "lines": json.loads(cache.read_text())}
    if not _can_align():
        # no model here (the VPS). Usually the paste is this song's own words (corrected,
        # another spelling or script): timed from the song's timed lyrics, at once. If not,
        # the Mac that analyses songs times them; only if it doesn't get to it in a few
        # minutes are the lines timed roughly, to the sung phrases
        from . import align_queue, phrase_timing, text_align

        known = _known_timing(d, song_id)
        matched = text_align.time_lines(lines, known) if known else None
        if matched:
            cache.write_text(json.dumps(matched))
            return {"status": "done", "lines": matched}

        if align_queue.available():
            got = align_queue.result(song_id, key)
            if got and got.get("lines") is not None:
                cache.write_text(json.dumps(got["lines"]))
                return {"status": "done", "lines": got["lines"]}
            if got and got.get("error"):
                return {"status": "failed", "error": got["error"]}
            if align_queue.ask(song_id, key, {"kind": "plain", "lines": lines, "span": list(span)}) < align_queue.WAIT_SEC:
                return {"status": "running", "message": "timing the lyrics to the singer"}
        return {"status": "done", "lines": phrase_timing.time_lines(lines, ref.get("notes", []), float(ref.get("duration") or 0))}
    with _align_lock:
        job = _align_jobs.get(key)
        if job and job["status"] == "failed":
            _align_jobs.pop(key)
            return {"status": "failed", "error": job["error"]}
        if not job:
            job = {"status": "running"}
            _align_jobs[key] = job

            def run() -> None:
                from . import lyric_align

                try:
                    res = worker.run(lyric_align.align_plain_song, str(d), lines, span)
                    cache.write_text(json.dumps(res))
                    _align_jobs.pop(key, None)
                except Exception as e:  # report, don't fabricate
                    job.update(status="failed", error=str(e))

            threading.Thread(target=run, daemon=True).start()
    return {"status": "running", "message": "timing the lyrics to the singer"}


def _known_timing(d: Path, song_id: str) -> list[dict] | None:
    """The song's own timed lyrics (lyrics.json, timed on the Mac), here or in the store."""
    from . import align_queue

    for f in (d / "lyrics.json", (align_queue._store() or Path("/nonexistent")) / song_id / "lyrics.json"):
        try:
            timed = json.loads(f.read_text()).get("timed")
            if timed:
                return timed
        except (OSError, json.JSONDecodeError):
            continue
    return None


def _overlaps(matched: dict, line: dict, slack: float = 3.0) -> bool:
    """The words found for a line fall where the line is (give or take a few seconds)."""
    s, e = line.get("start"), line.get("end")
    if s is None or e is None:
        return True
    return matched["start"] >= float(s) - slack and matched["end"] <= float(e) + slack


def _can_align() -> bool:
    """Word timing runs the MMS model (torch): only where torch is installed."""
    import importlib.util

    return importlib.util.find_spec("torchaudio") is not None


@app.post("/api/songs/{song_id}/align")
def align_lyrics(song_id: str, body: dict = Body(...)) -> dict:
    """Idempotent: call again with the same lines to poll. Returns per-line words (or null)."""
    d = _song(song_id)
    lines = body.get("lines")
    if not isinstance(lines, list) or not lines or len(lines) > 400:
        raise HTTPException(400, "send {lines: [{start, end, text}]}")
    if audio.stem_file(d, "vocals") is None and not (remote.pull(d) and audio.stem_file(d, "vocals")):
        raise HTTPException(404, "no vocal stem for this song")
    storage.touch(d)
    _active()
    key = hashlib.sha1(json.dumps(lines, sort_keys=True).encode()).hexdigest()[:16]
    cache = d / f"align-{key}.json"
    if cache.exists():
        return {"status": "done", "lines": json.loads(cache.read_text())}
    if not _can_align():
        # no model here (the VPS): the words timed from the song's timed lyrics when they
        # match; else the Mac times them; if it doesn't get to it soon, the line timing
        # stays and words are estimated in the browser
        from . import align_queue, text_align

        known = _known_timing(d, song_id)
        matched = text_align.time_lines([str(ln.get("text") or "") for ln in lines], known) if known else None
        if matched and len(matched) == len(lines):
            words = [m["words"] if _overlaps(m, ln) else None for m, ln in zip(matched, lines)]
            if sum(w is not None for w in words) >= 0.6 * len(lines):
                cache.write_text(json.dumps(words))
                return {"status": "done", "lines": words}

        if align_queue.available():
            got = align_queue.result(song_id, key)
            if got and got.get("lines") is not None:
                cache.write_text(json.dumps(got["lines"]))
                return {"status": "done", "lines": got["lines"]}
            if not (got and got.get("error")) and align_queue.ask(song_id, key, {"kind": "lines", "lines": lines}) < align_queue.WAIT_SEC:
                return {"status": "running", "message": "timing each word to the singer"}
        return {"status": "unavailable"}
    with _align_lock:
        job = _align_jobs.get(key)
        if job and job["status"] == "failed":
            _align_jobs.pop(key)
            return {"status": "failed", "error": job["error"]}
        if not job:
            job = {"status": "running"}
            _align_jobs[key] = job

            def run() -> None:
                from . import lyric_align

                try:
                    res = worker.run(lyric_align.align_song, str(d), lines)
                    cache.write_text(json.dumps(res))
                    _align_jobs.pop(key, None)
                except Exception as e:  # report, don't fabricate
                    msg = str(e)
                    if "No space left" in msg or "Errno 28" in msg:
                        msg = "not enough free disk space to download the word-alignment model (~1.2 GB) — word timing stays estimated"
                    job.update(status="failed", error=msg)

            threading.Thread(target=run, daemon=True).start()
    first = not any((Path.home() / ".cache" / "torch" / "hub" / "checkpoints").glob("*.pt"))  # torchaudio keeps MMS_FA there
    return {"status": "running", "message": "timing each word to the singer" + (" (first time: downloading the ~1 GB model)" if first else "")}


# ---- today's top & the stats page ----------------------------------------------------------------


@app.get("/api/top")
def top_list(request: Request) -> dict:
    """Today's best 100 (each singer's best take), best first."""
    def run():
        top.tidy()
        uid = _uid(request)
        entries = [{k: v for k, v in e.items() if k != "uid"} | _voice_info(e["id"], e["uid"] == uid)
                   for e in userdata.top_list(top.today())]
        return {"day": top.today(), "resetsAt": top.resets_at(), "minSeconds": top.MIN_SECONDS, "entries": entries}

    return _data(run)


@app.post("/api/top/check")
def top_check(request: Request, body: dict = Body(...)) -> dict:
    """Would this score make today's top? (Only then is the take uploaded.)"""
    score = body.get("score")
    if not isinstance(score, (int, float)) or not 0 <= score <= 1:
        raise HTTPException(400, "send {score: 0..1}")
    song = body.get("songId")
    return _data(lambda: top.check(_uid(request), float(score), song if isinstance(song, str) and song else None))


async def _wav_upload(voice: UploadFile, tmp: str) -> Path:
    """The voice upload, to a file (at most 40 MB)."""
    wav = Path(tmp) / "voice.wav"
    size, limit = 0, 40 * 1024 * 1024
    with wav.open("wb") as out:
        while chunk := await voice.read(1 << 20):
            size += len(chunk)
            if size > limit:
                raise HTTPException(413, "recording too large")
            out.write(chunk)
    return wav


def _vocal_spans(song_id: str) -> list[list[float]] | None:
    """When the original singer sings in a song: worked out from its notes once, then kept in
    the database. None when the song's notes can't be read (the take isn't held back for it)."""
    spans = userdata.song_vocal(song_id)
    if spans is not None:
        return spans
    d = _song(song_id)
    try:
        if not _here(d):
            return None
        spans = top.vocal_spans(json.loads((d / "reference.json").read_text()).get("notes") or [])
    except (OSError, ValueError, KeyError):
        return None
    if spans:
        userdata.save_song_vocal(song_id, spans)
    return spans or None


@app.get("/api/leaderboard/{kind}")
def leaderboard(request: Request, kind: str) -> dict:
    """Who practised longest: today (India time, as today's top) or all time. The top 100."""
    if kind not in {"today", "all"}:
        raise HTTPException(404, "no such board")
    uid = None if request.state.user is None else _uid(request)
    since = top.resets_at() - 86400 if kind == "today" else None
    return _data(lambda: {"kind": kind, "resetsAt": top.resets_at(), "entries": userdata.practice_board(since, uid)})


@app.post("/api/top/submit")
async def top_submit(request: Request, frames: UploadFile, voice: UploadFile | None = None, meta: str = Form(...)) -> dict:
    """A take that made today's top: its result and pitch line — and the voice, if the singer
    shares it (kept while the take stays in the 100)."""
    try:
        m = json.loads(meta)
    except ValueError as e:
        raise HTTPException(400, "invalid meta") from e
    sid = m.get("songId")
    if not isinstance(sid, str) or not SONG_ID.match(sid) or not catalog.is_public(sid):
        raise HTTPException(400, "only songs in Lemody's library count")
    if request.state.user is None and voice is not None:
        raise HTTPException(401, "sign in to share your voice")
    fr = await frames.read(8 * 1024 * 1024 + 1)
    if len(fr) > 8 * 1024 * 1024:
        raise HTTPException(413, "pitch line too large")
    with tempfile.TemporaryDirectory() as tmp:
        wav = await _wav_upload(voice, tmp) if voice is not None else None
        try:
            def run():
                if request.state.user is not None:
                    userdata.touch_user(request.state.user)  # the name and photo shown with the take
                return top.add(_uid(request), m, fr, wav, _vocal_spans(sid))

            return await run_in_threadpool(lambda: _data(run))
        except top.Rejected as e:
            raise HTTPException(422, str(e)) from e


def _voice_info(take_id: str, mine: bool, admin: bool = False) -> dict:
    """hasVoice: this person can play the voice (a shared one, or their own private one; the
    admin hears both); voicePrivate: the singer kept it for themselves."""
    private = top.voice_private(take_id)
    return {"mine": mine, "hasVoice": top.has_voice(take_id) or ((mine or admin) and private), "voicePrivate": private}


def _admin_view(request: Request, take_id: str) -> bool:
    """The admin panel opened this take on the website (a key made on this server)."""
    return top.admin_view_ok(take_id, request.query_params.get("admin"))


def _public_meta(meta: dict, mine: bool, admin: bool) -> dict:
    """A changed score's reason is for its singer (and the admin); others see that it changed."""
    m = dict(meta or {})
    adj = m.get("adjusted")
    if adj and not (mine or admin):
        m["adjusted"] = {"original": adj.get("original"), "at": adj.get("at"), "parts": adj.get("parts") or []}  # not the reason
    if not admin:
        m.pop("adjustments", None)
    return m


@app.get("/api/top/{take_id}")
def top_take(request: Request, take_id: str) -> dict:
    """One take from today's top: everything to show its full result."""
    def run():
        e = top.get(take_id)
        if not e:
            return e
        mine, admin = userdata.top_owner(take_id) == _uid(request), _admin_view(request, take_id)
        return e | {"meta": _public_meta(e.get("meta"), mine, admin), "admin": admin} | _voice_info(take_id, mine, admin)

    try:
        e = _data(run)
    except top.Rejected as err:
        raise HTTPException(400, str(err)) from err
    if not e:
        raise HTTPException(404, "this take is no longer in today's top")
    return e


async def _save_voice(request: Request, take_id: str, voice: UploadFile | None, private: bool) -> dict:
    with tempfile.TemporaryDirectory() as tmp:
        wav = await _wav_upload(voice, tmp) if voice is not None else None
        try:
            await run_in_threadpool(lambda: _data(lambda: top.add_voice(_uid(request), take_id, wav, private)))
        except top.Rejected as e:
            raise HTTPException(422, str(e)) from e
    return {"ok": True, "private": private}


@app.get("/api/me/notices")
def my_notices(request: Request) -> list:
    """News from Lemody itself for you (e.g. a score on today's top was changed, and why)."""
    return _data(lambda: userdata.notices(_uid(request)))


@app.post("/api/top/{take_id}/voice")
async def top_share_voice(request: Request, take_id: str, voice: UploadFile | None = None) -> dict:
    """The singer lets everyone hear their take (without a recording: a private voice is shared)."""
    return await _save_voice(request, take_id, voice, False)


@app.post("/api/top/{take_id}/private-voice")
async def top_private_voice(request: Request, take_id: str, voice: UploadFile | None = None) -> dict:
    """The singer keeps their voice for themselves: saved, but only they can play it.
    (Its own address, so a server without private voices refuses it instead of sharing it.)"""
    return await _save_voice(request, take_id, voice, True)


@app.get("/api/top/{take_id}/voice")
def top_voice(request: Request, take_id: str):
    try:
        f = _data(lambda: top.voice(take_id, None if _admin_view(request, take_id) else _uid(request)))
    except top.Rejected as e:
        raise HTTPException(400, str(e)) from e
    if not f:
        raise HTTPException(404, "this take is no longer in today's top")
    return FileResponse(f, media_type="audio/mp4", headers={"Cache-Control": "private, max-age=86400"})


@app.get("/api/top/{take_id}/cover")
def top_cover(request: Request, take_id: str):
    """The singer's cover to download: the whole song, their voice where they sang. Only
    for the singer themselves (voice shared or private)."""
    uid = _uid(request)

    def run():
        if userdata.top_owner(take_id) != uid:
            return None, None
        return top.cover_file(take_id, uid), userdata.top_get(take_id)

    try:
        f, e = _data(run)
    except top.Rejected as err:
        raise HTTPException(422, str(err)) from err
    if not f:
        raise HTTPException(404, "only the singer can download their cover, while the take is on today's top")
    name = re.sub(r"[^\w\- ]+", "", f"{(e or {}).get('title') or 'song'} - my Lemody cover").strip() or "Lemody cover"
    return FileResponse(f, media_type="audio/mp4", filename=f"{name}.m4a", headers={"Cache-Control": "private, no-cache"})


@app.post("/api/stats/test")
def stats_test(request: Request, body: dict = Body(...)) -> dict:
    """A test started, or finished (with how long was sung)."""
    finished = bool(body.get("finished"))
    seconds = body.get("seconds") if finished else 0
    if not isinstance(seconds, (int, float)):
        seconds = 0
    sid = body.get("songId")
    sid = sid if isinstance(sid, str) and SONG_ID.match(sid) else None  # the song it's on (most sung)
    _data(lambda: userdata.count_test(top.today(), finished, float(seconds), sid))
    if request.state.user is not None:  # a signed-in singer's own history (their profile)
        day = body.get("day")
        score = body.get("score")
        scores = body.get("scores")
        text = lambda v: v[:200] if isinstance(v, str) and v.strip() else None  # noqa: E731
        entry = {
            "day": day if isinstance(day, str) and userdata.DAY.match(day) else top.today(),
            "finished": finished, "songId": sid, "title": text(body.get("title")), "artist": text(body.get("artist")),
            "seconds": max(0.0, min(float(seconds), 3600.0)),
            "score": float(score) if isinstance(score, (int, float)) and 0 <= score <= 1 else None,
            "scores": {k: v for k, v in scores.items() if isinstance(k, str) and len(k) < 20 and (v is None or isinstance(v, (int, float)))}
            if isinstance(scores, dict) and len(scores) <= 12 else None,
        }
        _data(lambda: userdata.log_test(_uid(request), entry))
    return {"ok": True}


# ---- profiles: yours (everything), anyone's (the days they sang), and finding singers ----------


@app.get("/api/me/profile")
def my_profile(request: Request) -> dict:
    def run():
        userdata.touch_user(request.state.user)  # gives a first username if there isn't one yet
        p = userdata.profile(_uid(request))
        cat = catalog.load()
        for h in p["history"]:  # tests from before names were kept: the name from the library
            e = cat.get(h["songId"] or "")
            if e and not h["title"]:
                h["title"], h["artist"] = e.get("title"), e.get("artist")
        return p

    return _data(run)


@app.put("/api/me/username")
def my_username(request: Request, body: dict = Body(...)) -> dict:
    name = body.get("username")
    if not isinstance(name, str):
        raise HTTPException(400, "send {username}")
    try:
        return {"username": _data(lambda: userdata.set_username(_uid(request), name))}
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@app.put("/api/me/about")
def my_about(request: Request, body: dict = Body(...)) -> dict:
    """Your bio and up to two links (shown on your public profile)."""
    try:
        return _data(lambda: userdata.set_about(_uid(request), body.get("bio"), body.get("links")))
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@app.put("/api/me/voice")
def my_voice(request: Request, body: dict = Body(...)) -> dict:
    """Your voice from the voice test (low, high, mid notes), or null to clear it."""
    try:
        def run():
            userdata.touch_user(request.state.user)  # a first visit's test is kept too
            return userdata.set_voice(_uid(request), body.get("voice"))

        return {"voice": _data(run)}
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@app.get("/api/users")
def users_find(q: str = "") -> list:
    return _data(lambda: userdata.find_users(q))


@app.get("/api/users/{username}")
def user_profile(username: str) -> dict:
    p = _data(lambda: userdata.public_profile(username)) if userdata.USERNAME.match(username) else None
    if not p:
        raise HTTPException(404, "no singer by that name")
    return p


@app.get("/api/stats")
def stats() -> dict:
    """Numbers for the stats page."""
    def run():
        s = userdata.stats(top.today())
        have = {e["id"] for e in catalog.all_songs() if catalog.is_public(e["id"])}
        listed = have | {r["id"] for r in _light_songs()}  # the songs waiting to be analysed are in the library too
        return {**s, "songs": len(listed), "inTop": len(userdata.top_ids())}

    return _data(run)


# ---- visitor analytics (analytics.py): page views from the web app; crawlers seen at the edge ----


@app.post("/api/a/hit", status_code=204)
async def analytics_hit(request: Request) -> None:
    """An event from the web app, sent with navigator.sendBeacon as text/plain JSON (no
    preflight, no sign-in). Never fails loudly: analytics mustn't break the site."""
    raw = await request.body()
    if len(raw) > 4000:
        return None
    try:
        body = json.loads(raw or b"{}")
    except ValueError:
        return None
    ip, ua = _ip(request), request.headers.get("user-agent") or ""
    try:
        await run_in_threadpool(analytics.collect, body, ip, ua)
    except Exception as e:
        print(f"analytics: hit not saved: {e}", flush=True)
    return None


@app.post("/api/a/edge", status_code=204)
def analytics_edge(request: Request, body: dict = Body(...)) -> None:
    """A crawler seen by the website's edge (Vercel middleware): its address and user agent,
    signed with LEMO_EDGE_SECRET. Off (404) unless that secret is set."""
    import hmac
    import os

    secret = os.environ.get("LEMO_EDGE_SECRET", "")
    if not secret or not hmac.compare_digest(request.headers.get("x-lemo-edge") or "", secret):
        raise HTTPException(404, "not found")
    ip, ua, path = body.get("ip"), body.get("ua"), body.get("path")
    if isinstance(ip, str) and isinstance(ua, str) and isinstance(path, str):
        analytics.crawler_hit_later(ip[:64], ua[:400], path[:200], via="edge")
    return None
