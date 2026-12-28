#!/usr/bin/env python3
"""作りなおした下絵の「どの候補を採ったか」を、tools/plates.md の末尾の表に書く。
  python3 tools/picks.py            … 下の PICKS から表を書きなおす
候補は tools/regen.py が .playwright-mcp/plates-cand/<場面>-<seed>.png に作る。"""
import importlib.util
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('regen', ROOT / 'tools' / 'regen.py')
regen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(regen)

# 下絵の id → 採った候補の seed
PICKS = {
    'mado-3a': 1343, 'mado-3b': 1344, 'mado-4a': 1442, 'mado-4b': 1441, 'mado-5a': 1563, 'mado-5b': 1561,
    'kokkyo-5a': 8543, 'kokkyo-5b': 8544, 'watari-3a': 13341, 'watari-3b': 13342,
    'kotoba-3b': 17342, 'kodama-4b': 9443, 'maboroshi-1a': 18172,
}

subjects = {s[0]: s[3] for s in regen.SCENES}
rows = ['| 下絵 | seed | 主題（SUBJECT） |', '|---|---|---|']
for pid, seed in PICKS.items():
    rows.append(f'| `{pid}` | {seed} | {subjects[pid[:-1]]} |')
block = '<!-- picks:start -->\n' + '\n'.join(rows) + '\n<!-- picks:end -->'
p = ROOT / 'tools' / 'plates.md'
s = p.read_text()
if '<!-- picks:start -->' in s:
    s = re.sub(r'<!-- picks:start -->.*<!-- picks:end -->', lambda m: block, s, flags=re.S)
else:
    s = s.rstrip('\n') + '\n\n### 2026年12月の作りなおし（絵の調子をそろえる）\n\n「そろえること」の基準から外れていた絵を、主題を書きなおして作りなおした。上の一覧の主題より、こちらが新しい。\n\n' + block + '\n'
p.write_text(s)
print(len(PICKS), 'picks')
