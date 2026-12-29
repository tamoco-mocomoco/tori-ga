// 指の動きを、鳥の行動に読みかえる。
//   はばたかせる（ドラッグして放す） → fly   … 向き・強さ・ゆらぎを「飛び方」(sig) として記録
//   タップ                     → sing
//   長押し                     → stay

export const HOLD_MS = 320;   // ここまで動かさずに押すと、長押しの輪がみちはじめる
export const STAY_MS = 1050;  // ここまで押しつづけると「とどまる」（輪がみちきる）
const MOVE_TOL = 10;   // これ以上動いたらドラッグ
const MAX_PULL = 170;  // 鳥が指についてくる距離の上限
export const FLY_MIN = 20; // ゆっくりでも、これだけ動かせば飛ぶ（見本の手がすべる長さより、短く）

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** 放した瞬間の速さと、引いた距離・道のりから「飛び方」をつくる */
export function makeSig({ vx, vy, dx, dy, path }) {
  const speed = Math.hypot(vx, vy);       // px/ms
  const dragLen = Math.hypot(dx, dy);
  const useV = speed > 0.25;
  const ux = useV ? vx : dx, uy = useV ? vy : dy;
  const len = Math.hypot(ux, uy) || 1;
  const angle = (Math.atan2(-uy, ux) * 180) / Math.PI; // 右=0, 上=90
  const dir = angle > 40 && angle < 140 ? 'up' : angle < -40 && angle > -140 ? 'down' : 'side';
  return {
    angle, dir,
    heading: ux >= 0 ? 1 : -1,
    ux: ux / len, uy: uy / len,
    power: clamp(0.62 * Math.min(speed / 2.2, 1) + 0.38 * Math.min(dragLen / 240, 1), 0.08, 1),
    wobble: clamp((path / Math.max(dragLen, 1) - 1) / 0.5, 0, 1),
  };
}

/** キーボード用の、決まった向きの飛び方 */
export function fixedSig(direction) {
  const v = { up: [0.3, -1], down: [0.4, 1], left: [-1, -0.15], right: [1, -0.15] }[direction] || [1, -0.3];
  return makeSig({ vx: v[0] * 1.3, vy: v[1] * 1.3, dx: v[0] * 120, dy: v[1] * 120, path: 150 });
}

/** 飛び方をことばにする（語りとAIへの手がかり） */
export function sigWords(sig) {
  return {
    power: sig.power < 0.4 ? 'そっと' : sig.power < 0.7 ? 'ふつうの強さで' : '力いっぱい',
    dir: sig.dir === 'up' ? '高く上へ' : sig.dir === 'down' ? '低く下へ' : '遠く横へ',
    wobble: sig.wobble > 0.45 ? 'ふらふらと' : 'まっすぐに',
  };
}

/**
 * api:
 *   mode()        → 'bird'（鳥を動かせる）/ 'tap'（画面にふれるだけ）/ 'none'
 *   birdPos()     → 鳥の足もとの座標 {x, y}
 *   birdSize()    → 鳥の大きさ(px)
 *   onGrab()      → 鳥にふれた
 *   onHold(on)    → 長押しの輪を出す / 消す
 *   onDrag(off)   → 鳥を {x, y} だけずらす
 *   onRelease(r)  → r.kind: 'fly'(sig つき) | 'sing' | 'stay' | 'weak'（held: にじみが出たあとで動いた） | 'none'（early: 長押しの途中ではなした）
 *   onStageTap()  → 鳥以外のところをタップした
 *   onHover(on)   → マウスのカーソルが、鳥の上にある / ない（なくてもよい）
 */
