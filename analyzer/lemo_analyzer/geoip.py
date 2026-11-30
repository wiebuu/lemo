"""Country and network (ASN) of an IP address, from DB-IP's free "lite" databases
(MaxMind DB format, CC BY 4.0: https://db-ip.com). No extra packages: a small reader for
the .mmdb format, memory-mapped so the ~1 GB VPS doesn't hold the files in RAM.

The files live in <data_dir>/geoip/ (country.mmdb, asn.mmdb). `refresh()` downloads them
when missing or older than ~5 weeks; until then lookups just answer None."""

from __future__ import annotations

import gzip
import ipaddress
import mmap
import struct
import threading
import time
import urllib.request
from datetime import date
from functools import lru_cache
from pathlib import Path

from .config import CONFIG

DIR = CONFIG.data_dir / "geoip"
URLS = {
    "country": "https://download.db-ip.com/free/dbip-country-lite-{ym}.mmdb.gz",
    "asn": "https://download.db-ip.com/free/dbip-asn-lite-{ym}.mmdb.gz",
}
MAX_AGE = 35 * 86400
_META_MARKER = b"\xab\xcd\xefMaxMind.com"


class MMDB:
    """Read-only MaxMind DB (v2) reader: lookup(ip) -> the record (dict) or None."""

    def __init__(self, path: Path | str | None = None, data: bytes | None = None):
        if data is None:
            with open(path, "rb") as f:
                self.buf = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
        else:
            self.buf = data
        at = self.buf.rfind(_META_MARKER, max(0, len(self.buf) - 128 * 1024))
        if at < 0:
            raise ValueError("not a MaxMind DB file")
        self.meta, _ = self._decode(at + len(_META_MARKER), at + len(_META_MARKER))
        self.nodes = int(self.meta["node_count"])
        self.rsize = int(self.meta["record_size"])
        if self.rsize not in (24, 28, 32):
            raise ValueError(f"unsupported record size {self.rsize}")
        self.nbytes = self.rsize // 4  # bytes per node (two records)
        self.tree = self.nodes * self.nbytes
        self.data = self.tree + 16
        self.v6 = int(self.meta.get("ip_version", 4)) == 6
        self._v4start = None

    # ---- the search tree ----

    def _record(self, node: int, bit: int) -> int:
        b = self.buf
        o = node * self.nbytes
        if self.rsize == 24:
            o += bit * 3
            return (b[o] << 16) | (b[o + 1] << 8) | b[o + 2]
        if self.rsize == 32:
            return struct.unpack_from(">I", b, o + bit * 4)[0]
        # 28 bits: the middle byte's halves belong to the two records
        if bit == 0:
            return ((b[o + 3] & 0xF0) << 20) | (b[o] << 16) | (b[o + 1] << 8) | b[o + 2]
        return ((b[o + 3] & 0x0F) << 24) | (b[o + 4] << 16) | (b[o + 5] << 8) | b[o + 6]

    def _walk(self, node: int, bits: int, nbits: int) -> int:
        for i in range(nbits - 1, -1, -1):
            if node >= self.nodes:
                break
            node = self._record(node, (bits >> i) & 1)
        return node

    def lookup(self, ip: str):
        try:
            a = ipaddress.ip_address(ip)
        except ValueError:
            return None
        if a.version == 6 and a.ipv4_mapped:
            a = a.ipv4_mapped
        if a.version == 4:
            if self.v6:
                if self._v4start is None:
                    self._v4start = self._walk(0, 0, 96)
                node = self._walk(self._v4start, int(a), 32) if self._v4start < self.nodes else self._v4start
            else:
                node = self._walk(0, int(a), 32)
        else:
            if not self.v6:
                return None
            node = self._walk(0, int(a), 128)
        if node <= self.nodes:  # == nodes: nothing known for this address
            return None
        off = node - self.nodes - 16 + self.data
        return self._decode(off, self.data)[0]

    # ---- the data section ----

    def _decode(self, off: int, base: int):
        b = self.buf
        ctrl = b[off]
        off += 1
        kind = ctrl >> 5
        if kind == 1:  # pointer
            ss = (ctrl >> 3) & 3
            v = ctrl & 7
            if ss == 0:
                p = (v << 8) | b[off]
            elif ss == 1:
                p = ((v << 16) | (b[off] << 8) | b[off + 1]) + 2048
            elif ss == 2:
                p = ((v << 24) | (b[off] << 16) | (b[off + 1] << 8) | b[off + 2]) + 526336
            else:
                p = struct.unpack_from(">I", b, off)[0]
            val, _ = self._decode(base + p, base)
            return val, off + ss + 1
        if kind == 0:  # extended type
            kind = 7 + b[off]
            off += 1
        size = ctrl & 0x1F
        if size == 29:
            size = 29 + b[off]
            off += 1
        elif size == 30:
            size = 285 + ((b[off] << 8) | b[off + 1])
            off += 2
        elif size == 31:
            size = 65821 + ((b[off] << 16) | (b[off + 1] << 8) | b[off + 2])
            off += 3
        if kind == 2:  # utf-8 string
            return bytes(b[off:off + size]).decode("utf-8", "replace"), off + size
        if kind == 3:  # double
            return struct.unpack_from(">d", b, off)[0], off + 8
        if kind == 4:  # bytes
            return bytes(b[off:off + size]), off + size
        if kind in (5, 6, 9, 10):  # unsigned ints
            return int.from_bytes(b[off:off + size], "big"), off + size
        if kind == 8:  # int32
            v = int.from_bytes(b[off:off + size], "big")
            return (v - (1 << (8 * size)) if size and v >> (8 * size - 1) else v), off + size
        if kind == 7:  # map
            out = {}
            for _ in range(size):
                k, off = self._decode(off, base)
                out[k], off = self._decode(off, base)
            return out, off
        if kind == 11:  # array
            arr = []
            for _ in range(size):
                v, off = self._decode(off, base)
                arr.append(v)
            return arr, off
        if kind == 14:  # boolean (value in the size)
            return bool(size), off
        if kind == 15:  # float
            return struct.unpack_from(">f", b, off)[0], off + 4
        return None, off + size  # data cache container / end marker: not used in lookups


