# 下絵（plates）のつくり方

`img/plates/` の下絵は、ローカルの画像生成（Stable Diffusion XL）で事前につくって同梱しています。
プレイ中に画像生成は動きません。

## 設定

- モデル: `stabilityai/stable-diffusion-xl-base-1.0`（1024×1024、25 steps）
- 1つの場面につき2枚（`<レール>-<場面>a.jpg` / `b.jpg`）。JPEG 品質 82 前後
- プロンプトは「画風の決まり文句」で主題をはさむ

```
abstract pale watercolor painting, <主題>, soft wet-on-wet washes bleeding into paper,
misty light, lots of empty pale paper, minimal, low contrast, dreamy, indistinct shapes
```

ネガティブプロンプト（全場面で共通）:

```
anime, cartoon, manga, line art, ink outlines, sharp edges, photo, photorealistic, 3d render,
text, letters, signature, watermark, frame, border, saturated colors, black, high contrast,
detailed face, bird, birds
```

鳥はゲームが描くので、下絵には鳥を入れません（ネガティブに `bird` を入れている）。

## そろえること

下絵は、紙の上の正方形の「コマ」に、まるごと（ふちを 4% ずつ切って）入ります。どの絵も、同じ手で描いたように見えることが、いちばん大事です。

- **にじみと余白** … もやのかかった、にじんだ面で描く。紙の白をたくさん残す。細かく描きこまない
- **人は、遠くの小さな影** … 顔・髪・服を描かない。主題には `a faint tiny figure of a child ... far away` のように書く。大きな人物、寄りの人物、机の上の寄りの絵にしない
- **紙のふちを描かない** … 絵の中に、紙のふち（白い余白と、欠けたふち）が描かれた絵は使わない。ふちは、ゲームがコマにつける
- **暗くしすぎない** … 夜の場面も、紙の白がのこる明るさに。明るさの平均が 128 を下まわる絵には、ゲームが「夜」の色味を重ねない（`tools/dark.py` で調べられる）

2026年12月の作りなおしでは、ネガティブプロンプトに次を足しています（`tools/regen.py`）。

```
illustration, close-up, portrait, hair, clothes, glossy, vivid orange, vivid red, turquoise
```

候補をまとめて作るには `python3 tools/regen.py <場面>…`（ローカルの画像生成サーバーが要る）、見くらべるには `python3 tools/sheet.py <場面>…`、
採った候補を置くには `python3 tools/take.py <下絵>=<seed>…`、表の行を書きかえるには `python3 tools/setrow.py '<行>'`。

`take.py` は、絵の中に紙のふちが描かれてしまった候補の内がわだけを切りとれる（`=<seed>:左,上,右,下`）。
また、茶色や影が強く出た候補を、ほかの絵の淡さにそろえられる（さいごに `:pale`。彩度とコントラストを下げ、紙の色を少しまぜる）。
そのうしろに `:横,たて,半径,強さ` をつけると、その丸のなかだけは淡くしない（`kago-4a` の赤い実。青い絵がつづいたあとの、はじめての赤なので）。

2026年12月に足した4本（折り鶴・かご・となり・傘）は、次のように置いた。
レビュー（Issue #85・#88・#89・#90）を受けて、`kago-1a`（花が青く見える絵に）、`kago-4a`（照りのない、にじんだ実に）、
`tonari-4a`・`4b`（湯のみをふたつに）、`tonari-5a`・`5b`（場面2 と同じ、細い棒の手すりに）、`kasa-5a`（ひとつの傘の下のふたりに）を作りなおした。
「傘」の場面1・5 は、語りに合う絵（ひとつの傘の下のふたり）が1枚ずつしか得られなかったので、下絵は1枚だけ（`kasa-1b`・`kasa-5b` は無い）。

```
python3 tools/take.py orizuru-1a=19141 orizuru-1b=19143 orizuru-2a=19243 orizuru-2b=19242 orizuru-3a=19354 orizuru-3b=19351 \
  orizuru-4a=19441 orizuru-4b=19443 orizuru-5a=19553:.06,.06,.94,.94:pale orizuru-5b=19552::pale
python3 tools/take.py kago-1a=20163:.05,.1,.85,.9 kago-1b=20141:.04,.04,.9,.9 kago-2a=20241 kago-2b=20242 kago-3a=20341 \
  kago-3b=20343:.04,0,.99,.95 kago-4a=20463:.06,.06,.96,.96:pale:.45,.38,.15,1 kago-4b=20451:.07,.1,.93,.96 kago-5a=20542 kago-5b=20541
python3 tools/take.py tonari-1a=21143::pale tonari-1b=21142::pale tonari-2a=21242:.04,.07,.97,1 tonari-2b=21243:.03,.03,.97,.97 \
  tonari-3a=21351 tonari-3b=21352 tonari-4a=21461::pale tonari-4b=21443::pale tonari-5a=21562::pale tonari-5b=21564::pale
python3 tools/take.py kasa-1a=22143::pale kasa-2a=22252:.04,.04,.96,.96:pale kasa-2b=22251:.04,.04,.96,.96:pale \
  kasa-3a=22342::pale kasa-3b=22343:0,0,.92,.92:pale kasa-4a=22442 kasa-4b=22441 kasa-5a=22562::pale
```

## 下絵を足すとき

1. 上の設定で生成し、`img/plates/<レール>-<場面番号><a|b>.jpg` として置く
2. `js/plates.js` の表に1行足す

