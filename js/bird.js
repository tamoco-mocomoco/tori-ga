// 鳥: 淡い世界の中で、ただひとつ強い色を持つもの。絵から浮かないよう、水彩のにじみをかけて描く。
// 位置の原点は足もと。姿（pose）は CSS が切り替える: perch / fly / held / sing

const BIRD_SVG = `
<div class="bird-inner">
<svg viewBox="0 0 80 64" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <!-- 水彩のにじみ: ふちをゆらし、色を少しおさえてぼかし、外へうすくひろげ、絵の具のむらをつける。
         むらは、ふちをゆらすのと同じ雲もよう（の別の色）から作る -->
    <filter id="bird-wet" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency=".075" numOctaves="2" seed="7" result="wob"/>
      <feDisplacementMap in="SourceGraphic" in2="wob" scale="4.5" xChannelSelector="R" yChannelSelector="G" result="shape"/>
      <feColorMatrix in="shape" type="saturate" values=".88" result="col"/>
      <feGaussianBlur in="col" stdDeviation="1.25" result="soft"/>
      <feGaussianBlur in="col" stdDeviation="4.6" result="b"/>
      <feComponentTransfer in="b" result="bleed"><feFuncA type="linear" slope=".58"/></feComponentTransfer>
      <feColorMatrix in="wob" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1.25 0 .3" result="mask"/>
      <feComposite in="soft" in2="mask" operator="in" result="paint"/>
      <feMerge><feMergeNode in="bleed"/><feMergeNode in="paint"/></feMerge>
    </filter>
  </defs>
  <g class="bird-body" filter="url(#bird-wet)">
    <g class="legs" stroke="#6B5A52" stroke-width="2" stroke-linecap="round" fill="none">
      <path d="M33 43v9M39.5 43v9"/>
    </g>
    <path class="tail" d="M22 39 L3 47 L7.5 41 L2 37.5 L20 32 Z" fill="#C9432F"/>
    <ellipse cx="34" cy="34" rx="17.5" ry="11.5" transform="rotate(-12 34 34)" fill="#E2573C"/>
    <ellipse cx="38.5" cy="39.5" rx="10" ry="5" transform="rotate(-10 38 39)" fill="#F2B09A" opacity=".7"/>
    <path class="wing-rest" d="M23 31 Q34 22 47 32 Q37 45 22 38 Z" fill="#B93A29" opacity=".85"/>
    <g class="wings">
      <path d="M33 31 Q20 4 5 9 Q19 21 29 35 Z" fill="#C9432F"/>
      <path d="M39 30 Q45 5 61 5 Q52 21 43 35 Z" fill="#D94E36" opacity=".92"/>
    </g>
    <g class="head">
      <circle cx="50" cy="22" r="9.2" fill="#E2573C"/>
      <path class="beak-up" d="M58 19.5 L68.5 23 L58 23.4 Z" fill="#D8A24A"/>
      <path class="beak-low" d="M58 23 L67 23.6 L58 26 Z" fill="#C48F3C"/>
      <circle cx="52.8" cy="20.4" r="2.1" fill="#2E2622"/>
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
