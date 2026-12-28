#!/usr/bin/env python3
"""js/plates.js の行を入れかえる（なければ、同じ場面の行のあとに足す）。
  python3 tools/setrow.py 'mado-3a | .45 .50 | .62 .40 | 説明 | in' ..."""
import re
import sys
from pathlib import Path

p = Path(__file__).resolve().parent.parent / 'js' / 'plates.js'
lines = p.read_text().split('\n')
for row in sys.argv[1:]:
    pid = row.split('|')[0].strip()
    idx = [i for i, l in enumerate(lines) if l.split('|')[0].strip() == pid]
    if idx:
        lines[idx[0]] = row
        print('replaced', pid)
        continue
    scene = pid[:-1]
    sib = [i for i, l in enumerate(lines) if re.match(rf'{re.escape(scene)}[a-z] \|', l)]
    if sib:
        at = max(i for i in sib if lines[i].split('|')[0].strip() < pid) + 1 if any(lines[i].split('|')[0].strip() < pid for i in sib) else sib[0]
    else:
        rail, n = scene.rsplit('-', 1)
        prev = [i for i, l in enumerate(lines) if re.match(rf'{re.escape(rail)}-\d+[a-z] \|', l) and int(re.match(rf'{re.escape(rail)}-(\d+)', l).group(1)) < int(n)]
        at = max(prev) + 1
    lines.insert(at, row)
    print('added', pid)
p.write_text('\n'.join(lines))
