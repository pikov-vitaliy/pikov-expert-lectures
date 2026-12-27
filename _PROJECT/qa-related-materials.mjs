// Блок «Что дальше» в браузере: виден, не перекрыт, не выходит за край, читается, в печать не попадает.
// Каждая страница – 1440 и 390 px, светлая и тёмная тема. У презентаций ещё последний слайд на четырёх экранах:
// блок или ссылка на него видны сразу. Параметр – начало имени страницы, чтобы проверить одну.
// Коды выхода: 0 – чисто, 1 – найдены нарушения, 3 – проверить не удалось.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = dirname(fileURLToPath(import.meta.url));
const root = resolve(project, '..');
const unable = message => { console.error(`ПРОВЕРИТЬ НЕ УДАЛОСЬ: ${message}`); process.exit(3); };
const library = join(project, '.browser-node', 'node_modules', 'playwright');
if (!existsSync(library)) unable(`нет Playwright в ${library}`);
const { chromium } = createRequire(import.meta.url)(library);
const only = process.argv[2] ?? '';
const names = Object.keys(JSON.parse(readFileSync(join(project, 'related-materials.json'), 'utf8')).pages).filter(x => x.startsWith(only));
if (!names.length) unable('список страниц пуст');

// Колоды: блок лежит на последнем слайде.
const DECKS = ['astra-intro', 'astralinux01', 'astralinux02', 'windows', 'pc-elbrus', 'cert', 'lic-tzi', 'tzi-dept', 'risk', 'threats-kii', 'tz', 'pentest'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const servers = new Map();
async function serve(name) {
  if (servers.has(name)) return servers.get(name);
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    try {
      const body = await readFile(join(root, name, path.endsWith('/') ? `${path}index.html` : path));
      response.writeHead(200, { 'content-type': TYPES[extname(path) || '.html'] ?? 'application/octet-stream' }).end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  servers.set(name, server);
  return server;
}

const luminance = rgb => rgb.map(x => x / 255).map(x => (x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)).reduce((sum, x, i) => sum + x * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + .05) / (lo + .05); };

/** Контраст надписи по снимку: сама надпись против фона под ней. У кнопки со своим фоном прячется только цвет букв. */
async function legibility(page, text, [property, value] = ['visibility', 'hidden']) {
  const shot = async () => {
    const box = await text.boundingBox();
    const png = await page.screenshot({ clip: { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.min(box.width, 240), height: box.height } });
    return page.evaluate(async source => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      return [...context.getImageData(0, 0, image.width, image.height).data];
    }, `data:image/png;base64,${png.toString('base64')}`);
  };
  const inked = await shot();
  await text.evaluate((node, [name, hidden]) => node.style.setProperty(name, hidden, 'important'), [property, value]);
  const clean = await shot();
  await text.evaluate((node, name) => node.style.removeProperty(name), property);
  let best = 0;
  for (let i = 0; i < inked.length; i += 4) best = Math.max(best, contrast(inked.slice(i, i + 3), clean.slice(i, i + 3)));
  return best;
}

