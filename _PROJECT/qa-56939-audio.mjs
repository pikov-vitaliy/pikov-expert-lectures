// Проверка записи лекции на странице 56939-lections/EP01 в браузере: кнопки Listen у слайдов,
// плеер всего выпуска листает слайды по длительностям (в чтении и в режиме Present slides),
// ручное листание переводит запись, перемотка, тема, ширина телефона, нет ошибок в консоли.
// Локальная проверка: нужен Google Chrome (AAC); для заглушек – ffmpeg. В CI идёт test-56939-audio.mjs.
//
//   node _PROJECT/qa-56939-audio.mjs                 страница из рабочей копии, записи – короткие тоны (ffmpeg)
//   node _PROJECT/qa-56939-audio.mjs --media <папка> страница из рабочей копии, настоящие файлы ep01-*.m4a из папки
//   node _PROJECT/qa-56939-audio.mjs --url <адрес>   опубликованная страница целиком, записи с сайта
//   --shots <папка>  снимки экрана;  --headed  показать окно браузера
//
// Коды выхода: 0 – все проверки прошли, 1 – есть упавшие, 2 – неверный вызов, 3 – проверить не удалось.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const projectDir = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.join(path.dirname(projectDir), '56939-lections');
const argv = process.argv.slice(2);
const known = new Set(["--media", "--url", "--shots", "--headed"]);
for (let i = 0; i < argv.length; i++) {
  if (!known.has(argv[i])) { console.error('неизвестный параметр ' + argv[i]); process.exit(2); }
  if (argv[i] !== '--headed') { if (i + 1 >= argv.length) { console.error('нет значения у ' + argv[i]); process.exit(2); } i++; }
}
const opt = name => { const i = argv.indexOf('--' + name); return i < 0 ? '' : argv[i + 1]; };
const liveUrl = opt('url'), mediaDir = opt('media');
if (liveUrl && mediaDir) { console.error('--url и --media вместе не задаются'); process.exit(2); }
const shots = path.resolve(opt('shots') || path.join(os.tmpdir(), 'ep01-audio-qa'));
function unable(msg) { console.error('ПРОВЕРИТЬ НЕ УДАЛОСЬ: ' + msg); process.exit(3); }
const playwrightPath = process.env.PLAYWRIGHT_PATH || path.join(projectDir, '.browser-node', 'node_modules', 'playwright');
if (!fs.existsSync(playwrightPath)) unable('нет Playwright в ' + playwrightPath);
const { chromium } = require(playwrightPath);

let fail = 0, checks = 0, scenario = '';
function ok(cond, msg) { checks++; if (!cond) { fail++; console.log(`  FAIL [${scenario}] ${msg}`); } }

