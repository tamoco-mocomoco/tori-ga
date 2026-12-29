// 場面の描画。1つの場面 = 紙の上の「コマ」（正方形）におさめた下絵（色味つき）+ 重ね層。
// 下絵は画面いっぱいには敷かない。コマの外は紙で、語りはそこに書く。
// 重ね層（光・霧・雨・群れ…）は、たくさんの SVG とアニメーションを持つので、
// 本体のページと混ざらないよう sandbox つきの iframe に入れる（スクリプトは動かず、外部への通信もしない）。
import { TINTS, TINT_LIGHT } from './plates.js';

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
@keyframes flap{from{transform:scaleY(1)}to{transform:scaleY(.35)}}
@keyframes jitter{0%{transform:translate(0,0)}25%{transform:translate(1.4px,-1px)}50%{transform:translate(-.8px,1.2px)}75%{transform:translate(-1.5px,-.6px)}100%{transform:translate(0,0)}}
@media (prefers-reduced-motion:reduce){*{animation-play-state:paused!important}}
`;

const DEFS = `<svg class="defs" width="0" height="0" aria-hidden="true"><defs>
<filter id="soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="1.1"/></filter>
<filter id="softer" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="4"/></filter>
<filter id="brush" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="1" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale=".42" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation=".08"/></filter>
<filter id="wet" x="-25%" y="-25%" width="150%" height="150%"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="5"/><feGaussianBlur stdDeviation=".5"/></filter>
</defs></svg>`;

function fxDoc(html) {
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="color-scheme" content="light"><style>${BASE_CSS}</style></head><body>${DEFS}${html || ''}</body></html>`;
}

/** これより低い画面は「スマホを横にしたとき」として扱う */
const LOW_H = 480;
const LOGO_RATIO = 108 / 340; // 題字の縦横の比

/**
 * コマと、そのまわりの置き場所を決める。
 *   縦長の画面: 上にコマ、下に語り。
 *   横長の画面（幅が高さの 1.2倍より大きい）: 絵本の見開き。左にコマ、右に語り。
 * mode 'title' のときは、題字の下（見開きでは右の段）に題字を置く。
 * 返すもの（どれも画面の px）:
 *   left, top, side … コマ / bs … 鳥の大きさ / text … 語りの段 / strip … 通ってきたコマのならび
 *   hint … ヒントの行 / title … 題字（タイトルのときだけ）
 * drop: タイトルのコマを、このぶん下げる（縦長の画面で、ヒントの下に「つづきから」を置くとき）
 */
export function frameFor(W, H, mode = 'game', u = 1, drop = 0) {
  const spread = W > H * 1.2;
  const low = H < LOW_H;
  let step = H < 600 || W < 360 ? 24 : 28; // 通ってきたコマの一辺
  const tight = !spread && H < 760; // 高さの小さい縦長の画面（ブラウザのバーが出ているスマホ）
  const f = { W, H, spread, low, tight, mode, step, k: 1, u };
  if (spread) {
    const gap = clamp(W * 0.044, 28, 56);
    // 語りの段に 280px はのこす（ごく小さい画面では、幅の半分）
    const reserve = W < 480 ? Math.max(180, W * 0.5) : 280;
    // コマは 860px まで。1280×800 までは 640px のまま。それより大きい画面では、画面の高さに合わせて広げる
    f.side = Math.round(Math.min(low ? H - 64 : H - 160, 860, W * 0.5, W - gap - 48 - reserve));
    // k: コマが 640px をこえたぶんの倍率。語り・ヒント・題字・通ってきたコマも、同じ割合で大きくする
    const k = f.k = low ? 1 : clamp(f.side / 640, 1, 1.35);
    step = f.step = Math.round(step * k);
    const textW = Math.round(Math.min(440 * k * u, W - f.side - gap - 48));
    f.left = Math.max(24, Math.round((W - (f.side + gap + textW)) / 2));
    f.top = Math.round((H - f.side) / 2);
    const bottom = f.top + f.side;
    const tx = f.left + f.side + gap;
    f.strip = { left: tx, top: bottom - step };
    f.hint = { left: tx, width: textW, bottom: H - (bottom - step) + Math.round(12 * k) };
    const ty = low ? Math.max(50, f.top) : f.top + Math.round(f.side * 0.2);
    f.text = { left: tx, top: ty, width: textW, bottom: bottom - step - Math.round(44 * k * u) };
    if (mode === 'title') {
      const logoW = Math.round(Math.min(low ? 280 : 360 * k, textW * 0.86));
      f.title = { left: tx, width: textW, top: f.top + Math.round(f.side * (low ? 0.16 : 0.3)), logoW };
    }
  } else {
    let top = Math.round(clamp(H * 0.076, 48, 84));
    if (mode === 'title') {
      const logoW = Math.round(Math.min(300, W - 80));
      const ly = Math.round(clamp(54 + (H - 640) * 0.275, 52, 110));
      f.title = { left: 0, width: W, top: ly, logoW };
      top = ly + Math.round(logoW * LOGO_RATIO) + Math.round(128 * u) + drop; // 題字・ひとこと・ヒント2行のぶん
    }
    // 下に、語り5行とヒントのぶん（250px）をのこす。高さの小さい画面では、行間をつめて6行ぶん
    const room = tight ? 82 + step + Math.ceil((W < 360 ? 15 : 16) * u * 1.75 * 6) + 4 : Math.round(250 * u);
    f.side = Math.round(Math.min(W - 32, H * 0.52, H - top - (mode === 'title' ? 28 : room)));
    f.left = Math.round((W - f.side) / 2);
    f.top = top;
    const bottom = top + f.side;
    f.strip = { left: f.left, top: bottom + 10 };
    f.hint = { left: 16, width: W - 32, bottom: 18 };
    f.text = { left: 20, top: bottom + 10 + step + 16, width: W - 40, bottom: H - 56 };
  }
  // 鳥は、コマの一辺の 17%。タイトルでは、題字の「i」と「g」のあいだに入る大きさ
  f.bs = Math.round(clamp(f.side * 0.17, 52, 104 * f.k));
  if (f.title) f.bs = Math.round(Math.min(f.bs, f.title.logoW * 0.215));
  return f;
}

