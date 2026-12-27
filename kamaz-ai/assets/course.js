/* Поведение страниц курса поверх общего site.js; подключается после него на всех страницах с подвалом. */
(function () {
  'use strict';
  // «Напишите автору» в подвале: в письмо подставляется адрес страницы, на которой нашли ошибку.
  // Без сценария ссылка тоже работает, только без адреса.
  document.querySelectorAll('a[data-feedback]').forEach(function (link) {
    var base = link.getAttribute('href');
    link.addEventListener('click', function () {
      link.setAttribute('href', base + '&body=' + encodeURIComponent('Страница: ' + location.href + '\r\n\r\n'));
    });
  });

  // Меню под «☰»: Escape закрывает его и возвращает фокус на кнопку. Открывает и закрывает щелчком site.js.
  var nav = document.querySelector('.nav');
  var toggle = document.querySelector('.nav-toggle');
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !nav || !nav.classList.contains('is-open') || document.querySelector('dialog[open]')) return; // сначала закроется окно поиска
    nav.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Открыть навигацию');
    toggle.focus();
  });

  // Три шага на странице дня: отметки хранятся только в браузере слушателя, без хранилища живут до закрытия страницы.
  var STEPS = 'kamaz-den-shagi:';
  var steps = document.querySelectorAll('input[data-day-step]');
  function readSteps() {
    steps.forEach(function (box) {
      try { box.checked = localStorage.getItem(STEPS + box.dataset.dayStep) === '1'; } catch (e) { /* причина: хранилище закрыто, показать нечего, отметки остаются пустыми */ }
    });
  }
  steps.forEach(function (box) {
    box.parentNode.hidden = false;
    box.addEventListener('change', function () {
      try {
        if (box.checked) localStorage.setItem(STEPS + box.dataset.dayStep, '1');
        else localStorage.removeItem(STEPS + box.dataset.dayStep);
      } catch (e) { /* причина: хранилище закрыто, отметка живёт до закрытия страницы */ }
    });
  });
  readSteps();
  if (steps.length) window.addEventListener('storage', readSteps);

  // Глоссарий: буквы и поле отбора над алфавитным списком. Скрывается и термин, и его строка в списке, и опустевший раздел.
  var index = document.querySelector('.gloss-index');
  if (index) glossary(index);

  function glossary(list) {
    function plain(s) { return s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); }
    function letterOf(s) { var c = s.trim().charAt(0).toUpperCase().replace('Ё', 'Е'); return /[A-Z]/.test(c) ? 'A–Z' : c; }
    var rows = [].map.call(list.querySelectorAll('a[href^="#t-"]'), function (link) {
      var term = document.getElementById(link.getAttribute('href').slice(1));
      return { item: link.parentNode, term: term, letter: letterOf(link.textContent), text: plain((term ? term.querySelector('dt') : link).textContent) };
    });
    var letters = [], chosen = '';
    rows.forEach(function (r) { if (letters.indexOf(r.letter) < 0) letters.push(r.letter); });

    var tools = document.createElement('div');
    tools.className = 'gloss-tools';
    tools.innerHTML = '<label class="sr-only" for="gloss-q">Отбор терминов</label><input id="gloss-q" type="search" placeholder="Термин по-русски или по-английски" autocomplete="off">'
      + '<div class="gloss-letters" role="group" aria-label="Первая буква"></div><p class="gloss-status" role="status"></p>';
    var field = tools.querySelector('input'), box = tools.querySelector('.gloss-letters'), status = tools.querySelector('.gloss-status');
    var buttons = letters.map(function (l) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = l;
      b.addEventListener('click', function () { field.value = ''; chosen = chosen === l ? '' : l; show(); });
      box.appendChild(b);
      return b;
    });
    field.addEventListener('input', function () { chosen = ''; show(); });
    list.parentNode.insertBefore(tools, list);

    function show() {
      var q = plain(field.value), n = 0;
      rows.forEach(function (r) {
        var on = chosen ? r.letter === chosen : r.text.indexOf(q) >= 0;
        r.item.hidden = !on;
        if (r.term) r.term.hidden = !on;
        n += on;
      });
      document.querySelectorAll('.glossary').forEach(function (g) { g.closest('.section').hidden = !g.querySelector('.term:not([hidden])'); });
      buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.textContent === chosen)); });
      status.textContent = !q && !chosen ? '' : n ? 'Показано: ' + n + ' из ' + rows.length : 'Такого термина нет. Попробуйте часть слова или английское название.';
    }
    // Ссылка на скрытый термин снимает отбор, иначе переходить некуда
    function reveal(hash) {
      var id = hash.slice(1);
      if (!rows.some(function (r) { return r.term && r.term.id === id && r.term.hidden; })) return;
      field.value = chosen = '';
      show();
      document.getElementById(id).scrollIntoView();
    }
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#t-"]');
      if (a) reveal(a.getAttribute('href'));
    });
    window.addEventListener('hashchange', function () { reveal(location.hash); });
    show();
  }
})();