/* ---------- данные и заглушки ---------- */
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(siteDir, 'EP01', 'assets', 'episode-data.js'), 'utf8'), sandbox);
const DATA = sandbox.window.EP01_DATA;
if (!DATA || !DATA.audio) unable('в episode-data.js нет записи (пересобрать build-content.py)');
const SCALE = 20; // заглушки короче настоящих записей в 20 раз
const files = {};  // адрес /media/ep01/<имя> -> файл на диске
let dataOverride = null;
function tone(file, seconds, freq) {
  if (fs.existsSync(file)) return file;
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:sample_rate=48000:duration=${seconds.toFixed(3)}`,
    '-ac', '1', '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', file], { encoding: 'utf8' });
  if (r.status !== 0) unable('ffmpeg не сделал заглушку: ' + (r.stderr || r.error));
  return file;
}
if (!liveUrl) {
  const name = src => path.basename(src);
  if (mediaDir) {
    for (const a of [DATA.audio.full, ...DATA.audio.slides]) {
      const f = path.join(mediaDir, name(a.src));
      if (!fs.existsSync(f)) unable('нет файла ' + f);
      files['/media/ep01/' + name(a.src)] = f;
    }
  } else {
    const dir = path.join(os.tmpdir(), 'ep01-audio-qa-stubs'); fs.mkdirSync(dir, { recursive: true });
    const audio = JSON.parse(JSON.stringify(DATA.audio));
    let start = 0;
    audio.slides.forEach((a, i) => {
      a.duration = Math.round(a.duration / SCALE * 1000) / 1000; a.start = Math.round(start * 1000) / 1000; start += a.duration;
      a.src = `../media/ep01/stub-slide-${String(i + 1).padStart(2, '0')}.m4a`;
      files['/media/ep01/' + name(a.src)] = tone(path.join(dir, `slide-${i + 1}-${a.duration}.m4a`), a.duration, 300 + i * 10);
    });
    audio.full.duration = Math.round(start * 1000) / 1000;
    audio.full.src = '../media/ep01/stub-full.m4a';
    // целая запись – те же отрезки подряд, как у настоящей
    const list = path.join(dir, `full-${audio.full.duration}.txt`);
    fs.writeFileSync(list, audio.slides.map((a, i) => `file '${files['/media/ep01/' + name(a.src)].replace(/\\/g, '/')}'`).join('\n'));
    const full = path.join(dir, `full-${audio.full.duration}.m4a`);
    if (!fs.existsSync(full)) {
      const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', full], { encoding: 'utf8' });
      if (r.status !== 0) unable('ffmpeg не склеил заглушку: ' + r.stderr);
    }
    files['/media/ep01/stub-full.m4a'] = full;
    dataOverride = audio;
  }
}

const net = { noAudio: false, broken: false, delay: 0, cutFull: false, cutDone: false };
function serve() {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.m4a': 'audio/mp4' };
  const server = http.createServer((q, r) => {
    const u = decodeURIComponent((q.url || '/').split('?')[0]);
    let file = files[u];
    if (!file && !u.startsWith('/media/')) {
      file = path.join(siteDir, u.endsWith('/') ? u + 'index.html' : u);
      if (!path.resolve(file).startsWith(siteDir)) { r.writeHead(403); return r.end(); }
    }
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end('404'); }
    if (net.broken && u.startsWith('/media/')) { r.writeHead(404); return r.end('404'); }
    // Обрыв после метаданных: первый ответ на целую запись – начало файла и разрыв, дальше 404.
    if (net.cutFull && /full/.test(u)) {
      if (net.cutDone) { r.writeHead(404); return r.end('404'); }
      net.cutDone = true;
      const size = fs.statSync(file).size;
      r.writeHead(200, { 'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': size, 'Cache-Control': 'no-store' });
      const bytes = fs.readFileSync(file);
      let at = 0, moovEnd = 0;   // верхние блоки MP4: размер (4 байта) и тип (4 байта)
      while (at + 8 <= bytes.length) { const len = bytes.readUInt32BE(at); if (len < 8) break; if (bytes.toString('latin1', at + 4, at + 8) === 'moov') moovEnd = at + len; at += len; }
      if (!moovEnd) unable('в записи нет блока moov: ' + file);
      const head = bytes.subarray(0, Math.min(size - 1, moovEnd + 16 * 1024));
      return r.write(head, () => setTimeout(() => r.destroy(), 300));
    }
    if (net.delay && u.startsWith('/media/') && !q.__delayed) { q.__delayed = true; return setTimeout(() => server.emit('request', q, r), net.delay); }
    if ((dataOverride || net.noAudio) && u === '/EP01/assets/episode-data.js') {
      const body = fs.readFileSync(file, 'utf8') + (net.noAudio ? '\ndelete window.EP01_DATA.audio;\n' : `\nwindow.EP01_DATA.audio = ${JSON.stringify(dataOverride)};\n`);
      r.writeHead(200, { 'Content-Type': types['.js'], 'Cache-Control': 'no-store' });
      return r.end(body);
    }
    const size = fs.statSync(file).size;
    const rg = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || '');
    const s = rg ? +rg[1] : 0, e = rg && rg[2] ? Math.min(+rg[2], size - 1) : size - 1;
    const head = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': e - s + 1, 'Cache-Control': 'no-store' };
    if (rg) r.writeHead(206, { ...head, 'Content-Range': `bytes ${s}-${e}/${size}` }); else r.writeHead(200, head);
    fs.createReadStream(file, { start: s, end: e }).pipe(r);
  });
  return new Promise(res => server.listen(0, '127.0.0.1', () => res(server)));
}

/* ---------- сценарии ---------- */
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(page, fn, arg, ms = 15000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await wait(100); }
  return false;
}
const state = () => {
  const a = window.EP01_AUDIO.audio;
  return { src: a.getAttribute('src') || '', t: a.currentTime, paused: a.paused, current: window.EP01_DECK.current(),
    shown: [...document.querySelectorAll('.slide')].filter(s => s.getBoundingClientRect().height > 0 && getComputedStyle(s).display !== 'none').length };
};

// Все проверяемые страницы, в том числе созданные сценарием напрямую, собирают ошибки одинаково.
function watch(page, errors) {
  page.on('pageerror', e => pageErrors.push(scenario + ': ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) pageErrors.push(scenario + ': ' + m.text()); });
  // У ответов с ошибкой – адрес (сообщение консоли его не называет); значок вкладки локально не отдаётся.
  // Сетевые отказы без ответа сервера; прерванные браузером запросы записи (смена источника) – обычное дело.
  page.on('requestfailed', q => { if (!(/\/media\/ep01\/[\w.-]+\.m4a$/.test(new URL(q.url()).pathname) && /ERR_ABORTED/.test(q.failure()?.errorText || ''))) errors.push(`${scenario}: failed ${q.url()} ${q.failure()?.errorText}`); });
  page.on('response', r => { if (r.status() >= 400 && !(server0 && /\/favicon\.ico$/.test(r.url()))) errors.push(`${scenario}: ${r.status()} ${r.url()}`); });
  return page;
}

async function openPage(browser, base, errors, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const page = watch(await context.newPage(), errors);
  await page.goto(base, { waitUntil: 'load' });
  if (!(await until(page, () => window.EP01_AUDIO && window.EP01_DECK))) ok(false, 'плеер не появился');
  return page;
}

let server0 = null;
const pageErrors = [];   // исключения JavaScript и ошибки консоли: ожидаемых среди них не бывает
async function main() {
  let server = null, base = liveUrl;
  if (!liveUrl) { server = server0 = await serve(); base = `http://127.0.0.1:${server.address().port}/EP01/`; }
  fs.mkdirSync(shots, { recursive: true });
  let browser;
  try { browser = await chromium.launch({ channel: 'chrome', headless: !argv.includes('--headed'), args: ['--autoplay-policy=no-user-gesture-required'] }); }
  catch (e) { unable('не запустился Google Chrome: ' + e.message.split('\n')[0]); }
  const errors = [];
  const rate = liveUrl ? 2 : mediaDir ? 8 : 1;   // настоящие записи слушаются быстрее, чтобы сценарий не шёл часами

  // Сервер отдаёт каждую запись частями (Range) и с типом audio/mp4: без этого не работает перемотка.
  scenario = 'server';
  const live = liveUrl ? await (async () => { const c = await browser.newContext(); const p = await c.newPage(); await p.goto(base); const a = await p.evaluate(() => window.EP01_DATA.audio); await c.close(); return a; })() : (dataOverride || DATA.audio);
  for (const a of [live.full, ...live.slides]) {
    const url = new URL(a.src, base).href;
    const r = await fetch(url, { headers: { Range: 'bytes=0-1023' } }).catch(e => ({ status: 0, error: e }));
    const type = r.headers ? r.headers.get('content-type') || '' : '';
    const range = r.headers ? r.headers.get('content-range') || '' : '';
    const body = r.arrayBuffer ? Buffer.from(await r.arrayBuffer()) : Buffer.alloc(0);
    ok(r.status === 206 && /^audio\/mp4/.test(type) && /^bytes 0-1023\/\d+$/.test(range) && body.length === 1024 && body.slice(4, 8).toString() === 'ftyp',
      `${path.basename(a.src)}: ${r.status} ${type} ${range} (${body.length} байт)`);
  }
  console.log(`записей проверено на сервере: ${1 + live.slides.length}`);

  scenario = 'controls';
  let page = await openPage(browser, base, errors);
  await page.evaluate(() => localStorage.setItem('ep01-theme', JSON.stringify({ theme: 'light', until: Date.now() + 3600e3 })));
  await page.reload(); await until(page, () => window.EP01_AUDIO);
  ok(await page.locator('.listen-slide').count() === 29, '29 кнопок Listen');
  ok(await page.locator('#listen-toggle').isVisible(), 'кнопка всего выпуска видна');
  ok(/0:00 \/ \d+:\d\d/.test(await page.locator('#listen-time').textContent()), 'время выпуска показано');
  ok(await page.evaluate(() => window.EP01_AUDIO.audio.getAttribute('src') === null), 'до нажатия запись не загружается');
  const label = await page.locator('.listen-slide').nth(2).textContent();
  ok(/^▶ Listen · \d+:\d\d$/.test(label.trim()), 'подпись кнопки слайда: ' + label);
  await page.screenshot({ path: path.join(shots, 'light-desktop.png') });

  scenario = 'slide-listen';
  for (const n of [3, 17, 29]) {
    await page.locator('.listen-slide').nth(n - 1).click();
    ok(await until(page, n => { const a = window.EP01_AUDIO.audio; return !a.paused && a.currentTime > 0.3 && a.getAttribute('src').includes(`slide-${String(n).padStart(2, '0')}`); }, n), `слайд ${n}: звучит своя запись`);
    const s = await page.evaluate(state);
    ok(s.current === n - 1, `слайд ${n}: текущий слайд колоды ${s.current + 1}`);
    ok(await page.locator('.listen-slide').nth(n - 1).getAttribute('aria-pressed') === 'true', `слайд ${n}: кнопка нажата`);
    await page.locator('.listen-slide').nth(n - 1).click();
    ok(await until(page, () => window.EP01_AUDIO.audio.paused), `слайд ${n}: пауза второй кнопкой`);
  }

  scenario = 'full-follows-slides';
  // Первое нажатие начинает выпуск с выбранного слайда.
  // Границы слайдов – из данных выпуска (audio-timing.json через episode-data.js), не из плеера.
  const starts = live.slides.map(a => Number(a.start));
  await page.evaluate(() => window.EP01_DECK.goTo(3));
  await page.locator('#listen-toggle').click();
  ok(await until(page, () => { const a = window.EP01_AUDIO.audio; return !a.paused && /full/.test(a.getAttribute('src')) && a.readyState >= 3 && a.currentTime > 0.2; }), 'весь выпуск звучит');
  const first = await page.evaluate(state);
  ok(first.t >= starts[3] - 0.1 && first.t < starts[3] + 3, `выпуск начался со слайда 4 (позиция ${first.t}, начало слайда ${starts[3]})`);
  ok(first.current === 3, 'колода осталась на слайде 4');
  ok(await page.locator('#listen-toggle').getAttribute('aria-pressed') === 'true', 'кнопка выпуска нажата, пока он звучит');
  for (const k of [5, 12, 28]) {
    await page.evaluate(([t, r]) => { const a = window.EP01_AUDIO.audio; a.playbackRate = r; a.currentTime = t; }, [starts[k - 1] - 0.6 * rate, rate]);
    if (!(await until(page, k => window.EP01_DECK.current() === k - 1, k))) ok(false, `запись не перешла на слайд ${k} сама: ${JSON.stringify(await page.evaluate(state))}, начало ${starts[k - 1]}`); else ok(true, '');
    ok(await page.evaluate(k => { const r = document.getElementById('slide-' + String(k).padStart(2, '0')).getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }, k), `слайд ${k} на экране`);
  }
  await page.locator('#listen-toggle').click();
  ok(await until(page, () => window.EP01_AUDIO.audio.paused), 'пауза всего выпуска');
  ok(await until(page, () => document.getElementById('listen-toggle').getAttribute('aria-pressed') === 'false'), 'на паузе кнопка выпуска отжата');

  scenario = 'seek';
  const before = await page.evaluate(state);
  await page.evaluate(t => { const s = document.getElementById('listen-seek'); s.value = String(Math.round(t)); s.dispatchEvent(new Event('input', { bubbles: true })); }, starts[19] + 1);
  ok(await until(page, () => window.EP01_DECK.current() === 19), 'перемотка на слайд 20 листает колоду');
  ok(Math.abs((await page.evaluate(() => window.EP01_AUDIO.audio.currentTime)) - (Math.round(starts[19] + 1))) < 1.5, 'запись стоит на перемотанном месте');
  ok(before.src.includes('full'), 'перемотка идёт по целому выпуску');

  // Пауза, ручной переход, продолжение: выпуск продолжается с начала выбранного слайда.
  scenario = 'paused-navigation';
  await page.locator('#next-slide').click();
  ok(await until(page, () => window.EP01_DECK.current() === 20), 'кнопкой – на слайд 21');
  await page.locator('#listen-toggle').click();
  ok(await until(page, t => { const a = window.EP01_AUDIO.audio; return !a.paused && a.currentTime >= t - 0.1 && a.currentTime < t + 4; }, starts[20]), 'после паузы выпуск продолжился со слайда 21');
  // Ползунок в фокусе продолжает следовать за записью.
  await page.evaluate(() => { document.getElementById('listen-seek').focus(); window.EP01_AUDIO.audio.playbackRate = 4; });
  const v0 = Number(await page.locator('#listen-seek').inputValue());
  ok(await until(page, v => Number(document.getElementById('listen-seek').value) >= v + 3, v0), 'ползунок в фокусе движется вместе с записью');
  // Выпуск звучит – сразу Listen у другого слайда, без паузы; потом обратно к выпуску.
  scenario = 'full-to-slide';
  await page.locator('.listen-slide').nth(2).click();
  ok(await until(page, () => { const a = window.EP01_AUDIO.audio; return !a.paused && /slide-03/.test(a.getAttribute('src')) && a.currentTime > 0.1; }), 'звучит запись слайда 3');
  ok(await page.evaluate(() => window.EP01_AUDIO.audio.currentTime) < 3, 'запись слайда 3 – с начала');
  ok(await page.evaluate(() => window.EP01_DECK.current()) === 2, 'колода на слайде 3');
  ok(await page.locator('#listen-toggle').getAttribute('aria-pressed') === 'false' && await page.locator('.listen-slide').nth(2).getAttribute('aria-pressed') === 'true', 'нажата только кнопка слайда 3');
  ok(Number(await page.locator('#listen-seek').inputValue()) === Math.floor(starts[2]), 'шкала выпуска показывает начало слайда 3');
  await page.locator('#listen-toggle').click();
  ok(await until(page, t => { const a = window.EP01_AUDIO.audio; return !a.paused && /full/.test(a.getAttribute('src')) && a.currentTime >= t - 0.1 && a.currentTime < t + 4; }, starts[2]), 'выпуск продолжился со слайда 3');
  ok(await page.locator('.listen-slide').nth(2).getAttribute('aria-pressed') === 'false', 'кнопка слайда 3 отжата');
  await page.locator('#listen-toggle').click();
  ok(await until(page, () => window.EP01_AUDIO.audio.paused), 'пауза');

  scenario = 'presentation';
  await page.locator('#mode-toggle').click();
  await page.evaluate(([t, r]) => { const a = window.EP01_AUDIO.audio; a.playbackRate = r; a.currentTime = t; }, [starts[7] - 0.6 * rate, rate]);
  await page.locator('#listen-toggle').click();
  ok(await until(page, () => window.EP01_DECK.current() === 7), 'Present slides: запись перешла на слайд 8');
  let s = await page.evaluate(state);
  ok(s.shown === 1, `Present slides: виден один слайд (видно ${s.shown})`);
  ok(await page.locator('#slide-08').isVisible(), 'Present slides: виден слайд 8');
  ok(await page.locator('#slide-08 .listen-slide').isVisible(), 'Present slides: кнопка Listen у текущего слайда видна');
  await page.screenshot({ path: path.join(shots, 'light-present.png') });
  await page.keyboard.press('ArrowRight');
  ok(await until(page, ([t, r]) => { const c = window.EP01_AUDIO.audio.currentTime; return c >= t - 0.1 && c < t + 3 * r; }, [starts[8], rate]), 'стрелка вправо перевела запись к началу слайда 9');
  s = await page.evaluate(state);
  ok(s.current === 8 && !s.paused, `после стрелки слайд 9 и звук идёт (слайд ${s.current + 1}, пауза ${s.paused})`);
  await page.locator('#listen-toggle').click();
  await page.keyboard.press('Escape');

  scenario = 'theme';
  const t0 = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  ok(t0 === 'light' || t0 === 'dark', 'тема задана до отрисовки: ' + t0);
  await page.locator('#theme-toggle').click();
  const t1 = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  ok(t1 !== t0, 'переключатель меняет тему');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ep01-theme')));
  ok(saved && saved.theme === t1 && saved.until > Date.now(), 'выбор сохранён со сроком');
  if (t1 !== 'dark') await page.locator('#theme-toggle').click();
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok(bg === 'rgb(15, 22, 32)', 'тёмный фон страницы: ' + bg);
  const contrast = await page.evaluate(() => { const b = document.querySelector('.listen-slide'); const c = getComputedStyle(b); return [c.color, c.backgroundColor]; });
  ok(contrast[0] !== contrast[1], 'кнопка Listen читается в тёмной теме');
  await page.evaluate(() => document.getElementById('slide-05').scrollIntoView());
  await page.screenshot({ path: path.join(shots, 'dark-desktop.png') });
  await page.reload();
  ok(await page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', 'тёмная тема сохраняется после перезагрузки');
  await page.context().close();

  scenario = 'phone';
  for (const theme of ['light', 'dark']) {
    page = await openPage(browser, base, errors, { width: 390, height: 844 });
    await page.evaluate(t => { localStorage.setItem('ep01-theme', JSON.stringify({ theme: t, until: Date.now() + 3600e3 })); }, theme);
    await page.reload(); await until(page, () => window.EP01_AUDIO);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${theme}: нет горизонтальной прокрутки на телефоне`);
    const box = await page.locator('#listen-toggle').boundingBox();
    ok(box && box.x >= 0 && box.x + box.width <= 391, `${theme}: кнопка выпуска помещается`);
    await page.locator('.listen-slide').nth(1).scrollIntoViewIfNeeded();
    ok(await page.locator('.listen-slide').nth(1).isVisible(), `${theme}: кнопка Listen видна на телефоне`);
    await page.evaluate(() => window.EP01_DECK.goTo(6));
    await wait(300);
    const cover = await page.evaluate(() => [document.querySelector('.toolbar').getBoundingClientRect().bottom, document.getElementById('slide-07').getBoundingClientRect().top]);
    ok(cover[1] >= cover[0] - 1, `${theme}: панель не закрывает начало слайда (низ панели ${cover[0]}, верх слайда ${cover[1]})`);
    await page.screenshot({ path: path.join(shots, `${theme}-phone.png`) });
    await page.context().close();
  }

  if (!liveUrl) {
    // Запросы до прихода метаданных: последняя просьба побеждает, перемотка выпуска не попадает в запись слайда.
    scenario = 'before-metadata';
    net.delay = 1500;
    page = await openPage(browser, base, errors);
    await page.evaluate(t => { const s = document.getElementById('listen-seek'); s.value = String(Math.round(t)); s.dispatchEvent(new Event('input', { bubbles: true })); }, starts[10] + 1);
    await page.locator('.listen-slide').nth(3).click();
    ok(await until(page, () => { const a = window.EP01_AUDIO.audio; return !a.paused && a.readyState >= 3 && /slide-04/.test(a.getAttribute('src')) && a.currentTime > 0.2; }, null, 20000), 'слайд 4 звучит после перемотки выпуска');
    ok(await page.evaluate(() => window.EP01_AUDIO.audio.currentTime) < 4, 'запись слайда 4 началась с начала, а не с отложенной позиции выпуска');
    await page.locator('.listen-slide').nth(3).click();
    await page.evaluate(() => { window.__log = []; const a = window.EP01_AUDIO.audio; ['loadedmetadata','seeking','seeked','play','playing','emptied'].forEach(n => a.addEventListener(n, () => window.__log.push(n + '@' + a.currentTime.toFixed(2) + ' rs' + a.readyState))); document.addEventListener('ep01:slidechange', e => window.__log.push('slide' + e.detail.index + e.detail.source)); window.EP01_DECK.goTo(3); });
    await page.locator('#listen-toggle').click();
    await page.locator('#next-slide').click();
    await page.locator('#next-slide').click();
    ok(await until(page, () => { const a = window.EP01_AUDIO.audio; return !a.paused && a.readyState >= 3 && /full/.test(a.getAttribute('src')) && a.currentTime > 0.2; }, null, 20000), 'выпуск звучит после задержки');
    const t6 = await page.evaluate(() => window.EP01_AUDIO.audio.currentTime);
    ok(t6 >= starts[5] - 0.1 && t6 < starts[5] + 4, `два перехода до метаданных: выпуск со слайда 6 (позиция ${t6}, начало ${starts[5]}) ${JSON.stringify(await page.evaluate(() => window.__log || []))}`);
    ok(await page.evaluate(() => window.EP01_DECK.current()) === 5, 'колода на слайде 6');
    await page.context().close();
    // Перемотка внутрь слайда до метаданных, затем запуск выпуска: звучит с выбранного места.
    page = await openPage(browser, base, errors);
    const inside = Math.round(starts[10] + (starts[11] - starts[10]) / 2);
    await page.evaluate(t => { const s = document.getElementById('listen-seek'); s.value = String(t); s.dispatchEvent(new Event('input', { bubbles: true })); }, inside);
    await page.locator('#listen-toggle').click();
    ok(await until(page, () => { const a = window.EP01_AUDIO.audio; return !a.paused && a.readyState >= 3 && a.currentTime > 0.2; }, null, 20000), 'выпуск звучит после перемотки до метаданных');
    const tIn = await page.evaluate(() => window.EP01_AUDIO.audio.currentTime);
    ok(tIn >= inside - 0.1 && tIn < inside + 3, `выпуск начался с места перемотки (позиция ${tIn}, ожидалось ${inside})`);
    ok(await page.evaluate(() => window.EP01_DECK.current()) === 10, 'колода на слайде 11');
    await page.context().close();
    net.delay = 0;

    // Открытая страница сама меняет тему в 20:00, если вручную её не выбирали.
    scenario = 'theme-boundary';
    {
      const c = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      await c.clock.install({ time: new Date(2030, 0, 10, 19, 59, 50) });
      const p = await c.newPage();
      watch(p, errors);
      await p.goto(base); await until(p, () => window.EP01_DECK);
      ok(await p.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'light', 'в 19:59 светлая');
      await p.clock.fastForward('00:30');
      ok(await until(p, () => document.documentElement.getAttribute('data-theme') === 'dark'), 'в 20:00 тёмная без перезагрузки');
      await p.clock.fastForward('11:00:00');
      ok(await until(p, () => document.documentElement.getAttribute('data-theme') === 'light'), 'в 07:00 снова светлая');
      await p.locator('#theme-toggle').click();
      ok(await p.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', 'днём ручной выбор – тёмная');
      const until20 = await p.evaluate(() => JSON.parse(localStorage.getItem('ep01-theme')).until);
      ok(until20 === new Date(2030, 0, 11, 20, 0, 0).getTime(), 'срок ручного выбора – ближайшие 20:00');
      await p.clock.fastForward('02:00:00');
      ok(await p.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', 'ручной выбор держится до 20:00');
      await p.clock.fastForward('11:00:00');   // 20:00 – уже ночь, тёмная по времени суток
      ok(await p.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', 'в 20:00 тёмная');
      await p.clock.fastForward('11:30:00');   // 07:30 следующего дня: ручной выбор истёк, страница открыта
      ok(await until(p, () => document.documentElement.getAttribute('data-theme') === 'light'), 'на открытой странице ручной выбор истёк – утром светлая');
      await p.clock.setFixedTime(new Date(2030, 0, 12, 12, 0, 0));
      await p.reload(); await until(p, () => window.EP01_DECK);
      ok(await p.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'light', 'после срока – снова по времени суток (днём светлая)');
      await c.close();
    }

    // Недоступная запись: понятное сообщение, кнопки возвращаются в исходное состояние.
    scenario = 'broken-recording';
    net.broken = true;
    page = await openPage(browser, base, errors);
    await page.locator('.listen-slide').nth(1).click();
    ok(await until(page, () => /could not be loaded/.test(document.getElementById('listen-status').textContent)), 'сообщение о недоступной записи: ' + JSON.stringify(await page.evaluate(() => [document.getElementById('listen-status').textContent, window.EP01_AUDIO.audio.paused, window.EP01_AUDIO.audio.error && window.EP01_AUDIO.audio.error.code, window.EP01_AUDIO.audio.getAttribute('src')])));
    ok(await page.locator('.listen-slide').nth(1).getAttribute('aria-pressed') === 'false', 'кнопка не осталась нажатой');
    // Целая запись недоступна: перемотка, затем связь вернулась – выпуск звучит с выбранного места.
    await page.locator('#listen-toggle').click();
    ok(await until(page, () => /could not be loaded/.test(document.getElementById('listen-status').textContent) && /full/.test(window.EP01_AUDIO.audio.getAttribute('src'))), 'сообщение о недоступном выпуске');
    const wanted = Math.round(starts[14] + 1);
    await page.evaluate(t => { const s = document.getElementById('listen-seek'); s.value = String(t); s.dispatchEvent(new Event('input', { bubbles: true })); }, wanted);
    net.broken = false;
    await page.locator('#listen-toggle').click();
    ok(await until(page, () => { const a = window.EP01_AUDIO.audio; return !a.paused && a.readyState >= 3 && a.currentTime > 0.2; }, null, 20000), 'после восстановления выпуск звучит');
    const tRetry = await page.evaluate(() => window.EP01_AUDIO.audio.currentTime);
    ok(tRetry >= wanted - 0.1 && tRetry < wanted + 3, `повтор после ошибки – с выбранного места (позиция ${tRetry}, ожидалось ${wanted})`);
    ok(await page.evaluate(() => document.getElementById('listen-status').textContent) === '', 'сообщение об ошибке убрано');
    await page.context().close();
    // Обрыв уже после метаданных: перемотка запоминается и после восстановления звучит с выбранного места.
    net.cutFull = true; net.cutDone = false;
    page = await openPage(browser, base, errors);
    await page.locator('#listen-toggle').click();
    ok(await until(page, () => { const a = window.EP01_AUDIO.audio; return !!a.error && a.readyState >= 1; }, null, 20000), 'ошибка после получения метаданных: ' + JSON.stringify(await page.evaluate(() => { const a = window.EP01_AUDIO.audio; return [a.readyState, a.error && a.error.code]; })));
    const wanted2 = Math.round(starts[17] + 1);
    await page.evaluate(t => { const s = document.getElementById('listen-seek'); s.value = String(t); s.dispatchEvent(new Event('input', { bubbles: true })); }, wanted2);
    net.cutFull = false;
    await page.locator('#listen-toggle').click();
    ok(await until(page, () => { const a = window.EP01_AUDIO.audio; return !a.paused && !a.error && a.readyState >= 3 && a.currentTime > 0.2; }, null, 20000), 'после обрыва выпуск звучит');
    const tCut = await page.evaluate(() => window.EP01_AUDIO.audio.currentTime);
    ok(tCut >= wanted2 - 0.1 && tCut < wanted2 + 3, `после обрыва – с выбранного места (позиция ${tCut}, ожидалось ${wanted2})`);
    ok(await page.locator('#listen-toggle').getAttribute('aria-pressed') === 'true', 'после восстановления кнопка выпуска нажата');
    // Обрыв посреди звучания, повтор без перемотки: продолжение с того же места.
    const playedTo = await page.evaluate(() => window.EP01_AUDIO.audio.currentTime);
    await page.evaluate(() => { const a = window.EP01_AUDIO.audio; a.dispatchEvent(new Event('error')); });
    ok(await until(page, () => window.EP01_AUDIO.audio.paused), 'после сбоя воспроизведение остановлено');
    ok(await until(page, () => document.getElementById('listen-toggle').getAttribute('aria-pressed') === 'false'), 'после сбоя кнопка выпуска отжата');
    await page.evaluate(() => { window.EP01_AUDIO.audio.currentTime = 0; });   // браузер мог сбросить позицию при сбое
    await page.locator('#listen-toggle').click();
    ok(await until(page, t => { const a = window.EP01_AUDIO.audio; return !a.paused && a.readyState >= 3 && a.currentTime >= t - 0.5 && a.currentTime < t + 4; }, playedTo, 20000), `повтор без перемотки – с места сбоя (около ${playedTo})`);
    await page.context().close();
    // ответы 404 здесь вызваны нарочно и в итог «ошибок в консоли» не идут
    // отказы сервера здесь вызваны нарочно: из итога убираются только ответы 404 на записи /media/ep01/
    for (let i = errors.length - 1; i >= 0; i--) if (/^broken-recording: (404|failed) http:\/\/127\.0\.0\.1:\d+\/media\/ep01\/[\w.-]+\.m4a( net::ERR_[A-Z_]+)?$/.test(errors[i])) errors.splice(i, 1);
    // Страница без записи (например, до загрузки файлов): плеера нет, остальное работает.
    scenario = 'no-recording';
    net.noAudio = true;
    const c = await browser.newContext(); const p = await c.newPage();
    watch(p, errors);
    await p.goto(base); await until(p, () => window.EP01_DECK);
    ok(await p.locator('.listen-slide').count() === 0 && await p.locator('#listen-toggle').count() === 0, 'без записи кнопок Listen нет');
    ok(await p.locator('#theme-toggle').count() === 1, 'переключатель темы есть и без записи');
    ok(await p.locator('.slide').count() === 29, 'слайды на месте');
    await c.close();
    net.noAudio = false;
  }

  scenario = 'console';
  ok(errors.length === 0, 'ответов с ошибкой нет: ' + errors.slice(0, 5).join(' | '));
  ok(pageErrors.length === 0, 'исключений и ошибок в консоли нет: ' + pageErrors.slice(0, 5).join(' | '));
  await browser.close();
  if (server) server.close();
  console.log(`проверок ${checks}, упало ${fail}; снимки: ${shots}`);
  if (checks === 0) unable('ни одной проверки не выполнено');
  process.exit(fail ? 1 : 0);
}
main().catch(e => unable(e.stack || e.message));