export class Stage {
  constructor(root) {
    this.root = root;
    this.layers = [...root.querySelectorAll('.layer')].map((el) => ({ el, img: el.querySelector('.plate'), fx: el.querySelector('.fx'), view: null }));
    this.cur = -1;
    this.mode = 'title';
    this.titleRoom = 0;
    this.frame = null;
    this.fit();
  }

  get size() { return { W: this.root.clientWidth, H: this.root.clientHeight }; }
  get view() { return this.cur >= 0 ? this.layers[this.cur].view : null; }

  /** コマの置き場所を決めなおして、CSS へわたす。mode を変えるときも、ここ */
  fit(mode = this.mode) {
    this.mode = mode;
    const { W, H } = this.size;
    // u: ブラウザの文字サイズの設定（ふつうは 1。style.css で 1.25 までにしてある）
    const u = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
    const f = this.frame = frameFor(W, H, mode, u, this.titleRoom);
    const st = document.documentElement.style;
    st.setProperty('--k', f.k.toFixed(3));
    document.body.classList.toggle('big', f.k > 1.02);
    const px = (k, v) => st.setProperty(k, `${Math.round(v)}px`);
    px('--fx', f.left); px('--fy', f.top); px('--fs', f.side); px('--bs', f.bs);
    px('--tx', f.text.left); px('--ty', f.text.top); px('--tw', f.text.width);
    px('--sx', f.strip.left); px('--sy', f.strip.top); px('--step', f.step);
    px('--hx', f.hint.left); px('--hw', f.hint.width); px('--hb', f.hint.bottom);
    if (f.title) { px('--lx', f.title.left); px('--lw', f.title.width); px('--ly', f.title.top); px('--logo-w', f.title.logoW); }
    document.body.classList.toggle('spread', f.spread);
    document.body.classList.toggle('low', f.low);
    document.body.classList.toggle('tight', f.tight);
    document.body.dataset.mode = mode;
    return f;
  }

  /**
   * コマの中での、下絵の配置を出す。下絵はコマの 108%（× zoom）で置き、はしの数%は切りおとす
   * （下絵のはしに描きこまれた紙のふちを、かくすため）。
   */
  layout(plate, zoom = 1, frame = this.frame) {
    const { side } = frame;
    const size = side * 1.08 * zoom;
    const perch = plate.perch;
    const f = { x: plate.subject.x * 0.6 + perch.x * 0.4, y: plate.subject.y * 0.6 + perch.y * 0.4 };
    const m = size * 0.025;
    const left = clamp(side / 2 - f.x * size, side - size + m, -m);
    const top = clamp(side * 0.48 - f.y * size, side - size + m, -m);
    const inPanel = (p) => ({ x: left + p.x * size, y: top + p.y * size });
    const toScreen = (p) => { const q = inPanel(p); return { x: frame.left + q.x, y: frame.top + q.y }; };
    // コマの中の %（重ね層は、コマにぴったり重なる正方形）
    const pct = (p) => { const q = inPanel(p); return { x: clamp((q.x / side) * 100, 4, 96), y: clamp((q.y / side) * 100, 4, 96) }; };
    return { plate, perch, zoom, left, top, size, side, frame, toScreen, pct, subject: pct(plate.subject) };
  }

  /** 鳥がとまる位置（画面座標）。鳥がまるごとコマの中に入り、どの向きにもはばたかせられるところ */
  perchPoint(view, birdSize) {
    const { left, top, side } = view.frame;
    const p = view.toScreen(view.perch);
    return {
      x: clamp(p.x, left + birdSize * 0.75, left + side - birdSize * 0.75),
      y: clamp(p.y, top + birdSize * 1.05, top + side - birdSize * 0.35),
    };
  }

