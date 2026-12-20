// Проверка плеера reverse/materials/video.html в двух окнах: страница-пульт и окно показа.
// Локальная проверка: нужны ffmpeg (короткие видео-заглушки) и установленный Google Chrome.
// В CI не запускается: там нет ни ffmpeg, ни браузера с H.264; в CI идёт test-reverse-video.mjs.
//
//   node _PROJECT/qa-reverse-video.mjs                  все сценарии на заглушках
//   node _PROJECT/qa-reverse-video.mjs --only имя,имя   часть сценариев
//   node _PROJECT/qa-reverse-video.mjs --url <адрес>    те же сценарии на опубликованной странице
//   node _PROJECT/qa-reverse-video.mjs --real <сайт>    локальная страница, а видео настоящие: /media/*.mp4 берутся с сайта
//   --page <файл>   взять другую страницу как есть (без подстановки исходников плеера)
//   --shots <папка> куда класть снимки экрана
//   --headed        показать окна браузера
//   --bail          остановиться на первом упавшем сценарии
//   --serve         только поднять локальную страницу с заглушками и ждать (посмотреть глазами)
//
// Коды выхода: 0 – все проверки прошли, 1 – есть упавшие, 2 – неверный вызов, 3 – проверить не удалось.
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const projectDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.dirname(projectDir);
const argv = process.argv.slice(2);
function opt(name, fallback) {
  const i = argv.indexOf('--' + name);
  if (i < 0) return fallback;
  if (i + 1 >= argv.length) { console.error('нет значения у --' + name); process.exit(2); }
  return argv[i + 1];
}
const known = new Set(['--only', '--url', '--real', '--page', '--shots', '--headed', '--serve', '--bail']);
for (let i = 0; i < argv.length; i++) {
  if (!known.has(argv[i])) { console.error('неизвестный параметр ' + argv[i]); process.exit(2); }
  if (!['--headed', '--serve', '--bail'].includes(argv[i])) i++;
}
const liveUrl = opt('url', '');
const realSite = opt('real', '').replace(/\/+$/, '');
if (liveUrl && realSite) { console.error('--url и --real вместе не задаются'); process.exit(2); }
const slowNet = !!(liveUrl || realSite); // видео идёт по сети: ждать дольше
const pagePath = path.resolve(opt('page', path.join(rootDir, 'reverse', 'materials', 'video.html')));
const shots = path.resolve(opt('shots', path.join(os.tmpdir(), 'reverse-video-qa', 'shots')));
const only = opt('only', '').split(',').filter(Boolean);
const headed = argv.includes('--headed');
const SCALE = 30; // заглушки короче настоящих лекций в 30 раз, границы слайдов сжаты так же

function unable(msg) { console.error('ПРОВЕРИТЬ НЕ УДАЛОСЬ: ' + msg); process.exit(3); }
const playwrightPath = process.env.PLAYWRIGHT_PATH || path.join(projectDir, '.browser-node', 'node_modules', 'playwright');
if (!fs.existsSync(playwrightPath)) unable('нет Playwright в ' + playwrightPath);
const { chromium } = require(playwrightPath);

/* ---------- страница и заглушки ---------- */
const DATA_RE = /(<script type="application\/json" id="vdata">)([\s\S]*?)(<\/script>)/;
function pack(o) {
  return JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}
function buildLocalPage() {
  if (!fs.existsSync(pagePath)) unable('нет страницы ' + pagePath);
  let html = fs.readFileSync(pagePath, 'utf8');
  const m = DATA_RE.exec(html);
  if (!m) unable('в странице нет блока данных vdata');
  const data = JSON.parse(m[2]);
  if (!realSite) {
    for (const l of data.lectures) {
      l.dur = Math.round(l.dur / SCALE * 100) / 100;
      l.url = '../media/stub-' + l.id + '.mp4';
      for (const s of l.slides) s.t = Math.round(s.t / SCALE * 100) / 100;
    }
    html = html.replace(DATA_RE, (_, a, __, c) => a + pack(data) + c);
  }
  if (!argv.includes('--page')) {
    // Проверяется исходник плеера, а не его встроенная копия: равенство копии сверяет test-reverse-video.mjs.
    const js = path.join(rootDir, 'reverse', '_build', 'video-player.js');
    const css = path.join(rootDir, 'reverse', '_build', 'video-player.css');
    const swap = (re, file) => {
      if (!fs.existsSync(file)) unable('нет исходника ' + file);
      if (!re.test(html)) unable('в странице нет блока для ' + path.basename(file));
      html = html.replace(re, (_, a, __, c) => a + fs.readFileSync(file, 'utf8') + c);
    };
    swap(/(<script id="vjs">)([\s\S]*?)(<\/script>)/, js);
    swap(/(<style id="vcss">)([\s\S]*?)(<\/style>)/, css);
  }
  return { html, data };
}
function ensureStub(l, dir) {
  const file = path.join(dir, `stub-${l.id}-${l.dur}.mp4`);
  if (fs.existsSync(file) && fs.statSync(file).size > 10000) return file;
  const src = l.id === 1 ? 'testsrc=size=640x360:rate=10' : 'testsrc=size=640x360:rate=10,hue=h=120';
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', src, '-f', 'lavfi', '-i', 'sine=frequency=' + (330 * l.id) + ':sample_rate=22050',
    '-t', String(l.dur), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-g', '10', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '32k', '-movflags', '+faststart', file + '.tmp.mp4'], { encoding: 'utf8' });
  if (r.error || r.status !== 0) unable('ffmpeg не собрал заглушку: ' + (r.error ? r.error.message : r.stderr));
  fs.renameSync(file + '.tmp.mp4', file);
  return file;
}
// В «медленном» режиме сервер отдаёт только начало файла (заголовок видео), а остальное придерживает,
// пока режим не выключат: так проверяется буферизация без случайных задержек.
const net = { slow: false, broken: false, held: new Set() };
function release() { net.slow = false; for (const go of [...net.held]) go(); net.held.clear(); }
const site = { html: '' };
function serve(stubs) {
  const HEAD = 70000; // заголовок заглушки (около 60 КБ) и первая секунда видео
  const server = http.createServer((q, r) => {
    const u = decodeURIComponent((q.url || '/').split('?')[0]);
    if (u === '/materials/video.html') {
      r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'max-age=0' });
      return r.end(site.html);
    }
    if (realSite && /^\/media\/[\w.-]+\.mp4$/.test(u)) {
      // настоящее видео: запрос с тем же Range уходит на сайт, ответ передаётся как есть
      const up = https.get(realSite + u, { headers: q.headers.range ? { range: q.headers.range } : {} }, a => {
        const h = { 'Cache-Control': 'no-store' };
        for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges']) if (a.headers[k]) h[k] = a.headers[k];
        r.writeHead(a.statusCode, h);
        a.pipe(r);
      });
      up.on('error', () => { if (!r.headersSent) r.writeHead(502); r.end(); });
      r.on('close', () => up.destroy());
      return;
    }
    let file = stubs[u];
    if (!file && u === '/assets/mark.svg') file = path.join(rootDir, 'reverse', 'assets', 'mark.svg');
    if (!file || !fs.existsSync(file) || (net.broken && file.endsWith('.mp4'))) { r.writeHead(404); return r.end('404'); }
    const size = fs.statSync(file).size, video = file.endsWith('.mp4'), type = video ? 'video/mp4' : 'image/svg+xml';
    const rg = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || '');
    const s = rg ? +rg[1] : 0, e = rg && rg[2] ? Math.min(+rg[2], size - 1) : size - 1;
    const head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': e - s + 1, 'Cache-Control': 'no-store' };
    if (rg) r.writeHead(206, { ...head, 'Content-Range': `bytes ${s}-${e}/${size}` }); else r.writeHead(200, head);
    const send = (a, b, end) => fs.createReadStream(file, { start: a, end: b }).pipe(r, { end });
    if (!video || !net.slow) return send(s, e, true);
    const cut = Math.min(e, HEAD - 1);
    let from = s;
    const rest = () => { if (!r.destroyed) send(from, e, true); };
    if (s <= cut) {
      from = cut + 1;
      if (from > e) return send(s, e, true);
      const buf = Buffer.alloc(cut - s + 1), fd = fs.openSync(file, 'r');
      fs.readSync(fd, buf, 0, buf.length, s); fs.closeSync(fd);
      r.write(buf);
    }
    net.held.add(rest);
    r.on('close', () => net.held.delete(rest));
  });
  return new Promise(res => server.listen(0, '127.0.0.1', () => res(server)));
}