let measured = 0;
/** Список нарушений на открытой странице. */
async function inspect(page) {
  const block = page.locator('#rel-next');
  if (await block.count() !== 1) return ['блока нет или он не один'];
  const bad = await block.evaluate(node => {
    const box = node.getBoundingClientRect(), out = [];
    if (box.width < 200 || box.height < 100) out.push(`размер ${Math.round(box.width)}×${Math.round(box.height)}`);
    if (box.left < -1 || box.right > innerWidth + 1) out.push(`выходит за край: ${Math.round(box.left)}…${Math.round(box.right)} из ${innerWidth}`);
    for (const x of node.querySelectorAll('h2, a')) {
      const r = x.getBoundingClientRect();
      if (r.left < 7 || r.right > innerWidth - 7) out.push(`«${x.textContent.slice(0, 20)}» прижато к краю экрана`);
      if (x.scrollWidth > x.clientWidth + 1) out.push(`«${x.textContent.slice(0, 20)}» не помещается`);
    }
    for (const other of node.parentElement.children) {
      const style = getComputedStyle(other), r = other.getBoundingClientRect();
      if (other === node || !r.width || !r.height || style.position === 'fixed' || style.pointerEvents === 'none' || style.visibility === 'hidden') continue;
      if (Math.min(r.right, box.right) - Math.max(r.left, box.left) > 2 && Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) > 2) out.push(`накладывается на ${other.tagName}.${other.className}`);
    }
    return out;
  });
  if (bad.length) return bad;
  for (const link of await block.locator('a').all()) {
    const cover = await link.evaluate(node => {
      node.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = (node.querySelector('b') ?? node).getBoundingClientRect();
      const top = document.elementFromPoint(box.left + Math.min(box.width / 2, 60), box.top + box.height / 2);
      return top && node.contains(top) ? '' : `«${node.textContent.slice(0, 20)}» закрыто: ${top ? `${top.tagName}#${top.id}.${top.className}` : 'вне экрана'}`;
    });
    if (cover) bad.push(cover);
  }
  if (bad.length) return bad;
  // Контраст – по снимку фона под текстом: у страниц градиенты и фильтры, по стилям его не посчитать.
  // Меряется каждый заголовок и каждое пояснение: свой цвет может быть и у одной карточки.
  const texts = await block.locator('h2, li b, li span, p a').all(), cards = await block.locator('li').count();
  if (texts.length !== cards * 2 + 2) return [`текстов в блоке ${texts.length}, а карточек ${cards}`];
  measured += texts.length;
  for (const text of texts) {
    await text.scrollIntoViewIfNeeded();
    const best = await legibility(page, text);
    if (best < 4.5) bad.push(`«${(await text.textContent()).slice(0, 20)}»: контраст ${best.toFixed(1)}`);
  }
  await page.emulateMedia({ media: 'print' });
  if (await block.evaluate(node => getComputedStyle(node).display) !== 'none') bad.push('попадает в печать');
  await page.emulateMedia({ media: 'screen' });
  return bad;
}

/** Ждёт, пока страница перестанет прокручиваться: две колоды и пентест листают плавно. */
async function settle(page) {
  for (let last, i = 0; i < 60; i++) {
    const now = await page.evaluate(() => { const box = document.getElementById('rel-next').getBoundingClientRect(); return `${box.left} ${box.top} ${box.height}`; });
    if (now === last) return;
    last = now;
    await page.waitForTimeout(250);
  }
  throw new Error('прокрутка не остановилась за 15 секунд');
}

