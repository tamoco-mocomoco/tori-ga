// 音: 演出ごとに共通の6つの曲と、羽音。
// 曲は audio/<名前>.m4a（作りかたは tools/bgm.md）。鳴らすものだけを読みこみ、場面が変わると、ゆっくり入れかえる。
// ブラウザは、画面にさわる前には音を出せないので、はじめての操作（unlock）から鳴りはじめる。

// 1まわりの長さ（秒）。ファイルの前後には、くり返しの続きが PAD 秒ずつ余分に入っている（tools/bgm.py）
const LEN = { title: 45.05, shizuka: 50.85, kumori: 45.2, yoru: 49.4, tabi: 52.25, hinata: 53.1 };
const PAD = 0.5, VOL = 0.8, FADE = 3.5, SRC_V = 1;

// 場面ごとの曲。s しずか（はじまり・待つ） / k くもり（灰色・はりつめる） / y よる / t たび（動きだす・ふえる） / h ひなた（ほどける）
// 「-」は、その場面のさいごの行で、音がやむ
const NAME = { s: 'shizuka', k: 'kumori', y: 'yoru', t: 'tabi', h: 'hinata' };
const RAIL_BGM = {
  mado: 's s s h h', haguruma: 'k k k k- h', eki: 's s t h h', tane: 's s t h h', tsubuyaki: 'y t k k s',
  wakuchin: 'y y t s h', kokkyo: 'k k s y h', kodama: 'y y s y h', todai: 'y k k s h', hyo: 's s t y h',
  watari: 's s s h h', su: 's s t s h', shirabe: 'k k s h h', hama: 's s s t h', kotoba: 's s s h h',
  maboroshi: 'y t k s h', orizuru: 's s t s h', kago: 'y y k s h', tonari: 's s s h h', kasa: 'k s t h h',
};
/** その場面の曲。ended: さいごの行まで来た。練習のお話は、題字の曲のまま */
export function bgmFor(railId, idx, ended = false) {
  const code = RAIL_BGM[railId]?.split(' ')[idx];
  if (!code) return railId in RAIL_BGM ? 'shizuka' : 'title';
  return ended && code[1] === '-' ? null : NAME[code[0]];
}

export class Bgm {
  /** on: 音を出すか */
  constructor(on) {
    this.on = on;
    this.want = 'title'; // いま鳴っていてほしい曲（null は無音）
    this.ac = null; this.cur = null; this.turn = 0; this.files = new Map();
    document.addEventListener('visibilitychange', () => this.#power()); // うしろにまわったら、止めておく
  }

  /** はじめての操作で呼ぶ。操作のさいちゅうでないと、ブラウザが音を許さない */
  unlock() {
    if (!this.on) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ac) {
      try { this.ac = new AC(); } catch { return; }
      this.out = this.ac.createGain();
      this.out.connect(this.ac.destination);
    }
    this.#power();
    setTimeout(() => this.#sync()); // この操作で場面が変わるなら、変わったあとの曲から鳴らす
  }

  setOn(on) {
    this.on = on;
    if (on) { this.unlock(); return; }
    this.#fadeOut(0.25);
  }

  /** 曲を入れかえる。同じ曲なら、切らずにつづける */
  mood(name) { this.want = name; this.#sync(); }

  /** つぎの曲を、先に取りよせておく */
  ahead(name) { if (this.on && this.ac && name) this.#file(name).catch(() => {}); }

  /** 羽音。power 0〜1: 強くはばたかせるほど、はっきり。beats: 羽ばたきの数 */
  flap(power = 0.5, beats = 4) {
    const ac = this.ac;
    if (!this.on || !ac || document.hidden) return;
    if (!this.noise) {
      this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    for (let i = 0; i < beats; i++) {
      const t = ac.currentTime + 0.01 + i * (0.15 - power * 0.04), s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = this.noise;
      f.type = 'bandpass'; f.Q.value = 0.7;
      f.frequency.setValueAtTime(420 + power * 260, t);
      f.frequency.exponentialRampToValueAtTime(190, t + 0.12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime((0.07 + power * 0.07) * 0.8 ** i, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      s.connect(f).connect(g).connect(this.out);
      s.start(t, Math.random() * 0.8, 0.16);
    }
  }

  #power() {
    if (!this.ac) return;
    (document.hidden || !this.on ? this.ac.suspend() : this.ac.resume()).catch(() => {});
  }

  #file(name) {
    if (!this.files.has(name)) {
      const p = fetch(`audio/${name}.m4a?v=${SRC_V}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
      p.catch(() => this.files.delete(name)); // 届かなかったら、つぎの場面でまたためす
      this.files.set(name, p);
    }
    return this.files.get(name);
  }

  #fadeOut(sec) {
    this.turn++;
    const c = this.cur, ac = this.ac;
    this.cur = null;
    if (!c) { if (ac) this.#power(); return; }
    c.gain.gain.cancelScheduledValues(ac.currentTime);
    c.gain.gain.setTargetAtTime(0, ac.currentTime, sec / 4);
    c.src.stop(ac.currentTime + sec * 2);
    c.src.onended = () => { c.gain.disconnect(); this.#power(); };
  }

  async #sync() {
    const { want, ac } = this;
    if (!this.on || !ac || this.cur?.name === want) { if (this.cur?.name === want) this.turn++; return; }
    if (!want) { this.#fadeOut(1.2); return; }
    const turn = ++this.turn;
    let buffer;
    try { buffer = await ac.decodeAudioData((await this.#file(want)).slice(0)); } catch { return; } // 音が出せなくても、物語はつづく
    if (turn !== this.turn || !this.on) return;
    const first = !this.cur;
    this.#fadeOut(FADE);
    const src = ac.createBufferSource(), gain = ac.createGain();
    src.buffer = buffer; src.loop = true;
    src.loopStart = PAD / 2; src.loopEnd = PAD / 2 + LEN[want];
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(VOL, ac.currentTime, first ? 0.6 : FADE / 4);
    src.connect(gain).connect(this.out);
    src.start(0, PAD / 2);
    this.cur = { name: want, src, gain };
  }
}
