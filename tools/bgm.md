# 曲の作りかた

曲は、演出ごとに共通の6つ。手元の音楽生成（[ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5)。MIT ライセンス）で作った、**AI による曲**です。
くり返せる WAV を作り（終わりを始まりに 3 秒クロスフェード）、`tools/bgm.py` で音の大きさをそろえて `audio/` に置きます。

## 置いてある曲

長さの指定はどれも 60 秒、言語モデルは 0.6B、ループ加工あり。仕上がりの長さは `js/bgm.js` の `LEN`。

| 曲 | 使うところ | 調・速さ | seed | 場面のことば |
|---|---|---|---|---|
| title | 題字・説明・練習のお話 | F Major・66 | 19 | gentle opening theme, simple memorable melody on felt piano over a continuous airy pad, a bird resting ＋ B |
| shizuka | はじまり・待つ | F Major・66 | 27 | still morning, slow single piano notes, faint music box, thin airy pad, waiting ＋ A |
| kumori | 灰色・はりつめる | D minor・60 | 27 | grey overcast stillness, low cello drone, very few low piano notes, uneasy but restrained, dry ＋ A |
| yoru | 夜・画面の光 | D minor・60 | 3 | night room, slow soft celesta over a continuous warm low synth pad, lonely, dim light ＋ B |
| tabi | 動きだす・ふえる | F Major・66 | 42 | light forward motion, gentle flowing felt piano arpeggio, soft pizzicato strings, wide sky, birds crossing the sea ＋ C |
| hinata | ほどける・結末 | F Major・66 | 27 | warm sunlight, tender piano melody, soft strings swelling gently, hope, spring, resolved ＋ A |

どの曲にも、つぎのどれかをうしろにつける（楽器と空気をそろえるため）。

- A: `instrumental, no drums, no vocals, soft felt piano, sparse, lots of silence between notes, pale watercolor picture book mood, intimate, quiet, minimal ambient`
- B: `instrumental, no drums, no percussion, no vocals, soft felt piano, sparse, even and quiet from start to end, pale watercolor picture book mood, intimate, minimal ambient`
- C: `instrumental, no drums, no vocals, pale watercolor picture book mood, intimate, quiet, minimal ambient`

## 気をつけること

- 調は F Major と D minor（同じ音の並び）にそろえる。入れかわりで重なっても、にごりにくい。
- `lots of silence` と書くと、音がまったくとぎれたり、後半だけさわがしくなったりすることがある。スペクトログラムと、8つに区切った音の大きさを見て、はずす。それから、かならず耳で聞く。
- 差しかえたら、`tools/bgm.py` が出す長さを `js/bgm.js` の `LEN` に写し、`SRC_V` を上げる。
