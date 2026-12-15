#!/bin/zsh
# Waits until the existing songs are matched (karaoke_overnight.sh finished), or until 02:00, then adds new popular
# songs (karaoke_first.py) until 06:00. Run from analyzer/.
cd "$(dirname "$0")/.."
while pgrep -f karaoke_overnight.sh >/dev/null && ! { [ $((10#$(date +%H))) -ge 2 ] && [ $((10#$(date +%H))) -lt 12 ]; }; do sleep 120; done
echo "$(date +%H:%M) starting new songs"
exec .venv/bin/python -u tools/karaoke_first.py --chunk 4 --until 06:00
