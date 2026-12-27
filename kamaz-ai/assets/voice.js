/* Плеер занятия: звук + настоящие HTML-слайды, которые листаются вместе с рассказом.
   Данные – JSON в <script id="voice-data">. Слайды – в iframe того же сайта (переход по #N). */
(function () {
  'use strict';
  var el = document.getElementById('voice-data');
  if (!el) return;
  var data = JSON.parse(el.textContent);
  var segs = data.segments;
  var audio = document.getElementById('vp-audio');
  var frame = document.getElementById('vp-frame');
  var list = document.getElementById('vp-list');
  var chapters = document.getElementById('vp-chapters');
  var text = document.getElementById('vp-text');
  var nowTitle = document.getElementById('vp-now');
  var syncBox = document.getElementById('vp-sync');
  var openDeck = document.getElementById('vp-open');
  var timerBox = document.getElementById('vp-timer'), timerLeft = document.getElementById('vp-timer-left');
  var skip = [document.getElementById('vp-skip'), document.getElementById('vp-fs-skip')];
  var cur = null, curBlock = -1, curFrag = -1, curRow = -1, flat = [], rows = [], deckLoaded = '';
  var KEY = 'kamaz-voice-pos', DONE = 'kamaz-voice-done', LAST = 'kamaz-voice-last', RATE = 'kamaz-voice-rate';
  // преподаватель в кадре (с дня 3): немое видео справа от слайда, идёт синхронно со звуком
  var head = document.getElementById('vp-head');
  var wrap = frame.closest('.vp-frame-wrap');
  var anyHead = segs.some(function (s) { return !!s.head; });

  function esc(x) { return String(x).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }
  function fmt(s) {
    s = Math.max(0, Math.floor(s));
    var m = Math.floor(s / 60), x = s % 60;
    return m + ':' + (x < 10 ? '0' : '') + x;
  }
  // память браузера – объекты {id: значение}; в закрытом режиме её может не быть, плеер работает и без неё
  function recall(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } }
  function remember(key, id, val) {
    var o = recall(key); o[id] = val;
    try { localStorage.setItem(key, JSON.stringify(o)); } catch (e) {}  // причина: память закрыта, место и отметки не сохранятся
  }
  // причина: пуск может не разрешить браузер или не дать сеть; звук тогда стоит, об обрыве скажет событие error
  function start() { audio.play().catch(function () {}); }
  function saved(s) { return +recall(KEY)[s.id] || 0; }
  // отдельное окно со слайдами (второй монитор, показ экрана) – листается вместе с рассказом
  var popup = null, popupDeck = '', popupFrame = null, popupHead = null, popupWant = null;
  // где в отдельном окне слайды: в окне «вебинар» – в рамке рядом с преподавателем, иначе – само окно
  function popupSlides() { return !popup || popup.closed ? null : popupFrame ? popupFrame.contentWindow : popup; }
  function deckUrl(b) { return new URL(b.deck, location.href).href; }
  // Страница ошибки браузера – чужой адрес: обращение к её location и document бросает исключение. Поэтому ниже
  // такие обращения стоят в try, а пустой catch значит «слайдов там нет».
  function sameDeck(win, url) { return win.location.href.split('#')[0] === url; }
  // replace, а не location.hash: иначе каждый слайд – новая запись в истории, и «Назад» листает слайды
  function goSlide(win, url, n) { win.location.replace(url + '#' + n); }
  function openAt(win, url, n) {  // загрузить колоду, даже если по этому адресу сейчас страница «нет файла»
    var here = false;
    try { here = sameDeck(win, url); } catch (e) {}  // причина: чужой адрес, то есть here = false
    goSlide(win, url, n);
    if (here) win.location.reload();
  }
  // Окно слайдов дважды в секунду отзывается странице, которая его открыла. После обновления страницы или перехода
  // на другой день ссылка на окно пропадает, а по этому сообщению страница берёт его снова.
  function linkPopup() {
    if (!popup || popup.closed || popupFrame) return;
    try {
      var d = popup.document;
      if (!d.body || d.getElementById('kamaz-link')) return;
      var sc = d.createElement('script'); sc.id = 'kamaz-link';
      // причина: страница занятия может быть уже закрыта, отзываться некому
      sc.textContent = "setInterval(function(){try{if(window.opener)opener.postMessage('kamaz-slides',location.origin)}catch(e){}},500)";
      d.body.appendChild(sc);
      themeDeck(popup);  // окно только что открылось или сменило колоду
    } catch (e) {}  // причина: в окне страница ошибки, слайды вернёт reloadDeck
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || e.data !== 'kamaz-slides' || !e.source || (popup && !popup.closed)) return;
    popup = e.source; popupDeck = ''; popupFrame = popupHead = popupWant = null;
    if (cur && curBlock >= 0 && syncBox.checked) syncPopup(cur.blocks[curBlock]);
    updateTimer(audio.currentTime);
  });
  function tickPopup() {
    if (!popup || popup.closed || !cur) return;
    linkPopup();
    if (popupWant && syncBox.checked) syncPopup(popupWant);
    updateTimer(audio.currentTime);
  }
  function syncPopup(b) {
    if (!popup || popup.closed) { popup = null; popupFrame = null; popupHead = null; return; }
    var url = deckUrl(b), w = popupSlides();
    popupWant = b;  // пока колода грузится или вместо неё страница ошибки, кадр ждёт здесь: его поставит tickPopup
    try {
      if (sameDeck(w, url)) { popupDeck = b.deck; goSlide(w, url, b.slide); popupWant = null; }
      else if (popupDeck !== b.deck) { popupDeck = b.deck; goSlide(w, url, b.slide); }
    } catch (e) {}  // причина: в окне страница ошибки, загрузит колоду заново reloadDeck
  }
  function syncVideo(v, force) {  // видео идёт за звуком: позиция, пауза, скорость
    if (!v || !cur || !cur.head || !v.getAttribute('src')) return;
    try {
      if (Math.abs(v.playbackRate - audio.playbackRate) > 0.001) v.playbackRate = audio.playbackRate;
      if (v.readyState >= 1 && (force || Math.abs(v.currentTime - audio.currentTime) > 0.3)) v.currentTime = audio.currentTime;
      // звук на паузе, в перемотке или ждёт данных – видео стоит (иначе уходит вперёд и дёргается при поправке)
      if (audio.paused || audio.seeking || audio.readyState < 3) { if (!v.paused) v.pause(); }
      else if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
    } catch (e) {}
  }
  function headSync(force) {
    syncVideo(head, force);
    if (popup && !popup.closed && popupHead) syncVideo(popupHead, force);
  }
  function setHead(v, src) {
    if (!v) return;
    var abs = src ? new URL(src, location.href).href : '';
    if (abs) {
      if (v.src !== abs) { v.src = abs; v.load(); }
      v.hidden = false;
    } else {
      if (v.getAttribute('src')) { v.removeAttribute('src'); v.load(); }
      v.hidden = true;
    }
  }
  function onHeadMeta() { headSync(true); }
  if (head) { head.muted = true; head.addEventListener('loadedmetadata', onHeadMeta); }
  // окно для второго монитора: слайд слева, преподаватель справа – как вебинар; «Во весь экран» внутри окна
  function openScreen() {
    var w = window.open('', 'kamaz-screen', 'popup,width=1280,height=720');
    if (!w) return false;
    var d = w.document;
    d.open();
    d.write('<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Занятие – слайды и преподаватель</title>' +
      '<style>html,body{margin:0;height:100%;background:#f4f6f5;overflow:hidden;font:15px/1.2 system-ui,sans-serif}' +
      '#st{position:absolute;inset:0;margin:auto;width:min(100vw,177.78vh);height:min(56.25vw,100vh)}' +
      '#sf{position:absolute;left:.52%;top:10.37%;width:79.17%;height:79.17%;border:0;background:#fff}' +
      '#sh{position:absolute;left:79.69%;top:27.78%;width:19.79%;height:43.98%;object-fit:cover;background:#000}' +
      '#sh[hidden]{display:none}#st.nohead #sf{left:0;top:0;width:100%;height:100%}' +
      '#stimer{position:absolute;top:13%;right:21.5%;padding:.5em .9em;border-radius:10px;background:rgba(0,0,0,.62);color:#fff;font-weight:700;pointer-events:none}' +
      '#stimer b{display:block;font-size:32px;font-variant-numeric:tabular-nums}#stimer[hidden]{display:none}' +
      '#sfs{position:fixed;right:10px;bottom:10px;padding:6px 12px;border-radius:999px;border:1px solid #999;background:rgba(255,255,255,.85);cursor:pointer;font:inherit}' +
      ':fullscreen #sfs{display:none}</style></head><body><div id="st"><iframe id="sf" title="Слайды"></iframe>' +
      '<video id="sh" muted playsinline preload="metadata" aria-label="Преподаватель"></video>' +
      '<div id="stimer" role="timer" aria-live="off" hidden><span>Работа по таймеру</span><b></b></div></div>' +
      '<button id="sfs" type="button">Во весь экран</button></body></html>');
    d.close();
    popup = w; popupDeck = ''; popupFrame = d.getElementById('sf'); popupHead = d.getElementById('sh');
    popupHead.muted = true;
    popupHead.addEventListener('loadedmetadata', onHeadMeta);
    popupFrame.addEventListener('load', function () { themeDeck(popupSlides()); });
    var st = d.getElementById('st');
    function toggleFs() {
      var r;
      // во весь экран – всё окно: сцена #st (16:9 через min()) остаётся по центру с полями на любом мониторе
      try { r = d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen(); } catch (e) { r = null; }
      if (r && r.catch) r.catch(function () {});
    }
    d.getElementById('sfs').addEventListener('click', toggleFs);
    st.addEventListener('dblclick', toggleFs);
    if (cur) {
      setHead(popupHead, cur.head); st.classList.toggle('nohead', !cur.head);
      if (curBlock >= 0) syncPopup(cur.blocks[curBlock]);
      updateTimer(audio.currentTime); headSync(true);
    }
    try { w.focus(); } catch (x) {}
    return true;
  }
  function showSlide(b) {
    var url = deckUrl(b);
    openDeck.href = url + '#' + b.slide;
    if (!syncBox.checked) return;
    syncPopup(b);
    if (deckLoaded !== b.deck) {
      deckLoaded = b.deck; deckState('Слайды загружаются…');
      if (frame.getAttribute('src')) openAt(frame.contentWindow, url, b.slide); else frame.src = url + '#' + b.slide;
      return;
    }
    // причина: чужой адрес – колода ещё грузится, номер кадра поставит событие load
    try { if (sameDeck(frame.contentWindow, url)) goSlide(frame.contentWindow, url, b.slide); } catch (e) {}
  }
  // надпись поверх рамки, пока слайдов нет; при ошибке – с кнопкой «Повторить»
  var deckBox = document.getElementById('vp-deck');
  function deckState(txt, failed) {
    deckBox.hidden = !txt;
    deckBox.querySelector('span').textContent = txt;
    deckBox.querySelector('button').hidden = !failed;
  }
  frame.addEventListener('load', function () {
    if (!deckLoaded || !cur || curBlock < 0) return;
    var ok = false;
    try {
      if (!sameDeck(frame.contentWindow, new URL(deckLoaded, location.href).href)) return;  // уже грузится другая колода
      ok = !!frame.contentDocument.querySelector('.slide');
    } catch (e) {}  // причина: страница ошибки браузера – слайдов нет, ниже ok = false
    if (!ok) { deckLoaded = ''; deckState('Слайды не загрузились', true); return; }
    deckState('');
    themeDeck(frame.contentWindow);
    deckButton();
    frame.contentWindow.addEventListener('keydown', onKey);
    showSlide(cur.blocks[curBlock]);
  });
  // на телефоне кнопка темы закрывает угол слайда, а тему меняет и кнопка страницы; после поворота экрана – заново
  var phone = window.matchMedia('(max-width: 700px)');
  function deckButton() {
    // причина: чужой адрес – вместо слайдов страница ошибки, кнопки там нет
    try { var b = frame.contentDocument.getElementById('theme'); if (b) b.hidden = phone.matches; } catch (e) {}
  }
  phone.addEventListener('change', deckButton);
  function reloadDeck() {  // и рамка, и окно слайдов, если в них осталась страница ошибки
    var b = cur.blocks[curBlock], w = popupSlides(), lost = true;
    // причина: чужой адрес – в окне страница ошибки, то есть lost = true
    try { lost = !w.document.querySelector('.slide'); } catch (e) {}
    if (w && lost) openAt(w, deckUrl(b), b.slide);
    if (!deckLoaded) showSlide(b);
  }
  deckBox.querySelector('button').addEventListener('click', reloadDeck);
  window.addEventListener('online', function () { if (cur && curBlock >= 0) reloadDeck(); });
  // тема страницы – и на слайдах, в рамке и в отдельном окне
  function themeDeck(w) {
    try {
      var t = document.documentElement.dataset.theme, b = w.document.getElementById('theme');
      w.document.documentElement.setAttribute('data-theme', t);
      if (b) b.textContent = t === 'dark' ? '☀' : '☾';
    } catch (e) {}  // причина: окна нет или в нём чужой адрес – красить нечего
  }
  new MutationObserver(function () { themeDeck(frame.contentWindow); themeDeck(popupSlides()); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  openDeck.setAttribute('target', 'kamaz-slides');
  openDeck.addEventListener('click', function (e) {
    if (anyHead && openScreen()) { e.preventDefault(); return; }
    var w = window.open(openDeck.href, 'kamaz-slides', 'popup,width=1280,height=760');
    if (!w) return;  // окно заблокировано – ссылка откроется обычной вкладкой с тем же именем
    e.preventDefault();
    popup = w; popupFrame = popupHead = null;
    popupWant = cur && curBlock >= 0 && syncBox.checked ? cur.blocks[curBlock] : null;
    popupDeck = popupWant ? popupWant.deck : '';
    // причина: окно могут закрыть сразу, показывать тогда нечего
    try { popup.focus(); } catch (x) {}
  });
  var fsBtn = document.getElementById('vp-fs');
  // на iPhone нет полного экрана для блока страницы: рамка разворачивается поверх страницы стилями
  function spread(on) { wrap.classList.toggle('is-full', on); document.body.classList.toggle('vp-lock', on); }
  function landscape() {  // телефон на Android в полном экране ложится набок; где нельзя – остаётся как есть
    // причина: поворот разрешён не везде, слайд виден и без него
    try { var o = screen.orientation, p = o && o.lock && o.lock('landscape'); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  if (fsBtn) fsBtn.addEventListener('click', function () {
    var req = wrap.requestFullscreen || wrap.webkitRequestFullscreen, r;
    if (!req) { spread(true); fsExit.focus(); return; }
    try { r = req.call(wrap); } catch (e) { spread(true); return; }
    if (r && r.then) r.then(landscape, function () { spread(true); });
  });
  // 15.11.2026: кнопки поверх слайда в полноэкранном режиме – выйти и пауза, без системных жестов
  var fsExit = document.getElementById('vp-fs-exit'), fsPlay = document.getElementById('vp-fs-play');
  function fsLeave() {
    if (wrap.classList.contains('is-full')) { spread(false); fsBtn.focus(); return; }
    try { if (document.fullscreenElement) document.exitFullscreen(); else if (document.webkitFullscreenElement) document.webkitExitFullscreen(); } catch (e) {}
  }
  function fsPlayLabel() {
    if (!fsPlay) return;
    fsPlay.textContent = audio.paused ? '▶ Продолжить' : '❚❚ Пауза';
    fsPlay.setAttribute('aria-label', audio.paused ? 'Продолжить' : 'Пауза');
  }
  if (fsExit) fsExit.addEventListener('click', fsLeave);
  if (fsPlay) fsPlay.addEventListener('click', function () {
    if (audio.paused) start(); else audio.pause();
  });
  ['play', 'pause', 'ended'].forEach(function (ev) { audio.addEventListener(ev, fsPlayLabel); });
  fsPlayLabel();
  function mark(node, on) { if (node) node.classList.toggle('is-current', on); }

  // Отрезки, где запись молчит под задание. Таймер, который идёт поверх обсуждения (практика 4.1), сюда не входит:
  // пропускать разговор нельзя. Рассказ – около 14 знаков в секунду.
  function quiet(seg) {
    return (seg.timers || []).filter(function (tm) {
      var said = 0;
      seg.blocks.forEach(function (b) { b.frags.forEach(function (f) { if (f[0] >= tm[0] && f[0] < tm[1]) said += f[1].length; }); });
      return said / 14 < (tm[1] - tm[0]) / 2;
    });
  }
  // Строки списка слайдов. В практике один слайд показан много раз подряд, поэтому у строк есть метки «показ»,
  // «работа по таймеру», «разбор», у конца таймера – своя строка, а вместо повторного заголовка – начало рассказа.
  function plan(seg) {
    var out = seg.blocks.map(function (b, i) { return { t: b.t, i: i }; }).filter(function (r) { return !seg.blocks[r.i].sub; });
    var work = quiet(seg);
    function put(t, from, to, tag) {
      var r = out.filter(function (x) { return !x.tag && x.t >= t + from && x.t <= t + to; })[0], i = 0;
      if (!r) {
        seg.blocks.forEach(function (b, k) { if (b.t <= t + 0.05) i = k; });
        out.push(r = { t: t, i: i });
      }
      r.tag = tag;
    }
    work.forEach(function (tm, k) {
      put(tm[0], -5, 5, 'работа по таймеру, ' + Math.round((tm[1] - tm[0]) / 60) + ' мин');
      if (!work[k + 1] || work[k + 1][0] - tm[1] > 1) put(tm[1], -1, 6, 'разбор');
    });
    out.sort(function (a, b) { return a.t - b.t; });
    out.forEach(function (r, k) {
      var b = seg.blocks[r.i], again = k && seg.blocks[out[k - 1].i].slide === b.slide && seg.blocks[out[k - 1].i].deck === b.deck;
      r.text = 'Кадр ' + b.slide;
      if (!again) { if (b.title) r.text += '. ' + b.title; if (work.length && !r.tag) r.tag = 'показ'; }
      else if (!r.tag) r.text += '. «' + opening(b, r.t) + '»';
    });
    return out;
  }
  function opening(b, t) {  // первые слова рассказа с этого места
    var x = '';
    b.frags.forEach(function (f) { if (f[0] >= t - 0.05 && x.length < 30) x += (x && ' ') + f[1]; });
    return (x.length > 90 ? x.slice(0, 90).replace(/\s+\S*$/, '') + '…' : x).replace(/[.,:;–\s]+$/, '');
  }
  function render(seg) {
    chapters.innerHTML = ''; text.innerHTML = ''; flat = [];
    rows = plan(seg);
    rows.forEach(function (r) {
      var li = document.createElement('li'), btn = document.createElement('button');
      btn.type = 'button';
      btn.innerHTML = '<span class="vp-time">' + fmt(r.t) + '</span><span>' + esc(r.text) + (r.tag ? ' <small class="vp-tag">' + esc(r.tag) + '</small>' : '') + '</span>';
      btn.addEventListener('click', function () { seek(r.t, true); });
      li.appendChild(btn); chapters.appendChild(li); r.li = li; r.node = btn; btn.tabIndex = -1;
    });
    var lastP = null;
    seg.blocks.forEach(function (b) {
      if (!b.sub || !lastP) {  // шаг раскрытия того же слайда: кадр меняется, абзац прежний
        lastP = document.createElement('p'); lastP.className = 'vp-para'; text.appendChild(lastP);
      }
      b.frags.forEach(function (f) { addFrag(lastP, f); });
    });
    stop(rows, 0); stop(flat, 0);
    function addFrag(p, f) {
      var s = document.createElement('span');
      s.className = 'vp-frag'; s.textContent = f[1] + ' ';
      s.setAttribute('role', 'button'); s.tabIndex = -1;
      s.addEventListener('click', function () { seek(f[0], true); });
      s.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); seek(f[0], true); } });
      p.appendChild(s);
      flat.push({ t: f[0], node: s });
    }
  }
  // в обходе Tab у списка и у текста по одной остановке, дальше – стрелками
  function stop(items, i) {
    if (!items[i]) return;
    items.forEach(function (x) { if (x.node.tabIndex === 0) x.node.tabIndex = -1; });
    items[i].node.tabIndex = 0;
  }
  function arrows(box, list) {
    box.addEventListener('keydown', function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;  // Alt со стрелкой – «Назад» и «Вперёд» браузера
      var items = list(), i = items.map(function (x) { return x.node; }).indexOf(e.target);
      var to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key];
      if (i < 0 || to === undefined || !items[to]) return;
      e.preventDefault(); stop(items, to); items[to].node.focus();
    });
  }
  arrows(chapters, function () { return rows; });
  arrows(text, function () { return flat; });
  // pendingStart – откуда начать, когда звук загрузится; щелчок до загрузки меняет его
  var pendingLoad = null, pendingStart = 0, rate = 1, lastSave = 0;
  // причина: память браузера закрыта, скорость остаётся 1×
  try { rate = parseFloat(localStorage.getItem(RATE)) || 1; } catch (e) {}
  // settled – секунда, на которую звук поставил сам плеер (открытие, ссылка) или которая уже записана. Место пишется,
  // только когда звук с неё ушёл: вкладка, которую не трогали, не затирает место, сохранённое в другой. -1 – слушатель перемотал, писать в любом случае.
  var settled = -1;
  audio.addEventListener('play', function () {
    if (cur) { remember(LAST, data.day, cur.id); address(cur); }  // дослушанную часть включили снова: в адресе уже следующая
  });
  function save() {
    var t = pos();
    if (!cur || audio.ended || Math.abs(t - settled) < 0.5) return;
    settled = t;
    remember(KEY, cur.id, t > cur.duration - 5 ? 0 : t);  // последние секунды – это конец части
    remember(LAST, data.day, cur.id);
    progress(cur);
  }
  function clip(t) { return Math.max(0, Math.min(t, cur.duration - 0.5)); }
  function pos() { return pendingLoad ? pendingStart : audio.currentTime; }
  function load(seg, t, play) {
    save();  // позиция прежней части не теряется при переключении
    if (pendingLoad) audio.removeEventListener('loadedmetadata', pendingLoad);
    cur = seg; curBlock = -1; curFrag = -1; curRow = -1;
    if (play) remember(LAST, data.day, seg.id);  // часть выбрал слушатель; открытие страницы и ссылка последнюю часть не меняют
    message(''); offer('');
    [].forEach.call(list.querySelectorAll('button'), function (x) { x.setAttribute('aria-pressed', x.dataset.id === seg.id ? 'true' : 'false'); });
    nowTitle.textContent = seg.time + ' · ' + seg.title;
    render(seg);
    var dl = document.getElementById('vp-dl');  // готовое видео части – скачать (с дня 3)
    if (dl) {
      if (seg.video) { dl.href = seg.video; dl.textContent = 'Скачать видео этой части (MP4, ' + seg.videoMb + ' МБ) ↓'; dl.hidden = false; }
      else { dl.hidden = true; dl.removeAttribute('href'); }
    }
    var dla = document.getElementById('vp-dla');
    dla.href = seg.audio;
    dla.download = 'День-' + data.day + '-' + seg.title.replace(/[^А-Яа-яЁёA-Za-z0-9.]+/g, '-') + '.m4a';
    dla.textContent = 'Скачать звук (' + (seg.audioMb ? String(seg.audioMb).replace('.', ',') + ' МБ' : 'M4A') + ') ↓';
    setHead(head, seg.head);
    wrap.classList.toggle('has-head', !!seg.head);
    if (popup && !popup.closed && popupHead) {
      setHead(popupHead, seg.head);
      try { popup.document.getElementById('st').classList.toggle('nohead', !seg.head); } catch (e) {}
    }
    audio.src = seg.audio;
    audio.preload = 'metadata';
    pendingStart = settled = clip(t || 0);
    var once = function () {
      audio.removeEventListener('loadedmetadata', once); pendingLoad = null;
      audio.currentTime = pendingStart; audio.playbackRate = rate;
      if (play) start();
    };
    pendingLoad = once;
    audio.addEventListener('loadedmetadata', once);
    audio.defaultPlaybackRate = rate;
    audio.load();
    onScreenLock();
    update(pendingStart);
    address(seg);
  }
  // причина: адрес нужен для удобства, плеер работает и без него
  function address(seg) { try { history.replaceState(null, '', '#' + seg.id); } catch (e) {} }
  function seek(t, play) {
    t = clip(t); settled = -1;
    if (pendingLoad) pendingStart = t; else audio.currentTime = t;
    update(t);
    if (play) start();
  }
  function open(seg, t, play) { if (seg === cur && !audio.error) seek(t, play); else load(seg, t, play); }
  function follow(seg, t, play) {  // по ссылке на секунду
    save();
    open(seg, t, play);
    if (!play) settled = clip(t);
  }
  function resume(seg, play) {  // с сохранённого места
    var t = saved(seg);
    load(seg, t, play);
    if (t > 5) offer('Продолжаем с ' + fmt(t), 'С начала', function () { seek(0, false); offer(''); });
  }
  function updateTimer(t) {  // обратный отсчёт во время работы по таймеру (как в видео)
    if (!timerBox) return;
    var tm = (cur && cur.timers || []).filter(function (x) { return t >= x[0] && t < x[1]; })[0];
    var free = cur && cur.quiet.filter(function (x) { return t >= x[0] && t < x[1]; })[0];
    skip.forEach(function (b) { if (b.hidden === !!free) b.hidden = !free; });
    if (!tm) { if (!timerBox.hidden) timerBox.hidden = true; popupTimer(''); return; }
    var left = Math.max(0, Math.ceil(tm[1] - t)), mm = Math.floor(left / 60), ss = left % 60;
    timerLeft.textContent = (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
    if (timerBox.hidden) timerBox.hidden = false;
    popupTimer(timerLeft.textContent);
  }
  // окно слайдов могло открыться на паузе или перезагрузиться при смене колоды – несколько раз в секунду досинхронизировать
  setInterval(tickPopup, 300);
  setInterval(function () {
    if (cur && cur.head) headSync(false);  // поправка дрейфа видео относительно звука
  }, 1000);
  function popupTimer(txt) {  // то же табло в отдельном окне слайдов (показ экрана)
    if (!popup || popup.closed) return;
    if (popupFrame) {  // окно «вебинар» – своё табло поверх слайда
      try {
        var tb = popup.document.getElementById('stimer');
        tb.hidden = !txt;
        if (txt) tb.querySelector('b').textContent = txt;
      } catch (e) {}
      return;
    }
    try {
      var d = popup.document, el = d.getElementById('vp-ext-timer');
      if (!el) {
        if (!txt || !d.body) return;
        el = d.createElement('div'); el.id = 'vp-ext-timer'; el.setAttribute('role', 'timer'); el.setAttribute('aria-live', 'off');
        el.style.cssText = 'position:fixed;bottom:6px;right:10px;z-index:10;display:flex;gap:10px;align-items:center;height:40px;padding:0 14px;border-radius:10px;background:#1b2733;color:#fff;font:700 15px/1.15 system-ui,sans-serif;pointer-events:none';
        el.innerHTML = '<span>Работа по таймеру</span><b style="font-size:30px;font-variant-numeric:tabular-nums"></b>';
        d.body.appendChild(el);
      }
      el.hidden = !txt; el.style.display = txt ? 'flex' : 'none';
      if (txt) el.querySelector('b').textContent = txt;
    } catch (e) {}
  }
  function update(t) {
    if (!cur) return;
    updateTimer(t);
    var bi = 0;
    for (var i = 0; i < cur.blocks.length; i++) if (cur.blocks[i].t <= t + 0.05) bi = i;
    if (bi !== curBlock) {
      curBlock = bi;
      showSlide(cur.blocks[bi]);
    }
    var ri = 0;
    for (var j = 0; j < rows.length; j++) if (rows[j].t <= t + 0.05) ri = j;
    if (ri !== curRow) {
      if (rows[curRow]) mark(rows[curRow].li, false);
      curRow = ri; mark(rows[ri].li, true);
      if (!chapters.contains(document.activeElement)) stop(rows, ri);
      // список идёт за рассказом, но не вырывается из-под руки у того, кто в нём что-то ищет
      var li = rows[ri].li, lt = li.offsetTop - chapters.offsetTop;
      if (!chapters.matches(':hover, :focus-within') && (lt < chapters.scrollTop || lt + li.offsetHeight > chapters.scrollTop + chapters.clientHeight))
        chapters.scrollTop = Math.max(0, lt - chapters.clientHeight / 3);
    }
    var fi = -1;
    for (var k = 0; k < flat.length; k++) if (flat[k].t <= t + 0.05) fi = k;
    if (fi !== curFrag) {
      if (curFrag >= 0) mark(flat[curFrag].node, false);
      curFrag = fi;
      if (fi >= 0) {
        mark(flat[fi].node, true);
        if (!text.contains(document.activeElement)) stop(flat, fi);
        var n = flat[fi].node, box = text;
        var top = n.offsetTop - box.offsetTop, h = box.clientHeight;
        if (!audio.paused && (top < box.scrollTop || top > box.scrollTop + h - 60)) box.scrollTop = Math.max(0, top - h / 3);
      }
    }
  }

  function progress(s) {  // в строке части: сколько прослушано или «пройдено»
    var m = s.duration < 60 ? Math.round(s.duration) + ' с' : Math.round(s.duration / 60) + ' мин', at = saved(s);
    s.box.innerHTML = recall(DONE)[s.id] ? m + '<small>пройдено</small>' : at >= 60 ? Math.floor(at / 60) + ' из ' + m : m;
  }
  // в одну колонку (voice.css, до 980 px) список стоит под плеером: после выбора части поднять страницу к слайдам, если они выше экрана или под шапкой (80 – как scroll-margin-top рамки)
  function toSlides() {
    if (window.matchMedia('(max-width: 980px)').matches && wrap.getBoundingClientRect().bottom <= 80) wrap.scrollIntoView({ block: 'start' });
  }
  segs.forEach(function (s) {
    s.quiet = quiet(s);
    var b = document.createElement('button');
    b.type = 'button'; b.dataset.id = s.id;
    if (/^лекция/i.test(s.kind)) b.className = 'is-lecture';
    b.innerHTML = '<span class="vp-time">' + esc(s.time) + '</span><span class="vp-kind">' + esc(s.kind) + '</span><span class="vp-title">' + esc(s.title) + '</span><span class="vp-dur"></span>';
    s.box = b.querySelector('.vp-dur'); progress(s);
    b.addEventListener('click', function () {  // щелчок по той же части только продолжает: место не теряется
      if (s === cur && !audio.error) start(); else resume(s, true);
      toSlides();
    });
    var li = document.createElement('li'); li.appendChild(b); list.appendChild(li);
  });
  audio.addEventListener('timeupdate', function () {
    if (pendingLoad) return;
    update(audio.currentTime);
    var now = Date.now(); if (now - lastSave > 5000) { lastSave = now; save(); }
  });
  audio.addEventListener('pause', save);
  audio.addEventListener('seeked', save);  // перемотка на паузе записывается сразу: к закрытию вкладки в другой могли уйти дальше
  ['play', 'playing', 'pause', 'seeking', 'seeked', 'waiting', 'ratechange'].forEach(function (ev) {
    audio.addEventListener(ev, function () { headSync(ev === 'seeked' || ev === 'playing'); });
  });
  // при уходе со страницы окно «вебинар» закрывается: новая страница им уже не управляет
  window.addEventListener('pagehide', function () {
    if (popup && !popup.closed && popupFrame) { try { popup.close(); } catch (e) {} }
  });
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') save(); });
  audio.addEventListener('ended', function () {
    if (!cur) return;
    remember(DONE, cur.id, 1); remember(KEY, cur.id, 0); progress(cur);
    var next = segs[segs.indexOf(cur) + 1];
    if (!next) return;
    remember(LAST, data.day, next.id);  // в следующий раз страница откроется на ней; сама она не включается: в группе может быть перерыв
    address(next);  // и после обновления страницы: часть из адреса важнее последней
    offer('Часть закончилась', 'Следующая часть: ' + next.title, function () { resume(next, true); });
  });
  syncBox.addEventListener('change', function () { if (syncBox.checked && cur && curBlock >= 0) showSlide(cur.blocks[curBlock]); });
  [].forEach.call(document.querySelectorAll('[data-rate]'), function (b) {
    b.addEventListener('click', function () {
      rate = parseFloat(b.dataset.rate);
      audio.defaultPlaybackRate = rate; audio.playbackRate = rate; syncRate();
    });
  });
  function syncRate() {  // кнопки всегда показывают фактическую скорость
    var r = audio.playbackRate || rate;
    [].forEach.call(document.querySelectorAll('[data-rate]'), function (x) {
      x.setAttribute('aria-pressed', Math.abs(parseFloat(x.dataset.rate) - r) < 0.01 ? 'true' : 'false');
    });
  }
  audio.addEventListener('ratechange', function () {  // скорость из меню браузера тоже запоминается
    // причина: память браузера закрыта, скорость действует до закрытия страницы
    if (audio.readyState && !pendingLoad) { rate = audio.defaultPlaybackRate = audio.playbackRate; try { localStorage.setItem(RATE, rate); } catch (e) {} }
    syncRate();
  });
  audio.addEventListener('loadedmetadata', function () { setTimeout(syncRate, 0); });
  document.getElementById('vp-back').addEventListener('click', function () { seek(pos() - 15, false); });
  var fwd = document.getElementById('vp-fwd');
  fwd.addEventListener('click', function () { seek(pos() + 15, false); });
  skip.forEach(function (b) {
    b.addEventListener('click', function () {
      var t = pos(), tm = cur.quiet.filter(function (x) { return t >= x[0] && t < x[1]; })[0];
      if (!tm) return;
      (b.id === 'vp-skip' ? fwd : fsPlay).focus();  // эта кнопка сейчас исчезнет
      seek(tm[1], true);
    });
  });

  // две строки под звуком: сообщение об ошибке и предложение (продолжаем с места, следующая часть)
  function line(id) {
    var box = document.getElementById(id), act = null, btn = box.querySelector('button');
    btn.addEventListener('click', function () { if (act) act(); });
    return function (txt, label, fn) {
      box.hidden = !txt; box.querySelector('span').textContent = txt;
      btn.textContent = label || ''; act = fn;
    };
  }
  var message = line('vp-msg'), offer = line('vp-state');
  audio.addEventListener('error', function () {
    var at = pos();
    message(navigator.onLine ? 'Звук этой части не открылся.' : 'Нет сети, звук не загрузился.', 'Попробовать ещё раз', function () { load(cur, at, true); reloadDeck(); });
  });
  audio.addEventListener('loadedmetadata', function () { message(''); });

  // ссылка на часть и секунду: day-03-lessons.html#l31-600
  function linkTo() {
    var m = /^#([a-z]\d+[a-z]?)(?:-(\d+))?$/.exec(location.hash), s = m && segs.filter(function (x) { return x.id === m[1]; })[0];
    return s ? { seg: s, t: m[2] === undefined ? null : +m[2] } : null;
  }
  window.addEventListener('hashchange', function () {
    var a = linkTo(), play = !audio.paused;
    if (!a) return;
    if (a.t !== null) follow(a.seg, a.t, play); else if (a.seg !== cur) resume(a.seg, play);
    history.replaceState(null, '', '#' + cur.id);  // та же ссылка сработает и второй раз
  });
  var linkBtn = document.getElementById('vp-link'), linkText = linkBtn.textContent;
  linkBtn.addEventListener('click', function () {
    var url = location.href.split('#')[0] + '#' + cur.id + '-' + Math.floor(pos());
    function done() { linkBtn.textContent = 'Ссылка скопирована'; setTimeout(function () { linkBtn.textContent = linkText; }, 2000); }
    function byHand() { window.prompt('Ссылка на это место:', url); }
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, byHand); else byHand();
  });

  // поиск по рассказу всего дня
  var q = document.getElementById('vp-q'), hits = document.getElementById('vp-hits'), found = document.getElementById('vp-found'), MAX = 50;
  function plain(x) { return x.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); }
  function find() {
    var words = plain(q.value).split(' ').filter(Boolean), n = 0;
    hits.innerHTML = ''; found.textContent = '';
    if (words.join('').length < 3) return;
    segs.forEach(function (s) {
      s.blocks.forEach(function (b) {
        b.frags.forEach(function (f) {
          var x = plain(f[1]);
          if (!words.every(function (w) { return x.indexOf(w) >= 0; }) || ++n > MAX) return;
          var li = document.createElement('li'), btn = document.createElement('button');
          btn.type = 'button';
          btn.innerHTML = '<b>' + esc((/^\S+ \d\.\d/.exec(s.title) || [s.title])[0]) + ' · ' + fmt(f[0]) + '</b> · ' + esc(f[1]);
          btn.addEventListener('click', function () { open(s, f[0], true); });
          li.appendChild(btn); hits.appendChild(li);
        });
      });
    });
    found.textContent = !n ? 'Ничего не нашлось. Попробуйте часть слова.' : 'Найдено: ' + n + (n > MAX ? ', показаны первые ' + MAX : '');
  }
  q.addEventListener('input', find);

  // K – пауза, J и L – на 15 секунд; по месту клавиши, а не по букве: работает и в русской раскладке
  function onKey(e) {
    if (document.querySelector('dialog[open]')) return;  // открыт поиск по сайту: клавиши – его
    if (e.key === 'Escape' && wrap.classList.contains('is-full')) { fsLeave(); return; }
    if (e.ctrlKey || e.altKey || e.metaKey || (e.target.closest && e.target.closest('input:not([type=checkbox]), textarea, select, [contenteditable]'))) return;
    if (e.code === 'KeyK') { if (e.repeat) return; if (audio.paused) start(); else audio.pause(); }
    else if (e.code === 'KeyJ') seek(pos() - 15, false);
    else if (e.code === 'KeyL') seek(pos() + 15, false);
    else return;
    e.preventDefault();
  }
  document.addEventListener('keydown', onKey);

  // экран блокировки телефона: название части и кнопки
  function onScreenLock() {
    if (navigator.mediaSession && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: cur.title, album: 'ИИ для инженеров' });
  }
  if (navigator.mediaSession) [['play', function () { start(); }], ['pause', function () { audio.pause(); }],
    ['seekbackward', function () { seek(pos() - 15, false); }], ['seekforward', function () { seek(pos() + 15, false); }],
    ['nexttrack', function () { var next = segs[segs.indexOf(cur) + 1]; if (next) resume(next, true); }]].forEach(function (a) {
    // причина: кнопку знает не каждый браузер
    try { navigator.mediaSession.setActionHandler(a[0], a[1]); } catch (e) {}
  });
  // пока идёт звук, экран не гаснет – в том числе во время работы по таймеру; отказ звуку не мешает
  var awake = null;
  function keepAwake() {
    if (!navigator.wakeLock || awake || audio.paused || document.hidden) return;
    var asked = awake = navigator.wakeLock.request('screen');
    function gone() { if (awake === asked) awake = null; }
    asked.then(function (l) { l.addEventListener('release', gone); }, gone);
  }
  audio.addEventListener('play', keepAwake);
  audio.addEventListener('pause', function () {
    if (awake) awake.then(function (l) { l.release(); }, function () {});
    awake = null;
  });
  document.addEventListener('visibilitychange', keepAwake);

  var asked = linkTo(), last = recall(LAST)[data.day];
  if (asked && asked.t !== null) follow(asked.seg, asked.t, false);
  else resume(asked ? asked.seg : segs.filter(function (s) { return s.id === last; })[0] || segs[0], false);
})();
