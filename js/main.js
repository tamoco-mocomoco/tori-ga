// tori-ga: 鳥をはじくと、物語がはじまる。
// はじめて: はじめに（AIを使うか選ぶ）→ 説明のページ → 短いお話「巣立ち」→ タイトル
//           （この間に、AIのモデルを読みこむ。進みぐあいは画面の上の線と右上のボタンに出す）
// 本編    : タイトル → （はじく）→ 空を飛ぶ → 場面1 … 場面5 → 結末 → タイトル
import { Bird, ease } from './bird.js';
import { attachFlick, fixedSig } from './flick.js';
import { Stage } from './stage.js';
import { RAILS, PROLOGUE, pickRail, railById } from './rails.js';
import { platesFor, skyPlate, preload } from './plates.js';
import { renderFx, flightFx, titleFx, flightLine, seedScene } from './seeds.js';
import { Brain, MODELS, modelByKey } from './brain.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = (a, b) => a + Math.random() * (b - a);

const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} },
};

const stageEl = $('stage');
const stage = new Stage(stageEl);
const bird = new Bird($('bird'));
const fledgling = new Bird($('bird2'));
fledgling.show(false);
const twig = $('twig'), trail = $('trail'), veil = $('veil'), ring = $('ring'), notes = $('notes');
const caption = $('caption'), hint = $('hint'), toast = $('toast'), titleCard = $('title-card');

const brain = new Brain();

// phase: 'busy'（演出中）/ 'title' / 'narrating'（語りの途中）/ 'ready'（鳥を動かせる）/ 'await-tap' / 'ending'
// 'narrating' と 'await-tap' のあいだは、画面にふれると先へ進む
const S = { phase: 'busy', rail: null, beatIdx: -1, history: [], recentPlates: [], perch: { x: 0, y: 0 }, perchKind: 'twig', heading: 1, hinted: false };

const birdSize = () => bird.el.querySelector('.bird-inner').offsetWidth || 80;
const beat = () => (S.rail ? S.rail.beats[S.beatIdx] : null);
const overlayOpen = () => !!document.querySelector('.overlay:not([hidden])');

// ---------- 待つ（語りの途中は、画面にふれると先へ進める） ----------
let skipWait = null;
function wait(ms, skippable = false) {
  return new Promise((resolve) => {
    const t = setTimeout(done, ms);
    function done() { clearTimeout(t); if (skipWait === done) skipWait = null; resolve(); }
    if (skippable) skipWait = done;
  });
}
let tapWaiter = null;
const nextTap = () => new Promise((resolve) => { tapWaiter = resolve; });

// ---------- 小さな表示 ----------
function setHint(text, asTitle = false) {
  hint.classList.toggle('title', asTitle);
  if (!text) { hint.classList.remove('on'); return; }
  hint.textContent = text;
  hint.classList.add('on');
}

let toastTimer = 0;
function showToast(text, ms = 4600) {
  toast.textContent = text;
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('on'), ms);
}

function clearCaption() { caption.classList.remove('on'); }

async function say(lines, { hold = 1900 } = {}) {
  caption.innerHTML = '';
  caption.classList.add('on');
  for (const line of lines) {
    for (const old of caption.children) old.classList.add('old');
    const p = document.createElement('p');
    p.textContent = line;
    caption.append(p);
    requestAnimationFrame(() => requestAnimationFrame(() => p.classList.add('in')));
    await wait(hold, true);
  }
  for (const p of caption.children) p.classList.remove('old');
}

function showDots() {
  caption.innerHTML = '<p class="dots in">・・・</p>';
  caption.classList.add('on');
}

