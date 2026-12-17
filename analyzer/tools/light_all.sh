#!/bin/zsh
# Runs the light catalog builder until every line of the song lists is resolved, then a last copy to the VPS.
cd "$(dirname "$0")/.."
while pgrep -f tools/light_catalog.py >/dev/null; do sleep 20; done
nice -n 15 .venv/bin/python -u tools/light_catalog.py --max 5000 >> data/light_catalog.log 2>&1
pkill -f tools/light_push.sh; tools/light_push.sh
