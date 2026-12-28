#!/usr/bin/env python3
"""下絵の作りなおし（Issue #58）: 候補をまとめて生成する。

ローカルの画像生成サーバー（http://127.0.0.1:8000、プリセット sdxl）が動いていること。
候補は .playwright-mcp/plates-cand/<場面>-<seed>.png に出る（git には入れない）。
採った絵は sips で JPEG にして img/plates/ へ置き、seed を tools/plates.md に書く。

  python3 tools/regen.py            # まだ無い候補を、ぜんぶ作る
  python3 tools/regen.py mado-3     # その場面だけ
"""
import json
import shutil
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / '.playwright-mcp' / 'plates-cand'
URL = 'http://127.0.0.1:8000/generate'

# 画風の決まり文句は、もとのまま（抽象的な淡いにじみ。紙の白を多く）。
# 人は「遠くの、小さな、にじんだ影」とだけ書く。髪・服・家具のようすは書かない（書くと、さし絵ふうになる）。
HEAD = 'abstract pale watercolor painting, '
TAIL = (', soft wet-on-wet washes bleeding into paper, misty light, lots of empty pale paper, minimal, '
        'low contrast, dreamy, indistinct shapes')
NEG = ('anime, cartoon, manga, line art, ink outlines, sharp edges, photo, photorealistic, 3d render, '
       'text, letters, signature, watermark, frame, border, saturated colors, black, high contrast, '
       'detailed face, bird, birds, illustration, close-up, portrait, hair, clothes, '
       'glossy, vivid orange, vivid red, turquoise')

FIG = 'a faint tiny figure of'

