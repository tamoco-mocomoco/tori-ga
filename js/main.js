// tori-ga: 鳥をはじくと、物語がはじまる。
// はじめて: はじめに（AIを使うか選ぶ）→ 説明のページ → 短いお話「巣立ち」→ タイトル
//           （この間に、AIのモデルを読みこむ。進みぐあいは画面の上の線と右上のボタンに出す）
// 本編    : タイトル → （はじく）→ 空を飛ぶ → 場面1 … 場面5 → 結末 → タイトル
import { Bird, ease } from './bird.js';
import { attachFlick, fixedSig, HOLD_MS, STAY_MS } from './flick.js';
import { Stage } from './stage.js';
import { RAILS, PROLOGUE, pickRail, railById } from './rails.js';
import { platesFor, skyPlate, preload } from './plates.js';
import { renderFx, flightFx, titleFx, flightLine, seedScene } from './seeds.js';
import { setPhrases, phraseify, balance } from './phrase.js';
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
const twig = $('twig'), trail = $('trail'), veil = $('veil'), ring = $('ring'), notes = $('notes'), demoEl = $('demo');
const caption = $('caption'), hint = $('hint'), toast = $('toast'), titleCard = $('title-card');

const brain = new Brain();

// phase: 'busy'（演出中）/ 'title' / 'narrating'（語りの途中）/ 'ready'（鳥を動かせる）/ 'await-tap' / 'ending'
// 'narrating' と 'await-tap' のあいだは、画面にふれると先へ進む
// epoch: タイトルへもどるたびに1つ進む（途中でやめた語りが、あとから続きを出さないように）
// birdHere: いまの場面で、鳥がとまっているか
// guest: もう一羽（若い鳥・すずめ）がとまっているとき、枝からのずれ { dx（鳥の大きさ何個ぶん）, dy }
const S = { phase: 'busy', rail: null, beatIdx: -1, history: [], recentPlates: [], perch: { x: 0, y: 0 }, subject: { x: 0, y: 0 }, perchKind: 'twig', heading: 1, hinted: false, epoch: 0, birdHere: false };
const firstFlight = () => store.get('toriga.count', 0) === 0; // まだ、ひとつも物語を見おえていない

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
/** guide: 練習中の案内（目立たせる） */
function setHint(text, asTitle = false, guide = false) {
  hint.classList.toggle('title', asTitle);
  hint.classList.toggle('guide', guide);
  if (!text) { hint.classList.remove('on'); liftCaption(); return; }
  setPhrases(hint, text);
  hint.classList.add('on');
  balance(hint);
  liftCaption();
}

/** ヒントの帯が2行になったら、そのぶん語りを上へ寄せる（帯が語りの最後の行にかぶらないように） */
function liftCaption() {
  const on = hint.classList.contains('on') && !hint.classList.contains('title');
  const top = on ? Math.round(innerHeight - hint.getBoundingClientRect().top) : 0;
  caption.style.setProperty('--hint-top', `${top}px`);
}
/** 画面の幅が変わったら、語り・ヒント・お知らせの行の長さをそろえなおす */
function rebalance() {
  for (const el of [...caption.children, hint, toast]) balance(el);
  liftCaption();
}
addEventListener('resize', rebalance);
document.fonts?.ready.then(rebalance);

let toastTimer = 0;
function showToast(text, ms = 4600) {
  setPhrases(toast, text);
  balance(toast);
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('on'), ms);
}

function clearCaption() { caption.classList.remove('on'); }

/** 語りを1行ずつ出す。onLine(i) は、i 行めが出た瞬間に呼ばれる。途中でタイトルへもどったら false */
async function say(lines, { hold = 1900, onLine } = {}) {
  const ep = S.epoch;
  caption.innerHTML = '';
  caption.classList.add('on');
  for (let i = 0; i < lines.length; i++) {
    for (const old of caption.children) old.classList.add('old');
    const p = document.createElement('p');
    setPhrases(p, lines[i]);
    caption.append(p);
    balance(p);
    requestAnimationFrame(() => requestAnimationFrame(() => p.classList.add('in')));
    if (onLine) onLine(i);
    await wait(hold, true);
    if (ep !== S.epoch) return false;
  }
  for (const p of caption.children) p.classList.remove('old');
  return true;
}

