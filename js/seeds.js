// たねモード: AIなしで場面をつくる。
// 下絵をえらび、用意してある重ね層（光・霧・雨…）を組みあわせ、鳥の行動に応じて語りを出し分ける。
// ここの重ね層は、AIを使うときの「お手本の語彙」でもある（stage.js の BASE_CSS と同じ決まりで書く）。

const R = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const f1 = (v) => v.toFixed(1);
const f2 = (v) => v.toFixed(2);
const many = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
// 座標は画面の % と同じ（0〜100）。縦横の比は画面にあわせて伸び縮みする
const svg = (inner) => `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${inner}</svg>`;

/** 小さな鳥ひとつ（群れ用）。羽ばたく「へ」の字 */
const smallBird = (x, y, s, color, opacity, anim) => {
  // 重ね層は画面いっぱいに引きのばされるので、縦長・横長の画面でも鳥の形がつぶれないように横幅を直す
  const k = clamp((globalThis.innerHeight || 1) / (globalThis.innerWidth || 1), 0.55, 1.9);
  return `<g style="${anim}"><g transform="translate(${f1(x)} ${f1(y)}) scale(${f2(s * k)} ${f2(s)})"><path d="M-2.2 .5 Q-1.1 -1.3 0 0 Q1.1 -1.3 2.2 .5" fill="none" stroke="${color}" stroke-opacity="${f2(opacity)}" stroke-width=".62" stroke-linecap="round" stroke-linejoin="round" style="animation:flap ${f2(R(0.22, 0.4))}s ease-in-out ${f2(-R(0, 0.4))}s infinite alternate"/></g></g>`;
};

/**
 * 重ね層の部品。p = { sx, sy（主役の位置 %）, bx, by（鳥の位置 %）, heading（1 = 右向き） }
 */
