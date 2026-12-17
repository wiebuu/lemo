#!/bin/zsh
# Copies data/light.json to the VPS every 15 minutes while light_catalog.py runs, and once more when it ends.
cd "$(dirname "$0")/.."
V=wiecodes@143.244.128.206
push() { scp -q -o BatchMode=yes data/light.json "${V}:lemo/data/light.json.new" && ssh -o BatchMode=yes $V 'mv ~/lemo/data/light.json.new ~/lemo/data/light.json' && echo "$(date +%H:%M) pushed $(python3 -c "import json;print(len(json.load(open('data/light.json'))))") songs"; }
while pgrep -f tools/light_catalog.py >/dev/null; do push; sleep 900; done
push