/** はじき方の見本: 鳥のところから、指のあとが動いて、放れる */
function demo(on) {
  if (on) {
    demoEl.style.left = `${bird.x}px`;
    demoEl.style.top = `${bird.y - birdSize() * 0.32}px`;
  }
  demoEl.classList.toggle('on', !!on);
}

function showDots() {
  caption.innerHTML = '<p class="dots in">・・・</p>';
  caption.classList.add('on');
}

// ---------- 鳥の足もと（小枝 / 細い線） ----------
function drawPerch(p, kind = 'twig') {
  const bs = birdSize(), x = p.x, y = p.y;
  S.perchKind = kind;
  // 鳥と同じく、水彩のにじみをかける。細い線は自分の大きさをもとにできないので、範囲は画面の座標で決める
  const wet = (blur) => `<filter id="perch-wet" filterUnits="userSpaceOnUse" x="${x - bs * 2.2}" y="${y - bs}" width="${bs * 4.4}" height="${bs * 2}" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="2" seed="11" result="wob"/>
<feDisplacementMap in="SourceGraphic" in2="wob" scale="${blur * 4}" xChannelSelector="R" yChannelSelector="G" result="shape"/>
<feGaussianBlur in="shape" stdDeviation="${blur}" result="soft"/>
<feGaussianBlur in="shape" stdDeviation="${blur * 4}" result="b"/>
<feComponentTransfer in="b" result="bleed"><feFuncA type="linear" slope=".5"/></feComponentTransfer>
<feMerge><feMergeNode in="bleed"/><feMergeNode in="soft"/></feMerge></filter>`;
  if (kind === 'none') {
    twig.innerHTML = '';
  } else if (kind === 'wire') {
    twig.innerHTML = `${wet(0.45)}<g filter="url(#perch-wet)"><path d="M ${x - bs * 1.7} ${y + 0.5} Q ${x} ${y + 4} ${x + bs * 1.7} ${y + 0.5}" stroke-width="1.8" opacity=".75"/></g>`;
  } else {
    twig.innerHTML = `${wet(0.8)}<g filter="url(#perch-wet)" opacity=".9"><path d="M ${x - bs * 1.15} ${y + 7} Q ${x - bs * 0.3} ${y + 1} ${x + bs} ${y + 2.5}" stroke-width="5"/>
<path d="M ${x + bs * 0.5} ${y + 2} q ${bs * 0.2} ${-bs * 0.2} ${bs * 0.44} ${-bs * 0.24}" stroke-width="3"/>
<path d="M ${x - bs * 0.7} ${y + 4.5} q ${-bs * 0.1} ${bs * 0.16} ${-bs * 0.3} ${bs * 0.2}" stroke-width="2.4"/></g>`;
  }
  twig.classList.remove('off');
}

function drawTrail(x0, y0, x1, y1) {
  trail.querySelector('path').setAttribute('d', `M ${x0} ${y0} L ${x1} ${y1}`);
  trail.classList.remove('fade');
  trail.classList.add('show');
  setTimeout(() => { trail.classList.add('fade'); trail.classList.remove('show'); }, 260);
}

