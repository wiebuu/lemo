"""Keeping scrapers and floods off the API.

- Impostors: a request whose user agent claims a crawler that can be checked (Googlebot,
  Bingbot, Applebot, GPTBot …) but whose address isn't that company's is refused. The check
  (published IP ranges, else forward-confirmed reverse DNS) runs once per address in the
  background; until it's done the request goes through, so real crawlers are never held up.
- Floods: each address gets a budget of requests a minute (mobile networks put many people
  behind one address, so it's generous); past it, 429 until the minute rolls on.
"""

from __future__ import annotations

import threading
import time
from collections import OrderedDict

from . import bots

PER_MINUTE = 600  # requests a minute from one address
_window: dict[str, list[float]] = {}  # ip -> [window start, count]
_lock = threading.Lock()

# ip|operator -> "ok" | "fake" | "checking"
_verdicts: "OrderedDict[str, str]" = OrderedDict()
_MAX_VERDICTS = 20000


def too_many(ip: str, now: float | None = None) -> bool:
    """True once this address has used up this minute's requests."""
    if not ip:
        return False
    now = now or time.time()
    with _lock:
        w = _window.get(ip)
        if not w or now - w[0] >= 60:
            _window[ip] = [now, 1]
            if len(_window) > 50000:  # forget quiet addresses
                for k in [k for k, v in _window.items() if now - v[0] >= 60]:
                    _window.pop(k, None)
            return False
        w[1] += 1
        return w[1] > PER_MINUTE


def _check(key: str, ua: str, ip: str) -> None:
    try:
        # this already runs in the background, so the reverse-DNS check is done right here
        # (bots.classify alone would answer "pending" until a later lookup finished)
        verdict = bots.classify(ua, ip, dns=lambda a: (True, bots.fcrdns(a)))["cls"]
    except Exception:
        verdict = "unknown"
    with _lock:
        _verdicts[key] = "fake" if verdict == "spoofed_bot" else "ok"


def impostor(ua: str, ip: str) -> bool:
    """True for a request that pretends to be a crawler it isn't (as far as is known yet)."""
    m = bots.match(ua or "")
    if not m or not ip:
        return False
    op = m[1]
    if op not in bots.VERIFIABLE:
        return False
    key = f"{ip}|{op}"
    with _lock:
        v = _verdicts.get(key)
        if v is None:
            _verdicts[key] = "checking"
            if len(_verdicts) > _MAX_VERDICTS:
                _verdicts.popitem(last=False)
    if v is None:
        threading.Thread(target=_check, args=(key, ua, ip), daemon=True, name="lemo-bot-check").start()
        return False
    return v == "fake"
