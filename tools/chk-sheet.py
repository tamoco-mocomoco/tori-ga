#!/usr/bin/env python3
"""コマに入れた見えかたの確認用: .playwright-mcp/chk/<id>.png を1枚にならべる"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
D = Path(__file__).resolve().parent.parent / '.playwright-mcp' / 'chk'
ids = (D / 'ids.txt').read_text().split()
S, cols = 300, 5
rows = (len(ids) + cols - 1) // cols
sheet = Image.new('RGB', (S * cols, (S + 18) * rows), '#F4F0E8')
d = ImageDraw.Draw(sheet)
for i, k in enumerate(ids):
    x, y = (i % cols) * S, (i // cols) * (S + 18)
    sheet.paste(Image.open(D / f'{k}.png').convert('RGB').resize((S, S)), (x, y + 18))
    d.text((x + 6, y + 3), k, fill='#4A4340')
sheet.save(D / (sys.argv[1] if len(sys.argv) > 1 else '_sheet.jpg'), quality=85)
