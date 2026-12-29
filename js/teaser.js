// 紹介のページ（index.html）: 見えてきたところから現す。「あそぶ」を押すと、いちばん上の鳥がはばたいて、ゲームへ移る
import { phraseify, balance } from './phrase.js';

const root = document.documentElement;
clearTimeout(window.__teaserWait); // 動きだした（おくれたときは、もう、ぜんぶ見せてある）
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// 短い文は、ゲームの語りと同じように、ことばのまとまりで折る（行の長さも、そろえる）
const texts = [...document.querySelectorAll('.strip li p:not(.did), .moves li > span, .part .body p, .after, .fine')];
texts.forEach(phraseify);
const even = () => texts.forEach(balance);
even();
document.fonts?.ready.then(even);
document.fonts?.addEventListener?.('loadingdone', even); // 字は、あとから届く
let again = 0;
addEventListener('resize', () => { clearTimeout(again); again = setTimeout(even, 150); });

if (root.classList.contains('js')) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      io.unobserve(e.target);
    }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
}

// 右上の小さい「あそぶ」は、大きい「あそぶ」（いちばん上と、さいご）が、どちらも画面にないあいだだけ出す
if (root.classList.contains('chip-auto')) {
  const top = document.querySelector('.top');
  const seen = new Map();
  const watch = new IntersectionObserver((entries) => {
    for (const e of entries) seen.set(e.target, e.isIntersecting);
    top.classList.toggle('show', ![...seen.values()].some(Boolean));
  });
  document.querySelectorAll('a.primary.play').forEach((a) => watch.observe(a));
}

const hero = document.querySelector('.hero');
let leaving = 0;
document.querySelectorAll('a.play').forEach((a) => a.addEventListener('click', (ev) => {
  // 新しいタブで開く操作や、動きをへらす設定のときは、そのまま移る
  if (calm || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  // 鳥が画面に見えていないときも、そのまま移る
  const r = hero.querySelector('.bird').getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) return;
  ev.preventDefault();
  if (leaving) return;
  root.classList.add('leaving');
  leaving = setTimeout(() => { location.href = a.href; }, 520);
}));
// 「戻る」で帰ってきたとき、鳥は枝に戻っている
addEventListener('pageshow', () => { clearTimeout(leaving); leaving = 0; root.classList.remove('leaving'); });
