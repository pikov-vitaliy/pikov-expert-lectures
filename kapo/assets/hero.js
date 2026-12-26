/* Чертёж «Разобранный продукт»: переключает источники сведений и показывает, какие детали каждый видит. */
(() => {
  'use strict';
  const sheet = document.getElementById('sheet');
  if (!sheet) return;
  const buttons = [...sheet.querySelectorAll('[data-source]')];
  const parts = [...sheet.querySelectorAll('[data-n]')];
  const notes = [...sheet.querySelectorAll('[data-say]')];
  const play = document.getElementById('play');
  const live = document.getElementById('live');
  const total = sheet.dataset.total;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const STEP = 4200;
  let current = buttons.length - 1, timer = 0, running = false, held = false;

  function show(index, aloud) {
    current = (index + buttons.length) % buttons.length;
    const button = buttons[current];
    const sees = new Set(button.dataset.sees.split(' '));
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    parts.forEach(p => p.toggleAttribute('data-off', !sees.has(p.dataset.n)));
    let said = '';
    notes.forEach(n => {
      const on = n.dataset.say === button.dataset.source;
      n.classList.toggle('on', on);
      if (on) said = n.firstChild.textContent.trim();
    });
    document.getElementById('st-src').textContent = button.dataset.stamp;
    document.getElementById('st-see').textContent = `${sees.size} из ${total}`;
    document.getElementById('st-sum').textContent = `${button.dataset.sum} из ${total}`;
    if (aloud) live.textContent = `Видно ${sees.size} из ${total}. ${said}`;
  }

  function stop() {
    clearTimeout(timer);
    running = false;
    play.textContent = 'Показать по шагам';
  }

  function next() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!running) return;
      if (held || document.hidden) { next(); return; }
      show(current + 1);
      if (current === buttons.length - 1) stop(); else next();
    }, STEP);
  }

  function start() {
    running = true;
    play.textContent = 'Остановить';
    show(0);
    next();
  }

  buttons.forEach((button, index) => {
    button.addEventListener('click', () => { stop(); show(index, true); });
    button.addEventListener('keydown', event => {
      const to = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1, Home: 0, End: buttons.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      stop();
      show(to, true);
      buttons[current].focus();
    });
  });
  play.addEventListener('click', () => { if (running) stop(); else start(); });

  /* Указатель или фокус внутри листа приостанавливают показ; сама кнопка показа паузой не считается. */
  const inside = { pointer: false, focus: false };
  const hold = () => { held = inside.pointer || inside.focus; };
  sheet.addEventListener('pointerover', e => { inside.pointer = e.pointerType === 'mouse' && !play.contains(e.target); hold(); });
  sheet.addEventListener('pointerleave', () => { inside.pointer = false; hold(); });
  sheet.addEventListener('focusin', e => { inside.focus = e.target !== play; hold(); });
  sheet.addEventListener('focusout', () => { inside.focus = false; hold(); });

  /* Один проход сам, когда чертёж виден; при сокращённой анимации – только по кнопке. */
  if (!calm.matches && 'IntersectionObserver' in window) {
    const watcher = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      watcher.disconnect();
      timer = setTimeout(() => { if (!held) start(); }, 2500);          // выбор источника или кнопка показа снимают этот таймер
    }, { threshold: 0.45 });
    watcher.observe(sheet.querySelector('.view'));
  }
  sheet.classList.add('is-ready');               // только теперь видны кнопки, а пояснения показываются по одному
})();