// ---------- 鳥の足もと（小枝 / 細い線） ----------
function drawPerch(p, kind = 'twig') {
  const bs = birdSize(), x = p.x, y = p.y;
  S.perchKind = kind;
  if (kind === 'none') {
    twig.innerHTML = '';
  } else if (kind === 'wire') {
    twig.innerHTML = `<path d="M ${x - bs * 1.7} ${y + 0.5} Q ${x} ${y + 4} ${x + bs * 1.7} ${y + 0.5}" stroke-width="1.6" opacity=".7"/>`;
  } else {
    twig.innerHTML = `<path d="M ${x - bs * 1.15} ${y + 7} Q ${x - bs * 0.3} ${y + 1} ${x + bs} ${y + 2.5}" stroke-width="5"/>
<path d="M ${x + bs * 0.5} ${y + 2} q ${bs * 0.2} ${-bs * 0.2} ${bs * 0.44} ${-bs * 0.24}" stroke-width="3"/>
<path d="M ${x - bs * 0.7} ${y + 4.5} q ${-bs * 0.1} ${bs * 0.16} ${-bs * 0.3} ${bs * 0.2}" stroke-width="2.4"/>`;
  }
  twig.classList.remove('off');
}

function drawTrail(x0, y0, x1, y1) {
  trail.querySelector('path').setAttribute('d', `M ${x0} ${y0} L ${x1} ${y1}`);
  trail.classList.remove('fade');
  trail.classList.add('show');
  setTimeout(() => { trail.classList.add('fade'); trail.classList.remove('show'); }, 260);
}

function chirp() {
  const bs = birdSize(), face = S.heading < 0 ? -1 : 1;
  for (let i = 0; i < 3; i++) {
    const n = document.createElement('i');
    n.className = 'note';
    n.style.left = `${bird.x + face * bs * 0.42}px`;
    n.style.top = `${bird.y - bs * 0.48}px`;
    n.style.setProperty('--dx', `${face * R(18, 46)}px`);
    n.style.setProperty('--dy', `${-R(20, 52)}px`);
    n.style.setProperty('--r', `${face > 0 ? R(20, 70) : R(-70, -20)}deg`);
    n.style.animationDelay = `${i * 0.16}s`;
    notes.append(n);
    setTimeout(() => n.remove(), 1800);
  }
}

// ---------- タイトル ----------
/** arrive: 鳥が画面の外から飛んできて、枝にとまる */
async function showTitle({ arrive = false } = {}) {
  S.phase = 'busy';
  S.rail = null; S.beatIdx = -1; S.history = []; S.recentPlates = []; S.heading = 1;
  clearCaption();
  caption.classList.remove('page');
  $('skip-btn').hidden = true;
  fledgling.show(false);
  await stage.show({ plate: skyPlate(), tint: 'none', html: titleFx() });
  veil.classList.remove('on', 'slow');
  titleCard.classList.remove('off');
  if (arrive) {
    const { W, H } = stage.size, bs = birdSize();
    twig.classList.add('off');
    bird.stop(); bird.set(-bs, H * 0.3); bird.show(true);
    bird.setPose('fly'); bird.face(1); bird.tilt(8);
    await bird.moveTo(W * 0.5, H * 0.6, { dur: 1500, arc: 30, easing: ease.out });
  }
  placeTitleBird();
  bird.show(true);
  S.phase = 'title';
  titleHint();
}

function placeTitleBird() {
  const { W, H } = stage.size;
  S.perch = { x: W * 0.5, y: H * 0.6 };
  bird.stop(); bird.setPose('perch'); bird.face(1); bird.tilt(0);
  bird.set(S.perch.x, S.perch.y);
  drawPerch(S.perch, 'twig');
  hint.style.setProperty('--hint-y', `${S.perch.y + Math.max(44, H * 0.07)}px`);
}

/** タイトルの下のひとこと。AIを読みこんでいるあいだは、進みぐあいも出す */
function titleHint() {
  if (S.phase !== 'title') return;
  const st = brain.status;
  setHint(st.state === 'loading' ? `AIを準備しています${loadText(st)}\n待たずに、はじいても遊べます` : '鳥を、はじいてください', true);
}

// ---------- はじめての人へ: 説明のページ → 短いお話 ----------
const pagesFor = (ai) => [
  ['これは、鳥をはじいて飛ばすだけの、', '小さなゲームです。'],
  ['鳥は、何も知りません。', 'ただ飛び、鳴き、とどまるだけ。'],
  ['けれど、鳥がそこにいたことが、', 'だれかの何かを、動かしてしまう。'],
  ai ? ['物語を語るのは、あなたの端末の中のAI。', 'はじき方ひとつで、語りが変わります。'] : ['どの物語に入るかは、', '最初のひと振りで決まります。'],
  ['同じ物語は、二度とあらわれません。'],
  ai ? ['AIの準備ができるまで、', '小さなお話をひとつ、どうぞ。'] : ['まずは、小さなお話をひとつ。'],
];

