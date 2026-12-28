/* Общий суфлёр: все занятия в одном файле. Тот же файл открывается во втором окне с #show и показывает слушателям только слайды.
   Время считается по расписанию занятий, московское, без календарной даты; проверка – ?now=10:15.
   Ключи памяти и сообщений свои: суфлёры к отдельным занятиям и суфлёры других сайтов этот файл не слышат. */
(() => {
  'use strict';
  const D = JSON.parse(document.getElementById('talk').textContent);
  const root = document.documentElement, body = document.body;
  const $ = (selector, box = document) => box.querySelector(selector);
  const $$ = (selector, box = document) => [...box.querySelectorAll(selector)];
  const slides = $$('.thumb .slide'), total = D.slides.length;
  const KEY = 'kapo-prompter-all', KIND = 'kapo-all';
  const BEAT = 500;                                          // так часто окна напоминают о себе друг другу, мс

  /* Общий канал нужен, когда вкладку суфлёра закрыли и открыли заново: прежнее окно слушателей ей уже не «своё». */
  function openChannel() {
    try {
      return new BroadcastChannel(KIND);
    } catch (e) {
      return null;                                           // причина: браузер не даёт общий канал; окно, открытое этой вкладкой, работает и без него
    }
  }
  const channel = openChannel(), newId = () => Math.random().toString(36).slice(2);

  /* Память вкладки (sessionStorage) переживает перезагрузку и не смешивается с соседней вкладкой, общая (localStorage) – закрытие вкладки. */
  function remembered(place, key) {
    try {
      return JSON.parse(window[place].getItem(key));
    } catch (e) {
      return null;                                           // причина: память закрыта или запись испорчена – место подскажет окно слушателей, иначе начинаем сначала
    }
  }
  function remember(place, key, value) {
    try {
      window[place].setItem(key, JSON.stringify(value));
    } catch (e) {
      try {
        window[place].removeItem(key);                       // прежняя запись уже неверна: лучше пустая память, чем старый слайд
      } catch (e2) { /* причина: память закрыта совсем; место не запомнится, показ работает */ }
    }
  }

  if (location.hash.startsWith('#show')) showWindow(); else prompter();


  /* ==================== окно слушателей ====================
     Окно ведёт один суфлёр – хозяин, у него есть номер. Говорят они прямо, если хозяин сам открыл окно, или через общий канал, если суфлёр открыли заново.
     Перезагрузили, а записи о хозяине нет: окно спрашивает по каналу, кто его вёл, и только без ответа идёт к тому, кто его открыл.
     Хозяин пропал: окно стоит на своём слайде и ждёт его. Не дождалось – объявляет всем, что свободно, и переходит только к тому, кто его попросил.
     Смена хозяина слайд не меняет: новый суфлёр сам встаёт на слайд, который видят слушатели. */
  function showWindow() {
    const mat = $('.screen .mat'), lostNote = $('.screen .lost'), opener = window.opener, myId = newId(), HOST = KEY + '-host';
    const WAIT = 6;                                          // столько напоминаний ждём прежнего хозяина, 3 с: перезагрузка суфлёра успевает
    const before = remembered('sessionStorage', HOST) || {};  // окно перезагрузили: хозяин прежний
    let owner = typeof before.owner === 'string' && before.owner ? before.owner : null;
    const was = history.state && history.state.show;         // номер этого окна до перезагрузки: в адресе страницы он живёт и без памяти браузера
    let asking = owner === null && typeof was === 'string' && !!channel;   // записи о хозяине нет: спрашиваем, кто вёл окно
    let direct = !!opener && !asking && (owner === null || before.direct === true);   // говорим с хозяином прямо, а не через канал
    let here = false;                                        // хозяин на связи
    let silence = 0;                                         // сколько напоминаний подряд он молчит
    let shown = 0;                                           // какой слайд на экране
    body.classList.add('show');
    slides.forEach(s => mat.append(s));
    document.title = 'Слайды занятий';

    function fit() {
      mat.style.transform = 'translate(-50%,-50%) scale(' + Math.min(innerWidth / 1280, innerHeight / 720) + ')';
    }
    function put(n) {
      shown = n;
      slides.forEach((s, k) => s.classList.toggle('on', k === n));
      try {
        history.replaceState({ show: myId }, '', '#show-' + (n + 1));
      } catch (e) { /* причина: браузер ограничивает частую смену адреса; номер запишется со следующим слайдом */ }
    }
    const openerGone = () => !opener || opener.closed;
    function state() {                                       // on – хозяин на связи, wait – ждём прежнего, free – окно может взять другой суфлёр
      if (here) return 'on';
      if (asking) return 'wait';
      return !direct && !owner || direct && openerGone() || silence > WAIT ? 'free' : 'wait';
    }

    /* хозяину – напоминание или просьба листать, остальным – чьё окно и какой в нём слайд */
    function say(extra) {
      const message = { kind: KIND, from: 'show', id: myId, at: shown, step: 0, host: owner, ...extra };
      if (direct) {
        if (!openerGone()) opener.postMessage(message, '*');
      } else if (channel && owner) channel.postMessage(message);
    }
    function tellOthers(extra) {
      if (channel) channel.postMessage({ kind: KIND, from: 'show', notice: true, id: myId, at: shown, step: 0, host: owner, state: state(), was: asking ? was : null, ...extra });
    }
    function report(extra) {
      say(extra);
      tellOthers(extra);
    }
    function follow(host, way) {
      if (host !== owner || direct !== (way === 'opener')) remember('sessionStorage', HOST, { owner: host, direct: way === 'opener' });
      owner = host;
      direct = way === 'opener';
      asking = false;
      here = true;
      silence = 0;
      lostNote.hidden = true;
    }
    function hear(d, way) {
      if (!d || d.kind !== KIND || d.from !== 'talk' || typeof d.host !== 'string') return;
      if (d.hello) return report();
      if (d.bye) {
        if (here && d.host === owner) here = false;
        return tellOthers();
      }
      if (d.take) {                                          // any – попросил человек или отозвался тот, кто вёл окно до перезагрузки; free – суфлёр, который открыли заново на том же слайде
        if (d.take !== 'any' && state() !== 'free') return;
        follow(d.host, way);
        return report();
      }
      if (d.host !== owner && !(direct && way === 'opener')) return;
      if (!Number.isInteger(d.to) || !slides[d.to]) return;
      const found = !here;
      follow(d.host, way);
      if (d.to !== shown) put(d.to);
      window.siteTheme.follow(d.theme);
      say({ seen: !found });                                 // «вижу такой-то слайд»; на это суфлёр не отвечает
    }
    addEventListener('message', e => { if (opener && e.source === opener) hear(e.data, 'opener'); });
    if (channel) {
      channel.onmessage = e => {
        const d = e.data;
        if (d && (d.hello || d.bye || d.id === myId)) hear(d, 'channel');
      };
    }
    setInterval(() => {
      silence += 1;
      if (asking && silence > WAIT) {                        // никто не отозвался: хозяин – тот, кто открыл окно
        asking = false;
        direct = !openerGone();
        if (direct) silence = 0;
      }
      if (direct && openerGone() || silence > (direct ? 8 : 3)) here = false;
      lostNote.hidden = here || silence <= WAIT;
      report();
    }, BEAT);
    addEventListener('pagehide', () => report({ bye: true }));

    const step = d => { if (here) say({ step: d }); };
    function toggleFullscreen() {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (root.requestFullscreen) root.requestFullscreen().catch(() => { /* причина: полный экран запрещён, слайд и так занимает всё окно */ });
    }
    addEventListener('keydown', e => {
      const d = { ArrowRight: 1, PageDown: 1, ' ': 1, ArrowLeft: -1, PageUp: -1 }[e.key];
      if (d) {
        step(d);
        e.preventDefault();
      } else if ('fFаА'.includes(e.key)) toggleFullscreen();
    });

    /* щелчок, которым в окно только перешли, слайд не листает */
    let focusedAt = -1e9, justEntered = false;
    addEventListener('focus', e => { focusedAt = e.timeStamp; });
    addEventListener('pointerdown', e => { justEntered = !document.hasFocus() || e.timeStamp - focusedAt < 250; }, true);
    document.addEventListener('click', () => {
      if (!justEntered) step(1);
      justEntered = false;
    });

    addEventListener('resize', fit);
    fit();
    const first = Number(location.hash.slice('#show-'.length)) - 1;
    put(slides[first] ? first : 0);
    report();
  }


  /* ==================== суфлёр ==================== */
  function prompter() {
    const VIEWS = ['slides', 'questions', 'norms', 'plan', 'materials'];

    /* ---------- время ---------- */
    const MIN = 60000, DAY = 1440 * MIN, MSK = 180 * MIN;
    const dayOf = t => Math.floor((t + MSK) / DAY) * DAY - MSK;                          // начало московских суток
    const asked = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(new URLSearchParams(location.search).get('now') || '');
    const skew = asked ? dayOf(Date.now()) + (Number(asked[1]) * 60 + Number(asked[2])) * MIN - Date.now() : 0;
    const now = () => Date.now() + skew;
    const minuteOf = t => Math.floor((t + MSK) / MIN);
    const two = n => String(n).padStart(2, '0');
    const clock = t => { const m = minuteOf(t) % 1440; return Math.floor(m / 60) + ':' + two(m % 60); };
    const span = (a, b) => clock(a) + '–' + clock(b);
    const minSec = m => { const s = Math.round(Math.abs(m) * 60); return Math.floor(s / 60) + ':' + two(s % 60); };
    function long(minutes) {
      const m = Math.max(1, Math.ceil(minutes));
      return m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + m % 60 + ' мин' : '');
    }
    const about = m => m < 1 ? 'минуту' : long(Math.floor(m));

    /* у занятия: first – первый слайд, count – сколько их, min – сколько минут; starts[i] – с какой минуты занятия идёт слайд i. В варианте на 45 минут слайды не из списка short идут ноль минут */
    const starts = [], briefStarts = [];
    D.lessons.forEach(L => {
      L.first = D.slides.findIndex(s => s.n === L.n);
      L.count = D.slides.filter(s => s.n === L.n).length;
      L.min = L.briefMin = 0;
      for (let k = L.first; k < L.first + L.count; k++) {
        starts.push(L.min);
        briefStarts.push(L.briefMin);
        L.min += D.slides[k].min;
        if (L.short.includes(k)) L.briefMin += D.slides[k].min;
      }
    });
    const lessonOf = i => D.lessons.find(L => L.n === D.slides[i].n);
    /* слайды занятия после текущего, которые можно пропустить, если отстаёте */
    const canSkip = i => lessonOf(i).late.filter(k => k > i && !isOut(k));
    const startOf = (k, brief) => (brief ? briefStarts : starts)[k];
    const restOf = (L, from, brief) => (brief ? L.briefMin : L.min) - startOf(from, brief);   // сколько минут по плану на слайды от from до конца занятия
    const scheduled = L => { const d = dayOf(now()); return { begin: d + L.start * MIN, end: d + L.end * MIN }; };

    /* ---------- память ----------
       Свой ход занятия: оно началось в begin, слайд from идёт с минуты t, последний закончится в end; brief – вариант на 45 минут,
       limit – когда кончается само занятие: вариант может закончиться раньше. */
    const REHEARSAL = 15 * MIN;                                                          // ход, который кончился до начала занятия по расписанию или в первые его минуты, – репетиция
    const whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
    function goodShift(L, o) {
      if (!o || !whole(o.from, L.first, L.first + L.count - 1)) return false;
      const begin = o.begin === undefined ? o.t : o.begin;
      if (![begin, o.t, o.end].every(Number.isFinite)) return false;
      const t = now();
      /* Дольше самого занятия ход не бывает: «Начинаем сейчас» даёт времени не больше, чем нужно всем слайдам, а «Пересчитать» начало и конец не двигает. Минута – запас на округление. */
      if (begin > o.t || o.t > t + MIN || o.end <= o.t || o.end - begin > (L.min + 1) * MIN) return false;
      if (o.brief === true && !goodBrief(L, o)) return false;
      if (t < o.end) return true;
      const s = scheduled(L);                                                            // закончился. Не короче расписания – помним до конца суток, начали и закончили раньше – до конца занятия по расписанию, репетицию забываем сразу
      return dayOf(o.t) === dayOf(t) && (o.end >= s.end || t < s.end && o.end > s.begin + REHEARSAL);
    }
    /* Вариант на 45 минут длится не дольше своих слайдов и кончается не позже занятия. В прежних записях конца занятия нет, для них это конец по расписанию. */
    function goodBrief(L, o) {
      const limit = o.limit === undefined ? scheduled(L).end : o.limit;
      return Number.isFinite(limit) && o.end <= limit && limit - (o.begin === undefined ? o.t : o.begin) <= (L.min + 1) * MIN && o.end - o.t <= L.briefMin * MIN;
    }
    /* два ручных старта наложились: действует последний. begin – когда занятие начали, t – когда пересчитали в последний раз; ход, который к новому старту закончился, остаётся */
    function lastStarts(shift) {
      const list = Object.entries(shift).sort(([, a], [, b]) => b.begin - a.begin || b.t - a.t), left = [];
      list.forEach(([n, o]) => { if (left.every(([, x]) => o.end <= x.t || x.end <= o.t)) left.push([n, o]); });
      return Object.fromEntries(left);
    }
    /* Своя запись – только в памяти вкладки. В общую пишет и соседняя вкладка: слайд оттуда – подсказка, показать его у себя можно, а в зал отправлять нельзя. */
    function readMemory() {
      const [own, shared] = ['sessionStorage', 'localStorage'].map(place => remembered(place, KEY)).map(x => x && typeof x === 'object' && !Array.isArray(x) ? x : null);
      const k = own || shared || {}, isSlide = x => whole(x, 0, total - 1), mine = !!own && isSlide(own.i), sure = mine && own.sure !== false;
      const old = k.shift && typeof k.shift === 'object' ? k.shift : {}, shift = {}, refused = [];
      D.lessons.forEach(L => {
        const o = old[L.n];
        if (goodShift(L, o)) shift[L.n] = { from: o.from, t: o.t, begin: o.begin === undefined ? o.t : o.begin, end: o.end, brief: o.brief === true, limit: o.end };
        else if (o && o.brief === true && o.end > now() && goodShift(L, { ...o, brief: false })) refused.push(L);   // негоден только сам вариант: без объяснения время на экране сменилось бы молча
      });
      return {
        sure,
        refused,
        place: sure && isSlide(own.place) && own.place !== own.i ? own.place : null,
        keep: { i: mine ? own.i : shared && isSlide(shared.i) ? shared.i : 0, view: VIEWS.includes(k.view) ? k.view : 'slides', fs: whole(k.fs, 17, 60) ? k.fs : 0, only: k.only === true, shift: lastStarts(shift) }
      };
    }
    const memory = readMemory(), keep = memory.keep;
    let sure = memory.sure;                                                              // место своё: из своей записи или его выбрал преподаватель. Пока нет – верен слайд, который назовёт окно слушателей, когда бы оно ни отозвалось
    let waiting = !sure;                                                                 // первые полторы секунды ждём окно: «Вперёд» листает от его слайда
    let steps = 0;                                                                       // на сколько слайдов просили перелистнуть, пока ждали: от него их и отсчитаем
    let place = memory.place;                                                            // слайд, с которого ушли к чужому слайду
    function save() {
      remember('sessionStorage', KEY, { ...keep, sure, place });
      remember('localStorage', KEY, keep);
    }

    /* ---------- ход занятий ---------- */
    function plan(L) {
      const o = keep.shift[L.n], s = scheduled(L);
      if (goodShift(L, o)) return { from: o.from, t: o.t, rate: (o.end - o.t) / MIN / (restOf(L, o.from, o.brief) || 1), begin: o.begin, end: o.end, limit: o.limit, own: true, brief: o.brief };
      return { from: L.first, t: s.begin, rate: 1, begin: s.begin, end: s.end, limit: s.end, own: false, brief: false };
    }
    const isOut = k => { const L = lessonOf(k); return plan(L).brief && !L.short.includes(k); };        // занятие идёт в варианте на 45 минут, и слайда в нём нет
    const lengthOf = k => isOut(k) ? 0 : D.slides[k].min;
    const isOn = L => { const p = plan(L), t = now(); return t >= p.begin && t < p.end; };
    function begins(i) {                                                                 // null – слайд остался до места, с которого пересчитали
      const p = plan(lessonOf(i));
      return i < p.from ? null : p.t + (startOf(i, p.brief) - startOf(p.from, p.brief)) * p.rate * MIN;
    }
    const ends = i => begins(i) + lengthOf(i) * plan(lessonOf(i)).rate * MIN;
    function running() {
      const on = D.lessons.filter(isOn);
      return on.find(L => plan(L).own) || on[0] || null;
    }
    function due() {                                                                     // какой слайд должен идти сейчас
      const L = running(), t = now();
      if (!L) return -1;
      for (let k = L.first; k < L.first + L.count; k++) if (begins(k) !== null && t >= begins(k) && t < ends(k)) return k;
      return -1;
    }
    /* последний ручной старт главный: у занятия, которое шло в эту минуту, свой ход снимается */
    function setShift(L, shift) {
      sure = true;
      D.lessons.forEach(x => { if (x !== L && isOn(x)) delete keep.shift[x.n]; });
      keep.shift[L.n] = shift;
      save();
    }
    function forgetOldShifts() {
      const old = D.lessons.filter(L => keep.shift[L.n] && !goodShift(L, keep.shift[L.n]));
      old.forEach(L => {
        const end = keep.shift[L.n].end;
        delete keep.shift[L.n];
        if (L === lessonOf(i) || !told.hidden) say('Занятие ' + L.n + ' по вашему старту закончилось в ' + clock(end) + '. Время снова по расписанию: ' + span(plan(L).begin, plan(L).end) + '.');
      });
      if (old.length) save();
    }
    const pauseTime = g => ({ begin: dayOf(now()) + g.start * MIN, end: dayOf(now()) + g.end * MIN });

    function dayLine(L) {
      const t = now();
      if (L) return 'идёт занятие ' + L.n + ', ещё ' + long((plan(L).end - t) / MIN);
      const next = D.lessons.find(x => plan(x).begin > t);
      if (!next) return 'занятия дня закончились';
      const wait = 'занятие ' + next.n + ' через ' + long((plan(next).begin - t) / MIN);
      const gap = D.pauses.find(g => t >= pauseTime(g).begin && t < pauseTime(g).end);
      return gap && gap.after === next.n - 1 ? gap.name + ', ' + wait : wait;
    }
    function state(i) {
      const L = lessonOf(i), p = plan(L), t = now(), a = begins(i);
      if (t < p.begin) return ['занятие ' + L.n + ' начнётся в ' + clock(p.begin), ''];
      if (t >= p.end) return ['занятие ' + L.n + ' закончилось в ' + clock(p.end), ''];
      if (a === null) return ['этот слайд уже пройден', ''];
      if (isOut(i)) return ['этого слайда нет в варианте на 45 минут', ''];
      if (t > ends(i) + MIN / 2) return ['отстаём на ' + about((t - ends(i)) / MIN), 'late'];
      if (t < a - MIN / 2) return ['опережаем на ' + about((a - t) / MIN), 'early'];
      const end = ends(i), soon = t < end && minuteOf(t) === minuteOf(end);                // слайд кончится в эту же минуту: без секунд срок выглядит уже наступившим
      return ['по плану, слайд до ' + clock(end) + (soon ? ':' + two(Math.floor(end / 1000) % 60) : ''), ''];
    }
    /* на какие перерывы и занятия заходит занятие, которое только что начали */
    function runsInto(L, begin, end) {
      const list = [], first = minuteOf(begin), last = minuteOf(end);
      const add = (time, all, part) => {
        const a = minuteOf(time.begin), b = minuteOf(time.end), m = Math.min(last, b) - Math.max(first, a);
        if (m > 0) list.push('на ' + (first <= a && last >= b ? all : long(m) + ' ' + part));
      };
      D.lessons.forEach(x => {                                                           // занятия до этого уже прошли, важны только следующие
        if (x.n > L.n) add(plan(x), 'всё занятие ' + x.n, 'занятия ' + x.n);
        const g = D.pauses.find(y => y.after === x.n);
        if (g && pauseTime(g).begin > begin) add(pauseTime(g), g.name, g.name === 'обед' ? 'обеда' : 'перерыва');
      });
      if (!list.length) return '';
      return ' Оно заходит ' + (list.length > 1 ? list.slice(0, -1).join(', ') + ' и ' + list[list.length - 1] : list[0]) + '.';
    }

    /* ---------- показ ---------- */
    const views = Object.fromEntries(VIEWS.map(v => [v, $('#v-' + v)]));
    const button = act => $('[data-act=' + act + ']');
    const rows = $$('.row'), told = $('.a-told'), asks = $$('#v-questions .x-q[data-s]'), takes = $$('#v-materials .x-take'), cards = $$('#v-norms .x-norm');
    let i = 0, view = 'slides';
    let card = null;                                                                     // карточка, с которой ушли к слайду: { view, button }
    let drawnTimes = '';                                                                 // для какого хода занятий расставлено время
    let drawnBrief = false;                                                              // слайд показан для варианта на 45 минут
    const scrolled = {};                                                                 // где остановились в каждом разделе
    const say = (text, offer = false) => { told.textContent = text; told.hidden = !text; $('.a-offer').hidden = !offer; };   // offer – предложить вариант на 45 минут
    const el = (tag, text, cls) => { const x = document.createElement(tag); x.textContent = text; if (cls) x.className = cls; return x; };
    const mark = (x, name, on, value) => { if (on) x.setAttribute(name, value); else x.removeAttribute(name); };

    function drawTimes() {
      rows.forEach((r, k) => { const a = begins(k); $('time', r).textContent = a === null ? 'пройден' : isOut(k) ? 'пропуск' : clock(a); });
      $$('[data-at]').forEach(x => { const k = Number(x.dataset.at), a = begins(k); x.textContent = a === null ? 'уже пройден' : isOut(k) ? 'нет в варианте на 45 минут' : 'в ' + clock(a); });
      D.lessons.forEach(L => {
        const p = plan(L), s = scheduled(L), real = span(p.begin, p.end), planned = span(s.begin, s.end), head = $('#v-plan [data-lesson="' + L.n + '"] h3');
        $('time', head).textContent = real;
        $('small', head).textContent = (p.brief ? ', вариант на 45 минут' : '') + (real === planned ? '' : ', по расписанию ' + planned);
      });
      $$('.pause').forEach(x => {
        const g = pauseTime(D.pauses.find(y => y.after === Number(x.dataset.pause))), notes = [], from = minuteOf(g.begin), to = minuteOf(g.end);
        D.lessons.forEach(L => {
          const p = plan(L), a = minuteOf(p.begin), b = minuteOf(p.end);                 // минутами, как на экране: старт в 11:10:20 не заходит на обед в 12:40
          if (a < from && b > from) notes.push('сюда заходит занятие ' + L.n + ', идёт до ' + clock(p.end));
          else if (a >= from && a < to) notes.push('занятие ' + L.n + ' началось в ' + clock(p.begin));
        });
        $('em', x).textContent = notes.join('; ');
        $('em', x).hidden = !notes.length;
      });
      const p = plan(lessonOf(i)), a = begins(i), length = 'на слайд ' + minSec(lengthOf(i) * p.rate);
      let when = ', уже пройден';
      if (a !== null) when = clock(a) === clock(ends(i)) ? ', по плану в ' + clock(a) : ', по плану ' + span(a, ends(i));
      $('.s-time').textContent = isOut(i) ? 'в варианте на 45 минут этот слайд пропускают' : length + when + (p.brief ? ', вариант на 45 минут' : '');
    }
    function tick() {
      forgetOldShifts();
      const t = now(), L = running(), [text, cls] = state(i), dueNow = due(), p = plan(lessonOf(i));
      const clockBox = $('.a-clock b'), line = $('.a-state');
      clockBox.textContent = clock(t);
      clockBox.append(el('small', 'МСК'));
      const skip = cls === 'late' ? canSkip(i) : [];
      line.textContent = text + (skip.length ? ', можно пропустить: ' + skip.map(k => k + 1).join(', ') : '');
      line.className = 'a-state ' + cls;
      $('.a-day').textContent = dayLine(L);
      if (!isOn(lessonOf(i))) $('.a-offer').hidden = true;                               // сокращать нечего: занятие кончилось
      button('reset').hidden = !p.own;                                                   // свой ход занятия: вместо «Начинаем сейчас» – «Сброс»
      button('start').hidden = p.own && t < p.end;
      $('.a-line i').style.width = Math.max(0, Math.min(100, (t - p.begin) / (p.end - p.begin) * 100)) + '%';
      rows.forEach((r, k) => { r.classList.toggle('due', k === dueNow); $('strong', r).hidden = k !== dueNow; });
      $$('.pause').forEach(x => {
        const g = pauseTime(D.pauses.find(y => y.after === Number(x.dataset.pause)));
        $('strong', x).hidden = !!L || t < g.begin || t >= g.end;
      });
      const course = JSON.stringify(D.lessons.map(x => plan(x)));
      if (course !== drawnTimes) {                                                       // наступили другие сутки, пересчитали или свой ход забылся
        drawnTimes = course;
        if (drawnBrief !== p.brief) drawSlide();                                         // у варианта на 45 минут бывают своя речь и своя раздача листов
        drawTimes();
        drawFoot();                                                                      // в варианте на 45 минут следующий слайд другой
      }
    }
    function drawFoot() {
      const onSlides = view === 'slides', to = along(i, 1), next = to === i ? null : D.slides[to];
      button('back').textContent = onSlides ? '‹ Назад' : '‹ К слайду ' + (i + 1);
      button('on').textContent = onSlides ? 'Вперёд ›' : 'В начало';
      button('back').disabled = onSlides && along(i, -1) === i;
      button('on').disabled = onSlides && !next;
      button('return').hidden = !(onSlides && card);
      if (card) button('return').textContent = { questions: '‹ К вопросу', norms: '‹ К норме', materials: '‹ К материалам' }[card.view];
      $('.a-place').hidden = place === null;
      if (place !== null) button('place').replaceChildren(el('span', '‹ Вернуться на слайд ' + (place + 1), 'x-wide'), el('span', '‹ На слайд ' + (place + 1), 'x-slim'));
      let hint = i === total - 1 ? 'Это последний слайд' : 'Это последний слайд варианта на 45 минут';
      if (!onSlides) hint = 'Слайд ' + (i + 1) + ' остался на месте';
      else if (next) hint = 'Дальше: ' + (to + 1) + '. ' + next.title + (next.n !== D.slides[i].n ? ' (занятие ' + next.n + ')' : '');
      $('.a-next p').textContent = hint;
    }
    function drawSlide() {
      const s = D.slides[i];
      drawnBrief = plan(lessonOf(i)).brief;
      const copyTo = (list, box) => {
        box.replaceChildren(...list.map(x => { const copy = x.cloneNode(true); copy.hidden = false; copy.open = false; return copy; }));
        return list.length;
      };
      slides.forEach((x, k) => x.classList.toggle('on', k === i));
      $('.a-pos b').textContent = i + 1;
      $('.a-pos small').textContent = 'занятие ' + s.n + ', слайд ' + s.i;
      $('.s-block').textContent = 'Занятие ' + s.n + ', слайд ' + s.i + ' · ' + s.block;
      $('.s-head h2').textContent = s.title;
      $('.s-say').replaceChildren(...(drawnBrief && s.brief || s.say).map(text => {
        const cue = /^\[([^]*)\]$/.exec(text);                                           // в квадратных скобках – подсказка ведущему, вслух её не читают
        return el('p', cue ? cue[1] : text, cue ? 'x-cue' : '');
      }));
      const L = lessonOf(i), marks = [L.late.includes(i) && 'можно пропустить, если отстаёте', !L.short.includes(i) && 'нет в варианте на 45 минут'].filter(Boolean);
      $('.s-marks').replaceChildren(...marks.map(text => el('span', text)));
      $('.s-marks').hidden = !marks.length;
      $('.s-take').hidden = !copyTo(takes.filter(x => Number(x.dataset.s) === i && (drawnBrief || !x.hasAttribute('data-brief'))), $('.s-take div'));
      $('.s-qa').hidden = !copyTo(asks.filter(x => Number(x.dataset.s) === i), $('.s-qa div'));
      $('.s-no').hidden = !s.warn;
      $('.s-no p').textContent = s.warn;
      const count = copyTo(cards.filter(x => x.dataset.s.split(' ').includes(String(i))), $('.s-norms div'));
      $('.s-norms').hidden = !count;
      $('.s-norms summary').textContent = 'Нормы к слайду: ' + count;
      rows.forEach((r, k) => { r.classList.toggle('x-cur', k === i); mark(r, 'aria-current', k === i, 'true'); });
    }
    const inside = n => Math.max(0, Math.min(total - 1, n));
    /* на какой слайд приведут шаги «Вперёд» и «Назад»: слайдов, которых нет в варианте на 45 минут, они не касаются */
    function along(from, steps) {
      const way = Math.sign(steps);
      let at = from;
      for (let left = Math.abs(steps); left; left -= 1) {
        let k = at + way;
        while (D.slides[k] && isOut(k)) k += way;
        if (!D.slides[k]) break;
        at = k;
      }
      return at;
    }
    function go(n) {
      const hot = document.activeElement, before = i;
      i = inside(n);
      if (i !== before) say('');                                                         // сообщение относилось к прежнему слайду
      if (i === place) place = null;
      keep.i = i;
      save();
      drawSlide();
      if (view === 'slides') scrollTo(0, 0);
      drawFoot();
      drawTimes();
      tick();
      tellAll();
      if (hot && hot.disabled) $('.s-head').focus({ preventScroll: true });              // кнопка отключилась на краю: клавиатура остаётся на странице
    }
    /* место выбрали сами или его назвало окно слушателей: дальше верно оно */
    function goTo(n) {
      sure = true;
      go(n);
    }
    function turn(step) {
      if (sure || !waiting) return goTo(along(i, step));
      steps += step;                                                                     // у края подсказки номер не меняется, а нажатие считается
      go(along(i, step));
    }
    /* ушли к чужому слайду: запомнить, куда вернуться */
    function leave(from) {
      place = from;
      save();
    }

    const headHeight = () => getComputedStyle($('.a-top')).position === 'fixed' ? $('.a-top').offsetHeight : 0;
    const field = name => $('input[type=search]', views[name]);
    function toField(name) {
      scrollTo(0, 0);
      field(name).focus({ preventScroll: true });
      field(name).select();
    }
    function open(name, { back = false, typing = false } = {}) {
      if (name === view && !back) {
        scrollTo(0, 0);
      } else {
        scrolled[view] = scrollY;
        view = name;
        keep.view = name;
        save();
        VIEWS.forEach(x => { views[x].hidden = x !== name; });
        $$('.a-tabs button').forEach(b => mark(b, 'aria-current', b.dataset.view === name, 'page'));
        if (name !== 'slides') card = null;
        drawFoot();
        measure();
        let top = name === 'slides' ? 0 : scrolled[name] || 0;
        if (name === 'plan' && !field('plan').value) top = scrollY + rows[i].getBoundingClientRect().top - headHeight() - innerHeight / 4;
        scrollTo(0, Math.max(0, top));
      }
      if (typing && (name === 'questions' || name === 'norms')) toField(name);
    }
    /* к слайду из вопроса, нормы, материалов или плана */
    function jump(n, from) {
      const was = view, away = i, free = place === null;
      goTo(n);
      open('slides');
      card = was === 'slides' || was === 'plan' ? null : { view: was, button: from };
      if (card && free && i !== away) leave(away);                                      // первое место главное, пока к нему не вернулись
      drawFoot();
      $('.s-head').focus({ preventScroll: true });
    }

    /* ---------- окна слушателей ----------
       windows – окна, которые ведёт эта вкладка: { way – окно, открытое ею самой, или null для общего канала, id, at – какой слайд там виден, silence, gone, heard }
       others – окна без хозяина и окна другой вкладки: их только видно, берут их кнопкой */
    const windows = [], others = new Map(), MINE = KEY + '-id', doc = newId();
    const oldId = remembered('sessionStorage', MINE);
    let myId = typeof oldId === 'string' && oldId ? oldId : newId();                     // номер переживает перезагрузку: окно узнаёт своего суфлёра
    let askedTwice = false;
    let offered = null;                                                                  // чужое окно, о котором сказано в шапке
    let taking = '';                                                                     // номер окна, которое попросили кнопкой
    let hint = null;                                                                     // окно без хозяина, чей слайд показываем, пока не отозвалось своё
    let fresh = true;                                                                    // вкладку только что открыли: свободное окно на том же слайде берём без вопроса
    remember('sessionStorage', MINE, myId);
    setTimeout(() => { fresh = false; }, 5000);
    const call = message => channel.postMessage({ kind: KIND, from: 'talk', host: myId, ...message });
    const toWindow = w => {
      const message = { id: w.id, to: i, theme: root.dataset.theme };
      if (w.way) w.way.postMessage({ kind: KIND, from: 'talk', host: myId, ...message }, '*'); else call(message);
    };
    const isLive = w => !w.gone && w.silence < 4;
    /* пока своего места не знаем, писать некому: окно попадает в список, только когда само назвало свой слайд */
    const tellAll = () => windows.forEach(w => { if (!w.gone) toWindow(w); });
    function hearWindow(d, way) {
      if (!d || d.kind !== KIND || d.from !== 'show' || typeof d.id !== 'string' || !whole(d.at, 0, total - 1) || ![0, 1, -1].includes(d.step)) return;
      if (d.notice) return hearNotice(d);
      if (!way && d.host !== myId) return;                                               // это окно другого суфлёра
      if (!sure && !d.bye) goTo(along(d.at, steps));
      const known = others.get(d.id);
      others.delete(d.id);
      let w = windows.find(x => x.id === d.id || way && x.way === way);
      if (!w) windows.push(w = { way: known ? known.way : null });
      if (way) w.way = way;
      Object.assign(w, { id: d.id, at: d.at, silence: 0, gone: d.bye === true, heard: Date.now() });
      if (taking === d.id) settle(d.at);
      if (d.step && !d.bye) go(along(i, d.step));
      else if (!d.seen && !d.bye) toWindow(w);
      drawWindows();
    }
    /* окно сообщило всем, чьё оно и какой в нём слайд */
    function hearNotice(d) {
      const lostUs = typeof d.was === 'string' && !d.bye && windows.find(x => x.id === d.was || x.id === d.id);
      if (lostUs) {                                                                      // наше окно перезагрузили, и оно не помнит, кто его вёл
        lostUs.id = d.id;
        return call({ id: d.id, take: 'any' });
      }
      if (d.bye || d.host === myId) {
        others.delete(d.id);
        if (hint === d.id) hint = null;
        return drawWindows();
      }
      const k = windows.findIndex(x => x.id === d.id), before = others.get(d.id);
      let way = before ? before.way : null;
      if (k >= 0) {
        if (d.state !== 'on') return;                                                    // своё окно, просто ещё не отозвалось
        way = windows[k].way;
        windows.splice(k, 1);                                                            // окно забрала другая вкладка
      }
      others.set(d.id, { id: d.id, at: d.at, state: d.state, silence: 0, way });
      if (!sure && d.state !== 'on' && (!hint || hint === d.id)) {                       // суфлёр открыли заново без памяти: слайд подскажет окно, а своим он станет, когда окно возьмём
        hint = d.id;
        if (i !== along(d.at, steps)) go(along(d.at, steps));
      }
      adopt();
      drawWindows();
    }
    /* Вкладку открыли заново: свободное окно берём без вопроса, если в нём наш слайд. Без памяти – только после ожидания: своё окно успевает отозваться раньше чужого. */
    function adopt() {
      if (!fresh || !sure && waiting || windows.some(isLive)) return;
      const free = [...others.values()].find(x => x.state === 'free' && x.silence < 4 && (sure ? x.at === i : x.id === hint));
      if (free) call({ id: free.id, take: 'free' });
    }
    /* окно взяли кнопкой: слайд в зале прежний, на него встаёт суфлёр */
    function settle(at) {
      const away = i, free = place === null;
      taking = '';
      goTo(at);
      open('slides');
      card = null;
      if (free && i !== away) leave(away);
      drawFoot();
      say('Окно слушателей теперь ведёт эта вкладка. Слайд в зале не сменился: ' + (at + 1) + '.');
      $('.s-head').focus({ preventScroll: true });
    }
    function drawWindows() {
      windows.forEach(w => { if (w.way && w.way.closed) w.gone = true; });
      const last = windows.filter(isLive)[0] || [...windows].sort((a, b) => b.heard - a.heard)[0], live = !!last && isLive(last);
      let text = '', brief = '';
      if (last) [text, brief] = live ? ['видят слайд ' + (last.at + 1), 'открыто'] : last.gone ? ['окно закрыто', 'закрыто'] : ['окно не отвечает', 'молчит'];
      $$('.a-seen').forEach(x => {
        x.textContent = x.closest('.a-more') ? brief : text;                             // на телефоне кнопка «Ещё» узкая
        x.hidden = !text;
        x.classList.toggle('bad', !!last && !live);
      });
      const near = [...others.values()].filter(x => x.silence < 4 && x.state !== 'wait');
      offered = live ? null : near.find(x => x.state === 'free') || near[0] || null;
      const words = !offered ? '' : (offered.state === 'free' ? 'Окно слушателей свободно' : 'Окном слушателей управляет другая вкладка') + ', на нём слайд ' + (offered.at + 1) + '.';
      if ($('.a-other span').textContent !== words) $('.a-other span').textContent = words;
      $('.a-other').hidden = !offered || !sure && waiting;                               // пока ждём своё окно, о чужом не говорим
    }
    function takeWindow() {
      if (!offered) return;
      taking = offered.id;
      call({ id: offered.id, take: 'any' });
    }
    addEventListener('message', e => { if (e.source && e.source.opener === window) hearWindow(e.data, e.source); });
    if (channel) {
      channel.onmessage = e => {
        const d = e.data;
        if (!d || d.kind !== KIND || d.from !== 'talk') return hearWindow(d, null);
        if (d.hello && d.host === myId && d.doc !== doc) call({ clash: d.doc });         // вкладку скопировали вместе с её памятью: окно остаётся у первой
        else if (d.clash === doc) {
          myId = newId();
          remember('sessionStorage', MINE, myId);
          windows.length = 0;
          drawWindows();
        }
      };
      call({ hello: true, doc });
      addEventListener('pagehide', () => call({ bye: true }));
    }
    setInterval(() => {
      windows.forEach(w => { w.silence += 1; });
      others.forEach(w => { w.silence += 1; });
      tellAll();
      drawWindows();
    }, BEAT);
    setTimeout(() => { waiting = false; adopt(); }, 1500);                               // своё окно молчит или его нет: дальше листаем сами, но место ещё не своё

    function openWindow() {
      const live = windows.find(isLive), howTo = 'Перенесите окно на проектор и нажмите в нём F: слайд займёт весь экран.';
      if (live && live.way) {
        live.way.focus();
        return say(howTo);
      }
      if (live && !askedTwice) {                                                         // окно осталось от закрытой вкладки: вывести его вперёд браузер не даёт
        askedTwice = true;
        return say('Окно слушателей уже открыто и показывает слайд ' + (live.at + 1) + '. Если его не видно, нажмите ещё раз: откроется новое.');
      }
      if (offered && !askedTwice) {
        askedTwice = true;
        return say('Окно слушателей уже открыто. Чтобы вести его отсюда, нажмите «Забрать окно». Если нужно второе, нажмите «Окно для слушателей» ещё раз.');
      }
      askedTwice = false;
      sure = true;                                                                       // место новому окну даём мы, спрашивать его не о чем
      save();
      const opened = window.open(location.pathname + location.search + '#show-' + (i + 1), offered ? '_blank' : 'kapo-show-all', 'popup,width=1280,height=760');   // имя занято чужим окном: нужно новое
      say(opened ? howTo : 'Браузер не открыл второе окно. Разрешите всплывающие окна для этой страницы и нажмите ещё раз.');
    }

    /* ---------- кнопки ---------- */
    function setSize(change) {
      const was = keep.fs || parseInt(getComputedStyle(body).getPropertyValue('--fs'), 10);
      keep.fs = Math.max(17, Math.min(60, was + change));
      body.style.setProperty('--fs', keep.fs + 'px');
    }
    function setOnly(on) {
      keep.only = on;
      body.classList.toggle('only', on);
      button('only').setAttribute('aria-pressed', String(on));
      measure();
    }
    /* занятие не идёт: пересчитывать и сокращать нечего, новый отсчёт даёт только «Начинаем сейчас» */
    function notNow(L, p) {
      if (!button('start').offsetParent) act.tools(button('tools'));
      say('Занятие ' + L.n + (now() < p.begin ? ' начнётся в ' + clock(p.begin) : ' закончилось в ' + clock(p.end)) + '. Если вы ведёте его сейчас, нажмите «Начинаем сейчас».');
      onward();
    }
    function spread() {                                                                  // «Пересчитать»
      tick();                                                                            // занятие могло кончиться только что: «Сброс» уступает место «Начинаем сейчас»
      const L = lessonOf(i), p = plan(L), t = now(), brief = p.brief && restOf(L, i, true) > 0, rest = restOf(L, i, brief), left = (p.end - t) / MIN;   // короткий вариант кончился, а время есть: дальше идут все слайды
      if (t < p.begin || t >= p.end) return notNow(L, p);
      setShift(L, { from: i, t, begin: p.begin, end: p.end, brief, limit: p.limit });
      tick();
      const skip = canSkip(i), free = skip.reduce((sum, k) => sum + D.slides[k].min, 0);
      const drop = skip.length ? ' Можно пропустить ' + (skip.length > 1 ? 'слайды ' : 'слайд ') + skip.map(k => k + 1).join(', ') + ': это ' + long(free) + '.' : '';
      const cut = left < rest * .7 ? ' По плану на них нужно ' + long(rest) + '.' + drop + (brief ? '' : ' Как сократить занятие, написано в «Материалах»: «Если времени мало».') : '';
      say('Пересчитано до ' + clock(p.end) + ': осталось ' + long(left) + ', слайдов ' + inPlay(L).length + share(left / rest) + cut, canShorten(L));
      onward();
    }
    const inPlay = L => D.slides.map((_, k) => k).filter(k => k >= i && lessonOf(k) === L && !isOut(k));
    const share = rate => isOut(i) ? '. Этого слайда в варианте на 45 минут нет, «Вперёд» откроет слайд ' + (along(i, 1) + 1) + '.' : ', на этот – ' + minSec(lengthOf(i) * rate) + '.';
    const canShorten = L => { const need = restOf(L, i, true); return !plan(L).brief && need > 0 && need < restOf(L, i, false); };
    /* Время пошло по-новому: дальше пробел должен листать, а не нажимать ту же кнопку ещё раз или её соседку «Сброс» */
    function onward() {
      (view === 'slides' ? $('.s-head') : button('fit')).focus({ preventScroll: true });
    }
    /* «Вариант на 45 минут»: слайды варианта идут столько, сколько им нужно, но не дольше самого занятия */
    function shorten() {
      tick();
      const L = lessonOf(i), p = plan(L), t = now(), need = restOf(L, i, true);
      if (t < p.begin || t >= p.end) return notNow(L, p);                                // кнопку могли нажать в ту самую секунду, когда занятие кончилось
      const end = Math.min(p.end, t + need * MIN);
      setShift(L, { from: i, t, begin: p.begin, end, brief: true, limit: p.limit });
      tick();
      say('Занятие ' + L.n + ' идёт в варианте на 45 минут, до ' + clock(end) + ': слайдов ' + inPlay(L).length + share((end - t) / MIN / need) + ' Остальные «Вперёд» и «Назад» пропускают, вернёт их «Сброс».');
      onward();
    }
    function startNow() {
      const L = lessonOf(i), t = now(), end = t + restOf(L, i, false) * MIN;
      setShift(L, { from: i, t, begin: t, end, brief: false, limit: end });
      tick();
      say('Занятие ' + L.n + ' идёт с ' + clock(t) + ' до ' + clock(end) + (i > L.first ? ', начиная со слайда ' + D.slides[i].i : '') + '.' + runsInto(L, t, end), canShorten(L));
      onward();
    }
    function resetTime() {
      const L = lessonOf(i);
      delete keep.shift[L.n];
      save();
      tick();
      say('Занятие ' + L.n + ' снова по расписанию: ' + span(plan(L).begin, plan(L).end) + '.');
      onward();
    }
    const act = {
      where: () => open(view === 'plan' ? 'slides' : 'plan'),
      back: () => { if (view === 'slides') turn(-1); else open('slides'); },
      on: () => { if (view === 'slides') turn(1); else scrollTo(0, 0); },
      return: () => { const to = card; open(to.view, { back: true }); to.button.focus({ preventScroll: true }); },
      place: () => { goTo(place); open('slides'); card = null; drawFoot(); $('.s-head').focus({ preventScroll: true }); },
      forget: () => { leave(null); drawFoot(); $('.s-head').focus({ preventScroll: true }); },
      fit: spread,
      start: startNow,
      reset: resetTime,
      brief: shorten,
      tools: b => b.setAttribute('aria-expanded', String($('.a-tools').classList.toggle('open'))),
      screen: openWindow,
      take: takeWindow,
      only: () => { setOnly(!keep.only); save(); if (view !== 'slides') open('slides'); },
      less: () => { setSize(-2); save(); },
      more: () => { setSize(2); save(); },
      theme: () => window.siteTheme.flip(),
      clear: b => finders[b.closest('.view').id.slice(2)].clear(),
      all: b => finders[b.closest('.view').id.slice(2)].everywhere()
    };
    /* под палец экранную клавиатуру без просьбы не поднимаем */
    let finger = false;
    addEventListener('pointerdown', e => { finger = e.pointerType !== 'mouse'; }, true);
    addEventListener('keydown', () => { finger = false; }, true);
    document.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (!['fit', 'start', 'reset', 'brief'].includes(b.dataset.act)) say('');
      if (b.dataset.act) act[b.dataset.act](b);
      else if (b.dataset.view) open(b.dataset.view, { typing: !finger });
      else if (b.dataset.go) jump(Number(b.dataset.go), b);
    });
    addEventListener('sitetheme', tellAll);
    addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const input = e.target.closest('input'), k = e.key;
      if (k === 'Escape') {
        if (input && input.value) act.clear(input);
        else if (view !== 'slides') open('slides');
        else return;
        return e.preventDefault();
      }
      if (input) return;
      if (k === '/' || e.code === 'Slash' && !e.shiftKey) {                              // в русской раскладке на этой клавише точка
        if (view === 'slides') open('questions', { typing: true }); else toField(view);
        return e.preventDefault();
      }
      if (/^[1-5]$/.test(k)) {
        open(VIEWS[k - 1], { typing: true });
        return e.preventDefault();
      }
      if (view !== 'slides') return;
      if (k === 'ArrowRight' || k === 'PageDown' || k === ' ' && !e.target.closest('button,summary,a')) turn(1);
      else if (k === 'ArrowLeft' || k === 'PageUp') turn(-1);
      else if (k === 'Home') goTo(0);
      else if (k === 'End') goTo(total - 1);
      else return;
      e.preventDefault();
    });
    let hand = null;                                                                     // где палец коснулся экрана
    addEventListener('touchstart', e => {
      hand = view === 'slides' && e.touches.length === 1 && !e.target.closest('.a-top,.a-nav,.s-more') ? e.touches[0] : null;
    }, { passive: true });
    addEventListener('touchend', e => {
      if (!hand) return;
      const up = e.changedTouches[0], x = hand.clientX - up.clientX, y = hand.clientY - up.clientY;
      hand = null;
      if (Math.abs(x) > 70 && Math.abs(x) > 2 * Math.abs(y)) turn(x > 0 ? 1 : -1);
    }, { passive: true });

    /* ---------- поиск ---------- */
    const finders = Object.fromEntries(VIEWS.slice(1).map(v => [v, finder(views[v], v)]));
    function finder(box, name) {
      const input = $('input', box), picks = $$('.picks button', box), items = $$('[data-item]', box), groups = $$('.group', box);
      const found = $('.x-found', box), count = $('.x-count', box), none = $('.x-none', box), alike = el('h3', 'Похожее', 'x-alike');
      const home = new Map(items.map(x => [x, x.closest('.group')])), homeItems = new Map(groups.map(g => [g, $$('[data-item]', g)]));
      let pick = '', search = null;
      items.forEach(x => { const of = home.get(x).dataset.of; if (of) $('summary', x).dataset.of = of; });   // в общем списке найденного заголовков групп нет
      const picked = x => !pick || home.get(x).dataset.group === pick;
      function backHome() {                                                              // найденное лежало отдельным списком: вернуть карточки в свои группы и в прежнем порядке
        alike.remove();
        new Set([...found.children].map(x => home.get(x))).forEach(g => g.append(...homeItems.get(g)));
      }
      function apply() {
        const text = input.value.trim();
        backHome();
        if (text && !search) search = makeSearch(items.map(x => name === 'plan' ? { title: D.slides[Number(x.dataset.s)].title, body: D.slides[Number(x.dataset.s)].say.join(' ') } : content(x)));
        const got = text ? search(text) : null, cardsOf = list => list.map(k => items[k]).filter(picked);
        const list = got && (name === 'plan' && got.exact.length ? got.exact : [...got.best, ...got.alike]).map(k => items[k]);   // в плане строки стоят по часам, похожему там отдельного места нет
        const all = list || items, here = all.filter(picked), shown = new Set(here);
        const best = got && name !== 'plan' ? cardsOf(got.best) : here, near = got && name !== 'plan' ? cardsOf(got.alike) : [];
        items.forEach(x => { x.hidden = !shown.has(x); });
        if (list && name !== 'plan') {                                                   // лучшие сверху, похожее ниже под своим заголовком
          found.append(...best);
          if (best.length && near.length) found.append(alike);
          found.append(...near);
        }
        groups.forEach(g => { g.hidden = !homeItems.get(g).some(x => shown.has(x)) || !!list && name !== 'plan'; });
        $$('.x-part,.pause', box).forEach(x => { x.hidden = !!list; });
        const apart = got && (name === 'plan' ? !got.exact.length : !best.length) && here.length;
        const partly = !apart ? 'найдено ' : got.best.length ? 'здесь только похожее: ' : got.exact.length ? 'все слова сразу есть только в ответах, показано похожее: ' : 'всех слов сразу нет нигде, показано похожее: ';
        count.textContent = !list && !pick ? 'всего ' + items.length : partly + (apart ? here : best).length + ' из ' + items.length + (best.length && near.length ? ', ниже похожее: ' + near.length : '');
        none.hidden = here.length > 0;
        const elsewhere = all.length - here.length, chosen = picks.find(b => b.dataset.value === pick);
        $('span', none).textContent = elsewhere ? '«' + chosen.textContent + '»: ничего не найдено. В остальных: ' + elsewhere + '.' : 'Ничего не найдено. Попробуйте другое слово.';
        $('button', none).hidden = !elsewhere;
      }
      function setPick(value) {
        pick = value;
        picks.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === value)));
      }
      input.addEventListener('input', apply);
      picks.forEach(b => b.addEventListener('click', () => { setPick(b.dataset.value); apply(); }));
      return {
        clear() { input.value = ''; setPick(''); apply(); input.focus(); },
        everywhere() { setPick(''); apply(); input.focus(); }
      };
    }

    /* ---------- экран, размеры, запуск ---------- */
    function keepAwake() {
      if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').catch(() => { /* причина: браузер отказал, например при слабой батарее; суфлёр работает и так */ });
    }
    document.addEventListener('visibilitychange', keepAwake);
    keepAwake();
    const thumb = $('.thumb');
    function zoom() {
      const z = thumb.clientWidth / 1280;
      if (z) slides.forEach(s => { s.style.transform = 'scale(' + z + ')'; });
    }
    function measure() {
      root.style.setProperty('--top', $('.a-top').offsetHeight + 'px');
      root.style.setProperty('--low', $('.a-nav').offsetHeight + 'px');
    }
    new ResizeObserver(zoom).observe(thumb);
    const sized = new ResizeObserver(measure);
    sized.observe($('.a-top'));
    sized.observe($('.a-nav'));

    const lastView = keep.view;
    if (keep.fs) setSize(0);
    if (keep.only) setOnly(true);
    VIEWS.forEach(x => { views[x].hidden = x !== 'slides'; });
    $('.a-tabs button').setAttribute('aria-current', 'page');
    measure();
    zoom();
    go(keep.i);
    if (lastView !== 'slides') open(lastView);
    if (memory.refused.length) {                                                         // сохранённый вариант не принят: сказать об этом один раз
      say(memory.refused.map(L => 'Сохранённый вариант на 45 минут для занятия ' + L.n + ' не принят: он длиннее 45 минут или выходит за конец занятия. Время снова по расписанию: ' + span(plan(L).begin, plan(L).end) + '. Чтобы настроить его заново, откройте слайд этого занятия и нажмите «' + (isOn(L) ? 'Пересчитать' : 'Начинаем сейчас') + '».').join(' '));
      save();
    }
    setInterval(tick, 500);
  }


  /* ==================== поиск по карточкам ====================
     Слова сравниваются по основе. Сначала – карточки, где есть все слова. Если таких мало или слова стоят только в подробностях,
     ниже – похожие: где не меньше половины слов, а первыми те, у которых они в самом вопросе. Нет и таких – карточки хотя бы с одним словом. */

  /* из чего состоит карточка: point – номер пункта, title – вопрос или реквизиты, short – короткий ответ, body – остальное; кнопки, подписи и источники слайда не ищутся */
  function content(card) {
    const copy = card.cloneNode(true);
    $$('button,.gos,.when,time,.x-tag,.of-slide', copy).forEach(x => x.remove());
    const read = node => {
      const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      let text = '';
      while (walk.nextNode()) text += walk.currentNode.data + ' ';
      return text;
    };
    const parts = { point: card.dataset.point || '', title: '', short: '', body: '' };
    [...copy.children].forEach(x => {
      if (x.matches('summary,h4')) parts.title += read(x);
      else if (x.matches('.x-ans')) [...x.children].forEach(p => { parts[p.matches('.short') ? 'short' : 'body'] += read(p); });
      else parts.body += read(x);
    });
    return parts;
  }

  function normal(text) {
    return text.toLowerCase().replace(/ё/g, 'е').replace(/[\u00a0\s]+/g, ' ').replace(/\u2011/g, '-').replace(/с(?=\+\+)/g, 'c').replace(/(таблиц[а-я]*) п\. ?(?=\d)/g, '$1 п-');      // русская «с» перед плюсами – та же латинская C, а не предлог; «таблица П.6» – номер таблицы, а не пункт 6
  }

  /* основа русского слова: алгоритм Портера (snowball, russian) */
  function stem(word) {
    const m = /^([^аеиоуыэюя]*[аеиоуыэюя])(.*)$/.exec(word);
    if (!m || word.length < 4) return word;                                              // «ИИ» – не союз «и»
    let rest = m[2];
    const cut = (...rules) => rules.some(r => { const next = rest.replace(r, (all, keep) => typeof keep === 'string' ? keep : ''); if (next === rest) return false; rest = next; return true; });
    if (!cut(/([ая])(?:в|вши|вшись)$/, /(?:ив|ивши|ившись|ыв|ывши|ывшись)$/)) {
      cut(/с[яь]$/);
      if (cut(/(?:ее|ие|ые|ое|ими|ыми|ей|ий|ый|ой|ем|им|ым|ом|его|ого|ему|ому|их|ых|ую|юю|ая|яя|ою|ею)$/)) cut(/([ая])(?:ем|нн|вш|ющ|щ)$/, /(?:ивш|ывш|ующ)$/);
      else if (!cut(/([ая])(?:ла|на|ете|йте|ли|й|л|ем|н|ло|но|ет|ют|ны|ть|ешь|нно)$/, /(?:ила|ыла|ена|ейте|уйте|ите|или|ыли|ей|уй|ил|ыл|им|ым|ен|ило|ыло|ено|ят|ует|уют|ит|ыт|ены|ить|ыть|ишь|ую|ю)$/)) {
        cut(/(?:а|ев|ов|ие|ье|е|иями|ями|ами|еи|ии|и|ией|ей|ой|ий|й|иям|ям|ием|ем|ам|ом|о|у|ах|иях|ях|ы|ь|ию|ью|ю|ия|ья|я)$/);
      }
    }
    cut(/и$/);
    if (/[^аеиоуыэюя][аеиоуыэюя]+[^аеиоуыэюя]+[аеиоуыэюя].*ость?$/.test(rest)) cut(/ость?$/);
    cut(/ейше?$/);
    if (!cut(/(н)н$/)) cut(/ь$/);
    return m[1] + rest;
  }

  /* без этих слов вопрос не меняет смысла: искать по ним не требуем, но совпавшее слово поднимает карточку выше */
  const SERVICE = new Set(('а без бы был быть в вам вас ваш ваша ваши вместо во вообще все всего вы где да делает делаем делать делают для до его ее если есть еще ж же за и из или им их внутри к как какая какие какой какую каких ко когда кого кому кто куда ли либо лучше мне может могут можем можно мой мы на над надо нам нами нас наш наша наше нашего нашей наши наших не нет ни но нужен нужна нужно нужны о об обязательно он она они от откуда по под почему при про проводим проводит проводят просто с сам сами со сколько так такое тем тех то тогда тоже только у уже хватит чего чем через что чтобы это эта эти этой этого этот я '
    + 'подраздел подраздела подразделе раздел раздела разделе п пп пункт пункта пункте пункту пунктом пункты пунктов №').split(' '));

  /* одно и то же разными словами */
  const SAME = [
    ['sbom', 'сбом', 'ппк', 'ведомость', 'опись', 'перечень компонентов', 'перечень программных компонентов', 'перечень зависимостей'],
    ['purl', 'пурл', 'координаты пакета', 'package url'],
    ['vex', 'openvex', 'векс', 'статус уязвимости'],
    ['lock', 'lockfile', 'лок', 'package-lock', 'файл фиксации'],
    ['sca', 'osa', 'композиционный анализ', 'анализ зависимостей'],
    ['cve', 'известная уязвимость'],
    ['дыра', 'уязвимость'],
    ['open source', 'опенсорс', 'открытый код', 'открытая библиотека', 'чужой код', 'чужая библиотека'],
    ['хеш', 'хэш', 'контрольная сумма', 'дайджест', 'отпечаток'],
    ['copyleft', 'копилефт', 'gpl', 'заразная лицензия', 'вирусная лицензия'],
    ['транзитивная', 'косвенная', 'непрямая', 'тянет'],
    ['docker', 'докер'],
    ['контейнер', 'образ', 'distroless'],
    ['excel', 'эксель', 'таблица'],
    ['ci', 'конвейер', 'пайплайн', 'pipeline'],
    ['nexus', 'нексус', 'прокси', 'зеркало', 'внутренний репозиторий'],
    ['исключение', 'принять риск', 'принимает риск', 'принятие риска', 'отсрочка', 'решает владелец'],
    ['фолс', 'false positive', 'ложное срабатывание'],
    ['бду', 'банк данных угроз'],
    ['статическая компоновка', 'статическая линковка', 'статическая библиотека', 'статическая сборка', 'слинковать', 'линковка', 'вкомпилировать'],
    ['ии', 'нейросеть', 'нейронка', 'искусственный интеллект', 'модель', 'chatgpt', 'чатгпт'],
    ['git', 'гит', 'система контроля версий'],
    ['аутсорс', 'субподрядчик', 'подрядчик', 'соисполнитель'],
    ['вендор', 'поставщик'],
    ['релиз', 'выпуск'],
    ['патч', 'обновление', 'исправление'],
    ['питон', 'python'],
    ['джава', 'java'],
    ['линукс', 'linux'],
    ['винда', 'windows', 'exe'],
    ['тз', 'техническое задание'],
    ['начальник', 'директор', 'руководитель'],
    ['баг', 'дефект', 'ошибка', 'недостаток'],
    ['лог', 'логи', 'журнал'],
    ['лаба', 'лаборатория'],
    ['маленький', 'небольшой', 'пять человек', 'мало людей', 'стартап'],
    ['команда', 'компания', 'фирма'],
    ['c', 'си', 'сишный', 'сишный код', 'код на си', 'плюсы', 'cpp'],
    ['codescoring', 'кодскоринг', 'скоринг'],
    ['appsec', 'аппсек', 'апсек'],
    ['продукт', 'инструмент', 'средство', 'сканер'],
    ['часто', 'периодичность', 'каждая сборка'],
    ['тест', 'тестовая', 'dev', 'devdependencies'],
    ['пакет', 'библиотека', 'зависимость'],
    ['подписывает', 'подпишет', 'принимает решение', 'согласовывает'],
    ['балл', 'cvss', 'оценка'],
    ['блокировать', 'возвращать'],
    ['форк', 'ответвление', 'поправили под себя'],
    ['закрытый контур', 'воздушный зазор', 'без интернета', 'офлайн'],
    ['молчит', 'не отвечает', 'отказывается'],
    ['тайпсквоттинг', 'подмена имени', 'dependency confusion'],
    ['недостижимый', 'не вызываем', 'не используем', 'reachability'],
    ['бесплатный', 'нет бюджета', 'нет денег'],
    ['совпадать', 'совпал', 'разный', 'другой'],
    ['выбор', 'выбрать', 'купить', 'посоветуете'],
    ['долго', 'удлинит', 'медленно']
  ];

  /* parts – содержание карточек; возвращает поиск. Запрос даёт номера карточек, лучшие первыми: exact – где есть все слова,
     best – что показать первым, alike – что показать ниже как похожее */
  function makeSearch(parts) {
    const ENOUGH = 5, SOME = 10, MANY = 30;                                              // с пяти полных совпадений похожее не нужно; сколько похожего показать рядом с полными и без них
    const WEIGHT = { point: 4, title: 4, short: 2, body: 1 }, FIELDS = Object.keys(WEIGHT);
    const texts = parts.map(p => Object.fromEntries(FIELDS.map(f => [f, normal(p[f] || '')])));
    const wordsOf = text => text.match(/[a-zа-я]+/g) || [];
    const stems = new Map(), places = new Map();                                         // у каждого слова – основа; у каждого слова – карточки и вес лучшего места
    const stemOf = w => { if (!stems.has(w)) stems.set(w, stem(w)); return stems.get(w); };
    texts.forEach((t, k) => FIELDS.forEach(f => wordsOf(t[f]).forEach(w => {
      if (!places.has(w)) places.set(w, new Map());
      const at = places.get(w);
      at.set(k, Math.max(at.get(k) || 0, WEIGHT[f]));
    })));
    /* оценки карточек по слову; titled – карточки, где оно стоит в самом вопросе или в реквизитах */
    const scores = (rows = [], titled = []) => Object.assign(new Map(rows), { titled: new Set(titled) });

    /* насколько слово карточки похоже на слово запроса: 0 – другое слово */
    function likeness(asked, word) {
      const a = stemOf(asked), b = stemOf(word);
      if (a === b) return 1;
      const begun = asked.length >= 3 && word.startsWith(asked);                         // слово ещё не дописали: годится любое с таким началом. Длинный остаток в самом вопросе (.1 × 4) весит меньше близкого слова в подробностях (.5 × 1)
      if (begun && word.length - asked.length <= 4) return .7;
      let same = 0;
      while (same < a.length && a[same] === b[same]) same += 1;
      const tailA = a.length - same, tailB = b.length - same;
      return tailA <= 3 && tailB <= 3 && (same >= 6 || same === 5 && Math.min(tailA, tailB) === 0) ? .5 : begun ? .1 : 0;
    }
    const cache = new Map();
    function findWord(asked) {                                                           // оценка для каждой карточки
      if (cache.has(asked)) return cache.get(asked);
      const got = scores();
      places.forEach((at, word) => {
        const q = likeness(asked, word);
        if (q) at.forEach((weight, k) => { got.set(k, Math.max(got.get(k) || 0, q * weight)); if (weight === WEIGHT.title) got.titled.add(k); });
      });
      cache.set(asked, got);
      return got;
    }
    /* Чей это номер, говорит слово перед ним: у «п. 4.1.2, усиление 3» пункт только один. Пункты и разделы стандарта – одна нумерация. Союз номера не разрывает: «пп. 5.1 и 5.2». */
    const isClause = (was, w) => /^(?:пп?|пункт.{0,2}|(?:под)?раздел.{0,2})$/.test(w) || was && /^(?:\d.*|и|или)$/.test(w);
    const clauses = texts.map(t => {
      let mine = true;
      return (t.point.match(/[a-zа-я]+(?:-\d+)?|\d+(?:\.\d+)*/g) || []).filter(w => { mine = isClause(mine, w); return mine && /^\d/.test(w); }).join(' ');
    });
    /* номер ищется целиком: 5.10 находит 5.10.2, но не 5.1; с «п.» или «пункт» – только среди номеров пунктов */
    function findNumber(n, pointOnly) {
      const pattern = new RegExp('(?:^|[^\\d.])' + n.replace(/\./g, '\\.') + '(?!\\d)'), exact = new RegExp(pattern.source + '(?!\\.\\d)'), got = scores();
      texts.forEach((t, k) => {
        const inClause = pattern.test(clauses[k]);
        if (inClause || !pointOnly && pattern.test(t.title)) got.titled.add(k);
        if (inClause) got.set(k, exact.test(clauses[k]) ? 12 : 10);
        else if (!pointOnly && pattern.test(t.title)) got.set(k, 6);
        else if (!pointOnly && (pattern.test(t.short) || pattern.test(t.body))) got.set(k, 1);
      });
      return got;
    }
    const findCode = code => scores(texts.flatMap((t, k) => { const f = FIELDS.find(x => t[x].includes(code)); return f ? [[k, WEIGHT[f]]] : []; }), texts.flatMap((t, k) => (t.point + ' ' + t.title).includes(code) ? [k] : []));   // З-1.1, CVE-2024-1

    /* ask – слова, по которым оборот узнаётся в запросе, look – все его слова: их ищем в карточках */
    const phrases = SAME.map(row => row.map(text => { const look = wordsOf(normal(text)); return { look, ask: look.filter(w => !SERVICE.has(w)) }; }));
    const hasPoints = texts.some(t => t.point);
    function together(list) {                                                            // карточки, где есть все слова оборота
      const [first, ...others] = list.map(findWord);
      return scores([...first].filter(([k]) => others.every(o => o.has(k))).map(([k, score]) => [k, Math.min(score, ...others.map(o => o.get(k)))]),
        [...first.titled].filter(k => others.every(o => o.titled.has(k))));
    }
    function termsOf(query) {
      const tokens = normal(query).match(/[a-zа-я]+-\d+(?:\.\d+)*|\d+(?:\.\d+)*|[a-zа-я]+/g) || [], must = [], extra = [];
      let point = false;
      const words = [];                                                                  // подряд идущие слова: в них ищем обороты из списка замен
      const flush = () => {
        for (let k = 0; k < words.length;) {
          let row = null, length = 1;
          phrases.forEach(p => p.forEach(({ ask }) => {
            if (ask.length >= length && ask.length <= words.length - k && ask.every((w, j) => stemOf(w) === stemOf(words[k + j]))) { row = p; length = ask.length; }
          }));
          const asked = words.slice(k, k + length), score = together(asked);
          if (row) {
            row.forEach(({ look }) => {
              const same = together(look);
              same.forEach((s, card) => score.set(card, Math.max(score.get(card) || 0, s * .8)));
              same.titled.forEach(card => score.titled.add(card));
            });
          }
          must.push(score);
          k += length;
        }
        words.length = 0;
      };
      const plain = tokens.filter(w => /^[a-zа-я]+$/.test(w)), onlyService = tokens.every(w => SERVICE.has(w));
      tokens.forEach(w => {
        if (/^\d/.test(w)) must.push(Object.assign(findNumber(w, point && hasPoints), { number: true }));
        else if (/\d/.test(w)) must.push(findCode(w));
        else if (SERVICE.has(w) && !onlyService) { if (plain.length < 12) extra.push(findWord(w)); }
        else words.push(w);
        point = isClause(point, w);
      });
      flush();
      return { must, extra };
    }
    return query => {
      const { must, extra } = termsOf(query), N = texts.length, rare = m => Math.log(1 + N / Math.max(1, m.size));
      const rows = texts.map((t, k) => {
        const hits = must.filter(m => m.has(k));
        let score = 0;
        hits.forEach(m => { score += m.get(k) * rare(m); });
        extra.forEach(m => { score += (m.get(k) || 0) * rare(m) * .15; });
        return { k, hits: hits.length, titled: hits.filter(m => m.titled.has(k)).length, numbers: hits.filter(m => m.number && m.get(k) >= 10).length, score };
      });
      const best = (a, b) => b.numbers - a.numbers || b.score - a.score || a.k - b.k;
      const numbers = list => list.map(r => r.k), full = rows.filter(r => must.length && r.hits === must.length).sort(best);
      const seen = full.filter(r => r.titled), exact = numbers(full);
      if (!must.length || must.some(m => m.number) && full.length || full.length >= ENOUGH && (seen.length || hasPoints)) return { exact, best: exact, alike: [] };   // номер пункта ищут точно, похожее к нему не нужно
      const half = rows.filter(r => r.hits < must.length && r.hits >= must.length / 2);
      /* длинный вопрос своими словами: половины нет нигде, но пустая выдача хуже одного верного слова. Номер, которого в карточках нет, так не ищут */
      const partly = full.length || half.length || must.some(m => m.number) ? half : rows.filter(r => r.hits);
      const inTitle = partly.filter(r => !hasPoints && r.titled >= must.length / 2).sort((a, b) => b.titled - a.titled || b.hits - a.hits || best(a, b));
      const rest = partly.filter(r => !inTitle.includes(r)).sort((a, b) => b.hits - a.hits || best(a, b));
      if (!inTitle.length) return { exact, best: exact, alike: numbers(rest).slice(0, full.length ? SOME : MANY) };
      /* слова стоят в самом вопросе хотя бы наполовину: такие выше карточек, где всё нашлось только в подробностях; у норм вместо вопроса реквизиты, там это не довод */
      return { exact, best: numbers(seen), alike: numbers([...inTitle.slice(0, SOME), ...full.filter(r => !r.titled), ...inTitle.slice(SOME), ...rest]).slice(0, full.length ? SOME + full.length : MANY) };
    };
  }
})();
