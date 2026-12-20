/* Плеер страницы materials/video.html. Исходник: сборщик страницы встраивает этот файл целиком.
   Устройство: звучит и идёт всегда один элемент видео, им управляет один «движок» (Engine).
   Без окна показа это видео на странице. С окном показа движок работает в самом окне показа,
   а страница становится пультом: держит прямую ссылку на движок окна (window.RV), все кнопки
   и клавиши вызывают его методы, а кадр, время и текст к слайду рисуются только из его снимка
   состояния. Своего видео у пульта в это время нет, поэтому разойтись нечему. */
(function () {
  'use strict';
  var D = JSON.parse(document.getElementById('vdata').textContent);
  var $ = function (i) { return document.getElementById(i); }, body = document.body;
  var BUILD = String(D.build || ''), MODES = { l1: [0], l2: [1], both: [0, 1] };
  var SCREEN = /[?&]screen=1(&|$)/.test(location.search);

  function tc(s) {
    s = Math.max(0, Math.floor(s + 0.001));
    var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
    return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + x).slice(-2);
  }
  function clamp(x, a, b) { return Math.max(a, Math.min(x, b)); }
  // Ошибка в получателе снимка не должна ни остановить плеер, ни пропасть: она уходит в консоль браузера.
  function report(e) { setTimeout(function () { throw e; }, 0); }

  /* ---------- движок: один элемент видео, один набор состояний ---------- */
  function Engine(video, role) {
    var mode = 'l1', plan = MODES.l1, pi = 0;
    var pend = null;      // цель перемотки, пока видео до неё не дошло: { t, done }
    var lastT = 0;        // последнее известное время, для повтора после сбоя сети
    var ended = false, failed = false, waiting = false, blocked = false;
    var gen = 0, listener = null, id = Math.random().toString(36).slice(2), solo = null;
    try { solo = new BroadcastChannel('reverse-video-solo'); } catch (e) { solo = null; }

    function L() { return D.lectures[plan[pi]]; }
    function offset(k) { var s = 0; for (var i = 0; i < k; i++) s += D.lectures[plan[i]].dur; return s; }
    function has() { return !!video.getAttribute('src'); }
    function time() {
      if (pend) return pend.t;
      if (ended) return L().dur;
      if (has() && video.readyState >= 1 && !failed) return Math.min(video.currentTime, L().dur);
      return lastT;
    }
    function slideAt(t) { var s = L().slides, i = 0; while (i + 1 < s.length && s[i + 1].t <= t + 0.05) i++; return i; }
    function snapshot() {
      var t = time();
      return {
        build: BUILD, role: role, mode: mode, plan: plan.slice(), pi: pi, lec: L().id,
        t: t, g: offset(pi) + t, total: offset(plan.length), slide: slideAt(t),
        paused: video.paused || ended || failed || !has(), ended: ended, failed: failed, blocked: blocked,
        waiting: !failed && !ended && has() && (waiting || video.seeking || video.readyState < 1),
        volume: video.volume, muted: video.muted, full: !!video.ownerDocument.fullscreenElement
      };
    }
    function emit() { if (listener) { try { listener(snapshot()); } catch (e) { report(e); } } }
    function applyPend() {
      if (!pend || pend.done || !has() || video.readyState < 1) return;
      var max = Math.max(0, (isFinite(video.duration) ? video.duration : L().dur) - 0.05);
      pend.done = true;
      try { video.currentTime = Math.min(pend.t, max); } catch (e) { pend.done = false; }
    }
    function settle() { if (pend && pend.done && !video.seeking && video.readyState >= 1) pend = null; }
    function play() {
      var g = gen, p = null;
      blocked = false;
      try { p = video.play(); } catch (e) { p = null; }
      if (p && p.then) p.then(null, function (e) {
        if (g !== gen) return;
        if (e && e.name === 'NotAllowedError') blocked = true;
        emit();
      });
    }
    function load(k, t, autoplay) {
      gen++;
      pi = clamp(k, 0, plan.length - 1);
      var url = new URL(L().url, location.href).href, fresh = failed || video.src !== url;
      ended = false; failed = false; waiting = false; blocked = false;
      pend = { t: clamp(t, 0, Math.max(0, L().dur - 0.05)), done: false };
      lastT = pend.t;
      if (fresh) video.src = url;
      applyPend();
      if (autoplay) play(); else if (!video.paused) video.pause();
      emit();
    }
    function seekTo(k, t) {
      var keep = !video.paused && !ended && !failed;
      if (k !== pi || failed || !has()) { load(k, t, keep); return; }
      ended = false;
      pend = { t: clamp(t, 0, Math.max(0, L().dur - 0.05)), done: false };
      lastT = pend.t;
      applyPend();
      emit();
    }
    function seekGlobal(g) {
      g = clamp(g, 0, Math.max(0, offset(plan.length) - 0.25));
      var k = 0;
      while (k + 1 < plan.length && g >= offset(k + 1)) k++;
      seekTo(k, g - offset(k));
    }
    function step(d) {
      var t = time(), s = L().slides, i = slideAt(t);
      if (d > 0) {
        if (i + 1 < s.length) seekTo(pi, s[i + 1].t);
        else if (pi + 1 < plan.length) seekTo(pi + 1, 0);
        return;
      }
      // «назад»: сначала к началу текущего слайда, а если он только начался – к предыдущему
      if (t - s[i].t > 3 || (i === 0 && pi === 0)) { seekTo(pi, i === 0 ? 0 : s[i].t); return; }
      if (i > 0) { seekTo(pi, i === 1 ? 0 : s[i - 1].t); return; }
      var p = D.lectures[plan[pi - 1]].slides;
      seekTo(pi - 1, p[p.length - 1].t);
    }
    function toggle() {
      if (failed) { load(pi, lastT, true); return; }
      if (ended) { load(0, 0, true); return; }
      if (!has()) return;
      if (video.paused) play(); else video.pause();
      emit();
    }
    // Смена набора: если идущая лекция входит в новый набор, время и пуск/пауза сохраняются.
    function setMode(m) {
      if (!MODES[m]) m = 'l1';
      var cur = plan[pi], next = MODES[m], j = next.indexOf(cur);
      mode = m; plan = next;
      if (j >= 0 && has() && !failed && !ended) { pi = j; emit(); return; }
      load(0, 0, false);
    }
    // done: показ уже был досмотрен до конца (так его передают между страницей и окном показа)
    function open(m, k, t, autoplay, done) {
      if (!MODES[m]) m = 'l1';
      mode = m; plan = MODES[m];
      if (!done) { load(k || 0, t || 0, !!autoplay); return; }
      var last = plan.length - 1;
      load(last, D.lectures[plan[last]].dur, false);
      ended = true;
      emit();
    }
    function goTo(m, k, t) { open(m, k, t, !video.paused && !ended && !failed && has()); }
    function suspend() {
      gen++;
      pend = null; ended = false; failed = false; waiting = false; blocked = false;
      video.pause();
      video.removeAttribute('src');
      video.load();
    }

    function on(n, f) { video.addEventListener(n, f); }
    on('loadedmetadata', function () { applyPend(); emit(); });
    ['seeking', 'volumechange', 'play', 'emptied', 'durationchange'].forEach(function (n) { on(n, emit); });
    on('loadeddata', function () { settle(); emit(); });
    on('timeupdate', function () {
      settle();
      if (!pend && has() && video.readyState >= 1) lastT = video.currentTime;
      emit();
    });
    on('seeked', function () { settle(); if (video.readyState >= 3) waiting = false; emit(); });
    on('canplay', function () { waiting = false; settle(); emit(); });
    on('playing', function () {
      waiting = false; blocked = false;
      if (solo) solo.postMessage({ id: id });
      emit();
    });
    on('pause', function () { waiting = false; emit(); });
    on('waiting', function () { if (!video.paused) waiting = true; emit(); });
    on('stalled', function () { if (!video.paused && video.readyState < 3) waiting = true; emit(); });
    on('ended', function () {
      if (!video.ended || !has()) return;
      if (pi + 1 < plan.length) { load(pi + 1, 0, true); return; }
      video.pause();
      pend = null; ended = true;
      emit();
    });
    on('error', function () {
      if (!has() || !video.error) return;
      failed = true; ended = false; waiting = false;
      emit();
    });
    video.ownerDocument.addEventListener('fullscreenchange', emit);
    // Звук только из одного места: если это же видео запустили в другой вкладке, здесь пауза.
    if (solo) solo.onmessage = function (e) { if (e.data && e.data.id !== id && has() && !video.paused) video.pause(); };

    return {
      snapshot: snapshot, toggle: toggle, step: step, seekTo: seekTo, seekGlobal: seekGlobal,
      setMode: setMode, open: open, goTo: goTo, suspend: suspend, video: video,
      stop: function () { video.pause(); },
      setVolume: function (x) {
        x = clamp(+x || 0, 0, 1);
        video.volume = x;
        if (x > 0) video.muted = false;
      },
      setMuted: function (b) { video.muted = !!b; },
      listen: function (f) { listener = f; }
    };
  }

  /* ---------- окно показа ---------- */
  if (SCREEN) {
    body.classList.add('screen');
    document.title = 'Показ: видео лекций';
    var sv = $('sv'), stage = $('screen'), note = $('snote'), begin = $('sbegin'), hint = $('sh');
    var eng = Engine(sv, 'screen'), out = null, gone = null, started = false, seen = null, slow = 0, fixed = '';
    var say = function (t) { if (note.textContent !== t) note.textContent = t; note.hidden = !t; };
    var paint = function (s) {
      begin.hidden = !s.blocked;
      if (!s.waiting || fixed || s.failed || s.ended) { clearTimeout(slow); slow = 0; }
      if (fixed) { say(fixed); return; }
      if (s.failed) { say('Видео не загрузилось. Проверьте сеть и нажмите пробел: загрузка повторится с этого места.'); return; }
      if (s.ended) { say('Показ завершён.'); return; }
      if (s.waiting) {
        // О загрузке окно пишет через две секунды ожидания, чтобы надпись не мигала у слушателей; прежнее сообщение убирается сразу.
        if (note.textContent !== 'Загружается видео…') say('');
        if (!slow) slow = setTimeout(function () { slow = 0; if (!fixed) say('Загружается видео…'); }, 2000);
        return;
      }
      say('');
    };
    eng.listen(function (s) {
      paint(s);
      // Пульт не принял снимок: показать ошибку и постучаться к нему заново (knock ниже).
      if (out) { try { out(s); } catch (e) { out = null; gone = null; seen = null; report(e); } }
    });
    window.RV = {
      build: BUILD,
      started: function () { return started; },
      start: function (o) {
        started = true; fixed = '';
        eng.setVolume(o.volume); eng.setMuted(o.muted);
        eng.open(o.mode, o.pi, o.t, o.play, o.ended);
      },
      attach: function (onState, onGone) { out = onState; gone = onGone; },
      detach: function () { out = null; gone = null; },
      snapshot: eng.snapshot, toggle: eng.toggle, step: eng.step, seekTo: eng.seekTo, seekGlobal: eng.seekGlobal,
      setMode: eng.setMode, goTo: eng.goTo, setVolume: eng.setVolume, setMuted: eng.setMuted, stop: eng.stop, video: sv
    };
    var full = function () {
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      var p = stage.requestFullscreen ? stage.requestFullscreen() : null;
      if (p && p.then) p.then(null, function () { /* браузер не дал полный экран */ });
    };
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyF') { full(); e.preventDefault(); return; }
      if (!started) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { eng.step(1); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { eng.step(-1); e.preventDefault(); }
      else if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { eng.toggle(); e.preventDefault(); }
    });
    // Щелчок – пуск и пауза, двойной – во весь экран: два его щелчка гасят друг друга, состояние прежнее.
    stage.addEventListener('click', function (e) { if (e.target !== begin && started) eng.toggle(); });
    stage.addEventListener('dblclick', function (e) { if (e.target !== begin) full(); });
    begin.addEventListener('click', function () { begin.blur(); eng.toggle(); });
    window.addEventListener('pagehide', function () {
      var s = eng.snapshot(), f = gone;
      eng.stop(); out = null; gone = null;
      // причина: окно закрывается, пульта может уже не быть; на этот случай он сам следит за свойством closed
      if (f) { try { f(s); } catch (e) { /* см. причину выше */ } }
    });
    setTimeout(function () { hint.classList.add('off'); }, 6000);
    var STALE = 'Страница с видео обновилась. Закройте это окно, обновите страницу с видео (Ctrl+F5) и откройте окно показа заново.';
    var want = (/[?&]b=([^&]*)/.exec(location.search) || [])[1];
    if (want !== BUILD) { fixed = STALE; say(fixed); return; }
    // Окно показа само находит свой пульт, в том числе после обновления страницы пульта.
    var knock = function () {
      try {
        var o = window.opener;
        if (!o || o.closed || typeof o.__rvAttach !== 'function' || !o.__rvPage || o.__rvPage === seen) return;
        var r = o.__rvAttach(window);
        if (r === true) { seen = o.__rvPage; if (fixed) { fixed = ''; paint(eng.snapshot()); } }
        else if (r === 'build') { seen = o.__rvPage; fixed = STALE; clearTimeout(slow); slow = 0; say(fixed); }
      } catch (e) {
        // Страница-пульт ушла на другой сайт: браузер закрыл к ней доступ, показ идёт сам, стук повторится.
        // Любая другая ошибка – сбой подключения, её надо видеть.
        if (!e || e.name !== 'SecurityError') report(e);
      }
    };
    knock();
    setInterval(knock, 300);
    setTimeout(function () {
      if (!started) { fixed = 'Это окно показа. Откройте страницу с видео и нажмите «Открыть видео в отдельном окне».'; say(fixed); }
    }, 5000);
    return;
  }

  /* ---------- страница: плеер и пульт ---------- */
  var v = $('v'), player = $('player'), frame = $('frame'), mirror = $('mirror'), seek = $('seek'), vol = $('vol');
  var ink = mirror.getContext ? mirror.getContext('2d', { alpha: false }) : null;
  var local = Engine(v, 'page'), remote = null, win = null, pending = null, lastS = null;
  var drag = false, byPointer = false, shownMode = '', shownKey = '';
  var KEY = 'reverse-video-place';
  var hold = 0; // до этого времени страница ждёт, не подключится ли заново уже открытое окно показа
  function E() { return remote || local; }
  function toggle() { if (!remote && Date.now() < hold) return; E().toggle(); }
  function help(t) { var e = $('pophelp'); e.textContent = t || ''; e.hidden = !t; }
  function setHash(m) {
    // причина: браузер вправе отказать в смене адреса (частые вызовы, страница из файла); якорь – удобство, плеер от него не зависит
    try { history.replaceState(null, '', '#' + m); } catch (e) { /* см. причину выше */ }
  }

  function chapters(s) {
    var ol = $('chap'); ol.textContent = '';
    s.plan.forEach(function (k, j) {
      var l = D.lectures[k];
      if (s.plan.length > 1) { var h = document.createElement('li'); h.className = 'lec'; h.textContent = 'Лекция ' + l.id + '. ' + l.title; ol.appendChild(h); }
      l.slides.forEach(function (sl, i) {
        var li = document.createElement('li'), b = document.createElement('button');
        li.dataset.k = i; li.dataset.lec = l.id; b.type = 'button';
        var a = document.createElement('span'); a.textContent = tc(sl.t);
        var n = document.createElement('b'); n.textContent = sl.n;
        var x = document.createElement('i'); x.style.fontStyle = 'normal'; x.textContent = sl.title;
        b.appendChild(a); b.appendChild(n); b.appendChild(x);
        b.addEventListener('click', function () { E().seekTo(j, i === 0 ? 0 : sl.t); });
        li.appendChild(b); ol.appendChild(li);
      });
    });
  }
  function statusText(s) {
    if (s.failed) return 'Видео не загрузилось. Проверьте сеть и нажмите «Повторить»: загрузка продолжится с этого места.';
    if (s.blocked) return remote ? 'Браузер ждёт нажатия в окне показа: щёлкните по нему или нажмите в нём пробел.' : 'Браузер не начал воспроизведение сам. Нажмите «Пуск».';
    if (s.ended) return 'Показ завершён.';
    if (s.waiting) return 'Загрузка видео…';
    return '';
  }
  var drawn = '';
  function draw() {
    if (!remote || !ink) return;
    try {
      var x = remote.video;
      // Сменился файл или он не загрузился: кадр прежней лекции стирается, пока нет нового.
      if (x && (x.currentSrc !== drawn || x.error)) { drawn = x.currentSrc; ink.fillRect(0, 0, mirror.width, mirror.height); }
      if (x && x.readyState >= 2 && !x.error) ink.drawImage(x, 0, 0, mirror.width, mirror.height);
    } catch (e) { /* причина: кадр берётся из чужого окна, оно может закрываться в эту секунду; пропущенный кадр дорисуется следующим */ }
  }
  // Всё, что видно на странице, берётся только из снимка состояния того движка, который сейчас играет.
  function render(s) {
    lastS = s;
    body.classList.toggle('console', !!remote);
    if (s.mode !== shownMode) {
      shownMode = s.mode; shownKey = '';
      [].forEach.call(document.querySelectorAll('.choices button'), function (b) { b.setAttribute('aria-pressed', b.dataset.mode === s.mode ? 'true' : 'false'); });
      chapters(s);
      seek.max = String(Math.floor(s.total));
    }
    var l = D.lectures[s.plan[s.pi]], sl = l.slides[s.slide], key = s.mode + ':' + l.id + ':' + s.slide;
    if (key !== shownKey) {
      shownKey = key;
      $('pos').textContent = 'Лекция ' + l.id + ' · слайд ' + sl.n + ' · с ' + tc(sl.t);
      $('nowh').textContent = sl.title;
      var box = $('say'); box.textContent = '';
      sl.say.forEach(function (p) { var e = document.createElement('p'); e.textContent = p; box.appendChild(e); });
      box.scrollTop = 0;
      var nx = l.slides[s.slide + 1] || (s.plan[s.pi + 1] !== undefined ? D.lectures[s.plan[s.pi + 1]].slides[0] : null);
      $('next').textContent = nx ? 'Дальше: слайд ' + nx.n + '. ' + nx.title : 'Последний слайд';
      [].forEach.call(document.querySelectorAll('.chapters li[data-k]'), function (li) {
        li.classList.toggle('on', +li.dataset.lec === l.id && +li.dataset.k === s.slide);
      });
    }
    if (!drag) {
      seek.value = String(Math.floor(s.g));
      seek.setAttribute('aria-valuetext', tc(s.g) + ' из ' + tc(s.total));
    }
    var tl = tc(s.g) + ' / ' + tc(s.total);
    if ($('tm').textContent !== tl) $('tm').textContent = tl;
    $('goto').hidden = !drag;
    var label = s.ended ? 'С начала' : s.failed ? 'Повторить' : s.paused ? 'Пуск' : 'Пауза';
    if ($('pp').textContent !== label) $('pp').textContent = label;
    frame.classList.toggle('paused', s.paused);
    var quiet = s.muted || s.volume === 0, ml = quiet ? 'Звук выкл.' : 'Звук вкл.';
    if ($('mute').textContent !== ml) $('mute').textContent = ml;
    $('mute').setAttribute('aria-pressed', quiet ? 'false' : 'true');
    if (document.activeElement !== vol) vol.value = String(Math.round(s.volume * 100));
    var st = statusText(s);
    if ($('status').textContent !== st) $('status').textContent = st;
    var tg = s.full ? 'Окно показа во весь экран · здесь без звука' : 'Идёт в окне показа · здесь без звука';
    if (remote && $('tag').textContent !== tg) $('tag').textContent = tg;
    var fl = document.fullscreenElement === player ? 'Выйти из полного экрана' : 'Во весь экран';
    if ($('fs').textContent !== fl) $('fs').textContent = fl;
    var pl = remote ? 'Вернуть видео на страницу' : 'Открыть видео в отдельном окне';
    if ($('pop').textContent !== pl) $('pop').textContent = pl;
    draw();
  }

  /* окно показа: открыть, принять, вернуть */
  function openScreen() {
    if (remote) { back(remote.snapshot(), true); return; }
    if (pending) { if (!pending.win.closed) pending.win.focus(); return; }
    var w = null;
    try { w = window.open(location.pathname + '?screen=1&b=' + encodeURIComponent(BUILD), 'reverse-video-screen', 'popup,width=1280,height=760'); } catch (e) { w = null; }
    if (!w || w.closed) {
      help('Окно не открылось: браузер заблокировал всплывающие окна. Разрешите их для этого сайта и нажмите кнопку ещё раз. Видео можно смотреть и на этой странице.');
      return;
    }
    help('');
    pending = { win: w, at: Date.now() };
  }
  // Окно показа вызывает это само: при открытии и после обновления страницы-пульта.
  window.__rvPage = Math.random().toString(36).slice(2) + Date.now().toString(36);
  window.__rvAttach = function (w) {
    var rv = null;
    try { rv = w.RV; } catch (e) { rv = null; }
    if (!rv || rv.build !== BUILD) {
      help('Окно показа открыто с другой версии страницы. Закройте его, обновите эту страницу (Ctrl+F5) и откройте окно заново.');
      return 'build';
    }
    var bind = function () { rv.attach(function (snap) { if (remote === rv) render(snap); }, function (snap) { if (remote === rv) back(snap, false); }); };
    if (remote) { if (win !== w) return false; bind(); return true; }
    var s = local.snapshot();
    pending = null; win = w; remote = rv; hold = 0;
    local.suspend();
    bind();
    if (!rv.started()) rv.start({ mode: s.mode, pi: s.pi, t: s.t, play: !s.paused, ended: s.ended, volume: s.volume, muted: s.muted });
    help('');
    shownKey = '';
    render(rv.snapshot());
    setHash(lastS.mode);
    return true;
  };
  function back(s, closeWin) {
    var rv = remote, w = win;
    remote = null; win = null;
    if (rv && w && !w.closed) { rv.detach(); rv.stop(); }
    if (closeWin && w && !w.closed) w.close();
    local.setVolume(s.volume); local.setMuted(s.muted);
    local.open(s.mode, s.pi, s.t, !s.paused, s.ended);
    shownKey = '';
    render(local.snapshot());
  }
  setInterval(function () {
    if (remote && (!win || win.closed)) back(lastS && lastS.role === 'screen' ? lastS : local.snapshot(), false);
    if (pending && pending.win.closed) pending = null;
    if (pending && Date.now() - pending.at > 12000) {
      pending = null;
      help('Окно показа не ответило. Закройте его, обновите эту страницу (Ctrl+F5) и откройте окно заново.');
    }
    if (remote && lastS && !lastS.paused) draw();
  }, 250);
  v.addEventListener('play', function () { if (remote) v.pause(); });

  /* органы управления */
  function fullscreen() {
    if (document.fullscreenElement) { document.exitFullscreen(); return; }
    if (player.requestFullscreen) { var p = player.requestFullscreen(); if (p && p.then) p.then(null, function () { /* браузер не дал полный экран */ }); }
    else if (v.webkitEnterFullscreen && v.readyState >= 1) v.webkitEnterFullscreen();
  }
  // Во весь экран органы управления лежат поверх нижнего края кадра; через три секунды покоя они становятся
  // невидимыми (и на паузе тоже, чтобы не закрывать низ слайда), но остаются на месте: фокус клавиатуры
  // не теряется, первая же клавиша действует. Показывают их движение мыши, клавиша или касание. Нажатие
  // кнопки мыши само панель не показывает: пока она спрятана, щелчок и двойной щелчок целиком достаются кадру.
  // Пока полосу времени или громкость держат мышью, панель не прячется, а три секунды отсчитываются заново
  // с момента, когда мышь отпустили.
  var idleTimer = 0, held = false, downOnControl = false;
  function wake() {
    player.classList.remove('idle');
    clearTimeout(idleTimer);
    if (document.fullscreenElement !== player) return;
    idleTimer = setTimeout(function () {
      if (drag || held) { wake(); return; }
      if (document.fullscreenElement === player) player.classList.add('idle');
    }, 3000);
  }
  player.addEventListener('pointerdown', function (e) {
    held = !player.classList.contains('idle');
    downOnControl = !!(e.target.closest && e.target.closest('button, input'));
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { window.addEventListener(n, function () { if (held) { held = false; wake(); } }); });
  player.addEventListener('pointermove', wake);
  player.addEventListener('click', function (e) { if (e.pointerType === 'touch' || e.pointerType === 'pen') wake(); });
  document.addEventListener('keydown', wake);
  document.addEventListener('fullscreenchange', function () { wake(); if (lastS) render(E().snapshot()); });
  $('pp').addEventListener('click', toggle);
  $('prev').addEventListener('click', function () { E().step(-1); });
  $('next-b').addEventListener('click', function () { E().step(1); });
  $('pop').addEventListener('click', openScreen);
  $('fs').addEventListener('click', fullscreen);
  $('tofront').addEventListener('click', function () { if (win && !win.closed) win.focus(); });
  $('mute').addEventListener('click', function () {
    var s = E().snapshot();
    if (s.muted || s.volume === 0) { if (s.volume === 0) E().setVolume(0.5); E().setMuted(false); }
    else E().setMuted(true);
  });
  vol.addEventListener('input', function () { E().setVolume(+vol.value / 100); });
  [].forEach.call(document.querySelectorAll('.choices button'), function (b) {
    b.addEventListener('click', function () { E().setMode(b.dataset.mode); setHash(b.dataset.mode); });
  });
  // Пока полосу тянут, рядом со временем видна цель («к 1:05:00»); само время по-прежнему берётся из снимка.
  seek.addEventListener('input', function () {
    drag = true;
    $('goto').textContent = 'к ' + tc(+seek.value);
    $('goto').hidden = false;
  });
  seek.addEventListener('change', function () {
    drag = false;
    E().seekGlobal(+seek.value);
    if (byPointer) { byPointer = false; seek.blur(); }
  });
  seek.addEventListener('blur', function () { drag = false; if (lastS) render(E().snapshot()); });
  // С клавиатуры полоса времени шагает по 10 секунд (шаг в 1 с на трёх часах незаметен).
  seek.addEventListener('keydown', function (e) {
    var d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 10 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -10 : 0;
    if (!d || !lastS || e.ctrlKey || e.metaKey || e.altKey) return;
    E().seekGlobal(lastS.g + d);
    e.preventDefault();
  });
  // После мыши фокус с органов управления снимается: пробел и стрелки остаются клавишами плеера.
  [seek, vol].forEach(function (r) {
    r.addEventListener('pointerdown', function () { byPointer = true; });
    r.addEventListener('pointerup', function () { setTimeout(function () { if (byPointer) { byPointer = false; drag = false; r.blur(); } }, 0); });
  });
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('button') : null;
    if (b && e.detail > 0) b.blur();
  });
  // Щелчок по кадру – пуск и пауза, двойной – во весь экран: два его щелчка гасят друг друга.
  // Во весь экран панель лежит поверх кадра и может появиться посреди щелчка, поэтому там щелчком по картинке
  // считается любой щелчок в плеере, который начался не на кнопке или ползунке и не пришёлся на них.
  function onPicture(e) {
    if (frame.contains(e.target)) return true;
    if (document.fullscreenElement !== player || downOnControl) return false;
    return !(e.target.closest && e.target.closest('button, input'));
  }
  player.addEventListener('click', function (e) { if (onPicture(e)) toggle(); });
  player.addEventListener('dblclick', function (e) { if (onPicture(e) && !remote) fullscreen(); });
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { E().step(1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { E().step(-1); e.preventDefault(); }
    else if (e.code === 'Space' && tag !== 'BUTTON' && tag !== 'A') { toggle(); e.preventDefault(); }
    else if (e.code === 'KeyF' && !remote) { fullscreen(); e.preventDefault(); }
  });

  /* место: адрес с якорем и возврат после обновления страницы */
  function fromHash() {
    var m = /^#(l1|l2|both)?-?(?:slide-(\d{1,3}))?$/.exec(location.hash);
    if (!m || (!m[1] && !m[2])) return null;
    if (!m[2]) return { mode: m[1], pi: 0, t: 0, slide: false };
    var n = +m[2], hit = null;
    D.lectures.forEach(function (l, li) { l.slides.forEach(function (s, si) { if (s.n === n) hit = { li: li, t: si === 0 ? 0 : s.t }; }); });
    if (!hit) return m[1] ? { mode: m[1], pi: 0, t: 0, slide: false } : null;
    var mode = m[1] && MODES[m[1]].indexOf(hit.li) >= 0 ? m[1] : 'l' + (hit.li + 1);
    return { mode: mode, pi: MODES[mode].indexOf(hit.li), t: hit.t, slide: true };
  }
  function savePlace() {
    if (!lastS) return;
    // причина: хранилище браузера бывает выключено или переполнено; тогда страница не вспомнит место после обновления, плеер работает как обычно
    try { sessionStorage.setItem(KEY, JSON.stringify({ mode: lastS.mode, pi: lastS.pi, t: Math.round(lastS.t * 100) / 100, ended: !!lastS.ended, live: !!remote || Date.now() < hold })); } catch (e) { /* см. причину выше */ }
  }
  function savedPlace() {
    try {
      var o = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (o && MODES[o.mode] && o.pi >= 0 && o.pi < MODES[o.mode].length && o.t >= 0 && o.t <= D.lectures[MODES[o.mode][o.pi]].dur) return o;
    } catch (e) { /* причина: хранилище выключено или запись в нём испорчена; место не восстановится, показ начнётся по адресу страницы */ }
    return null;
  }
  window.addEventListener('pagehide', savePlace);
  setInterval(savePlace, 5000);
  window.addEventListener('hashchange', function () {
    var h = fromHash();
    if (!h) return;
    if (h.slide) E().goTo(h.mode, h.pi, h.t); else E().setMode(h.mode);
  });
  local.listen(function (s) { if (!remote) render(s); });
  var h0 = fromHash(), s0 = savedPlace(), start = h0 && h0.slide ? h0 : null;
  if (!start) {
    var m0 = h0 ? h0.mode : (s0 ? s0.mode : 'l1');
    start = s0 && s0.mode === m0 ? s0 : { mode: m0, pi: 0, t: 0 };
  }
  // Страницу обновили при открытом окне показа: оно подключится само за долю секунды. До тех пор пуск здесь
  // не действует, иначе звук на мгновение пошёл бы из двух окон.
  if (s0 && s0.live) {
    hold = Date.now() + 2500;
    help('Ищу открытое окно показа…');
    setTimeout(function () { if (!remote && $('pophelp').textContent === 'Ищу открытое окно показа…') help(''); }, 2500);
  }
  local.open(start.mode, start.pi, start.t, false, !!start.ended);
})();
