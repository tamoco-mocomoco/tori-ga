// tori-ga: 鳥をはばたかせると、物語がはじまる。
// はじめて: はじめに（AIを使うか選ぶ）→ 説明のページ → 短いお話「巣立ち」→ タイトル
//           （この間に、AIのモデルを読みこむ。進みぐあいは右上の「語り」の下の線に出す）
// 本編    : タイトル → （はばたかせる）→ 紙の上を飛ぶ → 場面1 … 場面5 → 結末 → タイトル
// 画面    : 紙の上に、正方形の「コマ」がひとつ。下絵はコマにおさめ、語りはコマの外の紙に書く（js/stage.js）
import { Bird, ease } from './bird.js';
import { attachFlick, fixedSig, HOLD_MS, STAY_MS, FLY_MIN } from './flick.js';
import { Stage } from './stage.js';
import { RAILS, PROLOGUE, pickRail, railById } from './rails.js';
import { platesFor, dawnPlate, preload } from './plates.js';
import { renderFx, titleFx, flightLine, seedScene } from './seeds.js';
import { setPhrases, phraseify, balance } from './phrase.js';
import { Brain, MODELS, modelByKey } from './brain.js';
import { Bgm, bgmFor } from './bgm.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = (a, b) => a + Math.random() * (b - a);

const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} },
  drop(key) { try { localStorage.removeItem(key); } catch {} },
};

const stageEl = $('stage');
const stage = new Stage(stageEl);
const bird = new Bird($('bird'));
const fledgling = new Bird($('bird2'));
fledgling.show(false);
const twig = $('twig'), trail = $('trail'), veil = $('veil'), ring = $('ring'), notes = $('notes'), demoEl = $('demo'), steps = $('steps'), panel = $('panel');
const caption = $('caption'), hint = $('hint'), toast = $('toast'), titleCard = $('title-card');

const brain = new Brain();
const bgm = new Bgm(store.get('toriga.sound', true) !== false);

// phase: 'busy'（演出中）/ 'title' / 'narrating'（語りの途中）/ 'ready'（鳥を動かせる）/ 'await-tap' / 'ending'
// 'narrating' と 'await-tap' のあいだは、画面にふれると先へ進む
// epoch: タイトルへもどるたびに1つ進む（途中でやめた語りが、あとから続きを出さないように）
// birdHere: いまの場面で、鳥がとまっているか
// guest: もう一羽（若い鳥・すずめ）がとまっているとき、枝からのずれ { dx（鳥の大きさ何個ぶん）, dy }
// intro: 説明のページのあいだ（鳥は、空のコマのまんなかの枝にいる）
// thumbs: 通ってきたコマの小さな絵 / retired: 小さな絵にして送りだした場面の番号 / keepOld: 前の物語の続きが、まだ書いてある
const S = { phase: 'busy', rail: null, beatIdx: -1, history: [], recentPlates: [], perch: { x: 0, y: 0 }, subject: { x: 0, y: 0 }, perchKind: 'twig', heading: 1, hinted: false, epoch: 0, birdHere: false, intro: false, thumbs: [], retired: -1, keepOld: false };
const firstFlight = () => store.get('toriga.count', 0) === 0; // まだ、ひとつも物語を見おえていない

// マウスで遊んでいるか（指でさわる画面か）。飛ばし方の言い方を変える。使った道具に合わせて、あとからも切りかえる
// （確かめるとき用: ?debug と touch をつけると、指でさわる画面として始める）
let mouse = matchMedia('(hover: hover) and (pointer: fine)').matches && !/[?&]debug\b.*[?&]touch\b/.test(location.search);
const TOUCH_HOW = '鳥にふれて、指を上へすべらせる';
const flyHow = () => (mouse ? '鳥を押したまま、上へ動かして、はなす' : TOUCH_HOW);
const weakHow = () => (mouse ? '押したまま、もう少し長く動かす' : 'もう少し長く、指をすべらせる');
const eitherHow = () => (mouse ? 'もう少し長く動かすか、動かさずに押しつづける' : 'もう少し長くすべらせるか、動かさずに押しつづける');
const hintOf = (b) => (b.hint === TOUCH_HOW ? flyHow() : b.hint);
/** 練習の説明を出す。語りと重なって、説明のほうが消えるほど小さい画面では、短い言い方にする */
function guideHint(b, text = hintOf(b)) {
  setHint(text, false, true);
  if (hint.classList.contains('yield') && b.hintShort && text === hintOf(b)) setHint(b.hintShort, false, true);
}
function setPointerKind(m) {
  mouse = m;
  document.body.classList.toggle('mouse', m);
  const how = $('how-fly');
  if (how) setPhrases(how, `${m ? '鳥を押したまま、飛ばしたいほうへ動かして、はなす。' : '鳥にふれて、飛ばしたいほうへ指をすべらせて、はなす。'}鳥は、はばたいて飛ぶ。強さで語りが、向きで場面の空気が変わる。`);
}
addEventListener('pointerdown', (e) => { const m = e.pointerType === 'mouse'; if (m !== mouse) setPointerKind(m); }, true);

const birdSize = () => stage.frame.bs;
const beat = () => (S.rail ? S.rail.beats[S.beatIdx] : null);
const overlayOpen = () => !!document.querySelector('.overlay:not([hidden])');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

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
let movesHintOn = false; // いま出ているのが、3つの操作のヒントか（画面の向きが変わったら、長さをえらびなおす）
function setHint(text, asTitle = false, guide = false, moves = false) {
  movesHintOn = moves && !!text;
  // 消すときは、いまの場所のまま、うすくする（置き場所は、つぎに出すときに切りかえる）
  if (!text) { hint.classList.remove('on'); return; }
  hint.classList.toggle('title', asTitle);
  hint.classList.toggle('guide', guide);
  hint.classList.remove('snug');
  setPhrases(hint, text);
  hint.classList.add('on');
  balance(hint);
  fitCaption();
}

/** 3つの操作のヒント。1行に入らない画面では、あたまの「鳥を」をとる */
function movesHint() {
  setHint('鳥を　はばたかせる ・ タップ ・ 長押し', false, false, true);
  if (new Set([...hint.querySelectorAll('.nb')].map((n) => n.offsetTop)).size > 1) setHint('はばたかせる ・ タップ ・ 長押し', false, false, true);
}

/**
 * 語りが段からはみ出したら、古い行からかくす（小さい画面で、行が多いとき。ヒントの行にもかぶせない）。
 * 行は消さずに、かくすだけ。画面が広くなったら、また出る。お知らせのためには、かくさない。
 */
function fitCaption() {
  const kids = [...caption.children];
  for (const p of kids) p.classList.remove('gone');
  const hintOn = hint.classList.contains('on') && !hint.classList.contains('title');
  const limit = Math.min(stage.frame.text.bottom, hintOn ? hint.getBoundingClientRect().top - 6 : Infinity);
  for (let i = 0; i < kids.length - 1 && caption.getBoundingClientRect().bottom > limit; i++) kids[i].classList.add('gone');
  // それでも、さいごの行がヒントにかかるとき（ごく小さい画面）は、ヒントのほうをゆずる
  hint.classList.toggle('yield', hintOn && kids.length > 0 && caption.getBoundingClientRect().bottom > hint.getBoundingClientRect().top + 2);
}
/**
 * その場面の文をぜんぶ並べてみて、段におさまる字の大きさを決める（c1: 少し小さく / c2: 小さく）。
 * 文が出るたびに字が変わらないように、場面のはじめと、画面の大きさが変わったときに決める。
 */
