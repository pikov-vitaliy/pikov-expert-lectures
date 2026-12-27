// is.pikov.expert в браузере: шапка, ширины, клавиши, оглавление, тема, печать, работа без JavaScript.
// Каждая проверка сначала обязана поймать испорченный вариант страницы.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('.', import.meta.url));
const site = join(project, '..', 'is');
const { chromium } = createRequire(import.meta.url)(join(project, '.browser-node', 'node_modules', 'playwright'));
const good = readFileSync(join(site, 'index.html'), 'utf8');
// Montserrat грузится с Google Fonts, а здесь сети нет: Arial, растянутый до его ширины (замер: 113 %).
const FONT = '@font-face{font-family:Montserrat;src:local("Arial"),local("Liberation Sans");size-adjust:113%;font-weight:100 900}';
const WIDTHS = [320, 360, 390, 621, 700, 768, 980, 981, 1440];
const TYPES = { '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp' };
let browser, server, base;

before(async () => {
  server = createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (name === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(good);
    try {
      const file = normalize(join(site, name));
      if (!file.startsWith(normalize(site))) throw new Error(name);
      const data = readFileSync(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({ headless: true, channel: process.env.PW_CHANNEL || undefined });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(html, options = {}, hour = 12) {
  const { storage, ...rest } = options;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', ...rest });
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(url => url.origin !== new URL(base).origin, route => route.abort());
  await page.route(base, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  if (options.javaScriptEnabled !== false) await page.clock.setFixedTime(new Date(2026, 0, 15, hour, 0, 0));
  if (options.storage === 'broken') await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('закрыто'); } }));
  await page.goto(base);
  return { page, context, errors };
}
const broken = (from, to) => {
  assert.equal(good.split(from).length, 2, `место для порчи должно быть одно: ${from.slice(0, 60)}`);
  return good.replace(from, () => to);
};

// причина: после стилей страницы теперь идут стили блока «Что дальше», порча дописывается в конец последних.
const LAST_STYLE = '</style><!-- related-materials:end -->';

// Возвращает список нарушений вёрстки на одной ширине.
const layout = () => {
  const bad = [], box = e => e.getBoundingClientRect(), seen = e => box(e).width > 0 && box(e).height > 0;
  const cross = (a, b) => { const p = box(a), q = box(b); return Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1; };
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`страница шире экрана: ${document.documentElement.scrollWidth}`);
  const logo = document.querySelector('.brand img'), home = document.querySelector('.brand-back');
  if (!seen(logo) || !logo.naturalWidth) bad.push('логотип не виден');
  if (!seen(home)) bad.push('ссылка на каталог не видна');
  if (cross(logo, home)) bad.push('ссылка на каталог лежит на логотипе');
  const bar = [document.querySelector('.brand'), ...document.querySelectorAll('.nav > *')].filter(seen);
  bar.forEach((a, i) => bar.slice(i + 1).forEach(b => { if (cross(a, b)) bad.push(`в шапке наложились ${a.id || a.className} и ${b.id || b.className}`); }));
  bar.forEach(a => { if (box(a).right > innerWidth + 1 || box(a).left < 0) bad.push(`в шапке за краем ${a.id || a.className}`); });
  const slides = [...document.querySelectorAll('.slide')];
  if (slides.length < 40) bad.push(`слайдов ${slides.length}`);
  for (const s of slides) {
    if (cross(s.querySelector('.slide-inner'), s.querySelector('.slide-foot'))) bad.push(`${s.id}: подпись слайда лежит на тексте`);
    for (const e of s.querySelectorAll('h1,h2,h3,p,td,th,li,.item,.visual-panel,.table,.bars,.er')) {
      if (!seen(e) || (e.closest('thead') && getComputedStyle(e.closest('thead')).position === 'absolute')) continue; // шапка таблицы-карточки скрыта намеренно
      if (box(e).right > innerWidth + 1) bad.push(`${s.id}: за краем ${e.tagName}`);
      if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline' && !(e instanceof SVGElement)) bad.push(`${s.id}: не помещается ${e.tagName} «${e.textContent.trim().slice(0, 30)}»`);
    }
  }
  return bad;
};
async function widths(html, list = WIDTHS) {
  const parts = await Promise.all(list.map(async width => {
    const { page, context, errors } = await open(html, { viewport: { width, height: 844 } });
    const bad = await page.evaluate(layout);
    await context.close();
    return [...bad, ...errors].map(x => `${width}: ${x}`);
  }));
  return parts.flat();
}

test('вёрстка: логотип свободен, текст помещается на всех ширинах', async () => {
  const styled = broken(LAST_STYLE, `${FONT}\n</style>`);
  const [plain, wide] = await Promise.all([widths(good), widths(styled, [320, 390, 768, 981, 1440])]);
  assert.deepEqual([...plain, ...wide], []);
});
test('вёрстка: испорченные варианты замечены', async () => {
  const css = add => broken(LAST_STYLE, `${add}\n</style>`);
  const [over, wide, foot] = await Promise.all([
    widths(css('.brand-back{position:fixed;top:12px;left:12px;z-index:3000}'), [1440, 390]),
    widths(css('.two-col.wide{grid-template-columns:1fr minmax(590px,.7fr)!important}'), [700]),
    widths(css('.slide-foot{position:absolute;top:120px;left:0;right:0}'), [1440]),
  ]);
  assert.ok(over.some(x => x.includes('1440: ссылка на каталог лежит на логотипе')), over.join('\n'));
  assert.ok(over.some(x => x.includes('390: ссылка на каталог лежит на логотипе')), over.join('\n'));
  assert.ok(wide.some(x => x.includes('700:')), 'сетка шире экрана не замечена');
  assert.ok(foot.some(x => x.includes('подпись слайда лежит на тексте')), 'наложение подписи не замечено');
});

// Идёт по странице клавишей и возвращает нарушения: пропущенный кусок, движение назад, непосещённый слайд.
async function walk(html, key, viewport) {
  const { page, context, errors } = await open(html, { viewport });
  const at = () => page.evaluate(() => Math.round(scrollY));
  const info = await page.evaluate(() => ({ bar: document.querySelector('.topbar').offsetHeight, max: document.documentElement.scrollHeight - innerHeight }));
  const view = viewport.height - info.bar, bad = [...errors], down = key === 'ArrowDown' || key === 'PageDown';
  if (!down) await page.evaluate(() => scrollTo(0, 1e7));
  let pos = await at(), steps = 0;
  while (steps++ < 400) {
    await page.keyboard.press(key);
    const next = await at();
    if (next === pos) break;
    if (down ? next < pos : next > pos) { bad.push(`${key}: сдвиг не туда, ${pos} и ${next}`); break; }
    if (Math.abs(next - pos) > view + 4) bad.push(`${key}: пропущен кусок между ${pos} и ${next}`);
    pos = next;
  }
  const end = down ? info.max : 0;
  if (Math.abs(pos - end) > 2) bad.push(`${key}: остановка на ${pos}, а край страницы на ${end}`);
  if (steps < 40) bad.push(`${key}: шагов всего ${steps}`);
  await context.close();
  return bad;
}
test('клавиши: виден каждый кусок высокого слайда, на краях страница стоит', async () => {
  const runs = await Promise.all([['ArrowDown', 1440, 900], ['ArrowUp', 1440, 900], ['PageDown', 390, 844], ['PageUp', 1024, 600]]
    .map(([key, width, height]) => walk(good, key, { width, height })));
  assert.deepEqual(runs.flat(), []);
});
test('клавиши: прыжок через низ слайда и сброс с последнего замечены', async () => {
  const jump = broken('if(rest>4)return go(', 'if(false)return go(');
  const reset = broken("return go(limit());\n }", "return go(top(slides[i]));\n }");
  const [a, b] = await Promise.all([walk(jump, 'ArrowDown', { width: 1440, height: 900 }), walk(reset, 'ArrowDown', { width: 390, height: 844 })]);
  assert.ok(a.some(x => x.includes('пропущен кусок')), a.join('\n') || 'прыжок не замечен');
  assert.ok(b.some(x => x.includes('сдвиг не туда')), b.join('\n') || 'сброс не замечен');
});
test('быстрые нажатия не теряются при плавной прокрутке', async () => {
  const { page, context } = await open(good, { reducedMotion: 'no-preference' });
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => Math.abs(document.querySelector('#slide-4').getBoundingClientRect().top - document.querySelector('.topbar').offsetHeight) < 3, null, { timeout: 8000 });
  await context.close();
});

