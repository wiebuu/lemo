#!/bin/zsh
# Keeps matching every undecided song and deleting the decided songs' music from the VPS, until none is left.
# Waits out YouTube's limits inside karaoke_all.py. Run from analyzer/:  nohup caffeinate -i tools/karaoke_overnight.sh > data/karaoke_overnight.log 2>&1 &
cd "$(dirname "$0")/.."
PY=.venv/bin/python
pass=0
while true; do
  pass=$((pass+1))
  only=""; [ $pass -le 2 ] && only="--only-vps"   # first the songs only the VPS has, then everything left
  echo "$(date +%H:%M) pass $pass"
  $PY -u tools/karaoke_all.py $only --workers 2 --shard 0 > data/karaoke_all.0.log 2>&1 &
  p0=$!
  $PY -u tools/karaoke_all.py $only --workers 2 --shard 1 > data/karaoke_all.1.log 2>&1 &
  p1=$!
  while kill -0 $p0 2>/dev/null || kill -0 $p1 2>/dev/null; do
    sleep 1200
    $PY tools/karaoke_all.py --drop-decided 2>&1 | tail -1   # also songs decided by the other matchers
  done
  $PY tools/karaoke_all.py --drop-decided 2>&1 | tail -1
  left=$(grep -h "songs to match" data/karaoke_all.0.log data/karaoke_all.1.log | awk '{s+=$1} END{print s+0}')
  echo "$(date +%H:%M) pass $pass done; $left songs were still to match at its start"
  [ "$left" -eq 0 ] && [ $pass -gt 2 ] && break
  [ $pass -gt 12 ] && break
  sleep 600
done
echo "$(date +%H:%M) finished"
