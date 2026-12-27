/* Живой маршрут запроса № 142. Данные – в <script id="route-data">, картинка уже на странице:
   без сценария и при «уменьшить движение» она стоит неподвижно со всеми отметками. */
(() => {
  'use strict';
  const box = document.querySelector('.route'); if (!box) return;
  const data = JSON.parse(document.getElementById('route-data').textContent);
  const $ = s => box.querySelector(s), steps = data.steps, calm = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 640px)');
  const card = { day: $('.rc-day'), proc: $('.rc-proc'), title: $('.rc-title'), text: $('.rc-text'), kind: $('.rc-kind'), pos: $('.rc-pos') };
  const cardBox = $('.route-card'), play = $('.rc-play'); let i = 0, on = false, seen = true, timer = 0, raf = 0, token = 0, over = false, view, at = null;
  const NS = 'http://www.w3.org/2000/svg';

  function pick() {
    const name = narrow.matches ? 'slim' : 'wide', svg = $('.route-' + name);
    view = { geo: data.geo[name], svg, ring: svg.querySelector('.ring'), back: svg.querySelector('.back'), tag: svg.querySelector('.tag') };
    view.len = view.ring.getTotalLength();
    at = null; marks();
  }
  const st = p => view.svg.querySelector('[data-p="' + p + '"]');
  function put(x, y, bad) { view.tag.removeAttribute('hidden'); view.tag.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')'); view.tag.classList.toggle('bad', !!bad); view.tag.classList.toggle('under', Math.abs(x - view.geo.stations['5.5'].x) < 70 && y < view.geo.top + 12); }

  /* Дорога от станции к станции: рядом и вперёд – по кольцу, иначе – внутренней линией, как возврат на доработку. */
  function road(a, b) {
    const g = view.geo, A = g.stations[a], B = g.stations[b], order = g.order, d = order.indexOf(b) - order.indexOf(a);
    if (A.side === 'rail' || B.side === 'rail') return null;
    if (B.side !== 'out' && A.side !== 'out' && ((d > 0 && d <= 3) || (b === '5.5' && order.indexOf(a) >= order.length - 2))) {
      const s0 = A.s, s1 = b === '5.5' ? view.len : B.s;
      return { len: s1 - s0, at: t => view.ring.getPointAtLength(s0 + (s1 - s0) * t), ring: true };
    }
    const lane = q => q.side === 'right' ? g.right - g.inner : q.side === 'left' ? g.left + g.inner : null, top = g.top + g.inner, k = 10;
    const la = lane(A), lb = lane(B); let pts = [[A.x, A.y]];
    if (la !== null) pts.push([la, A.y]);
    if (la !== lb) { if (la !== null) pts.push([la, top]); else pts.push([A.x, top]); if (lb !== null) pts.push([lb, top]); else pts.push([B.x, top]); }
    if (lb !== null) pts.push([lb, B.y]);
    pts.push([B.x, B.y]); pts = pts.filter((p, n) => !n || p[0] !== pts[n - 1][0] || p[1] !== pts[n - 1][1]);
    let path = 'M' + pts[0];
    for (let n = 1; n < pts.length; n++) {
      const p = pts[n], q = pts[n + 1];
      if (!q) { path += 'L' + p; break; }
      const u = pts[n - 1], cut = (f, to) => { const L = Math.hypot(to[0] - f[0], to[1] - f[1]) || 1, m = Math.min(k, L / 2); return [f[0] + (to[0] - f[0]) * m / L, f[1] + (to[1] - f[1]) * m / L]; };
      path += 'L' + cut(p, u) + 'Q' + p + ' ' + cut(p, q);
    }
    view.back.setAttribute('d', path); const L = view.back.getTotalLength();
    return { len: L, at: t => view.back.getPointAtLength(L * t) };
  }
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  function travel(to, bad, my) {
    return new Promise(done => {
      const B = view.geo.stations[to];
      if (B.side === 'rail') { view.tag.setAttribute('hidden', ''); at = null; return done(); }
      const r = at && at !== to ? road(at, to) : null; at = to;
      view.back.classList.toggle('show', !!(r && !r.ring)); view.back.classList.toggle('bad', !!bad);
      if (!r) { put(B.x, B.y, bad); return done(); }
      const ms = Math.min(1500, 420 + r.len * 1.7), t0 = performance.now();
      const step = now => {
        if (my !== token) return done();
        const t = Math.min(1, (now - t0) / ms), p = r.at(ease(t)); put(p.x, p.y, bad);
        t < 1 ? raf = requestAnimationFrame(step) : done();
      };
      raf = requestAnimationFrame(step);
    });
  }
  function mark(p, bad, fresh) { const s = st(p); s.classList.add('done'); s.classList.toggle('bad', !!bad); if (fresh) { s.classList.remove('hit'); void s.getBoundingClientRect(); s.classList.add('hit'); } }
  function marks() {
    view.svg.querySelectorAll('.st').forEach(s => s.classList.remove('done', 'bad', 'hit', 'cur'));
    for (let n = 0; n < i; n++) steps[n].p.forEach(p => mark(p, steps[n].bad));
  }
  function show(n) {
    const e = steps[n], q = e.p.length === 1 ? data.names[e.p[0]] : '';
    card.day.textContent = e.when; card.title.textContent = e.title; card.text.textContent = e.s; card.kind.textContent = e.label;
    card.proc.textContent = ''; e.p.forEach((p, k) => {
      const a = document.createElement('a'); a.href = data.base + '#p' + p.replace('.', '-'); a.textContent = q ? p + ' ' + q : p; card.proc.append(k ? ' ' : '', a);
    });
    if (!e.p.length) card.proc.textContent = 'Вопрос на развилке';
    card.pos.textContent = (n + 1) + ' из ' + steps.length; $('.rc-bar').style.setProperty('--done', ((n + 1) / steps.length * 100) + '%');
    box.dataset.kind = e.kind; box.classList.toggle('is-bad', !!e.bad);
  }
  async function run(n, quick) {
    const my = ++token; clearTimeout(timer); cancelAnimationFrame(raf); i = n; marks(); show(n);
    view.svg.querySelectorAll('.cur').forEach(s => s.classList.remove('cur'));
    const e = steps[n];
    for (const p of e.p) {
      if (quick || calm.matches) { at = null; const B = view.geo.stations[p]; if (B.side !== 'rail') { put(B.x, B.y, e.bad); at = p; } }
      else await travel(p, e.bad, my);
      if (my !== token) return;
      view.svg.querySelectorAll('.cur').forEach(s => s.classList.remove('cur')); st(p).classList.add('cur'); mark(p, e.bad, true);
    }
    next(my, 1500 + e.s.length * 13);
  }
  /* карточка не меняется под мышью и пока в ней фокус; кнопка, нажатая мышью, показ не держит */
  const held = () => { const a = document.activeElement; return over || (cardBox.contains(a) && a.matches('a,:focus-visible')); };
  function next(my, ms) {
    clearTimeout(timer); if (!on || !seen || held()) return;
    timer = setTimeout(() => { if (my === token && on && seen && !held()) run((i + 1) % steps.length); }, ms);
  }
  function set(v) {
    on = v; play.setAttribute('aria-pressed', String(!v)); play.setAttribute('aria-label', v ? 'Остановить движение' : 'Продолжить движение'); box.classList.toggle('is-on', v);
    v ? next(token, 500) : clearTimeout(timer);
  }
  $('.rc-prev').onclick = () => { set(false); run((i + steps.length - 1) % steps.length, true); };
  $('.rc-next').onclick = () => { set(false); run((i + 1) % steps.length); };
  play.onclick = () => set(!on);
  cardBox.addEventListener('pointerenter', () => { over = true; clearTimeout(timer); });
  cardBox.addEventListener('pointerleave', () => { over = false; next(token, 900); });
  cardBox.addEventListener('focusout', () => next(token, 900));
  narrow.addEventListener('change', () => { pick(); run(i, true); });
  calm.addEventListener('change', () => set(!calm.matches && on));
  document.addEventListener('visibilitychange', () => { seen = !document.hidden; seen ? next(token, 600) : clearTimeout(timer); });
  new IntersectionObserver(x => { seen = x[0].isIntersecting && !document.hidden; seen ? next(token, 600) : clearTimeout(timer); }, { threshold: .15 }).observe(box);
  pick(); box.classList.add('is-live');
  if (calm.matches) { set(false); run(data.still, true); } else { set(true); run(0); }
})();
