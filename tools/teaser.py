"""紹介ページ（index.html）の絵をつくる。

  python3 tools/teaser.py

- img/teaser/<レール>.jpg … 20の物語の、はじめの場面の小さな絵（360px）
- img/teaser/s-<下絵>.jpg … 「たとえば」のコマの絵（720px）。いちばん上のコマは、下絵（img/plates/）をそのまま使う
- 鳥のとまる枝の線（index.html に書きうつす。コマの一辺を 100 とした座標）を、画面に出す

枝のかたちは、ゲーム（js/main.js の drawPerch）と同じ計算。
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAILS = ['mado', 'haguruma', 'eki', 'tane', 'tsubuyaki', 'wakuchin', 'kokkyo', 'kodama', 'todai', 'hyo',
         'watari', 'su', 'shirabe', 'hama', 'kotoba', 'maboroshi', 'orizuru', 'kago', 'tonari', 'kasa']
FIRST = {'hyo': 'hyo-1b'}  # はじめの場面の絵（a がないレール）
# 大きく見せるコマ: 下絵と、鳥のとまる場所（js/plates.js の perch）
PANELS = {'sudachi-2a': (30, 25), 'mado-1a': (35, 36), 'mado-2a': (30, 40), 'mado-3a': (62, 40)}
BS = 17  # 鳥の大きさ（コマの一辺の 17%）


def curve(a, c, b, n=12):
    return [((1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1])
            for t in (i / n for i in range(n + 1))]


def taper(pts, w0, w1):
    up, down = [], []
    for i, q in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
        ln = ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** 0.5 or 1
        nx, ny = -(b[1] - a[1]) / ln, (b[0] - a[0]) / ln
        w = (w0 + (w1 - w0) * (i / (len(pts) - 1))) / 2
        up.append(f'{q[0] + nx * w:.2f} {q[1] + ny * w:.2f}')
        down.insert(0, f'{q[0] - nx * w:.2f} {q[1] - ny * w:.2f}')
    return 'M' + 'L'.join(up) + 'L' + 'L'.join(down) + 'Z'


def twig(x, y):
    d = 1 if x < 50 else -1
    edge = (-1.5 if d > 0 else 101.5, y + 3.5)
    tip = (x + d * BS * 0.6, y + 0.2)
    main = curve(edge, ((edge[0] + x) / 2, y + 0.3), tip, 16)
    k1, k2 = main[round(0.72 * 16)], main[round(0.45 * 16)]
    s1 = curve(k1, (k1[0] + d * BS * 0.16, k1[1] - BS * 0.1), (k1[0] + d * BS * 0.36, k1[1] - BS * 0.24), 6)
    s2 = curve(k2, (k2[0] + d * BS * 0.12, k2[1] + BS * 0.08), (k2[0] + d * BS * 0.3, k2[1] + BS * 0.2), 6)
    paths = [taper(main, 1.5, 0.43), taper(s1, 0.55, 0.26)]
    if abs(x - edge[0]) > BS * 1.6:
        paths.append(taper(s2, 0.5, 0.21))
    return ''.join(f'<path d="{p}"/>' for p in paths)


def main():
    out = ROOT / 'img' / 'teaser'
    out.mkdir(exist_ok=True)
    for rail in RAILS:
        src = ROOT / 'img' / 'plates' / f'{FIRST.get(rail, rail + "-1a")}.jpg'
        Image.open(src).convert('RGB').resize((360, 360), Image.LANCZOS).save(out / f'{rail}.jpg', quality=78, optimize=True, progressive=True)
    for pid, (x, y) in PANELS.items():
        if pid.startswith('mado'):
            Image.open(ROOT / 'img' / 'plates' / f'{pid}.jpg').convert('RGB').resize((720, 720), Image.LANCZOS).save(out / f's-{pid}.jpg', quality=82, optimize=True, progressive=True)
        print(pid, twig(x, y))


if __name__ == '__main__':
    main()