async function runIntro(ai) {
  S.phase = 'busy';
  let skipped = false;
  const skipBtn = $('skip-btn');
  skipBtn.hidden = false;
  skipBtn.onclick = () => { skipped = true; api.onStageTap(); };
  if (stage.cur < 0) await stage.show({ plate: skyPlate(), tint: 'none', html: titleFx() });
  placeTitleBird();
  bird.show(true);
  titleCard.classList.remove('off');
  S.phase = 'await-tap';
  await Promise.race([nextTap(), wait(2600)]);
  titleCard.classList.add('off');
  caption.classList.add('page');
  for (const page of pagesFor(ai)) {
    if (skipped) break;
    S.phase = 'narrating';
    await say(page, { hold: 1100 });
    if (skipped) break;
    S.phase = 'await-tap';
    setHint('画面にふれると、次へ');
    await Promise.race([nextTap(), wait(5200)]);
    tapWaiter = null;
  }
  setHint('');
  skipBtn.hidden = true;
  caption.classList.remove('page');
  clearCaption();
  if (skipped) { store.set('toriga.intro', true); await showTitle(); return; }
  await startPrologue();
}

async function startPrologue() {
  S.phase = 'busy';
  S.rail = PROLOGUE; S.beatIdx = -1; S.history = []; S.recentPlates = [];
  const ctx = makeCtx(0, { kind: 'any' });
  await enterScene(0, seedScene(ctx), ctx, { kind: 'any' }, false);
}

/** 短いお話の終わり: 鳥は巣から飛びたち、タイトルへ */
async function finishPrologue(sig) {
  S.phase = 'busy';
  store.set('toriga.intro', true);
  setHint('');
  const { W, H } = stage.size, far = Math.max(W, H) * 0.8;
  twig.classList.add('off');
  clearCaption();
  bird.setPose('fly'); bird.face(sig.heading); bird.tilt(clamp(sig.uy * 34, -34, 34));
  await bird.moveTo(bird.x + sig.ux * far, bird.y + sig.uy * far, { dur: 700, easing: ease.in });
  say(['鳥は、飛んだ。', 'ここから先は、あなたがはじく物語。'], { hold: 1500 });
  await wait(3600);
  await showTitle({ arrive: true });
}

// ---------- 場面をつくる材料 ----------
function makeCtx(idx, action) {
  const bs = birdSize(), { W, H } = stage.size;
  // 強くはじくほど引いた絵に、そっとはじくほど寄った絵になる
  const power = action.sig ? action.sig.power : 0.5;
  const zoom = clamp(1.2 - power * 0.2 + R(-0.04, 0.04), 1, 1.22);
  const cands = platesFor(S.rail.id, idx).map((plate) => {
    const view = stage.layout(plate, zoom);
    const perch = stage.perchPoint(view, bs);
    return { plate, zoom, subject: view.subject, bird: { x: (perch.x / W) * 100, y: ((perch.y - bs * 0.3) / H) * 100 } };
  });
  return { rail: S.rail, beatIdx: idx, action, cands, history: S.history, recentPlates: S.recentPlates };
}

// ---------- 行動 → 次の場面 ----------
async function startRail(sig) {
  if (brain.status.state === 'loading') showToast('AIはまだ準備中です。この物語は、たねで語りはじめます。');
  const recent = store.get('toriga.recent', []);
  // ?rail=mado のように URL で指定すると、そのレールに入る（確認用）
  S.rail = railById(new URLSearchParams(location.search).get('rail')) || pickRail(sig, recent);
  store.set('toriga.recent', [S.rail.id, ...recent.filter((id) => id !== S.rail.id)].slice(0, RAILS.length));
  S.beatIdx = -1;
  await advance({ kind: 'fly', sig }, true);
}