```
id | 主役の位置 x y | 鳥がとまる位置 x y | 何が描かれているか
```

- 位置は、絵の左上を `0 0`、右下を `1 1` とした割合
- 「主役の位置」は、その場面でいちばん見せたいもの（人影、窓、歯車など）。寄るときの中心と、光の重ね層の中心になる
- 「鳥がとまる位置」は、主役に重ならない、空いた静かな場所。枝は、コマの左右の近いほうのふちから生える。枝を描かない話（`perch: 'none'`。「こだま」と「巣立ち」、浜の場面5、ワクチンの場面2）では、絵の中の物（机のふち、窓わく、巣）の上のふちに合わせる。糸でつるす話（`perch: 'thread'`。折り鶴）では、糸がコマの上のふちからおりてくるので、上があいている場所にする
- 「何が描かれているか」は、いまは人が読むためのメモ

## 主題の一覧

各場面の主題（英語のプロンプト）と seed です。1回の生成で2枚（a / b）を作ります。撮りなおした場面は、採用したほうを載せています。

| 場面 | seed | 主題（SUBJECT） |
|---|---|---|
| `sudachi-1` | 9618 | a small bird nest of twigs on a high bare tree branch at dawn, empty nest, soft pink and gold sky behind, muted cream, soft pink and pale gold |
| `sudachi-2` | 9702 | view from a treetop looking down over a misty valley at early morning, a thin path far below with one faint tiny figure walking, soft pale green, cream and washed blue |
| `sudachi-3` | 9803 | morning mist clearing over rolling hills, a distant small town with tiny roofs far away under a wide open sunrise sky, pale gold, cream and light blue |
| `mado-1` | 1101 | a slender bare tree in a quiet hospital courtyard, behind it a pale building wall with one softly glowing window, a faint tiny silhouette of a child sitting inside the window |
| `mado-2` | 1202 | close view of a hospital window seen from outside through thin bare branches, inside the window a small child lifting their face and looking out, soft warm light inside, cool grey-blue outside |
| `mado-3` | 1303 | a hospital window on a rainy day seen from outside, a small child sitting on a chair close to the glass looking out, small paper drawings taped on the window, thin branches in front, grey-blue rain washes and warm interior light |
| `mado-4` | 1404 | an open hospital window, a small child standing at the window reaching one hand outside, white curtain moving in the breeze, warm morning sunlight, a thin branch with tiny fresh buds in front, cream, pale yellow and soft green |
| `mado-5` | 1522 | spring, a small child seen from behind standing outside the entrance of a pale hospital building and looking up at the sky, a tree with pale pink blossoms, soft sunlight, pale pink, cream and light blue |
| `haguruma-1` | 2118 | a wide murky river in the foreground, on the far bank a distant factory with tall chimneys and thin smoke, a dead leafless branch on the near bank, overcast sky, muted grey, ochre and dull brown |
| `haguruma-2` | 2219 | a row of dead leafless trees along a murky river bank, a few pale dead fish floating at the water edge, empty silent landscape, fog, muted grey and dull brown, desaturated |
| `haguruma-3` | 2303 | a large factory wall with a big drain pipe pouring discolored water into a river, chimneys with smoke above, small faint silhouettes of workers walking with bowed heads through a gate, dusk, muted grey, rust and dull violet |
| `haguruma-4` | 2404 | inside a dim factory hall, huge interlocking gears and cogwheels standing completely still, a shaft of pale light from a high window, dust in the air, muted grey-blue and rust |
| `haguruma-5` | 2522 | a closed silent factory with a shut gate in the distance and no smoke, in the foreground a clear river with soft blue-green water and fresh green grass returning on the bank, gentle morning light, pale blue, soft green and cream |
| `eki-1` | 3118 | a quiet train station platform in the morning, faint silhouettes of commuters standing in a row with bowed heads looking down at their hands, a small tree at the end of the platform, white morning light, pale grey, cream and light blue |
| `eki-2` | 3202 | a train station platform, a row of faint commuters with bowed heads, one single person among them lifting their face up toward the sky, railway tracks, white morning light, pale grey and cream with a touch of warm ochre |
| `eki-3` | 3303 | view across railway tracks to the opposite train platform, one faint figure standing alone on the far platform, overhead wires, morning haze, pale grey-blue and cream |
| `eki-4` | 3404 | a station footbridge stairway over railway tracks, a faint figure hurrying up the stairs toward the other side, warm sunlight breaking through, pale ochre, cream and grey-blue |
| `eki-5` | 3505 | two faint figures walking side by side away from a train station exit into a sunlit street, seen from behind, long soft shadows, warm morning light, cream, pale orange and light blue |
| `tane-1` | 4101 | an empty vacant lot at the edge of a town, bare soil with a few weeds, a few tiny red berries on the ground, distant pale rooftops on the horizon, wide pale sky, pale ochre, cream and grey-blue |
| `tane-2` | 4202 | bare wet soil after rain with one tiny green sprout emerging, puddles reflecting the sky, soft rain clouds, vacant lot, pale grey-blue, ochre and a touch of fresh green |
| `tane-3` | 4303 | a thin young sapling tree in a vacant lot with a small ring of stones around its base, a small child crouching beside it with a watering can, spring light, pale green, cream and ochre |
| `tane-4` | 4404 | a large leafy tree casting a wide soft shadow in a small town square, a wooden bench under the tree with faint figures resting in the shade, summer light, soft green, cream and pale blue |
| `tane-5` | 4505 | a huge old tree full of small red berries seen from below with sunlight through the leaves, faint figures gathered far below in a small square, warm late light, soft green, small red dots, cream and pale gold |
| `tsubuyaki-1` | 6101 | a dim bedroom at night, a faint figure sitting on a bed holding a small softly glowing phone, pale blue light on the figure, an open window showing a night city, muted indigo, grey-blue and pale cyan |
| `tsubuyaki-2` | 6202 | a night city of many apartment windows, each window softly glowing pale blue like a small screen, mist between the buildings, muted indigo and pale cyan |
| `tsubuyaki-3` | 6303 | one single lit window in a tall dim apartment building at night, all other windows unlit, heavy swirling grey clouds gathering in the sky above it, muted indigo, grey and pale cyan |
| `tsubuyaki-4` | 6404 | a faint lonely figure sitting curled up on the floor of a small room at night, a softly glowing phone lying on the floor beside them, pale blue light, a window behind, muted indigo and grey-blue |
| `tsubuyaki-4b`（撮りなおし） | 6417 | a faint lonely figure sitting curled up hugging their knees on the floor in the corner of a small dim room at night, seen from the side, a softly glowing phone lying on the floor beside them, pale blue light, a window above, muted indigo and grey-blue |
| `tsubuyaki-5` | 6505 | early grey morning, an apartment window with closed curtains and no light, a phone lying face down on the windowsill, a quiet empty city behind, pale grey, cream and washed blue |
| `wakuchin-1` | 7101 | a silent empty city street at night with every window unlit, one single laboratory window glowing warm in a tall building, mist, muted grey-blue, indigo and a touch of warm yellow |
| `wakuchin-2a`（撮りなおし） | 7219 | a small quiet sickroom at dawn, a faint person lying asleep in a bed under a pale blanket with their head on a pillow, a small glass vial on a bedside table catching the light, soft dawn light from a window, pale blue, cream and soft yellow |
| `wakuchin-2b`（撮りなおし） | 7233 | a small clinic room at dawn seen from the side, a faint thin person lying in a bed with head resting on a white pillow and one thin arm on top of the blanket, a faint figure in a white coat standing beside the bed, a small glass vial on a table, soft dawn light from a window, pale blue, cream and soft yellow |
| `wakuchin-3` | 7303 | an abstract pale aerial view from very high above of coastlines, sea and scattered small towns, thin soft routes of light connecting the towns, like a faded old map, pale blue, cream and ochre |
| `wakuchin-4` | 7404 | a remote mountain village in deep snow with a few small houses with warm windows, a faint figure carrying a small box walking up a path toward them, pale white, grey-blue and warm yellow |
| `wakuchin-5` | 7505 | a town square in soft morning light, open windows, faint figures coming out of doorways and gathering together again, hopeful, cream, pale gold, soft green and light blue |
| `kokkyo-1` | 8101 | a long concrete border wall topped with wire running across a bare winter field, two distant watchtowers, heavy pale sky, muted grey, ochre and washed blue |
| `kokkyo-2` | 8202 | a wire fence dividing a snowy field in two, on each side one faint small figure looking up at the same sky, winter haze, pale grey, cream and washed blue |
| `kokkyo-3` | 8303 | view over the top of a wall to a small village on the other side, small houses with warm lit windows and thin chimney smoke, dusk, muted grey-violet, ochre and warm yellow |
| `kokkyo-4` | 8404 | a quiet winter night at a border fence, faint figures on both sides standing still, a few small campfires glowing, snow falling softly, muted indigo, grey-blue and small warm orange lights |
| `kokkyo-5` | 8505 | morning at a concrete wall, a small child's chalk drawing on the wall, a faint child standing in front of it, thin sunlight, a small flower growing at the base of the wall, pale grey, cream, soft pink and washed blue |
| `kodama-1` | 9101 | a quiet room at night, a desk with a softly glowing screen, a faint lonely figure sitting in front of it, a cup on the desk, a dark window, muted indigo, grey and warm pale light |
| `kodama-2` | 9202 | close view of a desk at night, a softly glowing screen casting pale light on two faint hands and a cup of tea, a small lamp, muted indigo, cream and warm yellow |
| `kodama-3` | 9303 | a quiet room in soft daylight, a tidy desk with a softly glowing screen, a small plant on the windowsill, an open notebook, a faint figure standing by the open curtains, pale cream, soft green and light blue |
| `kodama-4` | 9404 | a faint figure at a desk at night writing a letter by hand, a softly glowing screen beside them, a small lamp, an envelope on the desk, muted indigo, cream and warm yellow |
| `kodama-5` | 9505 | an empty room in morning light with an open door letting sunlight pour in, a desk with a quiet screen, an empty coat hook on the wall, pale cream, gold and light blue |
| `todai-1` | 11101 | a lighthouse on a rocky cape in a night storm with its lamp dark, an iron railing around its gallery, rough sea, one tiny faint light of a boat far offshore, slanting rain, pale indigo and grey with a touch of cream |
| `todai-2` | 11202 | close view of a lighthouse window at night in the rain, a faint figure of an old keeper inside holding a small lamp, wet glass, an iron railing outside, pale indigo, grey and warm amber |
| `todai-3` | 11303 | view from a lighthouse gallery over a dark stormy sea at night, one small swaying boat light far away, an iron railing in the foreground, pale indigo and grey with one tiny warm light |
| `todai-4` | 11404 | a lighthouse at night with its lamp lit, a wide soft beam of light sweeping across dark waves toward a small fishing boat, pale indigo, grey and warm yellow |
| `todai-5` | 11505 | a calm harbor at dawn after a storm, a small fishing boat moored at a pier, a white lighthouse on the cape in the distance, pale pink, cream and light blue |
| `hyo-1` | 12101 | a quiet room on a Sunday morning, a wooden desk by a window with a single white postcard on it, soft curtain light, pale cream, grey-blue and a touch of ochre |
| `hyo-2` | 12202 | a quiet residential street in morning light, a faint figure walking away along the road toward a small school building in the distance, pale cream, grey-blue and soft green |
| `hyo-3` | 12303 | a street leading to a school gate, many faint figures walking in the same direction from side streets, morning light, pale cream, grey-blue and warm ochre |
| `hyo-4` | 12404 | inside a school gymnasium at night, long tables with two piles of white paper slips, a plain box, faint figures counting under warm lamps, pale grey-blue and warm amber |
| `hyo-5` | 12505 | the edge of a small forest in soft morning light, a path leading into the trees, one faint figure standing at the entrance looking up, pale green, cream and light blue |
| `watari-1` | 13101 | a bare tree on a riverbank in early spring with patches of melting snow, a faint old man in a coat standing nearby holding a notebook, pale grey, white and cold blue |
| `watari-2` | 13202 | a low table in an old house with many worn notebooks spread open, a faint old man's hands turning a page, a window to a snowy garden, pale cream, grey and soft brown |
| `watari-3` | 13303 | a school classroom, a large sheet of paper on the wall with a simple hand-drawn line sloping downward, a faint child standing in front of it, a chalkboard, pale cream, green-grey and white |
| `watari-4` | 13404 | a small town community hall at dusk with lit windows, faint figures of adults gathered inside around a sheet of paper, a bare tree outside, pale blue-grey and warm amber |
| `watari-5` | 13505 | a tree on a riverbank in spring with fresh buds, a faint old man and a child standing side by side looking up, the child holding a notebook, pale green, cream and light blue |
| `su-1` | 14101 | a quiet roadside with scattered scraps of paper and handwritten notes lying among small twigs on the ground, soft light, pale cream, grey and faint ink blue |
| `su-2` | 14202 | rooftops of a small town seen from above, loose pages and letters drifting in the wind over the houses, pale cream, grey-blue and faint ink blue |
| `su-3` | 14303 | an enormous nest woven from twigs and strips of paper sitting in a big tree, tiny faint figures of people gathered below looking up, pale cream, soft brown and ink blue |
| `su-4` | 14404 | close view of a nest woven from twigs and strips of paper, a faint old man reaching out a hand to point at one strip, pale cream, soft brown and ink blue |
| `su-5` | 14505 | the foot of a large tree with a huge woven nest above, a faint old man sitting on the ground writing on a sheet of paper, warm evening light, pale cream, ochre and ink blue |
| `shirabe-1` | 15101 | an empty street in a grey city with worn walls and sagging overhead wires, dust in the air, no people, pale grey, cream and a touch of ochre |
| `shirabe-2` | 15202 | a dim basement room with a small high window letting in a shaft of light, a dusty violin case in the corner, a faint seated figure looking up, pale grey, brown and cream |
| `shirabe-3` | 15303 | a basement room with a small window, a faint figure playing a violin in a shaft of light, dust floating, pale grey, warm brown and cream |
| `shirabe-4` | 15404 | a narrow city street with old worn buildings, windows opening one by one, faint figures leaning out, soft light entering the street, pale grey, cream and warm ochre |
| `shirabe-5` | 15505 | a city square in morning light, a faint violinist in the middle with faint figures of people gathered around, old buildings, overhead wires, pale cream, warm ochre and light blue |
| `hama-1` | 16101 | a sandy beach strewn with small colorful plastic fragments along the tide line, a piece of driftwood, gentle waves, hazy sea, pale blue, sand color and tiny dots of red and blue |
| `hama-2` | 16202 | a beach with driftwood, a faint small child crouching to pick up something from the sand near the water, small colorful fragments scattered, pale blue and sand color |
| `hama-3` | 16303 | a beach in early morning, a faint child walking along the tide line carrying a bag, a row of filled bags at the far end, driftwood, pale blue, cream and sand color |
| `hama-4` | 16404 | a wide beach with many faint figures bending down to pick things up from the sand, a person with a dog, a breakwater, pale blue, cream and sand color |
| `hama-5` | 16505 | a clean white sandy beach in summer light, gentle clear waves, a piece of driftwood, a faint child holding an empty bag, pale turquoise, white and cream |
| `kotoba-1` | 17101 | a school classroom seen from the back, a faint child sitting alone at a window seat looking out at a tree in the schoolyard, other desks blurred, pale cream, grey-blue and soft green |
| `kotoba-2` | 17202 | a school desk by a window with an open notebook showing a simple pencil sketch, two faint children leaning over it, a tree branch outside the window, pale cream, grey-blue and soft green |
| `kotoba-3` | 17303 | two faint children at a classroom window, one pointing a finger toward a tree outside, warm sunlight, an open notebook, pale cream, warm yellow and soft green |
| `kotoba-4` | 17404 | a big tree in a schoolyard, two faint children sitting under it with a notebook, a few other faint children approaching, warm light, pale green, cream and ochre |
| `kotoba-5` | 17505 | a school gate in the morning, a faint child with a schoolbag raising a hand in greeting, faint children ahead turning back, a tree by the gate, pale cream, pink and light blue |
| `maboroshi-1` | 18101 | a dim room at night with a single softly glowing screen on a desk, a faint silhouette of a person in front of it, soft blue-white light, pale indigo, grey and cold white |
| `maboroshi-2` | 18202 | many small softly glowing screens floating in the dusk like windows, connected by faint thin lines, soft blue-white glow, pale indigo and cold white |
| `maboroshi-3` | 18303 | a city street at dusk, faint figures all looking down at small glowing screens in their hands, an empty sky above, overhead wires, pale grey-blue and cold white |
| `maboroshi-4` | 18404 | a faint child walking alone on a path at the edge of a misty forest by a river, looking up and around, early morning haze, pale green-grey and cream |
| `maboroshi-5` | 18505 | a quiet street at sunrise with overhead wires against a pale sky, a faint child standing below looking up, warm light, pale pink, cream and light blue |
| `sky-dawn` | 5101 | a wide open sky at dawn with soft drifting clouds, nothing else, pale pink, cream and light blue |
| `sky-day` | 5202 | a wide open daytime sky with soft drifting clouds, nothing else, pale blue and cream |
| `sky-grey` | 5303 | a wide open overcast sky with soft grey clouds and thin haze, nothing else, pale grey, cream and a touch of ochre |