let capLines = [];
function sizeCaption() {
  const live = document.createDocumentFragment();
  live.append(...caption.childNodes);
  caption.classList.remove('c1', 'c2');
  for (const t of capLines) { const p = document.createElement('p'); setPhrases(p, t); caption.append(p); }
  for (const c of ['', 'c1', 'c2']) {
    if (c) { caption.classList.remove('c1'); caption.classList.add(c); }
    for (const p of caption.children) balance(p);
    if (caption.getBoundingClientRect().bottom <= stage.frame.text.bottom) break;
  }
  caption.replaceChildren(live);
}
/** 画面の大きさが変わったら、語り・ヒント・お知らせの行の長さをそろえなおす */
function rebalance() {
  sizeCaption();
  for (const el of [...caption.children, hint, toast]) balance(el);
  // 向きが変わると、ヒントが1行に入らなくなることがある（2行になると、そのぶん語りの行がかくれる）
  if (movesHintOn && hint.classList.contains('on')) movesHint();
  fitCaption();
}
addEventListener('resize', rebalance);
document.fonts?.ready.then(rebalance);
// 字（ウェブフォント）は、描きはじめたあとから届く。届いたら、行の長さをそろえなおす
document.fonts?.addEventListener?.('loadingdone', () => { rebalance(); if (S.phase === 'title') titleHint(); });

let toastTimer = 0, toastText = '';
function showToast(text, ms = 4600) {
  toastText = text;
  setPhrases(toast, text);
  balance(toast);
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('on'), ms);
}

/** そのお知らせがまだ出ていたら、消す */
function dropToast(text) { if (toastText === text) toast.classList.remove('on'); }

function clearCaption() { caption.classList.remove('on'); }

/** 語りを1行ずつ出す。onLine(i) は、i 行めが出た瞬間に呼ばれる。途中でタイトルへもどったら false */
async function say(lines, { hold = 1900, onLine } = {}) {
  const ep = S.epoch;
  caption.innerHTML = '';
  capLines = lines;
  sizeCaption();
  caption.classList.add('on');
  for (let i = 0; i < lines.length; i++) {
    for (const old of caption.children) old.classList.add('old');
    const p = document.createElement('p');
    setPhrases(p, lines[i]);
    caption.append(p);
    balance(p);
    fitCaption();
    requestAnimationFrame(() => requestAnimationFrame(() => p.classList.add('in')));
    if (onLine) onLine(i);
    await wait(hold, true);
    if (ep !== S.epoch) return false;
  }
  for (const p of caption.children) p.classList.remove('old');
  return true;
}

/** 飛ばし方の見本: 鳥にふれた手が、上へすべる。右上のボタンにかからない高さまで */
function demo(on) {
  if (on) {
    const bs = stage.frame.bs, tip = bird.y - bs * 0.35;
    demoEl.style.left = `${bird.x}px`;
    demoEl.style.top = `${tip}px`;
    // 手がすべる長さ。飛ぶのに要る長さ（FLY_MIN）より、いつも長くする
    demoEl.style.setProperty('--rise', `${Math.round(clamp(tip - 62, Math.max(FLY_MIN * 1.5, bs * 0.5), bs * 0.95))}px`);
  }
  demoEl.classList.toggle('on', !!on);
}

function showDots() {
  capLines = [];
  caption.classList.remove('c1', 'c2');
  caption.innerHTML = '<p class="dots in">・・・</p>';
  caption.classList.add('on');
}

// ---------- 鳥の足もと（枝 / 電線） ----------
/** 先細りの、筆でひいた形。pts: 中心の線の点、w0 → w1: 太さ */
function taper(pts, w0, w1) {
  const up = [], down = [];
  pts.forEach((q, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    const w = (w0 + (w1 - w0) * (i / (pts.length - 1))) / 2;
    up.push(`${(q.x + nx * w).toFixed(1)} ${(q.y + ny * w).toFixed(1)}`);
    down.unshift(`${(q.x - nx * w).toFixed(1)} ${(q.y - ny * w).toFixed(1)}`);
  });
  return `M${up.join('L')}L${down.join('L')}Z`;
}
/** 2次の曲線（a → c → b）の上の点を n 個 */
const curve = (a, c, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
});

/**
 * kind: 'twig'（枝）/ 'wire'（電線）/ 'hyphen'（題字の「-」のところの短い枝）/ 'none'
 * 枝と電線は、かならずコマのふちから生やす（空中で終わらせない）。枝は、鳥に近いほうの左右のふちから。
 */
function drawPerch(p, kind = 'twig') {
  const f = stage.frame, bs = f.bs, x = p.x, y = p.y;
  S.perchKind = kind;
  // 糸につるされているあいだは、足をたたむ（宙に立って見えないように）
  bird.el.toggleAttribute('data-hang', kind === 'thread');
  // 鳥と同じく、水彩のにじみをかける。細い線は自分の大きさをもとにできないので、範囲は画面の座標で決める
  const wet = (blur, top = y - bs * 1.2, h = bs * 2.4) => `<filter id="perch-wet" filterUnits="userSpaceOnUse" x="${kind === 'hyphen' ? x - bs : f.left - 12}" y="${top}" width="${kind === 'hyphen' ? bs * 2 : f.side + 24}" height="${h}" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="2" seed="11" result="wob"/>
<feDisplacementMap in="SourceGraphic" in2="wob" scale="${blur * 4}" xChannelSelector="R" yChannelSelector="G" result="shape"/>
<feGaussianBlur in="shape" stdDeviation="${blur * 0.6}" result="soft"/>
<feGaussianBlur in="shape" stdDeviation="${blur * 3}" result="b"/>
<feComponentTransfer in="b" result="bleed"><feFuncA type="linear" slope=".4"/></feComponentTransfer>
<feMerge><feMergeNode in="bleed"/><feMergeNode in="soft"/></feMerge></filter>`;
  // コマの外（紙の上）には、はみ出さない
  const m = f.side * 0.022;
  const clip = `<clipPath id="perch-clip"><rect x="${f.left + m}" y="${f.top + m}" width="${f.side - m * 2}" height="${f.side - m * 2}"/></clipPath>`;
  if (kind === 'none') {
    twig.innerHTML = '';
  } else if (kind === 'hyphen') {
    // 題字の線と同じ、墨色のひと筆
    const pts = curve({ x: x - bs * 0.44, y: y + 3.5 }, { x: x - bs * 0.05, y: y + 0.5 }, { x: x + bs * 0.42, y: y + 2.5 });
    twig.innerHTML = `${wet(0.5)}<g filter="url(#perch-wet)" opacity=".88"><path d="${taper(pts, 4.2, 2.2)}" fill="#4A4340"/></g>`;
  } else if (kind === 'wire') {
    const sag = clamp(f.side * 0.012, 4, 6);
    // 電線は、左のふちから右のふちまで。鳥のところで、わずかにたるむ
    const d = `M ${f.left - 4} ${y - sag * 0.4} Q ${x} ${y + sag * 1.6 + 1} ${f.left + f.side + 4} ${y - sag * 0.4}`;
    twig.innerHTML = `${wet(0.45)}${clip}<g clip-path="url(#perch-clip)"><g filter="url(#perch-wet)"><path class="wire" d="${d}" stroke-width="1.6" opacity=".78"/></g></g>`;
  } else if (kind === 'thread') {
    // 糸: コマの上のふちから、鳥の背までおりてくる（糸につるした折り鶴）
    twig.innerHTML = `${wet(0.4, f.top - 12, f.side + 24)}${clip}<g clip-path="url(#perch-clip)"><g filter="url(#perch-wet)"><path class="wire" d="${threadPath()}" stroke-width="1.3" opacity=".7"/></g></g>`;
  } else {
    const dir = x - f.left < f.side / 2 ? 1 : -1; // 左のふちから生えるなら、右へのびる
    const edge = { x: dir > 0 ? f.left - 6 : f.left + f.side + 6, y: y + clamp(f.side * 0.035, 8, 20) };
    const tip = { x: x + dir * bs * 0.6, y: y + 1 };
    const main = curve(edge, { x: (edge.x + x) / 2, y: y + 1.5 }, tip, 16);
    const at = (t) => main[Math.round(t * 16)];
    const k1 = at(0.72), k2 = at(0.45);
    const small1 = curve(k1, { x: k1.x + dir * bs * 0.16, y: k1.y - bs * 0.1 }, { x: k1.x + dir * bs * 0.36, y: k1.y - bs * 0.24 }, 6);
    const small2 = curve(k2, { x: k2.x + dir * bs * 0.12, y: k2.y + bs * 0.08 }, { x: k2.x + dir * bs * 0.3, y: k2.y + bs * 0.2 }, 6);
    const far = Math.abs(x - edge.x) > bs * 1.6; // 枝が短いときは、小枝は1本だけ
    twig.innerHTML = `${wet(0.8)}${clip}<g clip-path="url(#perch-clip)"><g filter="url(#perch-wet)" opacity=".85">
<path class="wood" d="${taper(main, 7, 2)}"/><path class="wood" d="${taper(small1, 2.6, 1.2)}"/>${far ? `<path class="wood" d="${taper(small2, 2.4, 1)}"/>` : ''}</g></g>`;
  }
  twig.classList.remove('off');
}

