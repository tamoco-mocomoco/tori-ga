#!/usr/bin/env python3
"""採った候補を JPEG にして img/plates/ へ置く。
  python3 tools/take.py orizuru-1a=19141 kago-1a=20143:.08,.08,.92,.92 tonari-1a=21143::pale
うしろの数は、切りとる範囲（左 上 右 下の割合）。絵の中に紙のふちが描かれてしまったときに、内がわだけを使う。
さいごに pale とつけると、茶色や影の強い絵を、ほかの絵の淡さにそろえる（彩度とコントラストを下げ、紙の色を少しまぜる）。
そのうしろに「横,たて,半径,強さ」をつけると、その丸のなかだけは淡くせず、色を強さの倍にする（1 なら、もとの色のまま）（話のかなめになる色を、のこすとき）。
  python3 tools/take.py kago-4a=20463:.06,.06,.96,.96:pale:.45,.38,.15,1"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
for pair in sys.argv[1:]:
    pid, rest = pair.split('=')
    seed, box, look, keep = (rest.split(':') + ['', '', ''])[:4]
    im = Image.open(ROOT / '.playwright-mcp' / 'plates-cand' / f'{pid[:-1]}-{seed}.png').convert('RGB')
    if box:
        l, t, r, b = (float(v) for v in box.split(','))
        im = im.crop((round(l * im.width), round(t * im.height), round(r * im.width), round(b * im.height))).resize((1024, 1024), Image.LANCZOS)
    raw = im
    if look == 'pale':
        im = ImageEnhance.Contrast(ImageEnhance.Color(im).enhance(0.7)).enhance(0.88)
        im = Image.blend(im, Image.new('RGB', im.size, '#F4F0E8'), 0.14)
    if keep:
        cx, cy, r, k = (float(v) for v in keep.split(','))
        mask = Image.new('L', im.size, 0)
        ImageDraw.Draw(mask).ellipse([(cx - r) * im.width, (cy - r) * im.height, (cx + r) * im.width, (cy + r) * im.height], fill=255)
        mask = mask.filter(ImageFilter.GaussianBlur(r * im.width * 0.35))
        im = Image.composite(ImageEnhance.Color(raw).enhance(k), im, mask)
    im.save(ROOT / 'img' / 'plates' / f'{pid}.jpg', quality=82)
    print(pid, '<-', seed, box, look, keep)