  _apply(layer, view, tint) {
    const { img } = layer;
    const pc = (v) => `${((v / view.side) * 100).toFixed(3)}%`;
    img.style.width = img.style.height = pc(view.size);
    img.style.left = pc(view.left);
    img.style.top = pc(view.top);
    img.style.setProperty('--ox', `${view.plate.subject.x * 100}%`);
    img.style.setProperty('--oy', `${view.plate.subject.y * 100}%`);
    if (tint) img.style.filter = TINTS[tint] || TINTS.none;
    layer.view = view;
    layer.tint = tint || layer.tint;
  }

  /**
   * 次の場面を、コマに出す。html は重ね層。
   * from: 絵の具がひろがりはじめる点（コマの中の %）。なければ、ただ溶けて現れる。
   */
  async show({ plate, tint = 'none', zoom = 1, html = '', from = null }) {
    const next = this.layers[(this.cur + 1) % this.layers.length];
    const prev = this.cur >= 0 ? this.layers[this.cur] : null;
    await new Promise((resolve) => {
      const done = () => { next.img.onload = next.img.onerror = null; resolve(); };
      next.img.onload = next.img.onerror = done;
      const url = new URL(plate.src, location.href).href;
      if (next.img.src === url && next.img.complete) done(); else next.img.src = plate.src;
    });
    const view = this.layout(plate, zoom);
    next.lum = null;
    // もともと暗い絵に「夜」の色味を重ねると、沈みすぎる。暗い絵には、明るさを落とさない「cool」を使う
    if (tint === 'night' && (this._mean(next) ?? 255) < 128) tint = 'cool';
    this._apply(next, view, tint);
    next.fx.srcdoc = fxDoc(html);
    next.el.classList.remove('reveal');
    if (from) {
      next.el.style.setProperty('--rx', `${from.x.toFixed(1)}%`);
      next.el.style.setProperty('--ry', `${from.y.toFixed(1)}%`);
      void next.el.offsetWidth; // アニメーションを最初からやりなおす
      next.el.classList.add('reveal');
    }
    next.el.classList.add('on');
    if (prev && prev !== next) prev.el.classList.remove('on');
    this.cur = this.layers.indexOf(next);
    return view;
  }

  /** コマを空にする（紙と、えんぴつの枠だけがのこる） */
  clear() {
    for (const l of this.layers) l.el.classList.remove('on');
  }

  /** いまの場面の重ね層だけ差しかえる */
  setFx(html) { if (this.cur >= 0) this.layers[this.cur].fx.srcdoc = fxDoc(html); }

  /** いまの場面の色味だけ変える */
  setTint(tint) { if (this.cur >= 0) { const l = this.layers[this.cur]; l.tint = tint; l.img.style.filter = TINTS[tint] || TINTS.none; } }

  /** 絵を小さく読みとる（明るさを調べるため） */
  _read(layer) {
    if (!layer.lum) {
      const N = 24, c = document.createElement('canvas');
      c.width = c.height = N;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(layer.img, 0, 0, N, N);
      layer.lum = { N, data: g.getImageData(0, 0, N, N).data };
    }
    return layer.lum;
  }

  /** 絵ぜんたいの明るさの平均（0〜255）。読めなければ null */
  _mean(layer) {
    try {
      const { data } = this._read(layer);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
      return sum / (data.length / 4);
    } catch { return null; }
  }

  /** いまの下絵の、その点（画面座標）のあたりの明るさ（0〜255。色味の暗さもふくめる）。まだ読めなければ null */
  lumAt(point) {
    if (this.cur < 0) return null;
    const layer = this.layers[this.cur], v = layer.view;
    try {
      const { N, data } = this._read(layer);
      const u = (point.x - v.frame.left - v.left) / v.size, w = (point.y - v.frame.top - v.top) / v.size;
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = clamp(Math.round(u * N) + dx, 0, N - 1), y = clamp(Math.round(w * N - 1) + dy, 0, N - 1), i = (y * N + x) * 4;
        sum += data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11; n++;
      }
      return (sum / n) * (TINT_LIGHT[layer.tint] || 1);
    } catch { return null; }
  }

  /** 通ってきたコマ（小さな絵）に使う見た目 */
  thumb() {
    if (this.cur < 0) return null;
    const { view, tint } = this.layers[this.cur];
    // background-position の % は「箱と絵の大きさの差」に対する割合
    const pos = (v) => `${((v / (view.side - view.size)) * 100).toFixed(2)}%`;
    return { src: view.plate.src, filter: TINTS[tint] || TINTS.none, size: `${((view.size / view.side) * 100).toFixed(2)}%`, pos: `${pos(view.left)} ${pos(view.top)}` };
  }

  /** 画面の大きさが変わったら置きなおす */
  relayout() {
    this.fit();
    if (this.cur < 0) return null;
    const layer = this.layers[this.cur];
    const view = this.layout(layer.view.plate, layer.view.zoom);
    this._apply(layer, view);
    return view;
  }
}
