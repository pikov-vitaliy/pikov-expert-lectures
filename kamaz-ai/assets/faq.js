/* Страница «Частые вопросы»: отбор вопросов по словам, раскрытие ответа по ссылке, возврат от источника к тексту, печать.
   Без JavaScript все ответы открываются нажатием. Правила записи слов – общие с остальным поиском, в poisk.js. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const main = $('#main'), bar = $('#faq-bar'), q = $('#faq-q');
  if (!main || !bar || !window.KursPoisk) return;
  const { base, fold, codesOf, parse, hint, has, textOf } = window.KursPoisk;
  const count = $('#faq-count'), deep = $('#faq-deep'), all = $('#faq-all');
  const more = $$('details.faq-more', main);

  // высота закреплённого поля: на столько переход по ссылке не доводит вопрос до шапки
  const size = () => main.style.setProperty('--faq-bar', `${bar.offsetHeight}px`);

  /* ---------- отбор по словам ---------- */
  const entry = (text) => ({ words: fold(text), codes: codesOf(' ' + base(text) + ' ') });
  // подписи, одинаковые у всех вопросов, не ищутся
  const label = (n) => n.matches('.faq-short-label, .faq-up, .faq-more > summary');
  const items = $$('.faq-item', main).map((el) => ({
    el,
    link: $(`#faq-toc a[href="#${el.id}"]`),
    head: entry(textOf($('h3', el)) + ' ' + textOf($('.faq-short', el), label)),
    full: entry(textOf(el, label)),
  }));
  const fits = (e, tokens) => tokens.every((t) => has(e.codes, e.words, t));
  let withText = false; // показывать и те вопросы, где слово есть только в подробном ответе
  function run() {
    const str = q.value, tokens = parse(str);
    const near = items.filter((x) => fits(x.head, tokens)), far = items.filter((x) => !near.includes(x) && fits(x.full, tokens));
    const wide = withText || !near.length;
    const show = new Set(!tokens.length ? items : wide ? near.concat(far) : near);
    items.forEach((x) => { x.el.hidden = !show.has(x); if (x.link) x.link.parentElement.hidden = x.el.hidden; });
    // раздел, в котором ничего не осталось, скрывается вместе со своей строкой в списке вопросов
    $$('.section', main).forEach((s) => { if ($('.faq-item', s)) s.hidden = !$('.faq-item:not([hidden])', s); });
    $$('.faq-toc-list > li').forEach((li) => { li.hidden = !$('ol li:not([hidden])', li); });
    count.textContent = !tokens.length ? hint(str) : show.size ? `Найдено: ${show.size}` : 'Ничего не найдено. Попробуйте одно слово';
    main.classList.toggle('is-filtered', tokens.length > 0);
    deep.hidden = !tokens.length || wide || !far.length;
    deep.textContent = `Ещё ${far.length} – в подробностях`;
  }
  let timer = 0;
  function search() {
    withText = false;
    run();
    // поле закреплено: после отбора первый найденный вопрос – сразу под ним
    const first = $('.faq-item:not([hidden])', main);
    size();
    if (first && parse(q.value).length) first.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 150); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); search(); }
    if (e.key === 'Escape' && q.value) { e.preventDefault(); clearTimeout(timer); q.value = ''; search(); }
  });
  deep.addEventListener('click', () => { withText = true; run(); q.focus({ preventScroll: true }); });

  /* ---------- развернуть и свернуть ---------- */
  function mark() {
    const open = more.length > 0 && more.every((d) => d.open);
    all.textContent = open ? 'Свернуть все' : 'Развернуть все';
  }
  all.addEventListener('click', () => {
    const open = !more.every((d) => d.open);
    // вопрос, который читают, остаётся на экране: запоминается первый под полем поиска
    const line = bar.getBoundingClientRect().bottom + 40;
    const item = line < 260 && items.find((x) => !x.el.hidden && x.el.getBoundingClientRect().bottom > line);
    more.forEach((d) => { d.open = open; });
    if (item) item.el.scrollIntoView({ block: 'start', behavior: 'instant' });
    mark();
  });
  more.forEach((d) => d.addEventListener('toggle', mark));

  /* ---------- переход по ссылке: ответ и группа источников раскрываются ---------- */
  const decode = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  function reveal() {
    const el = document.getElementById(decode(location.hash.slice(1)));
    if (!el || !main.contains(el)) return;
    if (el.closest('[hidden]')) { q.value = ''; withText = false; run(); }
    for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
    const own = el.matches('.faq-item') && $('.faq-more', el);
    if (own) own.open = true;
    requestAnimationFrame(() => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  }
  window.addEventListener('hashchange', reveal);

  // [n] ведёт к источнику, «↩ к тексту» – обратно к тому месту, откуда пришли
  let last = null;
  document.addEventListener('click', (e) => {
    const ref = e.target.closest('a.ref'), back = e.target.closest('a.src-back'), link = e.target.closest('a[href^="#"]');
    if (ref) last = ref;
    if (back && last) {
      e.preventDefault();
      const item = last.closest('article[id]');
      if (item) history.replaceState(null, '', '#' + item.id);
      last.scrollIntoView({ block: 'center', behavior: 'instant' });
      last.focus({ preventScroll: true });
      last = null;
    } else if (link && link.getAttribute('href') === location.hash) reveal(); // адрес тот же – события hashchange не будет
  });

  /* ---------- печать: ответы целиком ---------- */
  let printed = [];
  window.addEventListener('beforeprint', () => { printed = $$('details:not([open])', main); printed.forEach((d) => { d.open = true; }); });
  window.addEventListener('afterprint', () => { printed.forEach((d) => { d.open = false; }); printed = []; });

  bar.hidden = false;
  size();
  new ResizeObserver(size).observe(bar);
  if (location.hash) reveal();
})();
