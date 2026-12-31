// Проверка плеера 56939-lections/EP01/index.html в двух окнах: страница-пульт и окно показа.
// Локальная проверка: нужен ffmpeg (короткое видео-заглушка в WebM, его играет сборка headless-shell). В CI не запускается.
//   node _PROJECT/qa-ep01-video.mjs            страница из рабочей копии, лекция сжата в 30 раз
//   node _PROJECT/qa-ep01-video.mjs --page X   другая страница: так проверяется сама проверка на испорченной копии
// Коды выхода: 0 – все проверки прошли, 1 – есть упавшие, 2 – неверный вызов, 3 – проверить не удалось.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), site = path.join(path.dirname(here), '56939-lections');
const args = process.argv.slice(2);
if (args.length && !(args.length === 2 && args[0] === '--page')) { console.error('параметры: [--page файл]'); process.exit(2); }
const unable = m => { console.error('ПРОВЕРИТЬ НЕ УДАЛОСЬ: ' + m); process.exit(3); };
const pw = process.env.PLAYWRIGHT_PATH || path.join(here, '.browser-node', 'node_modules', 'playwright');
if (!fs.existsSync(pw)) unable('нет Playwright в ' + pw);
const { chromium } = createRequire(import.meta.url)(pw);

const DATA = /(id="vdata">)([\s\S]*?)(<\/script>)/, SCALE = 30;
let html = fs.readFileSync(args[1] || path.join(site, 'EP01', 'index.html'), 'utf8');
if (!DATA.test(html)) unable('в странице нет данных vdata');
const data = JSON.parse(DATA.exec(html)[2]), lecture = data.lectures[0];
lecture.dur /= SCALE; for (const s of lecture.slides) s.t /= SCALE;
lecture.url = '../media/ep01/stub.webm';
html = html.replace(DATA, (_, a, b, c) => a + JSON.stringify(data).replace(/</g, '\\u003c') + c);
const stub = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ep01-qa-')), 'stub.webm');
const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10', '-f', 'lavfi', '-i', 'sine=frequency=330', '-t', String(lecture.dur),
  '-c:v', 'libvpx', '-g', '5', '-deadline', 'realtime', '-c:a', 'libopus', '-b:a', '24k', stub], { encoding: 'utf8' });