export const FX = {
  mist: () => svg(many(4, () =>
    `<ellipse cx="${f1(R(5, 95))}" cy="${f1(R(52, 92))}" rx="${f1(R(28, 50))}" ry="${f1(R(5, 11))}" fill="#fff" fill-opacity="${f2(R(0.2, 0.4))}" filter="url(#softer)" style="animation:drift ${f1(R(16, 30))}s ease-in-out ${f1(-R(0, 20))}s infinite alternate"/>`)),

  dust: () => svg(many(16, () =>
    `<circle cx="${f1(R(4, 96))}" cy="${f1(R(10, 80))}" r="${f2(R(0.16, 0.4))}" fill="#fffdf6" fill-opacity="${f2(R(0.5, 0.9))}" style="animation:float ${f1(R(7, 15))}s ease-in-out ${f1(-R(0, 15))}s infinite alternate"/>`)),

  light: (p) => {
    const x = clamp(p.sx + R(-12, 12), 15, 85);
    return svg(`<g style="animation:pulse ${f1(R(7, 11))}s ease-in-out infinite alternate">
<polygon points="${f1(x - 6)},-5 ${f1(x + 14)},-5 ${f1(x + 2)},105 ${f1(x - 30)},105" fill="#fff4d8" fill-opacity=".26" filter="url(#softer)"/>
<polygon points="${f1(x + 18)},-5 ${f1(x + 24)},-5 ${f1(x + 8)},105 ${f1(x - 2)},105" fill="#fff8e6" fill-opacity=".18" filter="url(#softer)"/></g>`);
  },

  glow: (p) => svg(`<g style="animation:pulse ${f1(R(4, 7))}s ease-in-out infinite alternate"><ellipse cx="${f1(p.sx)}" cy="${f1(p.sy)}" rx="12" ry="9" fill="#ffe7b0" fill-opacity=".48" filter="url(#softer)"/></g>`),

  rain: () => svg(`<rect width="100" height="100" fill="#9fb0c4" fill-opacity=".14"/>` + many(54, () => {
    const x = R(-4, 108);
    return `<line x1="${f1(x)}" y1="-8" x2="${f1(x - 1.6)}" y2="-2.5" stroke="#eef3f8" stroke-opacity="${f2(R(0.35, 0.7))}" stroke-width=".16" style="animation:fall ${f2(R(0.9, 1.7))}s linear ${f2(-R(0, 2))}s infinite"/>`;
  })),

  snow: () => svg(many(34, () =>
    `<g style="animation:fall ${f1(R(8, 16))}s linear ${f1(-R(0, 16))}s infinite"><circle cx="${f1(R(0, 100))}" cy="-3" r="${f2(R(0.25, 0.6))}" fill="#fff" fill-opacity="${f2(R(0.55, 0.9))}" style="animation:sway ${f1(R(2.5, 5))}s ease-in-out infinite alternate"/></g>`)),

  petals: () => svg(many(18, () =>
    `<g style="animation:fall ${f1(R(9, 17))}s linear ${f1(-R(0, 17))}s infinite"><ellipse cx="${f1(R(0, 100))}" cy="-4" rx="${f2(R(0.6, 1.1))}" ry="${f2(R(0.35, 0.6))}" fill="${pick(['#f7cfd4', '#fbe3e4', '#f3bcc6'])}" fill-opacity=".8" style="animation:sway ${f1(R(2.5, 5))}s ease-in-out infinite alternate"/></g>`)),

  smoke: (p) => {
    const x = p.sx, y = Math.max(8, p.sy - 14);
    return svg(many(7, () =>
      `<ellipse cx="${f1(x + R(-3, 3))}" cy="${f1(y)}" rx="${f1(R(4, 8))}" ry="${f1(R(3, 6))}" fill="#8f8b89" fill-opacity=".3" filter="url(#softer)" style="animation:rise ${f1(R(9, 15))}s ease-out ${f1(-R(0, 15))}s infinite"/>`));
  },

  ash: () => svg(many(22, () =>
    `<g style="animation:fall ${f1(R(14, 26))}s linear ${f1(-R(0, 26))}s infinite"><circle cx="${f1(R(0, 100))}" cy="-3" r="${f2(R(0.2, 0.45))}" fill="#6f6a67" fill-opacity=".55" style="animation:sway ${f1(R(3, 6))}s ease-in-out infinite alternate"/></g>`)),

  // 朱色の羽が一枚、ゆっくり落ちてくる
  feather: (p) => svg(`<g style="animation:fall 24s linear -7s infinite"><g style="animation:sway 3.6s ease-in-out infinite alternate"><path d="M0 0 q1.5 -2.6 0 -5.4 q-1.5 2.8 0 5.4z" transform="translate(${f1(clamp(p.sx + R(-10, 10), 10, 90))} -3) rotate(24)" fill="#E2573C" fill-opacity=".85"/></g></g>`),
};

/**
 * 群れ。鳥が「ひとこと」や「ワクチン」の見立てになるレールで、数がふえていくようすを描く。
 *   gather: 主役のまわりに集まって、ざわざわ動く
 *   stream: 画面を横切って流れていく
 *   drift : あちこちに、まばらにただよう
 */
export function flockFx(flock, p) {
  if (!flock || !flock.n) return '';
  const { n, mode, color } = flock;
  const dir = p.heading < 0 ? 'cross-l' : 'cross-r';
  return svg(many(n, (i) => {
    const s = R(0.6, 1.25), o = R(0.55, 0.95);
    if (mode === 'gather') {
      // 主役のまわりに、輪をえがいて集まる。主役に近いほど密に
      const a = R(0, Math.PI * 2), r = 5 + Math.pow(Math.random(), 0.8) * 30;
      const x = clamp(p.sx + Math.cos(a) * r * 1.15, 2, 98), y = clamp(p.sy + Math.sin(a) * r * 0.8 - 3, 4, 90);
      return smallBird(x, y, s, color, o, `animation:jitter ${f1(R(1.2, 2.8))}s ease-in-out ${f1(-R(0, 3))}s infinite`);
    }
    if (mode === 'stream') {
      // 画面の端から端へ、とぎれずに流れつづける
      const t = R(6, 13);
      return smallBird(0, R(6, 64), s, color, o, `animation:${dir} ${f1(t)}s linear ${f1(-t * ((i + Math.random()) / n))}s infinite`);
    }
    return smallBird(R(6, 94), R(8, 58), s, color, o, `animation:drift ${f1(R(5, 11))}s ease-in-out ${f1(-R(0, 11))}s infinite alternate`);
  }));
}

