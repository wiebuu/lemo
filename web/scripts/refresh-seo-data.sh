#!/bin/sh
# Refreshes what the song pages are built from (run before committing, then build):
#   song-facts.json  what Lemody measured in each analysed song's melody (on the VPS)
#   catalog.json     every song in Lemody (public catalog) + whether a karaoke video was matched,
#                    and whether it's only listed so far (light: not ready to sing yet)
set -e
cd "$(dirname "$0")"
VPS=wiecodes@143.244.128.206
ssh $VPS 'nice -n 15 python3 - /var/www/lemo-songs' < song-facts.py > song-facts.json.new && mv song-facts.json.new song-facts.json
curl -sf https://api.lemodysounds.online/api/catalog > /tmp/lemo-catalog.json
ssh $VPS 'cat /home/wiecodes/lemo/data/karaoke.json' > /tmp/lemo-karaoke.json
python3 - <<'PY'
import json
cat = json.load(open('/tmp/lemo-catalog.json'))
kar = json.load(open('/tmp/lemo-karaoke.json'))
has = {i for i, r in kar.items() if isinstance(r, dict) and isinstance(r.get('match'), dict) and r['match'].get('video')}
out = []
for s in cat:
    if not str(s.get('id', '')).startswith('yt-') or not s.get('title'):
        continue
    out.append({k: v for k, v in {
        'id': s['id'], 'title': s['title'], 'artist': s.get('artist') or '', 'lang': s.get('lang'),
        'duration': round(s['duration']) if s.get('duration') else None, 'views': s.get('views'),
        'karaoke': True if s['id'] in has else None, 'light': True if s.get('light') else None,
    }.items() if v is not None})
json.dump(out, open('catalog.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(f'catalog.json: {len(out)} songs, {sum(1 for x in out if x.get("karaoke"))} with a karaoke video, {sum(1 for x in out if not x.get("light"))} ready to sing')
PY
