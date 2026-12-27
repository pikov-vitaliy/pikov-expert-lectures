/* Просмотр слайдов: на странице занятия (рядом – рассказ) и в полном окне для показа. Адрес #slide-N, клавиши, обзор, касания.
   Окно слайдов, открытое со страницы занятия, листается вместе с ней, а номер слайда решает страница. Окно листает у себя сразу и просит о том же страницу;
   у каждой просьбы свой номер, и окно слушает только ответ на последнюю – поэтому встречные нажатия сходятся на одном слайде.
   Два раза в секунду окно напоминает о себе: так страница находит его после перезагрузки. */
(() => {
  'use strict';
  const box = document.querySelector('[data-deck]'); if (!box) return;
  const $ = s => box.querySelector(s), slides = [...box.querySelectorAll('.slide')], says = [...document.querySelectorAll('[data-say]')], stage = $('.stage'), mat = $('.mat');
  const root = document.documentElement, full = $('[data-act=full]'), grid = $('[data-act=grid]'), pos = $('.d-pos'), pick = $('select'); let i = 0;
  const W = 1280, H = 720, solo = box.classList.contains('solo'), main = solo ? window.opener : null;
  let win = null, id = 0, wait = false, placed = false; // id – последняя просьба окна, wait – ответа на неё ещё нет, placed – место на странице уже выбрано
  const tell = () => { const w = solo ? main : win; if (w && !w.closed) w.postMessage({ kind: 'fstec-sdlc-deck', deck: box.dataset.deck, to: i, id, wait, theme: root.dataset.theme }, '*'); };
  function fit() { if (box.classList.contains('is-grid')) return; const z = Math.min(stage.clientWidth / W, stage.clientHeight / H); mat.style.transform = 'translate(-50%,-50%) scale(' + z + ')'; }
  function go(n, focus, quiet) {
    i = Math.max(0, Math.min(slides.length - 1, n)); slides.forEach((s, k) => s.classList.toggle('on', k === i)); says.forEach((s, k) => { s.hidden = k !== i; });
    const edge = !i ? $('[data-act=prev]') : i === slides.length - 1 ? $('[data-act=next]') : null; if (edge && edge === document.activeElement) focus = true; // кнопка сейчас отключится
    pos.textContent = (i + 1) + ' / ' + slides.length; $('[data-act=prev]').disabled = !i; $('[data-act=next]').disabled = i === slides.length - 1;
    const o = [...pick.options].filter(x => +x.value <= i + 1).pop(); if (o) pick.value = o.value;
    if (location.hash !== '#slide-' + (i + 1)) history.replaceState(null, '', '#slide-' + (i + 1));
    if (focus) stage.focus({ preventScroll: true });
    if (quiet) return;
    placed = true; if (main) { id = Math.random(); wait = true; } tell();
  }
  const isFull = () => document.fullscreenElement === box || box.classList.contains('wide'), pressed = () => {
    const on = isFull(); full.setAttribute('aria-pressed', String(on)); fit();
    for (let x = box; x !== document.body; x = x.parentElement) for (const y of x.parentElement.children) if (y !== x) y.inert = on; // под показом нечего выбирать клавишей Tab
    if (!box.contains(document.activeElement)) (on ? stage : full).focus({ preventScroll: true });
  };
  const wide = on => { box.classList.toggle('wide', on); pressed(); };
  const act = {
    prev: () => go(i - 1), next: () => go(i + 1),
    full: () => { if (box.classList.contains('wide')) wide(false); else if (isFull()) document.exitFullscreen(); else if (box.requestFullscreen) box.requestFullscreen({ navigationUI: 'hide' }).catch(() => wide(true)); else wide(true); },
    grid: () => { const on = box.classList.toggle('is-grid'); grid.setAttribute('aria-pressed', String(on)); mat.style.transform = ''; if (on) slides[i].scrollIntoView({ block: 'center' }); else fit(); },
    window: () => { const url = box.dataset.deck + '#slide-' + (i + 1); win = window.open(url, 'fstec-sdlc-slides', 'popup,width=1280,height=760'); if (win) win.focus(); else location.href = url; }
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (b) return act[b.dataset.act]();
    if (box.classList.contains('is-grid')) { const s = e.target.closest('.slide'); if (s) { act.grid(); go(slides.indexOf(s), true); } }
  });
  pick.addEventListener('change', () => go(+pick.value - 1, true));
  addEventListener('message', e => {
    const d = e.data, w = e.source; if (!w || (solo ? w !== main : w.opener !== window) || !d || d.kind !== 'fstec-sdlc-deck' || d.deck !== box.dataset.deck || !Number.isInteger(d.to) || !slides[d.to]) return;
    if (solo) { window.siteTheme.follow(d.theme); if (d.id !== id) return; wait = false; if (d.to !== i) go(d.to, false, true); return; }
    if (d.to !== i && (d.wait === true ? d.id !== id : !placed)) go(d.to, false, true); // страница, открытая без номера слайда, продолжает с того, который видят слушатели
    win = w; id = d.id; tell();
  });
  if (!solo) addEventListener('sitetheme', tell);
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && box.classList.contains('wide')) return wide(false);
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input,select,textarea,summary')) return;
    if (!solo && !box.contains(document.activeElement) && !isFull()) return;
    const k = e.key, onButton = e.target.closest('button,a');
    if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !onButton)) go(i + 1);
    else if (k === 'ArrowLeft' || k === 'PageUp') go(i - 1);
    else if (k === 'Home') go(0); else if (k === 'End') go(slides.length - 1);
    else if ('fFаА'.includes(k)) act.full(); else if ('oOщЩ'.includes(k)) act.grid();
    else if (k === 'Escape' && box.classList.contains('is-grid')) act.grid(); else return;
    e.preventDefault();
  });
  let t = null;
  stage.addEventListener('touchstart', e => { t = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  stage.addEventListener('touchend', e => { if (!t || box.classList.contains('is-grid')) return; const u = e.changedTouches[0], x = t.clientX - u.clientX, y = t.clientY - u.clientY; t = null; if (Math.abs(x) > 46 && Math.abs(x) > Math.abs(y) * 1.5) go(i + (x > 0 ? 1 : -1)); }, { passive: true });
  const fromHash = quiet => {
    let h = ''; try { h = decodeURIComponent(location.hash); } catch (e) { /* причина: адрес с испорченным %-кодом – не номер слайда */ }
    const m = /^#slide-(\d+)$/.exec(h); if (m) { go(+m[1] - 1, false, quiet); placed = true; } return !!m;
  };
  addEventListener('hashchange', () => { if (fromHash()) box.scrollIntoView({ block: 'nearest' }); });
  document.addEventListener('fullscreenchange', pressed);
  new ResizeObserver(fit).observe(stage); fit();
  const start = location.hash; if (!fromHash(true)) { go(0, false, true); history.replaceState(null, '', start || location.pathname + location.search); }
  if (main) { tell(); setInterval(tell, 500); }
})();