/** 飛んだあとの線: はばたかせた向きに、ゆるく弓なり。先はかすれる */
/**
 * 糸の線。上のはしは、とまる場所のま上で動かない。下のはしは、鳥の背のりんかくまで（からだの中へは引かない）。
 * 鳥が引かれているあいだは、下のはしが鳥についてくる。
 */
function threadPath(bx = S.perch.x, by = S.perch.y) {
  const f = stage.frame, bs = f.bs;
  const ax = S.perch.x + bs * 0.04, y0 = f.top - 4, y1 = by - bs * 0.37;
  return `M ${ax.toFixed(1)} ${y0.toFixed(1)} Q ${(ax + bs * 0.06 + (bx - S.perch.x) * 0.3).toFixed(1)} ${((y0 + y1) / 2).toFixed(1)} ${bx.toFixed(1)} ${y1.toFixed(1)}`;
}
/** 鳥がもとの場所へもどるあいだ（ms）、糸の先を鳥につけておく */
function followThread(ms) {
  if (S.perchKind !== 'thread') return;
  const wire = twig.querySelector('.wire'), t0 = performance.now();
  if (!wire) return;
  const tick = () => {
    if (!wire.isConnected) return;
    const done = performance.now() - t0 >= ms;
    wire.setAttribute('d', done ? threadPath() : threadPath(bird.x, bird.y));
    if (!done) requestAnimationFrame(tick);
  };
  tick();
}

