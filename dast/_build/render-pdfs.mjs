// Print the public HTML with public HTTPS link annotations, without a live deploy.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const domainRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
// PLAYWRIGHT_DIR – если пакет установлен не в _PROJECT этой рабочей копии.
const { chromium } = require(process.env.PLAYWRIGHT_DIR || path.resolve(domainRoot, '../_PROJECT/.browser-node/node_modules/playwright'));
const browser = await chromium.launch({headless:true});
const context = await browser.newContext();
const mime = {'.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
await context.route('**/*', async route => {
  const url = new URL(route.request().url());
  if (url.hostname !== 'dast.pikov.expert') return route.abort();
  const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
  const target = path.resolve(domainRoot, relative);
  if (!target.startsWith(domainRoot + path.sep)) return route.abort();
  try { await route.fulfill({status:200,contentType:mime[path.extname(target)] || 'application/octet-stream',body:await fs.readFile(target)}); }
  catch (error) { missing.push(relative + ': ' + error.code); await route.fulfill({status:404,body:'Not found'}); }
});
// Разделы страницы сверяются с заголовками её Markdown-версии: страница ошибки, чужая или оборванная страница не печатается.
const plain = text => text.replace(/`/g, '').replace(/\s+/g, ' ').trim();
async function expectedSections(name) {
  const text = (await fs.readFile(path.join(domainRoot, 'downloads', name + '.md'), 'utf8')).replace(/^```[\s\S]*?^```/gm, '');
  const sections = [...text.matchAll(/^## (.+)$/gm)].map(m => plain(m[1])).filter(s => s !== 'Содержание');
  if (sections.length < 5) throw new Error(name + '.md: прочитано заголовков ' + sections.length);
  return sections;
}
// Все строки команд методички: у оборванной страницы не хватает хотя бы последних.
const command = line => line.replace(/\s\/\/.*$/, '').trim(); // без пояснений в строке кода
async function expectedCommands(name) {
  if (name === 'pns-dynamic-analysis') return [];
  const text = await fs.readFile(path.join(domainRoot, 'downloads', name + '.md'), 'utf8');
  const lines = [...text.matchAll(/^```\w*\r?\n([\s\S]*?)^```/gm)].flatMap(m => m[1].split(/\r?\n/)).map(command).filter(Boolean);
  if (lines.length < 20) throw new Error(name + '.md: прочитано строк команд ' + lines.length);
  return lines;
}
const missing = [];
const page = await context.newPage();
try {
  const files = [['index.html','pns-dynamic-analysis'], ...['aflpp_fuzzing_windows10_student','libfuzzer_main_cpp_student','fuzzing_bug_fix_demo'].map(x=>['practice/'+x+'.html',x])];
  const printed = [];
  for (const [source, name] of files) {
    const sections = await expectedSections(name);
    const response = await page.goto('https://dast.pikov.expert/' + source, {waitUntil:'networkidle'});
    if (response?.status() !== 200) throw new Error(source + ': страница не открылась, ' + missing.join('; '));
    // Печать всегда светлая, закрытые блоки раскрыты: иначе из PDF пропадут словарь и ответы.
    const closed = await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      document.querySelectorAll('details').forEach(d => { d.open = true; });
      return document.querySelectorAll('details:not([open])').length;
    });
    if (closed) throw new Error(source + ': перед печатью остались закрытые блоки: ' + closed);
    const headings = (await page.locator('main h2, section h2').allTextContents()).map(plain);
    const absent = sections.filter(s => !headings.includes(s));
    if (absent.length) throw new Error(source + ': нет разделов: ' + absent.join('; '));
    // После последнего заголовка тоже должен быть текст: у оборванной страницы заголовки на месте, а раздел пуст.
    const empty = await page.evaluate(() => {
      const heads = [...document.querySelectorAll('main h2, section h2')], size = new Map(heads.map(h => [h, 0]));
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let head = null;
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const own = n.parentElement.closest('h2');
        if (own) head = size.has(own) ? own : null;
        else if (head && n.parentElement.closest('main, section') && !n.parentElement.closest('script, style')) size.set(head, size.get(head) + n.data.trim().length);
      }
      return heads.filter(h => size.get(h) < 40).map(h => h.textContent.trim());
    });
    if (empty.length) throw new Error(source + ': пустые разделы: ' + empty.join('; '));
    const shown = (await page.locator('pre').allTextContents()).flatMap(t => t.split('\n')).map(command);
    const lost = (await expectedCommands(name)).filter(l => !shown.includes(l));
    if (lost.length) throw new Error(source + ': нет строк команд: ' + lost.slice(0, 3).join('; '));
    if (missing.length) throw new Error(source + ': не прочитаны файлы: ' + missing.join('; '));
    printed.push([name, await page.pdf({printBackground:true,preferCSSPageSize:true})]);
  }
  // Файлы заменяются, только когда напечатаны все страницы.
  for (const [name, body] of printed) {
    const target = path.join(domainRoot, 'downloads', name + '.pdf');
    await fs.writeFile(target + '.tmp', body);
    await fs.rename(target + '.tmp', target);
    console.log('PDF OK: ' + name);
  }
} finally { await browser.close(); }