function chirp(who = bird, face = S.heading < 0 ? -1 : 1, scale = 1) {
  const bs = birdSize() * scale;
  for (let i = 0; i < 3; i++) {
    const n = document.createElement('i');
    n.className = 'note';
    n.style.left = `${who.x + face * bs * 0.42}px`;
    n.style.top = `${who.y - bs * 0.48}px`;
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
  S.epoch++;
  S.rail = null; S.beatIdx = -1; S.history = []; S.recentPlates = []; S.heading = 1; S.hinted = false;
  demo(false);
  setHint('');
  clearCaption();
  caption.classList.remove('page');
  $('skip-btn').hidden = true;
  fledgling.show(false); S.guest = null;
  await stage.show({ plate: skyPlate(), tint: 'none', html: titleFx() });
  veil.classList.remove('on', 'slow');
  titleCard.classList.remove('off');
  if (arrive) {
    const { W, H } = stage.size, bs = birdSize();
    twig.classList.add('off');
    bird.stop(); bird.set(-bs, H * 0.3); bird.show(true);
    bird.setPose('fly'); bird.face(1); bird.tilt(8);
    await bird.moveTo(W * 0.5, titleY(H), { dur: 1500, arc: 30, easing: ease.out });
  }
  placeTitleBird();
  bird.show(true);
  S.phase = 'title';
  titleHint();
}

/** タイトルの鳥の高さ。スマホを横にしたときは、下の文字（説明のページ）に重ならないよう、少し上へ */
const titleY = (H) => H * (H < 480 ? 0.58 : 0.6);

function placeTitleBird() {
  const { W, H } = stage.size;
  S.perch = { x: W * 0.5, y: titleY(H) };
  bird.stop(); bird.setPose('perch'); bird.face(1); bird.tilt(0);
  bird.set(S.perch.x, S.perch.y);
  drawPerch(S.perch, 'twig');
  hint.style.setProperty('--hint-y', `${S.perch.y + Math.max(44, H * 0.07)}px`);
}

/** タイトルの下のひとこと。AIを読みこんでいるあいだは、進みぐあいも出す */
function titleHint() {
  if (S.phase !== 'title') return;
  const st = brain.status;
  // はじめのうちは、はじき方をことばと見本で伝える
  const how = firstFlight() ? '\n鳥をつかんで、飛ばしたいほうへ放す' : '';
  setHint(st.state === 'loading' ? `AIを準備しています${loadText(st)}\n待たずに、はじいても遊べます` : `鳥を、はじいてください${how}`, true);
  demo(firstFlight() && !overlayOpen());
}

// ---------- はじめての人へ: 説明のページ → 短いお話 ----------
const pagesFor = (ai) => [
  ['これは、鳥をはじいて飛ばすだけの、', '小さなゲームです。'],
  ['鳥は、何も知りません。', 'ただ飛び、鳴き、とどまるだけ。'],
  ['けれど、鳥がそこにいたことが、', 'だれかの何かを、動かしてしまう。'],
  ['どの物語に入るかは、', '最初のひと振りで決まります。'],
  ai ? ['語りなおすのは、あなたの端末の中のAI。', '鳥の動きに合わせて、ことばが変わります。'] : ['飛ぶか、鳴くか、とどまるか。', 'それで、語りが変わります。'],
  ['行きつく先は同じでも、', 'そこへの道は、飛ばすたびにちがいます。'],
  ai ? ['AIの準備ができるまで、', '小さなお話をひとつ、どうぞ。'] : ['まずは、小さなお話をひとつ。'],
];

async function runIntro(ai) {
  S.phase = 'busy';
  let skipped = false;
  const skipBtn = $('skip-btn');
  skipBtn.textContent = '説明をとばす';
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
  await startPrologue();
}

/** 短いお話（3つの操作の練習）。途中でやめて、タイトルへ行ける */
async function startPrologue() {
  S.phase = 'busy';
  demo(false);
  setHint('');
  titleCard.classList.add('off');
  const skipBtn = $('skip-btn');
  skipBtn.textContent = '練習をとばす';
  skipBtn.hidden = false;
  skipBtn.onclick = () => {
    if (!S.rail || !S.rail.prologue || S.phase === 'busy') return;
    store.set('toriga.intro', true);
    S.epoch++;
    tapWaiter = null;
    if (skipWait) skipWait();
    showTitle();
  };
  S.rail = PROLOGUE; S.beatIdx = -1; S.history = []; S.recentPlates = [];
  const ctx = makeCtx(0, { kind: 'any' });
  await enterScene(0, seedScene(ctx), ctx, { kind: 'any' }, false);
}

/** 短いお話の終わり: 鳥は巣から飛びたち、タイトルへ */
async function finishPrologue(sig) {
  S.phase = 'busy';
  store.set('toriga.intro', true);
  setHint('');
  demo(false);
  $('skip-btn').hidden = true;
  S.birdHere = false;
  const { W, H } = stage.size, far = Math.max(W, H) * 0.8;
  twig.classList.add('off');
  clearCaption();
  bird.setPose('fly'); bird.face(sig.heading); bird.tilt(clamp(sig.uy * 34, -34, 34));
  await bird.moveTo(bird.x + sig.ux * far, bird.y + sig.uy * far, { dur: 700, easing: ease.in });
  // 最後のひとことは、読みおわるまで待つ（ふれると先へ）
  S.phase = 'narrating';
  await say(['鳥は、飛んだ。', 'ここから先は、あなたがはじく物語。'], { hold: 2200 });
  S.phase = 'await-tap';
  await Promise.race([nextTap(), wait(3400)]);
  tapWaiter = null;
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
  if (brain.status.state === 'loading') showToast('AIはまだ準備中です。この物語は、用意された語りではじめます。');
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
  demo(false);
  clearCaption();
  fledgling.show(false); S.guest = null;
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

/** 鳥が、場面からいなくなる。to: 'sky' = 飛びさる / 'subject' = 絵の主役（歯車など）のなかへ消える */
async function leave(to) {
  const { W, H } = stage.size, bs = birdSize();
  const wasHere = S.birdHere;
  S.birdHere = false;
  bird.stop();
  bird.setPose('fly');
  if (to === 'subject') {
    if (wasHere) twig.classList.add('off');
    bird.face(S.subject.x >= bird.x ? 1 : -1);
    await bird.moveTo(S.subject.x, S.subject.y, { dur: 1500, arc: 20, easing: ease.in });
  } else {
    // 枝（線）は、そのまま残る
    const dir = S.heading < 0 ? -1 : 1;
    bird.face(dir); bird.tilt(-16);
    await bird.moveTo(dir > 0 ? W + bs * 1.5 : -bs * 1.5, Math.min(bird.y, H * 0.42) - H * 0.26, { dur: 1400, easing: ease.in });
  }
  bird.show(false);
  bird.tilt(0);
}

async function enterScene(idx, scene, ctx, action, wasGone) {
  const ep = S.epoch;
  const b = S.rail.beats[idx], bs = birdSize();
  const cand = ctx.cands.find((c) => c.plate.id === scene.plateId) || ctx.cands[0];
  const p = { sx: cand.subject.x, sy: cand.subject.y, bx: cand.bird.x, by: cand.bird.y, heading: S.heading };
  // 部屋の中の絵に、雨や雪は降らせない
  const fx = scene.fx || b.fx;
  const html = renderFx(cand.plate.indoor ? [...new Set(fx.map((k) => (k === 'rain' || k === 'snow' ? 'dust' : k)))] : fx, p, b.flock);

  clearCaption();
  twig.classList.add('off');
  const view = await stage.show({ plate: cand.plate, tint: scene.tint, zoom: cand.zoom, html });
  veil.classList.remove('on');
  S.beatIdx = idx;
  S.history.push({ title: scene.title, lines: scene.lines, memo: scene.memo, action: action.kind });
  S.recentPlates.push(cand.plate.id);
  S.perch = stage.perchPoint(view, bs);
  S.subject = view.toScreen(view.plate.subject);

  // この場面で鳥がいなくなるなら、いつ・どこへ（at = -1 は、はじめからいない）
  const exit = b.exit ? (b.exit[action.kind] || b.exit.any || null) : b.bird === 'gone' ? { at: -1, to: 'subject' } : null;
  // 前の場面で鳥がもう飛びさっていて、この場面でもいなくなるなら、もどってこない
  const absent = action.kind === 'any' && !wasGone && !S.birdHere && !!exit;
  const lands = (!exit || exit.at >= 0) && !absent;
  const perchKind = b.perch || S.rail.perch;
  let fledged = null;
  if (lands) {
    bird.show(true);
    if (action.kind !== 'fly') { bird.setPose('fly'); bird.tilt(-8); }
    await bird.moveTo(S.perch.x, S.perch.y, { dur: action.kind === 'fly' ? 1300 : 900, arc: action.kind === 'fly' ? 24 : 38, easing: ease.out });
    bird.setPose('perch'); bird.tilt(0);
    drawPerch(S.perch, perchKind);
    S.birdHere = true;
    if (b.extra === 'fledgling') fledged = landFledgling();
  } else if (!wasGone) {
    // 飛びさるときは、だれもいない枝が残る。絵の奥へ消えるときは、枝も出さない
    if (exit.to === 'sky') drawPerch(S.perch, perchKind);
    if (!absent) await leave(exit.to);
  }

  if (scene.note) showToast(scene.note);
  veil.classList.remove('slow');

  // つぎの場面の下絵を、先に読みこんでおく
  if (idx + 1 < S.rail.beats.length) platesFor(S.rail.id, idx + 1).forEach((pl) => preload(pl.id));

  S.phase = 'narrating';
  await wait(500);
  if (ep !== S.epoch) return;
  const last = scene.lines.length - 1;
  let going = null, sparrowed = false;
  const told = await say(scene.lines, {
    onLine: (i) => {
      // 語りが「すずめがとまっていた」と言うところで、茶色い小さな鳥がくる
      if (b.extra === 'sparrow' && !sparrowed && i >= Math.min(b.extraAt?.[action.kind] ?? 1, last)) { sparrowed = true; landSparrow(action.kind === 'sing'); }
      // 語りが「飛びさった」「落ちた」と言うところで、鳥もいなくなる
      if (exit && lands && !going && i >= Math.min(exit.at, last)) going = leave(exit.to);
      if (fledged && i === last) fledged.then(() => { if (ep === S.epoch) flyOffFledgling(); });
    },
  });
  if (!told) return;
  if (going) await going;
  if (ep !== S.epoch) return;

  if (S.rail.prologue) {
    S.phase = 'ready';
    setHint(b.hint, false, true);
    if (idx === S.rail.beats.length - 1) demo(true);
  } else if (b.final) {
    // 終わりの語りは、読む時間をとる（つづけてふれても、すぐには結末へ行かない）
    S.phase = 'busy';
    await wait(3000);
    if (ep !== S.epoch) return;
    S.phase = 'await-tap';
    setHint('画面にふれると、結末へ');
    await Promise.race([nextTap(), wait(9000)]);
    tapWaiter = null;
    if (ep !== S.epoch) return;
    showEnding();
  } else if (b.bird === 'gone' || !S.birdHere) {
    // 鳥がいない場面は、画面にふれて先へ進む（途中で鳥が飛びさった場面も、ここで受ける）
    S.phase = 'await-tap';
    setHint('画面にふれる');
    await nextTap();
    advance({ kind: 'any' });
  } else {
    S.phase = 'ready';
    // はじめての物語では、場面ごとに。そのあとは、物語のはじめに1回だけ
    if (!S.hinted || firstFlight()) { setHint('鳥を　はじく ・ タップ ・ 長押し'); S.hinted = true; }
  }
}

async function landFledgling() {
  const bs = birdSize(), { W } = stage.size;
  $('bird2').classList.remove('sparrow');
  fledgling.face(1); fledgling.setPose('fly');
  fledgling.set(W + bs, S.perch.y - bs * 2);
  fledgling.show(true);
  await wait(900);
  await fledgling.moveTo(S.perch.x - bs * 0.72, S.perch.y + 3, { dur: 1500, arc: 26, easing: ease.out });
  fledgling.setPose('perch');
  S.guest = { dx: -0.72, dy: 3 };
}

/** 茶色い、ふつうの鳥が、空いた枝（線）にくる。結末まで、そこにいる */
async function landSparrow(sings) {
  const bs = birdSize(), ep = S.epoch;
  $('bird2').classList.add('sparrow');
  fledgling.face(1); fledgling.setPose('fly');
  fledgling.set(-bs, S.perch.y - bs * 1.6);
  fledgling.show(true);
  await fledgling.moveTo(S.perch.x, S.perch.y + 2, { dur: 1500, arc: 22, easing: ease.out });
  if (ep !== S.epoch) return;
  fledgling.setPose('perch');
  S.guest = { dx: 0, dy: 2 };
  if (!sings) return;
  await wait(500);
  if (ep !== S.epoch) return;
  fledgling.setPose('sing'); chirp(fledgling, 1, 0.6);
  await wait(950);
  if (ep === S.epoch) fledgling.setPose('perch');
}

/** 若い鳥は、実をくわえて先に飛んでいく */
async function flyOffFledgling() {
  const bs = birdSize();
  await wait(700);
  S.guest = null;
  fledgling.face(-1); fledgling.setPose('fly');
  await fledgling.moveTo(-bs, fledgling.y - stage.size.H * 0.3, { dur: 1700, easing: ease.in });
  fledgling.show(false); S.guest = null;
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
  setPhrases($('ending-deed'), S.rail.deed);
  setPhrases($('ending-echo'), S.rail.echo || 'それでも、何かが動いた。');
  clearCaption();
  $('ending').classList.remove('quick');
  $('ending').hidden = false;
}

// 結末のカードは、ふれると残りがすぐ出る
$('ending').addEventListener('click', (e) => { if (!e.target.closest('button')) $('ending').classList.add('quick'); });

$('again-btn').addEventListener('click', () => {
  $('ending').hidden = true;
  showTitle();
});

// ---------- 指の動き ----------
const api = {
  mode() {
    if (overlayOpen()) return 'none';
    if (S.phase === 'title' || (S.phase === 'ready' && S.birdHere)) return 'bird';
    if (S.phase === 'narrating' || S.phase === 'await-tap') return 'tap';
    return 'none';
  },
  birdPos: () => ({ x: bird.x, y: bird.y }),
  birdSize,
  onGrab() { bird.stop(); bird.setPose('held'); setHint(''); demo(false); },
  // 長押しのあいだ、鳥のまわりの輪がみちていく。みちきると「とどまる」
  onHold(on) {
    ring.classList.remove('done');
    ring.style.setProperty('--ring-ms', `${STAY_MS - HOLD_MS}ms`);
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
    if (r.kind === 'stay') { ring.classList.add('done'); setTimeout(() => ring.classList.remove('done'), 700); }
    const title = S.phase === 'title';
    // 短いお話の最後の場面は、はじいたときだけ先へ進む（巣から飛びたつ）
    const leaving = !title && S.rail.prologue && S.beatIdx === S.rail.beats.length - 1;
    const here = title || leaving;
    if (r.kind === 'fly') { title ? startRail(r.sig) : leaving ? finishPrologue(r.sig) : advance(r); return; }
    if (!here && (r.kind === 'sing' || r.kind === 'stay')) { settle(false); advance(r); return; }
    if (r.kind === 'sing') {
      const phase = S.phase;
      bird.setPose('sing'); chirp();
      setTimeout(() => { if (S.phase === phase) { bird.setPose('perch'); if (title) titleHint(); else { setHint(beat().hint, false, true); demo(true); } } }, 900);
      return;
    }
    settle(true);
    if (title) titleHint();
    else if (r.early && !leaving) setHint('もう少し。輪がみちるまで、押しつづける', false, true);
    else if (S.rail.prologue) { setHint(beat().hint, false, true); if (leaving) demo(true); }
    else if (r.early || r.kind === 'weak') setHint(r.early ? 'もう少し。輪がみちるまで、押しつづける' : '鳥をつかんで、飛ばしたいほうへ放す');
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
  if (overlayOpen()) return;
  const mode = api.mode();
  const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
  const enter = e.key === 'Enter' || e.key === ' ';
  // ボタンが選ばれているときの Enter・スペースは、そのボタンのもの。矢印と S は、そのまま鳥へ
  if (enter && e.target.closest('button, input, select, a')) return;
  if (mode === 'tap' && (enter || dir)) { e.preventDefault(); api.onStageTap(); return; }
  if (mode !== 'bird') return;
  if (dir) { e.preventDefault(); api.onGrab(); api.onRelease({ kind: 'fly', sig: fixedSig(dir) }); }
  else if (enter) { e.preventDefault(); api.onRelease({ kind: 'sing' }); }
  else if (e.key === 's' || e.key === 'S') api.onRelease({ kind: 'stay' });
});

/**
 * 画面の向き・大きさが変わったら、鳥・枝（空いた枝も）・もう一羽を、新しい画面でのとまる場所へ置きなおす。
 * 鳥が飛んでいるさいちゅうは、行き先が古い画面のものなので、飛びおわるのを待ってから置く。
 */
let resizeTimer = 0;
function refit() {
  const view = stage.relayout();
  if (S.phase === 'title') { placeTitleBird(); return; }
  if (!view || !beat()) return;
  if (bird.moving || fledgling.moving) { clearTimeout(resizeTimer); resizeTimer = setTimeout(refit, 200); return; }
  S.perch = stage.perchPoint(view, birdSize());
  S.subject = view.toScreen(view.plate.subject);
  if (twig.innerHTML && !twig.classList.contains('off')) drawPerch(S.perch, S.perchKind);
  if (S.birdHere && bird.visible) bird.set(S.perch.x, S.perch.y);
  if (S.guest && fledgling.visible) fledgling.set(S.perch.x + S.guest.dx * birdSize(), S.perch.y + S.guest.dy);
}
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(refit, 150); });