function drawTrail(x0, y0, x1, y1) {
  const len = Math.hypot(x1 - x0, y1 - y0) || 1, bow = len * 0.13 * (x1 >= x0 ? -1 : 1);
  const cx = (x0 + x1) / 2 - ((y1 - y0) / len) * bow, cy = (y0 + y1) / 2 + ((x1 - x0) / len) * bow;
  trail.innerHTML = `<defs><linearGradient id="trail-g" gradientUnits="userSpaceOnUse" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}">
<stop offset="0" stop-color="#E2573C"/><stop offset=".55" stop-color="#E2573C" stop-opacity=".8"/><stop offset="1" stop-color="#E2573C" stop-opacity="0"/></linearGradient></defs>
<path stroke="url(#trail-g)" d="M ${x0} ${y0} Q ${cx} ${cy} ${x1} ${y1}"/>`;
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

/** 鳴き声がとどいた先（絵の主役のところ）で、絵の具がひとしずく にじむ */
function ripple() {
  const f = stage.frame, el = document.createElement('i');
  el.className = 'ripple';
  el.style.left = `${S.subject.x - f.left}px`;
  el.style.top = `${S.subject.y - f.top}px`;
  panel.append(el);
  setTimeout(() => el.remove(), 1300);
}

// ---------- コマ ----------
/** コマの置き場所を、タイトル用 / 物語用に切りかえる。コマは、紙の上をすべって動く */
function setMode(mode) {
  if (stage.mode === mode) return;
  document.body.classList.add('glide');
  stage.fit(mode);
  setTimeout(() => document.body.classList.remove('glide'), 900);
}

/** 通ってきたコマのならびを、物語の場面の数だけ用意する */
function resetSteps(n) {
  steps.innerHTML = Array.from({ length: n }, () => '<li><i></i></li>').join('');
  steps.classList.toggle('on', n > 0);
  S.thumbs = []; S.retired = -1;
}
function paintThumb(el, t) {
  el.style.backgroundImage = `url("${t.src}")`;
  el.style.backgroundSize = t.size;
  el.style.backgroundPosition = t.pos;
  el.style.filter = t.filter;
}

/**
 * いまの場面を、小さな絵にして、通ってきたコマのならびへ送る。
 * clear: コマを空にする（鳥が飛びたつとき。紙と、えんぴつの枠だけがのこる）
 */
function retirePanel(clear) {
  const i = S.beatIdx, t = S.thumbs[i], li = steps.children[i];
  if (clear) stage.clear();
  if (!S.rail || i < 0 || S.retired === i || !t || !li) return;
  S.retired = i;
  li.classList.remove('now');
  const done = () => { paintThumb(li.firstElementChild, t); li.classList.add('done'); };
  if (calm.matches || !panel.animate) { done(); return; }
  const f = stage.frame, to = li.getBoundingClientRect(), k = to.width / f.side;
  const ghost = document.createElement('div');
  ghost.className = 'panel-ghost';
  Object.assign(ghost.style, { left: `${f.left}px`, top: `${f.top}px`, width: `${f.side}px`, height: `${f.side}px` });
  paintThumb(ghost, t);
  document.body.append(ghost);
  ghost.animate([
    { transform: 'none', opacity: clear ? 1 : 0.85 },
    { transform: `translate(${to.left - f.left}px, ${to.top - f.top}px) scale(${k})`, opacity: 1 },
  ], { duration: 700, easing: 'cubic-bezier(.5, 0, .3, 1)', fill: 'forwards' }).finished.then(() => { done(); setTimeout(() => ghost.remove(), 300); }, () => ghost.remove());
}

/** 紙の上を飛ぶあいだ、鳥のうしろへ、えんぴつの短い線が流れる */
function wind(heading) {
  $('wind')?.remove();
  if (!heading || calm.matches) return;
  const f = stage.frame, el = document.createElement('div');
  el.id = 'wind';
  el.style.setProperty('--d', heading > 0 ? -1 : 1);
  Object.assign(el.style, { left: `${f.left}px`, top: `${f.top}px`, width: `${f.side}px`, height: `${f.side}px` });
  el.innerHTML = Array.from({ length: 4 }, (_, i) => `<i style="top:${Math.round(R(22, 70))}%;left:${Math.round(R(15, 70))}%;width:${Math.round(R(16, 34))}px;animation-delay:${(-i * 0.28).toFixed(2)}s"></i>`).join('');
  stageEl.append(el);
}

/** 鳥のいるところの絵が暗いとき・夜の色味のときは、鳥をふつうに重ねる（明るい絵の上では、色をすかす） */
function shadeBird(point = S.perch) {
  const lum = stage.lumAt(point);
  stageEl.classList.toggle('dark', lum != null && lum < 165);
}

// ---------- タイトル ----------
let titleDrawn = false;
/** 題字の線を順に書くのは、はじめの1回だけ。2回めからは、文字は出たまま */
function drawTitle() {
  if (titleDrawn) return;
  titleDrawn = true;
  titleCard.classList.add('draw');
  setTimeout(() => titleCard.classList.remove('draw'), 2600);
}

/** arrive: 鳥が画面の外から飛んできて、題字の枝にとまる */
async function showTitle({ arrive = false } = {}) {
  S.phase = 'busy';
  S.epoch++;
  S.rail = null; S.beatIdx = -1; S.history = []; S.recentPlates = []; S.heading = 1; S.hinted = false; S.intro = false;
  titleNudge = null;
  demo(false);
  setHint('');
  clearCaption();
  wind(0);
  resetSteps(0);
  caption.classList.remove('page');
  $('skip-btn').hidden = true;
  fledgling.show(false); S.guest = null;
  twig.classList.add('off');
  if (arrive) bird.show(false);
  bgm.mood('title');
  stage.titleRoom = readGoing() ? TITLE_ROOM : 0;
  setMode('title');
  // タイトルのコマは、夜明けの空。鳥が飛びたつと、このコマが最初の場面に変わる
  await stage.show({ plate: dawnPlate(), tint: 'none', html: titleFx() });
  stageEl.classList.remove('dark');
  veil.classList.remove('on', 'slow');
  titleCard.classList.remove('off');
  drawTitle();
  if (arrive) {
    const { H } = stage.size, bs = birdSize(), to = titlePerch();
    bird.stop(); bird.set(-bs, H * 0.3); bird.show(true);
    bird.setPose('fly'); bird.face(1); bird.tilt(8);
    await bird.moveTo(to.x, to.y, { dur: 1300, arc: 30, easing: ease.out });
  }
  placeTitleBird();
  bird.show(true);
  S.phase = 'title';
  titleHint();
}

/** 題字の「tori」と「ga」のあいだ（ハイフンのところ）。鳥は、ここの短い枝にとまる */
function titlePerch() {
  const t = stage.frame.title, h = t.logoW * (108 / 340);
  return { x: t.left + (t.width - t.logoW) / 2 + t.logoW * (180 / 340), y: t.top + h * (60 / 108) };
}

function placeTitleBird() {
  const f = stage.frame, t = f.title;
  S.perch = titlePerch();
  bird.stop(); bird.setPose('perch'); bird.face(1); bird.tilt(0);
  bird.set(S.perch.x, S.perch.y);
  drawPerch(S.perch, 'hyphen');
  // ヒントは、題字と、その下のひとことの下
  const wide = f.spread && !f.low;
  document.documentElement.style.setProperty('--hint-y', `${Math.round(t.top + t.logoW * (108 / 340) + (wide ? (18 + 26 * f.u) * f.k : 14 + 23 * f.u) + 14)}px`);
}

/** 説明のページのあいだ、鳥は、空のコマのまんなかの枝にいる */
function introPerch() {
  const f = stage.frame;
  return { x: f.left + f.side * 0.5, y: f.top + f.side * 0.6 };
}

/** タイトルの下のひとこと。AIを読みこんでいるあいだは、進みぐあいも出す */
let titleNudge = null; // 飛ばなかったときのひとこと（読みこみの数字が動いても、しばらく出しておく）
function titleHint(nudge) {
  if (S.phase !== 'title') return;
  if (nudge !== undefined) titleNudge = nudge ? { text: nudge, until: performance.now() + 8000 } : null;
  const st = brain.status, loading = st.state === 'loading';
  const said = titleNudge && (!loading || performance.now() < titleNudge.until) ? titleNudge.text : '';
  // はじめのうちは、飛ばし方をことばと見本（上へすべる手）で伝える。マウスの言い方は長いので、入らなければ短く
  const hows = said ? [said] : firstFlight() ? (mouse ? [flyHow(), '押したまま、上へ動かして、はなす'] : [flyHow()]) : [];
  // 読みこみ中は、進みぐあいの行も長い。入らなければ、MB の数字をはぶく
  const progs = loading ? [...new Set([loadText(st), pct(st)])] : [''];
  const tries = [];
  // 物語のとちゅうなら、ヒントの下に「つづきから」。はばたかせると新しい物語になることも、言っておく
  const going = readGoing();
  if (going) {
    const fresh = 'はばたかせると、あたらしい物語へ';
    for (const prog of progs) {
      if (said) tries.push(said);
      else if (loading) tries.push(`AIを準備しています${prog}\n${fresh}`);
    }
    if (!said) tries.push(fresh);
    showResume(going, tries);
    return;
  }
  resumeBtn.hidden = true;
  for (const prog of progs) {
    for (const how of hows) {
      if (!loading) tries.push(`鳥を、はばたかせてください\n${how}`);
      // 「待たずに遊べます。」と飛ばし方が1行に入らないときは、そこで行を分ける（「はなす」だけが下に落ちないように）
      else tries.push(...(said ? [] : [`AIを準備しています${prog}\n待たずに遊べます。${how}`, `AIを準備しています${prog}\n待たずに遊べます。\n${how}`]), `AIを準備しています${prog}\n${how}`);
    }
  }
  const taught = tries.length; // ここまでが、飛ばし方のことばが入った言い方
  // 飛ばし方のことばが入らないほど小さい画面では、ことばをやめる（手の見本が教える）
  for (const prog of progs) tries.push(loading ? `AIを準備しています${prog}\n待たずに、飛ばしても遊べます` : '鳥を、はばたかせてください');
  // 題字の下におさまる、いちばんていねいな言い方をえらぶ（縦長ではコマの上まで、見開きでは画面の下まで）
  const f = stage.frame, limit = f.spread ? f.H - 8 : f.top - 2;
  const fits = (text) => { setHint(text, true); return hint.getBoundingClientRect().bottom <= limit; };
  // 書いたとおりの行で入る（とちゅうで折れない）言い方を、先にさがす。進みぐあいの（ ）のとちゅうで折れるなら、MB の数字をはぶく
  const whole = (text) => new Set([...hint.querySelectorAll('.nb')].map((n) => Math.round(n.getBoundingClientRect().top))).size === text.split('\n').length;
  if (!tries.slice(0, taught).some((text) => fits(text) && whole(text))) tries.some(fits);
  demo(firstFlight() && !overlayOpen());
}

/** タイトルの「つづきから」。ヒントのすぐ下に置く。両方は入らないほど小さい画面では、ヒントのほうをやめる */
function showResume(going, tries) {
  resumeBtn.setAttribute('aria-label', `つづきから（${going.rail.beats.length}つの場面の、${going.idx + 1}つめ）`);
  resumeBtn.hidden = false;
  demo(false);
  const f = stage.frame, limit = f.spread ? f.H - 4 : f.top - 16, h = resumeBtn.offsetHeight;
  const top = parseFloat(document.documentElement.style.getPropertyValue('--hint-y')) || 0;
  const place = (y) => { resumeBtn.style.top = `${Math.round(y)}px`; };
  // 1行に入らないときは、字の間をつめる。それでも入らなければ、2行にする
  for (const text of [...tries, 'はばたかせると、\nあたらしい物語へ']) {
    for (const snug of [false, true]) {
      setHint(text, true);
      if (snug) { hint.classList.add('snug'); balance(hint); }
      const lines = new Set([...hint.querySelectorAll('.nb')].map((n) => Math.round(n.getBoundingClientRect().top))).size;
      // 縦長の画面では、ヒントとひとつの文に読めないよう、少しはなす（そのぶん、コマは下げてある: TITLE_ROOM）
      const y = hint.getBoundingClientRect().bottom + (f.spread ? 0 : 5);
      if (lines === text.split('\n').length && y + h <= limit) { place(y); return; }
    }
  }
  setHint('');
  place(Math.min(top, limit - h));
}

// ---------- はじめての人へ: 説明のページ → 短いお話 ----------
const pagesFor = (ai) => [
  ['これは、鳥をはばたかせるだけの、', '小さなゲームです。'],
  ['鳥は、何も知りません。', 'ただ飛び、鳴き、とどまるだけ。'],
  ['けれど、鳥がそこにいたことが、', 'だれかの何かを、動かしてしまう。'],
  ['どの物語に入るかは、', '最初のはばたきで決まります。'],
  ai ? ['語りなおすのは、あなたの端末の中のAI。', '鳥の動きに合わせて、ことばが変わります。'] : ['飛ぶか、鳴くか、とどまるか。', 'それで、語りが変わります。'],
  ['行きつく先は同じでも、', 'そこへの道は、飛ばすたびにちがいます。'],
  ai ? ['AIの準備ができるまで、', '小さなお話をひとつ、どうぞ。'] : ['まずは、小さなお話をひとつ。'],
];

async function runIntro(ai) {
  S.phase = 'busy';
  let skipped = false;
  const skipBtn = $('skip-btn');
  skipBtn.innerHTML = '<span><span class="wide">説明を</span>とばす</span>'; // せまい画面では「とばす」だけ（右上のボタンに重ならないように）
  skipBtn.setAttribute('aria-label', '説明をとばす');
  skipBtn.hidden = false;
  skipBtn.onclick = () => { skipped = true; api.onStageTap(); };
  resetSteps(0);
  if (stage.cur < 0) await stage.show({ plate: dawnPlate(), tint: 'none', html: titleFx() });
  placeTitleBird();
  bird.show(true);
  titleCard.classList.remove('off');
  drawTitle();
  S.phase = 'await-tap';
  await Promise.race([nextTap(), wait(2600)]);
  // 題字が消えて、コマが物語の場所へ。鳥は、空のコマの枝へうつる
  titleCard.classList.add('off');
  twig.classList.add('off');
  setMode('game');
  S.intro = true;
  S.phase = 'busy';
  bird.setPose('fly'); bird.tilt(-6);
  S.perch = introPerch();
  await bird.moveTo(S.perch.x, S.perch.y, { dur: 1000, arc: 26, easing: ease.out });
  if (S.intro) { S.perch = introPerch(); bird.set(S.perch.x, S.perch.y); bird.setPose('perch'); bird.tilt(0); drawPerch(S.perch, 'twig'); }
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
  skipBtn.innerHTML = '<span><span class="wide">練習を</span>とばす</span>';
  skipBtn.setAttribute('aria-label', '練習をとばす');
  skipBtn.hidden = false;
  skipBtn.onclick = () => {
    if (!S.rail || !S.rail.prologue || S.phase === 'busy') return;
    store.set('toriga.intro', true);
    S.epoch++;
    tapWaiter = null;
    if (skipWait) skipWait();
    showTitle();
  };
  S.rail = PROLOGUE; S.beatIdx = -1; S.history = []; S.recentPlates = []; S.intro = false;
  setMode('game');
  resetSteps(PROLOGUE.beats.length);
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
  const { W, H } = stage.size, far = Math.max(W, H) * 0.8, bs = birdSize();
  twig.classList.add('off');
  clearCaption();
  bird.setPose('fly'); bird.face(sig.heading); bird.tilt(clamp(sig.uy * 34, -34, 34));
  drawTrail(bird.x, bird.y - bs * 0.3, bird.x + sig.ux * far * 0.5, bird.y - bs * 0.3 + sig.uy * far * 0.5);
  bgm.flap(sig.power);
  retirePanel(true);
  await bird.moveTo(bird.x + sig.ux * far, bird.y + sig.uy * far, { dur: 700, easing: ease.in });
  // 最後のひとことは、読みおわるまで待つ（ふれると先へ）
  S.phase = 'narrating';
  await say(['鳥は、飛んだ。', 'ここから先は、あなたがはばたかせる物語。'], { hold: 2200 });
  S.phase = 'await-tap';
  await Promise.race([nextTap(), wait(3400)]);
  tapWaiter = null;
  await showTitle({ arrive: true });
}

// ---------- 場面をつくる材料 ----------
function makeCtx(idx, action) {
  const f = stage.fit('game'), bs = f.bs;
  // 強くはばたかせるほど引いた絵に、そっとはばたかせるほど寄った絵になる
  const power = action.sig ? action.sig.power : 0.5;
  const zoom = clamp(1.1 - power * 0.1 + R(-0.02, 0.02), 1, 1.12);
  const cands = platesFor(S.rail.id, idx).map((plate) => {
    const view = stage.layout(plate, zoom, f);
    const perch = stage.perchPoint(view, bs);
    // 位置は、コマの中の %（重ね層は、コマにぴったり重なる）
    return { plate, zoom, subject: view.subject, bird: { x: ((perch.x - f.left) / f.side) * 100, y: ((perch.y - bs * 0.3 - f.top) / f.side) * 100 } };
  });
  return { rail: S.rail, beatIdx: idx, action, cands, history: S.history, recentPlates: S.recentPlates };
}

// ---------- つづきから ----------
// 場面に入るたびに、その場面と、それまでの道のりを、この端末の中に書いておく（toriga.going）。
// 開きなおしたら、タイトルの「つづきから」で、同じ場面を、同じ絵・同じ語りで、はじめから見せる。
// 練習のお話は書かない。結末まで行ったら消す。
const GOING = 'toriga.going', GOING_V = 1;
const KEEP_NOTE = 'いまなら、開きなおすと、前の物語のつづきにもどれます。';
const TITLE_ROOM = 28; // 「つづきから」のあるタイトルで、コマを下げる幅

/** 場面に入ったところで書く。before: 場面に入る前の、鳥のようす */
function saveGoing(idx, scene, action, before) {
  // 前の物語の続きは、新しい物語の2つめの場面に入るまで、とっておく（うっかりはばたかせても、もどれるように）
  if (S.rail.prologue || (idx === 0 && S.keepOld)) return;
  const { note, ...kept } = scene; // お知らせ（AIが止まった、など）は、そのときだけのもの
  store.set(GOING, {
    v: GOING_V, rail: S.rail.id, idx, action, scene: kept, heading: S.heading, ...before,
    history: S.history.slice(0, idx), plates: S.recentPlates.slice(0, idx), thumbs: S.thumbs.slice(0, idx),
  });
}

/** 書いてある続き。読めないもの・いまの物語に合わないものは、なかったことにする */
function readGoing() {
  const g = store.get(GOING, null);
  if (!g) return null;
  const rail = g.v === GOING_V && railById(g.rail);
  const ok = rail && Number.isInteger(g.idx) && rail.beats[g.idx] && typeof g.action?.kind === 'string'
    && Array.isArray(g.scene?.lines) && g.scene.lines.length > 0 && Array.isArray(g.scene.fx)
    && [g.history, g.plates, g.thumbs].every((a) => Array.isArray(a) && a.length === g.idx);
  if (!ok) { store.drop(GOING); return null; }
  return { ...g, rail };
}

const resumeBtn = $('resume-btn');
resumeBtn.addEventListener('click', resumeStory);
async function resumeStory() {
  if (S.phase !== 'title') return;
  const g = readGoing();
  resumeBtn.hidden = true;
  if (!g) { titleHint(); return; }
  S.phase = 'busy';
  titleNudge = null;
  setHint('');
  demo(false);
  // ここまでの道のりを、もとにもどす
  resetSteps(g.rail.beats.length);
  S.keepOld = false;
  if (linkedRail() === g.rail) usedLink(); // 同じリンクから開きなおして、つづきを見たとき
  S.rail = g.rail; S.beatIdx = g.idx - 1; S.retired = g.idx - 1;
  S.history = [...g.history]; S.recentPlates = [...g.plates]; S.thumbs = [...g.thumbs];
  S.thumbs.forEach((t, i) => { if (t) { paintThumb(steps.children[i].firstElementChild, t); steps.children[i].classList.add('done'); } });
  bgm.mood(bgmFor(g.rail.id, g.idx));
  // 題字の枝から飛びたって、もとの場面へ。鳥がもういない場面なら、鳥はそのまま飛びさる
  const away = !!g.wasGone || (g.action.kind === 'any' && !g.birdHere);
  await flight(fixedSig(g.heading < 0 ? 'left' : 'right'), true, null, { line: '物語は、つづいている。', away });
  S.heading = g.heading; S.birdHere = !!g.birdHere;
  await enterScene(g.idx, g.scene, makeCtx(g.idx, g.action), g.action, !!g.wasGone);
}

// ---------- 行動 → 次の場面 ----------
const linkedRail = () => railById(new URLSearchParams(location.search).get('rail'));
/** リンクで指定された物語に入ったら、URL から消す */
function usedLink() {
  const query = new URLSearchParams(location.search);
  if (!query.has('rail') || query.has('debug')) return;
  query.delete('rail');
  history.replaceState(history.state, '', location.pathname + (query.size ? `?${query}` : '') + location.hash);
}
async function startRail(sig) {
  S.keepOld = !!readGoing();
  resumeBtn.hidden = true;
  if (brain.status.state === 'loading') showToast('AIはまだ準備中です。この物語は、用意された語りではじめます。');
  const recent = store.get('toriga.recent', []);
  // ?rail=mado のように URL で指定すると、そのレールに入る。人にわたすリンクにも使うので、効くのは1回だけ
  // （つぎにはばたかせたときは、いつものように別の物語へ）。?debug のときは、確かめやすいように毎回
  S.rail = linkedRail() || pickRail(sig, recent);
  usedLink();
  store.set('toriga.recent', [S.rail.id, ...recent.filter((id) => id !== S.rail.id)].slice(0, RAILS.length));
  S.beatIdx = -1;
  bgm.mood(bgmFor(S.rail.id, 0));
  resetSteps(S.rail.beats.length);
  await advance({ kind: 'fly', sig }, true);
}

async function advance(action, first = false) {
  S.phase = 'busy';
  dropToast(KEEP_NOTE); // つぎの場面に入ると、前の物語にはもうもどれない
  setHint('');
  const idx = S.beatIdx + 1;
  // タイトルから飛びたつときは、鳥が題字を出るまで、コマをタイトルの場所に置いたままにする
  const ctx = action.kind === 'fly' && stage.mode === 'title' ? null : makeCtx(idx, action);
  const ctxP = ctx ? null : new Promise((resolve) => { advance.ctxReady = () => resolve(makeCtx(idx, action)); });
  const sceneOf = (c) => (S.rail.prologue ? Promise.resolve(seedScene(c)) : brain.scene(c));
  // 短いお話はAIを使わない。本編は、いまの頭脳（AI か たね）にまかせる
  const scenePromise = ctx ? sceneOf(ctx) : ctxP.then(sceneOf);
  const waiting = brain.usesAI && !S.rail.prologue;
  const wasGone = !first && beat() && beat().bird === 'gone';

  if (action.kind === 'fly') {
    await flight(action.sig, first, scenePromise);
  } else if (action.kind === 'sing') {
    bird.setPose('sing'); chirp();
    setTimeout(ripple, 450);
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
  await enterScene(idx, scene, ctx || (await ctxP), action, wasGone);
}

/** line: 飛んでいるあいだのひとこと（なければ、飛び方から） / away: 鳥は飛びさって、もどってこない */
async function flight(sig, first, scenePromise, { line = flightLine(sig, first), away = false } = {}) {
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
  bgm.flap(sig.power);
  // 鳥は、コマのふちをこえて、紙の余白へ出る。前の絵は紙にとけて、通ってきたコマのならびへ入る
  retirePanel(true);
  await bird.moveTo(bird.x + sig.ux * far, bird.y + sig.uy * far, { dur: 480 + (1 - sig.power) * 380, easing: ease.in });

  // タイトルからなら、ここでコマが物語の場所へすべる
  setMode('game');
  if (advance.ctxReady) { advance.ctxReady(); advance.ctxReady = null; }
  // 紙の上を飛ぶ（空の絵は、はさまない）。ここで、次の場面ができるのを待つ
  const f = stage.frame;
  stageEl.classList.remove('dark');
  bird.set(sig.heading > 0 ? -bs : W + bs, f.top + f.side * (sig.dir === 'up' ? 0.66 : sig.dir === 'down' ? 0.3 : 0.48));
  bird.tilt(0);
  if (away) bird.show(false);
  else { bird.hover(f.left + f.side * 0.5, f.top + f.side * 0.46); wind(sig.heading); }
  if (line) say([line], { hold: 0 });
  await Promise.all([wait(first ? 1900 : 1400), scenePromise]);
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
    // 鳥は、コマのふちをこえて、紙の上へ出ていく。枝（線）は、そのあと消える
    const dir = S.heading < 0 ? -1 : 1;
    bird.face(dir); bird.tilt(-16);
    await bird.moveTo(dir > 0 ? W + bs * 1.5 : -bs * 1.5, Math.min(bird.y, H * 0.42) - H * 0.26, { dur: 1400, easing: ease.in });
    twig.classList.add('off');
  }
  bird.show(false);
  bird.tilt(0);
}

async function enterScene(idx, scene, ctx, action, wasGone) {
  const ep = S.epoch;
  const b = S.rail.beats[idx], bs = birdSize();
  const before = { birdHere: S.birdHere, wasGone: !!wasGone };
  const cand = ctx.cands.find((c) => c.plate.id === scene.plateId) || ctx.cands[0];
  const p = { sx: cand.subject.x, sy: cand.subject.y, bx: cand.bird.x, by: cand.bird.y, bs: (bs / stage.frame.side) * 100, heading: S.heading };
  // 部屋の中の絵に、雨や雪は降らせない
  const fx = scene.fx || b.fx;
  const html = renderFx(cand.plate.indoor ? [...new Set(fx.map((k) => (k === 'rain' || k === 'snow' ? 'dust' : k)))] : fx, p, b.flock);

  bgm.mood(bgmFor(S.rail.id, idx));
  clearCaption();
  twig.classList.add('off');
  // 飛んできたときは、鳥の入ってくる側のふちから。その場で場面が変わるときは、鳥のいるところから、絵の具がひろがる
  const f = stage.frame;
  const from = action.kind === 'fly' ? { x: S.heading > 0 ? 0 : 100, y: 48 }
    : S.birdHere ? { x: clamp(((bird.x - f.left) / f.side) * 100, 0, 100), y: clamp(((bird.y - bs * 0.3 - f.top) / f.side) * 100, 0, 100) }
    : { x: 50, y: 50 };
  retirePanel(false);
  wind(0);
  const view = await stage.show({ plate: cand.plate, tint: scene.tint, zoom: cand.zoom, html, from });
  veil.classList.remove('on');
  S.beatIdx = idx;
  S.thumbs[idx] = stage.thumb();
  [...steps.children].forEach((li, i) => li.classList.toggle('now', i === idx));
  S.history.push({ title: scene.title, lines: scene.lines, memo: scene.memo, action: action.kind });
  S.recentPlates.push(cand.plate.id);
  saveGoing(idx, { ...scene, plateId: cand.plate.id }, action, before);
  S.perch = stage.perchPoint(view, bs);
  S.subject = view.toScreen(view.plate.subject);
  shadeBird();

  // この場面で鳥がいなくなるなら、いつ・どこへ（at = -1 は、はじめからいない）
  const exit = b.exit ? (b.exit[action.kind] || b.exit.any || null) : b.bird === 'gone' ? { at: -1, to: 'subject' } : null;
  // 前の場面で鳥がもう飛びさっていて、この場面でもいなくなるなら、もどってこない
  const absent = action.kind === 'any' && !wasGone && !S.birdHere && !!exit;
  const lands = (!exit || exit.at >= 0) && !absent;
  // 部屋の中の絵では、電線ではなく、窓の外からのびる枝に
  const want = b.perch || S.rail.perch;
  const perchKind = cand.plate.indoor && want === 'wire' ? 'twig' : want;
  let fledged = null;
  if (lands) {
    bird.show(true);
    if (action.kind !== 'fly') { bird.setPose('fly'); bird.tilt(-8); }
    bgm.flap(0.15, 2);
    await bird.moveTo(S.perch.x, S.perch.y, { dur: action.kind === 'fly' ? 1300 : 900, arc: action.kind === 'fly' ? 24 : 38, easing: ease.out });
    bird.setPose('perch'); bird.tilt(0);
    drawPerch(S.perch, perchKind);
    S.birdHere = true;
    if (b.extra === 'fledgling') fledged = landFledgling();
  } else if (!wasGone) {
    if (!absent) await leave(exit.to);
  }

  if (scene.note) showToast(scene.note);
  else if (idx === 0 && S.keepOld && !S.rail.prologue) showToast(KEEP_NOTE, 7000);
  veil.classList.remove('slow');

  // つぎの場面の下絵を、先に読みこんでおく
  if (idx + 1 < S.rail.beats.length) {
    platesFor(S.rail.id, idx + 1).forEach((pl) => preload(pl.id));
    bgm.ahead(bgmFor(S.rail.id, idx + 1));
  }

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
      if (i === last) bgm.mood(bgmFor(S.rail.id, idx, true)); // 機械が止まるところで、曲もやむ
      if (fledged && i === last) fledged.then(() => { if (ep === S.epoch) flyOffFledgling(); });
    },
  });
  if (!told) return;
  if (going) await going;
  if (ep !== S.epoch) return;

  if (S.rail.prologue) {
    S.phase = 'ready';
    guideHint(b);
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
    if (!S.hinted || firstFlight()) {
      movesHint();
      S.hinted = true;
    }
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
  store.drop(GOING);
  setHint('');
  const count = store.get('toriga.count', 0) + 1;
  store.set('toriga.count', count);
  $('ending-count').textContent = `${count}羽めの鳥`;
  $('ending-title').textContent = S.rail.name;
  // 通ってきたコマを、左から右へならべ、鳥の飛んだ道でつなぐ
  const chain = $('chain');
  chain.innerHTML = '';
  S.history.forEach((h, i) => {
    const li = document.createElement('li'), pic = document.createElement('i'), name = document.createElement('span');
    if (S.thumbs[i]) paintThumb(pic, S.thumbs[i]);
    setPhrases(name, h.title); // 名前は、ことばの切れめで折る
    // 「〜の」のあとと、ひらがなで書く名詞（「落ちていた｜ことば」）の前でも折れる
    for (const nb of name.querySelectorAll('.nb')) nb.textContent = nb.textContent.replace(/の(?!の)(?=.)/g, 'の\u200b').replace(/(?<=[^\u200b]{3})(?=ことば|子ども|かけら|すずめ)/g, '\u200b');
    li.append(pic, name);
    li.style.setProperty('--i', i);
    chain.append(li);
  });
  $('ending').style.setProperty('--n', S.history.length);
  steps.classList.remove('on');
  requestAnimationFrame(() => {
    // それでもコマの幅を大きくこえる名前は、重ねずに、字のあいだで折る
    for (const name of chain.querySelectorAll('li > span')) name.classList.toggle('brk', name.scrollWidth > name.clientWidth + 16);
    drawChainPath();
  });
  setPhrases($('ending-deed'), S.rail.deed);
  setPhrases($('ending-echo'), S.rail.echo || 'それでも、何かが動いた。');
  clearCaption();
  $('ending').classList.remove('quick');
  $('ending').hidden = false;
}

