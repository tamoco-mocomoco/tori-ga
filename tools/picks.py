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
    'kotoba-3b': 17342, 'kodama-4b': 9441, 'maboroshi-1a': 18172,
    'eki-5b': 3541, 'wakuchin-2a': 7263, 'wakuchin-2b': 7261, 'haguruma-3a': 2342, 'haguruma-3b': 2344, 'shirabe-2a': 15242, 'shirabe-3a': 15393,
    'watari-2a': 13242, 'watari-2b': 13241, 'kodama-2a': 9241, 'kodama-2b': 9243, 'hama-5a': 16572,
    'haguruma-4a': 2444, 'haguruma-4b': 2442, 'kokkyo-3a': 8341, 'kokkyo-3b': 8342, 'wakuchin-5a': 7542, 'wakuchin-5b': 7544,
    'kodama-1a': 9143, 'todai-2b': 11242, 'todai-4c': 11441, 'tane-2a': 4241, 'tane-3a': 4343, 'hyo-4a': 12443, 'hyo-4b': 12444,
    'kodama-4a': 9442,
    'sudachi-1a': 9711, 'sudachi-1b': 9711, 'su-4a': 14463, 'su-4b': 14465,
    # 2026年12月に足した4本
    'orizuru-1a': 19141, 'orizuru-1b': 19143, 'orizuru-2a': 19243, 'orizuru-2b': 19242, 'orizuru-3a': 19354, 'orizuru-3b': 19351,
    'orizuru-4a': 19441, 'orizuru-4b': 19443, 'orizuru-5a': 19553, 'orizuru-5b': 19552,
    'kago-1a': 20163, 'kago-1b': 20141, 'kago-2a': 20241, 'kago-2b': 20242, 'kago-3a': 20341, 'kago-3b': 20343,
    'kago-4a': 20463, 'kago-4b': 20451, 'kago-5a': 20542, 'kago-5b': 20541,
    'tonari-1a': 21143, 'tonari-1b': 21142, 'tonari-2a': 21242, 'tonari-2b': 21243, 'tonari-3a': 21351, 'tonari-3b': 21352,
    'tonari-4a': 21461, 'tonari-4b': 21443, 'tonari-5a': 21562, 'tonari-5b': 21564,
    'kasa-1a': 22143, 'kasa-2a': 22252, 'kasa-2b': 22251, 'kasa-3a': 22342, 'kasa-3b': 22343,
    'kasa-4a': 22442, 'kasa-4b': 22441, 'kasa-5a': 22562,
}

def subject(scene, seed):
    """その seed を出した主題（同じ場面を、主題を変えて何度か作っているので、seed の範囲で見わける）"""
    for name, seed0, n, text, *_ in regen.SCENES:
        if name == scene and seed0 <= seed < seed0 + n:
            return text
    raise SystemExit(f'{scene} の seed {seed} を出した主題が、regen.py にない')


rows = ['| 下絵 | seed | 主題（SUBJECT） |', '|---|---|---|']
for pid, seed in PICKS.items():
    rows.append(f'| `{pid}` | {seed} | {subject(pid[:-1], seed)} |')
block = '<!-- picks:start -->\n' + '\n'.join(rows) + '\n<!-- picks:end -->'
p = ROOT / 'tools' / 'plates.md'
s = p.read_text()
if '<!-- picks:start -->' in s:
    s = re.sub(r'<!-- picks:start -->.*<!-- picks:end -->', lambda m: block, s, flags=re.S)
else:
    s = s.rstrip('\n') + '\n\n### 2026年12月の作りなおし（絵の調子をそろえる）\n\n「そろえること」の基準から外れていた絵を、主題を書きなおして作りなおした。上の一覧の主題より、こちらが新しい。\n\n' + block + '\n'
p.write_text(s)
print(len(PICKS), 'picks')