### 16本にしたときの追加ぶん（todai 〜 maboroshi）のおぼえがき

- 主題が欠けた・署名のような書きこみが出た絵は、seed を **+17** して作りなおした（例: `todai-2` は 11202 → 11219）。作りなおしから採った絵: `todai-3a`、`todai-4c`（もとは todai-2 の1枚）、`hyo-2b`、`su-1b`、`su-3b`、`hama-1a`・`1b`、`hama-3b`、`hama-5a`、`maboroshi-3b`。
- `watari-3a`・`3b` は、鳥が窓の外に見えるよう、主題を変えて作りなおした（seed 13313）: inside a school classroom, a wall of large bright windows with bare tree branches visible outside, a small child seen from behind pinning a large sheet of paper with a hand-drawn line graph next to the windows, wooden desks, pale cream, soft green and light grey
- `todai-1a`・`1b` は、生成後に灯室の光を暗く塗りなおした（場面1は「灯を消していた」ため）。
- 外した絵: `hyo-1a`、`shirabe-2b`、`shirabe-3b`（部屋の中に窓がなく、鳥が室内に浮いて見える）、`hama-5b`（流木と布が、人のように見えるおそれ）。この場面は絵が1枚。
- 部屋の中の絵は、鳥のとまる位置を窓ガラスのうえに置く（鳥が外にいるように見せる）。表の5列めに `in` をつけると、雨や雪を降らせない。
- `hama-5a` は、人が大人に見えたので、人のいない絵に作りなおした（seed 16539。主題: a wide clean white sandy beach in summer light, gentle clear turquoise waves, a small piece of driftwood, vast empty sand）。鳥のとまる位置は流木のすぐうえ。
- `maboroshi-1a`・`1b` は、光る画面が見えるように作りなおした（seed 18135。主題: a dark room at night, one large softly glowing rectangular computer screen on a desk, a faint dark silhouette of a person seen from behind sitting in front of the screen）。鳥のとまる位置は画面のなか。

