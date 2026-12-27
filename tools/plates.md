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

## 下絵を足すとき

1. 上の設定で生成し、`img/plates/<レール>-<場面番号><a|b>.jpg` として置く
2. `js/plates.js` の表に1行足す

```
id | 主役の位置 x y | 鳥がとまる位置 x y | 何が描かれているか
```

- 位置は、絵の左上を `0 0`、右下を `1 1` とした割合
- 「主役の位置」は、その場面でいちばん見せたいもの（人影、窓、歯車など）。画面の切り取りと、光の重ね層の中心になる
- 「鳥がとまる位置」は、主役に重ならない、空いた静かな場所。画面の上半分が望ましい（下は語りが重なる）
- 「何が描かれているか」は、いまは人が読むためのメモ

## 主題の一覧

各場面の主題（英語のプロンプト）と seed は、この下に追記していきます。
