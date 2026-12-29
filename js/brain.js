// 頭脳: 場面ごとの「語り」と「絵のえらび方」を決める。3つを同じ窓口で扱う。
//   seed    … たねモード。AIなし。rails.js の語りと seeds.js の部品を組みあわせる
//   builtin … ブラウザ内蔵AI（Chrome などの Prompt API）。ダウンロード不要
//   webllm  … WebLLM（WebGPU）。モデルをダウンロードして、この端末の中で動かす
// AIの仕事は「語りなおし」と「場面の空気えらび」。たねの語りを下書きにして、鳥の行動と飛び方に
// 合わせて言いかえてもらう。1文ずつ検査して、崩れた文は下書きに戻すので、物語の筋は必ず保たれる。
// どれも端末の中だけで動く。物語の内容は、どこにも送信しない。
// AIがうまく返せなかった場面は、その場面だけたねモードで続ける（物語は止めない）。
import { seedScene, FX } from './seeds.js';
import { TINTS, plateById } from './plates.js';
import { sigWords } from './flick.js';

const WEBLLM_URL = 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm';
const PARALLEL = 10; // モデルのダウンロード並列数
const TIMEOUT_MS = 40000; // 1場面の生成にかけてよい時間
const FIRST_MS = 20000; // 最初の1文字が、これだけ待っても来なければ「止まった」とみなす
const INIT_MS = 180000; // ダウンロードのあと、モデルを GPU にのせるのにかけてよい時間
const MAX_RECOVER = 2; // 止まったAIを、裏で立て直す回数の上限
const LANGS = { expectedInputs: [{ type: 'text', languages: ['ja'] }], expectedOutputs: [{ type: 'text', languages: ['ja'] }] };
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms) => Promise.race([p, delay(ms)]);
/** 時間内に終わらなければ、エラーにする */
const orFail = (p, ms, msg) => Promise.race([p, delay(ms).then(() => { throw new Error(msg); })]);
const stall = (msg) => Object.assign(new Error(msg), { stall: true });

// WebGPU のデバイスが失われたこと（GPUを他のアプリに取られた、メモリが足りない、など）を知る。
// WebLLM はこれを外へ知らせないので、デバイスが作られるところに立ち会って、自分で見張る。
let onDeviceLost = null;
function watchDevices() {
  const proto = self.GPUAdapter?.prototype;
  if (!proto || proto.torigaWatched) return;
  const requestDevice = proto.requestDevice;
  proto.requestDevice = async function (...args) {
    const device = await requestDevice.apply(this, args);
    device.lost.then((info) => { if (info.reason !== 'destroyed') onDeviceLost?.(device, info); });
    return device;
  };
  proto.torigaWatched = true;
}