test('в поле ввода клавиши остаются полю, адрес идёт за слайдом', async () => {
  const { page, context, errors } = await open(good);
  await page.evaluate(() => { document.querySelector('#slide-1 .slide-inner').insertAdjacentHTML('beforeend', '<textarea id="t">а\nб\nв</textarea><div id="d" contenteditable>текст</div>'); });
  for (const id of ['#t', '#d']) {
    await page.click(id);
    const before = await page.evaluate(() => scrollY);
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) await page.keyboard.press(key);
    assert.equal(await page.evaluate(() => scrollY), before, `${id}: клавиша из поля прокрутила страницу`);
  }
  await page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
  const records = await page.evaluate(() => history.length);
  await page.click('#nextSlide');
  while (await page.evaluate(() => location.hash) === '#slide-1') await page.click('#nextSlide');
  assert.equal(await page.evaluate(() => location.hash), '#slide-2');
  assert.equal(await page.evaluate(() => history.length), records, 'переход клавишей добавил запись в историю');
  assert.deepEqual(errors, []);
  await context.close();
});

test('оглавление открывается, ведёт на слайд и не отдаёт клавиши странице', async () => {
  const { page, context, errors } = await open(good);
  await page.click('#openContents');
  assert.equal(await page.locator('#contents a').count(), await page.locator('.slide').count());
  assert.equal(await page.locator('#contents a[aria-current]').getAttribute('href'), '#slide-1');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#slide-1', 'фокус не на текущем слайде');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'openContents', 'после Escape фокус не вернулся');
  await page.keyboard.press('PageDown');
  await page.waitForFunction(() => scrollY > 0, null, { timeout: 2000 });
  await page.evaluate(() => scrollTo(0, 0));
  await page.click('#openContents');
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => scrollY), 0, 'страница крутится под открытым оглавлением');
  await page.click('#contents a[href="#example-3"]');
  await page.waitForFunction(() => location.hash === '#example-3');
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => document.querySelector('#contents').open), false);
  const gap = await page.evaluate(() => document.querySelector('#example-3').getBoundingClientRect().top - document.querySelector('.topbar').offsetHeight);
  assert.ok(Math.abs(gap) < 3, `заголовок слайда закрыт шапкой: ${gap}`);
  assert.deepEqual(errors, []);
  await context.close();
});