async function advance(action, first = false) {
  S.phase = 'busy';
  setHint('');
  const idx = S.beatIdx + 1;
  const ctx = makeCtx(idx, action);
  // 短いお話はAIを使わない。本編は、いまの頭脳（AI か たね）にまかせる
  const scenePromise = S.rail.prologue ? Promise.resolve(seedScene(ctx)) : brain.scene(ctx);
  const waiting = brain.usesAI && !S.rail.prologue;
  const wasGone = !first && beat() && beat().bird === 'gone';

  if (action.kind === 'fly') {
    await flight(action.sig, first, scenePromise);
  } else if (action.kind === 'sing') {
    bird.setPose('sing'); chirp();
    await wait(950);
    bird.setPose('perch');
    if (waiting) showDots();
  } else if (action.kind === 'stay') {
    // とどまる: 時間が流れる
    veil.classList.add('slow', 'on');
    await wait(1500);
  } else if (waiting) {
    showDots();
  }

  const scene = await scenePromise;
  await enterScene(idx, scene, ctx, action, wasGone);
}

async function flight(sig, first, scenePromise) {
  const { W, H } = stage.size, bs = birdSize();
  S.heading = sig.heading;
  titleCard.classList.add('off');
  twig.classList.add('off');
  clearCaption();
  fledgling.show(false);
  bird.setPose('fly'); bird.face(sig.heading); bird.tilt(clamp(sig.uy * 34, -34, 34));
  const far = Math.max(W, H) * 0.8;
  drawTrail(bird.x, bird.y - bs * 0.3, bird.x + sig.ux * far * 0.5, bird.y - bs * 0.3 + sig.uy * far * 0.5);
  await bird.moveTo(bird.x + sig.ux * far, bird.y + sig.uy * far, { dur: 480 + (1 - sig.power) * 380, easing: ease.in });

  // 空へ。ここで、次の場面ができるのを待つ
  await stage.show({ plate: skyPlate(), tint: S.rail.sky || 'none', html: flightFx(sig.heading) });
  bird.set(sig.heading > 0 ? -bs : W + bs, H * (sig.dir === 'up' ? 0.62 : sig.dir === 'down' ? 0.24 : 0.44));
  bird.tilt(0);
  bird.hover(W * 0.5, H * 0.4);
  const line = flightLine(sig, first);
  if (line) say([line], { hold: 0 });
  await Promise.all([wait(first ? 3000 : 2300), scenePromise]);
}

async function enterScene(idx, scene, ctx, action, wasGone) {
  const b = S.rail.beats[idx], bs = birdSize();
  const cand = ctx.cands.find((c) => c.plate.id === scene.plateId) || ctx.cands[0];
  const p = { sx: cand.subject.x, sy: cand.subject.y, bx: cand.bird.x, by: cand.bird.y, heading: S.heading };
  const html = renderFx(scene.fx || b.fx, p, b.flock);

  clearCaption();
  twig.classList.add('off');
  const view = await stage.show({ plate: cand.plate, tint: scene.tint, zoom: cand.zoom, html });
  veil.classList.remove('on');
  S.beatIdx = idx;
  S.history.push({ title: scene.title, lines: scene.lines, memo: scene.memo, action: action.kind });
  S.recentPlates.push(cand.plate.id);
  S.perch = stage.perchPoint(view, bs);

  if (b.bird === 'perch') {
    bird.show(true);
    if (action.kind !== 'fly') { bird.setPose('fly'); bird.tilt(-8); }
    await bird.moveTo(S.perch.x, S.perch.y, { dur: action.kind === 'fly' ? 1300 : 900, arc: action.kind === 'fly' ? 24 : 38, easing: ease.out });
    bird.setPose('perch'); bird.tilt(0);
    drawPerch(S.perch, b.perch || S.rail.perch);
    if (b.extra === 'fledgling') landFledgling();
  } else if (!wasGone) {
    // 鳥は、絵の奥へ飛んでいって見えなくなる
    const t = view.toScreen(view.plate.subject);
    bird.setPose('fly');
    await bird.moveTo(t.x, t.y, { dur: 1500, arc: 20, easing: ease.in });
    bird.show(false);
  }

  if (scene.note) showToast(scene.note);
  veil.classList.remove('slow');

  // つぎの場面の下絵を、先に読みこんでおく
  if (idx + 1 < S.rail.beats.length) platesFor(S.rail.id, idx + 1).forEach((pl) => preload(pl.id));

  S.phase = 'narrating';
  await wait(500);
  await say(scene.lines);

  if (S.rail.prologue) {
    S.phase = 'ready';
    setHint(b.hint);
  } else if (b.final) {
    S.phase = 'await-tap';
    await Promise.race([nextTap(), wait(4200)]);
    tapWaiter = null;
    showEnding();
  } else if (b.bird === 'gone') {
    S.phase = 'await-tap';
    setHint('画面にふれる');
    await nextTap();
    advance({ kind: 'any' });
  } else {
    S.phase = 'ready';
    if (!S.hinted) { setHint('はじく ・ タップ ・ 長押し'); S.hinted = true; }
  }
}