### 2026年12月の作りなおしと、足した4本

「そろえること」の基準から外れていた絵を、主題を書きなおして作りなおした。上の一覧の主題より、こちらが新しい。

<!-- picks:start -->
| 下絵 | seed | 主題（SUBJECT） |
|---|---|---|
| `mado-3a` | 1343 | a large pale window seen from inside a room, thin bare branches outside in the rain, a faint tiny figure of a small child sitting far away at the lower left, grey-blue and warm cream |
| `mado-3b` | 1344 | a large pale window seen from inside a room, thin bare branches outside in the rain, a faint tiny figure of a small child sitting far away at the lower left, grey-blue and warm cream |
| `mado-4a` | 1442 | an open window with a pale curtain drifting, a thin branch with fresh green buds outside, a faint tiny figure of a small child at the window reaching toward the branch, cream, pale yellow and soft green |
| `mado-4b` | 1441 | an open window with a pale curtain drifting, a thin branch with fresh green buds outside, a faint tiny figure of a small child at the window reaching toward the branch, cream, pale yellow and soft green |
| `mado-5a` | 1563 | spring, a faint tiny figure of a small child far away looking up at a tree with pale pink blossoms, a pale building behind in the mist, pale pink, cream and light blue |
| `mado-5b` | 1561 | spring, a faint tiny figure of a small child far away looking up at a tree with pale pink blossoms, a pale building behind in the mist, pale pink, cream and light blue |
| `kokkyo-5a` | 8543 | a long pale grey concrete wall across a bare field in thin morning sun, a faint chalk drawing on the wall, one small pink flower at its base, a faint tiny figure of a child standing before the wall far away, pale grey, cream and soft pink |
| `kokkyo-5b` | 8544 | a long pale grey concrete wall across a bare field in thin morning sun, a faint chalk drawing on the wall, one small pink flower at its base, a faint tiny figure of a child standing before the wall far away, pale grey, cream and soft pink |
| `watari-3a` | 13341 | a row of large bright windows with bare tree branches outside, a faint tiny figure of a small child far away by the windows, a sheet of paper with one thin line, pale cream, soft green and light grey |
| `watari-3b` | 13342 | a row of large bright windows with bare tree branches outside, a faint tiny figure of a small child far away by the windows, a sheet of paper with one thin line, pale cream, soft green and light grey |
| `kotoba-3b` | 17342 | a bright window with a large tree outside, a faint tiny figure of two small children side by side far away at the window, warm sunlight, pale cream, warm yellow and soft green |
| `kodama-4b` | 9441 | a quiet room at night, the soft pale yellow glow of a small lamp on a desk, a faint tiny figure of a person far away bending over the desk, pale indigo, cream and soft yellow |
| `maboroshi-1a` | 18172 | a dim misty room at night, one softly glowing pale rectangle of light, a faint tiny figure of a person in front of it, pale indigo, grey and cold white |
| `eki-5b` | 3541 | morning light beyond a pale arch, a faint tiny figure of two people walking away side by side with long soft shadows, cream, pale gold and light blue |
| `wakuchin-2a` | 7263 | a quiet pale room at dawn seen from across the room, a narrow white bed with the small soft shape of someone asleep under a pale blanket, a small pale head on the pillow, a tiny glass vial on a bedside table, a pale bright window, pale blue, cream and soft yellow |
| `wakuchin-2b` | 7261 | a quiet pale room at dawn seen from across the room, a narrow white bed with the small soft shape of someone asleep under a pale blanket, a small pale head on the pillow, a tiny glass vial on a bedside table, a pale bright window, pale blue, cream and soft yellow |
| `haguruma-3a` | 2342 | a pale factory wall and one pipe in grey-violet mist, murky water falling from the pipe into a river, faint distant chimneys, pale grey, dull violet and ochre |
| `haguruma-3b` | 2344 | a pale factory wall and one pipe in grey-violet mist, murky water falling from the pipe into a river, faint distant chimneys, pale grey, dull violet and ochre |
| `shirabe-2a` | 15242 | a dim misty basement room, a small high window with a soft shaft of pale light, the faint long shape of a violin case in the corner, pale brown, grey and cream |
| `shirabe-3a` | 15393 | a dim misty basement room, a small high window, a soft shaft of pale light falling on a low wooden stand covered with a pale cloth, dust floating in the light, pale brown, grey and cream |
| `watari-2a` | 13242 | a low table by a pale window, a few open notebooks and a small cup on it, a snowy garden outside, pale cream and grey |
| `watari-2b` | 13241 | a low table by a pale window, a few open notebooks and a small cup on it, a snowy garden outside, pale cream and grey |
| `kodama-2a` | 9241 | a quiet room at night seen from a distance, the soft pale yellow glow of a small lamp on a desk, a small cup, a pale window, pale indigo, cream and soft yellow |
| `kodama-2b` | 9243 | a quiet room at night seen from a distance, the soft pale yellow glow of a small lamp on a desk, a small cup, a pale window, pale indigo, cream and soft yellow |
| `hama-5a` | 16572 | a wide clean white sandy beach, gentle pale blue waves, one small piece of driftwood, vast empty sand, white, cream and pale blue |
| `haguruma-4a` | 2444 | three huge pale gear wheels standing still in mist as large soft round shapes, a soft shaft of pale light from above, blue-grey with a little rust brown |
| `haguruma-4b` | 2442 | three huge pale gear wheels standing still in mist as large soft round shapes, a soft shaft of pale light from above, blue-grey with a little rust brown |
| `kokkyo-3a` | 8341 | over the top of a pale wall, a small distant village in the mist, soft roofs, a few tiny warm lit windows, thin smoke, dusk, pale grey-violet, ochre and warm yellow |
| `kokkyo-3b` | 8342 | over the top of a pale wall, a small distant village in the mist, soft roofs, a few tiny warm lit windows, thin smoke, dusk, pale grey-violet, ochre and warm yellow |
| `wakuchin-5a` | 7542 | a town square in soft morning mist, pale houses with open windows, a faint tiny figure of people gathering far away, cream, pale gold, soft green and light blue |
| `wakuchin-5b` | 7544 | a town square in soft morning mist, pale houses with open windows, a faint tiny figure of people gathering far away, cream, pale gold, soft green and light blue |
| `kodama-1a` | 9143 | a quiet misty room at night, a softly glowing pale screen on a desk, a faint tiny figure of a person sitting before it far away, a pale window, pale indigo, grey and warm pale light |
| `todai-2b` | 11242 | a small pale lighthouse on a rocky cape in night rain, one tiny warm light in its window, pale indigo, grey and warm amber |
| `todai-4c` | 11441 | a small pale lighthouse at night, a wide soft beam of light sweeping over misty waves toward a tiny boat, pale indigo, grey and warm yellow |
| `tane-2a` | 4241 | wide bare wet soil after rain, one very small green sprout low in the foreground, puddles reflecting the sky, soft rain clouds, pale grey-blue, ochre and a touch of fresh green |
| `tane-3a` | 4343 | a thin young sapling in an empty lot, a small ring of stones around its base, spring light, pale green, cream and ochre |
| `hyo-4a` | 12443 | a wide empty hall at night under soft warm lamps, two long pale tables with small piles of white paper, a faint tiny figure of a few people far away, pale grey-blue and warm amber |
| `hyo-4b` | 12444 | a wide empty hall at night under soft warm lamps, two long pale tables with small piles of white paper, a faint tiny figure of a few people far away, pale grey-blue and warm amber |
| `kodama-4a` | 9442 | a quiet room at night, the soft pale yellow glow of a small lamp on a desk, a faint tiny figure of a person far away bending over the desk, pale indigo, cream and soft yellow |
| `sudachi-1a` | 9711 | a pink and gold dawn sky with soft watercolor blooms and paper grain, one thick soft brown branch stroke rising from the lower left and forking, a small soft pale brown ring-shaped blot resting on the fork of the branch, muted cream, soft pink and pale gold |
| `sudachi-1b` | 9711 | a pink and gold dawn sky with soft watercolor blooms and paper grain, one thick soft brown branch stroke rising from the lower left and forking, a small soft pale brown ring-shaped blot resting on the fork of the branch, muted cream, soft pink and pale gold |
| `su-4a` | 14463 | a vague pale brown ring-shaped blot like an empty nest, a loose soft wash with a paler empty middle, resting on one soft brown branch stroke, a few faint ink blue dabs in the wash, pale cream, soft brown and ink blue |
| `su-4b` | 14465 | a vague pale brown ring-shaped blot like an empty nest, a loose soft wash with a paler empty middle, resting on one soft brown branch stroke, a few faint ink blue dabs in the wash, pale cream, soft brown and ink blue |
| `orizuru-1a` | 19141 | a low desk by a pale window, one small square sheet of pale paper on the desk, soft evening light, pale blue-grey, cream and a touch of soft pink |
| `orizuru-1b` | 19143 | a low desk by a pale window, one small square sheet of pale paper on the desk, soft evening light, pale blue-grey, cream and a touch of soft pink |
| `orizuru-2a` | 19243 | a wide bright classroom window with a long pale windowsill, one tiny folded paper shape on the sill, bare branches outside, pale cream, light blue and soft yellow |
| `orizuru-2b` | 19242 | a wide bright classroom window with a long pale windowsill, one tiny folded paper shape on the sill, bare branches outside, pale cream, light blue and soft yellow |
| `orizuru-3a` | 19354 | many thin threads hanging down from the top of the paper, each strung with tiny soft dabs of pastel color like small folded papers, a pale misty window far behind, pale pink, pale yellow, light blue and cream |
| `orizuru-3b` | 19351 | many thin threads hanging down from the top of the paper, each strung with tiny soft dabs of pastel color like small folded papers, a pale misty window far behind, pale pink, pale yellow, light blue and cream |
| `orizuru-4a` | 19441 | a wide pale sea under soft mist, one tiny distant ship on the horizon, a small pale box on a quay in the foreground, pale blue-grey and cream |
| `orizuru-4b` | 19443 | a wide pale sea under soft mist, one tiny distant ship on the horizon, a small pale box on a quay in the foreground, pale blue-grey and cream |
| `orizuru-5a` | 19553 | the inside of a very wide pale tent in soft misty light, a row of low pale beds far away, a tiny blurred silhouette of a small child sitting on the floor very far away, almost dissolved in the mist, a small pale box beside, pale ochre, cream and soft grey |
| `orizuru-5b` | 19552 | the inside of a very wide pale tent in soft misty light, a row of low pale beds far away, a tiny blurred silhouette of a small child sitting on the floor very far away, almost dissolved in the mist, a small pale box beside, pale ochre, cream and soft grey |
| `kago-1a` | 20163 | a dim misty room at night, one softly glowing pale rectangle of light, inside it one single small flower with soft cornflower blue petals, the flower is clearly blue, pale indigo, grey and soft blue |
| `kago-1b` | 20141 | a dim misty room at night, one softly glowing pale rectangle of light with a single small pale blue flower shape in it, pale indigo, grey and soft blue |
| `kago-2a` | 20241 | many small pale blue flowers repeating all over the paper like a soft pattern, almost all the same, pale blue, cream and light indigo |
| `kago-2b` | 20242 | many small pale blue flowers repeating all over the paper like a soft pattern, almost all the same, pale blue, cream and light indigo |
| `kago-3a` | 20341 | a wide pale blue-grey wall with one very small closed window high up, thin faint vertical lines like the bars of a cage in the mist, pale blue, grey and cream |
| `kago-3b` | 20343 | a wide pale blue-grey wall with one very small closed window high up, thin faint vertical lines like the bars of a cage in the mist, pale blue, grey and cream |
| `kago-4a` | 20463 | one single tiny dull crimson berry painted as a soft flat blot of watercolor with blurred bleeding edges, a thin faint curved stem, a wide empty pale background with a faint rose wash, cream, pale grey and a touch of dull red |
| `kago-4b` | 20451 | one single small soft red berry resting on a wide empty pale surface, a faint pale window far behind in the mist, almost nothing else, cream, pale grey and a touch of soft red |
| `kago-5a` | 20542 | an open window with a pale curtain drifting, outside a market street in morning mist with many soft patches of different colors, pale yellow, soft green, pale pink, light blue and cream |
| `kago-5b` | 20541 | an open window with a pale curtain drifting, outside a market street in morning mist with many soft patches of different colors, pale yellow, soft green, pale pink, light blue and cream |
| `tonari-1a` | 21143 | the pale wall of an old apartment block with rows of small balconies, one balcony with a closed pale curtain, late afternoon light, pale grey, cream and soft ochre |
| `tonari-1b` | 21142 | the pale wall of an old apartment block with rows of small balconies, one balcony with a closed pale curtain, late afternoon light, pale grey, cream and soft ochre |
| `tonari-2a` | 21242 | two neighboring balconies on a pale apartment wall seen from outside, pale laundry hanging on one, a closed curtain on the other, a faint tiny figure of a person on the left balcony far away, soft afternoon light, cream, pale grey and light blue |
| `tonari-2b` | 21243 | two neighboring balconies on a pale apartment wall seen from outside, pale laundry hanging on one, a closed curtain on the other, a faint tiny figure of a person on the left balcony far away, soft afternoon light, cream, pale grey and light blue |
| `tonari-3a` | 21351 | a long pale open-air corridor of an apartment block in soft daylight, a row of pale doors fading into mist, one small mailbox with pale papers sticking out, pale grey, cream and light blue |
| `tonari-3b` | 21352 | a long pale open-air corridor of an apartment block in soft daylight, a row of pale doors fading into mist, one small mailbox with pale papers sticking out, pale grey, cream and light blue |
| `tonari-4a` | 21461 | a small warm room, a low table by a pale window with a wide empty window sill, exactly two small cups on the table, soft steam, an open curtain, warm cream, soft yellow and pale brown |
| `tonari-4b` | 21443 | a small warm room, a low table with two small cups and a kettle, soft steam, a pale window with an open curtain, warm cream, soft yellow and pale brown |
| `tonari-5a` | 21562 | morning, close view of an apartment balcony with a thin iron railing of simple straight vertical bars, a small shallow dish of water on the floor, open curtains behind, pale apartment wall, soft morning sun, cream, pale gold and light blue |
| `tonari-5b` | 21564 | morning, close view of an apartment balcony with a thin iron railing of simple straight vertical bars, a small shallow dish of water on the floor, open curtains behind, pale apartment wall, soft morning sun, cream, pale gold and light blue |
| `kasa-1a` | 22143 | a small bus stop in soft grey evening rain, a faint tiny figure of two people standing close under one pale umbrella far away, wet street reflecting pale light, pale grey-blue, cream and soft yellow |
| `kasa-2a` | 22252 | the pale misty inside of a bus seen from the back, soft rows of pale seat shapes almost dissolved in mist, large foggy windows with blurred warm lights outside, one thin horizontal handrail, pale grey-blue, cream and warm amber |
| `kasa-2b` | 22251 | the pale misty inside of a bus seen from the back, soft rows of pale seat shapes almost dissolved in mist, large foggy windows with blurred warm lights outside, one thin horizontal handrail, pale grey-blue, cream and warm amber |
| `kasa-3a` | 22342 | a quiet street corner in thin drizzle, a faint tiny figure of a few people passing each other far away, a small pale doorway, puddles, pale grey, cream and soft ochre |
| `kasa-3b` | 22343 | a quiet street corner in thin drizzle, a faint tiny figure of a few people passing each other far away, a small pale doorway, puddles, pale grey, cream and soft ochre |
| `kasa-4a` | 22442 | a small town seen from above after rain, soft roofs and wet streets shining, the clouds opening with pale sunlight, pale grey-blue, cream and pale gold |
| `kasa-4b` | 22441 | a small town seen from above after rain, soft roofs and wet streets shining, the clouds opening with pale sunlight, pale grey-blue, cream and pale gold |
| `kasa-5a` | 22562 | a rainy street with soft light breaking through the clouds, a faint tiny figure of exactly two people far away seen from behind walking close together under one single large shared pale umbrella, long pale reflections on the wet ground, pale grey-blue, cream and pale gold |
<!-- picks:end -->