test('тема: ночь с 20:00 до 07:00, выбор держится до смены дня и ночи', async () => {
  const mode = page => page.evaluate(() => document.documentElement.dataset.mode);
  await Promise.all([[6, 'dark'], [7, 'light'], [19, 'light'], [20, 'dark']].map(async ([hour, want]) => {
    const { page, context } = await open(good, { colorScheme: want === 'dark' ? 'light' : 'dark' }, hour);
    assert.equal(await mode(page), want, `${hour}:00`);
    await context.close();
  }));
  const { page, context } = await open(good, {}, 12);
  await page.click('#mode');
  await page.reload();
  assert.equal(await mode(page), 'dark', 'выбор забыт после перезагрузки');
  for (const [day, h, m, want] of [[15, 19, 59, 'dark'], [15, 20, 1, 'dark'], [16, 6, 59, 'dark'], [16, 8, 0, 'light']]) {
    await page.clock.setFixedTime(new Date(2026, 0, day, h, m, 0));
    await page.reload();
    assert.equal(await mode(page), want, `выбор «тёмная» в 12:00, проверка ${day}-го в ${h}:${m}`);
  }
  await context.close();
  // Светлая выбрана в 21:00: держится до 07:00, а в 20:00 следующего дня снова ночь.
  const late = await open(good, {}, 21);
  await late.page.click('#mode');
  for (const [day, h, m, want] of [[16, 6, 59, 'light'], [16, 20, 0, 'dark']]) {
    await late.page.clock.setFixedTime(new Date(2026, 0, day, h, m, 0));
    await late.page.reload();
    assert.equal(await mode(late.page), want, `выбор «светлая» в 21:00, проверка ${day}-го в ${h}:${m}`);
  }
  await late.context.close();
});
test('тема меняется без перезагрузки и работает, когда хранилище закрыто', async () => {
  const mode = page => page.evaluate(() => document.documentElement.dataset.mode);
  const context = await browser.newContext(), page = await context.newPage();
  await page.route(url => url.origin !== new URL(base).origin, route => route.abort());
  await page.clock.install({ time: new Date(2026, 0, 15, 19, 58, 0) });
  await page.goto(base);
  assert.equal(await mode(page), 'light');
  await page.clock.runFor(3 * 60 * 1000);
  assert.equal(await mode(page), 'dark', 'после 20:00 открытая страница осталась светлой');
  await context.close();
  const shut = await open(good, { storage: 'broken' });
  await shut.page.click('#mode');
  assert.equal(await mode(shut.page), 'dark', 'без хранилища кнопка темы не работает');
  assert.deepEqual(shut.errors, []);
  await shut.context.close();
});

