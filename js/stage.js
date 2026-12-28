// 場面の描画。1つの場面 = 下絵（色味つき）+ 重ね層。
// 重ね層（光・霧・雨・群れ…）は、たくさんの SVG とアニメーションを持つので、
// 本体のページと混ざらないよう sandbox つきの iframe に入れる（スクリプトは動かず、外部への通信もしない）。
import { TINTS } from './plates.js';

const IMG = 1024; // 下絵は正方形

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** 重ね層の中で使える決まりごと（seeds.js の部品が、この名前を使う） */
const BASE_CSS = `
html,body{margin:0;height:100%;overflow:hidden;background:transparent}
body>svg,body>div{position:absolute;inset:0;width:100%;height:100%;overflow:hidden}
body>svg.defs{width:0;height:0}
svg *{transform-box:fill-box;transform-origin:center}
@keyframes drift{from{transform:translateX(-6px)}to{transform:translateX(6px)}}
@keyframes fall{from{transform:translateY(0)}to{transform:translateY(125px)}}
@keyframes rise{0%{transform:translateY(0);opacity:0}15%{opacity:1}100%{transform:translateY(-46px);opacity:0}}
@keyframes pulse{from{opacity:.35}to{opacity:1}}
@keyframes sway{from{transform:translateX(-2.2px)}to{transform:translateX(2.2px)}}
@keyframes float{from{transform:translate(0,0);opacity:.2}to{transform:translate(2.5px,-7px);opacity:1}}
@keyframes stream-r{from{transform:translateX(-140px)}to{transform:translateX(140px)}}
@keyframes stream-l{from{transform:translateX(140px)}to{transform:translateX(-140px)}}
@keyframes cross-r{from{transform:translateX(-8px)}to{transform:translateX(108px)}}
@keyframes cross-l{from{transform:translateX(108px)}to{transform:translateX(-8px)}}
@keyframes flap{from{transform:scaleY(1)}to{transform:scaleY(-.5)}}
@keyframes jitter{0%{transform:translate(0,0)}25%{transform:translate(1.4px,-1px)}50%{transform:translate(-.8px,1.2px)}75%{transform:translate(-1.5px,-.6px)}100%{transform:translate(0,0)}}
@media (prefers-reduced-motion:reduce){*{animation-play-state:paused!important}}
`;

const DEFS = `<svg class="defs" width="0" height="0" aria-hidden="true"><defs>
<filter id="soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="1.1"/></filter>
<filter id="softer" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="4"/></filter>
<filter id="wet" x="-25%" y="-25%" width="150%" height="150%"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="5"/><feGaussianBlur stdDeviation=".5"/></filter>
</defs></svg>`;

