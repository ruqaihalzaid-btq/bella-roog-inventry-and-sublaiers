#!/bin/zsh
# Makes the guide videos again from scenes.json, img/ (English pages) and img-ar/ (Arabic pages), on a Mac.
# Usage: guide/source/make.sh [en|ar]   (both when left out)
set -e
root="${0:A:h:h:h}"; work=$(mktemp -d); cd "$work"
only="${1:-}"; cp -R "$root/guide/source/img" img; cp -R "$root/guide/source/img-ar" img-ar; cp "$root/guide/source/scenes.json" "$root/guide/source/make.swift" .
cp "$root/assets/website-qr.png" img/qr.png; cp "$root/public/logo.png" img/logo.png; mkdir aud
python3 - <<'P'
import json, subprocess
from concurrent.futures import ThreadPoolExecutor
s = json.load(open('scenes.json'))
def f(j):
    l, i, t = j
    if l == 'en': t = t.replace('Bella Roog', 'Bella Roag').replace('KD,', 'K D,').replace('BD.', 'B D.')
    subprocess.run(['say', '-v', 'Samantha' if l == 'en' else 'Majed', '-r', '165' if l == 'en' else '205', '-o', f'aud/{l}{i}.aiff', t], check=True)
with ThreadPoolExecutor(4) as e: list(e.map(f, [(l, i, x['v' + l]) for i, x in enumerate(s) for l in ('en', 'ar')]))
P
swiftc -O make.swift -o make
[ "$only" = ar ] || ./make en "$root/guide/Bella-Roog-guide-English.mp4" &
[ "$only" = en ] || ./make ar "$root/guide/Bella-Roog-guide-Arabic.mp4" &
wait
echo "work folder: $work"
