/* Тема, меню, оглавление, поиск и фильтры в таблицах, самопроверка, тренировка вопросов, живое расписание. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement, themeBtn = $('#theme'), burger = $('#burger'), nav = $('#nav');

  /* тема: по времени суток, выбор кнопкой – до ближайших 07:00 или 20:00 */
  function label() { const t = 'Включить ' + (root.dataset.theme === 'dark' ? 'светлую' : 'тёмную') + ' тему'; themeBtn.title = t; themeBtn.setAttribute('aria-label', t); }
  if (themeBtn && window.siteTheme) {
    label();
    themeBtn.addEventListener('click', () => window.siteTheme.flip()); addEventListener('sitetheme', label);
  }
  if (burger) {
    const menu = on => { nav.classList.toggle('open', on); burger.setAttribute('aria-expanded', String(on)); burger.setAttribute('aria-label', on ? 'Закрыть меню' : 'Открыть меню'); };
    burger.addEventListener('click', () => menu(!nav.classList.contains('open')));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { menu(false); burger.focus(); } });
    document.addEventListener('click', e => { if (nav.classList.contains('open') && !e.target.closest('.top')) menu(false); });
    burger.closest('.top').addEventListener('focusout', e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) menu(false); });
  }

  /* оглавление: текущий раздел; на телефоне свёрнуто */
  const toc = $('.toc');
  if (toc) {
    const box = $('details', toc), small = matchMedia('(max-width: 1000px)'), fold = () => { box.open = !small.matches; };
    fold(); small.addEventListener('change', fold);
    toc.addEventListener('click', e => { if (e.target.closest('a') && small.matches) box.open = false; });
    const links = new Map($$('a', toc).map(a => [a.hash.slice(1), a])), parts = $$('main section[id]').filter(s => links.has(s.id));
    let queued = false;
    const spot = () => { queued = false; let cur = parts[0]; for (const s of parts) if (s.getBoundingClientRect().top < 140) cur = s; links.forEach((a, id) => a.classList.toggle('on', id === cur.id)); };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(spot); } }, { passive: true });
    if (parts.length) spot();
  }

  /* карточка процесса открывается по ссылке; если её скрыл фильтр, он сбрасывается */
  const resets = new Map();
  function openHash() {
    let t = null; try { t = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) { return; }
    if (!t) return;
    if (t.closest('[hidden]')) resets.forEach((reset, list) => { if (list.contains(t)) reset(); });
    for (let d = t.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
    if (t.tagName === 'DETAILS') { t.open = true; t.scrollIntoView(); }
  }
  addEventListener('hashchange', openHash); openHash();
  document.addEventListener('click', e => { const a = e.target.closest('a[href]'); if (a && a.hash && a.href === location.href) openHash(); }); // адрес прежний, события hashchange не будет

  /* поиск и фильтры */
  const plain = s => s.toLowerCase().replace(/ё/g, 'е').trim();
  $$('[data-tools]').forEach(bar => {
    const list = document.getElementById(bar.dataset.tools), items = [...list.children], input = $('input[type=search]', bar), count = $('.count', bar), none = document.getElementById(bar.dataset.tools + '-none');
    const picks = $$('[data-filter]', bar), state = {};
    const apply = () => {
      const words = input ? plain(input.value).split(/\s+/).filter(Boolean) : []; let n = 0;
      items.forEach(it => { const ok = words.every(w => (it.dataset.text || '').includes(w)) && Object.entries(state).every(([k, v]) => !v || it.dataset[k] === v); it.hidden = !ok; if (ok) n++; });
      count.textContent = n === items.length ? count.dataset.word + ': ' + n : 'найдено ' + n + ' из ' + items.length;
      if (none) none.hidden = n > 0;
    };
    picks.forEach(p => {
      if (p.tagName === 'SELECT') p.addEventListener('change', () => { state[p.dataset.filter] = p.value; apply(); });
      else p.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('button', p).forEach(x => x.setAttribute('aria-pressed', String(x === b))); state[p.dataset.filter] = b.dataset.value; apply(); });
    });
    if (input) input.addEventListener('input', apply);
    resets.set(list, () => {
      if (input) input.value = '';
      picks.forEach(p => { state[p.dataset.filter] = ''; if (p.tagName === 'SELECT') p.value = ''; else $$('button', p).forEach(x => x.setAttribute('aria-pressed', String(!x.dataset.value))); }); apply();
    });
    apply();
  });

  /* схема крупно: копия рисунка в окне на весь экран; номера внутри рисунка меняются, чтобы наконечники стрелок не спутались */
  $$('[data-zoom]').forEach(b => b.addEventListener('click', () => {
    const fig = b.closest('figure'), art = $$('.sc', fig).find(x => getComputedStyle(x).display !== 'none'), box = document.createElement('dialog'), name = $('figcaption', fig).textContent;
    const copy = art.cloneNode(true), ids = new Map($$('[id]', copy).map(x => [x.id, x.id + '-z'])), swap = v => v.replace(/#([\w-]+)/g, (m, id) => ids.has(id) ? '#' + ids.get(id) : m);
    if (copy.id) ids.set(copy.id, copy.id + '-z');
    [copy, ...$$('*', copy)].forEach(x => { if (x.id) x.id = ids.get(x.id); for (const a of [...x.attributes]) if (a.value.includes('#')) x.setAttribute(a.name, swap(a.value)); });
    const bar = document.createElement('div'), close = document.createElement('button'), inside = document.createElement('div'), title = document.createElement('span');
    box.className = 'zoom'; box.setAttribute('aria-label', name); bar.className = 'bar'; inside.className = 'in'; inside.tabIndex = 0; title.textContent = name; close.type = 'button'; close.className = 'btn small'; close.textContent = 'Закрыть';
    bar.append(title, close); inside.append(copy); box.append(bar, inside); document.body.append(box);
    close.addEventListener('click', () => box.close()); box.addEventListener('close', () => { box.remove(); b.focus(); });
    box.showModal(); close.focus();
  }));

  /* самопроверка: ответы живут только в этом браузере */
  const form = $('#check-form');
  if (form) {
    const KEY = 'fstec-sdlc-selfcheck', total = $$('.q', form).length;
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* причина: без записи начинаем сначала */ } if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = {};
    $$('input', form).forEach(i => { i.checked = saved[i.name] === i.value; });
    const paint = () => {
      const got = {}, firsts = [];
      $$('.q', form).forEach(box => {
        const on = $('input:checked', box), todo = $('.todo', box), dir = box.closest('fieldset').dataset.dir, d = got[dir] = got[dir] || { yes: 0, part: 0, no: 0, all: 0 }; d.all++;
        todo.hidden = !on || on.value === '2';
        if (on) { saved[on.name] = on.value; d[on.value === '2' ? 'yes' : on.value === '1' ? 'part' : 'no']++; if (on.value === '0' && firsts.length < 5) firsts.push(todo.textContent.replace(/^С чего начать:\s*/, '')); }
      });
      const n = Object.values(got).reduce((s, d) => s + d.yes + d.part + d.no, 0);
      $$('.bars li', form).forEach(li => { const d = got[li.dataset.dir]; $('b', li).textContent = d.yes + d.part + d.no ? 'да ' + d.yes + ' · частично ' + d.part + ' · нет ' + d.no : 'нет ответов'; const i = $('i', li); i.style.setProperty('--a', d.yes / d.all * 100 + '%'); i.style.setProperty('--b', (d.yes + d.part) / d.all * 100 + '%'); i.style.setProperty('--c', (d.yes + d.part + d.no) / d.all * 100 + '%'); });
      $('.state', form).textContent = n ? 'Отвечено ' + n + ' из ' + total + '.' : 'Ответьте на вопросы – здесь появится картина по шести направлениям.';
      const f = $('.first', form); f.hidden = !firsts.length; $('ol', f).replaceChildren(...firsts.map(t => { const li = document.createElement('li'); li.textContent = t; return li; }));
      try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* без хранилища ответы живут до закрытия вкладки */ }
    };
    form.addEventListener('change', paint);
    form.addEventListener('submit', e => e.preventDefault());
    form.addEventListener('click', e => {
      const act = e.target.dataset && e.target.dataset.act;
      if (act === 'print') print();
      if (act === 'reset') { saved = {}; $$('input', form).forEach(i => { i.checked = false; }); paint(); form.scrollIntoView(); }
    });
    paint();
  }

  /* тренировка: вопрос, потом ответ; порядок случайный, без повторов до конца круга */
  const drill = $('#drill');
  if (drill) {
    const cards = $$('.ask', drill), open = $('[data-act=open]', drill), count = $('.count', drill); let pool = cards, line = [], cur = cards[0], asked = 1;
    const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const state = () => { const on = !$('.a', cur).hidden; open.textContent = on ? 'Скрыть ответ' : 'Показать ответ'; count.textContent = 'вопрос ' + asked + ' из ' + pool.length; };
    const go = () => { if (!line.length) { line = shuffle(pool); if (line.length > 1 && line[0] === cur) line.push(line.shift()); asked = 0; } cur.hidden = true; $('.a', cur).hidden = true; cur = line.shift(); cur.hidden = false; asked++; state(); };
    drill.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'open') { const a = $('.a', cur); a.hidden = !a.hidden; state(); }
      else if (b.dataset.act === 'next') go();
      else if (b.classList.contains('chip')) { $$('.chip', drill).forEach(x => x.setAttribute('aria-pressed', String(x === b))); pool = cards.filter(c => !b.dataset.value || c.dataset.group === b.dataset.value); line = []; go(); }
    });
    line = shuffle(cards.slice(1)); state();
  }

  /* расписание: московское время, без календарной даты; проверка – ?now=10:15 */
  const lists = $$('[data-live]');
  if (lists.length) {
    const fixed = /^(\d{2}):(\d{2})$/.exec(new URLSearchParams(location.search).get('now') || '');
    const now = () => { if (fixed) return +fixed[1] * 60 + +fixed[2]; const d = new Date(Date.now() + 180 * 60000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
    const min = t => { const p = t.split(':'); return +p[0] * 60 + +p[1]; }, hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    const left = m => m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + m % 60 + ' мин' : '');
    const paint = () => lists.forEach(list => {
      const t = now(), items = $$('[data-from]', list), day = [min(items[0].dataset.from), min(items[items.length - 1].dataset.to)]; let cur = null, next = null;
      $$('.live-gap', list).forEach(g => g.remove());
      items.forEach(it => {
        const a = min(it.dataset.from), b = min(it.dataset.to), on = t >= a && t < b; it.classList.toggle('is-past', t >= b); it.classList.toggle('is-now', on);
        $$('.live-left,.live-progress', it).forEach(x => x.remove());
        if (on) { cur = it; const s = document.createElement('span'), p = document.createElement('span'); s.className = 'live-left'; s.textContent = 'идёт сейчас · ещё ' + left(b - t); p.className = 'live-progress'; p.style.setProperty('--done', ((t - a) / (b - a) * 100).toFixed(1) + '%'); $('.what', it).append(s); it.append(p); }
        else if (t < a && !next) next = it;
      });
      if (!cur && next && next !== items[0]) { const g = document.createElement('li'), s = min(next.dataset.from); g.className = 'live-gap'; const dot = document.createElement('span'); dot.className = 'live-gap-dot'; g.append(dot, 'Перерыв · продолжим в ' + hm(s) + ', через ' + left(s - t)); list.insertBefore(g, next); }
      const head = list.previousElementSibling, state = t < day[0] ? 'before' : t >= day[1] ? 'after' : 'now'; list.dataset.state = state;
      if (head && head.classList.contains('live-head')) { head.hidden = false; $('.live-clock', head).textContent = 'Сейчас ' + hm(t) + ' МСК' + (state === 'before' ? ' · начало в ' + hm(day[0]) : state === 'after' ? ' · занятия дня закончились' : ''); $('.live-day-bar', head).style.setProperty('--done', Math.max(0, Math.min(1, (t - day[0]) / (day[1] - day[0]))) * 100 + '%'); }
    });
    paint(); if (!fixed) setInterval(paint, 20000);
  }
})();