// ---------- カードが開いているあいだは、キーボードの行き先をカードの中だけにする ----------
let byKeyboard = false; // さいごの操作がキーボードだったか
addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey && !e.altKey) byKeyboard = true; }, true);
addEventListener('pointerdown', () => { byKeyboard = false; }, true);
const overlays = [...document.querySelectorAll('.overlay')];
let shownOverlay = null, opener = null;
function syncOverlays() {
  const top = overlays.filter((el) => !el.hidden).pop() || null;
  if (top === shownOverlay) return;
  if (!shownOverlay) opener = document.activeElement; // 閉じたら、ここへもどす
  for (const el of document.body.children) if (el.tagName !== 'SCRIPT') el.inert = !!top && el !== top;
  shownOverlay = top;
  if (top) {
    top.scrollTop = 0; // 前に下まで読んで閉じていても、開くたびに見出しから見せる
    // カードそのものを選ぶ（次の Tab がカードの中へ行く）。語りの設定をキーボードで開いたときだけ、いま選ばれている項目へ。
    // ボタンは選ばない: 開いた Enter がつづけて押されたり、読みおわって Enter を押したりしたときに、何かがはじまってしまうので
    const want = byKeyboard ? top.querySelector('input:checked') : null;
    (want || top.querySelector('.card, .ending-card'))?.focus({ preventScroll: true });
  } else {
    if (opener && opener !== document.body && opener.isConnected && !opener.hidden) opener.focus({ preventScroll: true });
    opener = null;
  }
}
new MutationObserver(syncOverlays).observe(document.body, { attributes: true, attributeFilter: ['hidden'], subtree: true });
syncOverlays();

