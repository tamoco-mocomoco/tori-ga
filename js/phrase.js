// 文を「ことばのまとまり」に分けて、まとまりの途中では折り返さないようにする。
// ブラウザの word-break: auto-phrase は Chrome 系でしか効かないので、自前で分ける。
// 分け方は、絵本のような ひらがな多めの文に合わせた、かんたんな決まり:
//   1. 「、」「。」などのあとで分ける
//   2. 助詞や活用の終わりらしい ひらがな から、漢字・カタカナに変わるところで分ける
//   3. 「を」のあとで分ける
// まちがって分けるより、分けないほうが安全なので、迷うところは分けない。

const KANJI = /[\u3400-\u9FFF々〆]/;
const KATA = /[ァ-ヴー]/;
const HIRA = /[ぁ-ゖ]/;
const CLOSE = /[、。！？…」』）]/; // 行のあたまに来てはいけない記号
const STOP = /[、。！？…]/;
const SPACE = /\s/;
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
    else if (SPACE.test(a) !== SPACE.test(b)) {
      // 空白は、まとまりの外に出す。ただし「WebGPU が」のように、空白のあとが ひらがな なら前とつなげる
      const next = s.slice(i).match(/\S/)?.[0] || '';
      cut = !HIRA.test(next) || a === 'を';
    }
    if (cut) { out.push(s.slice(from, i)); from = i; }
  }
  out.push(s.slice(from));
  return out;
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