/** Чего на экране не видно без прокрутки: пусто, если узел виден и ничем не закрыт. Проверяются середина и углы. */
const unseen = (page, selector) => page.evaluate(selector => {
  const node = document.querySelector(selector);
  if (!node) return 'нет на странице';
  if (!node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return 'скрыто';
  const box = node.getBoundingClientRect();
  if (box.width < 24 || box.height < 16) return `размер ${Math.round(box.width)}×${Math.round(box.height)}`;
  if (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth) return `за краем экрана: верх ${Math.round(box.top)} из ${innerHeight}`;
  for (const [x, y] of [[.5, .5], [.05, .1], [.95, .1], [.05, .9], [.95, .9]]) {
    const top = document.elementFromPoint(box.left + box.width * x, box.top + box.height * y);
    if (!top || !node.contains(top)) return `закрыто: ${top ? `${top.tagName}#${top.id}.${top.className}` : 'ничего нет'}`;
  }
  return '';
}, selector);

// Последний слайд: читатель сразу видит блок или ссылку на него, ссылка ничего не накрывает и приводит к блоку.
const BLOCK = ['#rel-next h2', '#rel-next li a b'];
async function ending(page) {
  const block = async () => (await Promise.all(BLOCK.map(x => unseen(page, x)))).filter(Boolean)[0] ?? '';
  const link = page.locator('#rel-go');
  if (await link.count() !== 1) {
    const why = await block();
    return why ? [`ссылки «Что дальше» нет, а сам блок не виден (${why})`] : [];
  }
  const why = await unseen(page, '#rel-go');
  if (why) return [`ссылка «Что дальше» не видна (${why})`];
  const bad = await page.evaluate(() => {
    const go = document.getElementById('rel-go'), box = go.getBoundingClientRect(), out = [];
    const over = r => Math.min(r.right, box.right) - Math.max(r.left, box.left) > 1 && Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) > 1;
    const seen = node => node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let text = walk.nextNode(); text; text = walk.nextNode()) {
      if (!text.data.trim() || go.contains(text) || !seen(text.parentElement)) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      if ([...range.getClientRects()].some(over)) out.push(`ссылка «Что дальше» накрывает «${text.data.trim().slice(0, 30)}»`);
    }
    for (const node of document.querySelectorAll('img, svg, button, a, video')) if (node !== go && seen(node) && over(node.getBoundingClientRect())) out.push(`ссылка «Что дальше» накрывает ${node.tagName}.${node.getAttribute('class')}`);
    return out;
  });
  const ink = await legibility(page, link, ['color', 'transparent']);
  if (ink < 4.5) bad.push(`ссылка «Что дальше»: контраст ${ink.toFixed(1)}`);
  if (bad.length) return bad;
  const arrive = async how => {
    await page.waitForTimeout(300);
    await settle(page);
    const missing = await block();
    if (missing) bad.push(`ссылка «Что дальше» не приводит к блоку (${how}): ${missing}`);
  };
  // Клавиатура: дойти до ссылки по Tab и нажать Enter.
  let steps = 0;
  const focused = () => page.evaluate(() => document.activeElement?.id === 'rel-go');
  while (!await focused() && steps++ < 60) await page.keyboard.press('Tab');
  if (!await focused()) return ['до ссылки «Что дальше» не дойти с клавиатуры'];
  await page.keyboard.press('Enter');
  await arrive('Enter');
  if (bad.length) return bad;
  await link.evaluate(node => node.scrollIntoView({ block: 'nearest', behavior: 'instant' }));
  await settle(page);
  await link.click({ timeout: 5000 });
  await arrive('щелчок');
  if (bad.length) return bad;
  // Листание после перехода работает, и на других слайдах ссылки нет.
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(600);
  await settle(page);
  if (!await unseen(page, '#rel-go')) bad.push('ссылка «Что дальше» видна и на другом слайде');
  if (!await block()) bad.push('после перехода к блоку слайды не листаются');
  return bad;
}

// Первый экран: со страницы, на которую пришли из поиска, выход ко всем материалам виден без прокрутки.
const entrance = page => page.evaluate(() => {
  const seen = [...document.querySelectorAll('a[href]')].filter(a => /^https:\/\/pikov\.expert\/(ru\/)?(#.*)?$/.test(a.href)).some(a => {
    const box = a.getBoundingClientRect();
    if (box.width < 8 || box.height < 8 || box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth) return false;
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return a.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && Boolean(top) && a.contains(top);
  });
  return seen ? [] : ['на первом экране нет ссылки «Все материалы»'];
});

// Без JavaScript страница остаётся страницей: заголовок, текст и блок «Что дальше» видны, вбок ничего не уезжает.
// Собственный сценарий страницы выключен, поэтому evaluate здесь только читает разметку.
const still = page => page.evaluate(() => {
  const shown = node => Boolean(node) && node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && node.getBoundingClientRect().height > 8;
  const out = [];
  if (![...document.querySelectorAll('h1')].some(shown)) out.push('не виден h1');
  const block = document.getElementById('rel-next');
  if (!shown(block)) out.push('не виден блок «Что дальше»');
  else {
    const box = block.getBoundingClientRect(), bottom = box.bottom + scrollY;
    if (bottom > document.documentElement.scrollHeight + 1) out.push('до блока не прокрутить');
    for (let up = block.parentElement; up && up !== document.body; up = up.parentElement) {
      const style = getComputedStyle(up);
      if (style.overflowY !== 'visible' && up.scrollHeight > up.clientHeight + 2) { out.push(`блок обрезан: ${up.tagName.toLowerCase()}.${up.className}`); break; }
    }
  }
  const slides = [...document.querySelectorAll('.slide')], hidden = slides.filter(x => !shown(x)).length;
  if (hidden) out.push(`скрыто слайдов: ${hidden} из ${slides.length}`);
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('страница шире экрана');
  return out;
});

