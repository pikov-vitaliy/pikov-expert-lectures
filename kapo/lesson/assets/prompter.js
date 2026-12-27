/* Суфлёр преподавателя. Один и тот же файл открывается во втором окне с #show и показывает слушателям только слайды.
   Два раза в секунду это окно напоминает о себе: так суфлёр находит его после перезагрузки. */
(() => {
  'use strict';
  const D = JSON.parse(document.getElementById('talk').textContent), $ = s => document.querySelector(s), root = document.documentElement, body = document.body;
  const KEY = 'fstec-sdlc-prompter-' + D.n, slides = [...document.querySelectorAll('.thumb .slide')], thumb = $('.thumb'), total = D.slides.length;
  const num = (v, from, to) => Number.isFinite(v) && v >= from && v <= to ? v : 0, slide = n => Number.isInteger(n) && slides[n] ? n : 0;
  /* причина: память браузера бывает закрыта, а запись – испорчена или от другой колоды; негодное поле – как будто его не было */
  const load = () => { let k = null; try { k = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* начнём сначала */ } k = k || {}; const now = Date.now(); return { i: slide(k.i), fs: num(k.fs, 17, 60), only: k.only === true, t: num(k.t, 0, 1440), at: num(k.at, now - 4 * 3600000, now) }; }, keep = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch (e) { /* причина: место не запомнится, показ работает */ } };

  /* окно слушателей */
  if (location.hash.startsWith('#show')) {
    body.classList.add('show'); const mat = $('.screen .mat'); slides.forEach(s => mat.append(s));
    const fit = () => { mat.style.transform = 'translate(-50%,-50%) scale(' + Math.min(innerWidth / 1280, innerHeight / 720) + ')'; };
    const put = n => slides.forEach((s, k) => s.classList.toggle('on', k === n)); addEventListener('resize', fit); fit(); put(slide(+location.hash.slice(6))); document.title = 'Слайды: ' + D.title;
    addEventListener('message', e => { if (e.source === window.opener && e.data && e.data.kind === 'fstec-sdlc' && e.data.n === D.n && Number.isInteger(e.data.to) && slides[e.data.to]) { put(e.data.to); window.siteTheme.follow(e.data.theme); } });
    const ask = d => { if (window.opener) window.opener.postMessage({ kind: 'fstec-sdlc', n: D.n, step: d }, '*'); };
    addEventListener('keydown', e => { const d = { ArrowRight: 1, PageDown: 1, ' ': 1, ArrowLeft: -1, PageUp: -1 }[e.key]; if (d) { ask(d); e.preventDefault(); } else if ('fFаА'.includes(e.key)) { if (document.fullscreenElement) document.exitFullscreen(); else if (root.requestFullscreen) root.requestFullscreen().catch(() => { /* слайд и так занимает всё окно */ }); } });
    document.addEventListener('click', () => ask(1)); ask(0); setInterval(ask, 500, 0); return;
  }

  const list = $('.p-list'), find = $('.p-list input'), listBtn = $('[data-act=list]');
  let i = 0, screen = null, run = false, since = 0, spent = 0;
  const starts = []; D.slides.reduce((a, s) => { starts.push(a); return a + s.min; }, 0);
  const mm = m => { const s = Math.round(Math.abs(m) * 60); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const passed = () => spent + (run ? (Date.now() - since) / 60000 : 0);
  function send() { if (screen && !screen.closed) screen.postMessage({ kind: 'fstec-sdlc', n: D.n, to: i, theme: root.dataset.theme }, '*'); }
  function go(n) {
    i = Math.max(0, Math.min(total - 1, n)); const s = D.slides[i]; keep.i = i; save();
    slides.forEach((x, k) => x.classList.toggle('on', k === i));
    $('.p-head h1').textContent = (i + 1) + '. ' + s.title; $('.p-head p').textContent = s.block + ' · на слайд ' + String(s.min).replace('.', ',') + ' мин · по плану с ' + mm(starts[i]);
    $('.p-say').replaceChildren(...s.say.map(t => { const p = document.createElement('p'), m = /^\[(.*)\]$/s.exec(t); p.textContent = m ? m[1] : t; if (m) p.className = 'cue'; return p; }));
    $('.p-qa').hidden = !s.qa.length; $('.p-qa div').replaceChildren(...s.qa.flatMap(x => { const q = document.createElement('p'), b = document.createElement('b'), a = document.createElement('p'); b.textContent = x.q; q.append(b); a.textContent = x.a; return [q, a]; }));
    $('.p-no').hidden = !s.warn; $('.p-no div').textContent = s.warn || '';
    $('.p-pos').textContent = (i + 1) + ' / ' + total; $('.p-next').innerHTML = ''; const n1 = D.slides[i + 1], b = document.createElement('b'); b.textContent = n1 ? (i + 2) + '. ' + n1.title : 'это последний слайд'; $('.p-next').append('Дальше: ', b);
    document.querySelectorAll('.p-list li[data-i]').forEach(li => li.classList.toggle('on', +li.dataset.i === i)); scrollTo(0, 0); send(); tick();
  }
  function tick() {
    const c = $('.clock'), t = passed(), end = starts[i] + D.slides[i].min; $('.clock b').textContent = mm(t); c.classList.remove('late', 'early');
    let s = 'время не идёт'; if (run || t) { if (t > end + .5) { s = 'отстаём на ' + mm(t - end); c.classList.add('late'); } else if (t < starts[i] - .5) { s = 'опережаем на ' + mm(starts[i] - t); c.classList.add('early'); } else s = 'по плану, слайд до ' + mm(end); }
    $('.clock span').textContent = s;
  }
  const size = d => { keep.fs = Math.max(17, Math.min(60, (keep.fs || parseInt(getComputedStyle(body).getPropertyValue('--fs'), 10)) + d)); body.style.setProperty('--fs', keep.fs + 'px'); save(); };
  const act = {
    prev: () => go(i - 1), next: () => go(i + 1), less: () => size(-2), more: () => size(2),
    list: () => { list.hidden = !list.hidden; listBtn.setAttribute('aria-expanded', String(!list.hidden)); if (list.hidden) return listBtn.focus(); find.focus(); const on = $('.p-list .on'); if (on) on.scrollIntoView({ block: 'center' }); },
    only: b => { keep.only = body.classList.toggle('only'); b.setAttribute('aria-pressed', String(keep.only)); save(); fit(); },
    time: b => { if (run) spent = passed(); else since = Date.now(); run = !run; b.textContent = run ? 'Пауза' : 'Продолжить'; keep.t = spent; keep.at = run ? since : 0; save(); tick(); },
    zero: () => { run = false; spent = 0; keep.t = 0; keep.at = 0; save(); $('[data-act=time]').textContent = 'Старт'; tick(); },
    theme: () => window.siteTheme.flip(),
    screen: () => { screen = window.open(location.pathname + location.search + '#show-' + i, 'fstec-sdlc-show-' + D.n, 'popup,width=1280,height=760'); $('.p-help').hidden = !!screen; }
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (b) return act[b.dataset.act](b);
    const li = e.target.closest('.p-list li[data-i]'); if (li) { go(+li.dataset.i); act.list(); }
  });
  addEventListener('sitetheme', send);
  addEventListener('message', e => {
    const d = e.data; if (!e.source || e.source.opener !== window || !d || d.kind !== 'fstec-sdlc' || d.n !== D.n) return;
    screen = e.source; if ([1, -1].includes(d.step)) go(i + d.step); else send();
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); return act.list(); }
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input')) return;
    const k = e.key; if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.target.closest('button,summary,a'))) go(i + 1); else if (k === 'ArrowLeft' || k === 'PageUp') go(i - 1); else if (k === 'Home') go(0); else if (k === 'End') go(total - 1); else return; e.preventDefault();
  });
  find.addEventListener('input', e => {
    const w = e.target.value.toLowerCase().replace(/ё/g, 'е').split(/\s+/).filter(Boolean);
    document.querySelectorAll('.p-list li[data-i]').forEach(li => { const s = D.slides[+li.dataset.i], t = (s.title + ' ' + s.say.join(' ')).toLowerCase().replace(/ё/g, 'е'); li.hidden = !w.every(x => t.includes(x)); });
  });
  const fit = () => { const z = thumb.clientWidth / 1280; slides.forEach(s => { s.style.transform = 'scale(' + z + ')'; }); }; new ResizeObserver(fit).observe(thumb); fit();
  /* кнопки панели переносятся на новые строки: всё, что под ней, отступает на её действительную высоту */
  const bar = $('.p-bar'), room = () => root.style.setProperty('--bar', bar.getBoundingClientRect().height + 'px'); new ResizeObserver(room).observe(bar); room();
  if (keep.fs) size(0); if (keep.only) { body.classList.add('only'); $('[data-act=only]').setAttribute('aria-pressed', 'true'); }
  if (keep.t || keep.at) { spent = keep.t; if (keep.at) { run = true; since = keep.at; } $('[data-act=time]').textContent = run ? 'Пауза' : 'Продолжить'; }
  go(keep.i); setInterval(tick, 1000);
})();
