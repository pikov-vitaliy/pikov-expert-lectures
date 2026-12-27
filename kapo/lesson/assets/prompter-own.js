/* Суфлёр занятия КАПО, слой поверх движка prompter.js: подключается после него.
   PageDown и пробел сначала прокручивают речь и только в её конце листают слайд, PageUp – так же вверх. Стрелки листают сразу.
   При отставании под часами названы слайды, которые ещё можно пропустить. */
(() => {
  'use strict';
  if (location.hash.startsWith('#show')) return;                          // окно слушателей: речи там нет
  const $ = s => document.querySelector(s), D = JSON.parse($('#talk').textContent);
  const say = $('.p-say'), more = $('.p-more'), skip = $('.p-skip'), clock = $('.clock'), hint = $('.clock small');
  const at = () => parseInt($('.p-pos').textContent, 10);                 // номер слайда ведёт движок
  /* сколько речи осталось под нижней полосой: не больше, чем страницу ещё можно прокрутить */
  const below = () => { const floor = $('.p-next').getBoundingClientRect().top, page = document.documentElement; return Math.min(say.getBoundingClientRect().bottom - floor, page.scrollHeight - innerHeight - scrollY); };
  const leaf = () => { const seen = $('.p-next').getBoundingClientRect().top - $('.p-bar').getBoundingClientRect().bottom, line = parseFloat(getComputedStyle(say).lineHeight); return Math.max(seen / 2, seen - 2 * line); };      // две строки повторяются, чтобы не потерять место
  const move = d => scrollBy(0, d * leaf());
  const paint = () => {
    const n = at(), left = D.late.filter(x => x >= n);
    more.hidden = below() < 4;
    skip.textContent = [D.late.includes(n) && 'можно пропустить, если отстаёте', !D.short.includes(n) && 'нет в варианте на 45 минут'].filter(Boolean).join(' · '); skip.hidden = !skip.textContent;
    hint.hidden = !clock.classList.contains('late') || !left.length; hint.textContent = 'можно пропустить: ' + left.join(', ');
  };
  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input') || (e.key === ' ' && e.target.closest('button,summary,a'))) return;
    const back = e.key === 'PageUp' || (e.key === ' ' && e.shiftKey), on = !back && (e.key === 'PageDown' || e.key === ' ');
    if (on ? below() < 4 : !back || scrollY < 4) { if (!back || e.key === 'PageUp') return; $('[data-act=prev]').click(); } else move(back ? -1 : 1);      // прокручивать нечего: клавишу получает движок
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  more.addEventListener('click', () => move(1));
  addEventListener('scroll', paint, { passive: true }); addEventListener('resize', paint); new ResizeObserver(paint).observe(say);
  new MutationObserver(paint).observe($('.p-pos'), { childList: true }); new MutationObserver(paint).observe(clock, { attributes: true, attributeFilter: ['class'] });
  paint();
})();
