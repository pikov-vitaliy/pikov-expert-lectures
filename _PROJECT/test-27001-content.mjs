// 27001.pikov.expert: программа и пять ссылок видны без JavaScript, а после запуска сценария на странице один h1.
// Каждая проверка сначала обязана поймать испорченный вариант страницы.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('.', import.meta.url));
const site = join(project, '..', '27001');
const { chromium } = createRequire(import.meta.url)(join(project, '.browser-node', 'node_modules', 'playwright'));
const good = readFileSync(join(site, 'index.html'), 'utf8');
const H1 = 'Информационная безопасность и системы менеджмента ИБ (ISO/IEC 27001)';
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function look(html, javaScriptEnabled, width = 1280) {
  const context = await browser.newContext({ javaScriptEnabled, viewport: { width, height: 900 } });
  try {
    await context.route('**/*', route => (route.request().url() === 'http://site.test/' ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : route.request().url().startsWith('blob:') ? route.continue() : route.abort()));
    const page = await context.newPage();
    await page.goto('http://site.test/', { waitUntil: 'domcontentloaded' });
    if (javaScriptEnabled) {
      // Сценарий заменяет документ, затем страница ещё раз рисует своё содержание: ждём, пока разметка полсекунды не меняется.
      await page.waitForSelector('main[data-smib-root] h1', { timeout: 10_000 });
      let last = '', same = 0;
      for (let i = 0; i < 100 && same < 5; i += 1) {
        await page.waitForTimeout(100);
        const now = await page.evaluate(() => document.body.innerHTML);
        same = now === last ? same + 1 : 0;
        last = now;
      }
      assert.equal(same, 5, 'страница не успокоилась за 10 секунд');
    }
    const visible = async selector => {
      const out = [];
      for (const item of await page.locator(selector).all()) if (await item.isVisible()) out.push(item);
      return out;
    };
    const covered = async item => {
      await item.scrollIntoViewIfNeeded();
      const box = await item.boundingBox();
      return !(await page.evaluate(([x, y, text]) => (document.elementFromPoint(x, y)?.textContent || '').includes(text), [box.x + 8, box.y + 8, ((await item.textContent()) || '').trim().slice(0, 20)]));
    };
    const h1 = await visible('h1');
    const lectures = await visible('a[href^="SMIB-"]');
    const problems = [];
    if (h1.length !== 1) problems.push(`заголовков h1: ${h1.length}`);
    else if ((await h1[0].textContent()).trim() !== H1) problems.push('не тот h1');
    if ((await Promise.all((await visible('main p')).map(p => p.textContent()))).filter(t => t.length > 80).length < 1) problems.push('нет вводного абзаца');
    const hrefs = await Promise.all(lectures.map(a => a.getAttribute('href')));
    if (new Set(hrefs).size !== 5) problems.push(`ссылок на лекции: ${new Set(hrefs).size}`);
    problems.push(...hrefs.filter(href => !existsSync(join(site, href))).map(href => `нет файла ${href}`));
    for (const item of [...h1, ...lectures]) if (await covered(item)) problems.push(`закрыто: ${(await item.textContent()).trim().slice(0, 40)}`);
    const back = await visible('a.brand-back');
    if (back.length !== 1 || (await back[0].getAttribute('href')) !== 'https://pikov.expert/ru/') problems.push('нет ссылки на все материалы');
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) problems.push('горизонтальная прокрутка');
    return problems;
  } finally { await context.close(); }
}

const spoil = (from, to) => {
  assert.ok(good.includes(from), `образец не испортить: ${from.slice(0, 60)}`);
  return good.replace(from, () => to);
};

test('Без JavaScript видны заголовок, вводный абзац и пять лекций', async () => {
  assert.match((await look(spoil('<main class="plain">', '<main class="plain" hidden>'), false)).join('; '), /h1: 0.*ссылок на лекции: 0/);
  assert.match((await look(spoil('<main class="plain">', '<div style="position:fixed;inset:0;z-index:9">заставка</div><main class="plain">'), false)).join('; '), /закрыто/);
  assert.match((await look(spoil('href="SMIB-3-ISMS-risks-audits.html"><b>', 'href="SMIB-3-net.html"><b>'), false)).join('; '), /нет файла SMIB-3-net/);
  for (const width of [390, 1280]) assert.deepEqual(await look(good, false, width), [], String(width));
});

test('После запуска сценария остаётся один h1 и те же пять лекций', async () => {
  assert.match((await look(spoil('\\n  <h1 style=', '\\n  <h1>Лишний заголовок<\\u002Fh1>\\n  <h1 style='), true)).join('; '), /h1: 2/);
  for (const width of [390, 1280]) assert.deepEqual(await look(good, true, width), [], String(width));
});
