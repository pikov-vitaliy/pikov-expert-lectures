// Блок «Что дальше» в браузере: виден, не перекрыт, не выходит за край, читается, в печать не попадает.
// Каждая страница – 1440 и 390 px, светлая и тёмная тема. У презентаций ещё последний слайд на четырёх экранах:
// блок или ссылка на него видны сразу, а клавиша Tab не уводит на слайд, которого не видно. Параметр – начало имени страницы, чтобы проверить одну.
// У презентаций, которые листает щелчок у края экрана, – где он листает, где нет, и нажимается ли каждая ссылка в слайдах.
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
// Колоды, которые листает щелчок у края: ширина и высота экрана и доля ширины под каждым краем (0 – щелчок не листает),
// сколько ссылок в слайдах до последнего и на последнем, листает ли с последнего слайда щелчок слева, есть ли режим чтения подряд.
// У lic-tzi экранов больше: на 360×800 и на повёрнутом телефоне ссылки лежали под кнопками листания.
const CLICKED = {
  'astra-intro': { screens: [[1366, 768, .14], [390, 844, .14]], links: [14, 14], back: true, reading: true },
  windows: { screens: [[1366, 768, .22], [390, 844, .22]], links: [4, 9], back: false, reading: false },
  'pc-elbrus': { screens: [[1366, 768, .4], [1025, 700, .4], [1024, 700, .45], [390, 844, .45]], links: [1, 8], back: false, reading: false },
  cert: { screens: [[1366, 768, .5], [390, 844, .5]], links: [0, 7], back: true, reading: false },
  'lic-tzi': { screens: [[1366, 768, .35], [390, 844, .35], [360, 800, .35], [844, 390, .35]], links: [4, 8], back: true, reading: false },
  'tzi-dept': { screens: [[1366, 768, .35], [390, 844, .35]], links: [1, 8], back: true, reading: false },
  risk: { screens: [[1366, 768, .33], [390, 844, .33]], links: [7, 11], back: false, reading: true },
  'threats-kii': { screens: [[1366, 768, .28], [390, 844, .28]], links: [10, 12], back: false, reading: true },
  tz: { screens: [[1366, 768, .28], [721, 900, .28], [720, 900, 0], [390, 844, 0]], links: [7, 10], back: false, reading: true },
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const servers = new Map();
// Хранится обещание: иначе два вида одной страницы поднимут два сервера, и лишний не даст сценарию завершиться.
const serve = name => servers.get(name) ?? servers.set(name, start(name)).get(name);
async function start(name) {
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    try {
      const body = await readFile(join(root, name, path.endsWith('/') ? `${path}index.html` : path));
      response.writeHead(200, { 'content-type': TYPES[extname(path) || '.html'] ?? 'application/octet-stream' }).end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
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
  for (const id of await page.evaluate(() => ['rel-next', 'rel-go'].filter(id => { const node = document.getElementById(id); return node && getComputedStyle(node).display !== 'none'; }))) bad.push(`попадает в печать: #${id}`);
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
  const address = await page.evaluate(() => location.href);
  const arrive = async how => {
    await page.waitForTimeout(300);
    await settle(page);
    const missing = await block();
    if (missing) bad.push(`ссылка «Что дальше» не приводит к блоку (${how}): ${missing}`);
    const now = await page.evaluate(() => ({ href: location.href, first: document.activeElement === document.querySelector('#rel-next a') }));
    if (now.href !== address) bad.push(`ссылка «Что дальше» меняет адрес страницы (${how}): ${now.href}`);
    if (!now.first) bad.push(`после ссылки «Что дальше» фокус не на первой ссылке блока (${how})`);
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
  // Enter и Ctrl+щелчок по карточке открывают материал, а презентация остаётся на месте. Сам переход отменён: сети нет.
  await page.evaluate(() => { window.opened = 0; window.addEventListener('click', event => { if (event.target.closest('#rel-next a')) { event.preventDefault(); window.opened++; } }, true); });
  const card = page.locator('#rel-next li a').first();
  for (const [how, act] of [['Enter', () => page.keyboard.press('Enter')], ['Ctrl+щелчок', () => card.click({ modifiers: ['Control'], position: { x: 20, y: 20 }, timeout: 5000 })]]) {
    await act();
    await page.waitForTimeout(500);
    const missing = await block();
    if (missing) bad.push(`${how} по карточке листает презентацию: ${missing}`);
    if (bad.length) return bad;
  }
  const opened = await page.evaluate(() => window.opened);
  if (opened !== 2) return [`карточка сработала ${opened} раз из 2`];
  // Листание после перехода работает, и на других слайдах ссылки нет.
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(600);
  await settle(page);
  if (!await unseen(page, '#rel-go')) bad.push('ссылка «Что дальше» видна и на другом слайде');
  if (!await block()) bad.push('после перехода к блоку слайды не листаются');
  return bad;
}

/** Полный обход клавишей Tab с первого и с предпоследнего слайда: фокус не попадает на то, чего не видно. */
async function tabbing(page) {
  const bad = new Set();
  for (const [from, keys] of [['первого', ['Home']], ['предпоследнего', ['End', 'ArrowLeft']]]) {
    for (const key of keys) {
      await page.keyboard.press(key);
      await page.waitForTimeout(600);
      await settle(page);
    }
    await page.evaluate(() => { window.tabbed = new Set(); });
    let place, steps = 0;
    do {
      await page.keyboard.press('Tab');
      place = await page.evaluate(() => {
        const node = document.activeElement;
        if (!node || node === document.body) return {};
        if (window.tabbed.has(node)) return { again: true };
        window.tabbed.add(node);
        const own = node.closest('#rel-go, #rel-next'), seen = node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
        return { own: Boolean(own), hidden: Boolean(node.closest('.slide')) && !seen, name: own ? `#${own.id}` : `«${node.textContent.trim().slice(0, 30)}»` };
      });
      if (place.own && !place.hidden) {
        // Колода, которая прокручивается, сама приводит к ссылке: после остановки ссылка должна быть в окне.
        await settle(page);
        place.hidden = await page.evaluate(() => { const box = document.activeElement.getBoundingClientRect(); return box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth; });
      }
      if (place.hidden) bad.add(`Tab с ${from} слайда попадает на невидимое: ${place.name}`);
    } while (!place.again && ++steps < 400);
    if (!place.again) bad.add(`обход клавишей Tab с ${from} слайда не закончился за ${steps} шагов`);
  }
  return [...bad];
}

/** Щелчок листает только у края и только по свободному месту: ссылки, кнопки и выделение текста работают на любом слайде. */
async function clicking(page, [name, width, , , height]) {
  const { screens, links, back, reading } = CLICKED[name.split('/')[0]], edge = width * screens.find(x => x[0] === width)[2], y = height / 2, bad = [];
  const shown = ':is(.slide.active, .slide.is-current)', key = name => page.keyboard.press(name);
  const place = () => page.evaluate(() => [...document.querySelectorAll('.slide')].findIndex(x => x.matches('.active, .is-current')) + 1);
  const reach = async slide => { for (let i = 0; i < 60 && await place() !== slide; i++) await page.waitForTimeout(50); }; // адрес сменился, слайд откроется следом
  const expect = async (what, slide) => { const now = await place(); if (now !== slide) bad.push(`${what}: открыт слайд ${now}, а нужен ${slide}`); };
  const calm = () => page.waitForFunction(() => !document.getAnimations().some(x => x instanceof CSSTransition && x.playState === 'running')); // слайд доехал до места
  const go = async slide => { for (let now = await place(), i = 0; now !== slide && i < 200; now = await place(), i++) await key(now < slide ? 'ArrowRight' : 'ArrowLeft'); await calm(); };
  const what = x => page.evaluate(([x, y]) => { const top = document.elementFromPoint(x, y); return top?.closest('a, button, summary') ? 'ссылка или кнопка' : top?.closest('.slide') ? 'слайд' : 'мимо слайда'; }, [x, y]);
  await page.mouse.click(width - 6, y);
  await expect('щелчок справа на титульном слайде', edge ? 2 : 1);
  // Обычный слайд: на нём нет ни ссылок, ни таблиц, у которых в astra-intro щелчок свой.
  const plain = await page.evaluate(() => [...document.querySelectorAll('.slide')].findIndex((x, i) => i > 0 && !x.querySelector('a, button, summary, table, dl, .cmd')) + 1);
  const points = !edge ? [[6, 0], [width / 2, 0], [width - 6, 0]] : [[6, -1], [edge - 4, -1], [width - edge + 4, 1], [width - 6, 1], ...(edge < width / 2 ? [[edge + 4, 0], [width / 2, 0], [width - edge - 4, 0]] : [])];
  for (const [x, step] of points) {
    await go(plain);
    await page.mouse.click(x, y);
    await expect(`щелчок на ${Math.round(x)} px`, plain + step);
  }
  if (edge) {
    // Частые щелчки листают каждый: второй подряд сам выделяет слово под указателем.
    await go(plain);
    await page.mouse.move(width - 6, y);
    for (const clickCount of [1, 2, 3]) { await page.mouse.down({ clickCount }); await page.mouse.up({ clickCount }); }
    await expect('три частых щелчка справа', plain + 3);
    await page.evaluate(() => getSelection().removeAllRanges()); // выделенное слово мышь потащила бы, а не выделила заново
  }
  await go(plain);
  await page.locator('#btnNext, #btn-next, #nav-next').click({ timeout: 5000 }).catch(() => bad.push('кнопка «Вперёд» не нажимается'));
  await expect('кнопка «Вперёд»', plain + 1);
  // Выделение: мышью по первой строке у левого края и щелчок справа, пока выделен заголовок.
  await go(plain);
  const line = await page.evaluate(limit => {
    const walk = document.createTreeWalker(document.querySelector('.slide.active, .slide.is-current'), NodeFilter.SHOW_TEXT), range = document.createRange();
    while (walk.nextNode()) {
      range.selectNodeContents(walk.currentNode);
      const [box] = range.getClientRects();
      if (!box) continue;
      const from = box.left + 2, to = Math.min(box.right - 2, from + 90, limit), y = box.top + box.height / 2;
      if (to - from > 15 && [from, to].every(x => document.elementFromPoint(x, y) === walk.currentNode.parentElement)) return { from, to, y };
    }
  }, edge ? edge - 4 : width);
  if (line) {
    await page.mouse.move(line.from, line.y);
    await page.mouse.down();
    await page.mouse.move(line.to, line.y, { steps: 5 });
    await page.mouse.up();
    await expect('выделение текста мышью', plain);
    if (await place() === plain && !await page.evaluate(() => String(getSelection()))) bad.push('текст мышью не выделяется');
  } else bad.push('текст у левого края закрыт: мышью его не выделить');
  await go(plain);
  const title = page.locator(`${shown} :is(h1, h2, h3)`).first();
  await title.selectText();
  await title.dispatchEvent('click', { clientX: width - 15 });
  await expect('щелчок справа при выделенном тексте', plain);
  await page.evaluate(() => getSelection().removeAllRanges());
  if (reading) {
    const turn = async () => { await key('g'); await page.waitForTimeout(100); await settle(page); };
    await go(plain);
    await turn();
    await turn();
    const rest = await place(); // номер слайда в этом режиме идёт за прокруткой
    for (const side of ['слева', 'справа']) {
      await turn();
      // Ближайшая к краю свободная точка слайда: слева у края бывает оглавление, справа – поле страницы.
      let x;
      for (let step = 6; !x && step < Math.max(edge, 60) - 4; step += 4) {
        const point = side === 'слева' ? step : width - step;
        if (await what(point) === 'слайд') x = point;
      }
      if (x) {
        const before = await page.evaluate(() => scrollY);
        await page.mouse.click(x, y);
        await page.waitForTimeout(300);
        await settle(page);
        if (await page.evaluate(() => scrollY) !== before) bad.push(`чтение подряд: щелчок ${side} прокручивает страницу`);
      } else if (side === 'справа') bad.push('чтение подряд: справа щёлкнуть не по чему');
      await turn();
      if (await place() !== rest) bad.push(`чтение подряд: щелчок ${side} меняет слайд`);
      await go(plain);
    }
    await key('Escape');
    if (!await page.evaluate(() => document.getElementById('overview').matches('.open, .is-open'))) bad.push('обзор слайдов не открылся');
    await page.mouse.click(4, y);
    await key('Escape');
    await expect('щелчок в обзоре слайдов', plain);
  }
  // Все ссылки подряд. Ссылка открыта, если не закрыты три точки каждой её строки. Нажимается ближайшая к краю экрана:
  // там щелчок мимо ссылки листал бы слайд. Наружу переход отменён: сети нет. Ссылка на другой слайд открывает именно его.
  const aim = node => node.evaluate(node => {
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
    const points = [...node.getClientRects()].filter(box => box.width > 1 && box.height > 1).flatMap(box => [.1, .5, .9].map(part => [box.left + box.width * part, box.top + box.height / 2]));
    const over = points.map(point => document.elementFromPoint(...point)).filter(top => !node.contains(top)).map(top => (top ? `${top.tagName}.${top.getAttribute('class')}` : 'край экрана'));
    const side = ([x]) => Math.min(x, innerWidth - x);
    return { over: points.length ? over[0] : 'не видно', at: points.sort((a, b) => side(a) - side(b))[0], target: Number(/^#slide-(\d+)$/.exec(node.getAttribute('href'))?.[1]), text: node.textContent.trim().replace(/\s+/g, ' ').slice(0, 30) };
  });
  await page.evaluate(() => {
    window.opened = 0;
    addEventListener('click', event => {
      const link = event.target.closest('.slide a');
      if (link) window.opened++;
      if (link && !/^#slide-/.test(link.getAttribute('href'))) event.preventDefault();
    }, true);
  });
  const total = await page.locator('.slide').count();
  let early = 0;
  await go(1);
  for (let slide = 1; slide <= total; slide++) {
    for (const node of await page.locator(`${shown} :is(a, button, summary)`).all()) {
      await calm();
      const { over, at, target, text } = await aim(node);
      if (over) { bad.push(`слайд ${slide}: «${text}» закрыто: ${over}`); continue; }
      await page.mouse.click(...at);
      if (target) await reach(target);
      await expect(`слайд ${slide}, «${text}»`, target || slide);
      if (target) {
        await page.evaluate(n => { location.hash = `#slide-${n}`; }, slide);
        await reach(slide);
      }
      await go(slide);
    }
    if (slide === total - 1) early = await page.evaluate(() => window.opened);
    if (slide < total) await key('ArrowRight');
  }
  const late = await page.evaluate(() => window.opened) - early;
  if (early !== links[0] || late !== links[1]) bad.push(`сработало ссылок ${early} и ${late}, а нужно ${links.join(' и ')}`);
  for (const [x, step] of [[6, back && edge ? -1 : 0], [width - 6, 0]]) {
    await go(total);
    if (await what(x) !== 'слайд') bad.push(`последний слайд: на ${x} px ${await what(x)}`);
    await page.mouse.click(x, y);
    await expect(`последний слайд, щелчок на ${x} px`, total + step);
  }
  return bad;
}

/** risk: стрелка видна у того края, где указатель. Посередине, над ссылкой, вне слайда, на последнем слайде и при чтении подряд её нет. */
async function arrows(page, [, width, , , height]) {
  const bad = [], y = height / 2;
  const look = async (what, move, want) => {
    await move();
    await page.waitForTimeout(400);
    const now = await page.evaluate(() => ['zone-prev', 'zone-next'].map(id => { const zone = document.getElementById(id); return zone.checkVisibility() ? getComputedStyle(zone, '::after').opacity : 'нет'; }).join(' '));
    if (now !== want) bad.push(`${what}: стрелки ${now}, а нужно ${want}`);
  };
  const to = (x, y) => () => page.mouse.move(x, y);
  await look('указатель слева', to(20, y), '0.8 0');
  await look('указатель посередине', to(width / 2, y), '0 0');
  await look('указатель справа', to(width - 20, y), '0 0.8');
  await look('указатель в шапке', to(width - 20, 20), '0 0');
  await page.evaluate(() => { location.hash = '#slide-26'; });
  await look('указатель у края', to(20, y), '0.8 0');
  const [left, top] = await page.locator('#slide-26 a').evaluate(node => { const [box] = node.getClientRects(); return [box.left + 20, box.top + box.height / 2]; });
  await look('указатель над ссылкой', to(left, top), '0 0');
  await page.keyboard.press('End');
  await look('последний слайд', to(20, y), 'нет нет');
  await page.keyboard.press('g');
  await look('чтение подряд', to(width - 20, y), 'нет нет');
  return bad;
}

/** astralinux01 и astralinux02: имя в шапке не заходит под кнопку «Все материалы». На телефоне имени нет: рядом с кнопкой ему нет места. */
async function heading(page) {
  const bad = [];
  for (const [width, height, shown] of [[320, 640, false], [390, 844, false], [720, 900, false], [844, 390, false], [721, 900, true], [768, 1024, true], [1366, 768, true], [1920, 1080, true]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    const why = await unseen(page, '.chrome .brand');
    if (shown ? why : why !== 'скрыто') bad.push(`${width}×${height}: имя в шапке ${why || 'видно, а места для него нет'}`);
    const gap = await page.evaluate(() => document.querySelector('.chrome .brand').getBoundingClientRect().left - document.querySelector('.site-home-link').getBoundingClientRect().right);
    if (shown && gap < 8) bad.push(`${width}×${height}: от кнопки «Все материалы» до имени ${Math.round(gap)} px`);
  }
  return bad;
}

/** astra-intro на телефоне: палец прокручивает расписание вбок, слайд остаётся, и ссылка в правом столбце нажимается. */
async function finger(page) {
  const bad = [], touch = await page.context().newCDPSession(page);
  const swipe = async y => {
    const send = (type, ...points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await send('touchStart', { x: 330, y });
    for (let x = 310; x >= 130; x -= 20) {
      await send('touchMove', { x, y });
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(200); // палец остановился: без инерции, иначе касание только гасит прокрутку
    await send('touchEnd');
    await page.waitForTimeout(300);
    return page.evaluate(() => [...document.querySelectorAll('.slide')].findIndex(x => x.matches('.active')) + 1);
  };
  await page.keyboard.press('ArrowRight');
  const table = await page.locator('#slide-2 .tbl-wrap').boundingBox(), link = page.locator('#slide-2 a').first();
  const reached = () => link.evaluate(node => { const [box] = node.getClientRects(); return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)); });
  if (await reached()) bad.push('расписание помещается на экран: прокручивать нечего');
  const slide = await swipe(table.y + 90);
  if (slide !== 2) return [...bad, `прокрутка расписания пальцем открывает слайд ${slide}`];
  if (!await reached()) bad.push('после прокрутки расписания ссылки не видно');
  await link.tap({ timeout: 5000 }).catch(() => bad.push('ссылка расписания не нажимается'));
  await page.waitForTimeout(300);
  if (!await page.locator('#slide-6').evaluate(node => node.matches('.active'))) bad.push('ссылка расписания не открывает слайд 6');
  const next = await swipe(200);
  if (next !== 7) bad.push(`смахивание по слайду 6 открывает слайд ${next}, а нужен 7`);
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

// Эти проверки начинают с первого слайда, остальные – с последнего.
const START = ['top', 'click', 'arrows', 'heading', 'finger'];
async function open(browser, name, width, theme, script = true, height = width > 1000 ? 900 : 844, device = {}) {
  const [site, ...rest] = name.split('/');
  const { port } = (await serve(site)).address();
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, reducedMotion: 'reduce', javaScriptEnabled: Boolean(script), ...device });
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
  if (START.includes(script)) return page;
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

// Вид проверки: чем проверять и как назвать в отчёте. Без вида – сам блок.
const KINDS = { top: [entrance, ', первый экран'], last: [ending, ', последний слайд'], tab: [tabbing, ', клавиша Tab'], click: [clicking, ', щелчок'], arrows: [arrows, ', стрелки у краёв'], heading: [heading, ', имя в шапке'], finger: [finger, ', палец'], false: [still, ', без JavaScript'] };
const browser = await chromium.launch().catch(error => unable(error.message));
let failures = 0, done = 0;
try {
  // Сначала проверка самой проверки: закрытый и бледный блок обязаны попасть в нарушения.
  for (const [css, words, name = names[0]] of [
    ['body::after{content:"";position:fixed;inset:0;z-index:2147483647}', /закрыто/],
    ['#rel-next b{color:color-mix(in srgb,currentColor 12%,transparent)!important}', /контраст/],
    // Бледная только вторая карточка или только последнее пояснение.
    ['#rel-next li:nth-child(2) b{color:color-mix(in srgb,currentColor 12%,transparent)!important}', /^«[^»]+»: контраст [\d.]+$/],
    ['#rel-next li:last-child span{color:color-mix(in srgb,currentColor 12%,transparent)!important}', /^«[^»]+»: контраст [\d.]+$/],
    ['@media print{#rel-next{display:block!important}}', /печать: #rel-next$/],
    ['@media print{#rel-go{display:block!important}}', /^попадает в печать: #rel-go$/, 'risk/index.html'],
    ['#rel-next{margin-left:-40px!important}', /край|краю/],
  ]) {
    const page = await open(browser, name, 390, 'light');
    await page.addStyleTag({ content: css });
    const found = (await inspect(page)).join('; ');
    if (!words.test(found)) unable(`испорченный образец не замечен (${words}): ${found || 'нарушений нет'}`);
    await page.context().close();
  }
  for (const [name, script, css, check, words] of [
    [names[0], 'top', 'a[href^="https://pikov.expert"]{display:none!important}', entrance, /первом экране/],
    ['risk/index.html', false, '.slide:not(.is-current){display:none!important}', still, /не виден блок.*скрыто слайдов/],
    ['tz/index.html', false, 'body .slide.slide{max-height:300px!important}', still, /блок обрезан/],
    ['pc-elbrus/index.html', 'top', '#rel-go#rel-go{visibility:visible!important}', tabbing, /^Tab с первого слайда попадает на невидимое: #rel-go; Tab с предпоследнего слайда попадает на невидимое: #rel-go$/],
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
    ['cert/index.html', () => document.getElementById('rel-go').removeAttribute('onclick'), '', /меняет адрес страницы \(Enter\): .*#rel-next/],
    ['cert/index.html', () => document.getElementById('rel-go').addEventListener('click', () => document.activeElement.blur()), '', /^после ссылки «Что дальше» фокус не на первой ссылке блока \(Enter\)$/],
    ['cert/index.html', () => document.addEventListener('click', event => { if (event.target.closest('li a')) document.getElementById('btnPrev').click(); }), '', /^Enter по карточке листает презентацию/],
    ['risk/index.html', () => document.getElementById('rel-go').setAttribute('onclick', 'event.preventDefault()'), '', /не приводит к блоку \(Enter\): за краем/],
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
  // cert листает по щелчку в любом свободном месте, и это осталось: слева – назад, справа – вперёд.
  {
    const page = await open(browser, 'cert/index.html', 1366, 'light', 'last', 768);
    for (const [x, shown] of [[8, false], [1358, true]]) {
      await page.mouse.click(x, 500);
      await page.waitForTimeout(700);
      if (!await unseen(page, '#rel-go') !== shown) { failures++; console.log(`cert/index.html: щелчок по свободному месту (${shown ? 'справа' : 'слева'}) не листает презентацию`); }
    }
    await page.context().close();
  }
  // Щелчок: полоса поверх слайда, ссылка листает, край шире, листает при выделении, частые щелчки не листают, листает на последнем слайде и при чтении подряд.
  const click = name => [name, 1366, 'light', 'click', 768];
  for (const [job, spoil, words, argument] of [
    [click('windows/index.html'), () => { for (const slide of [1, 13]) { const zone = document.createElement('div'); zone.className = 'zone'; zone.style.cssText = 'position:fixed;inset:0 auto 0 0;width:22%;z-index:999'; document.querySelectorAll('.slide')[slide].append(zone); } }, /^текст у левого края закрыт: мышью его не выделить; слайд 14: «NIST SP 800-63B-4» закрыто: DIV\.zone; сработало ссылок 3 и 9, а нужно 4 и 9$/],
    [click('windows/index.html'), () => document.getElementById('presentation').addEventListener('click', event => { if (event.target.closest('a')) document.getElementById('btnPrev').click(); }), /^слайд 14, «NIST SP 800-63B-4»: открыт слайд 13, а нужен 14/],
    [click('windows/index.html'), () => document.getElementById('presentation').addEventListener('click', event => { if (event.clientX > innerWidth * .7 && event.clientX < innerWidth * .78) document.getElementById('btnNext').click(); }), /^щелчок на 1061 px: открыт слайд \d+, а нужен \d+$/],
    [click('windows/index.html'), () => document.getElementById('presentation').addEventListener('click', () => { if (!getSelection().isCollapsed) document.getElementById('btnNext').click(); }), /^выделение текста мышью: .*щелчок справа при выделенном тексте: /],
    [click('windows/index.html'), () => document.getElementById('presentation').addEventListener('click', event => { if (event.detail > 1) event.stopImmediatePropagation(); }, true), /^три частых щелчка справа: открыт слайд 3, а нужен 5$/],
    [click('windows/index.html'), () => document.getElementById('presentation').addEventListener('click', event => { if (event.clientX < 300 && document.querySelector('.slide-contact.active') && !event.target.closest('a')) document.getElementById('btnPrev').click(); }), /^последний слайд, щелчок на 6 px: открыт слайд 44, а нужен 45$/],
    [click('tz/index.html'), () => document.getElementById('deck').addEventListener('click', () => { if (document.body.matches('.mode-longread')) document.getElementById('nav-next').click(); }), /^чтение подряд: щелчок слева прокручивает страницу; чтение подряд: щелчок слева меняет слайд; чтение подряд: щелчок справа прокручивает страницу; чтение подряд: щелчок справа меняет слайд$/],
    // Стрелки не показываются; имя под кнопкой; палец листает слайд вместе с таблицей.
    [['risk/index.html', 1366, 'light', 'arrows', 768], style, /^указатель слева: стрелки 0 0, а нужно 0\.8 0; /, '.click-zone::after{opacity:0!important}'],
    [['astralinux01/index.html', 1366, 'light', 'heading', 768], style, /1366×768: имя в шапке закрыто: A#\.brand-back site-home-link; 1366×768: от кнопки «Все материалы» до имени -\d+ px/, '.chrome .brand{left:30px!important}'],
    [['astra-intro/index.html', 390, 'light', 'finger', 844, { hasTouch: true, isMobile: true }], () => document.getElementById('deck').addEventListener('touchend', () => document.getElementById('nav-next').click()), /^прокрутка расписания пальцем открывает слайд 3$/],
  ]) {
    const page = await open(browser, ...job);
    await page.evaluate(spoil, argument);
    const found = (await KINDS[job[3]][0](page, job)).join('; ');
    if (!words.test(found)) unable(`испорченный образец не замечен (${words}): ${found || 'нарушений нет'}`);
    await page.context().close();
  }
  // Два вида сверх основных: первый экран на ноутбуке и чтение без JavaScript на ноутбуке и телефоне.
  const extra = names.flatMap(name => [[name, 1366, 'light', 'top'], [name, 1366, 'light', false], [name, 390, 'light', false]]);
  const queue = names.flatMap(name => [1440, 390].flatMap(width => ['light', 'dark'].map(theme => [name, width, theme]))).concat(extra);
  const decks = names.filter(name => DECKS.includes(name.split('/')[0]) && name.endsWith('/index.html'));
  for (const name of decks) for (const [width, height] of [[1440, 900], [1366, 768], [1280, 600], [390, 844]]) for (const theme of ['light', 'dark']) queue.push([name, width, theme, 'last', height]);
  for (const name of decks) queue.push([name, 1366, 'light', 'tab', 768]);
  for (const name of decks) for (const [width, height] of CLICKED[name.split('/')[0]]?.screens ?? []) queue.push([name, width, 'light', 'click', height]);
  for (const job of [['risk/index.html', 1366, 'light', 'arrows', 768], ['astralinux01/index.html', 1366, 'light', 'heading', 768], ['astralinux02/index.html', 1366, 'light', 'heading', 768], ['astra-intro/index.html', 390, 'light', 'finger', 844, { hasTouch: true, isMobile: true }]]) if (decks.includes(job[0])) queue.push(job);
  const total = queue.length;
  measured = 0; // без надписей с испорченных образцов
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const page = await open(browser, ...job);
      const [check, label] = KINDS[job[3]] ?? [inspect, ''];
      const bad = await check(page, job);
      await page.context().close();
      done++;
      if (bad.length) { failures++; console.log(`${job.slice(0, 3).join(' ')}${label}${job[4] ? `, высота ${job[4]}` : ''}: ${bad.join('; ')}`); }
    }
  }));
  if (done !== total) unable(`проверено ${done} из ${total}`);
} catch (error) {
  unable(error.stack);
} finally {
  await browser.close();
  for (const server of servers.values()) (await server).close();
}
console.log(`Страниц: ${names.length}, проверено видов: ${done}, измерено надписей: ${measured}, с нарушениями: ${failures}`);
process.exitCode = failures ? 1 : 0;