async function landFledgling() {
  const bs = birdSize(), { W } = stage.size;
  fledgling.face(1); fledgling.setPose('fly');
  fledgling.set(W + bs, S.perch.y - bs * 2);
  fledgling.show(true);
  await wait(900);
  await fledgling.moveTo(S.perch.x - bs * 0.72, S.perch.y + 3, { dur: 1500, arc: 26, easing: ease.out });
  fledgling.setPose('perch');
}

// ---------- 結末 ----------
function showEnding() {
  S.phase = 'ending';
  setHint('');
  const count = store.get('toriga.count', 0) + 1;
  store.set('toriga.count', count);
  $('ending-count').textContent = `${count}羽めの鳥`;
  $('ending-title').textContent = S.rail.name;
  const chain = $('chain');
  chain.innerHTML = '';
  S.history.forEach((h, i) => {
    const li = document.createElement('li');
    li.textContent = h.title;
    li.style.setProperty('--i', i);
    chain.append(li);
  });
  $('ending').style.setProperty('--n', S.history.length);
  $('ending-deed').textContent = S.rail.deed;
  $('ending-echo').textContent = S.rail.echo || 'それでも、何かが動いた。';
  clearCaption();
  $('ending').hidden = false;
}

$('again-btn').addEventListener('click', () => {
  $('ending').hidden = true;
  showTitle();
});

// ---------- 指の動き ----------
const api = {
  mode() {
    if (overlayOpen()) return 'none';
    if (S.phase === 'title' || (S.phase === 'ready' && beat().bird === 'perch')) return 'bird';
    if (S.phase === 'narrating' || S.phase === 'await-tap') return 'tap';
    return 'none';
  },
  birdPos: () => ({ x: bird.x, y: bird.y }),
  birdSize,
  onGrab() { bird.stop(); bird.setPose('held'); setHint(''); },
  onHold(on) {
    ring.style.transform = '';
    ring.style.left = `${bird.x}px`; ring.style.top = `${bird.y}px`;
    ring.classList.toggle('on', on);
  },
  onDrag(off) {
    bird.set(S.perch.x + off.x, S.perch.y + off.y);
    bird.tilt(clamp(off.x * 0.12, -16, 16));
    if (Math.abs(off.x) > 6) bird.face(off.x);
  },
  onRelease(r) {
    ring.classList.remove('on');
    const title = S.phase === 'title';
    // 短いお話の最後の場面は、はじいたときだけ先へ進む（巣から飛びたつ）
    const leaving = !title && S.rail.prologue && S.beatIdx === S.rail.beats.length - 1;
    const here = title || leaving;
    if (r.kind === 'fly') { title ? startRail(r.sig) : leaving ? finishPrologue(r.sig) : advance(r); return; }
    if (!here && (r.kind === 'sing' || r.kind === 'stay')) { settle(false); advance(r); return; }
    if (r.kind === 'sing') {
      const phase = S.phase;
      bird.setPose('sing'); chirp();
      setTimeout(() => { if (S.phase === phase) { bird.setPose('perch'); title ? titleHint() : setHint(beat().hint); } }, 900);
      return;
    }
    settle(true);
    title ? titleHint() : leaving && setHint(beat().hint);
  },
  onStageTap() {
    if (skipWait) { skipWait(); return; }
    if (tapWaiter) { const t = tapWaiter; tapWaiter = null; t(); }
  },
};