# 場面 | 最初の seed | 何枚 | 主題 | ネガティブに足すことば
SCENES = [
    ('mado-3', 1341, 4, f'a large pale window seen from inside a room, thin bare branches outside in the rain, {FIG} a small child sitting far away at the lower left, grey-blue and warm cream', 'chair, furniture'),
    ('mado-4', 1441, 4, f'an open window with a pale curtain drifting, a thin branch with fresh green buds outside, {FIG} a small child at the window reaching toward the branch, cream, pale yellow and soft green', 'baby'),
    ('mado-5', 1561, 4, f'spring, {FIG} a small child far away looking up at a tree with pale pink blossoms, a pale building behind in the mist, pale pink, cream and light blue', 'dress'),
    ('kokkyo-5', 8541, 4, f'a long pale grey concrete wall across a bare field in thin morning sun, a faint chalk drawing on the wall, one small pink flower at its base, {FIG} a child standing before the wall far away, pale grey, cream and soft pink', ''),
    ('watari-3', 13341, 4, f'a row of large bright windows with bare tree branches outside, {FIG} a small child far away by the windows, a sheet of paper with one thin line, pale cream, soft green and light grey', ''),
    ('kotoba-3', 17341, 3, f'a bright window with a large tree outside, {FIG} two small children side by side far away at the window, warm sunlight, pale cream, warm yellow and soft green', ''),
    ('kodama-4', 9441, 3, f'a quiet room at night, the soft pale yellow glow of a small lamp on a desk, {FIG} a person far away bending over the desk, pale indigo, cream and soft yellow', ''),
    ('maboroshi-1', 18171, 3, f'a dim misty room at night, one softly glowing pale rectangle of light, {FIG} a person in front of it, pale indigo, grey and cold white', 'chair, monitors, clutter'),
    ('eki-5', 3541, 3, f'morning light beyond a pale arch, {FIG} two people walking away side by side with long soft shadows, cream, pale gold and light blue', ''),
    # 語りに「その人」「白衣の人」が出るので、ベッドに小さなふくらみを（Issue #76・#74）
    ('wakuchin-2', 7261, 4, 'a quiet pale room at dawn seen from across the room, a narrow white bed with the small soft shape of someone asleep under a pale blanket, a small pale head on the pillow, a tiny glass vial on a bedside table, a pale bright window, pale blue, cream and soft yellow', 'face'),
    ('wakuchin-2', 7271, 4, f'a quiet pale room at dawn seen from across the room, a narrow white bed with the small soft shape of someone asleep under a pale blanket, {FIG} a person in white standing by the bright window far away, a tiny glass vial on a bedside table, pale blue, cream and soft yellow', 'face'),
    ('wakuchin-2', 7251, 3, 'a quiet room at dawn, the soft pale mound of a blanket on a bed, a tiny glass vial catching the light on a small table, a pale window, pale blue, cream and soft yellow', 'face, person'),
    ('haguruma-3', 2341, 4, 'a pale factory wall and one pipe in grey-violet mist, murky water falling from the pipe into a river, faint distant chimneys, pale grey, dull violet and ochre', 'dark brown, crimson, magenta'),
    ('shirabe-2', 15241, 3, 'a dim misty basement room, a small high window with a soft shaft of pale light, the faint long shape of a violin case in the corner, pale brown, grey and cream', 'orange'),
    ('shirabe-3', 15341, 3, 'a dim misty basement room, a small high window, a soft shaft of pale light falling on the faint pale brown shape of a violin, dust floating, pale brown, grey and cream', 'orange, strings'),
    ('watari-2', 13241, 4, 'a low table by a pale window, a few open notebooks and a small cup on it, a snowy garden outside, pale cream and grey', 'rubble, debris, ruin'),
    ('kodama-2', 9241, 4, 'a quiet room at night seen from a distance, the soft pale yellow glow of a small lamp on a desk, a small cup, a pale window, pale indigo, cream and soft yellow', ''),
    ('hama-5', 16571, 3, 'a wide clean white sandy beach, gentle pale blue waves, one small piece of driftwood, vast empty sand, white, cream and pale blue', 'teal, green sea, person'),
    ('haguruma-4', 2441, 4, 'three huge pale gear wheels standing still in mist as large soft round shapes, a soft shaft of pale light from above, blue-grey with a little rust brown', 'many small gears, machinery'),
    ('kokkyo-3', 8341, 4, 'over the top of a pale wall, a small distant village in the mist, soft roofs, a few tiny warm lit windows, thin smoke, dusk, pale grey-violet, ochre and warm yellow', 'flat shapes, geometric'),
    ('wakuchin-5', 7541, 4, f'a town square in soft morning mist, pale houses with open windows, {FIG} people gathering far away, cream, pale gold, soft green and light blue', 'flat shapes, geometric'),
    ('kodama-1', 9141, 3, f'a quiet misty room at night, a softly glowing pale screen on a desk, {FIG} a person sitting before it far away, a pale window, pale indigo, grey and warm pale light', ''),
    ('todai-2', 11241, 3, 'a small pale lighthouse on a rocky cape in night rain, one tiny warm light in its window, pale indigo, grey and warm amber', ''),
    ('todai-4', 11441, 3, 'a small pale lighthouse at night, a wide soft beam of light sweeping over misty waves toward a tiny boat, pale indigo, grey and warm yellow', ''),
    ('tane-2', 4241, 3, 'wide bare wet soil after rain, one very small green sprout low in the foreground, puddles reflecting the sky, soft rain clouds, pale grey-blue, ochre and a touch of fresh green', 'tree, tall plant'),
    ('tane-3', 4341, 3, 'a thin young sapling in an empty lot, a small ring of stones around its base, spring light, pale green, cream and ochre', 'smoke, dark column, person'),
    ('hyo-4', 12441, 4, f'a wide empty hall at night under soft warm lamps, two long pale tables with small piles of white paper, {FIG} a few people far away, pale grey-blue and warm amber', 'boxes, clutter'),
    ('sudachi-1', 9641, 4, 'a small empty bird nest of twigs on a high bare tree branch at dawn, soft pink and gold sky behind, muted cream, soft pink and pale gold', 'egg, eggs'),
    ('su-4', 14441, 4, 'an empty nest woven from twigs and strips of pale paper on a branch, soft light, pale cream, soft brown and ink blue', 'egg, eggs, hand'),
]


def generate(prompt, negative, seed):
    body = json.dumps(dict(prompt=prompt, negative_prompt=negative, preset='sdxl', width=1024, height=1024,
                           steps=25, seed=seed, n=1, raw_prompt=True)).encode()
    req = urllib.request.Request(URL, data=body, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=1800) as res:
        return json.load(res)['images'][0]['path']


def main():
    only = set(sys.argv[1:])
    OUT.mkdir(parents=True, exist_ok=True)
    for scene, seed0, n, subject, neg in SCENES:
        if only and scene not in only:
            continue
        for i in range(n):
            seed = seed0 + i
            dst = OUT / f'{scene}-{seed}.png'
            if dst.exists():
                continue
            t = time.time()
            try:
                src = generate(HEAD + subject + TAIL, NEG + (', ' + neg if neg else ''), seed)
            except Exception as e:  # サーバーがまだ立ちあがっていない、など
                print(f'{scene} {seed}: 失敗 {e}', flush=True)
                time.sleep(10)
                continue
            shutil.copyfile(src, dst)
            print(f'{scene} {seed}: {time.time() - t:.0f}s', flush=True)


if __name__ == '__main__':
    main()
