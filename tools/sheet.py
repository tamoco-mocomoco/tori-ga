#!/usr/bin/env python3
"""候補の絵を、場面ごとに1枚にならべる（見くらべ用）。  python3 tools/sheet.py mado-3 kokkyo-5"""
import glob
import sys
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
CAND = ROOT / '.playwright-mcp' / 'plates-cand'
S = 380
for scene in sys.argv[1:]:
    files = sorted(glob.glob(str(CAND / f'{scene}-*.png')))
    if not files:
        continue
    sheet = Image.new('RGB', (S * len(files), S + 22), '#F4F0E8')
    d = ImageDraw.Draw(sheet)
    for i, f in enumerate(files):
        sheet.paste(Image.open(f).convert('RGB').resize((S, S)), (i * S, 22))
        d.text((i * S + 6, 5), Path(f).stem, fill='#4A4340')
    sheet.save(CAND / f'_sheet-{scene}.jpg', quality=80)
    print(CAND / f'_sheet-{scene}.jpg')
