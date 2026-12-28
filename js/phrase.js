// 文を「ことばのまとまり」に分けて、まとまりの途中では折り返さないようにする。
// ブラウザの word-break: auto-phrase は Chrome 系でしか効かないので、自前で分ける。
// 分け方は、絵本のような ひらがな多めの文に合わせた、かんたんな決まり:
//   1. 「、」「。」などのあとで分ける
//   2. 助詞や活用の終わりらしい ひらがな から、漢字・カタカナに変わるところで分ける
//   3. 「を」のあとで分ける
//   4. 漢字・カタカナにつく助詞（は・が・に・へ・と・で・も・の・から・まで・より）のあとで分ける
//   5. ひらがなが長く続くときは、「ように」「ほうへ」「まで」などの前で分ける
// まちがって分けるより、分けないほうが安全なので、迷うところは分けない。

const KANJI = /[\u3400-\u9FFF々〆]/;
const KATA = /[ァ-ヴー]/;
const HIRA = /[ぁ-ゖ]/;
const CLOSE = /[、。！？…」』）]/; // 行のあたまに来てはいけない記号
const STOP = /[、。！？…]/;
const SPACE = /\s/;
// 漢字のあとの、助詞に見える送りがな（下がる・逃がす・落とす・積もる・遠のく・奏でる・生える）
// と、助詞ではなく次のことばのあたま（片方はずした・町はずれ・枕もと・道はとざされ・宙がえり・急がない・取得できない）
const OKURI = /が[るっりれらろすしせさなずえ]|と[すしせさまざど]|も[るっりれらと]|の[くいけ]|で[るたてらき]|は[えやじず]/;
// 「一羽」「三日」「何度」のような数のあとは、助詞ではなく動詞が続くことが多いので分けない
const COUNT = /[一二三四五六七八九十百千何数幾][羽人本枚冊日度回匹頭個つ]$/;
// 長いひらがなのまとまりは、このことばの前でも分ける
const BEFORE = /^(?:ように|ような|ほうへ|ほうを|ほうに|ほうが|まで|ながら|たびに)/;
// ひらがなで書く名詞。漢字と同じように、あとの助詞で分ける（「子どもが｜うつむいて」）
const NOUN = /(?:子ども|だれか|ひとり|ふたり|かけら|ことば|すずめ)$/;
const SHORT = /^[ぁ-ゖ]{1,2}[、。！？…」』）]*$/;
// このひらがなで終わっていれば、つぎの漢字・カタカナは新しいことばの始まりとみなす
const TAIL = /[はがをにへとでもやのてただらばくいなるうずかんねよ]/;
// このことばのあとでは分けない（「その日」「ひと声」「お知らせ」など、次とひとまとまり）
const GLUE = /(?:この|その|あの|どの|ひと|ふた|お|ご|もう|まだ|また|ただ|思い|買い|言い|使い|願い|笑い|問い|払い|洗い|歌い|会い|占い|通い|習い|立て|建て|組み|取り|受け|引き)$/;

/** 文を、まとまりの配列に分ける。つなげると、もとの文にもどる */
export function phrases(text) {
  const s = String(text);
  const out = [];
  let from = 0;
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i];
    if (CLOSE.test(b)) continue;
    let cut = false;
    if (STOP.test(a)) cut = true;
    else if (b === '「' || b === '『' || b === '（') cut = true;
    else if (a === 'を' && i - from > 1) cut = true;
    else if (HIRA.test(a) && (KANJI.test(b) || KATA.test(b)) && TAIL.test(a) && !GLUE.test(s.slice(from, i))) cut = true;
    else if (HIRA.test(b) && (afterParticle(s, i) || (i - from >= 5 && HIRA.test(a) && BEFORE.test(s.slice(i))))) cut = true;
    else if (SPACE.test(a) !== SPACE.test(b)) {
      // 空白は、まとまりの外に出す。ただし「WebGPU が」のように、空白のあとが ひらがな なら前とつなげる
      const next = s.slice(i).match(/\S/)?.[0] || '';
      cut = !HIRA.test(next) || a === 'を';
    }
    if (cut) { out.push(s.slice(from, i)); from = i; }
  }
  out.push(s.slice(from));
  // 「いた。」のような ひらがな2字までの切れはしは、前のまとまりにもどす（それだけの行をつくらない）
  for (let k = out.length - 1; k > 0; k--) {
    if (!SHORT.test(out[k]) || STOP.test(out[k - 1].slice(-1)) || SPACE.test(out[k - 1].slice(-1))) continue;
    // 「まで」は、うしろにつける（「はしからはし｜まで飛んだ。」）。ほかは、前にもどす
    if (out[k] === 'まで' && k + 1 < out.length) out.splice(k, 2, out[k] + out[k + 1]);
    else out.splice(k - 1, 2, out[k - 1] + out[k]);
  }
  return out;
}

