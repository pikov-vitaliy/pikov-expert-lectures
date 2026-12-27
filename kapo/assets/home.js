/* Главная: подсказки поиска и отбор практик. Без сценария форма ведёт на страницу поиска, список работ виден целиком. */
(() => {
  'use strict';
  const query = document.getElementById('q'), found = document.getElementById('found');
  if (query && found && typeof window.kapoSearch === 'function') {
    const form = query.form;
    window.kapoSearch(query, document.getElementById('hits'), { limit: 6, all: true, status: document.getElementById('found-status') });
    const toggle = () => { found.hidden = !query.value.trim(); };
    query.addEventListener('input', toggle);
    query.addEventListener('focus', toggle);
    /* Фокус или указатель оказались вне формы – подсказки убрать. */
    ['focusin', 'pointerdown'].forEach(type => document.addEventListener(type, event => { if (!form.contains(event.target)) found.hidden = true; }));
    query.addEventListener('keydown', event => { if (event.key === 'Escape') found.hidden = true; });
  }

  const pick = document.getElementById('pick'), works = document.getElementById('works');
  if (!pick || !works) return;
  const items = [...works.children], status = document.getElementById('picked');
  pick.addEventListener('submit', event => event.preventDefault());
  pick.addEventListener('change', () => {
    const { work, level } = Object.fromEntries(new FormData(pick));
    let shown = 0;
    items.forEach(item => {
      item.hidden = Boolean((work && item.dataset.work !== work) || (level && item.dataset.level !== level));
      if (!item.hidden) shown += 1;
    });
    status.textContent = shown === items.length ? `Показаны все: ${shown}` : shown ? `Показано: ${shown} из ${items.length}` : 'Таких работ нет, снимите одно из условий';
  });
  pick.classList.add('is-ready');
})();
