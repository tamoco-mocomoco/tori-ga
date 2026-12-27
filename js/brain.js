// 頭脳: 場面ごとの「語り」と「絵のえらび方」を決める。3つを同じ窓口で扱う。
//   seed    … たねモード。AIなし。rails.js の語りと seeds.js の部品を組みあわせる
//   builtin … ブラウザ内蔵AI（Chrome などの Prompt API）。ダウンロード不要
//   webllm  … WebLLM（WebGPU）。モデルをダウンロードして、この端末の中で動かす
// AIの仕事は「語りなおし」と「場面の空気えらび」。たねの語りを下書きにして、鳥の行動と飛び方に
// 合わせて言いかえてもらう。1文ずつ検査して、崩れた文は下書きに戻すので、物語の筋は必ず保たれる。
// どれも端末の中だけで動く。物語の内容は、どこにも送信しない。
// AIがうまく返せなかった場面は、その場面だけたねモードで続ける（物語は止めない）。
import { seedScene, FX } from './seeds.js';
import { TINTS } from './plates.js';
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

// AIが選ぶ「場面の空気」→ 重ね層の部品と色味
const WEATHER = {
  はれ: { fx: ['light', 'dust'] },
  きり: { fx: ['mist'], tint: 'pale' },
  あめ: { fx: ['rain'], tint: 'cool' },
  ゆき: { fx: ['snow'], tint: 'pale' },
  ゆうぐれ: { fx: ['light'], tint: 'dusk' },
  よる: { fx: ['glow', 'dust'], tint: 'night' },
};
// 天気が変わっても残す部品（その場面に欠かせないもの）
const KEEP_FX = ['smoke', 'ash', 'feather', 'glow', 'petals'];

// 小さなモデルは、場面を一から書くより「語りなおす」ほうがずっと得意。
// そこで、たねの語りを下書きとして渡し、鳥の行動と飛び方に合わせて語りなおしてもらう。
const SYSTEM = `あなたは絵本の語り手です。鳥が出てくる物語の一場面を、やさしい日本語で語りなおします。

手順:
1. まず「空気:」として、この場面の空気を1つ選ぶ: はれ / きり / あめ / ゆき / ゆうぐれ / よる
2. 「下書き」の文を、選んだ空気と「鳥の行動」に合うように、1文ずつ語りなおす。

きまり:
- 文の数と順番は下書きと同じ。1文は28文字まで。「〜た。」で終える。
- 下書きのできごとと、出てくる人やものは変えない。ことばを言いかえ、空気や音や光のようすを足す。
- 下書きをそのまま写さない。かならず少し変える。
- 鳥の気持ち、教訓、説明は書かない。人に名前をつけない。

出力の形（これだけを書く）:
空気: …
文: …
文: …
文: …`;

const SHOTS = [
  {
    role: 'user',
    content: `物語: 窓
場面: 子どもがはじめて鳥に気づき、顔を上げる。
鳥の行動: 鳴いた
下書き:
文: 鳥が、短く鳴いた。
文: 子どもは、音のするほうを探した。
文: ガラスごしに、目が合った気がした。`,
  },
  {
    role: 'assistant',
    content: `空気: きり
文: 霧の朝、鳥がひと声だけ鳴いた。
文: 子どもは、音のするほうへ顔を上げた。
文: くもったガラスごしに、目が合った気がした。`,
  },
  {
    role: 'user',
    content: `物語: 国境
場面: 鳥が壁を越える。向こう側にも、同じような家と窓と暮らしがある。
鳥の行動: 飛んだ（力いっぱい、高く上へ、まっすぐに）
下書き:
文: 鳥は、壁をこえた。
文: むこうにも、同じような屋根がならんでいた。
文: 同じ時間に、夕食のけむりが上がっていた。`,
  },
  {
    role: 'assistant',
    content: `空気: ゆうぐれ
文: 鳥は、力いっぱい高く飛んで、壁をこえた。
文: むこうにも、夕日に染まる屋根がならんでいた。
文: 同じ時間に、夕食のけむりが細く上がっていた。`,
  },
  {
    role: 'user',
    content: `物語: 駅
場面: 朝のホームで、うつむいて電車を待つ人がいる。鳥が屋根の下に入ってくる。
鳥の行動: 飛んだ（そっと、低く下へ、ふらふらと）
下書き:
文: 朝の駅は、うつむいた人でいっぱいだった。
文: 鳥は、ホームの屋根の下に入りこんだ。
文: だれも、気づかなかった。`,
  },
  {
    role: 'assistant',
    content: `空気: あめ
文: 雨の朝の駅は、うつむいた人でいっぱいだった。
文: 鳥は、ふらふらと低く飛んで、屋根の下に入りこんだ。
文: ぬれたホームで、だれも気づかなかった。`,
  },
];

