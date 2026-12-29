#!/usr/bin/env python3
"""下絵の作りなおし（Issue #58）: 候補をまとめて生成する。

ローカルの画像生成サーバー（http://127.0.0.1:8000、プリセット sdxl）が動いていること。
候補は .playwright-mcp/plates-cand/<場面>-<seed>.png に出る（git には入れない）。
採った絵は sips で JPEG にして img/plates/ へ置き、seed を tools/plates.md に書く。

  python3 tools/regen.py            # まだ無い候補を、ぜんぶ作る
  python3 tools/regen.py mado-3     # その場面だけ
"""
import base64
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
    # 2026年12月に足した4本（折り鶴・かご・となり・傘）
    ('orizuru-1', 19141, 3, 'a low desk by a pale window, one small square sheet of pale paper on the desk, soft evening light, pale blue-grey, cream and a touch of soft pink', 'person, hands'),
    ('orizuru-2', 19241, 3, 'a wide bright classroom window with a long pale windowsill, one tiny folded paper shape on the sill, bare branches outside, pale cream, light blue and soft yellow', 'person'),
    ('orizuru-3', 19341, 3, 'long strings of many tiny folded paper shapes in soft pastel colors hanging in front of a bright window, pale pink, pale yellow, light blue and cream', 'flowers, leaves, flags'),
    ('orizuru-3', 19351, 4, 'many thin threads hanging down from the top of the paper, each strung with tiny soft dabs of pastel color like small folded papers, a pale misty window far behind, pale pink, pale yellow, light blue and cream', 'curtain, curtains, fabric, flowers, leaves, flags'),
    ('orizuru-4', 19441, 3, 'a wide pale sea under soft mist, one tiny distant ship on the horizon, a small pale box on a quay in the foreground, pale blue-grey and cream', 'person'),
    ('orizuru-5', 19541, 3, f'inside a large pale tent with soft light coming through the cloth, {FIG} a small child sitting on the floor far away holding a small piece of paper, pale ochre, cream and soft grey', ''),
    ('orizuru-5', 19551, 4, 'the inside of a very wide pale tent in soft misty light, a row of low pale beds far away, a tiny blurred silhouette of a small child sitting on the floor very far away, almost dissolved in the mist, a small pale box beside, pale ochre, cream and soft grey', 'woman, adult, robe, hood, large figure'),
    ('kago-1', 20141, 3, 'a dim misty room at night, one softly glowing pale rectangle of light with a single small pale blue flower shape in it, pale indigo, grey and soft blue', 'chair, monitors, clutter, person'),
    ('kago-2', 20241, 3, 'many small pale blue flowers repeating all over the paper like a soft pattern, almost all the same, pale blue, cream and light indigo', 'vase, leaves, person'),
    ('kago-3', 20341, 3, 'a wide pale blue-grey wall with one very small closed window high up, thin faint vertical lines like the bars of a cage in the mist, pale blue, grey and cream', 'person, prison'),
    ('kago-4', 20441, 3, 'a pale empty table by a window, one single small soft red berry on the table, a wide empty pale surface, cream, pale grey and a touch of soft red', 'person, bowl, many berries'),
    ('kago-4', 20451, 3, 'one single small soft red berry resting on a wide empty pale surface, a faint pale window far behind in the mist, almost nothing else, cream, pale grey and a touch of soft red', 'person, vase, jug, cup, bowl, bottle, still life, many berries, branch'),
    # レビュー（Issue #97）: 巣とバイオリンだけ、ものが写実的で立体的に見えた。描きこまず、ほかの絵と同じところまでぼかす
    ('sudachi-1', 9661, 6, 'a pink and gold dawn sky full of soft watercolor blooms and paper grain, two or three thick soft brown branch strokes, on them a small vague warm brown smudge like a bird nest, the nest is only a blurred blot with a few loose strokes, muted cream, soft pink and pale gold', 'egg, eggs, thin twigs, fine lines, detailed twigs, thorns, realistic nest, smooth gradient, deep shadow'),
    ('su-4', 14461, 6, 'a vague pale brown ring-shaped blot like an empty nest, a loose soft wash with a paler empty middle, resting on one soft brown branch stroke, a few faint ink blue dabs in the wash, pale cream, soft brown and ink blue', 'egg, eggs, hand, woven strips, ribbons, basket, cast shadow, torn paper, collage, detailed twigs, fine lines'),
    ('shirabe-3', 15361, 5, 'a dim misty basement room, a small high window, a soft shaft of pale light falling on a vague blurred pale brown violin shape lying on a low stand, the violin is only a soft smudge with bleeding edges, dust floating, pale brown, grey and cream', 'orange, strings, glossy, varnish, shiny, sharp outline, detailed violin, person'),
    # 「nest」と書くと、卵の入った写実的な巣になる。ことばを使わず、形だけを書く
    ('sudachi-1', 9681, 6, 'a pink and gold dawn sky with soft watercolor blooms and paper grain, one thick soft brown branch stroke rising from the lower left and forking, at the fork a small soft brown bowl-shaped blot with bleeding edges, blurred, no details, muted cream, soft pink and pale gold', 'nest, egg, eggs, twigs, thin lines, fine lines, flowers, blossoms, petals, fruit, leaves, drips'),
    # ぼかして置いた絵が「ピントの合っていない写真」に見えた（Issue #97 のつづき）。ものの名前を書かず、色と形のにじみとして作る。
    # 巣は、うまくいった su-4a（茶色の輪のにじみ）を手本にわたす
    ('sudachi-1', 9701, 4, 'a pink and gold dawn sky with soft watercolor blooms and paper grain, one thick soft brown branch stroke rising from the lower left and forking, a small soft pale brown ring-shaped blot resting on the fork of the branch, muted cream, soft pink and pale gold', 'nest, egg, eggs, twigs, thin lines, fine lines, flowers, blossoms, petals, fruit, leaves, drips, gold, splatter', ('su-4-14463', 0.45)),
    # 手本が強い（0.45）と、手本と同じ大きな輪だけの絵になる。弱くして、空と枝を出す
    ('sudachi-1', 9711, 4, 'a pink and gold dawn sky with soft watercolor blooms and paper grain, one thick soft brown branch stroke rising from the lower left and forking, a small soft pale brown ring-shaped blot resting on the fork of the branch, muted cream, soft pink and pale gold', 'nest, egg, eggs, twigs, thin lines, fine lines, flowers, blossoms, petals, fruit, leaves, drips, gold, splatter', ('su-4-14463', 0.22)),
    ('shirabe-3', 15381, 3, 'a dim misty basement room, a small high window, a soft shaft of pale light falling on a low wooden stand, on the stand one small soft amber brown gourd-shaped blot with bleeding edges, dust floating, pale brown, grey and cream', 'violin, guitar, strings, glossy, varnish, shiny, sharp outline, person, vase, bottle, jug, pear, fruit'),
    ('shirabe-3', 15391, 3, 'a dim misty basement room, a small high window, a soft shaft of pale light falling on a low wooden stand covered with a pale cloth, dust floating in the light, pale brown, grey and cream', 'violin, guitar, strings, person, vase, bottle, fruit, objects'),
    # レビュー（Issue #85・#88・#89・#90）を受けた作りなおし
    ('kago-1', 20161, 4, 'a dim misty room at night, one softly glowing pale rectangle of light, inside it one single small flower with soft cornflower blue petals, the flower is clearly blue, pale indigo, grey and soft blue', 'chair, monitors, clutter, person, white flower'),
    ('kago-4', 20461, 4, 'one single tiny dull crimson berry painted as a soft flat blot of watercolor with blurred bleeding edges, a thin faint curved stem, a wide empty pale background with a faint rose wash, cream, pale grey and a touch of dull red', 'person, vase, jug, cup, bowl, bottle, still life, many berries, highlight, reflection, shiny, shadow, table edge, crack, torn paper, cherry'),
    ('tonari-4', 21461, 4, 'a small warm room, a low table by a pale window with a wide empty window sill, exactly two small cups on the table, soft steam, an open curtain, warm cream, soft yellow and pale brown', 'person, face, three cups, teapot, kettle, jug, many cups'),
    ('tonari-5', 21561, 4, 'morning, close view of an apartment balcony with a thin iron railing of simple straight vertical bars, a small shallow dish of water on the floor, open curtains behind, pale apartment wall, soft morning sun, cream, pale gold and light blue', 'person, stone balustrade, columns, ornate, arch'),
    ('kasa-1', 22161, 3, f'a small bus stop in soft grey evening rain, {FIG} exactly two people standing close together under one single shared pale umbrella far away, nobody else, wet street reflecting pale light, pale grey-blue, cream and soft yellow', 'three people, crowd, two umbrellas, many umbrellas'),
    ('kasa-5', 22561, 4, f'a rainy street with soft light breaking through the clouds, {FIG} exactly two people far away seen from behind walking close together under one single large shared pale umbrella, long pale reflections on the wet ground, pale grey-blue, cream and pale gold', 'two umbrellas, many umbrellas, crowd, three people'),
    ('kago-5', 20541, 3, 'an open window with a pale curtain drifting, outside a market street in morning mist with many soft patches of different colors, pale yellow, soft green, pale pink, light blue and cream', ''),
    ('tonari-1', 21141, 3, 'the pale wall of an old apartment block with rows of small balconies, one balcony with a closed pale curtain, late afternoon light, pale grey, cream and soft ochre', 'person'),
    ('tonari-2', 21241, 3, f'two neighboring balconies on a pale apartment wall seen from outside, pale laundry hanging on one, a closed curtain on the other, {FIG} a person on the left balcony far away, soft afternoon light, cream, pale grey and light blue', ''),
    ('tonari-3', 21341, 3, 'a long open-air corridor of an old apartment block, a row of pale closed doors, a small mailbox stuffed with newspapers by one door, evening light at the far end, pale grey, cream and warm ochre', ''),
    ('tonari-3', 21351, 3, 'a long pale open-air corridor of an apartment block in soft daylight, a row of pale doors fading into mist, one small mailbox with pale papers sticking out, pale grey, cream and light blue', 'dark, black shadows, dark brown, lamp, person'),
    ('tonari-4', 21441, 3, 'a small warm room, a low table with two small cups and a kettle, soft steam, a pale window with an open curtain, warm cream, soft yellow and pale brown', 'person, face'),
    ('tonari-5', 21541, 3, 'morning, a balcony railing with a small shallow dish of water on it, open curtains behind, pale apartment wall, soft morning sun, cream, pale gold and light blue', 'person'),
    ('kasa-1', 22141, 3, f'a small bus stop in soft grey evening rain, {FIG} two people standing close under one pale umbrella far away, wet street reflecting pale light, pale grey-blue, cream and soft yellow', ''),
    ('kasa-2', 22241, 3, f'inside a bus on a rainy evening seen from the back, rows of pale seats and misty windows with soft warm lights outside, one empty seat, {FIG} a few passengers far away, pale grey-blue and warm amber', 'face'),
    ('kasa-2', 22251, 4, 'the pale misty inside of a bus seen from the back, soft rows of pale seat shapes almost dissolved in mist, large foggy windows with blurred warm lights outside, one thin horizontal handrail, pale grey-blue, cream and warm amber', 'dark, dark blue, heavy shadows, detailed, person, face'),
    ('kasa-3', 22341, 3, f'a quiet street corner in thin drizzle, {FIG} a few people passing each other far away, a small pale doorway, puddles, pale grey, cream and soft ochre', ''),
    ('kasa-4', 22441, 3, 'a small town seen from above after rain, soft roofs and wet streets shining, the clouds opening with pale sunlight, pale grey-blue, cream and pale gold', ''),
    ('kasa-5', 22541, 3, f'a rainy street with soft light breaking through the clouds, {FIG} two people far away walking under one pale umbrella, long pale reflections on the wet ground, pale grey-blue, cream and pale gold', ''),
]