async function open(browser, name, width, theme, script = true, height = width > 1000 ? 900 : 844) {
  const [site, ...rest] = name.split('/');
  const { port } = (await serve(site)).address();
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, reducedMotion: 'reduce', javaScriptEnabled: Boolean(script) });
  await context.route('**/*', route => (/^(http:\/\/127\.0\.0\.1:|data:|blob:)/.test(route.request().url()) ? route.continue() : route.abort()));
  const page = await context.newPage();
  // Часть страниц выбирает тему по часам, часть – по настройке системы, остальные – по data-theme.
  await page.clock.setFixedTime(new Date(2026, 0, 15, theme === 'light' ? 12 : 23));
  await page.goto(`http://127.0.0.1:${port}/${rest.join('/')}`, { waitUntil: 'load' });
  if (!script) return page;
  if (site === '27001') await page.waitForSelector('[data-smib-root] h1');
  await page.waitForTimeout(500);
  // 27001 всегда открывается тёмной, светлую включает кнопка.
  if (site === '27001' && theme === 'light') await page.getByText('Тема', { exact: true }).last().click();
  await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
  if (script === 'top') return page;
  if (DECKS.includes(site)) await page.keyboard.press('End');
  await page.waitForTimeout(site === 'pentest' ? 1500 : 700);
  if (script === 'last') {
    await settle(page);
    // В тёмной теме на последний слайд приходят стрелкой, а не клавишей End.
    if (theme === 'dark') for (const key of ['ArrowLeft', 'ArrowRight']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(700);
      await settle(page);
    }
  }
  return page;
}