export function attachFlick(stage, api) {
  let s = null;

  const point = (e) => {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const clearTimers = () => { if (s) { clearTimeout(s.tHold); clearTimeout(s.tStay); } };

  stage.addEventListener('pointerdown', (e) => {
    if (s || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const mode = api.mode();
    if (mode === 'none') return;
    const p = point(e), now = performance.now();
    const onBird = mode === 'bird' && near(p);
    s = { id: e.pointerId, onBird, t0: now, start: p, last: p, samples: [{ ...p, t: now }], path: 0, moved: false, holding: false, done: false };
    try { stage.setPointerCapture(e.pointerId); } catch {}
    if (!onBird) return;
    e.preventDefault();
    api.onGrab();
    s.tHold = setTimeout(() => { if (s && !s.moved) { s.holding = true; api.onHold(true); } }, HOLD_MS);
    s.tStay = setTimeout(() => {
      if (!s || s.moved) return;
      s.done = true; s.holding = false;
      api.onHold(false);
      api.onRelease({ kind: 'stay' });
    }, STAY_MS);
  });

  const near = (p) => {
    const b = api.birdPos(), size = api.birdSize();
    return Math.hypot(p.x - b.x, p.y - (b.y - size * 0.32)) < Math.max(52, size * 0.9);
  };

  stage.addEventListener('pointermove', (e) => {
    // マウス: 鳥の上では、つかめることをカーソルで知らせる
    if (!s && e.pointerType === 'mouse' && api.onHover) api.onHover(api.mode() === 'bird' && near(point(e)));
    if (!s || e.pointerId !== s.id || s.done) return;
    const p = point(e), now = performance.now();
    s.path += Math.hypot(p.x - s.last.x, p.y - s.last.y);
    s.last = p;
    s.samples.push({ ...p, t: now });
    while (s.samples.length > 2 && now - s.samples[0].t > 160) s.samples.shift();
    const dx = p.x - s.start.x, dy = p.y - s.start.y, len = Math.hypot(dx, dy);
    if (!s.moved && len > MOVE_TOL) {
      s.moved = true;
      clearTimers();
      // にじみがしばらく出ていたあとで動いたなら、長押しのとちゅうで指がずれた、とみなす（ゆっくりすべらせ始めた人とは分ける）
      if (s.holding) { s.holding = false; s.wasHolding = now - s.t0 > HOLD_MS + 250; api.onHold(false); }
    }
    if (s.onBird && s.moved) {
      const eff = MAX_PULL * (1 - Math.exp(-len / MAX_PULL));
      // 押しはじめた点へもどってきたときは、長さが 0（0 で割ると、鳥の位置が数でなくなる）
      const k = len > 0 ? eff / len : 0;
      api.onDrag({ x: dx * k, y: dy * k });
    }
  });

  const end = (e) => {
    if (!s || e.pointerId !== s.id) return;
    clearTimers();
    const st = s; s = null;
    if (st.done) return;
    const now = performance.now(), dt = now - st.t0;
    if (!st.onBird) { if (!st.moved && dt < 700 && e.type === 'pointerup') api.onStageTap(); return; }
    if (e.type === 'pointercancel') { api.onRelease({ kind: 'none' }); return; }
    if (st.holding) api.onHold(false);
    // 輪がみちる前に指をはなした: 何も起きないが、「もう少し」と伝えられるように知らせる
    if (!st.moved) { api.onRelease(dt < HOLD_MS ? { kind: 'sing' } : { kind: 'none', early: true }); return; }

    // 放す直前 ~100ms の動きから速さを出す
    const lastS = st.samples[st.samples.length - 1];
    let ref = st.samples[0];
    for (const q of st.samples) { if (lastS.t - q.t <= 110) { ref = q; break; } }
    const span = Math.max(16, lastS.t - ref.t);
    const stale = now - lastS.t > 90; // 指を止めてから放した
    const vx = stale ? 0 : (lastS.x - ref.x) / span, vy = stale ? 0 : (lastS.y - ref.y) / span;
    const dx = st.last.x - st.start.x, dy = st.last.y - st.start.y;
    const speed = Math.hypot(vx, vy), dragLen = Math.hypot(dx, dy);
    // held: にじみが出たあとで動いた。長押しのとちゅうで指がずれたのか、ゆっくり短くすべらせたのかは、見分けがつかない
    if (speed < 0.25 && dragLen < FLY_MIN) { api.onRelease({ kind: 'weak', held: !!st.wasHolding }); return; }
    api.onRelease({ kind: 'fly', sig: makeSig({ vx, vy, dx, dy, path: st.path }) });
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  // 押しているとちゅうで、ほかの入力（キーボード）が鳥を動かした: この押しは、なかったことにする
  return { cancel() { clearTimers(); if (s) s.done = true; } };
}