/** 飛んでいるあいだの重ね層: 風の流れ */
export function flightFx(heading = 1) {
  const anim = heading < 0 ? 'stream-r' : 'stream-l'; // 鳥が右へ飛ぶなら、雲は左へ流れる
  return svg(many(7, () =>
    `<ellipse cx="50" cy="${f1(R(8, 92))}" rx="${f1(R(18, 40))}" ry="${f1(R(1.2, 4))}" fill="#fff" fill-opacity="${f2(R(0.3, 0.6))}" filter="url(#softer)" style="animation:${anim} ${f1(R(3.2, 7))}s linear ${f1(-R(0, 7))}s infinite"/>`)) + FX.dust();
}

/** タイトル画面の重ね層 */
export const titleFx = () => FX.mist() + FX.dust();

export function renderFx(names, p, flock) {
  return names.map((n) => (FX[n] ? FX[n](p) : '')).join('') + flockFx(flock, p);
}

/** 飛んでいるあいだに出す、短いひとこと */
export function flightLine(sig, first) {
  if (!sig) return '';
  if (sig.wobble > 0.55) return pick(['ふらふらと、風まかせに。', '風に、ゆられながら。']);
  if (sig.power > 0.78) return pick(['力いっぱい、遠くへ。', '風を切って、遠くまで。']);
  if (sig.power < 0.32) return pick(['そっと、風にのった。', 'ゆっくりと、近くの空へ。']);
  if (sig.dir === 'up') return pick(['高く、高く。', '空の、うえのほうへ。']);
  if (sig.dir === 'down') return pick(['地面すれすれを、すべるように。', '低く、低く。']);
  return first ? pick(['鳥は、飛んだ。', '風に、のった。']) : pick(['鳥は、また飛んだ。', '風が、かわった。']);
}

/**
 * たねモードの場面。
 * ctx: { rail, beatIdx, action: {kind, sig}, cands: [{plate, bird, subject}], recentPlates }
 */
export function seedScene(ctx) {
  const { rail, beatIdx, action, cands, recentPlates = [] } = ctx;
  const beat = rail.beats[beatIdx];
  const fresh = cands.filter((c) => !recentPlates.includes(c.plate.id));
  const cand = pick(fresh.length ? fresh : cands);
  const lines = [...(beat.lines[action.kind] || beat.lines.any || beat.lines.fly || Object.values(beat.lines)[0])];
  const sig = action.kind === 'fly' ? action.sig : null;
  // はじいた強さで、鳥の動きを語る1文が変わる
  let mannerAt = -1; // はじき方に合わせて差しかえた文（AIは、この文を言いかえない）
  if (sig && beat.manner) {
    const how = sig.power < 0.4 ? 'soft' : sig.power > 0.7 ? 'strong' : null;
    if (how && beat.manner[how]) { mannerAt = beat.manner.at || 0; lines[mannerAt] = beat.manner[how]; }
  }

  let tint = beat.tint;
  // 「とどまる」と、時間が流れる
  if (action.kind === 'stay' && !beat.final && ['none', 'cool', 'pale', 'warm'].includes(tint) && Math.random() < 0.5) tint = 'dusk';

  const fx = [...beat.fx];
  // はじいた向きで、場面の空気が変わる: 高く飛ぶと光がさし、低く飛ぶと霧がかかる
  const air = sig && !beat.final ? (sig.dir === 'up' ? 'light' : sig.dir === 'down' ? 'mist' : sig.wobble > 0.45 ? 'dust' : null) : null;
  const extra = air || (Math.random() < 0.35 ? pick(['mist', 'dust']) : null);
  if (extra && !fx.includes(extra) && !(extra === 'light' && rail.sky === 'night')) fx.push(extra);

  return {
    title: rail.titles[beatIdx],
    lines,
    mannerAt,
    plateId: cand.plate.id,
    tint,
    fx,
    memo: '',
    source: 'seed',
  };
}