const browser = await chromium.launch().catch(error => unable(error.message));
let failures = 0, done = 0;
try {
  // Сначала проверка самой проверки: закрытый и бледный блок обязаны попасть в нарушения.
  for (const [css, words] of [
    ['body::after{content:"";position:fixed;inset:0;z-index:2147483647}', /закрыто/],
    ['#rel-next b{color:color-mix(in srgb,currentColor 12%,transparent)!important}', /контраст/],
    // Бледная только вторая карточка или только последнее пояснение.
    ['#rel-next li:nth-child(2) b{color:color-mix(in srgb,currentColor 12%,transparent)!important}', /^«[^»]+»: контраст [\d.]+$/],
    ['#rel-next li:last-child span{color:color-mix(in srgb,currentColor 12%,transparent)!important}', /^«[^»]+»: контраст [\d.]+$/],
    ['@media print{#rel-next{display:block!important}}', /печать/],
    ['#rel-next{margin-left:-40px!important}', /край|краю/],
  ]) {
    const page = await open(browser, names[0], 390, 'light');
    await page.addStyleTag({ content: css });
    const found = (await inspect(page)).join('; ');
    if (!words.test(found)) unable(`испорченный образец не замечен (${words}): ${found || 'нарушений нет'}`);
    await page.context().close();
  }
  for (const [name, script, css, check, words] of [
    [names[0], 'top', 'a[href^="https://pikov.expert"]{display:none!important}', entrance, /первом экране/],
    ['risk/index.html', false, '.slide:not(.is-current){display:none!important}', still, /не виден блок.*скрыто слайдов/],
    ['tz/index.html', false, 'body .slide.slide{max-height:300px!important}', still, /блок обрезан/],
  ]) {
    const page = await open(browser, name, 1366, 'light', script);
    const clean = await check(page);
    if (clean.length) unable(`${name}: чистый образец не проходит: ${clean.join('; ')}`);
    // addStyleTag ждёт события страницы, а без JavaScript оно не приходит.
    await page.evaluate(text => { document.head.append(Object.assign(document.createElement('style'), { textContent: text })); }, css);
    const found = (await check(page)).join('; ');
    if (!words.test(found)) unable(`испорченный образец не замечен (${words}): ${found || 'нарушений нет'}`);
    await page.context().close();
  }
  // Последний слайд: ссылка закрыта, ведёт мимо, накрывает текст, недоступна с клавиатуры; блок ниже экрана без ссылки.
  const style = text => document.head.append(Object.assign(document.createElement('style'), { textContent: text }));
  for (const [name, spoil, argument, words] of [
    ['cert/index.html', style, '.nav{top:0!important;left:0!important;bottom:auto!important;height:60px;z-index:99}', /не видна \(закрыто: NAV/],
    ['cert/index.html', () => document.getElementById('rel-go').removeAttribute('onclick'), '', /не приводит к блоку \(Enter\)/],
    ['risk/index.html', () => document.getElementById('rel-go').setAttribute('href', '#slide-103'), '', /не приводит к блоку \(Enter\): за краем/],
    ['risk/index.html', () => document.getElementById('rel-go').remove(), '', /ссылки «Что дальше» нет, а сам блок не виден \(за краем/],
    ['risk/index.html', style, '#rel-go{position:fixed!important;inset:180px auto auto 60px!important;margin:0!important}', /накрывает «Спасибо/],
    ['risk/index.html', style, '#rel-go{color:#1d4ed8!important}', /контраст 1\./],
    ['risk/index.html', () => { document.getElementById('rel-go').tabIndex = -1; }, '', /не дойти с клавиатуры/],
    ['astralinux01/index.html', style, '#rel-go{position:fixed!important}', /и на другом слайде/],
    ['cert/index.html', () => {}, '', /^$/],
    ['risk/index.html', () => {}, '', /^$/],
    ['astralinux01/index.html', () => {}, '', /^$/],
  ]) {
    const page = await open(browser, name, 1366, 'light', 'last', 768);
    await page.evaluate(spoil, argument);
    const found = (await ending(page)).join('; ');
    if (!words.test(found)) unable(`${name}, последний слайд: ${words.source === '^$' ? 'чистый образец не проходит' : `испорченный образец не замечен (${words})`}: ${found || 'нарушений нет'}`);
    await page.context().close();
  }
  // Два вида сверх основных: первый экран на ноутбуке и чтение без JavaScript на ноутбуке и телефоне.
  const extra = names.flatMap(name => [[name, 1366, 'light', 'top'], [name, 1366, 'light', false], [name, 390, 'light', false]]);
  const queue = names.flatMap(name => [1440, 390].flatMap(width => ['light', 'dark'].map(theme => [name, width, theme]))).concat(extra);
  const decks = names.filter(name => DECKS.includes(name.split('/')[0]) && name.endsWith('/index.html'));
  for (const name of decks) for (const [width, height] of [[1440, 900], [1366, 768], [1280, 600], [390, 844]]) for (const theme of ['light', 'dark']) queue.push([name, width, theme, 'last', height]);
  const total = queue.length;
  measured = 0; // без надписей с испорченных образцов
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const page = await open(browser, ...job);
      const bad = await (job[3] === 'top' ? entrance : job[3] === 'last' ? ending : job[3] === false ? still : inspect)(page);
      await page.context().close();
      done++;
      if (bad.length) { failures++; console.log(`${job.slice(0, 3).join(' ')}${job[3] === 'top' ? ', первый экран' : job[3] === 'last' ? `, последний слайд, высота ${job[4]}` : job[3] === false ? ', без JavaScript' : ''}: ${bad.join('; ')}`); }
    }
  }));
  if (done !== total) unable(`проверено ${done} из ${total}`);
} catch (error) {
  unable(error.stack);
} finally {
  await browser.close();
  for (const server of servers.values()) server.close();
}
console.log(`Страниц: ${names.length}, проверено видов: ${done}, измерено надписей: ${measured}, с нарушениями: ${failures}`);
process.exitCode = failures ? 1 : 0;