// WebLLM の標準リストにない、日本語特化の小型モデル（Sakana AI / Apache-2.0）
const TINY_SWALLOW = 'TinySwallow-1.5B-Instruct-q4f32_1-MLC';
const CUSTOM_MODELS = [
  { model: 'https://huggingface.co/SakanaAI/TinySwallow-1.5B-Instruct-q4f32_1-MLC', model_id: TINY_SWALLOW, libOf: 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC', low_resource_required: true, vram_required_MB: 1888.97, overrides: { context_window_size: 4096 } },
];

// f16: shader-f16 対応GPU向け / f32: 非対応GPU向けの代替
export const MODELS = [
  { key: 'seed', kind: 'seed', label: 'AIなし', size: 'すぐ遊べる', note: '用意された語りで遊びます。待ち時間はありません。' },
  { key: 'builtin', kind: 'builtin', label: 'ブラウザ内蔵AI', size: 'ダウンロード不要', note: 'ブラウザに入っているAIが、場面ごとに語りなおします。' },
  { key: 'light', kind: 'webllm', label: 'AI・かるい', size: '約600MB', note: 'スマホ向け。たまに、ことばが崩れます。', f16: 'gemma3-1b-it-q4f16_1-MLC', f32: TINY_SWALLOW },
  { key: 'standard', kind: 'webllm', label: 'AI・ふつう', size: '約870MB', note: '日本語が自然です。', f16: TINY_SWALLOW, f32: TINY_SWALLOW },
  { key: 'rich', kind: 'webllm', label: 'AI・しっかり', size: '約1.5GB', note: 'ことばが、いちばん崩れにくい。そのぶん、語りに時間がかかります。', f16: 'gemma-2-2b-jpn-it-q4f16_1-MLC', f32: 'gemma-2-2b-jpn-it-q4f32_1-MLC' },
];
export const modelByKey = (key) => MODELS.find((m) => m.key === key);

// 空気は、コードが選ぶ（はばたかせた向きと、くじ）。AIは、その空気が伝わるように1文を語りなおす
const WEATHER = {
  はれ: { fx: ['light', 'dust'], hints: ['日ざし', 'あかるい光'] },
  きり: { fx: ['mist'], tint: 'pale', hints: ['霧', '白いもや'] },
  あめ: { fx: ['rain'], tint: 'cool', hints: ['雨', '雨の音'] },
  ゆき: { fx: ['snow'], tint: 'pale', hints: ['雪', '白い息'] },
  ゆうぐれ: { fx: ['light'], tint: 'dusk', hints: ['夕日', '長い影'] },
  よる: { fx: ['glow', 'dust'], tint: 'night', hints: ['月あかり', '夜のしずけさ'] },
};
// 部屋の中や、人やものの文にも足せることば（光と音）。空なら、文には足さない
const ANYWHERE = { はれ: ['日ざし', 'あかるい光'], きり: [], あめ: ['雨の音'], ゆき: [], ゆうぐれ: ['夕日'], よる: ['月あかり', '夜のしずけさ'] };
// AIの文が検査を通らなかったときに、鳥の文のあたまに足す決まった形（空は、足さない）
const PHRASE = {
  日ざし: '日ざしの中で', あかるい光: 'あかるい光の中で', 霧: '霧の中で', 白いもや: '白いもやの中で',
  雨: '雨の中で', 雨の音: '雨の音の中で', 雪: '雪のふる中で', 白い息: '',
  夕日: '夕日の中で', 長い影: '長い影がのびるころ', 月あかり: '月あかりの下で', 夜のしずけさ: '夜のしずけさの中で',
};
// 鳥が動いていることを表すことば
const MOVES = /飛|おり|とま|舞|こえ|移|くぐ|横切|横ぎ|よこぎ|入りこ|もど|まわ|むか|向か|近づ|ぬけ|わた|はなれ|のぼ|すべ|通りかか|行ったり/;
// 「とまっていた」のように、動きではなく、ようすを言う文
const STILL = /[てで]いた。$/;
// 場面にもとからある演出のうち、空気を変えても残すもの
const KEEP_FX = ['smoke', 'ash', 'feather', 'glow', 'petals'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/**
 * この場面の空気を選ぶ。語りの中の時刻（朝・夕・夜）と食いちがうものは選ばない。
 * prev: ひとつ前の場面の空気。天気は、場面ごとにころころ変わらないほうがいい
 */
export function pickAir(ctx, prev, lines = []) {
  const { rail, beatIdx, action } = ctx;
  const fixed = rail.beats[beatIdx].airs || rail.airs; // レールや場面が、選べる空気をしぼっているとき
  let ok = ['はれ', 'きり', 'あめ', 'ゆうぐれ'];
  if (fixed) ok = [...fixed];
  else if (rail.sky === 'night') ok = ['よる', 'きり', 'あめ'];
  else {
    // いちばん新しく語られた時刻にあわせる。この場面は実際に出す文で、前の場面は goal で見る
    for (let i = beatIdx; i >= 0; i--) {
      const said = rail.beats[i].goal + (i === beatIdx ? lines.join('') : '');
      if (/夜|月あかり/.test(said)) { ok = ['よる', 'きり', 'あめ']; break; }
      if (/夕/.test(said)) { ok = ['ゆうぐれ', 'きり', 'あめ']; break; }
      if (/朝|昼/.test(said)) { ok = ['はれ', 'きり', 'あめ']; break; }
    }
  }
  // 雪は、雪や冬の出てくるレールだけ
  const all = rail.premise + rail.beats.map((b) => b.goal + Object.values(b.lines).flat().join('')).join('');
  if (!fixed && /雪|冬/.test(all) && !/夏/.test(all)) ok.push('ゆき');
  if (prev && ok.includes(prev) && Math.random() < 0.55) return prev;
  const sig = action.kind === 'fly' ? action.sig : null;
  const like = (sig ? (sig.dir === 'up' ? ['はれ', 'ゆうぐれ', 'よる'] : sig.dir === 'down' ? ['きり', 'あめ'] : sig.wobble > 0.45 ? ['ゆき', 'あめ'] : []) : action.kind === 'stay' ? ['ゆうぐれ', 'きり'] : [])
    .filter((k) => ok.includes(k));
  return like.length && Math.random() < 0.65 ? pick(like) : pick(ok);
}

const SYSTEM = `あなたは絵本の語り手です。わたされた一文を、やさしい日本語で言いかえます。

きまり:
- 「ようす」のことばを文に入れて、空気や光や音、または鳥の飛び方を、少しだけ足す。
- もとの文のことばは、一字も変えずに、順番もそのまま残す。ことばを足すだけにする。
- 「ようす」のことばは、そのままの形で入れる。
- 一文だけ書く。30文字まで。文の終わりかたは、もとの文と同じにする。
- かぎかっこ、説明、鳥の気持ちは書かない。`;

const shot = (hint, draft, out) => [
  { role: 'user', content: linePrompt(hint, draft) },
  { role: 'assistant', content: out },
];
const SHOTS = [
  ...shot('霧', '鳥が、短く鳴いた。', '霧の中で、鳥が短く鳴いた。'),
  ...shot('夕日', 'むこうにも、同じような屋根がならんでいた。', 'むこうにも、夕日に染まった同じような屋根がならんでいた。'),
  ...shot('高く、まっすぐに', '鳥は、壁をこえた。', '鳥は、高くまっすぐに飛んで、壁をこえた。'),
  ...shot('雨の音', 'だれも、気づかなかった。', '雨の音の中で、だれも気づかなかった。'),
  ...shot('まっすぐに', '鳥は、窓のそばへ飛んだ。', '鳥は、まっすぐに窓のそばへ飛んだ。'),
  ...shot('低く、ふらふらと', '鳥は、ホームの屋根の下に入りこんだ。', '鳥は、低くふらふらと、ホームの屋根の下に入りこんだ。'),
  ...shot('雪', '朝の駅。', '雪のふる、朝の駅。'),
  ...shot('日ざし', '子どもは、音のするほうを探した。', '子どもは、日ざしの中で、音のするほうを探した。'),
];

/** 1文ぶんの頼みかた */
export function linePrompt(hint, draft) {
  return `ようす: ${hint}\n文: ${draft}`;
}

/** AIの返事から、文をとりだす */
export function readLine(text) {
  const row = cleanText(text).split('\n').map((r) => r.replace(/^\s*[-・]?\s*文\s*[0-9０-９]*\s*[:：]\s*/, '').trim()).find(Boolean);
  return row || '';
}

/**
 * この場面で、AIに語りなおしてもらう文をえらぶ。
 * - はばたかせて入った場面: 鳥の文に、飛び方（高さとゆらぎ）を足す
 * - もう1文に、空気を足す
 */
export function planLines(lines, action, air, skip = -1, indoor = false) {
  const tasks = [];
  const taken = (i) => tasks.some((t) => t.at === i);
  // skip = はばたかせ方に合わせて、もう差しかえてある文。せりふの文と合わせて、言いかえない
  const idx = lines.map((_, i) => i).filter((i) => i !== skip && !/[「」]/.test(lines[i]));
  const birds = idx.filter((i) => lines[i].includes('鳥'));
  // 飛び方を足すのは、鳥が動いている文だけ（「鳥が描かれた」「鳥がいた」には足さない）
  const moveAt = birds.find((i) => MOVES.test(lines[i]) && !STILL.test(lines[i]));
  if (action.kind === 'fly' && action.sig && moveAt !== undefined && skip < 0) {
    const w = sigWords(action.sig);
    // 横へ飛んだときは、飛び方だけ（「遠く」は、近くへおりる文と合わない）
    tasks.push({ at: moveAt, fly: true, hint: action.sig.dir === 'side' ? w.wobble : `${w.dir.slice(0, 2)}、${w.wobble}` });
  }
  if (!air) return tasks;
  // 空気は、まず鳥の文に足す（鳥は、いつも外にいる）。
  // 人やものの文と、部屋の中の絵では、霧や雪を足さない。光と音だけ
  const free = birds.filter((i) => !taken(i));
  const rest = idx.filter((i) => !taken(i) && !birds.includes(i));
  const at = free.length ? free[0] : rest.length ? pick(rest) : -1;
  const outside = free.length && !indoor && (/^鳥/.test(lines[at]) || MOVES.test(lines[at]));
  const hints = outside ? WEATHER[air].hints : ANYWHERE[air];
  if (at >= 0 && hints.length) tasks.push({ at, hint: pick(hints) });
  return tasks;
}

function cleanText(s) {
  return s.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/[*#`]/g, '').trim();
}

// 小さなモデルが物語から外れたときの歯止め
const BLOCK = /自殺|自死|死ね|殺|首を|飛びおり|飛び降り|血まみれ|遺体|死体/;
const NEG = /ない|なかっ|なく|ず[、。に]|ぬ[、。]|ません/;
const kanji = (s) => new Set(s.match(/[\u4e00-\u9fff]/g) || []);
const sentences = (s) => (s.match(/[。！？]/g) || []).length;

/** AIの1文を、下書きの1文とくらべて検査する。使えるなら整えた文を、だめなら null を返す */
export function checkLine(line, draft) {
  let l = String(line || '').replace(/\s+/g, '').trim();
  if (!/[。！？…]$/.test(l)) l += '。';
  if (l.length < 6 || l.length > 34) return null;
  if (/[「」『』（）()a-zA-Z0-9０-９:：]/.test(l) || BLOCK.test(l)) return null;
  if (sentences(l) > Math.max(1, sentences(draft))) return null; // 文をつなげすぎていないか
  // 下書きの出来事を落としていないか
  // 落としてよい漢字は、3つ以上あるときの1つまで。カタカナのことば（ホーム、ガラス…）は必ず残す
  const want = kanji(draft), have = kanji(l);
  const shared = [...want].filter((k) => have.has(k)).length;
  if (shared < want.size - (want.size >= 3 ? 1 : 0)) return null;
  if ((draft.match(/[ァ-ヶー]{2,}/g) || []).some((w) => !l.includes(w))) return null;
  // 打ち消しを足したり消したりして、意味を裏返していないか
  if (NEG.test(l) !== NEG.test(draft)) return null;
  // 別の出来事を足していないか: 下書きにない漢字は3つまで（空気や音や光を足すぶん）
  if ([...have].filter((k) => !want.has(k)).length > 3) return null;
  return l;
}

const bare = (t) => String(t).replace(/[、。！？…]/g, '');

/**
 * もとの文の字を、順番どおりにすべて残しているか（読点と文末の記号はのぞく）。
 * 残していれば足した字数を、残していなければ -1 を返す
 */
export function addedTo(line, draft) {
  const a = bare(draft), b = bare(line);
  let i = 0;
  for (const ch of b) if (i < a.length && ch === a[i]) i++;
  return i === a.length ? b.length - a.length : -1;
}

/**
 * 語りなおした1文（i行め）を検査する。使えるなら文を、だめなら null を返す。
 * 言いかえは「足すだけ」: もとの文の字はすべて残し、手がかり（hint）のことばを足したものだけを使う
 */
export function checkRewrite(text, i, drafts, hint = '') {
  const draft = drafts[i];
  const l = checkLine(readLine(text), draft);
  if (!l || l === draft) return null;
  const added = addedTo(l, draft);
  if (added < 1 || added > bare(hint).length + 6) return null; // ことばを入れかえた、または足しすぎた
  if (hint && !hint.split('、').some((w) => l.includes(w))) return null; // 手がかりのことばが入っていない
  // 手がかりのことばを「〜を」の形で、もとの動詞の相手にしていないか（「夕日をくり返した」）
  if (hint && new RegExp(`${hint.split('、').pop()}を(?!あび|浴び|うけ|受け)`).test(l) && !draft.includes(hint)) return null;
  // ほかの行の出来事をまぜこんでいないか: 自分の下書きにない漢字を、ほかの下書きから2つ以上借りていたら使わない
  const own = kanji(draft);
  const others = new Set(drafts.filter((_, j) => j !== i).flatMap((d) => [...kanji(d)]));
  if ([...kanji(l)].filter((k) => !own.has(k) && others.has(k)).length >= 2) return null;
  return l;
}

/**
 * AIの文が検査を通らなかったときの、決まった形の足しかた。「鳥は、」「鳥が、」ではじまる文にだけ使う。
 * 飛び方は「鳥は、」のすぐあとに、空気は文のあたまに足す。足せなければ null
 */
export function composeLine(task, draft) {
  const m = draft.match(/^(鳥[はがも]、?)(.+)$/);
  if (!m) return null;
  let l = null;
  if (task.fly) {
    const head = m[1].endsWith('、') ? m[1] : m[1] + '、';
    l = head + task.hint.replace('、', '') + (/^[ぁ-ん]/.test(m[2]) ? '、' : '') + m[2];
  } else if (PHRASE[task.hint] && !draft.includes(task.hint)) {
    l = PHRASE[task.hint] + '、' + draft;
  }
  return l && checkLine(l, draft);
}

/** えらんだ空気を、場面の演出と色味に反映する */
export function applyAir(scene, air, ctx) {
  const beat = ctx.rail.beats[ctx.beatIdx];
  const w = WEATHER[air];
  if (!w) return scene;
  scene.fx = [...new Set([...w.fx, ...beat.fx.filter((k) => KEEP_FX.includes(k))])].filter((k) => FX[k]).slice(0, 3);
  // もともと夜の絵のレールでは、色味を動かさない
  if (w.tint && TINTS[w.tint] && ctx.rail.sky !== 'night') scene.tint = w.tint;
  return scene;
}

/** 読みこみを、とちゅうで止めたしるし */
const stopped = () => new DOMException('読みこみを止めました', 'AbortError');

export class Brain {
  constructor() {
    this.kind = 'seed'; // 'seed' | 'builtin' | 'webllm'
    this.modelKey = 'seed';
    this.modelId = null;
    this.engine = null; // WebLLM
    this.base = null; // 内蔵AI: お手本つきのセッション
    this.loadSeq = 0;
    this.resting = false; // AIが止まって、たねで続けているあいだ true
    this.recoveries = 0;
    this.failures = 0;
    this.cancel = null; // 生成中の場面を、外から打ち切る
    this.loading = null; // 読みこみのとちゅうなら、それを止める AbortController
    this.onStatus = () => {};
    this.status = { state: 'seed' }; // seed | loading | ready | error
  }

  get usesAI() { return this.kind !== 'seed' && !this.resting; }
  get label() { return this.kind !== 'seed' ? modelByKey(this.modelKey).label : 'AIなし'; }

  static async gpu() {
    if (!('gpu' in navigator)) return { ok: false };
    try {
      // GPU がふさがっていると、返事がいつまでも来ないことがある
      const adapter = await within(navigator.gpu.requestAdapter(), 4000);
      if (!adapter) return { ok: false };
      return { ok: true, f16: adapter.features.has('shader-f16') };
    } catch {
      return { ok: false };
    }
  }

  /** ブラウザ内蔵AIの状態: 'available' | 'downloadable' | 'downloading' | 'unavailable' */
  static async builtin() {
    try {
      if (!('LanguageModel' in self)) return 'unavailable';
      return await self.LanguageModel.availability(LANGS);
    } catch {
      return 'unavailable';
    }
  }

  _set(status) { this.status = status; this.onStatus(status); }

  /** 頭脳を切りかえる。読みこめたら true */
  async load(modelKey) {
    const model = modelByKey(modelKey) || modelByKey('seed');
    const seq = ++this.loadSeq;
    this.resting = false;
    // 前の読みこみがとちゅうなら、そこで止める（ダウンロードを、だまって続けない）。取りおわったぶんは、ブラウザに残る
    this.loading?.abort();
    this.loading = null;
    if (model.kind === 'seed') { await this._release(); this._set({ state: 'seed' }); return true; }
    const set = (extra) => { if (seq === this.loadSeq) this._set({ state: 'loading', label: model.label, ...extra }); };
    set({ phase: 'start', progress: 0 });
    const ac = this.loading = new AbortController();
    try {
      await this._release();
      if (model.kind === 'builtin') await this._loadBuiltin(set, ac.signal);
      else await this._loadWebLLM(model, set, ac.signal);
      if (this.loading === ac) this.loading = null;
      if (seq !== this.loadSeq) return false;
      this.modelKey = model.key;
      this.kind = model.kind;
      this._set({ state: 'ready', label: model.label });
      return true;
    } catch (e) {
      if (seq !== this.loadSeq) return false;
      console.error('[tori-ga] model load failed', e);
      await this._release();
      this._set({ state: 'error', message: String(e?.message || e) });
      return false;
    }
  }

  async _release() {
    this.kind = 'seed';
    this.modelKey = 'seed';
    this.modelId = null;
    const e = this.engine;
    this.engine = null;
    // 止まったAIは unload も返ってこないことがあるので、待ちすぎない
    if (e) { try { await within(e.unload(), 3000); } catch {} }
    try { this.base?.destroy(); } catch {}
    this.base = null;
  }

  // ---------- ブラウザ内蔵AI ----------
  async _loadBuiltin(set, signal) {
    if (!('LanguageModel' in self)) throw new Error('このブラウザには内蔵AIがありません');
    set({ phase: 'warmup' });
    const base = await self.LanguageModel.create({
      ...LANGS,
      signal,
      initialPrompts: [{ role: 'system', content: SYSTEM }, ...SHOTS],
      monitor: (m) => m.addEventListener('downloadprogress', (e) => {
        if (e.loaded > 0 && e.loaded < 1) set({ phase: 'download', progress: e.loaded });
        else set({ phase: 'warmup' });
      }),
    });
    if (signal.aborted) { try { base.destroy(); } catch {} throw stopped(); }
    this.base = base;
    this.modelId = 'builtin';
  }

  async _chatBuiltin(prompt, done) {
    const session = await this.base.clone(); // 毎回、お手本だけを覚えた状態から
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
    let text = '';
    try {
      for await (const chunk of session.promptStreaming(prompt, { signal: ac.signal })) {
        text += chunk;
        if (done(text) || text.length > 400) { ac.abort(); break; }
      }
    } catch (e) {
      if (e?.name !== 'AbortError') throw e;
    } finally {
      clearTimeout(timer);
      try { session.destroy(); } catch {}
    }
    return text;
  }

  // ---------- WebLLM ----------
  async _loadWebLLM(model, set, signal) {
    const gpu = await Brain.gpu();
    if (!gpu.ok) throw new Error('このブラウザでは WebGPU が使えません');
    const id = gpu.f16 ? model.f16 : model.f32;
    const webllm = await import(/* @vite-ignore */ WEBLLM_URL);
    watchDevices();
    onDeviceLost = () => this._stopped('GPUが使えなくなりました');
    const prebuilt = webllm.prebuiltAppConfig;
    const appConfig = {
      ...prebuilt,
      model_list: [
        ...prebuilt.model_list,
        ...CUSTOM_MODELS.map(({ libOf, ...m }) => ({ ...m, model_lib: prebuilt.model_list.find((x) => x.model_id === libOf).model_lib })),
      ],
    };
    let prefetched = false;
    try {
      await this._prefetch(appConfig.model_list.find((m) => m.model_id === id), set, signal);
      prefetched = true;
    } catch (e) {
      if (signal.aborted) throw stopped();
      console.warn('[tori-ga] 並列ダウンロードに失敗。WebLLM 標準の取得に切り替えます', e);
    }
    if (signal.aborted) throw stopped(); // 取りおわっても、もう使わないAIの準備は始めない
    set({ phase: 'init', progress: 1 });
    const creating = webllm.CreateMLCEngine(id, {
      appConfig,
      initProgressCallback: (r) => { if (!prefetched && r.progress < 1) set({ phase: 'download', progress: r.progress || 0 }); },
    });
    // ダウンロードが済んでいるのに準備が終わらないなら、GPU が応答していない
    creating.catch(() => {});
    const engine = prefetched ? await orFail(creating, INIT_MS, 'AIの準備が終わりませんでした（GPUが応答しません）') : await creating;
    // 準備のあいだに、ほかの語りかたへ切りかえられた: 使わないので、すぐ手ばなす
    if (signal.aborted) { try { within(engine.unload(), 3000).catch(() => {}); } catch {} throw stopped(); }
    this.engine = engine;
    this.modelId = id;
  }

  /**
   * モデルの重みを、先にブラウザのキャッシュへ並列ダウンロードする。
   * WebLLM と同じ保存先（Cache API "webllm/model"、キーは URL）に入れるので、あとの読み込みはキャッシュから終わる。
   */
  async _prefetch(rec, set, signal) {
    let base = rec.model.replace(/\/+$/, '');
    base = /\/resolve\//.test(base) ? `${base}/` : `${base}/resolve/main/`;
    const cache = await caches.open('webllm/model');
    const manifestUrl = `${base}tensor-cache.json`;
    let text;
    const hit = await cache.match(manifestUrl);
    if (hit) {
      text = await hit.text();
    } else {
      let res = await fetch(manifestUrl, { signal });
      if (!res.ok) res = await fetch(`${base}ndarray-cache.json`, { signal }); // 古い配布形式の名前
      if (!res.ok) throw new Error(`モデル情報を取得できません (${res.status})`);
      text = await res.text();
      await cache.put(manifestUrl, new Response(text, { headers: { 'content-type': 'application/json' } }));
    }
    const records = JSON.parse(text).records;
    const total = records.reduce((sum, r) => sum + r.nbytes, 0);
    const have = new Set((await cache.keys()).map((r) => r.url));
    const todo = records.filter((r) => !have.has(base + r.dataPath)).sort((x, y) => y.nbytes - x.nbytes);
    if (!todo.length) return;
    let loaded = total - todo.reduce((sum, r) => sum + r.nbytes, 0);

    let lastReport = 0;
    const report = (force) => {
      const now = performance.now();
      if (!force && now - lastReport < 250) return;
      lastReport = now;
      set({ phase: 'download', progress: loaded / total, loadedMB: Math.round(loaded / 1e6), totalMB: Math.round(total / 1e6) });
    };
    report(true);

    const fetchOne = async (r) => {
      const url = base + r.dataPath;
      for (let attempt = 0; ; attempt++) {
        let got = 0;
        try {
          const res = await fetch(url, { signal });
          if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
          const reader = res.body.getReader();
          const chunks = [];
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            got += value.byteLength;
            loaded += value.byteLength;
            report(false);
          }
          await cache.put(url, new Response(new Blob(chunks), { headers: { 'content-type': 'application/octet-stream', 'content-length': String(got) } }));
          return;
        } catch (e) {
          loaded -= got;
          if (signal.aborted || attempt >= 2) throw e;
          await delay(800 * (attempt + 1));
        }
      }
    };
    let next = 0;
    const worker = async () => { while (next < todo.length && !signal.aborted) await fetchOne(todo[next++]); };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length) }, worker));
    if (signal.aborted) throw stopped();
    report(true);
  }

  async _chatWebLLM(prompt, done) {
    const engine = this.engine;
    const req = {
      messages: [{ role: 'system', content: SYSTEM }, ...SHOTS, { role: 'user', content: prompt }],
      stream: true, temperature: 0.6, top_p: 0.9, max_tokens: 60,
    };
    if (/^Qwen3/.test(this.modelId)) req.extra_body = { enable_thinking: false };
    let text = '', stopped = false;
    const stop = () => { stopped = true; try { engine.interruptGenerate(); } catch {} };
    const run = (async () => {
      const stream = await engine.chat.completions.create(req);
      for await (const chunk of stream) {
        const d = chunk.choices?.[0]?.delta?.content || '';
        if (!d || stopped) continue;
        text += d;
        if (done(text)) stop();
      }
      return text;
    })();
    run.catch(() => {});
    // 止まったAIは、いつまでも返事をしない。こちらで見切りをつける
    const timers = [];
    const giveUp = new Promise((_, reject) => {
      this.cancel = reject;
      timers.push(setTimeout(() => { if (!text) reject(stall('AIから返事がありません')); }, FIRST_MS));
      timers.push(setTimeout(() => {
        stop(); // ここまで書けたぶんを受けとる。それも返ってこなければ、止まっている
        timers.push(setTimeout(() => reject(stall('AIが止まりました')), 2000));
      }, TIMEOUT_MS));
    });
    try {
      return await Promise.race([run, giveUp]);
    } finally {
      timers.forEach(clearTimeout);
      this.cancel = null;
    }
  }

  /** AIが止まった。たねで続けながら、裏で立て直す */
  _stopped(why) {
    if (this.kind === 'seed' || this.resting) return;
    console.warn(`[tori-ga] AIが止まりました: ${why}`);
    this.resting = true;
    this.cancel?.(stall(why));
    this._recover();
  }

  async _recover() {
    const key = this.modelKey;
    const model = modelByKey(key);
    if (this.recoveries++ >= MAX_RECOVER) {
      await this._release();
      this.resting = false;
      this._set({ state: 'error', stalled: true, message: 'AIが続けて止まりました' });
      return;
    }
    await delay(1500);
    if (!this.resting || this.modelKey !== key) return; // そのあいだに、利用者が頭脳を切りかえた
    const ok = await this.load(key);
    if (!ok && this.status.state === 'error') this._set({ ...this.status, stalled: true, label: model.label });
  }

  /**
   * 場面をつくる。必ず場面を返す。
   * たねの場面を土台にして、AIが語りなおした文と、選んだ空気を重ねる。
   * ctx: { rail, beatIdx, action, cands, history, recentPlates }
   */
  async scene(ctx) {
    const base = seedScene(ctx);
    const beat = ctx.rail.beats[ctx.beatIdx];
    if (ctx.beatIdx === 0) this.air = null;
    // 結末と、鳥のいない場面は、用意した語りと演出のまま
    if (!this.usesAI || beat.final || beat.bird !== 'perch') return base;
    const air = this.air = pickAir(ctx, this.air, base.lines);
    const scene = applyAir({ ...base, lines: [...base.lines], source: 'llm', rewritten: 0, air }, air, ctx);
    try {
      const t0 = performance.now();
      for (const task of planLines(base.lines, ctx.action, air, base.mannerAt ?? -1, !!plateById(base.plateId)?.indoor)) {
        if (performance.now() - t0 > 9000) break; // 鳥が飛んでいるあいだに、まにあうぶんだけ
        const draft = base.lines[task.at];
        const need = Math.max(1, sentences(draft));
        const done = (t) => sentences(readLine(t)) >= need;
        const prompt = linePrompt(task.hint, draft);
        const text = this.kind === 'builtin' ? await this._chatBuiltin(prompt, done) : await this._chatWebLLM(prompt, done);
        const ai = checkRewrite(text, task.at, base.lines, task.hint);
        // 検査を通らなければ、決まった形で足す（鳥の文だけ）。それもできなければ、もとの文のまま
        const l = ai || composeLine(task, draft);
        console.debug(`[tori-ga] AIの語りなおし（${task.hint}）: ${draft} → ${readLine(text)}${ai ? '' : l ? `  ※使わない → ${l}` : '  ※使わない'}`);
        if (l) { scene.lines[task.at] = l; if (ai) scene.rewritten++; }
      }
      this.failures = 0;
      return scene;
    } catch (e) {
      console.warn('[tori-ga] 生成に失敗:', e);
      // 返事がまったく来ない、または続けて失敗したら、AIが止まったとみなす
      if (e?.stall || ++this.failures >= 2) this._stopped(String(e?.message || e));
      return {
        ...base,
        note: this.resting ? 'AIが止まってしまいました。用意された語りで続けながら、立て直します。' : 'AIの語りが届かなかったので、この場面は用意された語りで続けます。',
      };
    }
  }
}
