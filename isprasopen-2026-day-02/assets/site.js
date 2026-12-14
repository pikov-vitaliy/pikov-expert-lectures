(function () {
  'use strict';
  var root = document.documentElement, T = window.isprasTheme;
  var tb = document.getElementById('theme');
  if (T) { T.paint(); tb.addEventListener('click', function () { T.flip(); }); setInterval(function () { T.paint(); }, 60000); }

  // Слайды и речь / только слайды / только речь
  var modes = document.querySelectorAll('.modes button');
  function mode(m) { root.dataset.mode = m; modes.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.m === m)); }); }
  if (modes.length) {
    var need = location.hash.indexOf('#slide-') === 0 && root.dataset.mode === 'text' || location.hash && location.hash.indexOf('#slide-') !== 0 && root.dataset.mode === 'slides';
    mode(need ? 'all' : root.dataset.mode || 'all');
    modes.forEach(function (b) {
      b.addEventListener('click', function () {
        // место чтения не теряется: запоминаем ближайший видимый элемент
        var mid = null; document.querySelectorAll('.text > *').forEach(function (e) { if (!mid && e.offsetParent && e.getBoundingClientRect().bottom > 120) mid = e; });
        mode(b.dataset.m); try { localStorage.setItem('ispras-mode', b.dataset.m); } catch (e) { }
        while (mid && !mid.offsetParent) mid = mid.nextElementSibling;
        if (mid && window.scrollY > 600) mid.scrollIntoView({ block: 'start' });
      });
    });
    window.addEventListener('hashchange', function () { var e = document.getElementById(location.hash.slice(1)); if (e && !e.offsetParent) { mode('all'); e.scrollIntoView(); } });
  }

  // Оглавление: на узком экране свёрнуто, текущий раздел подсвечен
  var toc = document.querySelector('.toc details');
  if (toc) {
    if (window.matchMedia('(max-width:980px)').matches) toc.open = false;
    var links = {}, heads = [];
    toc.querySelectorAll('a').forEach(function (a) { var id = a.getAttribute('href').slice(1), h = document.getElementById(id); if (h) { links[id] = a; heads.push(h); } });
    var cur = null, tick = false;
    var mark = function () {
      tick = false; var now = null;
      heads.forEach(function (h) { if (h.offsetParent && h.getBoundingClientRect().top < 140) now = h; });
      var a = now && links[now.id]; if (a === cur) return;
      if (cur) { cur.classList.remove('on'); cur.removeAttribute('aria-current'); }
      cur = a; if (a) { a.classList.add('on'); a.setAttribute('aria-current', 'true'); var p = a.closest('.toc'); if (p.scrollHeight > p.clientHeight) { var r = a.getBoundingClientRect(), q = p.getBoundingClientRect(); if (r.top < q.top || r.bottom > q.bottom) p.scrollTop += r.top - q.top - q.height / 2; } }
    };
    addEventListener('scroll', function () { if (!tick) { tick = true; requestAnimationFrame(mark); } }, { passive: true }); mark();
  }

  // Слайд крупно
  var box = document.getElementById('box'), zs = [].slice.call(document.querySelectorAll('.zoom')), at = 0;
  if (box && zs.length && box.showModal) {
    var im = document.getElementById('box-i'), ti = document.getElementById('box-t');
    var show = function (i) { box.classList.remove('big'); at = (i + zs.length) % zs.length; im.src = zs[at].dataset.src; im.alt = zs[at].querySelector('img').alt; ti.textContent = zs[at].dataset.title; };
    zs.forEach(function (z, i) { z.addEventListener('click', function () { show(i); box.showModal(); }); });
    box.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { if (b.dataset.d) show(at + Number(b.dataset.d)); else box.close(); } else if (e.target === im) { box.classList.toggle('big'); } else if (e.target === box) box.close(); });
    box.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft') show(at - 1); });
    box.addEventListener('close', function () { var f = zs[at]; if (f.offsetParent) { f.focus({ preventScroll: true }); f.scrollIntoView({ block: 'nearest' }); } });
  }

  // Поиск по речи и слайдам
  var q = document.getElementById('q'), hits = document.getElementById('hits');
  if (q) {
    var norm = function (s) { return s.toLowerCase().replace(/ё/g, 'е'); };
    var run = function () {
      var data = window.ISPRAS, words = norm(q.value).split(/\s+/).filter(function (w) { return w.length > 1; });
      hits.textContent = ''; if (!data || !words.length) return;
      var stem = words.map(function (w) { return w.length > 6 ? w.slice(0, w.length - 2) : w.length > 4 ? w.slice(0, w.length - 1) : w; }), res = [];
      data.d.forEach(function (d) {
        var t = norm(d[2]), b = norm(d[3]), sc = 0;
        for (var i = 0; i < stem.length; i++) { var a = t.indexOf(stem[i]) >= 0, c = b.indexOf(stem[i]) >= 0; if (!a && !c) return; sc += a ? 6 : 1; }
        res.push([sc, d]);
      });
      res.sort(function (x, y) { return y[0] - x[0]; });
      var info = document.createElement('p'); info.textContent = res.length ? 'Найдено: ' + res.length + (res.length > 40 ? ', показаны первые 40' : '') : 'Ничего не найдено. Попробуйте одно слово или начало слова.'; hits.appendChild(info);
      if (!res.length) return;
      var ol = document.createElement('ol');
      res.slice(0, 40).forEach(function (r) {
        var d = r[1], li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), s = document.createElement('small'), p = document.createElement('span');
        a.href = d[0] + '.html#' + d[1]; b.textContent = d[2]; s.textContent = data.t[d[0]];
        var n = norm(d[3]), k = -1, len = 0; stem.forEach(function (w) { var j = n.indexOf(w); if (j >= 0 && (k < 0 || j < k)) { k = j; len = w.length; } });
        if (k >= 0) { var from = Math.max(0, k - 70); p.append((from ? '…' : '') + d[3].slice(from, k)); var m = document.createElement('mark'); m.textContent = d[3].slice(k, k + len); p.append(m, d[3].slice(k + len, k + 130) + '…'); } else p.textContent = d[3].slice(0, 150) + '…';
        a.append(b, s, p); li.append(a); ol.append(li);
      });
      hits.append(ol);
    };
    var timer; q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 150); });
    addEventListener('load', function () { if (q.value) run(); });
  }
})();
(function () {
  var d = document.getElementById('prog'); if (!d) return;
  document.addEventListener('click', function (e) { if (d.open && !d.contains(e.target)) d.open = false; });
  document.addEventListener('focusin', function (e) { if (d.open && !d.contains(e.target)) d.open = false; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && d.open) { d.open = false; d.querySelector('summary').focus(); } });
})();
