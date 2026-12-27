/* Занятие КАПО: схема крупно и живое расписание. Взято из движка занятий, своё – только печать. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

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

  /* на бумаге ответы и подсказки раскрыты, после печати всё как было */
  let opened = [];
  addEventListener('beforeprint', () => { opened = $$('details.qa:not([open]),.task details:not([open])'); opened.forEach(d => { d.open = true; }); });
  addEventListener('afterprint', () => { opened.forEach(d => { d.open = false; }); opened = []; });
})();