/** 鳥を、とまっていた場所にもどす */
function settle(animate) {
  bird.tilt(0); bird.face(S.heading);
  bird.setPose('perch');
  if (animate) bird.moveTo(S.perch.x, S.perch.y, { dur: 260, easing: ease.out });
  else bird.set(S.perch.x, S.perch.y);
}

attachFlick(stageEl, api);

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeOverlays(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (overlayOpen() || e.target.closest('button, input, select, a')) return;
  const mode = api.mode();
  const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
  const enter = e.key === 'Enter' || e.key === ' ';
  if (mode === 'tap' && (enter || dir)) { e.preventDefault(); api.onStageTap(); return; }
  if (mode !== 'bird') return;
  if (dir) { e.preventDefault(); api.onGrab(); api.onRelease({ kind: 'fly', sig: fixedSig(dir) }); }
  else if (enter) { e.preventDefault(); api.onRelease({ kind: 'sing' }); }
  else if (e.key === 's' || e.key === 'S') api.onRelease({ kind: 'stay' });
});

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const view = stage.relayout();
    if (S.phase === 'title') { placeTitleBird(); return; }
    if (!view || !beat() || beat().bird !== 'perch' || S.phase === 'busy') return;
    S.perch = stage.perchPoint(view, birdSize());
    bird.set(S.perch.x, S.perch.y);
    drawPerch(S.perch, S.perchKind);
  }, 150);
});

// ---------- あそびかた / AIの設定 ----------
function closeOverlays() {
  for (const el of document.querySelectorAll('#help, #ai-sheet')) el.hidden = true;
}
for (const el of document.querySelectorAll('#help, #ai-sheet')) {
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close]')) el.hidden = true; });
}
$('help-btn').addEventListener('click', () => { $('help').hidden = false; });

// ---------- AIの読みこみと設定 ----------
const pct = (st) => (st.progress > 0 && st.progress < 1 ? ` ${Math.round(st.progress * 100)}%` : '');
function loadText(st) {
  if (st.phase === 'download') return st.totalMB ? `${pct(st)}（${st.loadedMB} / ${st.totalMB}MB）` : pct(st);
  return '';
}

let wasLoading = false;
brain.onStatus = (st) => {
  const loading = st.state === 'loading';
  $('ai-chip-text').textContent = loading ? `AI準備中${pct(st)}` : brain.label;
  $('ai-chip').classList.toggle('ai', brain.usesAI);
  $('ai-chip').classList.toggle('loading', loading);
  const bar = $('load-bar');
  bar.classList.toggle('on', loading);
  bar.classList.toggle('wait', loading && st.phase !== 'download');
  bar.firstElementChild.style.width = `${Math.round((st.progress || 0) * 100)}%`;
  $('ai-status').textContent = loading
    ? `「${st.label}」を${st.phase === 'download' ? 'ダウンロードしています' : '準備しています'}${loadText(st)}`
    : st.state === 'error' ? `読みこめませんでした: ${st.message}` : '';
  if (wasLoading && st.state === 'ready') showToast(S.rail && !S.rail.prologue ? 'AIの準備ができました。次の場面から、AIが語ります。' : 'AIの準備ができました。ここからは、AIが語ります。');
  // 遊んでいる途中でAIが止まったときは、選んだ頭脳の記憶は残す（次に開いたとき、また試せるように）
  if (st.state === 'error' && st.stalled) showToast('AIが止まってしまいました。たねモードで続けます。');
  else if (st.state === 'error') { showToast('AIを読みこめませんでした。たねモードで続けます。'); store.set('toriga.model', 'seed'); }
  wasLoading = loading;
  titleHint();
};

