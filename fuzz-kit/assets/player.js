/* The lecture player of lecture.html.
One video element plays at a time and one Engine runs it. When the lecture is in a separate window, the engine
lives there and this page becomes the remote: buttons and keys call that engine through window.RV, and the
picture, time and text come from its snapshots. The remote has no video of its own, so the two cannot drift apart. */
(function () {
  'use strict';
  var D = JSON.parse(document.getElementById('vdata').textContent);
  var $ = function (i) { return document.getElementById(i); }, body = document.body;
  var BUILD = String(D.build || ''), MODES = { l1: [0] };
  var SCREEN = /[?&]screen=1(&|$)/.test(location.search);

  function tc(s) {
    s = Math.max(0, Math.floor(s + 0.001));
    var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
    return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + x).slice(-2);
  }
  function clamp(x, a, b) { return Math.max(a, Math.min(x, b)); }
  // An error in a snapshot listener must not stop the player or get lost: it goes to the console.
  function report(e) { setTimeout(function () { throw e; }, 0); }

  /* ---------- engine: one video element, one state ---------- */
  function Engine(video, role) {
    var mode = 'l1', plan = MODES.l1, pi = 0;
    var pend = null;      // where a seek is going until the video gets there: { t, done }
    var lastT = 0;        // last known time, for a retry after a network failure
    var ended = false, failed = false, waiting = false, blocked = false;
    var gen = 0, listener = null, id = Math.random().toString(36).slice(2), solo = null;
    try { solo = new BroadcastChannel('lecture-solo'); } catch (e) { solo = null; }

    // A closing window pauses its video by itself before anyone hears of it. Such a pause is not the viewer's choice.
    var ours = false, cut = 0, asked = 0, mine = false;
    function halt() { if (!video.paused) ours = true; video.pause(); }

    function L() { return D.lectures[plan[pi]]; }
    function offset(k) { var s = 0; for (var i = 0; i < k; i++) s += D.lectures[plan[i]].dur; return s; }
    function has() { return !!video.getAttribute('src'); }
    function time() {
      if (pend) return pend.t;
      if (ended) return L().dur;
      if (has() && video.readyState >= 1 && !failed) return Math.min(video.currentTime, L().dur);
      return lastT;
    }
    function slideAt(t) { var s = L().slides, i = 0; while (i + 1 < s.length && s[i + 1].t <= t + 0.011) i++; return i; }
    function snapshot() {
      var t = time();
      return {
        build: BUILD, role: role, mode: mode, plan: plan.slice(), pi: pi, lec: L().id,
        t: t, g: offset(pi) + t, total: offset(plan.length), slide: slideAt(t),
        paused: video.paused || ended || failed || !has(), ended: ended, failed: failed, blocked: blocked,
        cut: video.paused && Date.now() - cut < 1000,
        waiting: !failed && !ended && has() && (waiting || video.seeking || video.readyState < 1),
        until: until, volume: video.volume, muted: video.muted, full: !!video.ownerDocument.fullscreenElement
      };
    }
    var until = null;    // the second where a single section ends; null – play to the end
    function edge() {
      if (until === null || video.paused || pend || video.currentTime < until - 0.06) return;
      var stop = until;
      halt(); until = null;
      // The event may come a little late: keep the picture and the text on the last slide of the section.
      if (video.currentTime > stop - 0.05) seekTo(pi, stop - 0.05);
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
      blocked = false; asked = Date.now(); mine = video.paused;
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
      if (autoplay) play(); else if (!video.paused) halt();
      emit();
    }
    // Where the section that ends at this second begins.
    function opening(stop) {
      var s = L().slides, i = s.length - 1;
      while (i > 0 && s[i].t >= stop) i--;
      while (i > 0 && s[i - 1].part === s[i].part) i--;
      return i ? s[i].t : 0;
    }
    // Play one section: from its first slide to the first slide of the next one.
    function section(from, to) { until = null; seekTo(0, from); until = to; if (video.paused) play(); }
    function seekTo(k, t) {
      if (until !== null && (t >= until || t < opening(until))) until = null;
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
      // back: to the start of this slide, or to the previous one if this one has just started
      if (t - s[i].t > 3 || (i === 0 && pi === 0)) { seekTo(pi, i === 0 ? 0 : s[i].t); return; }
      if (i > 0) { seekTo(pi, i === 1 ? 0 : s[i - 1].t); return; }
      var p = D.lectures[plan[pi - 1]].slides;
      seekTo(pi - 1, p[p.length - 1].t);
    }
    function toggle() {
      if (failed) { load(pi, lastT, true); return; }
      if (ended) { load(0, 0, true); return; }
      if (!has()) return;
      if (video.paused) play(); else halt();
      emit();
    }
    // A change of playlist keeps the time and play/pause if the current lecture is in the new one.
    function setMode(m) {
      if (!MODES[m]) m = 'l1';
      var cur = plan[pi], next = MODES[m], j = next.indexOf(cur);
      mode = m; plan = next;
      if (j >= 0 && has() && !failed && !ended) { pi = j; emit(); return; }
      load(0, 0, false);
    }
    // done: it has already been watched to the end (passed between the page and the window)
    // stop: where the chosen section ends, null – no section is chosen
    function open(m, k, t, autoplay, done, stop) {
      if (!MODES[m]) m = 'l1';
      until = typeof stop === 'number' ? stop : null;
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
      until = null;
      pend = null; ended = false; failed = false; waiting = false; blocked = false;
      halt();
      video.removeAttribute('src');
      video.load();
    }

    function on(n, f) { video.addEventListener(n, f); }
    on('loadedmetadata', function () { applyPend(); emit(); });
    ['seeking', 'volumechange', 'play', 'emptied', 'durationchange'].forEach(function (n) { on(n, emit); });
    on('loadeddata', function () { settle(); emit(); });
    on('timeupdate', function () {
      settle();
      edge();
      if (!pend && has() && video.readyState >= 1) lastT = video.currentTime;
      emit();
    });
    on('seeked', function () { settle(); if (video.readyState >= 3) waiting = false; emit(); });
    on('canplay', function () { waiting = false; settle(); emit(); });
    on('play', function () { if (!mine) asked = Date.now(); mine = false; });  // started by the browser's own buttons
    on('playing', function () {
      cut = 0;
      waiting = false; blocked = false;
      if (solo) solo.postMessage({ id: id, at: asked });
      emit();
    });
    on('pause', function () { if (!ours) cut = Date.now(); ours = false; waiting = false; emit(); });
    on('waiting', function () { if (!video.paused) waiting = true; emit(); });
    on('stalled', function () { if (!video.paused && video.readyState < 3) waiting = true; emit(); });
    on('ended', function () {
      if (!video.ended || !has()) return;
      if (pi + 1 < plan.length) { load(pi + 1, 0, true); return; }
      halt();
      pend = null; ended = true;
      emit();
    });
    on('error', function () {
      if (!has() || !video.error) return;
      failed = true; ended = false; waiting = false;
      emit();
    });
    video.ownerDocument.addEventListener('fullscreenchange', emit);
    // Sound from one place only: pause here if the same video starts in another tab.
    // The video that was asked to play last goes on; of two asked at the same moment, the one with the greater id. So a late
    // message from a window that has just been closed stops nothing. A page opened before this rule sends no time and wins.
    if (solo) solo.onmessage = function (e) {
      var other = e.data;
      if (!other || other.id === id || !has() || video.paused) return;
      if (other.at == null || other.at > asked || (other.at === asked && other.id > id)) halt();
    };

    return {
      snapshot: snapshot, toggle: toggle, step: step, section: section, seekTo: seekTo, seekGlobal: seekGlobal,
      setMode: setMode, open: open, goTo: goTo, suspend: suspend, video: video,
      stop: function () { halt(); },
      setVolume: function (x) {
        x = clamp(+x || 0, 0, 1);
        video.volume = x;
        if (x > 0) video.muted = false;
      },
      setMuted: function (b) { video.muted = !!b; },
      listen: function (f) { listener = f; }
    };
  }

  /* ---------- separate window ---------- */
  if (SCREEN) {
    body.classList.add('screen');
    document.title = 'Lecture video';
    var sv = $('sv'), stage = $('screen'), note = $('snote'), begin = $('sbegin'), hint = $('sh');
    var eng = Engine(sv, 'screen'), out = null, gone = null, started = false, seen = null, slow = 0, fixed = '';
    var say = function (t) { if (note.textContent !== t) note.textContent = t; note.hidden = !t; };
    var paint = function (s) {
      begin.hidden = !s.blocked;
      if (!s.waiting || fixed || s.failed || s.ended) { clearTimeout(slow); slow = 0; }
      if (fixed) { say(fixed); return; }
      if (s.failed) { say('The video did not load. Check your connection and press Space to try again from here.'); return; }
      if (s.ended) { say('The lecture is over.'); return; }
      if (s.waiting) {
        // “Loading” appears after two seconds so it does not flicker; an old message goes away at once.
        if (note.textContent !== 'Loading the video…') say('');
        if (!slow) slow = setTimeout(function () { slow = 0; if (!fixed) say('Loading the video…'); }, 2000);
        return;
      }
      say('');
    };
    eng.listen(function (s) {
      paint(s);
      // The remote refused a snapshot: report it and knock again (see knock below).
      if (out) { try { out(s); } catch (e) { out = null; gone = null; seen = null; report(e); } }
    });
    window.RV = {
      build: BUILD,
      started: function () { return started; },
      start: function (o) {
        started = true; fixed = '';
        eng.setVolume(o.volume); eng.setMuted(o.muted);
        eng.open(o.mode, o.pi, o.t, o.play, o.ended, o.until);
      },
      attach: function (onState, onGone) { out = onState; gone = onGone; },
      detach: function () { out = null; gone = null; },
      snapshot: eng.snapshot, toggle: eng.toggle, step: eng.step, section: eng.section, seekTo: eng.seekTo, seekGlobal: eng.seekGlobal,
      setMode: eng.setMode, goTo: eng.goTo, setVolume: eng.setVolume, setMuted: eng.setMuted, stop: eng.stop, video: sv
    };
    var full = function () {
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      var p = stage.requestFullscreen ? stage.requestFullscreen() : null;
      if (p && p.then) p.then(null, function () { /* reason: the browser refused full screen; the video keeps playing */ });
    };
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyF') { full(); e.preventDefault(); return; }
      if (!started) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { eng.step(1); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { eng.step(-1); e.preventDefault(); }
      else if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { eng.toggle(); e.preventDefault(); }
    });
    // A click plays or pauses, a double click goes full screen: its two clicks cancel out.
    stage.addEventListener('click', function (e) { if (e.target !== begin && started) eng.toggle(); });
    stage.addEventListener('dblclick', function (e) { if (e.target !== begin) full(); });
    begin.addEventListener('click', function () { begin.blur(); eng.toggle(); });
    window.addEventListener('pagehide', function () {
      var s = eng.snapshot(), f = gone;
      eng.stop(); out = null; gone = null;
      // reason: the window is closing and the remote may be gone; the remote watches the closed property itself
      if (f) { try { f(s); } catch (e) { /* see the reason above */ } }
    });
    setTimeout(function () { hint.classList.add('off'); }, 6000);
    var STALE = 'The lecture page has been updated. Close this window, reload the page (Ctrl+F5), and open the window again.';
    var want = (/[?&]b=([^&]*)/.exec(location.search) || [])[1];
    if (want !== BUILD) { fixed = STALE; say(fixed); return; }
    // The window finds its remote by itself, even after the remote page is reloaded.
    var knock = function () {
      try {
        var o = window.opener;
        if (!o || o.closed || typeof o.__rvAttach !== 'function' || !o.__rvPage || o.__rvPage === seen) return;
        var r = o.__rvAttach(window);
        if (r === true) { seen = o.__rvPage; if (fixed) { fixed = ''; paint(eng.snapshot()); } }
        else if (r === 'build') { seen = o.__rvPage; fixed = STALE; clearTimeout(slow); slow = 0; say(fixed); }
      } catch (e) {
        // The remote went to another site: no access to it, the lecture goes on, knocking continues.
        // Any other error is a connection failure and has to be seen.
        if (!e || e.name !== 'SecurityError') report(e);
      }
    };
    knock();
    setInterval(knock, 300);
    setTimeout(function () {
      if (!started) { fixed = 'This window shows the lecture. Go to the lecture page and choose “Open in a separate window.”'; say(fixed); }
    }, 5000);
    return;
  }

  /* ---------- page: player and remote ---------- */
  var v = $('v'), player = $('player'), frame = $('frame'), mirror = $('mirror'), seek = $('seek'), vol = $('vol');
  var ink = mirror.getContext ? mirror.getContext('2d', { alpha: false }) : null;
  var local = Engine(v, 'page'), remote = null, win = null, pending = null, lastS = null;
  var drag = false, byPointer = false, shownMode = '', shownKey = '';
  var KEY = 'fuzz-day-video-place';
  var hold = 0; // until then the page waits for an open window to reconnect
  function E() { return remote || local; }
  function toggle() { if (!remote && Date.now() < hold) return; E().toggle(); }
  function help(t) { var e = $('pophelp'); e.textContent = t || ''; e.hidden = !t; }
  function setHash(m) {
    // reason: the browser may refuse to change the address; the anchor is a convenience, the player does not need it
    try { history.replaceState(null, '', '#' + m); } catch (e) { /* see the reason above */ }
  }

  function chapters(s) {
    var ol = $('chap'); ol.textContent = '';
    s.plan.forEach(function (k, j) {
      var l = D.lectures[k];
      if (s.plan.length > 1) { var h = document.createElement('li'); h.className = 'lec'; h.textContent = l.title; ol.appendChild(h); }
      l.slides.forEach(function (sl, i) {
        if (!i || l.slides[i - 1].part !== sl.part) { var g = document.createElement('li'), only = document.createElement('button'), end = null; g.className = 'lec'; g.textContent = sl.part;
          for (var q = i + 1; q < l.slides.length && end === null; q++) if (l.slides[q].part !== sl.part) end = l.slides[q].t;
          only.type = 'button'; only.className = 'plain only'; only.textContent = 'Play this section'; only.setAttribute('aria-label', 'Play this section: ' + sl.part);
          only.addEventListener('click', function () { E().section(i === 0 ? 0 : sl.t, end); player.scrollIntoView({ block: 'nearest' }); });
          g.appendChild(only); ol.appendChild(g); }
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
    if (s.failed) return 'The video did not load. Check your connection and choose “Try again.” It will pick up from here.';
    if (s.blocked) return remote ? 'The browser is waiting for you. Click the other window or press Space there.' : 'Your browser did not start the video. Choose “Play.”';
    if (s.ended) return 'The lecture is over.';
    if (s.waiting) return 'Loading…';
    return '';
  }
  var drawn = '';
  function draw() {
    if (!remote || !ink) return;
    try {
      var x = remote.video;
      // A new file or a failed one: clear the old frame until there is a new one.
      if (x && (x.currentSrc !== drawn || x.error)) { drawn = x.currentSrc; ink.fillRect(0, 0, mirror.width, mirror.height); }
      if (x && x.readyState >= 2 && !x.error) ink.drawImage(x, 0, 0, mirror.width, mirror.height);
    } catch (e) { /* reason: the frame comes from another window that may be closing; the next frame makes up for it */ }
  }
  // Everything on the page comes from the snapshot of the engine that is playing.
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
      $('pos').textContent = 'Slide ' + sl.n + ' · ' + tc(sl.t);
      $('nowh').textContent = sl.title;
      var box = $('say'); box.textContent = '';
      sl.say.forEach(function (p) { var e = document.createElement('p'); e.textContent = p; box.appendChild(e); });
      box.scrollTop = 0;
      var nx = l.slides[s.slide + 1] || (s.plan[s.pi + 1] !== undefined ? D.lectures[s.plan[s.pi + 1]].slides[0] : null);
      $('next').textContent = nx ? 'Next: ' + nx.title : 'Last slide';
      [].forEach.call(document.querySelectorAll('.chapters li[data-k]'), function (li) {
        li.classList.toggle('on', +li.dataset.lec === l.id && +li.dataset.k === s.slide);
      });
    }
    if (!drag) {
      seek.value = String(Math.floor(s.g));
      seek.setAttribute('aria-valuetext', tc(s.g) + ' of ' + tc(s.total));
    }
    var tl = tc(s.g) + ' / ' + tc(s.total);
    if ($('tm').textContent !== tl) $('tm').textContent = tl;
    $('goto').hidden = !drag;
    var label = s.ended ? 'Start over' : s.failed ? 'Try again' : s.paused ? 'Play' : 'Pause';
    if ($('pp').textContent !== label) $('pp').textContent = label;
    frame.classList.toggle('paused', s.paused);
    var quiet = s.muted || s.volume === 0, ml = quiet ? 'Sound off' : 'Sound on';
    if ($('mute').textContent !== ml) $('mute').textContent = ml;
    $('mute').setAttribute('aria-pressed', quiet ? 'false' : 'true');
    if (document.activeElement !== vol) vol.value = String(Math.round(s.volume * 100));
    var st = statusText(s);
    if ($('status').textContent !== st) $('status').textContent = st;
    var tg = s.full ? 'Full screen in the other window · no sound here' : 'Playing in the other window · no sound here';
    if (remote && $('tag').textContent !== tg) $('tag').textContent = tg;
    var fl = document.fullscreenElement === player ? 'Exit full screen' : 'Full screen';
    if ($('fs').textContent !== fl) $('fs').textContent = fl;
    var pl = remote ? 'Bring the video back here' : 'Open in a separate window';
    if ($('pop').textContent !== pl) $('pop').textContent = pl;
    draw();
  }

  /* separate window: open, attach, bring back */
  function openScreen() {
    if (remote) { back(remote.snapshot(), true); return; }
    if (pending) { if (!pending.win.closed) pending.win.focus(); return; }
    var w = null, attempt = Math.random().toString(36).slice(2);
    try { w = window.open(location.pathname + '?screen=1&b=' + encodeURIComponent(BUILD) + '&a=' + attempt, 'lecture-screen', 'popup,width=1280,height=760'); } catch (e) { w = null; }
    if (!w || w.closed) {
      help('Your browser blocked the new window. Allow pop-ups for this site and try again, or keep watching here.');
      return;
    }
    help('');
    pending = { win: w, at: Date.now(), id: attempt };
  }
  // The window calls this itself when it opens and after the remote page is reloaded.
  window.__rvPage = Math.random().toString(36).slice(2) + Date.now().toString(36);
  window.__rvAttach = function (w) {
    var rv = null;
    try { rv = w.RV; } catch (e) { rv = null; }
    if (!rv || rv.build !== BUILD) {
      help('The other window belongs to an older version of this page. Close it, reload this page (Ctrl+F5), and open it again.');
      return 'build';
    }
    var bind = function () { rv.attach(function (snap) { if (remote === rv) render(snap); }, function (snap) { if (remote === rv) back(snap, false); }); };
    if (remote) { if (win !== w) return false; bind(); return true; }
    // The page has already said that this window is not responding, and the viewer may be watching here.
    if (!pending && !rv.started()) return false;
    // The page that was in this window before the new one has loaded.
    if (pending && new URLSearchParams(w.location.search).get('a') !== pending.id) return false;
    var s = local.snapshot();
    pending = null; win = w; remote = rv; hold = 0;
    local.suspend();
    bind();
    if (!rv.started()) rv.start({ mode: s.mode, pi: s.pi, t: s.t, play: !s.paused, ended: s.ended, until: s.until, volume: s.volume, muted: s.muted });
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
    local.open(s.mode, s.pi, s.t, !s.paused || (s.cut && !closeWin), s.ended, s.until);
    shownKey = '';
    render(local.snapshot());
  }
  setInterval(function () {
    if (remote && (!win || win.closed)) back(lastS && lastS.role === 'screen' ? lastS : local.snapshot(), false);
    if (pending && pending.win.closed) pending = null;
    if (pending && Date.now() - pending.at > 12000) {
      pending = null;
      help('The other window is not responding. Close it, reload this page (Ctrl+F5), and open it again.');
    }
    if (remote && lastS && !lastS.paused) draw();
  }, 250);
  v.addEventListener('play', function () { if (remote) v.pause(); });

  /* controls */
  function fullscreen() {
    if (document.fullscreenElement) { document.exitFullscreen(); return; }
    if (player.requestFullscreen) { var p = player.requestFullscreen(); if (p && p.then) p.then(null, function () { /* reason: the browser refused full screen; the video keeps playing */ }); }
    else if (v.webkitEnterFullscreen && v.readyState >= 1) v.webkitEnterFullscreen();
  }
  // In full screen the controls lie over the bottom of the picture. After three quiet seconds they turn invisible,
  // on pause too, but stay in place: keyboard focus is kept and the first key works. A mouse move, a key or a touch
  // brings them back; a mouse press alone does not, so clicks go to the picture while they are hidden.
  // They stay while the time bar or the volume is held, and the three seconds start again on release.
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
  // While the bar is dragged, the target is shown next to the time; the time itself still comes from the snapshot.
  seek.addEventListener('input', function () {
    drag = true;
    $('goto').textContent = 'to ' + tc(+seek.value);
    $('goto').hidden = false;
  });
  seek.addEventListener('change', function () {
    drag = false;
    E().seekGlobal(+seek.value);
    if (byPointer) { byPointer = false; seek.blur(); }
  });
  seek.addEventListener('blur', function () { drag = false; if (lastS) render(E().snapshot()); });
  // From the keyboard the bar moves in steps of 10 seconds.
  seek.addEventListener('keydown', function (e) {
    var d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 10 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -10 : 0;
    if (!d || !lastS || e.ctrlKey || e.metaKey || e.altKey) return;
    E().seekGlobal(lastS.g + d);
    e.preventDefault();
  });
  // After a mouse click the controls lose focus, so Space and the arrows stay with the player.
  [seek, vol].forEach(function (r) {
    r.addEventListener('pointerdown', function () { byPointer = true; });
    r.addEventListener('pointerup', function () { setTimeout(function () { if (byPointer) { byPointer = false; drag = false; r.blur(); } }, 0); });
  });
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('button') : null;
    if (b && e.detail > 0) b.blur();
  });
  // A click on the picture plays or pauses, a double click goes full screen: its two clicks cancel out.
  // In full screen the controls may appear in the middle of a click, so any click that neither starts nor ends on a
  // button or a slider counts as a click on the picture.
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
    // The text of the slide scrolls with its own keys.
    if ($('say').contains(e.target) && (e.code === 'Space' || e.key === 'PageDown' || e.key === 'PageUp')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { E().step(1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { E().step(-1); e.preventDefault(); }
    else if (e.code === 'Space' && tag !== 'BUTTON' && tag !== 'A') { toggle(); e.preventDefault(); }
    else if (e.code === 'KeyF' && !remote) { fullscreen(); e.preventDefault(); }
  });

  /* place: address anchor and return after a reload */
  function fromHash() {
    var m = /^#(l1)?-?(?:slide-(\d{1,3}))?$/.exec(location.hash);
    if (!m || (!m[1] && !m[2])) return null;
    if (!m[2]) return { mode: m[1], pi: 0, t: 0, slide: false };
    var n = +m[2], hit = null;
    D.lectures.forEach(function (l, li) { l.slides.forEach(function (s, si) { if (s.n === n) hit = { li: li, t: si === 0 ? 0 : s.t }; }); });
    if (!hit) return m[1] ? { mode: m[1], pi: 0, t: 0, slide: false } : null;
    var mode = m[1] && MODES[m[1]].indexOf(hit.li) >= 0 ? m[1] : 'l' + (hit.li + 1);
    return { mode: mode, pi: MODES[mode].indexOf(hit.li), t: hit.t, slide: true };
  }
  // A link to a slide works once; after that the place of the viewer counts, also after a reload.
  function dropSlide() {
    // reason: the browser may refuse to change the address; then a reload opens the slide of the link
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* see the reason above */ }
  }
  function savePlace() {
    if (!lastS) return;
    // reason: storage may be off or full; the page then forgets the place, the player works as usual
    try { sessionStorage.setItem(KEY, JSON.stringify({ mode: lastS.mode, pi: lastS.pi, t: lastS.t, ended: !!lastS.ended, live: !!remote || Date.now() < hold })); } catch (e) { /* see the reason above */ }
  }
  function savedPlace() {
    try {
      var o = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (o && MODES[o.mode] && o.pi >= 0 && o.pi < MODES[o.mode].length && o.t >= 0 && o.t <= D.lectures[MODES[o.mode][o.pi]].dur) return o;
    } catch (e) { /* reason: storage is off or the record is broken; the lecture starts from the page address */ }
    return null;
  }
  window.addEventListener('pagehide', savePlace);
  setInterval(savePlace, 5000);
  window.addEventListener('hashchange', function () {
    var h = fromHash();
    if (!h) return;
    if (h.slide) { E().goTo(h.mode, h.pi, h.t); dropSlide(); } else E().setMode(h.mode);
  });
  local.listen(function (s) { if (!remote) render(s); });
  var h0 = fromHash(), s0 = savedPlace(), start = h0 && h0.slide ? h0 : null;
  if (!start) {
    var m0 = h0 ? h0.mode : (s0 ? s0.mode : 'l1');
    start = s0 && s0.mode === m0 ? s0 : { mode: m0, pi: 0, t: 0 };
  }
  // The page was reloaded while the window is open: it reconnects in a moment. Until then Play does nothing here,
  // otherwise the sound would briefly come from both.
  if (s0 && s0.live) {
    hold = Date.now() + 2500;
    help('Looking for the other window…');
    setTimeout(function () { if (!remote && $('pophelp').textContent === 'Looking for the other window…') help(''); }, 2500);
  }
  local.open(start.mode, start.pi, start.t, false, !!start.ended);
  if (start === h0) dropSlide();
})();
