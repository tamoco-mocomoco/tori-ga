// 鳥: 淡い世界の中で、ただひとつ強い色（朱）を持つもの。紙に筆でおいた絵に見えるように描く。
// 位置の原点は足もと。姿（pose）は CSS が切り替える: perch / fly / held / sing

const BIRD_SVG = `
<div class="bird-inner">
<svg viewBox="0 0 80 64" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <!-- 筆でおいた絵の具:
         ふちを少しゆらす / ぼかしは、ごくわずか（ピンぼけに見せない）/ ふちに、絵の具のたまった濃い帯 /
         中に、むら（紙の色がすける「ぬりのこし」）/ 外へのにじみは、体の下がわだけ。
         むらは、ふちをゆらすのと同じ雲もよう（の別の色）から作る -->
    <filter id="bird-wet" x="-20%" y="-20%" width="140%" height="150%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency=".075" numOctaves="2" seed="7" result="wob"/>
      <feDisplacementMap in="SourceGraphic" in2="wob" scale="3" xChannelSelector="R" yChannelSelector="G" result="shape"/>
      <feGaussianBlur in="shape" stdDeviation=".35" result="soft"/>
      <feColorMatrix in="wob" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 .75 0 .52" result="mask"/>
      <feComposite in="soft" in2="mask" operator="in" result="paint"/>
      <feMorphology in="shape" operator="erode" radius="1" result="inner"/>
      <feComposite in="shape" in2="inner" operator="out" result="rim"/>
      <feFlood flood-color="#B93A29" flood-opacity=".35" result="dark"/>
      <feComposite in="dark" in2="rim" operator="in" result="edge0"/>
      <feGaussianBlur in="edge0" stdDeviation=".3" result="edge"/>
      <feOffset in="shape" dy="2.5" result="low"/>
      <feGaussianBlur in="low" stdDeviation="3" result="lowb"/>
      <feComponentTransfer in="lowb" result="bleed"><feFuncA type="linear" slope=".25"/></feComponentTransfer>
      <feMerge><feMergeNode in="bleed"/><feMergeNode in="paint"/><feMergeNode in="edge"/></feMerge>
    </filter>
  </defs>
  <g class="bird-body" filter="url(#bird-wet)">
    <g class="legs" stroke="#6B5A52" stroke-width="1.6" stroke-linecap="round" fill="none">
      <path d="M33 43v9M39.5 43v9"/>
    </g>
    <!-- 尾は、ひと筆 -->
    <path class="tail" d="M24 33 Q12 37 2 47 Q14 45.5 25 40 Z" fill="#C9432F"/>
    <!-- 体は、しずく形ひとつ（尾のほうが細く、胸がまるい）。頭は、そこからつながる丸み -->
    <path d="M19.5 37.5 C22 25.5 38 20 49 26 C57.5 31 55.5 43.5 43 46.5 C33 49 22 46 19.5 37.5 Z" fill="#E2573C"/>
    <path class="wing-rest" d="M24 32 Q35 24.5 47 32.5 Q37 44 23.5 38 Z" fill="#C9432F" opacity=".8"/>
    <g class="wings">
      <path d="M33 31 Q20 4 5 9 Q19 21 29 35 Z" fill="#C9432F"/>
      <path d="M39 30 Q45 5 61 5 Q52 21 43 35 Z" fill="#D94E36" opacity=".92"/>
    </g>
    <g class="head">
      <path d="M41.5 25 C41 16.5 46.5 12.6 51.5 13 C57 13.4 60.2 18 59.6 22.8 C59 28 54.5 31.5 49.5 31 C45.5 30.6 42 28.5 41.5 25 Z" fill="#E2573C"/>
      <path class="beak-up" d="M58.6 20.2 L65.6 23 L58.6 23.4 Z" fill="#C98F3E"/>
      <path class="beak-low" d="M58.6 23 L64.8 23.5 L58.6 25.6 Z" fill="#B57F35"/>
      <circle cx="53" cy="20.6" r="1.4" fill="#2E2622"/>
    </g>
  </g>
</svg>
</div>`;

export const ease = {
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  in: (t) => t * t,
};

export class Bird {
  constructor(el) {
    this.el = el;
    el.innerHTML = BIRD_SVG;
    this.x = 0; this.y = 0;
    this.pose = 'perch';
    this.visible = true;
    this._raf = 0; this._done = null;
    this.setPose('perch');
  }

  set(x, y) {
    // 数でない位置は受けつけない（いちど入ると、鳥にふれられなくなる）
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.x = x; this.y = y;
    this.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  }

  /** 飛んでいる（moveTo / hover の）さいちゅうか */
  get moving() { return !!this._done; }

  setPose(pose) { this.pose = pose; this.el.dataset.pose = pose; }
  face(dir) { this.el.style.setProperty('--face', dir < 0 ? -1 : 1); }
  tilt(deg) { this.el.style.setProperty('--tilt', `${deg.toFixed(1)}deg`); }
  show(v) { this.visible = v; this.el.classList.toggle('gone', !v); }

  /** 動いている最中のアニメーションを止める */
  stop() {
    cancelAnimationFrame(this._raf);
    const done = this._done; this._done = null;
    if (done) done();
  }

  /** いまの位置から (x, y) へ。arc を与えると、途中で上へふくらむ */
  moveTo(x, y, { dur = 800, easing = ease.inOut, arc = 0 } = {}) {
    this.stop();
    const x0 = this.x, y0 = this.y, t0 = performance.now();
    return new Promise((resolve) => {
      this._done = resolve;
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur), k = easing(t);
        this.set(x0 + (x - x0) * k, y0 + (y - y0) * k - Math.sin(Math.PI * t) * arc);
        if (t < 1) this._raf = requestAnimationFrame(step);
        else { this._done = null; resolve(); }
      };
      this._raf = requestAnimationFrame(step);
    });
  }

  /** (cx, cy) のあたりで、ゆっくり上下しながら飛びつづける。stop() で終わる */
  hover(cx, cy) {
    this.stop();
    const x0 = this.x, y0 = this.y, t0 = performance.now();
    return new Promise((resolve) => {
      this._done = resolve;
      const step = (now) => {
        const t = (now - t0) / 1000, k = ease.out(Math.min(1, t / 1.4));
        const bx = cx + Math.sin(t * 0.9) * 14, by = cy + Math.sin(t * 2.1) * 9;
        this.set(x0 + (bx - x0) * k, y0 + (by - y0) * k);
        this.tilt(Math.sin(t * 2.1 + 1.2) * 5);
        this._raf = requestAnimationFrame(step);
      };
      this._raf = requestAnimationFrame(step);
    });
  }
}
