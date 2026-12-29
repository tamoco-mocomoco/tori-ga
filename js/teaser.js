// 紹介のページ（index.html）: 見えてきたところから現す。「あそぶ」を押すと、いちばん上の鳥がはばたいて、ゲームへ移る
(() => {
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // かくすのは、このスクリプトが動きだしてから。読みこみがおくれているあいだも、読むだけなら、ぜんぶ見える
  if (root.classList.contains('js') && !calm) {
    const reveals = document.querySelectorAll('.reveal');
    // すでに見えているものは、かくす前に出しておく（おくれて届いたときに、ちらつかせない）
    const fold = innerHeight * 0.94;
    reveals.forEach((el) => {
      if (el.getBoundingClientRect().top < fold) el.classList.add('in');
    });
    root.classList.add('reveal-ready');
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('in');
        io.unobserve(e.target);
      }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
    reveals.forEach((el) => { if (!el.classList.contains('in')) io.observe(el); });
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
})();