function fxDoc(html) {
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="color-scheme" content="light"><style>${BASE_CSS}</style></head><body>${DEFS}${html || ''}</body></html>`;
}

/** これより低い画面は「スマホを横にしたとき」として扱う */
const LOW_H = 480;
/** 鳥がとまれる上下の範囲。横向きでは語りが画面の半分より上まで来るので、下の限りを上げる */
function perchBand(H) {
  const hi = H < LOW_H ? Math.max(104, H * 0.42) : H * 0.6;
  return [Math.min(Math.max(96, H * 0.17), hi), hi];
}

export class Stage {
  constructor(root) {
    this.root = root;
    this.layers = [...root.querySelectorAll('.layer')].map((el) => ({ el, img: el.querySelector('.plate'), fx: el.querySelector('.fx'), view: null }));
    this.cur = -1;
  }

  get size() { return { W: this.root.clientWidth, H: this.root.clientHeight }; }
  get view() { return this.cur >= 0 ? this.layers[this.cur].view : null; }

  /**
   * 下絵を画面いっぱいに敷いたときの配置を出す（object-fit: cover に、見せたい点へ寄せる処理を足したもの）。
   * 画面の下のほうは語りが重なるので、見せたい点は少し上に置く。
   */
  layout(plate, zoom = 1) {
    const { W, H } = this.size;
    const size = Math.max(W, H) * zoom;
    // 画面の形によって、鳥のとまる位置を変える絵がある（plates.js の ALT_PERCH）
    const perch = (H < LOW_H && plate.perchLow) || (W > H && plate.perchWide) || plate.perch;
    const f = { x: plate.subject.x * 0.65 + perch.x * 0.35, y: plate.subject.y * 0.65 + perch.y * 0.35 };
    const left = clamp(W / 2 - f.x * size, W - size, 0);
    let top = clamp(H * 0.42 - f.y * size, H - size, 0);
    // スマホを横にしたときは、絵のごく一部（横長の帯）しか見えない。鳥のとまる場所が帯の外なら、
    // 主役が見えなくならない範囲で、絵のほうを上下にずらして、とまる場所を帯の中へ入れる
    if (H < LOW_H) {
      const [lo, hi] = perchBand(H);
      const py = top + perch.y * size, sy = top + plate.subject.y * size;
      const want = py > hi ? hi - py : py < lo ? lo - py : 0;
      top = clamp(top + clamp(want, Math.min(0, H * 0.1 - sy), Math.max(0, H * 0.5 - sy)), H - size, 0);
    }
    const toScreen = (p) => ({ x: left + p.x * size, y: top + p.y * size });
    const pct = (p) => { const s = toScreen(p); return { x: clamp((s.x / W) * 100, 4, 96), y: clamp((s.y / H) * 100, 4, 96) }; };
    return { plate, perch, zoom, left, top, size, toScreen, subject: pct(plate.subject), W, H };
  }

  /** 鳥がとまる位置（画面座標）。語りやボタンに重ならない範囲におさめる */
  perchPoint(view, birdSize) {
    const { W, H } = view;
    const p = view.toScreen(view.perch);
    // 左右は、枝がまるごと見えて、どの向きにもはじける余白をとる
    const side = Math.min(W * 0.36, Math.max(birdSize * 1.5, W * 0.2));
    // 上下は、右上のボタンより下、語りより上
    const [lo, hi] = perchBand(H);
    return { x: clamp(p.x, side, W - side), y: clamp(p.y, lo, hi) };
  }

  _apply(layer, view, tint) {
    const { img } = layer;
    img.style.width = img.style.height = `${view.size}px`;
    img.style.left = `${view.left}px`;
    img.style.top = `${view.top}px`;
    img.style.setProperty('--ox', `${view.plate.subject.x * 100}%`);
    img.style.setProperty('--oy', `${view.plate.subject.y * 100}%`);
    if (tint) img.style.filter = TINTS[tint] || TINTS.none;
    layer.view = view;
    layer.tint = tint || layer.tint;
  }

  /** 次の場面へクロスフェードする。html は重ね層 */
  async show({ plate, tint = 'none', zoom = 1, html = '' }) {
    const next = this.layers[(this.cur + 1) % this.layers.length];
    const prev = this.cur >= 0 ? this.layers[this.cur] : null;
    await new Promise((resolve) => {
      const done = () => { next.img.onload = next.img.onerror = null; resolve(); };
      next.img.onload = next.img.onerror = done;
      const url = new URL(plate.src, location.href).href;
      if (next.img.src === url && next.img.complete) done(); else next.img.src = plate.src;
    });
    const view = this.layout(plate, zoom);
    this._apply(next, view, tint);
    next.fx.srcdoc = fxDoc(html);
    next.el.classList.add('on');
    if (prev) prev.el.classList.remove('on');
    this.cur = this.layers.indexOf(next);
    return view;
  }

  /** いまの場面の重ね層だけ差しかえる */
  setFx(html) { if (this.cur >= 0) this.layers[this.cur].fx.srcdoc = fxDoc(html); }

  /** いまの場面の色味だけ変える */
  setTint(tint) { if (this.cur >= 0) this.layers[this.cur].img.style.filter = TINTS[tint] || TINTS.none; }

  /** 画面の大きさが変わったら敷きなおす */
  relayout() {
    if (this.cur < 0) return null;
    const layer = this.layers[this.cur];
    const view = this.layout(layer.view.plate, layer.view.zoom);
    this._apply(layer, view);
    return view;
  }
}
