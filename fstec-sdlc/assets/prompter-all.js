/* Общий суфлёр: все занятия в одном файле. Тот же файл открывается во втором окне с #show и показывает слушателям только слайды.
   Время считается по расписанию занятий, московское, без календарной даты; проверка – ?now=10:15. Ключи памяти и сообщений свои: суфлёры к отдельным занятиям этот файл не слышат. */
(() => {
  'use strict';
  const D = JSON.parse(document.getElementById('talk').textContent), root = document.documentElement, body = document.body, KEY = 'fstec-sdlc-prompter-all', KIND = 'fstec-sdlc-all';
  const $ = (s, box = document) => box.querySelector(s), $$ = (s, box = document) => [...box.querySelectorAll(s)], slides = $$('.thumb .slide'), total = D.slides.length, VIEWS = ['slides', 'questions', 'norms', 'plan', 'materials'];

  /* окно слушателей: два раза в секунду напоминает о себе, так суфлёр находит его после перезагрузки */
  if (location.hash.startsWith('#show')) {
    body.classList.add('show'); const mat = $('.screen .mat'); slides.forEach(s => mat.append(s)); document.title = 'Слайды занятий';
    const fit = () => { mat.style.transform = 'translate(-50%,-50%) scale(' + Math.min(innerWidth / 1280, innerHeight / 720) + ')'; }, put = n => slides.forEach((s, k) => s.classList.toggle('on', k === n)), first = +location.hash.slice(6);
    addEventListener('resize', fit); fit(); put(slides[first] ? first : 0);
    addEventListener('message', e => { const d = e.data; if (e.source === window.opener && d && d.kind === KIND && Number.isInteger(d.to) && slides[d.to]) { put(d.to); window.siteTheme.follow(d.theme); } });
    const ask = step => { if (window.opener) window.opener.postMessage({ kind: KIND, step }, '*'); };
    addEventListener('keydown', e => { const d = { ArrowRight: 1, PageDown: 1, ' ': 1, ArrowLeft: -1, PageUp: -1 }[e.key]; if (d) { ask(d); e.preventDefault(); } else if ('fFаА'.includes(e.key)) { if (document.fullscreenElement) document.exitFullscreen(); else if (root.requestFullscreen) root.requestFullscreen().catch(() => { /* причина: полный экран запрещён, слайд и так занимает всё окно */ }); } });
    document.addEventListener('click', () => ask(1)); ask(0); setInterval(ask, 500, 0); return;
  }

  /* ---------- время ---------- */
  const MIN = 60000, DAY = 1440 * MIN, MSK = 180 * MIN, dayOf = t => Math.floor((t + MSK) / DAY) * DAY - MSK;
  const asked = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(new URLSearchParams(location.search).get('now') || ''), skew = asked ? dayOf(Date.now()) + (+asked[1] * 60 + +asked[2]) * MIN - Date.now() : 0;
  const now = () => Date.now() + skew, hm = t => { const m = Math.floor((t + MSK) / MIN) % 1440; return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
  const ms = m => { const s = Math.round(Math.abs(m) * 60); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const long = m => { m = Math.max(1, Math.ceil(m)); return m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + m % 60 + ' мин' : ''); };
  const about = m => m < 1 ? 'минуту' : long(Math.floor(m));
  D.lessons.forEach(L => { L.first = D.slides.findIndex(s => s.n === L.n); L.count = D.slides.filter(s => s.n === L.n).length; });
  const lessonOf = i => D.lessons.find(L => L.n === D.slides[i].n), starts = [];
  D.lessons.forEach(L => { let a = 0; for (let k = L.first; k < L.first + L.count; k++) { starts.push(a); a += D.slides[k].min; } L.min = a; });

  /* ---------- память ---------- */
  const whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, near = v => Number.isFinite(v) && Math.abs(v - now()) < DAY;
  /* свой ход занятия: со слайда from, с минуты t, время слайдов умножено на k, конец в end; через три часа после конца забывается */
  const goodShift = (L, o) => !!o && whole(o.from, L.first, L.first + L.count - 1) && near(o.t) && near(o.end) && Number.isFinite(o.k) && o.k > 0 && o.end > o.t && o.t <= now() + MIN && o.end > now() - 180 * MIN;
  const keep = (() => {
    let k = null; try { k = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* причина: память закрыта или запись испорчена – начинаем сначала */ }
    k = k && typeof k === 'object' ? k : {}; const old = k.shift && typeof k.shift === 'object' ? k.shift : {}, shift = {}; D.lessons.forEach(L => { if (goodShift(L, old[L.n])) shift[L.n] = old[L.n]; });
    return { i: whole(k.i, 0, total - 1) ? k.i : 0, view: VIEWS.includes(k.view) ? k.view : 'slides', fs: whole(k.fs, 17, 60) ? k.fs : 0, only: k.only === true, shift };
  })();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch (e) { /* причина: место не запомнится, показ работает */ } };

  /* ---------- ход занятий ---------- */
  function plan(L) { const o = keep.shift[L.n]; if (goodShift(L, o)) return { from: o.from, t: o.t, k: o.k, begin: o.t, end: o.end, own: true }; const d = dayOf(now()); return { from: L.first, t: d + L.start * MIN, k: 1, begin: d + L.start * MIN, end: d + L.end * MIN, own: false }; }
  /* начало слайда; null – слайд остался до места, с которого пересчитали */
  function begins(i) { const p = plan(lessonOf(i)); return i < p.from ? null : p.t + (starts[i] - starts[p.from]) * p.k * MIN; }
  const ends = i => begins(i) + D.slides[i].min * plan(lessonOf(i)).k * MIN;
  const running = () => { const t = now(), on = D.lessons.filter(L => { const p = plan(L); return t >= p.begin && t < p.end; }); return on.find(L => plan(L).own) || on[0] || null; };
  function due() { const L = running(), t = now(); if (!L) return -1; for (let k = L.first; k < L.first + L.count; k++) if (begins(k) !== null && t >= begins(k) && t < ends(k)) return k; return -1; }
  function dayLine(L) {
    const t = now(); if (L) return 'идёт занятие ' + L.n + ', ещё ' + long((plan(L).end - t) / MIN);
    const next = D.lessons.find(x => plan(x).begin > t); if (!next) return 'занятия дня закончились';
    const m = (t - dayOf(t)) / MIN, gap = D.pauses.find(p => m >= p.start && m < p.end), wait = 'занятие ' + next.n + ' через ' + long((plan(next).begin - t) / MIN); return gap && gap.after === next.n - 1 ? gap.name + ', ' + wait : wait;
  }
  function state(i) {
    const L = lessonOf(i), p = plan(L), t = now(), a = begins(i); if (t < p.begin) return ['занятие ' + L.n + ' начнётся в ' + hm(p.begin), '']; if (t >= p.end) return ['занятие ' + L.n + ' закончилось в ' + hm(p.end), ''];
    if (a === null) return ['этот слайд уже пройден', '']; if (t > ends(i) + MIN / 2) return ['отстаём на ' + about((t - ends(i)) / MIN), 'late']; if (t < a - MIN / 2) return ['опережаем на ' + about((a - t) / MIN), 'early']; return ['по плану, слайд до ' + hm(ends(i)), ''];
  }

  /* ---------- показ ---------- */
  const views = Object.fromEntries(VIEWS.map(v => [v, $('#v-' + v)])), btn = a => $('[data-act=' + a + ']'), rows = $$('.row'), told = $('.a-told'), items = $$('#v-questions .x-q[data-s]'), cards = $$('#v-norms .x-norm');
  let i = 0, view = 'slides', screen = null, from = null, shown = ''; const places = {};
  const send = () => { if (screen && !screen.closed) screen.postMessage({ kind: KIND, to: i, theme: root.dataset.theme }, '*'); };
  const say = t => { told.textContent = t; told.hidden = !t; };
  const el = (tag, text, cls) => { const x = document.createElement(tag); x.textContent = text; if (cls) x.className = cls; return x; };
  function times() {
    rows.forEach((r, k) => { const a = begins(k); $('time', r).textContent = a === null ? 'пройден' : hm(a); });
    $$('[data-at]').forEach(x => { const a = begins(+x.dataset.at); x.textContent = a === null ? 'уже пройден' : 'в ' + hm(a); });
    const p = plan(lessonOf(i)), a = begins(i), s = D.slides[i]; $('.s-time').textContent = 'на слайд ' + ms(s.min * p.k) + (a === null ? ', уже пройден' : ', по плану ' + hm(a) + '–' + hm(ends(i)));
  }
  function tick() {
    const t = now(), L = running(), [text, cls] = state(i), d = due(), p = plan(lessonOf(i)), m = (t - dayOf(t)) / MIN;
    const clock = $('.a-clock b'); clock.textContent = hm(t); clock.append(el('small', 'МСК')); const line = $('.a-state'); line.textContent = text; line.className = 'a-state ' + cls; $('.a-day').textContent = dayLine(L);
    btn('reset').hidden = !p.own; btn('start').hidden = p.own && t < p.end;                                             /* свой ход занятия: вместо «Начинаем сейчас» – «Сброс» */
    $('.a-line i').style.width = Math.max(0, Math.min(100, (t - p.begin) / (p.end - p.begin) * 100)) + '%';
    rows.forEach((r, k) => { const on = k === d; r.classList.toggle('due', on); $('strong', r).hidden = !on; });
    $$('.pause').forEach(x => { const g = D.pauses.find(y => y.after === +x.dataset.pause); $('strong', x).hidden = !!L || m < g.start || m >= g.end; });
    const now_ = JSON.stringify(D.lessons.map(x => plan(x).begin)); if (now_ !== shown) { shown = now_; times(); }          /* наступили другие сутки или истёк пересчёт */
  }
  function foot() {
    const s = view === 'slides', next = D.slides[i + 1]; btn('back').textContent = s ? '‹ Назад' : '‹ К слайду ' + (i + 1); btn('on').textContent = s ? 'Вперёд ›' : 'В начало'; btn('back').disabled = s && !i; btn('on').disabled = s && i === total - 1;
    btn('return').hidden = !(s && from); $('.a-next p').textContent = !s ? 'Слайд ' + (i + 1) + ' остался на месте' : next ? 'Дальше: ' + (i + 2) + '. ' + next.title + (next.n !== D.slides[i].n ? ' (занятие ' + next.n + ')' : '') : 'Это последний слайд';
  }
  function go(n) {
    const hot = document.activeElement; i = Math.max(0, Math.min(total - 1, n)); const s = D.slides[i]; keep.i = i; save();
    slides.forEach((x, k) => x.classList.toggle('on', k === i)); $('.a-pos b').textContent = i + 1; $('.a-pos small').textContent = 'занятие ' + s.n + ', слайд ' + s.i; $('.s-block').textContent = 'Занятие ' + s.n + ', слайд ' + s.i + ' · ' + s.block; $('.s-head h2').textContent = s.title;
    $('.s-say').replaceChildren(...s.say.map(t => { const m = /^\[([^]*)\]$/.exec(t); return el('p', m ? m[1] : t, m ? 'x-cue' : ''); }));
    const copy = (list, box) => { box.replaceChildren(...list.map(x => { const c = x.cloneNode(true); c.hidden = false; c.open = false; return c; })); return list.length; };
    $('.s-qa').hidden = !copy(items.filter(x => +x.dataset.s === i), $('.s-qa div')); $('.s-no').hidden = !s.warn; $('.s-no p').textContent = s.warn;
    const n2 = copy(cards.filter(x => x.dataset.s.split(' ').includes(String(i))), $('.s-norms div')); $('.s-norms').hidden = !n2; $('.s-norms summary').textContent = 'Нормы к слайду: ' + n2;
    rows.forEach((r, k) => { r.classList.toggle('x-cur', k === i); if (k === i) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current'); });
    if (view === 'slides') scrollTo(0, 0); foot(); times(); tick(); send();
    if (hot && hot.disabled) $('.s-head').focus({ preventScroll: true });                                               /* кнопка отключилась на краю: клавиатура остаётся на странице */
  }
  const head = () => getComputedStyle($('.a-top')).position === 'fixed' ? $('.a-top').offsetHeight : 0;
  function open(v, back) {
    if (v === view && !back) return scrollTo(0, 0); places[view] = scrollY; view = v; keep.view = v; save(); VIEWS.forEach(x => { views[x].hidden = x !== v; }); $$('.a-tabs button').forEach(b => { if (b.dataset.view === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (v !== 'slides') from = null; foot(); fit(); const at = v === 'plan' && !(v in places) ? scrollY + rows[i].getBoundingClientRect().top - head() - innerHeight / 4 : v === 'slides' ? 0 : places[v] || 0; scrollTo(0, Math.max(0, at));
  }
  function jump(n, b) { const was = view; go(n); open('slides'); from = was === 'slides' || was === 'plan' ? null : { view: was, b }; foot(); if (from) btn('return').textContent = { questions: '‹ К вопросу', norms: '‹ К норме', materials: '‹ К материалам' }[was]; $('.s-head').focus({ preventScroll: true }); }

  const size = d => { keep.fs = Math.max(17, Math.min(60, (keep.fs || parseInt(getComputedStyle(body).getPropertyValue('--fs'), 10)) + d)); body.style.setProperty('--fs', keep.fs + 'px'); save(); };
  const only = on => { keep.only = on; body.classList.toggle('only', on); btn('only').setAttribute('aria-pressed', String(on)); fit(); };
  const act = {
    where: () => open(view === 'plan' ? 'slides' : 'plan'), back: () => { if (view === 'slides') go(i - 1); else open('slides'); }, on: () => { if (view === 'slides') go(i + 1); else scrollTo(0, 0); },
    return: () => { const f = from; open(f.view, true); f.b.focus({ preventScroll: true }); },
    fit: () => {
      const L = lessonOf(i), p = plan(L), t = now(), rest = L.min - starts[i], left = (p.end - t) / MIN;
      if (t < p.begin || t >= p.end) { if (!btn('start').offsetParent) act.tools(btn('tools')); return say('Занятие ' + L.n + (t < p.begin ? ' начнётся в ' + hm(p.begin) : ' закончилось в ' + hm(p.end)) + '. Если вы ведёте его сейчас, нажмите «Начинаем сейчас».'); }
      keep.shift[L.n] = { from: i, t, k: left / rest, end: p.end }; save(); times(); tick();
      say('Пересчитано до ' + hm(p.end) + ': осталось ' + long(left) + ', слайдов ' + (L.first + L.count - i) + ', на этот – ' + ms(D.slides[i].min * left / rest) + '.' + (left < rest * .7 ? ' По плану на них нужно ' + long(rest) + ': что сократить, написано в «Материалах», в советах ведущему.' : ''));
    },
    start: () => { const L = lessonOf(i), t = now(), rest = L.min - starts[i]; keep.shift[L.n] = { from: i, t, k: 1, end: t + rest * MIN }; save(); times(); tick(); say('Занятие ' + L.n + ' идёт с ' + hm(t) + ' до ' + hm(t + rest * MIN) + (i > L.first ? ', начиная со слайда ' + D.slides[i].i : '') + '.'); btn('reset').focus(); },
    reset: () => { const L = lessonOf(i); delete keep.shift[L.n]; save(); times(); tick(); const p = plan(L); say('Занятие ' + L.n + ' снова по расписанию: ' + hm(p.begin) + '–' + hm(p.end) + '.'); btn('start').focus(); },
    tools: b => b.setAttribute('aria-expanded', String($('.a-tools').classList.toggle('open'))),
    screen: () => { screen = window.open(location.pathname + location.search + '#show-' + i, 'fstec-sdlc-show-all', 'popup,width=1280,height=760'); say(screen ? '' : 'Браузер не открыл второе окно. Разрешите всплывающие окна для этой страницы и нажмите ещё раз.'); },
    only: () => { only(!keep.only); save(); if (view !== 'slides') open('slides'); }, less: () => size(-2), more: () => size(2), theme: () => window.siteTheme.flip(),
    clear: b => { const f = $('input', b.parentElement); f.value = ''; f.dispatchEvent(new Event('input')); f.focus(); }
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; if (b.dataset.act !== 'fit' && b.dataset.act !== 'start' && b.dataset.act !== 'reset') say('');
    if (b.dataset.act) act[b.dataset.act](b); else if (b.dataset.view) open(b.dataset.view); else if (b.dataset.go) jump(+b.dataset.go, b);
  });
  addEventListener('sitetheme', send);
  addEventListener('message', e => { const d = e.data; if (!e.source || e.source.opener !== window || !d || d.kind !== KIND) return; screen = e.source; if ([1, -1].includes(d.step)) go(i + d.step); else send(); });
  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return; const field = e.target.closest('input'), k = e.key;
    if (k === 'Escape') { if (field && field.value) act.clear(field); else if (view !== 'slides') open('slides'); else return; return e.preventDefault(); }
    if (field) return; if (/^[1-5]$/.test(k)) { open(VIEWS[k - 1]); return e.preventDefault(); }
    if (view !== 'slides') return; if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.target.closest('button,summary,a'))) go(i + 1); else if (k === 'ArrowLeft' || k === 'PageUp') go(i - 1); else if (k === 'Home') go(0); else if (k === 'End') go(total - 1); else return; e.preventDefault();
  });
  let hand = null;
  addEventListener('touchstart', e => { hand = view === 'slides' && e.touches.length === 1 && !e.target.closest('.a-top,.a-nav,.s-more') ? e.touches[0] : null; }, { passive: true });
  addEventListener('touchend', e => { if (!hand) return; const u = e.changedTouches[0], x = hand.clientX - u.clientX, y = hand.clientY - u.clientY; hand = null; if (Math.abs(x) > 70 && Math.abs(x) > 2 * Math.abs(y)) go(i + (x > 0 ? 1 : -1)); }, { passive: true });

  /* ---------- поиск: должны встретиться все слова; номер пункта ищется целиком, 5.1 не находит 5.10 ---------- */
  const plain = s => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').replace(/\u2011/g, '-');
  const rule = w => { const n = /^(\d{1,2}|\d+(?:\.\d+)+)\.?$/.exec(w); if (!n) return t => t.includes(w); const r = new RegExp('(?:^|[^\\d.])' + n[1].replace(/\./g, '\\.') + '(?!\\d)'); return t => r.test(t); };
  VIEWS.slice(1).forEach(v => {
    const box = views[v], input = $('input', box), picks = $$('.picks button', box), list = $$('[data-item]', box), count = $('.x-count', box), texts = list.map(x => plain(x.textContent + (v === 'plan' ? ' ' + D.slides[+x.dataset.s].say.join(' ') : ''))); let pick = '';
    const apply = () => {
      const rules = plain(input.value).replace(/(^|\s)пп?\.\s*(?=\d)/g, '$1').split(/[\s,;]+/).filter(Boolean).map(rule); let n = 0;
      list.forEach((x, k) => { const g = x.closest('.group'), ok = (!pick || g.dataset.group === pick) && rules.every(f => f(texts[k])); x.hidden = !ok; n += ok; });
      $$('.group', box).forEach(g => { g.hidden = !$('[data-item]:not([hidden])', g); }); $$('.x-part,.pause', box).forEach(x => { x.hidden = rules.length > 0; }); $('.x-none', box).hidden = n > 0; count.textContent = rules.length || pick ? 'найдено ' + n + ' из ' + list.length : 'всего ' + list.length;
    };
    input.addEventListener('input', apply); picks.forEach(b => b.addEventListener('click', () => { pick = b.dataset.value; picks.forEach(x => x.setAttribute('aria-pressed', String(x === b))); apply(); }));
  });

  /* экран не гаснет, пока открыт суфлёр */
  const awake = () => { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').catch(() => { /* причина: браузер отказал, например при слабой батарее; суфлёр работает и так */ }); };
  document.addEventListener('visibilitychange', awake); awake();

  const thumb = $('.thumb'), zoom = () => { const z = thumb.clientWidth / 1280; if (z) slides.forEach(s => { s.style.transform = 'scale(' + z + ')'; }); }; new ResizeObserver(zoom).observe(thumb);
  function fit() { root.style.setProperty('--top', $('.a-top').offsetHeight + 'px'); root.style.setProperty('--low', $('.a-nav').offsetHeight + 'px'); }
  const sized = new ResizeObserver(fit); sized.observe($('.a-top')); sized.observe($('.a-nav'));
  if (keep.fs) size(0); if (keep.only) only(true); const was = keep.view; VIEWS.forEach(x => { views[x].hidden = x !== 'slides'; }); $('.a-tabs button').setAttribute('aria-current', 'page'); fit(); zoom(); go(keep.i); if (was !== 'slides') open(was); setInterval(tick, 500);
})();