def generate(prompt, negative, seed, ref=None):
    body = dict(prompt=prompt, negative_prompt=negative, preset='sdxl', width=1024, height=1024,
                steps=25, seed=seed, n=1, raw_prompt=True)
    if ref:  # 手本の絵（候補の名前, 強さ）: その絵のにじみかたを引きつぐ
        body['reference_image'] = base64.b64encode((OUT / f'{ref[0]}.png').read_bytes()).decode()
        body['reference_scale'] = ref[1]
    body = json.dumps(body).encode()
    req = urllib.request.Request(URL, data=body, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=1800) as res:
        return json.load(res)['images'][0]['path']


def main():
    only = set(sys.argv[1:])
    OUT.mkdir(parents=True, exist_ok=True)
    for scene, seed0, n, subject, neg, *more in SCENES:
        ref = more[0] if more else None
        if only and scene not in only:
            continue
        for i in range(n):
            seed = seed0 + i
            dst = OUT / f'{scene}-{seed}.png'
            if dst.exists():
                continue
            t = time.time()
            try:
                src = generate(HEAD + subject + TAIL, NEG + (', ' + neg if neg else ''), seed, ref)
            except Exception as e:  # サーバーがまだ立ちあがっていない、など
                print(f'{scene} {seed}: 失敗 {e}', flush=True)
                time.sleep(10)
                continue
            shutil.copyfile(src, dst)
            print(f'{scene} {seed}: {time.time() - t:.0f}s', flush=True)


if __name__ == '__main__':
    main()