/** 結末の、鳥の飛んだ道: コマの上のふちを、弓なりにわたっていく */
function drawChainPath(still = false) {
  const pics = [...$('chain').querySelectorAll('li > i')], box = $('chain-wrap').getBoundingClientRect();
  if (pics.length < 2) { $('chain-path').innerHTML = ''; return; }
  const pts = pics.map((el, i) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2 - box.left, y: r.top - box.top + r.height * (i % 2 ? 0.34 : 0.26) }; });
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    d += ` Q ${((a.x + b.x) / 2).toFixed(1)} ${(Math.min(a.y, b.y) - (b.x - a.x) * 0.22).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }
  $('chain-path').innerHTML = `<path pathLength="1"${still ? ' class="still"' : ''} d="${d}"/>`;
}

// 結末のカードは、ふれると残りがすぐ出る
$('ending').addEventListener('click', (e) => { if (!e.target.closest('button')) $('ending').classList.add('quick'); });

$('again-btn').addEventListener('click', () => {
  $('ending').hidden = true;
  showTitle();
});

// キーボードでも、はじめのひと押しで残りがすぐ出る。まだ見えないボタンは押させない
addEventListener('keydown', (e) => {
  if (S.phase !== 'ending' || $('ending').hidden || !['Tab', 'Enter', ' '].includes(e.key) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (getComputedStyle($('again-btn')).visibility === 'visible') return;
  e.preventDefault();
  if (!e.repeat) $('ending').classList.add('quick');
}, true);

// だれかに教える: スマホでは端末の「共有」を開き、それ以外では、ことばとリンクを写す（こちらから送るものはない）。
// 結末の中身は書かない。わたすのは、物語の名前と、入口のリンクだけ
const tellBtn = $('tell-btn'), TELL = tellBtn.textContent;
let tellTimer = 0;
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 下の、古いやりかたで */ }
  const box = document.createElement('textarea');
  box.value = text; box.readOnly = true; box.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px';
  $('ending').append(box); box.select(); // カードの外は inert なので、中に置く
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* 写せない */ }
  box.remove(); tellBtn.focus({ preventScroll: true });
  return ok;
}
tellBtn.addEventListener('click', async () => {
  const url = new URL('./', document.querySelector('link[rel="canonical"]').href).href;
  const text = `「${S.rail.name}」\n${$('ending-count').textContent}が、飛びました。\n鳥は、何も知らない。\n\ntori-ga`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const ok = await copyText(`${text}\n${url}`);
  // どれも8字なので、となりのボタンは動かない
  tellBtn.textContent = ok ? 'リンクを、写した' : '写せませんでした';
  clearTimeout(tellTimer);
  tellTimer = setTimeout(() => { tellBtn.textContent = TELL; }, 2600);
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
  onGrab() { bird.stop(); bird.setPose('held'); setHint(''); demo(false); if (mouse) stageEl.style.cursor = 'grabbing'; },
  onHover(on) { stageEl.style.cursor = on ? 'grab' : ''; },
  // 長押しのあいだ、鳥の足もとから朱のにじみがひろがる。ひろがりきると「とどまる」
  onHold(on) {
    ring.classList.remove('done');
    ring.style.setProperty('--ring-ms', `${STAY_MS - HOLD_MS}ms`);
    ring.style.left = `${bird.x}px`; ring.style.top = `${bird.y}px`;
    ring.classList.toggle('on', on);
  },
  onDrag(off) {
    if (bird.pose !== 'flutter') bird.setPose('flutter');
    bird.set(S.perch.x + off.x, S.perch.y + off.y);
    bird.tilt(clamp(off.x * 0.12, -16, 16));
    if (Math.abs(off.x) > 6) bird.face(off.x);
    // 糸は、鳥についてくる（その場にのこると、切れたように見える）
    if (S.perchKind === 'thread') twig.querySelector('.wire')?.setAttribute('d', threadPath(bird.x, bird.y));
  },
  onRelease(r) {
    stageEl.style.cursor = '';
    ring.classList.remove('on');
    // 鳥がもう動きだしている（語りのとちゅう）: おくれて届いた操作は、受けつけない
    if (S.phase !== 'title' && !(S.phase === 'ready' && S.birdHere)) return;
    if (r.kind === 'stay') { ring.classList.add('done'); setTimeout(() => ring.classList.remove('done'), 500); }
    const title = S.phase === 'title';
    // 短いお話の最後の場面は、はばたかせたときだけ先へ進む（巣から飛びたつ）
    const leaving = !title && S.rail.prologue && S.beatIdx === S.rail.beats.length - 1;
    const here = title || leaving;
    if (r.kind === 'fly') { title ? startRail(r.sig) : leaving ? finishPrologue(r.sig) : advance(r); return; }
    if (!here && (r.kind === 'sing' || r.kind === 'stay')) { settle(false); advance(r); return; }
    if (r.kind === 'sing') {
      const phase = S.phase;
      bird.setPose('sing'); chirp();
      setTimeout(() => { if (S.phase === phase) { bird.setPose('perch'); if (title) titleHint(); else { guideHint(beat()); demo(true); } } }, 900);
      return;
    }
    settle(true);
    // 動かし方が足りずに飛ばなかったときは、足りなかったことを言う
    const weak = r.kind === 'weak';
    if (title) titleHint(weak ? weakHow() : '');
    else if (r.early && !leaving) setHint('もう少し。にじみがひろがりきるまで、押しつづける', false, true);
    // 物語の場面で、にじみが出たあとに少し動いてはなした: どちらのつもりでも合うように、両方を言う
    else if (weak && r.held && !S.rail.prologue) setHint(eitherHow(), false, true);
    else if (S.rail.prologue) { guideHint(beat(), weak && leaving ? weakHow() : hintOf(beat())); if (leaving) demo(true); }
    else if (r.early || weak) setHint(r.early ? 'もう少し。にじみがひろがりきるまで、押しつづける' : weakHow());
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
  followThread(animate ? 300 : 0);
}

const flick = attachFlick(stageEl, api);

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
  // マウスで鳥を押しているとちゅうなら、その押しは取り消す（1つの場面で、2回受けつけない）
  if (dir) { e.preventDefault(); flick.cancel(); api.onGrab(); api.onRelease({ kind: 'fly', sig: fixedSig(dir) }); }
  else if (enter) { e.preventDefault(); flick.cancel(); api.onRelease({ kind: 'sing' }); }
  else if (e.key === 's' || e.key === 'S') { flick.cancel(); api.onRelease({ kind: 'stay' }); }
});

/**
 * 画面の向き・大きさが変わったら、鳥・枝（空いた枝も）・もう一羽を、新しい画面でのとまる場所へ置きなおす。
 * 鳥が飛んでいるさいちゅうは、行き先が古い画面のものなので、飛びおわるのを待ってから置く。
 */
let resizeTimer = 0;
function refit() {
  const view = stage.relayout();
  rebalance(); // 語りの段の場所が決まってから、もういちど（かくれていた行も、入るなら出す）
  wind(0);
  if (!$('ending').hidden) drawChainPath(true);
  if (S.phase === 'title' && stage.frame.title) { placeTitleBird(); titleHint(); return; }
  if (bird.moving || fledgling.moving) { clearTimeout(resizeTimer); resizeTimer = setTimeout(refit, 200); return; }
  // 説明のページ: 空のコマのまんなかの枝へ
  if (S.intro) { S.perch = introPerch(); bird.set(S.perch.x, S.perch.y); drawPerch(S.perch, 'twig'); return; }
  // はじめの題字（説明のページの前）
  if (!beat()) { if (stage.mode === 'title' && !titleCard.classList.contains('off')) placeTitleBird(); return; }
  if (!view) return;
  S.perch = stage.perchPoint(view, birdSize());
  S.subject = view.toScreen(view.plate.subject);
  if (twig.innerHTML && !twig.classList.contains('off')) drawPerch(S.perch, S.perchKind);
  if (S.birdHere && bird.visible) bird.set(S.perch.x, S.perch.y);
  if (S.guest && fledgling.visible) fledgling.set(S.perch.x + S.guest.dx * birdSize(), S.perch.y + S.guest.dy);
  if (demoEl.classList.contains('on')) demo(true);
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

// ---------- 音 ----------
const soundBtn = $('sound-btn');
function paintSound() {
  soundBtn.classList.toggle('on', bgm.on);
  soundBtn.setAttribute('aria-pressed', bgm.on);
  $('welcome-sound-text').textContent = bgm.on ? '音が出ます。' : '音は、出ません。';
  $('welcome-sound').textContent = bgm.on ? '音を消しておく' : '音を出す';
}
function toggleSound() {
  bgm.setOn(!bgm.on);
  store.set('toriga.sound', bgm.on);
  paintSound();
}
$('welcome-sound').addEventListener('click', toggleSound); // 「はじめに」で、鳴りはじめる前に
soundBtn.addEventListener('click', () => {
  toggleSound();
  if (!byKeyboard) soundBtn.blur(); // つぎの Enter・スペースは、鳥へ
});
paintSound();
// 曲は、はじめての操作から鳴りはじめる（ページを開いただけでは鳴らない）。電話などで止まったあとも、つぎの操作でもどる
for (const type of ['pointerup', 'click', 'keydown']) {
  // キーは、ゲームを動かすものだけ（「音」のボタンをえらびに行く Tab などでは、鳴らさない）
  addEventListener(type, (e) => { if (type === 'keydown' && !/^(Enter| |Arrow.+|s)$/i.test(e.key)) return; if (!e.target.closest?.('#sound-btn, #welcome-sound') && bgm.ac?.state !== 'running') bgm.unlock(); }, true);
}

// ---------- AIの読みこみと設定 ----------
const pct = (st) => (st.progress > 0 && st.progress < 1 ? ` ${Math.round(st.progress * 100)}%` : '');
function loadText(st) {
  if (st.phase === 'download') return st.totalMB ? `${pct(st)}（${st.loadedMB} / ${st.totalMB}MB）` : pct(st);
  return '';
}

let wasLoading = false;
brain.onStatus = (st) => {
  const loading = st.state === 'loading';
  // 右上は「語り」の文字と、小さな点（AIなしは輪郭だけ、AIありは塗る）。読みこみ中は、進みぐあいを数字でも
  $('ai-chip-text').innerHTML = loading ? `語り<span class="pct">${pct(st)}</span>` : '語り';
  $('ai-chip').setAttribute('aria-label', `語りの設定（いまは、${loading ? 'AIを準備中' : brain.label}）`);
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
    return `<label class="mode${ok ? '' : ' off'}"><input type="radio" name="model" value="${m.key}"${ok ? '' : ' disabled'}${m.key === current ? ' checked' : ''}><span><b>${m.label}<i>${m.size}</i>${m.key === cap.best ? '<em>（おすすめ）</em>' : ''}</b><small>${why}${more}</small></span></label>`;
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
    ? 'このブラウザには、内蔵AIも WebGPU もないので、AIを動かせません。用意された語りで遊べます。'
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
if (new URLSearchParams(location.search).has('debug')) window.toriga = { S, brain, bgm, stage, bird, drawPerch, shadeBird, fitLines };
/** 確かめるとき用: その場面の文をぜんぶ並べて、字の大きさ（c1 / c2）と、かくれた行の数を返す */
function fitLines(lines) {
  caption.innerHTML = '';
  capLines = lines;
  sizeCaption();
  for (const t of lines) { const p = document.createElement('p'); p.className = 'in'; setPhrases(p, t); caption.append(p); balance(p); }
  caption.classList.add('on');
  fitCaption();
  return { size: ['c2', 'c1'].find((c) => caption.classList.contains(c)) || '', gone: caption.querySelectorAll('.gone').length };
}

// カードの説明文も、ことばのまとまりで折り返すようにする
for (const el of document.querySelectorAll('.card .lead, .card .fine:not(.sound-line), .card .moves span')) phraseify(el);
setPointerKind(mouse);

async function boot() {
  const saved = store.get('toriga.model', null);
  // はじめての人には、まず、紙の上にじかに「はじめに」を出して、AIを使うかをたずねる。
  // 題字と空の絵は、えらんだあとで出す（題字が書かれているさいちゅうにカードがかぶさると、字と字が重なって読みにくい）
  let ai = false;
  const dawn = dawnPlate();
  if (saved === null) {
    document.body.classList.replace('boot', 'asking');
    preload(dawn.id); // カードを読んでいるあいだに、空の絵を取りよせておく
    ai = await showWelcome();
  }
  // 題字と鳥と、夜明けの空のコマを出す
  if (readGoing()) { stage.titleRoom = TITLE_ROOM; stage.fit(); }
  await stage.show({ plate: dawn, tint: 'none', html: titleFx() });
  placeTitleBird();
  document.body.classList.remove('boot', 'asking'); // 置き場所が決まるまで、題字も枠も見せない
  drawTitle();
  if (saved === null) { runIntro(ai); return; }
  if (saved !== 'seed') brain.load(saved); // 保存ずみのモデルを、うしろで読みこむ
  if (store.get('toriga.intro', false)) showTitle();
  else runIntro(saved !== 'seed');
}
boot();