if (made.status !== 0) unable('ffmpeg: ' + (made.error ? made.error.message : made.stderr));

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webm': 'video/webm' };
let broken = false;
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/EP01/') { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return r.end(html); }
  const video = u === '/media/ep01/stub.webm', file = video ? stub : path.join(site, u);
  if (video && broken || !file.startsWith(video ? stub : site) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { r.writeHead(404); return r.end(); }
  const size = fs.statSync(file).size, m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || '');
  const a = m ? +m[1] : 0, z = m && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  r.writeHead(m ? 206 : 200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Length': z - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${z}/${size}` } : {}) });
  fs.createReadStream(file, { start: a, end: z }).pipe(r);
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}/EP01/`;

let passed = 0; const failed = [];
const ok = (good, text) => { if (good) passed++; else { failed.push(text); console.log('  FAIL ' + text); } };
async function until(f, text, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) { if (await f()) { passed++; return true; } if (Date.now() > end) { failed.push(text); console.log('  FAIL ' + text); return false; } await new Promise(x => setTimeout(x, 80)); }
}
const text = (p, id) => p.locator('#' + id).textContent();
const state = (p, id) => p.locator('#' + id).evaluate(v => ({ t: v.currentTime, paused: v.paused, ready: !v.seeking && v.readyState >= 2, src: v.getAttribute('src') || '', muted: v.muted }));
const slideOf = async p => +/Slide (\d+)/.exec(await text(p, 'pos'))[1];

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const errors = [];
const page = await context.newPage();
context.on('page', p => p.on('pageerror', e => errors.push(String(e))));
page.on('pageerror', e => errors.push(String(e)));
page.on('response', r => { if (r.status() >= 400 && !broken) errors.push(r.status() + ' ' + r.url()); });
try {
  await page.goto(url);
  ok(await page.locator('#chap li[data-k]').count() === lecture.slides.length, 'в списке все слайды');
  ok(await slideOf(page) === 1 && await text(page, 'pp') === 'Play', 'начало: слайд 1, Play');
  // пуск и ход времени
  await page.click('#pp');
  await until(async () => (await state(page, 'v')).t > 0.4, 'видео идёт после Play');
  ok(await text(page, 'pp') === 'Pause', 'кнопка сменилась на Pause');
  await until(async () => await slideOf(page) >= 2, 'слайд меняется по ходу видео');
  await page.keyboard.press('Space');
  await until(async () => (await state(page, 'v')).paused, 'пробел ставит паузу');
  // переходы
  const from = await slideOf(page);
  await page.keyboard.press('ArrowRight');
  await until(async () => await slideOf(page) === from + 1, 'стрелка вправо – следующий слайд');
  for (const n of [28, 29, 37, 5]) {
    await page.locator(`#chap li[data-k="${n - 1}"] button`).click();
    await until(async () => await slideOf(page) === n && Math.abs((await state(page, 'v')).t - lecture.slides[n - 1].t) < 0.35, `список ведёт на слайд ${n}`);
    ok(await text(page, 'nowh') === lecture.slides[n - 1].title, `заголовок слайда ${n}`);
    ok((await page.locator('#say p').allTextContents()).join('|') === lecture.slides[n - 1].say.join('|'), `текст слайда ${n}`);
  }
  // место после перезагрузки и ссылка на слайд
  await page.reload();
  await until(async () => await slideOf(page) === 5, 'после перезагрузки – тот же слайд');
  await page.evaluate(() => { location.hash = 'slide-12'; });
  await until(async () => await slideOf(page) === 12, 'адрес #slide-12 открывает слайд 12');
  await page.locator('#chap li[data-k="19"] button').click();
  await until(async () => await slideOf(page) === 20, 'переход после ссылки на слайд');
  await page.reload();
  await until(async () => await slideOf(page) === 20, 'после ссылки и перехода перезагрузка возвращает на слайд 20, а не 12');
  // полоса времени
  const middle = Math.floor(lecture.dur / 2);
  await page.locator('#seek').evaluate((e, x) => { e.value = String(x); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, middle);
  await until(async () => Math.abs((await state(page, 'v')).t - middle) < 0.35, 'полоса времени перематывает видео');
  // текст слайда прокручивается своими клавишами
  const kept = await slideOf(page);
  await page.focus('#say');
  const place = (await state(page, 'v')).t;
  for (const key of ['PageDown', 'PageUp', 'Space']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(200);
    const now = await state(page, 'v');
    ok(await slideOf(page) === kept && now.paused && now.t === place, `${key} в тексте не меняет слайд, место и паузу`);
  }
  // запрет всплывающих окон
  await page.evaluate(() => { window.__open = window.open; window.open = () => null; document.activeElement.blur(); });
  await page.click('#pop');
  await until(async () => /blocked the new window/.test(await text(page, 'pophelp')) && !await page.evaluate(() => document.body.classList.contains('console')), 'запрет всплывающих окон – понятное сообщение');
  await page.evaluate(() => { window.open = window.__open; });
  await page.locator('#chap li[data-k="11"] button').click();
  await until(async () => await slideOf(page) === 12, 'снова слайд 12');
  // окно показа: звук и видео только там, здесь пульт
  const [screen] = await Promise.all([context.waitForEvent('page'), page.click('#pop')]);
  await until(async () => await page.evaluate(() => document.body.classList.contains('console')), 'страница стала пультом');
  await until(async () => (await state(screen, 'sv')).src !== '', 'в окне показа есть видео');
  ok((await state(page, 'v')).paused, 'на странице видео стоит');
  await page.click('#pp');
  await until(async () => !(await state(screen, 'sv')).paused && (await state(screen, 'sv')).t > lecture.slides[11].t, 'Play с пульта запускает окно показа');
  ok((await state(page, 'v')).paused, 'звук только в окне показа');
  await page.locator('#chap li[data-k="19"] button').click();
  await until(async () => await slideOf(page) === 20 && Math.abs((await state(screen, 'sv')).t - lecture.slides[19].t) < 1, 'список с пульта ведёт окно показа');
  const back = async (win, playing) => { // место и ход видео переживают закрытие окна
    const before = await state(win, 'sv'), since = Date.now(), how = playing ? 'на ходу' : 'на паузе';
    ok(before.paused === !playing, `перед закрытием окно ${how}`);
    await win.close();
    await until(async () => !await page.evaluate(() => document.body.classList.contains('console')), `окно закрыто ${how} – видео вернулось`);
    await until(async () => { const v = await state(page, 'v'), late = v.t - before.t; return v.src !== '' && v.ready && v.paused === !playing && late > -0.8 && late < (playing ? (Date.now() - since) / 1000 : 0) + 0.8; }, `видео вернулось ${how} на то же место`);
    const at = (await state(page, 'v')).t;
    if (playing) await until(async () => (await state(page, 'v')).t > at + 0.3, 'после возврата видео идёт');
    else { await page.waitForTimeout(400); ok((await state(page, 'v')).t === at, 'после возврата видео стоит на месте'); }
  };
  await back(screen, true);
  await page.click('#pp');
  await until(async () => (await state(page, 'v')).paused, 'пауза после возврата');
  const [second] = await Promise.all([context.waitForEvent('page'), page.click('#pop')]);
  await until(async () => { const s = await state(second, 'sv'); return s.src !== '' && s.t > 0; }, 'окно открывается второй раз на том же месте');
  await back(second, false);
  // браузер ставит паузу сам, пока окно закрывается: это не выбор зрителя, лекция идёт дальше
  const [third] = await Promise.all([context.waitForEvent('page'), page.click('#pop')]);
  await until(async () => (await state(third, 'sv')).src !== '', 'окно открывается третий раз');
  await page.click('#pp');
  await until(async () => !(await state(third, 'sv')).paused && await text(page, 'pp') === 'Pause', 'видео идёт в окне');
  await third.evaluate(() => { document.getElementById('sv').pause(); setTimeout(() => window.close(), 50); });
  await until(async () => !await page.evaluate(() => document.body.classList.contains('console')) && !(await state(page, 'v')).paused, 'пауза от самого браузера при закрытии не останавливает лекцию');
  // другая вкладка просит замолчать: просьба, отправленная до пуска этого видео, опоздала
  const ask = at => screenless.evaluate(x => { const c = new BroadcastChannel('lecture-solo'); c.postMessage({ id: 'other', at: x === null ? undefined : Date.now() + x }); setTimeout(() => c.close(), 100); }, at);
  const screenless = await context.newPage();
  await screenless.goto(url + 'sources.html');
  await ask(-60000);
  await page.waitForTimeout(400);
  ok(!(await state(page, 'v')).paused, 'запоздалая просьба не останавливает видео');
  await ask(0);
  await until(async () => (await state(page, 'v')).paused, 'видео в другой вкладке останавливает это');
  await page.click('#pp');
  await until(async () => !(await state(page, 'v')).paused, 'и его можно пустить снова');
  await ask(null);
  await until(async () => (await state(page, 'v')).paused, 'страница, открытая до обновления, тоже останавливает');
  // две вкладки пущены почти вместе: замолкает ровно одна
  const twin = await context.newPage();
  await twin.goto(page.url().split('#')[0]);
  await twin.waitForFunction(() => document.getElementById('v').readyState >= 1);
  for (const one of [page, twin]) await one.evaluate(() => { window.started = 0; document.getElementById('v').addEventListener('play', () => { window.started++; }); });
  await Promise.all([page.evaluate(() => document.getElementById('pp').click()), twin.evaluate(() => document.getElementById('pp').click())]);
  await until(async () => await page.evaluate(() => window.started) > 0 && await twin.evaluate(() => window.started) > 0, 'пущены обе вкладки');
  await until(async () => (await state(page, 'v')).paused !== (await state(twin, 'v')).paused, 'из двух вкладок, пущенных разом, играет одна');
  await page.waitForTimeout(500);
  ok((await state(page, 'v')).paused !== (await state(twin, 'v')).paused, 'и через полсекунды играет одна');
  // остановленную вкладку сразу пускают кнопкой браузера, мимо пульта: замолкает другая
  const quiet = (await state(page, 'v')).paused ? page : twin, loud = quiet === page ? twin : page;
  await quiet.evaluate(() => document.getElementById('pp').click());
  await until(async () => (await state(loud, 'v')).paused, 'пульт остановленной вкладки забирает звук');
  await loud.evaluate(() => document.getElementById('v').play());
  await until(async () => (await state(quiet, 'v')).paused && !(await state(loud, 'v')).paused, 'кнопка браузера сразу после этого тоже');
  await twin.close();
  await screenless.close();
  // конец и обрыв связи
  if (await text(page, 'pp') === 'Pause') await page.click('#pp');
  await page.locator('#chap li[data-k="36"] button').click();
  await page.click('#pp');
  await until(async () => await text(page, 'pp') === 'Start over', 'в конце предлагается начать сначала', 15000);
  broken = true; // новый контекст: иначе браузер возьмёт видео из своей памяти
  const fresh = await (await browser.newContext()).newPage();
  await fresh.goto(url);
  await until(async () => /did not load/.test(await text(fresh, 'status')) && await text(fresh, 'pp') === 'Try again', 'без видео – понятное сообщение');
  broken = false;
  await fresh.click('#pp');
  await until(async () => (await state(fresh, 'v')).t > 0.2, 'после «Try again» видео идёт');
  // слайды: показ идёт по всем слайдам подряд
  const deck = await context.newPage();
  await deck.goto(url + 'slides.html');
  await deck.evaluate(() => { document.documentElement.requestFullscreen = () => Promise.reject(new Error('no')); });
  await deck.click('#present');
  const shown = [];
  for (let n = 1; n <= lecture.slides.length; n++) {
    shown.push(await deck.evaluate(() => [...document.querySelectorAll('.sl')].filter(e => e.getBoundingClientRect().height > 100).map(e => +e.id.slice(6)).join('+')));
    if (n < lecture.slides.length) await deck.keyboard.press('ArrowRight');
  }
  ok(shown.join() === lecture.slides.map(s => String(s.n)).join(), 'показ слайдов идёт по порядку: ' + shown.join());
  ok(errors.length === 0, 'ошибок страницы нет: ' + errors.join('; '));
} catch (e) { failed.push('сценарий прерван: ' + e.message); console.log('  FAIL ' + e.message); }
await browser.close(); server.close(); fs.rmSync(path.dirname(stub), { recursive: true });
console.log(`проверок ${passed + failed.length}, упало ${failed.length}`);
process.exit(failed.length ? 1 : 0);
