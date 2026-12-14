"""Where the catalog stands on rights: how many songs are safe to host and how many are not.
Changes nothing. Run from analyzer/:  .venv/bin/python tools/licence_report.py
Songs with a known licence go in <data>/licences.json:
  {"yt-abc": {"licence": "public-domain", "source": "https://...", "by": "who made the recording"}}"""
import collections
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lemo_analyzer import catalog  # noqa: E402

lic = catalog._licences()
songs = [e for e in catalog.all_songs() if catalog.is_public(e["id"])]
count = collections.Counter(catalog.licence_of(e["id"], lic) for e in songs)
print(f"{len(songs)} public songs")
for k, n in count.most_common():
    print(f"  {k:14} {n:5}  {'safe' if k in catalog.SAFE else 'NOT cleared'}")
risky = [e for e in songs if catalog.licence_of(e["id"], lic) not in catalog.SAFE]
risky.sort(key=lambda e: -int(e.get("plays") or 0))
print("\nmost played songs that are not cleared:")
for e in risky[:15]:
    print(f"  {e.get('plays') or 0:5} plays  {e['id']}  {e.get('title')} - {e.get('artist')}")