test('без JavaScript: всё читается, лишних кнопок нет, «Содержание» ведёт на карту', async () => {
  const { page, context } = await open(good, { javaScriptEnabled: false, colorScheme: 'dark' });
  assert.equal(await page.locator('.needs-js:visible').count(), 0);
  assert.equal(await page.locator('#openContents').getAttribute('href'), '#slide-2');
  assert.equal(await page.locator('.slide h1:visible, .slide h2:visible').count(), await page.locator('.slide').count());
  await context.close();
});

test('печать: белый фон, чёрный текст, шапки нет', async () => {
  const look = async html => {
    const { page, context } = await open(html, {}, 22);
    await page.emulateMedia({ media: 'print' });
    const r = await page.evaluate(() => [...document.querySelectorAll('.slide,.item,.do,.table,.visual-panel')].map(e => getComputedStyle(e)).map(s => s.backgroundColor + ' ' + s.color));
    const top = await page.locator('.topbar').isVisible();
    const lost = await page.evaluate(() => [...document.querySelectorAll('.slide')].filter(s => { const h = s.querySelector('h1,h2').getBoundingClientRect(); return !h.height || !s.offsetHeight || getComputedStyle(s).visibility !== 'visible'; }).map(s => s.id));
    await context.close();
    return { lost, odd: [...new Set(r)].filter(x => !/^(rgb\(255, 255, 255\)|rgba\(0, 0, 0, 0\)) rgb\(0, 0, 0\)$/.test(x)), top };
  };
  assert.deepEqual(await look(good), { lost: [], odd: [], top: false });
  assert.equal((await look(broken(LAST_STYLE, '@media print{.slide:nth-child(n+3){display:none!important}}\n</style>'))).lost.length, 38, 'скрытые при печати слайды не замечены');
  assert.notDeepEqual((await look(broken('--bg1:#fff;--bg2:#fff;--card:#fff;', ''))).odd, [], 'цветной фон при печати не замечен');
});