/* ---------- счёт проверок ---------- */
let pass = 0, fail = 0, current = '';
const failed = [];
function ok(cond, msg) {
  if (cond) { pass++; return true; }
  fail++; failed.push(current + ': ' + msg); console.log('  FAIL ' + msg); return false;
}
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg} (получено ${Math.round(a * 100) / 100}, ждали ${Math.round(b * 100) / 100} ± ${tol})`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 100) {
  const end = Date.now() + ms * (slowNet ? 4 : 1);
  for (;;) {
    let v; try { v = await fn(); } catch { v = false; }
    if (v) return v;
    if (Date.now() > end) return false;
    await sleep(step);
  }
}
function secs(label) { // «1:02:03» или «2:03» -> секунды
  const p = String(label).trim().split(':').map(Number);
  if (p.some(x => !Number.isFinite(x))) return NaN;
  return p.reduce((a, x) => a * 60 + x, 0);
}

/* ---------- чтение состояния окон ---------- */
const vids = p => p.evaluate(() => [...document.querySelectorAll('video')].map(v => ({
  id: v.id, src: v.currentSrc, attr: v.getAttribute('src') || '', paused: v.paused, ended: v.ended, muted: v.muted, volume: v.volume,
  t: v.currentTime, rs: v.readyState, controls: v.controls, seeking: v.seeking,
  visible: v.getClientRects().length > 0 && getComputedStyle(v).visibility !== 'hidden' })));
const sounding = v => !!v.attr && !v.paused && !v.ended && !v.muted && v.volume > 0;
async function audible(pages) {
  let n = 0;
  for (const p of pages) if (p && !p.isClosed()) for (const v of await vids(p)) if (sounding(v)) n++;
  return n;
}
const ui = p => p.evaluate(() => {
  const g = i => { const e = document.getElementById(i); return e ? e.textContent.trim() : null; };
  const pressed = document.querySelector('.choices button[aria-pressed="true"]');
  return { tm: g('tm'), pp: g('pp'), pos: g('pos'), title: g('nowh'), status: g('status'), pop: g('pop'),
    console: document.body.classList.contains('console'), mode: pressed ? pressed.dataset.mode : null,
    chapters: document.querySelectorAll('#chap li[data-k]').length, say: document.querySelectorAll('#say p').length,
    text: [...document.querySelectorAll('#say p')].map(e => e.textContent), next: g('next'),
    tag: (document.querySelector('.frame .tag') || {}).textContent || '' };
});
const sv = async pop => (await vids(pop)).find(v => v.id === 'sv');
const pv = async page => (await vids(page)).find(v => v.id === 'v');
const now = async p => secs((await ui(p)).tm.split('/')[0]);
const total = async p => secs((await ui(p)).tm.split('/')[1]);

/* ---------- сценарии ---------- */
const scenarios = [];
const SKIP = Symbol('пропуск'); // сценарий в этом режиме не выполняется; успехом это не считается
const scenario = (name, fn) => scenarios.push({ name, fn });
let base = '', D = null, browser = null;
const errors = [];
function watch(p) {
  p.on('pageerror', e => errors.push(current + ': ' + e.message));
  p.on('console', m => {
    if (m.type() !== 'error' || /mc\.yandex|Content Security|favicon|ERR_ABORTED|net::ERR/.test(m.text())) return;
    if (current === 'media-error' && /Failed to load resource/.test(m.text())) return; // в этом сценарии видео недоступно намеренно
    errors.push(current + ': ' + m.text());
  });
}
// Датчик звука: каждое окно само сообщает, когда его видео начинает и перестаёт звучать.
// Время берётся в самом окне, поэтому пересечение звука двух окон считается точно, без гонки опроса.
const sound = new WeakMap();
const probe = () => {
  if (window.__rvProbe) return;
  window.__rvProbe = true;
  const say = e => {
    const v = e.target;
    if (!(v instanceof HTMLMediaElement)) return;
    const on = !!v.getAttribute('src') && !v.paused && !v.ended && !v.muted && v.volume > 0 && e.type !== 'emptied';
    console.debug('RVSOUND ' + JSON.stringify({ at: performance.timeOrigin + performance.now(), on, id: v.id, win: /screen=1/.test(location.search) ? 'screen' : 'page' }));
  };
  for (const n of ['playing', 'pause', 'ended', 'emptied', 'volumechange']) window.addEventListener(n, say, true);
  // Пауза отмечается в момент вызова: событие pause приходит позже, а закрываемое окно может его не дождаться.
  const pause = HTMLMediaElement.prototype.pause;
  HTMLMediaElement.prototype.pause = function () { const r = pause.call(this); say({ target: this, type: 'pause' }); return r; };
};
async function newContext(o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 1440, height: 900 }, colorScheme: o.scheme || 'light', ...(o.context || {}) });
  const log = []; sound.set(ctx, log);
  let n = 0; const ids = new WeakMap();
  const keys = new Map();
  ctx.on('console', m => {
    const t = m.text();
    if (!t.startsWith('RVSOUND ')) return;
    const pg = m.page(); if (pg && !ids.has(pg)) ids.set(pg, ++n);
    const e = JSON.parse(t.slice(8)), key = (pg ? ids.get(pg) : 0) + ':' + e.id;
    if (pg) keys.set(key, pg);
    log.push({ ...e, key });
  });
  // Закрытое или перезагруженное окно больше не звучит, даже если не успело об этом сообщить.
  const silence = pg => { for (const [key, owner] of keys) if (owner === pg) log.push({ at: Date.now(), on: false, key }); };
  ctx.on('page', pg => { pg.on('close', () => silence(pg)); pg.on('framenavigated', f => { if (f === pg.mainFrame()) silence(pg); }); });
  await ctx.addInitScript(probe);
  await ctx.route(/\/\/mc\.yandex\.(ru|com)\//, r => r.abort()); // проверка не должна попадать в счётчик посещений
  return ctx;
}
// Самое долгое время (мс), когда одновременно звучали два разных видео, начиная с отметки from.
// Незакрытые интервалы считаются звучащими до момента проверки (now).
function overlapIn(log, from = 0, now = Date.now()) {
  const open = new Map(), spans = [];
  for (const e of log.slice().sort((a, b) => a.at - b.at)) {
    if (e.on) { if (!open.has(e.key)) open.set(e.key, e.at); continue; }
    if (open.has(e.key)) { spans.push([e.key, open.get(e.key), e.at]); open.delete(e.key); }
  }
  for (const [key, began] of open) spans.push([key, began, now]);
  let worst = 0;
  for (let i = 0; i < spans.length; i++) for (let j = i + 1; j < spans.length; j++) {
    if (spans[i][0] === spans[j][0]) continue;
    const both = Math.min(spans[i][2], spans[j][2]) - Math.max(spans[i][1], spans[j][1], from);
    if (both > worst) worst = both;
  }
  return worst;
}
const overlap = (ctx, from = 0) => overlapIn(sound.get(ctx), from);
// Датчик сначала должен поймать заведомо плохие образцы, иначе его «чисто» ничего не значит.
function probeSelfTest() {
  const bad1 = [{ at: 1000, on: true, key: '1:v' }, { at: 1200, on: true, key: '2:sv' }, { at: 1900, on: false, key: '1:v' }, { at: 2500, on: false, key: '2:sv' }];
  const bad2 = [{ at: 1000, on: true, key: '1:v' }, { at: 1200, on: true, key: '2:sv' }]; // оба звучат до сих пор
  const good = [{ at: 1000, on: true, key: '1:v' }, { at: 1500, on: false, key: '1:v' }, { at: 1510, on: true, key: '2:sv' }, { at: 1800, on: true, key: '2:sv' }];
  const got = [overlapIn(bad1, 0, 3000), overlapIn(bad2, 0, 5200), overlapIn(good, 0, 9000), overlapIn(bad1, 1500, 3000)];
  if (got[0] !== 700 || got[1] !== 4000 || got[2] !== 0 || got[3] !== 400) unable('датчик двойного звука считает неверно: ' + got.join(', '));
}
const stamp = () => Date.now();
async function open(hash = '', o = {}) {
  const ctx = await newContext(o);
  if (o.init) await ctx.addInitScript(o.init);
  const page = await ctx.newPage(); watch(page);
  await page.goto(base + hash);
  await page.waitForFunction(() => { const v = document.getElementById('v'); return v && v.readyState >= 1; }, null, { timeout: 30000 });
  return { ctx, page };
}
async function openScreen(page) {
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.click('#pop')]);
  watch(pop);
  await pop.waitForLoadState();
  await pop.waitForFunction(() => { const v = document.getElementById('sv'); return v && v.readyState >= 1; }, null, { timeout: 30000 });
  await until(async () => (await ui(page)).console, 5000);
  return pop;
}
const frameBox = page => page.evaluate(() => {
  const all = [...document.querySelectorAll('.player video, .player canvas')].filter(e => e.getClientRects().length > 0);
  if (!all.length) return null;
  const r = all[0].getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
async function clickFrame(page) { const b = await frameBox(page); await page.mouse.click(b.x, b.y); }
const playingIn = async pop => until(async () => { const a = await sv(pop); await sleep(300); const b = await sv(pop); return !b.paused && b.t > a.t; }, 10000);

const K = () => 1; // ожидания until() сами удлиняются вчетверо, когда видео идёт по сети
const KS = () => (slowNet ? 4 : 1); // для простых пауз sleep()
const L = i => D.lectures[i];
const file = i => L(i).url.split('/').pop();
const isLec = (v, i) => !!v && v.src.endsWith(file(i));
const seekUI = (page, g) => page.evaluate(g => {
  const s = document.getElementById('seek');
  s.value = String(Math.round(g));
  s.dispatchEvent(new Event('input', { bubbles: true }));
  s.dispatchEvent(new Event('change', { bubbles: true }));
}, g);
async function clickSeek(page, frac) {
  const b = await page.locator('#seek').boundingBox();
  await page.mouse.click(b.x + b.width * frac, b.y + b.height / 2);
}
const posHas = (page, text, ms = 4000) => until(async () => (await ui(page)).pos.includes(text), ms * K());
const playingOn = async (page, ms = 10000) => until(async () => { const a = await pv(page); await sleep(300); const b = await pv(page); return !b.paused && b.t > a.t; }, ms * K());
const playingIn2 = (pop, ms = 10000) => until(async () => { const a = await sv(pop); await sleep(300); const b = await sv(pop); return !b.paused && b.t > a.t; }, ms * K());
const settled = async (get, ms = 6000) => until(async () => { const v = await get(); return v && !v.seeking && v.rs >= 2; }, ms * K());
const mirrorInk = page => page.evaluate(() => {
  const c = document.getElementById('mirror');
  if (!c || !c.getClientRects().length) return -1;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let s = 0; for (let i = 0; i < d.length; i += 4 * 97) s += d[i] + d[i + 1] + d[i + 2];
  return s;
});
// На странице показаны заголовок и текст именно этого слайда: лекция li и слайд si считаются с нуля.
async function showsSlide(page, li, si, msg) {
  const sl = L(li).slides[si], want = JSON.stringify(sl.say);
  const hit = await until(async () => { const u = await ui(page); return u.title === sl.title && JSON.stringify(u.text) === want; }, 4000 * K());
  return ok(hit, `${msg}: заголовок и текст слайда ${sl.n}`);
}
const shot = (p, name) => p.screenshot({ path: path.join(shots, name + '.png') }).then(() => true, e => ok(false, 'снимок ' + name + ' не сделан: ' + e.message.split('\n')[0]));

// Исходный сбой: штатная панель видео на странице-пульте управляла копией кадра, а не окном показа.
scenario('complaint', async () => {
  const { page } = await open('#both');
  const pop = await openScreen(page);
  await page.click('#pp');
  ok(await playingIn(pop), '«Пуск» на пульте запускает видео в окне показа');
  ok(!(await vids(page)).some(v => v.visible && v.controls), 'на странице-пульте нет видимого видео со штатной панелью браузера');
  await clickFrame(page);
  ok(await until(async () => (await sv(pop)).paused, 2500), 'щелчок по кадру пульта ставит на паузу окно показа');
  ok((await ui(page)).pp === 'Пуск', 'после паузы кнопка пульта показывает «Пуск»');
  await page.keyboard.press('Space');
  ok(await until(async () => !(await sv(pop)).paused, 2500), 'пробел на пульте после щелчка по кадру снова запускает окно показа');
  near(await now(page), (await sv(pop)).t, 1.5, 'время на пульте совпадает со временем окна показа');
  ok(await audible([page, pop]) <= 1, 'звук идёт не больше чем из одного окна');
});

scenario('page-l1', async () => {
  const { page } = await open('');
  let u = await ui(page);
  ok(u.mode === 'l1' && u.chapters === 23, 'по умолчанию лекция 1 и 23 слайда в списке');
  ok(u.pp === 'Пуск' && u.pos.includes('Лекция 1 · слайд 1'), 'до пуска: «Пуск», слайд 1');
  near(await total(page), Math.floor(L(0).dur), 1, 'общее время равно длительности лекции 1');
  ok(!(await vids(page)).some(v => v.controls), 'ни у одного видео нет штатной панели браузера');
  ok(u.say > 0, 'текст к слайду показан');
  await showsSlide(page, 0, 0, 'до пуска');
  await page.click('#pp');
  ok(await playingOn(page), '«Пуск» запускает видео на странице');
  ok((await ui(page)).pp === 'Пауза', 'во время воспроизведения кнопка показывает «Пауза»');
  ok(await audible([page]) === 1, 'звучит одно видео');
  // после нажатия мышью на «Слайд ›» пробел должен ставить паузу, а не нажимать кнопку ещё раз
  await page.click('#next-b');
  ok(await posHas(page, 'слайд 2'), '«Слайд ›» переходит к слайду 2');
  await page.keyboard.press('Space');
  ok(await until(async () => (await pv(page)).paused, 2500), 'пробел после нажатия кнопки мышью ставит паузу');
  ok((await ui(page)).pos.includes('слайд 2'), 'пробел не нажал «Слайд ›» повторно');
  await page.keyboard.press('Space');
  ok(await playingOn(page), 'пробел снова запускает');
  await page.keyboard.press('ArrowRight');
  ok(await posHas(page, 'слайд 3'), 'стрелка вправо – следующий слайд');
  near((await pv(page)).t, L(0).slides[2].t, 1.5, 'видео встало на начало слайда 3');
  await page.keyboard.press('ArrowLeft');
  ok(await posHas(page, 'слайд 2'), 'стрелка влево в начале слайда – предыдущий слайд');
  await page.keyboard.press('PageDown');
  ok(await posHas(page, 'слайд 3'), 'PageDown – следующий слайд');
  await page.keyboard.press('PageUp');
  ok(await posHas(page, 'слайд 2'), 'PageUp – предыдущий слайд');
  await clickFrame(page);
  ok(await until(async () => (await pv(page)).paused, 2500), 'щелчок по кадру ставит паузу');
  await clickFrame(page);
  ok(await playingOn(page), 'щелчок по кадру снова запускает');
  // полоса времени мышью
  await clickSeek(page, 0.5);
  await settled(() => pv(page));
  near((await pv(page)).t, L(0).dur * 0.5, L(0).dur * 0.04, 'щелчок по середине полосы времени перематывает на середину');
  near(await now(page), (await pv(page)).t, 1.5, 'надпись времени совпадает с видео после перемотки');
  ok(await playingOn(page), 'после перемотки воспроизведение продолжается');
  const tA = await now(page);
  await sleep(2500);
  ok(await now(page) > tA, 'после перемотки мышью надпись времени продолжает идти');
  near(await now(page), (await pv(page)).t, 1.5, 'и совпадает с видео');
  near(+(await page.locator('#seek').inputValue()), (await pv(page)).t, 1.5, 'ползунок полосы времени идёт за видео');
  const before = (await ui(page)).pos, n0 = +/слайд (\d+)/.exec(before)[1];
  await page.keyboard.press('ArrowRight');
  ok(await posHas(page, 'слайд ' + (n0 + 1)), 'после перемотки мышью стрелка вправо листает слайд, а не двигает полосу');
  near((await pv(page)).t, L(0).slides[n0].t, 1.5, 'видео на начале следующего слайда');
  // звук
  await page.click('#mute');
  ok(await until(async () => (await pv(page)).muted && (await page.locator('#mute').innerText()) === 'Звук выкл.', 2000), 'кнопка звука выключает звук');
  ok(await audible([page]) === 0, 'при выключенном звуке ничего не звучит');
  await page.click('#mute');
  ok(await until(async () => !(await pv(page)).muted && (await page.locator('#mute').innerText()) === 'Звук вкл.', 2000), 'кнопка звука включает звук обратно');
  await page.evaluate(() => { const e = document.getElementById('vol'); e.value = '40'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  near((await pv(page)).volume, 0.4, 0.01, 'ползунок громкости меняет громкость видео');
  // список слайдов
  await page.locator('#chap li[data-k="9"] button').click();
  ok(await posHas(page, 'слайд 10'), 'щелчок в списке переходит к слайду 10');
  near((await pv(page)).t, L(0).slides[9].t, 1.5, 'видео на начале слайда 10');
  await showsSlide(page, 0, 9, 'после выбора в списке');
  ok((await ui(page)).next.includes('слайд 11. ' + L(0).slides[10].title), 'строка «Дальше» называет следующий слайд');
  // пока полосу времени тянут, цель видна отдельной подписью, а время по-прежнему показывает видео
  await page.evaluate(g => { const e = document.getElementById('seek'); e.value = String(g); e.dispatchEvent(new Event('input', { bubbles: true })); }, 30);
  ok(await page.locator('#goto').isVisible() && (await page.locator('#goto').innerText()) === 'к 0:30', 'во время перетаскивания рядом со временем видна цель «к 0:30»');
  near(await now(page), (await pv(page)).t, 1.5, 'во время перетаскивания надпись времени по-прежнему показывает время видео');
  await sleep(1500);
  near(await now(page), (await pv(page)).t, 1.5, 'и продолжает идти за видео');
  ok((await ui(page)).pos.includes('слайд 10'), 'пока полосу тянут, слайд на странице прежний');
  await page.evaluate(() => document.getElementById('seek').dispatchEvent(new Event('blur')));
  ok(await until(async () => !(await page.locator('#goto').isVisible()), 2000), 'когда полосу отпустили без перемотки, подпись цели убрана');
  // «назад» в середине слайда возвращает к его началу
  await seekUI(page, L(0).slides[9].t + 5);
  await page.keyboard.press('ArrowLeft');
  await sleep(500);
  ok((await ui(page)).pos.includes('слайд 10'), 'стрелка влево в середине слайда остаётся на нём');
  near((await pv(page)).t, L(0).slides[9].t, 1.5, 'и возвращает к его началу');
  // клавиатура: полоса времени в фокусе шагает по 10 с и не листает слайды; кнопка в фокусе остаётся в фокусе
  await seekUI(page, L(0).slides[9].t + 1);
  await settled(() => pv(page));
  await page.focus('#seek');
  await page.keyboard.press('ArrowRight');
  await settled(() => pv(page));
  let k = await pv(page);
  ok(k.t >= L(0).slides[9].t + 10.5 && k.t <= L(0).slides[9].t + 14.5, `стрелка вправо на полосе времени в фокусе – плюс 10 секунд (получено ${Math.round((k.t - L(0).slides[9].t) * 10) / 10})`);
  await page.keyboard.press('ArrowLeft');
  await settled(() => pv(page));
  k = await pv(page);
  ok(k.t >= L(0).slides[9].t + 0.5 && k.t <= L(0).slides[9].t + 5, 'стрелка влево на полосе времени в фокусе – минус 10 секунд');
  ok(await page.evaluate(() => document.activeElement.id) === 'seek', 'после клавиатуры полоса времени остаётся в фокусе');
  await page.focus('#next-b');
  const wasPaused = (await pv(page)).paused, nk = +/слайд (\d+)/.exec((await ui(page)).pos)[1];
  await page.keyboard.press('Enter');
  ok(await posHas(page, 'слайд ' + (nk + 1)), 'Enter на кнопке «Слайд ›» в фокусе листает слайд');
  await page.keyboard.press('Space');
  ok(await posHas(page, 'слайд ' + (nk + 2)), 'пробел на кнопке «Слайд ›» в фокусе нажимает её');
  await sleep(300);
  ok((await pv(page)).paused === wasPaused, 'пробел на кнопке в фокусе не переключает пуск и паузу');
  ok(await page.evaluate(() => document.activeElement.id) === 'next-b', 'кнопка, нажатая с клавиатуры, остаётся в фокусе');
  await page.evaluate(() => document.activeElement.blur());
  // смена набора на ходу: время и воспроизведение сохраняются
  const t0 = (await pv(page)).t;
  await page.click('.choices button[data-mode="both"]');
  u = await ui(page);
  ok(u.mode === 'both' && u.chapters === 45, 'набор «обе подряд»: 45 слайдов');
  near(await total(page), Math.floor(L(0).dur + L(1).dur), 1, 'общее время стало суммой двух лекций');
  const p1 = await pv(page);
  ok(isLec(p1, 0) && !p1.paused && p1.t >= t0 - 0.5 && p1.t < t0 + 4, 'при смене набора лекция 1 продолжает идти с того же места');
  ok(/#both$/.test(page.url()), 'адрес страницы получил якорь #both');
  // конец отдельной лекции: дальше не идёт
  await page.click('.choices button[data-mode="l1"]');
  await seekUI(page, L(0).dur - 2.5);
  ok(await until(async () => (await ui(page)).pp === 'С начала', 15000 * K()), 'в конце отдельной лекции кнопка «С начала»');
  const e1 = await pv(page);
  ok(isLec(e1, 0) && e1.paused, 'отдельная лекция 1 не переключилась на лекцию 2');
  ok((await ui(page)).status === 'Показ завершён.', 'сообщение о завершении показа');
  await shot(page, 'page-l1-end');
});

scenario('page-both', async () => {
  const { page } = await open('#both');
  const d1 = L(0).dur, d2 = L(1).dur;
  let u = await ui(page);
  ok(u.mode === 'both' && u.chapters === 45, 'якорь #both: обе лекции, 45 слайдов');
  near(await total(page), Math.floor(d1 + d2), 1, 'общее время – сумма лекций');
  // перемотка через границу лекций
  await seekUI(page, d1 + L(1).slides[2].t + 1);
  ok(await posHas(page, 'Лекция 2 · слайд 26'), 'перемотка за границу: лекция 2, слайд 26');
  await settled(() => pv(page));
  ok(isLec(await pv(page), 1), 'загружен файл лекции 2');
  await showsSlide(page, 1, 2, 'после перемотки за границу');
  near(await now(page), d1 + L(1).slides[2].t + 1, 1.5, 'общее время после перемотки');
  ok((await pv(page)).paused, 'перемотка на паузе не запускает видео');
  // слайды через границу
  await page.locator('#chap li[data-lec="1"][data-k="22"] button').click();
  ok(await posHas(page, 'Лекция 1 · слайд 23'), 'последний слайд лекции 1');
  await page.click('#next-b');
  ok(await posHas(page, 'Лекция 2 · слайд 24'), '«Слайд ›» с последнего слайда лекции 1 ведёт в лекцию 2');
  await settled(() => pv(page));
  ok(isLec(await pv(page), 1), 'после перехода играет файл лекции 2');
  near(await now(page), d1, 1.5, 'общее время на границе лекций');
  await page.click('#prev');
  ok(await posHas(page, 'Лекция 1 · слайд 23'), '«‹ Слайд» с начала лекции 2 возвращает на последний слайд лекции 1');
  await settled(() => pv(page));
  ok(isLec(await pv(page), 0), 'вернулся файл лекции 1');
  // два быстрых нажатия – два шага
  await page.locator('#chap li[data-lec="1"][data-k="3"] button').click();
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  ok(await posHas(page, 'слайд 6'), 'два быстрых нажатия вправо – два слайда');
  // автоматический переход с лекции 1 на лекцию 2
  await seekUI(page, d1 - 2.5);
  await page.click('#pp');
  ok(await until(async () => { const v = await pv(page); return isLec(v, 1) && !v.paused && v.t > 0.3; }, 20000 * K()), 'лекция 2 началась сама после конца лекции 1');
  u = await ui(page);
  ok(u.pos.includes('Лекция 2 · слайд 24') && u.pp === 'Пауза', 'после автоперехода: лекция 2, слайд 24, идёт');
  await showsSlide(page, 1, 0, 'после автоперехода');
  ok(await now(page) >= Math.floor(d1), 'общее время перешло за длительность лекции 1');
  ok(await audible([page]) === 1, 'звучит одно видео');
  // конец последнего видео
  await seekUI(page, d1 + d2 - 2.5);
  ok(await until(async () => (await ui(page)).pp === 'С начала', 15000 * K()), 'в конце последнего видео кнопка «С начала»');
  ok((await pv(page)).paused, 'в конце видео остановлено');
  near(await now(page), d1 + d2, 1.5, 'время в конце равно общему');
  // завершённый показ переносится в окно показа и обратно завершённым
  const popEnd = await openScreen(page);
  ok(await until(async () => (await ui(page)).pp === 'С начала', 3000), 'окно показа, открытое после конца, тоже показывает «С начала»');
  ok((await sv(popEnd)).paused, 'и не запускает видео само');
  await page.click('#pop');
  ok(await until(() => popEnd.isClosed(), 4000), 'окно показа закрыто');
  ok(await until(async () => { const x = await ui(page); return !x.console && x.pp === 'С начала'; }, 3000), 'после возврата на страницу кнопка по-прежнему «С начала»');
  await page.click('#pp');
  ok(await until(async () => { const v = await pv(page); return isLec(v, 0) && !v.paused && v.t > 0.3 && v.t < 8; }, 15000 * K()), '«С начала» запускает набор с начала лекции 1');
  ok((await ui(page)).pos.includes('Лекция 1 · слайд 1'), 'после «С начала» – слайд 1');
});

scenario('page-l2-hash', async () => {
  let { page, ctx } = await open('#l2');
  let u = await ui(page);
  ok(u.mode === 'l2' && u.chapters === 22 && u.pos.includes('Лекция 2 · слайд 24'), 'якорь #l2: лекция 2, 22 слайда, слайд 24');
  near(await total(page), Math.floor(L(1).dur), 1, 'общее время – длительность лекции 2');
  ok(isLec(await pv(page), 1), 'загружен файл лекции 2');
  await ctx.close();
  const cases = [
    ['#slide-30', 'l2', 'Лекция 2 · слайд 30', L(1).slides[6].t],
    ['#both-slide-30', 'both', 'Лекция 2 · слайд 30', L(0).dur + L(1).slides[6].t],
    ['#l1-slide-5', 'l1', 'Лекция 1 · слайд 5', L(0).slides[4].t],
    ['#l1-slide-30', 'l2', 'Лекция 2 · слайд 30', L(1).slides[6].t],
    ['#both', 'both', 'Лекция 1 · слайд 1', 0],
    ['#nonsense', 'l1', 'Лекция 1 · слайд 1', 0],
    ['#slide-999', 'l1', 'Лекция 1 · слайд 1', 0],
  ];
  for (const [hash, mode, pos, g] of cases) {
    ({ page, ctx } = await open(hash));
    await settled(() => pv(page));
    u = await ui(page);
    ok(u.mode === mode && u.pos.includes(pos), `ссылка ${hash}: набор ${mode}, «${pos}» (получено ${u.mode}, «${u.pos}»)`);
    near(await now(page), g, 1.5, `ссылка ${hash}: время`);
    ok((await pv(page)).paused, `ссылка ${hash}: видео ждёт пуска`);
    await ctx.close();
  }
  // края: «Слайд ›» на самом последнем слайде и «‹ Слайд» на самом первом ничего не ломают
  ({ page, ctx } = await open('#slide-45'));
  await settled(() => pv(page));
  const last = (await pv(page)).t;
  await page.keyboard.press('ArrowRight'); await page.click('#next-b');
  await sleep(500);
  ok((await ui(page)).pos.includes('Лекция 2 · слайд 45'), '«Слайд ›» на последнем слайде остаётся на нём');
  near((await pv(page)).t, last, 0.5, 'и не сдвигает время');
  await ctx.close();
  ({ page, ctx } = await open('#both'));
  await page.keyboard.press('ArrowLeft'); await page.click('#prev');
  await sleep(500);
  ok((await ui(page)).pos.includes('Лекция 1 · слайд 1') && isLec(await pv(page), 0), '«‹ Слайд» на первом слайде остаётся на нём');
  near((await pv(page)).t, 0, 0.5, 'время в начале');
  await ctx.close();
  ({ page } = await open(''));
  await page.click('#pp');
  ok(await playingOn(page), 'видео идёт перед сменой якоря');
  await page.evaluate(() => { location.hash = '#both-slide-12'; });
  ok(await posHas(page, 'Лекция 1 · слайд 12'), 'смена якоря на открытой странице переходит к слайду 12');
  ok((await ui(page)).mode === 'both', 'и включает набор «обе»');
  ok(await playingOn(page), 'переход по якорю не останавливает воспроизведение');
  await page.evaluate(() => { location.hash = '#l2'; });
  ok(await until(async () => (await ui(page)).mode === 'l2', 3000), 'якорь #l2 на открытой странице включает лекцию 2');
  ok(await posHas(page, 'Лекция 2 · слайд 24'), 'лекция 2 с начала');
});

scenario('page-reload', async () => {
  const { page } = await open('#both');
  const g = L(0).dur + 20;
  await seekUI(page, g);
  await settled(() => pv(page));
  await page.reload();
  await page.waitForFunction(() => { const v = document.getElementById('v'); return v && v.readyState >= 1; }, null, { timeout: 30000 });
  await settled(() => pv(page));
  const u = await ui(page);
  ok(u.mode === 'both' && u.pos.includes('Лекция 2'), 'после обновления страницы – тот же набор и лекция');
  near(await now(page), g, 1.5, 'после обновления страницы – то же время');
  ok((await pv(page)).paused && u.pp === 'Пуск', 'после обновления видео на паузе');
  // обновление в конце показа: набор и «С начала» сохраняются
  await page.click('.choices button[data-mode="both"]');
  await seekUI(page, L(0).dur + L(1).dur - 2.5);
  await page.click('#pp');
  ok(await until(async () => (await ui(page)).pp === 'С начала', 15000 * K()), 'показ досмотрен до конца');
  await page.reload();
  await page.waitForFunction(() => { const v = document.getElementById('v'); return v && v.readyState >= 1; }, null, { timeout: 30000 });
  const ue = await ui(page);
  ok(ue.mode === 'both' && ue.pp === 'С начала' && ue.pos.includes('Лекция 2 · слайд 45'), `после обновления в конце показа: тот же набор, последний слайд, «С начала» (получено ${ue.mode}, ${ue.pp}, ${ue.pos})`);
  near(await now(page), L(0).dur + L(1).dur, 1.5, 'время равно общему');
  // место на дробной секунде: после обновления тот же слайд, а не предыдущий
  await page.click('.choices button[data-mode="l1"]');
  await page.locator('#chap li[data-k="1"] button').click();
  ok(await posHas(page, 'Лекция 1 · слайд 2'), 'выбран слайд 2 (начинается не на целой секунде)');
  await settled(() => pv(page));
  await sleep(200);
  await page.reload();
  await page.waitForFunction(() => { const v = document.getElementById('v'); return v && v.readyState >= 1; }, null, { timeout: 30000 });
  ok(await posHas(page, 'Лекция 1 · слайд 2'), 'после обновления страницы остался слайд 2');
  await showsSlide(page, 0, 1, 'после обновления страницы');
  near((await pv(page)).t, L(0).slides[1].t, 0.3, 'и то же время');
  // новая ссылка со слайдом важнее сохранённого места
  await page.goto(base + '#l1-slide-3'); await page.reload();
  await page.waitForFunction(() => { const v = document.getElementById('v'); return v && v.readyState >= 1; }, null, { timeout: 30000 });
  ok(await posHas(page, 'Лекция 1 · слайд 3'), 'ссылка на слайд важнее сохранённого места');
});

scenario('screen-before-play', async () => {
  const { page } = await open('');
  const pop = await openScreen(page);
  let u = await ui(page);
  ok(u.console && u.pop === 'Вернуть видео на страницу', 'страница стала пультом');
  let p = await pv(page);
  ok(!p.attr && !p.visible, 'у пульта нет своего видео: источник снят, элемент скрыт');
  ok(!(await vids(page)).some(v => v.controls) && !(await vids(pop)).some(v => v.controls), 'штатной панели браузера нет ни в одном окне');
  ok(await mirrorInk(page) >= 0, 'кадр-пульт – холст');
  let s = await sv(pop);
  ok(s.paused && s.t < 1 && isLec(s, 0), 'окно показа открыто до пуска: лекция 1, начало, пауза');
  ok(await audible([page, pop]) === 0, 'до пуска ничего не звучит');
  await page.click('#pp');
  ok(await playingIn2(pop), '«Пуск» на пульте запускает окно показа');
  ok((await ui(page)).pp === 'Пауза', 'пульт показывает «Пауза»');
  ok(await audible([page]) === 0 && await audible([pop]) === 1, 'звук только в окне показа');
  near(await now(page), (await sv(pop)).t, 1.5, 'время пульта равно времени окна показа');
  ok(await until(async () => await mirrorInk(page) > 1000, 4000), 'кадр-пульт показывает картинку из окна показа');
  // пульт -> окно показа
  await page.keyboard.press('ArrowRight');
  ok(await posHas(page, 'слайд 2'), 'стрелка на пульте: слайд 2');
  await settled(() => sv(pop));
  near((await sv(pop)).t, L(0).slides[1].t, 1.5, 'окно показа перешло к слайду 2');
  await clickSeek(page, 0.5);
  await settled(() => sv(pop));
  near((await sv(pop)).t, L(0).dur * 0.5, L(0).dur * 0.04, 'полоса времени пульта перематывает окно показа');
  near(await now(page), (await sv(pop)).t, 1.5, 'время пульта после перемотки');
  ok(await playingIn2(pop), 'после перемотки показ продолжается');
  const tB = await now(page);
  await sleep(2500);
  ok(await now(page) > tB, 'после перемотки надпись времени пульта продолжает идти');
  near(await now(page), (await sv(pop)).t, 1.5, 'и совпадает с окном показа');
  near(+(await page.locator('#seek').inputValue()), (await sv(pop)).t, 1.5, 'ползунок пульта идёт за окном показа');
  await page.click('#mute');
  ok((await sv(pop)).muted, 'кнопка звука на пульте выключает звук окна показа');
  await page.click('#mute');
  ok(!(await sv(pop)).muted, 'и включает обратно');
  const setVol = x => page.evaluate(x => { const e = document.getElementById('vol'); e.value = String(x); e.dispatchEvent(new Event('input', { bubbles: true })); }, x);
  await setVol(35);
  ok(await until(async () => Math.abs((await sv(pop)).volume - 0.35) < 0.01, 2000), 'ползунок громкости на пульте меняет громкость окна показа');
  await setVol(0);
  ok(await until(async () => (await sv(pop)).volume === 0 && (await page.locator('#mute').innerText()) === 'Звук выкл.', 2000), 'нулевая громкость: пульт показывает «Звук выкл.»');
  await page.click('#mute');
  ok(await until(async () => { const x = await sv(pop); return x.volume === 0.5 && !x.muted; }, 2000), 'кнопка звука при нулевой громкости возвращает половину громкости');
  await setVol(35);
  await page.click('#prev'); await page.click('#prev');
  await sleep(400);
  ok((await ui(page)).pp === 'Пауза' && !(await sv(pop)).paused, 'кнопки слайдов не меняют пуск/паузу');
  // окно показа -> пульт
  const vp = pop.viewportSize() || { width: 1280, height: 720 };
  await pop.mouse.click(vp.width / 2, vp.height / 2);
  ok(await until(async () => (await sv(pop)).paused, 2500), 'щелчок в окне показа ставит паузу');
  ok(await until(async () => (await ui(page)).pp === 'Пуск', 2500), 'пульт увидел паузу из окна показа');
  await pop.keyboard.press('Space');
  ok(await playingIn2(pop), 'пробел в окне показа запускает');
  ok(await until(async () => (await ui(page)).pp === 'Пауза', 2500), 'пульт увидел пуск из окна показа');
  const nBefore = +/слайд (\d+)/.exec((await ui(page)).pos)[1];
  await pop.keyboard.press('ArrowRight');
  ok(await posHas(page, 'слайд ' + (nBefore + 1)), 'стрелка в окне показа листает слайд, пульт это показывает');
  await showsSlide(page, 0, nBefore, 'после стрелки в окне показа');
  await pop.keyboard.press('KeyF');
  ok(await until(() => pop.evaluate(() => !!document.fullscreenElement), 3000), 'F в окне показа включает полный экран');
  ok(await until(async () => /во весь экран/.test((await ui(page)).tag), 2000), 'пульт показывает, что окно показа развёрнуто во весь экран');
  ok(!(await sv(pop)).paused, 'F не меняет пуск/паузу');
  await pop.keyboard.press('KeyF');
  ok(await until(() => pop.evaluate(() => !document.fullscreenElement), 3000), 'F ещё раз – выход из полного экрана');
  ok(await until(async () => /в окне/.test((await ui(page)).tag) && !/во весь экран/.test((await ui(page)).tag), 2000), 'пульт показывает, что окно показа вышло из полного экрана');
  await pop.mouse.dblclick(vp.width / 2, vp.height / 2);
  ok(await until(() => pop.evaluate(() => !!document.fullscreenElement), 3000), 'двойной щелчок в окне показа включает полный экран');
  await sleep(600);
  ok(!(await sv(pop)).paused, 'двойной щелчок не ставит паузу');
  await pop.mouse.dblclick(vp.width / 2, vp.height / 2);
  ok(await until(() => pop.evaluate(() => !document.fullscreenElement), 3000), 'двойной щелчок ещё раз – выход из полного экрана');
  // двойной щелчок по кадру пульта ничего не ломает
  const b = await frameBox(page);
  await page.mouse.dblclick(b.x, b.y);
  await sleep(600);
  ok(!(await sv(pop)).paused && !(await page.evaluate(() => !!document.fullscreenElement)), 'двойной щелчок по кадру пульта не меняет состояние показа');
  ok(await audible([page, pop]) === 1, 'звучит одно видео');
  await shot(page, 'console-light'); await shot(pop, 'screen');
  // громкость переносится на страницу и обратно в окно
  await page.click('#pop');
  ok(await until(async () => !(await ui(page)).console && Math.abs((await pv(page)).volume - 0.35) < 0.01, 4000), 'после возврата громкость на странице та же');
  const pop2 = await openScreen(page);
  ok(await until(async () => Math.abs((await sv(pop2)).volume - 0.35) < 0.01, 3000), 'в заново открытом окне громкость та же');
});

scenario('screen-during-play', async () => {
  const { page } = await open('#both');
  const d1 = L(0).dur, d2 = L(1).dur;
  await seekUI(page, 40);
  await page.click('#pp');
  ok(await playingOn(page), 'видео идёт на странице');
  let mark = stamp();
  const t0 = (await pv(page)).t;
  let pop = await openScreen(page);
  ok(await playingIn2(pop), 'окно показа, открытое во время воспроизведения, продолжает показ');
  const s = await sv(pop);
  ok(isLec(s, 0) && s.t >= t0 - 0.5 && s.t < t0 + 6, `показ продолжился с того же места (${Math.round(t0)} -> ${Math.round(s.t)})`);
  ok(overlap(page.context(), mark) < 60, 'при передаче в окно показа звук не шёл из двух окон');
  ok(!(await pv(page)).attr, 'видео на странице снято');
  ok((await ui(page)).pp === 'Пауза', 'пульт показывает, что показ идёт');
  // слайды через границу лекций с пульта
  await seekUI(page, L(0).slides[22].t + 1);
  ok(await posHas(page, 'Лекция 1 · слайд 23'), 'пульт: последний слайд лекции 1');
  await page.keyboard.press('ArrowRight');
  ok(await posHas(page, 'Лекция 2 · слайд 24'), 'пульт: стрелка вправо ведёт в лекцию 2');
  await showsSlide(page, 1, 0, 'пульт после перехода через границу');
  ok(await until(async () => isLec(await sv(pop), 1), 6000 * K()), 'окно показа загрузило лекцию 2');
  ok(await playingIn2(pop), 'показ продолжается после перехода через границу');
  await page.keyboard.press('ArrowLeft');
  ok(await posHas(page, 'Лекция 1 · слайд 23'), 'пульт: стрелка влево возвращает в лекцию 1');
  ok(await until(async () => isLec(await sv(pop), 0), 6000 * K()), 'окно показа вернулось к лекции 1');
  await showsSlide(page, 0, 22, 'пульт после возврата через границу');
  // список слайдов на пульте виден и управляет окном показа
  const item = page.locator('#chap li[data-lec="2"][data-k="3"] button');
  ok(await item.isVisible(), 'список слайдов на пульте виден');
  await item.click();
  ok(await posHas(page, 'Лекция 2 · слайд 27'), 'пульт: выбор слайда 27 в списке');
  ok(await until(async () => isLec(await sv(pop), 1), 6000 * K()), 'окно показа перешло в лекцию 2 по выбору из списка');
  await settled(() => sv(pop));
  near((await sv(pop)).t, L(1).slides[3].t, 1.5, 'окно показа на начале выбранного слайда');
  await showsSlide(page, 1, 3, 'пульт после выбора в списке');
  ok(await playingIn2(pop), 'выбор в списке не остановил показ');
  // автопереход в окне показа
  await seekUI(page, d1 - 2.5);
  ok(await until(async () => { const v = await sv(pop); return isLec(v, 1) && !v.paused && v.t > 0.3; }, 20000 * K()), 'окно показа само перешло на лекцию 2');
  let u = await ui(page);
  ok(u.pos.includes('Лекция 2 · слайд 24') && u.pp === 'Пауза', 'пульт после автоперехода: лекция 2, идёт');
  near(await now(page), d1 + (await sv(pop)).t, 1.5, 'общее время пульта после автоперехода');
  ok(await audible([page, pop]) === 1, 'звучит одно видео');
  // конец последнего видео
  await seekUI(page, d1 + d2 - 2.5);
  ok(await until(async () => (await ui(page)).pp === 'С начала', 15000 * K()), 'конец показа: на пульте «С начала»');
  ok((await sv(pop)).paused, 'окно показа остановлено в конце');
  ok((await pop.locator('#snote').innerText()) === 'Показ завершён.', 'окно показа сообщает о завершении');
  // завершённый показ возвращается на страницу завершённым и снова уходит в окно
  await pop.close();
  ok(await until(async () => { const x = await ui(page); return !x.console && x.pp === 'С начала'; }, 4000), 'после закрытия окна в конце показа на странице «С начала»');
  ok((await pv(page)).paused, 'видео на странице не запустилось');
  near(await now(page), d1 + d2, 1.5, 'время на странице равно общему');
  pop = await openScreen(page);
  ok(await until(async () => (await ui(page)).pp === 'С начала', 3000), 'повторно открытое окно показа получает завершённый показ');
  await page.click('#pp');
  ok(await until(async () => { const v = await sv(pop); return isLec(v, 0) && !v.paused && v.t > 0.3; }, 15000 * K()), '«С начала» на пульте запускает показ с лекции 1');
});

scenario('screen-close', async () => {
  const { page } = await open('#both');
  const g = L(0).dur + 30;
  await seekUI(page, g);
  await page.click('#pp');
  ok(await playingOn(page), 'видео идёт на странице (лекция 2)');
  let pop = await openScreen(page);
  ok(await playingIn2(pop), 'показ идёт в окне');
  let mark = stamp();
  const t1 = (await sv(pop)).t;
  await pop.close();
  ok(await until(async () => !(await ui(page)).console, 4000), 'после закрытия окна крестиком страница снова обычная');
  ok(await playingOn(page), 'видео вернулось на страницу и продолжает идти');
  let p = await pv(page);
  ok(isLec(p, 1) && p.t >= t1 - 0.5 && p.t < t1 + 6, `вернулось с того же места (${Math.round(t1)} -> ${Math.round(p.t)})`);
  ok(overlap(page.context(), mark) < 60, 'при возврате звук не шёл из двух окон');
  ok((await ui(page)).pop === 'Открыть видео в отдельном окне' && (await ui(page)).pp === 'Пауза', 'кнопки страницы соответствуют состоянию');
  // повторное открытие и закрытие на паузе
  pop = await openScreen(page);
  ok(await playingIn2(pop), 'повторно открытое окно продолжает показ');
  await page.click('#pp');
  ok(await until(async () => (await sv(pop)).paused, 2500), 'пауза с пульта');
  const t2 = (await sv(pop)).t;
  await pop.evaluate(() => window.close());
  ok(await until(async () => !(await ui(page)).console, 4000), 'окно закрыто на паузе – страница обычная');
  await settled(() => pv(page));
  p = await pv(page);
  ok(p.paused && isLec(p, 1), 'после закрытия на паузе видео на странице тоже на паузе');
  near(p.t, t2, 1, 'и на том же месте');
  // «Вернуть видео на страницу»
  pop = await openScreen(page);
  await page.click('#pp');
  ok(await playingIn2(pop), 'показ снова идёт в окне');
  mark = stamp();
  const t3 = (await sv(pop)).t;
  await page.click('#pop');
  ok(await until(() => pop.isClosed(), 4000), '«Вернуть видео на страницу» закрывает окно показа');
  ok(await playingOn(page), 'видео продолжает идти на странице');
  p = await pv(page);
  ok(isLec(p, 1) && p.t >= t3 - 0.5 && p.t < t3 + 6, 'с того же места');
  ok(overlap(page.context(), mark) < 60, 'при «Вернуть» звук не шёл из двух окон');
  ok(!(await ui(page)).console, 'страница вышла из режима пульта');
});

scenario('console-reload', async () => {
  const { page } = await open('#both');
  const g = L(0).dur + 10;
  await seekUI(page, g);
  await page.click('#pp');
  ok(await playingOn(page), 'видео идёт');
  let pop = await openScreen(page);
  ok(await playingIn2(pop), 'показ идёт в окне');
  const mark = stamp();
  const t1 = (await sv(pop)).t;
  await page.reload();
  ok(await until(async () => (await ui(page)).console, 6000), 'после обновления страницы она снова стала пультом');
  const s = await sv(pop);
  ok(!s.paused && s.t > t1, 'окно показа не прерывалось при обновлении пульта');
  ok(overlap(page.context(), mark) < 60, 'при обновлении пульта звук не шёл из двух окон');
  ok(!(await pv(page)).attr, 'у обновлённого пульта нет своего видео');
  // то же окно показа после обновления пульта: состояние, кадр и управление
  const u0 = await ui(page);
  ok(u0.mode === 'both' && u0.pos.includes('Лекция 2') && u0.pp === 'Пауза', 'обновлённый пульт показывает набор, лекцию и состояние прежнего окна показа');
  near(await now(page), L(0).dur + (await sv(pop)).t, 1.5, 'время обновлённого пульта равно времени окна показа');
  ok(await until(async () => await mirrorInk(page) > 1000, 4000), 'кадр-пульт после обновления рисует картинку прежнего окна');
  await page.click('#pp');
  ok(await until(async () => (await sv(pop)).paused, 2500), 'обновлённый пульт ставит прежнее окно показа на паузу');
  await page.keyboard.press('Space');
  ok(await playingIn2(pop), 'и запускает его пробелом');
  const tR = (await sv(pop)).t, iR = L(1).slides.filter(x => x.t <= tR + 0.05).length - 1; // слайд до нажатия – по времени видео
  await page.keyboard.press('ArrowRight');
  ok(await posHas(page, 'Лекция 2 · слайд ' + L(1).slides[iR + 1].n), 'стрелка на обновлённом пульте: ровно следующий слайд');
  await settled(() => sv(pop));
  near((await sv(pop)).t, L(1).slides[iR + 1].t, 1.5, 'и прежнее окно показа на его начале');
  // второе обновление: пробел нажат сразу, пока окно показа могло не успеть подключиться
  const mark2 = stamp();
  await page.reload();
  await page.keyboard.press('Space');
  ok(await until(async () => (await ui(page)).console, 6000), 'после второго обновления страница снова пульт');
  await sleep(600);
  ok(overlap(page.context(), mark2) < 60, 'пробел сразу после обновления пульта не дал звука из двух окон');
  ok(!(await pv(page)).attr, 'пробел сразу после обновления не запустил видео страницы');
  if ((await sv(pop)).paused) await page.keyboard.press('Space'); // пробел успел дойти до окна показа как пауза: это его обычное действие
  ok(await playingIn2(pop), 'показ в окне идёт');
  // два обновления подряд, затем сразу пробел
  const mark3 = stamp();
  await page.reload({ waitUntil: 'commit' });
  await page.reload();
  await page.keyboard.press('Space');
  ok(await until(async () => (await ui(page)).console, 6000), 'после двух обновлений подряд страница снова пульт');
  await sleep(600);
  ok(overlap(page.context(), mark3) < 60 && !(await pv(page)).attr, 'два обновления подряд и пробел не дали звука на странице');
  if ((await sv(pop)).paused) await page.keyboard.press('Space');
  ok(await playingIn2(pop), 'показ в окне идёт после двух обновлений');
  // сразу после обновления и подключения: возврат на страницу и немедленная пауза
  await page.reload();
  ok(await until(async () => (await ui(page)).console, 6000), 'страница снова пульт');
  await page.click('#pop');
  ok(await until(async () => !(await ui(page)).console, 3000), 'видео возвращено на страницу сразу после обновления');
  ok(await playingOn(page), 'видео идёт на странице');
  await page.click('#pp');
  ok(await until(async () => (await pv(page)).paused, 1000), 'пауза сразу после возврата действует без ожидания');
  await page.click('#pp');
  ok(await playingOn(page), 'и пуск тоже');
  const popB = await openScreen(page);
  ok(await playingIn2(popB), 'окно показа открыто снова');
  pop = popB;
  const u = await ui(page);
  ok(u.mode === 'both' && u.pos.includes('Лекция 2') && u.pp === 'Пауза', 'пульт показывает набор, лекцию и состояние окна показа');
  near(await now(page), L(0).dur + (await sv(pop)).t, 1.5, 'время пульта равно времени окна показа');
  await page.click('#pp');
  ok(await until(async () => (await sv(pop)).paused, 2500), 'обновлённый пульт управляет окном показа: пауза');
  await page.keyboard.press('Space');
  ok(await playingIn2(pop), 'и пуск');
  ok(await until(async () => await mirrorInk(page) > 1000, 4000), 'кадр-пульт снова показывает картинку');
  const t2 = (await sv(pop)).t;
  await page.click('#pop');
  ok(await until(() => pop.isClosed(), 4000), '«Вернуть» после обновления закрывает окно показа');
  ok(await playingOn(page), 'видео идёт на странице');
  const p = await pv(page);
  ok(isLec(p, 1) && p.t >= t2 - 0.5 && p.t < t2 + 6, 'с того же места');
});

// После обновления пульта окно показа подключается не мгновенно. Здесь подключение придержано нарочно:
// страница должна ждать окно, не запускать своё видео и помнить об ожидании при повторном обновлении.
scenario('console-reload-wait', async () => {
  const init = () => {
    let real;
    Object.defineProperty(window, '__rvAttach', { configurable: true, get() { return sessionStorage.getItem('qa-hold') ? undefined : real; }, set(v) { real = v; } });
  };
  const { page } = await open('#both', { init });
  await seekUI(page, L(0).dur + 10);
  await page.click('#pp');
  ok(await playingOn(page), 'видео идёт');
  const pop = await openScreen(page);
  ok(await playingIn2(pop), 'показ идёт в окне');
  const waitingNote = async () => /Ищу открытое окно показа/.test(await page.locator('#pophelp').innerText());
  for (const round of ['после обновления', 'после второго обновления подряд']) {
    const mark = stamp();
    await page.evaluate(() => sessionStorage.setItem('qa-hold', '1'));
    await page.reload();
    await page.waitForFunction(() => { const v = document.getElementById('v'); return v && v.readyState >= 1; }, null, { timeout: 30000 });
    ok(await waitingNote(), `${round}: страница сообщает, что ищет открытое окно показа`);
    await page.keyboard.press('Space');
    await page.click('#pp');
    await clickFrame(page);
    await sleep(500);
    const p = await pv(page);
    ok(p.paused && !(await ui(page)).console, `${round}: пока окно не подключилось, пуск на странице не действует`);
    ok(overlap(page.context(), mark) < 60, `${round}: звук не пошёл из двух окон`);
    ok(!(await sv(pop)).paused, `${round}: показ в окне продолжается`);
  }
  await page.evaluate(() => sessionStorage.removeItem('qa-hold'));
  ok(await until(async () => (await ui(page)).console, 3000), 'когда подключение разрешено, страница становится пультом');
  ok(!(await waitingNote()), 'сообщение об ожидании убрано');
  await page.click('#pp');
  ok(await until(async () => (await sv(pop)).paused, 2500), 'пульт сразу управляет окном показа');
  // окно показа закрыли, пока страница его ждала: через 2,5 с пуск на странице снова действует
  await page.evaluate(() => sessionStorage.setItem('qa-hold', '1'));
  await page.reload();
  await page.waitForFunction(() => { const v = document.getElementById('v'); return v && v.readyState >= 1; }, null, { timeout: 30000 });
  await pop.close();
  ok(await until(async () => !(await waitingNote()), 4000), 'ожидание закончилось само');
  await page.click('#pp');
  ok(await playingOn(page), 'после ожидания видео запускается на странице');
  ok(isLec(await pv(page), 1), 'с той же лекции');
});

scenario('screen-reload', async () => {
  const { page } = await open('');
  await seekUI(page, 30);
  await page.click('#pp');
  const pop = await openScreen(page);
  ok(await playingIn2(pop), 'показ идёт в окне');
  const mark = stamp();
  const t1 = (await sv(pop)).t;
  await pop.reload();
  ok(await until(async () => { try { return (await ui(page)).console && !(await sv(pop)).paused; } catch { return false; } }, 8000 * K()), 'после обновления окна показа показ снова идёт в нём');
  ok(await playingIn2(pop), 'время в окне показа растёт');
  const s = await sv(pop);
  ok(s.t >= t1 - 0.5 && s.t < t1 + 10, 'показ продолжился с того же места');
  ok(overlap(page.context(), mark) < 60, 'при обновлении окна показа звук не шёл из двух окон');
  ok(!(await pv(page)).attr, 'видео на странице снято');
});

scenario('popup-blocked', async () => {
  const { page } = await open('', { init: () => { window.open = () => null; } });
  await page.click('#pp');
  ok(await playingOn(page), 'видео идёт на странице');
  await page.click('#pop');
  await sleep(600);
  const help = await page.locator('#pophelp').innerText();
  ok(/заблокировал всплывающие окна/.test(help) && await page.locator('#pophelp').isVisible(), 'при блокировке всплывающих окон показано понятное сообщение');
  const u = await ui(page);
  ok(!u.console && u.pop === 'Открыть видео в отдельном окне', 'страница осталась обычной');
  ok(await playingOn(page) && await audible([page]) === 1, 'видео на странице продолжает идти со звуком');
  await page.click('#pp');
  ok(await until(async () => (await pv(page)).paused, 2500), 'плеер на странице по-прежнему управляется');
});

scenario('autoplay-blocked', async () => {
  // Правило браузера «звук только после нажатия в этом окне» воспроизводится подменой play() в окне показа.
  const init = () => {
    if (window.__playGuard) return;
    window.__playGuard = true;
    const orig = HTMLMediaElement.prototype.play;
    let pressed = false;
    for (const n of ['pointerdown', 'keydown']) window.addEventListener(n, e => { if (e.isTrusted) pressed = true; }, true);
    HTMLMediaElement.prototype.play = function () {
      if (/screen=1/.test(location.search) && !pressed) return Promise.reject(new DOMException('нужен щелчок', 'NotAllowedError'));
      return orig.call(this);
    };
  };
  const { page } = await open('', { init });
  await page.click('#pp');
  ok(await playingOn(page), 'видео идёт на странице');
  const pop = await openScreen(page);
  ok(await until(() => pop.locator('#sbegin').isVisible(), 4000), 'окно показа без права на звук показывает кнопку «Начать показ»');
  ok((await sv(pop)).paused, 'видео в окне показа ждёт нажатия');
  const u = await ui(page);
  ok(u.pp === 'Пуск' && /окне показа/.test(u.status), 'пульт показывает паузу и подсказку нажать в окне показа');
  ok(await audible([page, pop]) === 0, 'пока окно ждёт нажатия, ничего не звучит');
  await pop.click('#sbegin');
  ok(await playingIn2(pop), '«Начать показ» запускает видео');
  ok(await until(async () => { const x = await ui(page); return x.pp === 'Пауза' && x.status === ''; }, 2500), 'пульт показывает, что показ идёт');
  ok(!(await pop.locator('#sbegin').isVisible()), 'кнопка «Начать показ» убрана');
});

// Настоящее правило автозапуска браузера. Инструмент проверки при каждом чтении состояния окна даёт ему
// «нажатие пользователя», поэтому здесь окно показа не трогается вовсе: всё читается со страницы-пульта.
scenario('autoplay-real', async () => {
  const { page } = await open('#both');
  const d1 = L(0).dur;
  await seekUI(page, d1 - 12);
  await page.click('#pp');
  ok(await playingOn(page), 'видео идёт на странице');
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.click('#pop')]);
  ok(await until(async () => (await ui(page)).console, 8000 * K()), 'страница стала пультом');
  await sleep(2500 * KS());
  let u = await ui(page);
  const a = await now(page); await sleep(1600); const b = await now(page);
  if (u.pp === 'Пауза') {
    console.log('  браузер разрешил звук в окне показа без нажатия в нём');
    ok(b > a, 'показ в нетронутом окне идёт: время на пульте растёт');
    ok(u.status === '' || u.status === 'Загрузка видео…', 'пульт не показывает лишних сообщений');
  } else {
    console.log('  браузер не разрешил звук в окне показа без нажатия в нём');
    ok(/окне показа/.test(u.status), 'пульт объясняет, что нужно нажать в окне показа');
    ok(b === a, 'показ стоит, время на пульте не идёт');
    const vp = pop.viewportSize() || { width: 1280, height: 720 };
    await pop.mouse.click(vp.width / 2, vp.height / 2);
    ok(await until(async () => (await ui(page)).pp === 'Пауза', 4000), 'после нажатия в окне показа показ пошёл');
  }
  ok(await audible([page]) === 0, 'на странице-пульте ничего не звучит');
  // стык лекций в окне, где не было ни одного нажатия (или было одно, если браузер его потребовал)
  ok(await until(async () => (await ui(page)).pos.includes('Лекция 2 · слайд 24'), 25000 * K()), 'показ дошёл до лекции 2');
  await sleep(2500 * KS());
  u = await ui(page);
  const c = await now(page); await sleep(1600); const d = await now(page);
  if (u.pp === 'Пауза') ok(d > c && c >= Math.floor(d1), 'лекция 2 идёт сама, без нажатий');
  else {
    console.log('  на стыке лекций браузер потребовал нажатия в окне показа');
    ok(/окне показа/.test(u.status), 'на стыке пульт объясняет, что нужно нажать в окне показа');
  }
});

scenario('mode-switch-screen', async () => {
  const { page } = await open('');
  await seekUI(page, 60);
  await page.click('#pp');
  const pop = await openScreen(page);
  ok(await playingIn2(pop), 'показ лекции 1 идёт в окне');
  const t0 = (await sv(pop)).t;
  await page.click('.choices button[data-mode="both"]');
  ok(await until(async () => (await ui(page)).mode === 'both', 2500), 'набор сменён на «обе» при открытом окне');
  let s = await sv(pop);
  ok(isLec(s, 0) && !s.paused && s.t >= t0 - 0.5 && s.t < t0 + 5, 'показ лекции 1 не прервался');
  near(await total(page), Math.floor(L(0).dur + L(1).dur), 1, 'общая шкала стала суммой лекций');
  near(await now(page), (await sv(pop)).t, 1.5, 'время пульта равно времени окна показа');
  await page.click('.choices button[data-mode="l2"]');
  ok(await until(async () => isLec(await sv(pop), 1), 6000 * K()), 'набор «лекция 2»: окно показа загрузило лекцию 2');
  await settled(() => sv(pop));
  s = await sv(pop);
  const u = await ui(page);
  ok(s.paused && s.t < 1, 'новая лекция ждёт пуска с начала');
  ok(u.mode === 'l2' && u.pp === 'Пуск' && u.pos.includes('Лекция 2 · слайд 24'), 'пульт: лекция 2, слайд 24, «Пуск»');
  ok(await audible([page, pop]) === 0, 'ничего не звучит');
  await page.keyboard.press('Space');
  ok(await playingIn2(pop), 'пробел на пульте запускает лекцию 2 в окне показа');
  // набор сменили при открытом окне, показ досмотрели и вернули на страницу
  await seekUI(page, L(1).dur - 2.5);
  ok(await until(async () => (await ui(page)).pp === 'С начала', 15000 * K()), 'лекция 2 досмотрена в окне показа');
  await page.click('#pop');
  ok(await until(() => pop.isClosed(), 4000), 'окно показа закрыто');
  const ur = await ui(page);
  ok(!ur.console && ur.mode === 'l2' && ur.pp === 'С начала', `завершённый показ вернулся на страницу завершённым (получено ${ur.mode}, ${ur.pp})`);
  ok(isLec(await pv(page), 1), 'на странице файл лекции 2');
  await page.click('#pp');
  ok(await until(async () => { const v = await pv(page); return isLec(v, 1) && !v.paused && v.t < 8; }, 10000 * K()), '«С начала» запускает лекцию 2 с начала');
  await page.context().close();
  // то же, когда страница до передачи стояла на второй лекции набора «обе» (второй по счёту в наборе)
  const two = await open('#both');
  await seekUI(two.page, L(0).dur + 10);
  await settled(() => pv(two.page));
  const pop2 = await openScreen(two.page);
  await two.page.click('.choices button[data-mode="l2"]');
  ok(await until(async () => (await ui(two.page)).mode === 'l2', 2500), 'в окне показа выбран одиночный набор «лекция 2»');
  await seekUI(two.page, L(1).dur - 2.5);
  await two.page.click('#pp');
  ok(await until(async () => (await ui(two.page)).pp === 'С начала', 15000 * K()), 'лекция 2 досмотрена в окне показа');
  await pop2.close();
  ok(await until(async () => { const x = await ui(two.page); return !x.console && x.mode === 'l2' && x.pp === 'С начала'; }, 4000), 'завершённый одиночный набор вернулся на страницу, стоявшую на второй лекции набора «обе»');
  ok(isLec(await pv(two.page), 1) && !!(await pv(two.page)).attr, 'видео страницы на месте: файл лекции 2');
  near(await now(two.page), L(1).dur, 1.5, 'время равно длительности лекции 2');
  await two.page.click('#pp');
  ok(await until(async () => { const v = await pv(two.page); return isLec(v, 1) && !v.paused && v.t < 8; }, 10000 * K()), 'и «С начала» запускает её с начала');
});

scenario('slow-network', async () => {
  if (slowNet) { console.log('  пропущено: медленная сеть воспроизводится только на заглушках'); return SKIP; }
  net.slow = true;
  try {
    const ctx = await newContext();
    const page = await ctx.newPage(); watch(page);
    await page.goto(base);
    await page.waitForFunction(() => document.getElementById('v').readyState >= 1, null, { timeout: 30000 });
    const pop = await openScreen(page);
    await page.click('#pp');
    ok(await until(async () => { const x = await ui(page); return x.status === 'Загрузка видео…' && x.pp === 'Пауза'; }, 8000), 'пока видео не подгрузилось, пульт пишет «Загрузка видео…», показ запущен');
    let s = await sv(pop);
    ok(!s.paused, 'окно показа запущено и ждёт данных, как и показывает пульт');
    near(await now(page), s.t, 1.5, 'время пульта равно времени окна показа во время загрузки');
    ok(await until(async () => (await pop.locator('#snote').innerText()) === 'Загружается видео…', 5000), 'окно показа пишет «Загружается видео…»');
    // перемотка и два быстрых шага по слайдам, пока сеть стоит
    const n0 = +/слайд (\d+)/.exec((await ui(page)).pos)[1];
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    ok(await posHas(page, 'слайд ' + (n0 + 2)), 'два нажатия вправо во время загрузки – два слайда');
    near(await now(page), L(0).slides[n0 + 1].t, 1.5, 'пульт показывает время цели перемотки');
    ok((await sv(pop)).seeking && (await ui(page)).status === 'Загрузка видео…', 'перемотка ещё не выполнена, пульт пишет о загрузке');
    await page.click('#pp');
    ok(await until(async () => (await sv(pop)).paused && (await ui(page)).pp === 'Пуск', 2500), 'пауза во время загрузки: оба окна на паузе');
    ok(await until(async () => (await pop.locator('#snote').innerText()) === 'Загружается видео…', 5000), 'на паузе окно показа тоже пишет, что видео загружается');
    await page.click('#pp');
    ok(await until(async () => !(await sv(pop)).paused && (await ui(page)).pp === 'Пауза', 2500), 'пуск во время загрузки: оба окна согласны');
    ok(await audible([page]) === 0, 'на странице-пульте ничего не звучит');
    release();
    ok(await playingIn2(pop, 15000), 'когда сеть вернулась, показ пошёл');
    s = await sv(pop);
    ok(s.t >= L(0).slides[n0 + 1].t - 0.5 && s.t < L(0).slides[n0 + 1].t + 20, 'показ пошёл с выбранного слайда');
    near(await now(page), (await sv(pop)).t, 1.5, 'время пульта равно времени окна показа');
    ok(await until(async () => (await ui(page)).status === '', 4000), 'сообщение о загрузке убрано');
    // показ досмотрен до конца, затем на медленной сети выбран слайд другой лекции
    await page.click('.choices button[data-mode="both"]');
    await seekUI(page, L(0).dur + L(1).dur - 2.5);
    ok(await until(async () => (await ui(page)).pp === 'С начала', 15000), 'набор «обе» досмотрен');
    ok((await pop.locator('#snote').innerText()) === 'Показ завершён.', 'окно показа пишет о завершении');
    ok(await mirrorInk(page) > 1000, 'на кадре пульта последний кадр лекции 2');
    net.slow = true;
    await page.locator('#chap li[data-lec="1"][data-k="9"] button').click();
    ok(await posHas(page, 'Лекция 1 · слайд 10'), 'пульт перешёл к слайду 10 лекции 1');
    ok(await until(async () => (await pop.locator('#snote').innerText()) === '', 1200), 'прежнее сообщение «Показ завершён.» убрано из окна показа сразу');
    ok(await until(async () => await mirrorInk(page) === 0, 1200), 'кадр прежней лекции убран с пульта сразу');
    ok(await until(async () => (await pop.locator('#snote').innerText()) === 'Загружается видео…', 4000), 'затем окно показа пишет, что видео загружается');
    ok((await ui(page)).status === 'Загрузка видео…' && (await ui(page)).pp === 'Пуск', 'пульт: загрузка, показ на паузе');
    release();
    ok(await until(async () => await mirrorInk(page) > 1000 && (await pop.locator('#snote').innerText()) === '', 8000), 'когда сеть вернулась, кадр новой лекции на пульте, сообщение убрано');
    near((await sv(pop)).t, L(0).slides[9].t, 1.5, 'окно показа на выбранном слайде');
  } finally { release(); }
});

scenario('media-error', async () => {
  if (slowNet) { console.log('  пропущено: сбой загрузки воспроизводится только на заглушках'); return SKIP; }
  net.broken = true;
  try {
    const ctx = await newContext();
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(current + ': ' + e.message));
    await page.goto(base + '#l1-slide-4');
    ok(await until(async () => /Видео не загрузилось/.test((await ui(page)).status), 8000), 'сбой загрузки: понятное сообщение');
    let u = await ui(page);
    ok(u.pp === 'Повторить' && u.pos.includes('слайд 4'), 'кнопка «Повторить», слайд прежний');
    net.broken = false;
    await page.click('#pp');
    ok(await playingOn(page), '«Повторить» загружает видео и запускает его');
    ok((await pv(page)).t >= L(0).slides[3].t - 0.5, 'видео продолжилось с того же слайда');
    ok(await until(async () => (await ui(page)).status === '', 3000), 'сообщение о сбое убрано');
    // окно показа: лекция 1 на кадре пульта, затем файл лекции 2 недоступен
    const pop = await openScreen(page);
    ok(await until(async () => await mirrorInk(page) > 1000, 5000), 'кадр-пульт показывает лекцию 1');
    net.broken = true;
    await page.click('.choices button[data-mode="l2"]');
    ok(await until(async () => /Видео не загрузилось/.test((await ui(page)).status) && (await ui(page)).pp === 'Повторить', 8000), 'сбой загрузки в окне показа виден на пульте: сообщение и «Повторить»');
    ok(await until(async () => await mirrorInk(page) === 0, 3000), 'кадр прежней лекции с пульта убран');
    ok(/Видео не загрузилось/.test(await pop.locator('#snote').innerText()), 'окно показа тоже сообщает о сбое');
    net.broken = false;
    await page.click('#pp');
    ok(await playingIn2(pop), '«Повторить» на пульте запускает лекцию 2 в окне показа');
    ok(await until(async () => await mirrorInk(page) > 1000, 5000), 'кадр-пульт показывает лекцию 2');
    // завершённый показ и недоступный файл: кнопка и действие согласованы
    await seekUI(page, L(1).dur - 2.5);
    ok(await until(async () => (await ui(page)).pp === 'С начала', 15000), 'лекция 2 досмотрена');
    net.broken = true;
    await page.click('#pop');
    ok(await until(async () => { const x = await ui(page); return !x.console && x.pp === 'Повторить' && /Видео не загрузилось/.test(x.status); }, 8000), 'возврат завершённого показа при недоступном файле: «Повторить», а не «С начала»');
  } finally { net.broken = false; }
});

scenario('two-tabs', async () => {
  const { page, ctx } = await open('');
  await page.click('#pp');
  ok(await playingOn(page), 'первая вкладка играет');
  const other = await ctx.newPage(); watch(other);
  await other.goto(base);
  await other.waitForFunction(() => document.getElementById('v').readyState >= 1, null, { timeout: 30000 });
  await other.click('#pp');
  ok(await playingOn(other), 'вторая вкладка играет');
  ok(await until(async () => (await pv(page)).paused, 3000), 'первая вкладка сама встала на паузу');
  ok(await audible([page, other]) === 1, 'звучит только одна вкладка');
  ok((await ui(page)).pp === 'Пуск', 'кнопка первой вкладки показывает «Пуск»');
});

scenario('version-mismatch', async () => {
  const { page, ctx } = await open('');
  const stray = await ctx.newPage(); watch(stray);
  await stray.goto(base.split('#')[0] + '?screen=1');
  ok(await until(async () => /обновите страницу с видео/.test(await stray.locator('#snote').innerText()), 3000), 'окно показа без метки версии просит обновить страницу');
  await stray.close();
  const [old] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => { window.open(location.pathname + '?screen=1&b=000000000000', 'old-screen', 'popup,width=800,height=500'); })]);
  ok(await until(async () => /обновите страницу с видео/.test(await old.locator('#snote').innerText()), 3000), 'окно показа от другой версии страницы просит обновить её');
  await sleep(1200);
  ok(!(await ui(page)).console, 'страница не стала пультом чужой версии');
  await page.click('#pp');
  ok(await playingOn(page), 'плеер на странице работает');
  ok(await audible([page, old]) === 1, 'звучит одно видео');
  const lone = await ctx.newPage(); watch(lone);
  const build = await page.evaluate(() => JSON.parse(document.getElementById('vdata').textContent).build);
  await lone.goto(base.split('#')[0] + '?screen=1&b=' + build);
  ok(await until(async () => /Это окно показа/.test(await lone.locator('#snote').innerText()), 8000), 'окно показа без страницы-пульта объясняет, как его открыть');
  ok(!(await sv(lone)).attr, 'и ничего не загружает');
});

scenario('build-change', async () => {
  if (liveUrl) { console.log('  пропущено: смена сборки воспроизводится только на локальном сервере'); return SKIP; }
  const keep = site.html;
  try {
    const { page } = await open('');
    await page.click('#pp');
    const pop = await openScreen(page);
    ok(await playingIn2(pop), 'показ идёт в окне');
    // на сервере появилась новая сборка страницы; пульт обновили, окно показа осталось от прежней
    const m = /"build":"([0-9a-f]{12})"/.exec(keep);
    site.html = keep.replace(m[0], '"build":"' + m[1].split('').reverse().join('') + '"');
    ok(site.html !== keep, 'на сервере другая сборка');
    await page.reload();
    ok(await until(async () => /другой версии страницы/.test(await page.locator('#pophelp').innerText()), 4000), 'обновлённая страница сообщает, что окно показа от другой версии');
    ok(await until(async () => /обновите страницу с видео/.test(await pop.locator('#snote').innerText()), 4000), 'окно показа от прежней сборки просит открыть его заново');
    ok(!(await ui(page)).console, 'страница не стала пультом окна от другой сборки');
    ok((await pv(page)).paused, 'видео страницы стоит на паузе');
    ok(await audible([page]) === 0, 'страница сама не зазвучала');
  } finally { site.html = keep; }
});

scenario('themes-layout', async () => {
  const sizes = [['desktop', 1440, 900, false], ['tablet', 854, 1280, true], ['phone', 390, 844, true]];
  const contrast = p => p.evaluate(() => {
    const lum = c => { const m = c.match(/[\d.]+/g).map(Number); const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    const bgOf = e => { for (; e; e = e.parentElement) { const b = getComputedStyle(e).backgroundColor; if (b && !/rgba\(0, 0, 0, 0\)|transparent/.test(b)) return b; } return 'rgb(255,255,255)'; };
    const out = {};
    for (const id of ['pp', 'prev', 'pop', 'mute', 'tm', 'pos', 'nowh']) {
      const e = document.getElementById(id), a = lum(getComputedStyle(e).color), b = lum(bgOf(e));
      out[id] = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }
    return out;
  });
  for (const [name, w, h, touch] of sizes) {
    for (const theme of ['light', 'dark']) {
      const { page, ctx } = await open('#both', { viewport: { width: w, height: h }, context: touch ? { hasTouch: true, isMobile: name === 'phone' } : {} });
      await page.evaluate(t => { document.documentElement.setAttribute('data-theme', t); }, theme);
      ok(await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth) <= 1, `${name}/${theme}: нет прокрутки вбок`);
      const out = await page.evaluate(() => ['pp', 'prev', 'next-b', 'seek', 'pop', 'mute', 'vol', 'tm'].filter(id => { const r = document.getElementById(id).getBoundingClientRect(); return !(r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1); }));
      ok(out.length === 0, `${name}/${theme}: органы управления помещаются по ширине (${out.join(', ')})`);
      const c = await contrast(page), low = Object.entries(c).filter(([, x]) => x < 4.5).map(([k, x]) => k + '=' + x.toFixed(1));
      ok(low.length === 0, `${name}/${theme}: контраст надписей не ниже 4,5 (${low.join(', ')})`);
      if (touch) {
        const b = await frameBox(page);
        await page.touchscreen.tap(b.x, b.y);
        ok(await playingOn(page), `${name}/${theme}: касание кадра запускает видео`);
        await sleep(700); // второе касание раньше полусекунды браузер считает двойным: это переход во весь экран
        await page.touchscreen.tap(b.x, b.y);
        ok(await until(async () => (await pv(page)).paused, 2500), `${name}/${theme}: второе касание ставит паузу`);
      } else {
        // органы управления «видны», когда панель непрозрачна и принимает мышь
        const shown = () => page.evaluate(() => { const c = getComputedStyle(document.getElementById('ctl')); return +c.opacity > 0.99 && c.pointerEvents !== 'none'; });
        const hidden = () => page.evaluate(() => { const c = getComputedStyle(document.getElementById('ctl')); return +c.opacity < 0.01 && c.pointerEvents === 'none'; });
        await page.keyboard.press('KeyF');
        ok(await until(() => page.evaluate(() => document.fullscreenElement && document.fullscreenElement.id === 'player'), 3000), `${name}/${theme}: F на странице открывает плеер во весь экран`);
        await page.mouse.move(400, 300);
        ok(await until(async () => await shown() && await page.locator('#seek').isVisible() && await page.locator('#vol').isVisible() && await page.locator('#pp').isVisible(), 2000), `${name}/${theme}: во весь экран видны полоса времени, звук и «Пуск»`);
        ok(!(await page.locator('#pop').isVisible()), `${name}/${theme}: во весь экран нет кнопки отдельного окна`);
        ok((await page.locator('#fs').innerText()) === 'Выйти из полного экрана', `${name}/${theme}: кнопка полного экрана называет обратное действие`);
        const fr = await page.locator('#frame').boundingBox();
        ok(fr.width >= w - 1 && fr.height >= h - 1, `${name}/${theme}: кадр занимает весь экран (${Math.round(fr.width)}×${Math.round(fr.height)})`);
        await clickSeek(page, 0.25);
        await settled(() => pv(page));
        near((await pv(page)).t, (L(0).dur + L(1).dur) * 0.25, (L(0).dur + L(1).dur) * 0.04, `${name}/${theme}: перемотка во весь экран работает`);
        await page.click('#pp');
        ok(await playingOn(page), `${name}/${theme}: «Пуск» во весь экран работает`);
        await page.mouse.move(402, 302);
        ok(await until(hidden, 6000), `${name}/${theme}: во время показа органы управления сами прячутся`);
        await page.evaluate(() => { document.getElementById('status').textContent = 'Загрузка видео…'; });
        ok(await page.locator('#status').isVisible() && await page.evaluate(() => +getComputedStyle(document.getElementById('status')).opacity === 1), `${name}/${theme}: сообщение плеера остаётся видимым, когда органы управления спрятаны`);
        await page.evaluate(() => { document.getElementById('status').textContent = ''; });
        await page.mouse.move(420, 320);
        ok(await until(shown, 2000), `${name}/${theme}: движение мыши возвращает органы управления`);
        await shot(page, `page-full-${name}-${theme}`);
        // пока полосу времени держат мышью, органы не прячутся и цель перемотки не теряется
        const sb = await page.locator('#seek').boundingBox();
        await page.mouse.move(sb.x + sb.width * 0.5, sb.y + sb.height / 2);
        await page.mouse.down();
        await page.mouse.move(sb.x + sb.width * 0.6, sb.y + sb.height / 2, { steps: 4 });
        await sleep(5500);
        ok(await shown(), `${name}/${theme}: пока полосу времени держат, органы управления не прячутся`);
        ok(await page.locator('#goto').isVisible(), `${name}/${theme}: цель перемотки всё ещё показана`);
        await page.mouse.up();
        await sleep(2500);
        ok(await shown(), `${name}/${theme}: через две с половиной секунды после отпускания органы управления ещё видны`);
        ok(await until(hidden, 2500), `${name}/${theme}: а после трёх секунд покоя прячутся`);
        await settled(() => pv(page));
        const afterDrag = (await pv(page)).t;
        ok(isLec(await pv(page), 1) && afterDrag > (L(0).dur + L(1).dur) * 0.56 - L(0).dur && afterDrag < (L(0).dur + L(1).dur) * 0.64 - L(0).dur + 8, `${name}/${theme}: после отпускания перемотка выполнена к выбранному месту`);
        // щелчок неподвижной мышью над спрятанной панелью: нажатие приходит на кадр, отпускание – уже на панель
        await page.mouse.move(w - 40, h - 20);
        ok(await until(hidden, 6000), `${name}/${theme}: мышь над нижним краем, органы спрятаны`);
        await page.mouse.down(); await page.mouse.up();
        ok(await until(async () => (await pv(page)).paused, 2500), `${name}/${theme}: щелчок над спрятанной панелью ставит паузу`);
        await sleep(600);
        ok(await hidden(), `${name}/${theme}: щелчок неподвижной мышью панель не показывает, низ кадра открыт и на паузе`);
        await page.mouse.down(); await page.mouse.up();
        ok(await playingOn(page), `${name}/${theme}: второй такой щелчок запускает показ`);
        // щелчок с дрожанием руки: между нажатием и отпусканием мышь сдвинулась на пиксель, панель успела появиться
        await sleep(3600);
        ok(await hidden(), `${name}/${theme}: органы снова спрятаны`);
        await page.mouse.down();
        await page.mouse.move(w - 41, h - 21);
        await page.mouse.up();
        ok(await until(async () => (await pv(page)).paused, 2500), `${name}/${theme}: щелчок с небольшим сдвигом мыши над спрятанной панелью всё равно ставит паузу`);
        await page.mouse.move(w - 40, h - 20);
        ok(await until(shown, 1500), `${name}/${theme}: панель показана`);
        await page.mouse.down(); await page.mouse.up();
        ok(await playingOn(page), `${name}/${theme}: щелчок по свободному месту показанной панели – тоже щелчок по картинке`);
        await page.mouse.move(w - 40, h - 20);
        ok(await until(hidden, 6000), `${name}/${theme}: органы спрятались`);
        // двойной щелчок там же: выход из полного экрана, показ продолжается
        await sleep(700);
        await page.mouse.down(); await page.mouse.up();
        await page.mouse.down({ clickCount: 2 }); await page.mouse.up({ clickCount: 2 });
        ok(await until(() => page.evaluate(() => !document.fullscreenElement), 3000), `${name}/${theme}: двойной щелчок над спрятанной панелью выводит из полного экрана`);
        await sleep(500);
        ok(await playingOn(page), `${name}/${theme}: и не останавливает показ`);
        // нажатие на кнопке панели, отпускание на кадре: действие кнопки отменено, показ не тронут
        await page.keyboard.press('KeyF');
        ok(await until(() => page.evaluate(() => document.fullscreenElement && document.fullscreenElement.id === 'player'), 3000), `${name}/${theme}: снова во весь экран`);
        await page.mouse.move(300, 200);
        ok(await until(shown, 2000), `${name}/${theme}: органы управления видны`);
        const mb = await page.locator('#mute').boundingBox();
        await page.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2);
        await page.mouse.down();
        await page.mouse.move(400, 250, { steps: 3 });
        await page.mouse.up();
        await sleep(500);
        const pc = await pv(page);
        ok(!pc.paused && !pc.muted, `${name}/${theme}: отменённое нажатие кнопки не меняет ни звук, ни показ`);
        await page.mouse.move(402, 302);
        // клавиатура: полоса времени в фокусе, органы спрятались, первая же стрелка перематывает на 10 с, а не листает слайд
        await page.focus('#seek');
        await page.keyboard.press('ArrowLeft');
        ok(await until(hidden, 6000), `${name}/${theme}: при фокусе с клавиатуры органы управления тоже прячутся`);
        ok(await page.evaluate(() => document.activeElement.id) === 'seek', `${name}/${theme}: спрятанная полоса времени остаётся в фокусе`);
        const posK = (await ui(page)).pos, tK = (await pv(page)).t;
        await page.keyboard.press('ArrowRight');
        ok(await until(shown, 1500), `${name}/${theme}: клавиша возвращает органы управления`);
        await settled(() => pv(page));
        const dK = (await pv(page)).t - tK;
        ok(dK > 9 && dK < 14, `${name}/${theme}: первая стрелка после скрытия перематывает на 10 секунд (получено ${Math.round(dK * 10) / 10})`);
        // кнопка в фокусе: Enter ставит паузу и после скрытия органов
        await page.focus('#pp');
        ok(await until(hidden, 6000), `${name}/${theme}: органы снова спрятались`);
        await page.keyboard.press('Enter');
        ok(await until(async () => (await pv(page)).paused, 2500), `${name}/${theme}: Enter на спрятанной кнопке в фокусе ставит паузу`);
        ok(await until(shown, 1500), `${name}/${theme}: клавиша показала органы управления`);
        await page.keyboard.press('Enter');
        ok(await playingOn(page), `${name}/${theme}: Enter на кнопке снова запускает`);
        await page.evaluate(() => document.activeElement.blur());
        ok(await until(hidden, 6000), `${name}/${theme}: органы снова спрятались`);
        await page.keyboard.press('Space');
        ok(await until(async () => (await pv(page)).paused, 2500), `${name}/${theme}: пробел при спрятанных органах ставит паузу`);
        await page.keyboard.press('KeyF');
        ok(await until(() => page.evaluate(() => !document.fullscreenElement), 3000), `${name}/${theme}: F ещё раз – выход`);
        const b = await frameBox(page);
        await page.mouse.dblclick(b.x, b.y);
        ok(await until(() => page.evaluate(() => !!document.fullscreenElement), 3000), `${name}/${theme}: двойной щелчок по кадру – во весь экран`);
        await sleep(500);
        ok((await pv(page)).paused, `${name}/${theme}: двойной щелчок не запускает видео`);
        await page.mouse.dblclick(b.x, b.y);
        ok(await until(() => page.evaluate(() => !document.fullscreenElement), 3000), `${name}/${theme}: двойной щелчок ещё раз – выход из полного экрана`);
        await page.click('#fs');
        ok(await until(() => page.evaluate(() => !!document.fullscreenElement), 3000), `${name}/${theme}: кнопка «Во весь экран» работает`);
        await page.click('#fs');
        ok(await until(() => page.evaluate(() => !document.fullscreenElement), 3000), `${name}/${theme}: та же кнопка выводит из полного экрана`);
        ok(await until(async () => (await page.locator('#fs').innerText()) === 'Во весь экран', 1500), `${name}/${theme}: вне полного экрана кнопка снова «Во весь экран»`);
      }
      await shot(page, `page-${name}-${theme}`);
      if (name !== 'phone') {
        const pop = await openScreen(page);
        await page.click('#pp');
        ok(await playingIn2(pop), `${name}/${theme}: показ в окне идёт`);
        await until(async () => await mirrorInk(page) > 1000, 4000);
        ok(await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth) <= 1, `${name}/${theme}: пульт без прокрутки вбок`);
        const tag = await page.evaluate(() => { const e = document.querySelector('.frame .tag'); return e.getClientRects().length > 0; });
        ok(tag, `${name}/${theme}: на кадре пульта есть пометка «без звука»`);
        ok(!(await page.locator('#fs').isVisible()) && await page.locator('#tofront').isVisible(), `${name}/${theme}: на пульте нет «Во весь экран», есть «Показать окно»`);
        await shot(page, `console-${name}-${theme}`);
      }
      await ctx.close();
    }
  }
});

/* ---------- запуск ---------- */
(async () => {
  let server = null;
  if (liveUrl) base = liveUrl;
  else {
    const built = buildLocalPage();
    D = built.data;
    const dir = path.join(os.tmpdir(), 'reverse-video-qa');
    fs.mkdirSync(dir, { recursive: true });
    const stubs = {};
    if (!realSite) for (const l of D.lectures) stubs['/media/stub-' + l.id + '.mp4'] = ensureStub(l, dir);
    site.html = built.html;
    server = await serve(stubs);
    base = 'http://127.0.0.1:' + server.address().port + '/materials/video.html';
    if (argv.includes('--serve')) { console.log('страница: ' + base + '  (остановить: Ctrl+C)'); return; }
  }
  fs.mkdirSync(shots, { recursive: true });
  probeSelfTest();
  try { browser = await chromium.launch({ channel: 'chrome', headless: !headed }); }
  catch (e) { unable('не запустился Google Chrome: ' + e.message.split('\n')[0]); }
  if (liveUrl) {
    const c = await browser.newContext(); const p = await c.newPage(); await p.goto(base);
    D = await p.evaluate(() => JSON.parse(document.getElementById('vdata').textContent)); await c.close();
  }
  const run = scenarios.filter(s => !only.length || only.includes(s.name)), skipped = [];
  let ran = 0;
  const unknown = only.filter(n => !scenarios.some(s => s.name === n));
  if (unknown.length) { console.error('нет сценария: ' + unknown.join(', ')); process.exit(2); }
  for (const s of run) {
    current = s.name; const before = fail; const t0 = Date.now();
    let res;
    try { res = await s.fn(); }
    catch (e) { ok(false, 'сценарий прерван: ' + e.message.split('\n')[0]); }
    if (res === SKIP) { skipped.push(s.name); console.log(`проп ${s.name}`); continue; }
    ran++;
    // Между окнами одной страницы и её окна показа звук не пересекается никогда; у двух независимых
    // вкладок вторая глушит первую по сообщению, на это даётся четверть секунды.
    const worst = Math.max(0, ...browser.contexts().map(c => (sound.has(c) ? overlap(c) : 0)));
    ok(worst < (s.name === 'two-tabs' ? 250 : 60), `за сценарий звук двух видео не пересекался (наибольшее пересечение ${Math.round(worst)} мс)`);
    for (const c of browser.contexts()) await c.close();
    console.log(`${fail === before ? 'ok  ' : 'FAIL'} ${s.name} (${Math.round((Date.now() - t0) / 100) / 10} с)`);
    if (fail && argv.includes('--bail')) break;
  }
  current = 'ошибки в консоли';
  ok(errors.length === 0, 'ошибок страницы нет: ' + errors.slice(0, 5).join(' | '));
  await browser.close();
  if (server) server.close();
  const left = run.length - ran - skipped.length;
  console.log(`Сценариев: ${ran}${skipped.length ? ', пропущено ' + skipped.length + ' (' + skipped.join(', ') + ')' : ''}${left ? ', не запущено после первой ошибки ' + left : ''}. Проверок: ${pass + fail}, прошло ${pass}, упало ${fail}.`);
  if (!ran || pass + fail === 0) unable('ни одного сценария не выполнено');
  if (fail) { console.log(failed.map(x => ' - ' + x).join('\n')); process.exit(1); }
  process.exit(0);
})().catch(e => unable(e.stack || String(e)));