/** この端末で、どの頭脳が使えるか */
async function capabilities() {
  const [builtin, gpu] = await Promise.all([Brain.builtin(), Brain.gpu()]);
  const mobile = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  // おすすめ: 内蔵AIがすぐ使えるならそれ。なければ WebGPU で動かす（スマホは軽いほう）
  const best = builtin === 'available' ? 'builtin' : gpu.ok ? (mobile ? 'light' : 'standard') : builtin !== 'unavailable' ? 'builtin' : null;
  const usable = (m) => m.kind === 'seed' || (m.kind === 'builtin' ? builtin !== 'unavailable' : gpu.ok);
  return { builtin, gpu, best, usable };
}

async function openSheet() {
  const cap = await capabilities();
  const current = brain.status.state === 'loading' ? store.get('toriga.model', 'seed') : brain.modelKey;
  $('model-list').innerHTML = MODELS.map((m) => {
    const ok = cap.usable(m);
    const why = ok ? m.note
      : m.kind === 'builtin' ? 'このブラウザには内蔵AIがありません。'
      : 'このブラウザでは WebGPU が使えないため、動かせません。';
    const more = m.kind === 'builtin' && ok && cap.builtin !== 'available' ? ' はじめて使うときは、ブラウザがモデルを取得します。' : '';
    return `<label class="mode${ok ? '' : ' off'}"><input type="radio" name="model" value="${m.key}"${ok ? '' : ' disabled'}${m.key === current ? ' checked' : ''}><span><b>${m.label}<i>${m.size}</i></b><small>${why}${more}</small></span></label>`;
  }).join('');
  $('ai-sheet').hidden = false;
}
$('ai-chip').addEventListener('click', openSheet);

function chooseModel(key) {
  store.set('toriga.model', key);
  return brain.load(key);
}

$('ai-save').addEventListener('click', () => {
  const key = document.querySelector('input[name="model"]:checked')?.value || 'seed';
  $('ai-sheet').hidden = true;
  if (key !== brain.modelKey || brain.status.state === 'loading') chooseModel(key);
});

/** はじめての1回だけ: AIを使うかどうかを選ぶ（大きなダウンロードを、だまって始めない） */
async function showWelcome() {
  const cap = await capabilities();
  const best = cap.best && modelByKey(cap.best);
  $('welcome-note').textContent = !best
    ? 'このブラウザではAIを動かせません（内蔵AIも WebGPU もありません）。用意された語りで遊べます。'
    : best.kind === 'builtin'
      ? (cap.builtin === 'available' ? 'ブラウザに入っているAIを使います。ダウンロードは不要です。' : 'ブラウザに入っているAIを使います。はじめて使うときは、ブラウザがモデルを取得します。')
      : `最初の1回だけ、${best.size}のモデルをダウンロードします（Wi-Fi 推奨）。待っているあいだに、このゲームの説明と、短いお話を用意しています。`;
  $('welcome-ai').hidden = !best;
  $('welcome-seed').textContent = best ? 'AIなしで、すぐ遊ぶ' : 'はじめる';
  $('welcome-seed').classList.toggle('primary', !best);
  $('welcome-seed').classList.toggle('ghost', !!best);
  $('welcome').hidden = false;
  const key = await new Promise((resolve) => {
    $('welcome-ai').onclick = () => resolve(cap.best);
    $('welcome-seed').onclick = () => resolve('seed');
  });
  $('welcome').hidden = true;
  chooseModel(key);
  return key !== 'seed';
}

// ---------- はじまり ----------
// ?debug をつけて開くと、コンソールから中身をのぞける（window.toriga）
if (new URLSearchParams(location.search).has('debug')) window.toriga = { S, brain, stage };

async function boot() {
  const saved = store.get('toriga.model', null);
  // うしろに空と鳥を出しておく
  await stage.show({ plate: skyPlate(), tint: 'none', html: titleFx() });
  placeTitleBird();
  if (saved === null) { runIntro(await showWelcome()); return; }
  if (saved !== 'seed') brain.load(saved); // 保存ずみのモデルを、うしろで読みこむ
  if (store.get('toriga.intro', false)) showTitle();
  else runIntro(saved !== 'seed');
}
boot();
