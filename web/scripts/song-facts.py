#!/usr/bin/env python3
"""Facts about each song's melody, for its page on the site (/sing/…).

Reads every <songs dir>/<id>/reference.json (the melody Lemody analysed: notes,
tempo, chords) and prints one JSON object { id: facts } to stdout. Read-only.
Run where the songs are (the VPS), e.g.:

    ssh wiecodes@<vps> 'python3 - /var/www/lemo-songs' < web/scripts/song-facts.py > web/scripts/song-facts.json

Pure Python (no numpy), so it runs on the server as it is.
"""
import json
import math
import os
import sys

NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]


def wpct(pairs, q):
    """weighted percentile of (value, weight) pairs"""
    pairs = sorted(pairs)
    total = sum(w for _, w in pairs)
    acc = 0.0
    for v, w in pairs:
        acc += w
        if acc >= q * total:
            return v
    return pairs[-1][0]


def corr(a, b):
    ma, mb = sum(a) / 12, sum(b) / 12
    num = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    den = math.sqrt(sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b))
    return num / den if den else 0.0


def key_of(hist):
    best = []
    for tonic in range(12):
        rot = hist[tonic:] + hist[:tonic]
        best.append((corr(rot, MAJOR), tonic, 'major'))
        best.append((corr(rot, MINOR), tonic, 'minor'))
    best.sort(reverse=True)
    (r1, t, mode), (r2, _, _) = best[0], best[1]
    return {'tonic': NAMES[t], 'mode': mode, 'sure': round(r1, 3), 'margin': round(r1 - r2, 3)}


CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
LINE = 120  # columns in the picture of the melody


def line_of(notes, dur, low, high):
    """The whole song's melody in LINE columns, for the picture on its page: two characters each, the
    lowest and the highest note sung in that stretch (0 = C#1, MIDI 25), or '..' where nobody sings.
    Strays (octave slips of the pitch tracker) are left out."""
    cols = [None] * LINE
    for n in notes:
        p = round(n['midiPitch'])
        if n['endTime'] - n['startTime'] < 0.09 or p < low - 3 or p > high + 4:
            continue
        a = min(LINE - 1, int(n['startTime'] / dur * LINE))
        b = min(LINE - 1, int(n['endTime'] / dur * LINE))
        for i in range(a, b + 1):
            c = cols[i]
            cols[i] = (min(c[0], p), max(c[1], p)) if c else (p, p)
    enc = lambda p: CHARS[max(0, min(len(CHARS) - 1, p - 25))]
    return ''.join(enc(c[0]) + enc(c[1]) if c else '..' for c in cols)


def facts(ref):
    notes = [n for n in ref.get('notes') or [] if n.get('sung', True) and n['endTime'] - n['startTime'] >= 0.06 and n.get('midiPitch')]
    dur = float(ref.get('duration') or 0)
    if len(notes) < 40 or dur < 30:
        return None
    notes.sort(key=lambda n: n['startTime'])
    pw = [(n['midiPitch'], n['endTime'] - n['startTime']) for n in notes]
    low, high = round(wpct(pw, 0.03)), round(wpct(pw, 0.97))
    mid = wpct(pw, 0.5)
    held = [n for n in notes if n['endTime'] - n['startTime'] >= 0.25]
    top = max(held or notes, key=lambda n: n['midiPitch'])
    # the top note only counts if it isn't a stray (an octave slip of the pitch tracker)
    top_pitch = round(top['midiPitch'])
    if top_pitch > high + 4:
        top_pitch, top = high, None
    sung = sum(w for _, w in pw)
    longest = max(notes, key=lambda n: n['endTime'] - n['startTime'])

    leaps = 0
    big = []
    for a, b in zip(notes, notes[1:]):
        if b['startTime'] - a['endTime'] < 0.4:
            jump = abs(b['midiPitch'] - a['midiPitch'])
            if 5 <= jump <= 19:
                leaps += 1
                big.append((b['startTime'], jump))
    fast = sum(1 for _, w in pw if w < 0.15)
    per_min = sung / 60 or 1

    # the hardest 20 seconds: high notes, jumps and fast notes together
    hardest = None
    for start in range(0, max(1, int(dur) - 20), 5):
        win = [n for n in notes if start <= n['startTime'] < start + 20]
        if len(win) < 8:
            continue
        score = sum(max(0, n['midiPitch'] - mid) * (n['endTime'] - n['startTime']) for n in win)
        score += sum(j for t, j in big if start <= t < start + 20) * 0.6
        score += sum(1 for n in win if n['endTime'] - n['startTime'] < 0.15) * 0.4
        if not hardest or score > hardest[1]:
            hardest = (start, score)

    hist = [0.0] * 12
    for p, w in pw:
        hist[round(p) % 12] += w
    for h in ref.get('harmony') or []:
        c = h.get('confidence') or 0
        for pc in h.get('pcs') or []:
            hist[pc % 12] += 0.25 * c * (h['end'] - h['start'])

    span = high - low
    # 1 (easy) … 5 (hard): range, jumps, speed and how high it sits
    d = 1.0
    d += min(1.6, max(0, span - 9) / 7)
    d += min(1.0, leaps / per_min / 10)
    d += min(0.8, fast / max(1, len(notes)) * 2.5)
    d += 0.5 if top_pitch >= 74 or low <= 45 else 0
    difficulty = max(1, min(5, round(d)))

    return {
        'low': low, 'high': high, 'span': span, 'median': round(mid, 1),
        'top': top_pitch, 'topAt': round(top['startTime']) if top else None,
        'longest': round(longest['endTime'] - longest['startTime'], 1), 'longestAt': round(longest['startTime']),
        'tempo': round(ref['tempo']) if ref.get('tempo') else None,
        'key': key_of(hist),
        'leapsPerMin': round(leaps / per_min, 1),
        'notesPerSec': round(len(notes) / sung, 2) if sung else 0,
        'vocalShare': round(sung / dur, 2),
        'firstVoice': round(notes[0]['startTime']),
        'hardestAt': hardest[0] if hardest else None,
        'duration': round(dur),
        'difficulty': difficulty,
        # the raw difficulty score: the site grades songs against each other (1–5) from it
        'score': round(d, 2),
        'line': line_of(notes, dur, low, high),
    }


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else '/var/www/lemo-songs'
    out = {}
    for sid in sorted(os.listdir(root)):
        p = os.path.join(root, sid, 'reference.json')
        if not os.path.isfile(p):
            continue
        try:
            with open(p) as f:
                ref = json.load(f)
            if ref.get('analysisStatus') not in (None, 'ready'):
                continue
            f_ = facts(ref)
            if f_:
                out[sid] = f_
        except Exception as e:  # one broken file shouldn't stop the rest
            print(f'{sid}: {e}', file=sys.stderr)
    json.dump(out, sys.stdout, separators=(',', ':'))


if __name__ == '__main__':
    main()