# ---- the two databases, loaded when present -------------------------------------------------

_dbs: dict[str, tuple[float, MMDB | None]] = {}
_lock = threading.Lock()


def _db(name: str) -> MMDB | None:
    f = DIR / f"{name}.mmdb"
    try:
        mtime = f.stat().st_mtime
    except OSError:
        return None
    with _lock:
        got = _dbs.get(name)
        if got and got[0] == mtime:
            return got[1]
        try:
            db = MMDB(f)
        except Exception as e:
            print(f"geoip: can't read {f.name}: {e}", flush=True)
            db = None
        _dbs[name] = (mtime, db)
        _cached.cache_clear()
        return db


@lru_cache(maxsize=4096)
def _cached(ip: str) -> tuple[str | None, int | None, str | None]:
    country = asn = org = None
    c = _db("country")
    if c:
        r = c.lookup(ip) or {}
        country = ((r.get("country") or {}).get("iso_code") or None) if isinstance(r, dict) else None
    a = _db("asn")
    if a:
        r = a.lookup(ip) or {}
        if isinstance(r, dict):
            asn = r.get("autonomous_system_number")
            org = r.get("autonomous_system_organization")
    return country, asn, org


def lookup(ip: str) -> dict:
    """{"country": "IN" | None, "asn": 55836 | None, "org": "Reliance Jio…" | None}"""
    _db("country"), _db("asn")  # notice a newer file (clears the cache)
    country, asn, org = _cached(ip)
    return {"country": country, "asn": asn, "org": org}


# ---- keeping the files current ---------------------------------------------------------------

_refreshing = threading.Event()


def _months(today: date) -> list[str]:
    prev = date(today.year - (today.month == 1), (today.month - 2) % 12 + 1, 1)
    return [today.strftime("%Y-%m"), prev.strftime("%Y-%m")]


def _download(name: str) -> bool:
    DIR.mkdir(parents=True, exist_ok=True)
    for ym in _months(date.today()):
        url = URLS[name].format(ym=ym)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Lemody/1.0 (+https://lemodysounds.online)"})
            with urllib.request.urlopen(req, timeout=60) as r:
                raw = gzip.decompress(r.read())
            MMDB(data=raw)  # a good file, before it replaces the old one
            tmp = DIR / f".{name}.mmdb.tmp"
            tmp.write_bytes(raw)
            tmp.replace(DIR / f"{name}.mmdb")
            print(f"geoip: {name} database updated ({ym})", flush=True)
            return True
        except Exception as e:
            print(f"geoip: couldn't get {url}: {e}", flush=True)
    return False


def refresh(force: bool = False) -> None:
    """Download missing/old databases (blocking)."""
    for name in URLS:
        f = DIR / f"{name}.mmdb"
        if force or not f.exists() or time.time() - f.stat().st_mtime > MAX_AGE:
            _download(name)


def refresh_later() -> None:
    """refresh() in the background, at most once per process run at a time."""
    if _refreshing.is_set():
        return
    _refreshing.set()

    def go():
        try:
            refresh()
        finally:
            threading.Timer(86400, _refreshing.clear).start()  # look again tomorrow

    threading.Thread(target=go, daemon=True, name="lemo-geoip").start()
