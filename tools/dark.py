#!/usr/bin/env python3
"""暗い下絵（明るさの平均が 140 未満）をならべる。js/plates.js の DARK に書く。  python3 tools/dark.py"""
import glob
from pathlib import Path
from PIL import Image, ImageStat

ROOT = Path(__file__).resolve().parent.parent
dark = []
for f in sorted(glob.glob(str(ROOT / 'img' / 'plates' / '*.jpg'))):
    lum = ImageStat.Stat(Image.open(f).convert('L').resize((64, 64))).mean[0]
    if lum < 140:
        dark.append((Path(f).stem, round(lum)))
print(' '.join(f'{n}' for n, _ in dark))
print(dark)