### ものだけが写実的に出たときの直し（Issue #97）

巣とバイオリンは、主題に `nest`・`violin` と書くと、ほかの絵よりずっと写実的に出る（卵の入った巣、つやのある楽器）。
置くときにぼかすやりかた（`take.py` の5つめの値や `wash`）も試したが、「ピントの合っていない写真」「あとからぼかした絵」に見えた。水彩のにじみには「絵の具のたまった、かたいふち」がまじるので、ぼかしでは代わりにならない。
けっきょく、**ものの名前を書かず、色と形のにじみとして作る**ことにした。

```
python3 tools/take.py su-4a=14463 su-4b=14465::pale
python3 tools/take.py sudachi-1a=9711:.22,.17,.94,.89 sudachi-1b=9711:.04,.04,.98,.98
python3 tools/take.py shirabe-3a=15393
```

- `su-4a`・`4b` は、巣を「茶色の輪のにじみ」として作った（`ring-shaped blot`）。鳥は、輪の下の内がわに、じかにとまる。
- `sudachi-1a`・`1b` は、「枝の先の、茶色のにじみ」。主題だけでは枝も巣も出なかったので、`su-4a` のもとの絵を手本にわたした（`regen.py` の6つめの値。強さ 0.22。0.45 では、手本と同じ大きな輪だけの絵になる）。2枚は同じ絵で、寄りかたがちがう。鳥は、にじみの上にじかにとまる。
- `shirabe-3a` は、楽器を描かない絵にした（窓からの光が床におちる部屋）。バイオリンは語りにまかせる。`gourd-shaped blot` と書くと、ひょうたんやかぼちゃが出る。