/**
 * i の直前が「漢字・カタカナ＋助詞」で、そのあとに ひらがな が続くか（「鳥は｜いつも」「風に｜たたきつけ」「駅から｜ひとり」）。
 * 送りがなと見分けがつかないもの（下がる・落とす・積もる）と、
 * 助詞が続いてどこで切れるか決められないもの（「庭には…」は「庭に｜はいった」かもしれない）は、分けない。
 */
function afterParticle(s, i) {
  const head = (k) => k >= 0 && (KANJI.test(s[k]) || KATA.test(s[k]) || NOUN.test(s.slice(0, k + 1)));
  const b = s[i];
  if (head(i - 3) && /^(?:から|まで|より)$/.test(s.slice(i - 2, i))) return !/[はもにのをがで]/.test(b);
  if (!head(i - 2) || !/[はがにへとでもの]/.test(s[i - 1])) return false;
  if (COUNT.test(s.slice(0, i - 1))) return false;
  if (/[にでとへ][はも]/.test(s.slice(i - 1, i + 1))) return false;
  return !OKURI.test(s.slice(i - 1, i + 1));
}

/** el の中身を text にして、まとまりごとに折り返すようにする（改行は <br> にする） */
export function setPhrases(el, text) {
  el.replaceChildren(...phraseNodes(String(text)));
}

function phraseNodes(text) {
  const nodes = [];
  text.split('\n').forEach((line, i) => {
    if (i) nodes.push(document.createElement('br'));
    for (const part of phrases(line)) {
      if (!part.trim()) { nodes.push(document.createTextNode(part)); continue; }
      const span = document.createElement('span');
      span.className = 'nb';
      span.textContent = part;
      nodes.push(span);
    }
  });
  return nodes;
}

/** もう画面にある要素の文字を、まとまりごとに折り返すようにする（<b> やリンクなどの中も） */
export function phraseify(el) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const texts = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.data.trim() && !n.parentElement.closest('.nb')) texts.push(n);
  }
  for (const n of texts) n.replaceWith(...phraseNodes(n.data));
}

/**
 * el の行の長さをそろえる。行の数は変えずに、どこで折るかを選びなおして、<br class="bal"> を入れる。
 * - いちばん長い行が、なるべく短くなるように
 * - 「。」のあと、「、」のあと、の順に優先（ほかのところで折るのは、少し損とみなす）
 * - 「まで」「ほうへ」「ように」が行のあたまに来るのは、もう少し損とみなす
 * CSS の text-wrap: balance は、まとまり（inline-block）がならぶ行では1行めが短くなりがちなので、自前でやる。
 * 画面の幅が変わったら、呼びなおすこと。
 */
export function balance(el) {
  for (const br of el.querySelectorAll('br.bal')) br.remove();
  if (el.querySelector('br')) return; // もともと改行のある文は、そのまま
  const spans = [...el.querySelectorAll('.nb')];
  if (spans.length < 2) return;
  const tops = spans.map((sp) => Math.round(sp.getBoundingClientRect().top));
  const n = new Set(tops).size;
  if (n < 2 || n > 4) return;
  // いまの折り返しでいちばん長い行の幅までは、使ってよい
  const rects = () => spans.map((sp) => sp.getBoundingClientRect());
  let r = rects();
  let limit = 0;
  for (let a = 0; a < spans.length;) {
    let b = a;
    while (b + 1 < spans.length && tops[b + 1] === tops[a]) b++;
    limit = Math.max(limit, r[b].right - r[a].left);
    a = b + 1;
  }
  // 1行にならべて、まとまりの位置をはかる
  const was = el.style.whiteSpace;
  el.style.whiteSpace = 'nowrap';
  r = rects();
  el.style.whiteSpace = was;
  const width = (a, b) => r[b].right - r[a].left; // a 番めから b 番めまでを1行にしたときの幅
  const unit = limit * 0.12;
  const cost = (k) => {
    const end = spans[k - 1].textContent.slice(-1);
    return (/[。！？]/.test(end) ? -unit * 0.5 : STOP.test(end) ? 0 : unit) + (BEFORE.test(spans[k].textContent) ? unit * 0.5 : 0);
  };
  let best = null;
  const walk = (from, left, breaks, widest, pen) => {
    if (left === 1) {
      const w = width(from, spans.length - 1);
      if (w > limit + 0.5) return;
      const score = Math.max(widest, w) + pen;
      if (!best || score < best.score - 0.01) best = { score, breaks };
      return;
    }
    for (let k = from + 1; k <= spans.length - (left - 1); k++) {
      const w = width(from, k - 1);
      if (w > limit + 0.5) break;
      walk(k, left - 1, [...breaks, k], Math.max(widest, w), pen + cost(k));
    }
  };
  walk(0, n, [], 0, 0);
  if (!best) return;
  for (const k of best.breaks) {
    const br = document.createElement('br');
    br.className = 'bal';
    spans[k].before(br);
  }
}