// ---------- あそびかた / AIの設定 ----------
function closeOverlays() {
  for (const el of document.querySelectorAll('#help, #ai-sheet')) el.hidden = true;
}
for (const el of document.querySelectorAll('#help, #ai-sheet')) {
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close]')) el.hidden = true; });
}
$('help-btn').addEventListener('click', () => {
  $('replay-btn').hidden = S.phase !== 'title'; // 練習のお話は、タイトルからだけ選べる
  demo(false);
  $('help').hidden = false;
});
$('replay-btn').addEventListener('click', () => {
  $('help').hidden = true;
  if (S.phase === 'title') startPrologue();
});

// ---------- AIの読みこみと設定 ----------
const pct = (st) => (st.progress > 0 && st.progress < 1 ? ` ${Math.round(st.progress * 100)}%` : '');
function loadText(st) {
  if (st.phase === 'download') return st.totalMB ? `${pct(st)}（${st.loadedMB} / ${st.totalMB}MB）` : pct(st);
  return '';
}

let wasLoading = false;
brain.onStatus = (st) => {
  const loading = st.state === 'loading';
  // せまい画面で「とばす」ボタンと並ぶときは、.wide のところを CSS でかくして短くする
  $('ai-chip-text').innerHTML = loading ? `AI<span class="wide">準備中</span>${pct(st)}` : `<span class="wide">語り：</span>${brain.label}`;
  $('ai-chip').classList.toggle('ai', brain.usesAI);
  $('ai-chip').classList.toggle('loading', loading);
  const bar = $('load-bar');
  bar.classList.toggle('on', loading);
  bar.classList.toggle('wait', loading && st.phase !== 'download');
  bar.firstElementChild.style.width = `${Math.round((st.progress || 0) * 100)}%`;
  setPhrases($('ai-status'), loading
    ? `「${st.label}」を${st.phase === 'download' ? 'ダウンロードしています' : '準備しています'}${loadText(st)}`
    : st.state === 'error' ? `読みこめませんでした: ${st.message}` : '');
  if (wasLoading && st.state === 'ready') showToast(S.rail && !S.rail.prologue ? 'AIの準備ができました。次の場面から、AIが語ります。' : 'AIの準備ができました。ここからは、AIが語ります。');
  // 遊んでいる途中でAIが止まったときは、選んだ頭脳の記憶は残す（次に開いたとき、また試せるように）
  if (st.state === 'error' && st.stalled) showToast('AIが止まってしまいました。用意された語りで続けます。');
  else if (st.state === 'error') { showToast('AIを読みこめませんでした。用意された語りで続けます。'); store.set('toriga.model', 'seed'); }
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
    return `<label class="mode${ok ? '' : ' off'}"><input type="radio" name="model" value="${m.key}"${ok ? '' : ' disabled'}${m.key === current ? ' checked' : ''}><span><b>${m.label}<i>${m.size}</i>${m.key === cap.best ? '<em>おすすめ</em>' : ''}</b><small>${why}${more}</small></span></label>`;
  }).join('');
  phraseify($('model-list'));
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
  setPhrases($('welcome-note'), !best
    ? 'このブラウザではAIを動かせません（内蔵AIも WebGPU もありません）。用意された語りで遊べます。'
    : best.kind === 'builtin'
      ? (cap.builtin === 'available' ? 'ブラウザに入っているAIを使います。ダウンロードは不要です。' : 'ブラウザに入っているAIを使います。はじめて使うときは、ブラウザがモデルを取得します。')
      : `最初の1回だけ、${best.size}のモデルをダウンロードします（Wi-Fi 推奨）。待っているあいだに、このゲームの説明と、短いお話を用意しています。`);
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
if (new URLSearchParams(location.search).has('debug')) window.toriga = { S, brain, stage, bird, drawPerch };

// カードの説明文も、ことばのまとまりで折り返すようにする
for (const el of document.querySelectorAll('.card .lead, .card .fine, .card .moves span')) phraseify(el);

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