function describeAction(action) {
  if (action.kind === 'fly' && action.sig) {
    const w = sigWords(action.sig);
    return `飛んだ（${w.power}、${w.dir}、${w.wobble}）`;
  }
  return { sing: '鳴いた', stay: 'その場にとどまった' }[action.kind] || '鳥は、もういない';
}

/** draft: たねの語り（この場面・この行動のぶん） */
export function buildPrompt(ctx, draft) {
  const { rail, beatIdx, action } = ctx;
  return [
    `物語: ${rail.name}${rail.as !== '鳥' ? `（鳥は「${rail.as}」のたとえ）` : ''}`,
    `場面: ${rail.beats[beatIdx].goal}`,
    `鳥の行動: ${describeAction(action)}`,
    '下書き:',
    ...draft.map((l) => `文: ${l}`),
  ].join('\n');
}

function cleanText(s) {
  return s.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/[*#`]/g, '').trim();
}

// 小さなモデルが物語から外れたときの歯止め
const BLOCK = /自殺|自死|死ね|殺|首を|飛びおり|飛び降り|血まみれ|遺体|死体/;
const kanji = (s) => new Set(s.match(/[\u4e00-\u9fff]/g) || []);
const sentences = (s) => (s.match(/[。！？]/g) || []).length;

/** AIの1文を、下書きの1文とくらべて検査する。使えるなら整えた文を、だめなら null を返す */
export function checkLine(line, draft) {
  let l = String(line || '').replace(/\s+/g, '').trim();
  if (!/[。！？…]$/.test(l)) l += '。';
  if (l.length < 6 || l.length > 34) return null;
  if (/[「」『』（）()a-zA-Z0-9０-９:：]/.test(l) || BLOCK.test(l)) return null;
  if (sentences(l) > Math.max(1, sentences(draft))) return null; // 文をつなげすぎていないか
  // 下書きの出来事を落としていないか: 下書きの漢字の半分は残っていること
  const want = kanji(draft), have = kanji(l);
  if (want.size) {
    const shared = [...want].filter((k) => have.has(k)).length;
    if (shared < Math.max(1, Math.floor(want.size / 2))) return null;
  }
  return l;
}

/**
 * AIの返事を、たねの場面（base）に重ねる。
 * 文は1つずつ検査し、崩れた文は下書きのまま残す。だから物語の筋は必ず保たれる。
 */
export function applyReply(text, base, ctx) {
  const beat = ctx.rail.beats[ctx.beatIdx];
  const got = { 文: [], 空気: [] };
  for (const row of cleanText(text).split('\n')) {
    const m = row.match(/^\s*[-・]?\s*(文|空気)\s*\d*\s*[:：]\s*(.+?)\s*$/);
    if (m) got[m[1]].push(m[2]);
  }
  let rewritten = 0;
  const lines = base.lines.map((draft, i) => {
    const l = checkLine(got.文[i], draft);
    if (l && l !== draft) rewritten++;
    return l || draft;
  });

  const scene = { ...base, lines, source: 'llm', rewritten };
  // 空気: 結末と、鳥のいない場面は、用意した演出をそのまま使う
  const w = WEATHER[Object.keys(WEATHER).find((k) => (got.空気[0] || '').includes(k))];
  if (w && !beat.final && beat.bird === 'perch') {
    scene.fx = [...new Set([...w.fx, ...beat.fx.filter((k) => KEEP_FX.includes(k))])].filter((k) => FX[k]).slice(0, 3);
    // もともと夜の絵のレールでは、色味を動かさない
    if (w.tint && TINTS[w.tint] && ctx.rail.sky !== 'night') scene.tint = w.tint;
  }
  return scene;
}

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
    if (model.kind === 'seed') { await this._release(); this._set({ state: 'seed' }); return true; }
    const set = (extra) => { if (seq === this.loadSeq) this._set({ state: 'loading', label: model.label, ...extra }); };
    set({ phase: 'start', progress: 0 });
    try {
      await this._release();
      if (model.kind === 'builtin') await this._loadBuiltin(set);
      else await this._loadWebLLM(model, set);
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
  async _loadBuiltin(set) {
    if (!('LanguageModel' in self)) throw new Error('このブラウザには内蔵AIがありません');
    set({ phase: 'warmup' });
    this.base = await self.LanguageModel.create({
      ...LANGS,
      initialPrompts: [{ role: 'system', content: SYSTEM }, ...SHOTS],
      monitor: (m) => m.addEventListener('downloadprogress', (e) => {
        if (e.loaded > 0 && e.loaded < 1) set({ phase: 'download', progress: e.loaded });
        else set({ phase: 'warmup' });
      }),
    });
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
  async _loadWebLLM(model, set) {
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
      await this._prefetch(appConfig.model_list.find((m) => m.model_id === id), set);
      prefetched = true;
    } catch (e) {
      console.warn('[tori-ga] 並列ダウンロードに失敗。WebLLM 標準の取得に切り替えます', e);
    }
    set({ phase: 'init', progress: 1 });
    const creating = webllm.CreateMLCEngine(id, {
      appConfig,
      initProgressCallback: (r) => { if (!prefetched && r.progress < 1) set({ phase: 'download', progress: r.progress || 0 }); },
    });
    // ダウンロードが済んでいるのに準備が終わらないなら、GPU が応答していない
    creating.catch(() => {});
    this.engine = prefetched ? await orFail(creating, INIT_MS, 'AIの準備が終わりませんでした（GPUが応答しません）') : await creating;
    this.modelId = id;
  }

  /**
   * モデルの重みを、先にブラウザのキャッシュへ並列ダウンロードする。
   * WebLLM と同じ保存先（Cache API "webllm/model"、キーは URL）に入れるので、あとの読み込みはキャッシュから終わる。
   */
  async _prefetch(rec, set) {
    let base = rec.model.replace(/\/+$/, '');
    base = /\/resolve\//.test(base) ? `${base}/` : `${base}/resolve/main/`;
    const cache = await caches.open('webllm/model');
    const manifestUrl = `${base}tensor-cache.json`;
    let text;
    const hit = await cache.match(manifestUrl);
    if (hit) {
      text = await hit.text();
    } else {
      let res = await fetch(manifestUrl);
      if (!res.ok) res = await fetch(`${base}ndarray-cache.json`); // 古い配布形式の名前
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
          const res = await fetch(url);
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
          if (attempt >= 2) throw e;
          await delay(800 * (attempt + 1));
        }
      }
    };
    let next = 0;
    const worker = async () => { while (next < todo.length) await fetchOne(todo[next++]); };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length) }, worker));
    report(true);
  }

  async _chatWebLLM(prompt, done) {
    const engine = this.engine;
    const req = {
      messages: [{ role: 'system', content: SYSTEM }, ...SHOTS, { role: 'user', content: prompt }],
      stream: true, temperature: 0.8, top_p: 0.92, max_tokens: 140,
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
    if (!this.usesAI) return base;
    try {
      const prompt = buildPrompt(ctx, base.lines);
      // 下書きと同じ数の文が書けたら、そこで打ち切る
      const done = (t) => (t.match(/^\s*文\s*\d*\s*[:：].+[。！？…]\s*$/gm) || []).length >= base.lines.length;
      const text = this.kind === 'builtin' ? await this._chatBuiltin(prompt, done) : await this._chatWebLLM(prompt, done);
      console.debug(`[tori-ga] AIの返事:\n${text}`);
      this.failures = 0;
      return applyReply(text, base, ctx);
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
