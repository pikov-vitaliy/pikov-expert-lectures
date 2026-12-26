/* Справочник КАПО: поиск, меню, копирование кода, отметки. Главной нужна только window.kapoSearch(input, list, options).
   Всё, что здесь делается, – надстройка: без JavaScript текст, ссылки и списки остаются доступны. */
(function () {
  'use strict';
  var script = document.currentScript;
  var ROOT = new URL('../', script ? script.src : location.href).href;
  var LIBRARY = ROOT + 'library/';

  function each(selector, action, scope) { Array.prototype.forEach.call((scope || document).querySelectorAll(selector), action); }
  function make(tag, attributes, text) {
    var item = document.createElement(tag);
    Object.keys(attributes || {}).forEach(function (name) { item.setAttribute(name, attributes[name]); });
    if (text !== undefined) item.textContent = text;
    return item;
  }
  function plural(n, one, few, many) {
    if (n % 10 === 1 && n % 100 !== 11) return one;
    return [2, 3, 4].indexOf(n % 10) >= 0 && [12, 13, 14].indexOf(n % 100) < 0 ? few : many;
  }

  /* --- поиск --- */
  var LEVELS = ['', 'базовая', 'средняя', 'продвинутая'];
  var WORK = { 'на бумаге': 'на бумаге', 'Python': 'Python 3', 'Linux': 'нужен Linux', 'стенд': 'нужен стенд' };
  var WORD = /[0-9a-zа-я]+(?:[._@-][0-9a-zа-я]+)*(?:\+\+)?/g;
  var TO_LATIN = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', ю: 'yu', я: 'ya' };
  var TO_CYRILLIC = { a: 'а', b: 'б', c: 'к', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'х', i: 'и', j: 'й', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', y: 'ы', z: 'з' };

  var SPOKEN = { 'кодскоринг': 'codescoring', 'апсек': 'appsec', 'докер': 'docker', 'гитлаб': 'gitlab', 'гитхаб': 'github', 'циклон': 'cyclonedx', 'с++': 'c++' };

  function normal(text) { return String(text).toLowerCase().replace(/ё/g, 'е').replace(/э/g, 'е'); }
  function words(text) { return normal(text).match(WORD) || []; }
  function swap(word, table) { return word.replace(/[a-zа-я]/g, function (c) { return c in table ? table[c] : c; }); }

  /* Варианты слова: как набрано, другой алфавит («сбом» – sbom, «ppk» – ппк), без окончания. */
  function variants(word) {
    var list = [{ word: word, weight: 3 }];
    if (/[а-я]/.test(word)) {
      if (!/[a-z]/.test(word)) list.push({ word: SPOKEN[word] || swap(word, TO_LATIN), weight: 2 });
      var stem = word.replace(/[аеиоуыюяйь]{1,2}$/, '');
      if (stem.length >= 4 && stem !== word) list.push({ word: stem, weight: 1 });
    } else if (/[a-z]/.test(word)) list.push({ word: swap(word.replace(/zh/g, 'ж').replace(/sch/g, 'щ').replace(/sh/g, 'ш').replace(/ch/g, 'ч').replace(/ts/g, 'ц').replace(/yu/g, 'ю').replace(/ya/g, 'я'), TO_CYRILLIC), weight: 2 });
    return list;
  }

  var KIND_RANK = { term: 9, module: 7, practice: 7, lab: 7, article: 7, norm: 6, tool: 6, cpp: 5, vendor: 4, template: 4, map: 3, ticket: 2, source: 1 };
  var FIELDS = { id: 'string', name: 'string', number: 'string', section: 'string', kind: 'string', group: 'string', difficulty: 'number', work: 'string', minutes: 'number', summary: 'string', part: 'string' };
  var loading = null;

  function sound(ok) { if (!ok) throw new Error('указатель поиска повреждён'); }

  /* Номера страниц одного слова: разности в системе с основанием 36, младший бит – слово заметное. Номера только растут. */
  function decode(line, total) {
    var value = 0, last = -1;
    return line.split('.').map(function (code) {
      sound(/^[0-9a-z]{1,5}$/.test(code));
      value += parseInt(code, 36);
      sound(value >> 1 > last && value >> 1 < total);
      last = value >> 1;
      return value;
    });
  }

  function prepare(data) {
    var names = Object.keys(FIELDS), list = data.words.split(' ');
    sound(String(data.fields) === String(names) && data.docs.length);
    sound(list.every(function (word, i) { return /^[0-9a-zа-я]+(?:[._@-][0-9a-zа-я]+)*(?:\+\+)?$/.test(word) && (!i || list[i - 1] < word); }));      // иначе двоичный поиск пропустит слова
    var lists = data.lists.split(' ').map(function (line) { return decode(line, data.docs.length); });
    sound(list.length === lists.length);
    var docs = data.docs.map(function (values) {
      var doc = {};
      names.forEach(function (name, i) { sound(typeof values[i] === FIELDS[name]); doc[name] = values[i]; });
      sound(/^[0-9a-f]{12}$/.test(doc.id) && doc.name && doc.kind in KIND_RANK && data.kinds[doc.kind] && data.sections[doc.section]);
      doc.titleWords = words((doc.number + ' ' + doc.name + ' ' + doc.part));
      doc.plain = words(doc.name).join(' ');
      doc.kindLabel = data.kinds[doc.kind];
      doc.sectionLabel = data.sections[doc.section];
      return doc;
    });
    function start(prefix) {
      var low = 0, high = list.length;
      while (low < high) { var middle = (low + high) >> 1; if (list[middle] < prefix) low = middle + 1; else high = middle; }
      return low;
    }
    function postings(prefix, weight, scores) {
      if (!prefix) return;
      for (var i = start(prefix); i < list.length && list[i].slice(0, prefix.length) === prefix; i++) {
        var exact = list[i] === prefix;
        if (prefix.length < 2 && !exact) break;
        lists[i].forEach(function (value) {
          var score = weight * (exact ? 3 : 2) + (value & 1 ? 4 : 0), id = value >> 1;
          if (!(scores[id] >= score)) scores[id] = score;
        });
      }
    }
    return {
      docs: docs,
      /* [{doc, score}] по убыванию; пустой запрос с отбором возвращает все страницы отбора по порядку справочника. */
      find: function (query, accept) {
        var asked = words(query), total = null;
        asked.forEach(function (word) {
          var scores = {};
          variants(word).forEach(function (v) { postings(v.word, v.weight, scores); });
          docs.forEach(function (doc, id) {
            var best = 0;
            variants(word).forEach(function (v) { doc.titleWords.forEach(function (t) { if (v.word && t.indexOf(v.word) === 0) best = Math.max(best, t === v.word ? 14 + v.weight : 9 + v.weight); }); });
            if (best) scores[id] = (scores[id] || 0) + best;
          });
          if (total === null) total = scores;
          else Object.keys(total).forEach(function (id) { if (scores[id]) total[id] += scores[id]; else delete total[id]; });
        });
        if (query.trim() && !asked.length) return [];
        var line = asked.join(' '), other = asked.map(function (word) { return (variants(word)[1] || variants(word)[0]).word; }).join(' '), found = [];
        docs.forEach(function (doc, id) {
          if ((total && !total[id]) || (accept && !accept(doc))) return;
          var score = total ? total[id] + KIND_RANK[doc.kind] : 0;
          if (line) {
            if (doc.plain === line || normal(doc.number) === line) score += 60;
            else if (doc.plain.indexOf(line) === 0 || doc.plain.indexOf(other) === 0) score += 20;
          }
          found.push({ doc: doc, score: score, order: id });
        });
        return found.sort(function (a, b) { return b.score - a.score || a.order - b.order; });
      }
    };
  }

  function load() {
    if (!loading) {
      loading = fetch(ROOT + 'assets/search-index.json').then(function (answer) {
        if (!answer.ok) throw new Error('ответ ' + answer.status);
        return answer.json();
      }).then(prepare);
      loading.catch(function () { loading = null; });
    }
    return loading;
  }

  function highlighted(text, query) {
    var box = document.createDocumentFragment(), marks = [];
    words(query).forEach(function (word) { variants(word).forEach(function (v) { if (v.word.length > 1) marks.push(v.word); }); });
    marks.sort(function (a, b) { return b.length - a.length; });
    var last = 0, low = normal(text), starts = /(^|[^0-9a-zа-я])(?=[0-9a-zа-я])/g, start;
    while ((start = starts.exec(low))) {               // начала слов и их частей: «2021» внутри «CVE-2021-23337»
      var at = start.index + start[1].length, hit = marks.filter(function (m) { return low.substr(at, m.length) === m; })[0];
      starts.lastIndex = at + 1;
      if (!hit || at < last) continue;
      box.append(text.slice(last, at), make('mark', {}, text.substr(at, hit.length)));
      last = at + hit.length;
    }
    box.append(text.slice(last));
    return box;
  }

  function entry(doc, query) {
    var item = make('li'), link = make('a', { href: LIBRARY + 'doc-' + doc.id + '.html' });
    if (doc.number) link.append(make('span', { 'class': 'no' }, doc.number));
    var body = make('span', { 'class': 'r-body' }), name = make('span', { 'class': 'r-name' });
    name.append(highlighted(doc.name, query));
    if (doc.part && doc.name.indexOf(doc.part) < 0) name.append(' · ' + doc.part.toLowerCase());
    body.append(name, make('span', { 'class': 'r-sum' }, doc.summary));
    var facts = [doc.kindLabel];
    if (doc.difficulty) facts.push('сложность ' + LEVELS[doc.difficulty]);
    if (doc.work) facts.push(WORK[doc.work]);
    if (doc.minutes) facts.push(doc.minutes + ' мин');
    link.append(body, make('span', { 'class': 'r-kind' }, facts.join(' · ')));
    item.append(link);
    return item;
  }

  /* Подключает поле поиска к списку <ul>. options: limit – сколько строк показать (8), filter(doc) – отбор,
     status – элемент для строки «Найдено…», always – показывать список и без запроса. Возвращает {run, focus, cancel}.
     Пока список не отвечает запросу в поле, на нём стоит aria-busy. */
  window.kapoSearch = function (input, list, options) {
    options = options || {};
    var limit = options.limit || 8, shown = limit, turn = 0, timer = null;
    var status = options.status || make('p', { 'class': 'found', role: 'status' });
    if (!options.status) list.parentNode.insertBefore(status, list);
    if (!list.id) list.id = 'kapo-results-' + Math.random().toString(36).slice(2, 8);
    input.setAttribute('aria-controls', list.id);
    list.hidden = true;

    function render(found, query) {
      list.textContent = '';
      found.slice(0, shown).forEach(function (hit) { list.append(entry(hit.doc, query)); });
      list.hidden = !found.length;
      status.textContent = found.length ? 'Найдено: ' + found.length + ' ' + plural(found.length, 'страница', 'страницы', 'страниц')
        : 'Ничего не найдено. Попробуйте одно слово, номер пункта или другое написание.';
      if (found.length > shown) {
        var more = make('li', { 'class': 'more' });
        if (options.all) more.append(make('a', { 'class': 'btn', href: LIBRARY + 'index.html?q=' + encodeURIComponent(query) }, 'Все результаты: ' + found.length));
        else {
          var button = make('button', { type: 'button', 'class': 'btn' }, 'Показать ещё');
          button.addEventListener('click', function () {
            var next = shown; shown += 60; render(found, query);
            var link = list.children[next] && list.children[next].querySelector('a'); if (link) link.focus();
          });
          more.append(button);
        }
        list.append(more);
      }
    }
    /* Прежний поиск больше не нужен: его ответ не покажется и никуда не переведёт. */
    function cancel() { clearTimeout(timer); turn += 1; list.setAttribute('aria-busy', 'true'); }
    function finish(active) { if (options.onrun) options.onrun(active); list.removeAttribute('aria-busy'); return active; }
    /* Обещание: true – список отвечает запросу в поле; false – искать нечего или не вышло; undefined – запрос уже сменился. */
    function run() {
      cancel();
      var query = input.value, mine = turn;
      shown = limit;
      if (!query.trim() && !(options.always && options.always())) {
        list.hidden = true; list.textContent = ''; status.textContent = '';
        return Promise.resolve(finish(false));
      }
      if (!loading) status.textContent = 'Загружается указатель…';
      return load().then(function (index) {
        if (mine !== turn) return;
        render(index.find(query, options.filter), query);
        return finish(true);
      }, function () {
        if (mine !== turn) return;
        list.hidden = true;
        status.textContent = 'Поиск не загрузился. Проверьте соединение и повторите или откройте список по разделам.';
        return finish(false);
      });
    }
    function links() { return Array.prototype.slice.call(list.querySelectorAll('a')); }
    input.addEventListener('focus', function () { load().catch(function () { /* причина: указатель грузится заранее, о сбое сообщит run() при вводе */ }); }, { once: true });
    input.addEventListener('input', function () { cancel(); timer = setTimeout(run, 90); });
    input.addEventListener('keydown', function (event) {
      var first = links()[0];
      if (event.key === 'ArrowDown' && first) { event.preventDefault(); first.focus(); }
      if (event.key === 'Enter') {
        event.preventDefault();
        run().then(function (ready) {
          var hit = links()[0];
          var here = document.activeElement === input && input.getClientRects().length;      // поле на экране: событие close приходит позже самого закрытия окна
          if (!ready || !hit || !here || !input.value.trim()) return;
          if (options.enter === 'focus') hit.focus(); else hit.click();
        });
      }
    });
    list.addEventListener('keydown', function (event) {
      var all = links(), place = all.indexOf(document.activeElement);
      if (event.key === 'ArrowDown' && all[place + 1]) { event.preventDefault(); all[place + 1].focus(); }
      if (event.key === 'ArrowUp') { event.preventDefault(); (all[place - 1] || input).focus(); }
      if (event.key === 'Escape' && !options.dialog) { event.preventDefault(); input.focus(); }
    });
    return { run: run, cancel: cancel, focus: function () { input.focus(); input.select(); } };
  };

  window.kapoSearch.prepare = prepare;            // для проверки поиска в test_build.py

  /* --- окно поиска: клавиша «/» и кнопка в шапке --- */
  var finder = null;
  function openFinder() {
    if (!finder) {
      var dialog = make('dialog', { 'class': 'finder', 'aria-label': 'Поиск по справочнику' });
      var label = make('label', {}, ''), input = make('input', { type: 'search', autocomplete: 'off', spellcheck: 'false', placeholder: 'Слово, номер пункта или название' });
      label.append(make('span', {}, 'Поиск по справочнику'), input);
      var close = make('button', { type: 'button', 'class': 'btn' }, 'Закрыть');
      close.addEventListener('click', function () { dialog.close(); });
      var head = make('div', { 'class': 'finder-head' }), list = make('ul', { 'class': 'results' });
      head.append(label, close);
      dialog.append(head, list);
      dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
      document.body.append(dialog);
      finder = { dialog: dialog, search: window.kapoSearch(input, list, { limit: 12, all: true, dialog: true }) };
      dialog.addEventListener('close', finder.search.cancel);
    }
    if (finder.dialog.open) return;
    finder.dialog.showModal();
    finder.search.focus();
    finder.search.run();
  }
  function ownInput() { return document.querySelector('main input[type=search]'); }
  function startSearch(event) { event.preventDefault(); var own = ownInput(); if (own) { own.focus(); own.select(); } else openFinder(); }
  document.addEventListener('keydown', function (event) {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable) return;
    startSearch(event);
  });

  /* --- память браузера --- */
  function recall(key, empty) {
    try { var value = JSON.parse(localStorage.getItem(key)); return value && typeof value === 'object' ? value : empty; } catch (e) { return empty; }
  }
  function remember(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  var DONE = 'kapo-done', CHECKS = 'kapo-checks';

  function doneList() { var list = recall(DONE, []); return Array.isArray(list) ? list : []; }
  function showDone() {
    var list = doneList();
    each('[data-done]', function (item) {
      var on = list.indexOf(item.getAttribute('data-done')) >= 0, mark = item.querySelector('.is-done');
      if (on && !mark) item.querySelector('a').append(make('span', { 'class': 'is-done' }, 'пройдено'));
      if (!on && mark) mark.remove();
    });
  }
  function setupDone(box) {
    var key = box.getAttribute('data-done-box'), name = box.getAttribute('data-done-name');
    var button = make('button', { type: 'button', 'class': 'btn' }), note = make('p', { role: 'status' });
    function paint(failed) {
      var on = doneList().indexOf(key) >= 0;
      button.setAttribute('aria-pressed', String(on));
      button.textContent = on ? 'Пройдено. Снять отметку' : 'Отметить как пройденное';
      note.textContent = failed ? 'Браузер не разрешил сохранить отметку: проверьте настройки данных сайтов.'
        : name + (on ? ' – пройдено.' : '.') + ' Отметка хранится только в этом браузере, на другом устройстве её не будет.';
    }
    button.addEventListener('click', function () {
      var list = doneList(), place = list.indexOf(key);
      if (place >= 0) list.splice(place, 1); else list.push(key);
      paint(!remember(DONE, list)); showDone();
    });
    box.append(button, note); box.hidden = false; paint();
  }
  function setupChecks(article) {
    var boxes = article.querySelectorAll('input[data-check]');
    if (!boxes.length) return;
    var page = article.getAttribute('data-page'), note = make('p', { 'class': 'check-note' }), text = make('span', { role: 'status' });
    var usual = 'Отметки в списках хранятся только в этом браузере. ';
    var clear = make('button', { type: 'button', 'class': 'btn' }, 'Снять все');
    function save() {
      var all = recall(CHECKS, {}), on = [];
      Array.prototype.forEach.call(boxes, function (box) { if (box.checked) on.push(box.getAttribute('data-check')); });
      all[page] = on;                                  // пустой список тоже: иначе вернутся отметки, которые стоят в самой заметке
      text.textContent = remember(CHECKS, all) ? usual : 'Браузер не разрешил сохранить отметки. ';
      clear.hidden = !on.length;
    }
    var known = recall(CHECKS, {})[page];
    Array.prototype.forEach.call(boxes, function (box) {
      box.disabled = false;
      if (Array.isArray(known)) box.checked = known.indexOf(box.getAttribute('data-check')) >= 0;
      box.addEventListener('change', save);
    });
    clear.addEventListener('click', function () { Array.prototype.forEach.call(boxes, function (box) { box.checked = false; }); save(); });
    clear.hidden = !article.querySelector('input[data-check]:checked');
    text.textContent = usual;
    note.append(text, clear);
    var list = boxes[0].closest('ul,ol'); while (list.parentNode.closest('ul,ol')) list = list.parentNode.closest('ul,ol');
    list.parentNode.insertBefore(note, list);
  }

  /* --- код --- */
  function setupCode(box) {
    var button = make('button', { type: 'button' }, 'Скопировать'), code = box.querySelector('code');
    button.addEventListener('click', function () {
      function say(text) { button.textContent = text; setTimeout(function () { button.textContent = 'Скопировать'; }, 2200); }
      function select() {
        var range = document.createRange(); range.selectNodeContents(code);
        var chosen = getSelection(); chosen.removeAllRanges(); chosen.addRange(range); say('Выделено: Ctrl+C');
      }
      if (navigator.clipboard) navigator.clipboard.writeText(code.textContent).then(function () { say('Скопировано'); }, select); else select();
    });
    button.setAttribute('aria-live', 'polite');
    box.querySelector('.code-head').append(button);
  }

  /* --- оглавление страницы --- */
  function setupContents(toc) {
    if (!('IntersectionObserver' in window)) return;
    var links = {}, seen = {};
    each('a', function (link) { links[decodeURIComponent(link.hash.slice(1))] = link; }, toc);
    var ids = Object.keys(links);
    function paint() {
      var now = ids.filter(function (id) { return seen[id]; })[0];
      if (!now) {                                   // между заголовками: последний, который уже ушёл вверх
        ids.forEach(function (id) { var head = document.getElementById(id); if (head && head.getBoundingClientRect().top < 120) now = id; });
      }
      ids.forEach(function (id) { if (id === now) links[id].setAttribute('aria-current', 'true'); else links[id].removeAttribute('aria-current'); });
    }
    var watch = new IntersectionObserver(function (entries) { entries.forEach(function (e) { seen[e.target.id] = e.isIntersecting; }); paint(); }, { rootMargin: '-80px 0px -60% 0px' });
    ids.forEach(function (id) { var head = document.getElementById(id); if (head) watch.observe(head); });
  }

  /* --- меню разделов на узком экране --- */
  function setupMenu(menu) {
    var opener = document.querySelector('[data-menu-open]'), closer = menu.querySelector('[data-menu-close]'), narrow = matchMedia('(max-width:1040px)');
    function toggle(open) {
      menu.classList.toggle('is-open', open);
      document.documentElement.classList.toggle('menu-shown', open);
      opener.setAttribute('aria-expanded', String(open));
      if (open) closer.focus(); else opener.focus();
    }
    opener.setAttribute('role', 'button'); opener.setAttribute('aria-expanded', 'false'); opener.setAttribute('aria-controls', 'menu');
    opener.addEventListener('click', function (event) { event.preventDefault(); toggle(true); });
    opener.addEventListener('keydown', function (event) { if (event.key === ' ') { event.preventDefault(); toggle(true); } });
    closer.addEventListener('click', function (event) { event.preventDefault(); toggle(false); });
    menu.addEventListener('keydown', function (event) {
      if (!narrow.matches || !menu.classList.contains('is-open')) return;
      if (event.key === 'Escape') { toggle(false); return; }
      if (event.key !== 'Tab') return;
      var all = menu.querySelectorAll('a[href]'), last = all[all.length - 1];
      if (event.shiftKey && document.activeElement === all[0]) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); all[0].focus(); }
    });
    document.addEventListener('click', function (event) { if (menu.classList.contains('is-open') && !menu.contains(event.target) && event.target !== opener) toggle(false); });
    /* Без сценария меню открывает адрес с #menu. Теперь этим управляет кнопка, а #menu из адреса уходит. */
    function openByAddress() {
      if (location.hash !== '#menu') return;
      history.replaceState(null, '', location.pathname + location.search);
      if (narrow.matches) toggle(true);
    }
    menu.classList.add('is-ready');
    addEventListener('hashchange', openByAddress);
    openByAddress();
    var current = menu.querySelector('[aria-current=page]');
    if (current && !narrow.matches) menu.scrollTop = Math.max(0, current.getBoundingClientRect().top - menu.getBoundingClientRect().top - menu.clientHeight / 3);
  }

  /* --- указатель справочника: запрос и отбор живут в адресе --- */
  function setupIndex(form) {
    var query = form.elements.q, section = form.elements.section, level = form.elements.level, work = form.elements.work;
    var specs = document.querySelector('[data-specs]'), address = new URLSearchParams(location.search);
    function narrowed() { return section.value === '03' && (level.value || work.value); }
    function save() {
      var params = new URLSearchParams();
      if (query.value.trim()) params.set('q', query.value.trim());
      if (section.value) params.set('section', section.value);
      if (narrowed() && level.value) params.set('level', level.value);
      if (narrowed() && work.value) params.set('work', work.value);
      var line = params.toString();
      history.replaceState(null, '', location.pathname + (line ? '?' + line : '') + (line ? '' : location.hash));
    }
    var search = window.kapoSearch(query, document.querySelector('[data-results]'), {
      limit: 60, enter: 'focus', status: document.querySelector('[data-found]'), always: narrowed,
      filter: function (doc) {
        return (!section.value || doc.section === section.value) && (!narrowed() || ((!level.value || String(doc.difficulty) === level.value) && (!work.value || doc.work === work.value)));
      },
      onrun: function (active) { specs.hidden = active; save(); }
    });
    function refresh(open) {
      each('[data-only-practice]', function (item) { item.hidden = section.value !== '03'; });
      each('.spec', function (item) {
        var own = item.id === 's' + section.value;
        item.hidden = Boolean(section.value) && !own;
        if (own && open) item.open = true;
      }, specs);
      return search.run();
    }
    query.value = address.get('q') || '';
    var asked = (address.get('section') || '').slice(0, 2);        // годится и номер, и полное имя раздела из старых ссылок
    if (Array.prototype.some.call(section.options, function (o) { return o.value === asked; })) section.value = asked;
    if (['1', '2', '3'].indexOf(address.get('level')) >= 0) level.value = address.get('level');
    if (address.get('work') in WORK) work.value = address.get('work');
    form.addEventListener('submit', function (event) { event.preventDefault(); });
    [section, level, work].forEach(function (field) { field.addEventListener('change', function () { refresh(true); }); });
    var goal = location.hash;
    refresh(true).then(function () {
      var target = goal.length > 1 && document.getElementById(decodeURIComponent(goal.slice(1)));
      if (!target) return;
      var spec = target.closest('.spec'); if (spec) spec.open = true;
      target.scrollIntoView();
    });
  }

  /* --- печать: разборы раскрыты --- */
  var closed = [];
  addEventListener('beforeprint', function () { closed = []; each('main details:not([open])', function (item) { closed.push(item); item.open = true; }); });
  addEventListener('afterprint', function () { closed.forEach(function (item) { item.open = false; }); closed = []; });

  function begin() {
    each('[data-find]', function (link) { link.addEventListener('click', startSearch); });
    each('.code', setupCode);
    each('.menu', setupMenu);
    each('.toc', setupContents);
    each('article[data-page]', setupChecks);
    each('[data-done-box]', setupDone);
    showDone();
    each('[data-library-search]', setupIndex);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin); else begin();
})();
