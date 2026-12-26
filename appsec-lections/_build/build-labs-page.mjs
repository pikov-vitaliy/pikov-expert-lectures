/*
 * Собирает labs.html из materials/практикум-день-2-набор-заданий.md.
 * Текст заданий правится только в Markdown, страница повторяет его.
 *
 * Запуск:           node _build/build-labs-page.mjs
 * Проверка (CI):    node _build/build-labs-page.mjs --check
 * Другой корень:    добавьте --root <папка сайта>
 *
 * Коды выхода: 0 – страница собрана или совпадает, 1 – устарела,
 * 2 – неверный вызов, 3 – не удалось прочитать или разобрать исходник.
 */
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
let check = false;
let siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--check') check = true;
  else if (args[i] === '--root' && args[i + 1]) { siteRoot = resolve(args[i + 1]); i += 1; }
  else { console.error(`Неизвестный аргумент: ${args[i]}`); process.exit(2); }
}

const SOURCE = 'materials/практикум-день-2-набор-заданий.md';
const SITE_URL = 'https://appsec-lections.pikov.expert/';
const sourcePath = resolve(siteRoot, SOURCE);
const outputPath = resolve(siteRoot, 'labs.html');
const donorPath = resolve(siteRoot, 'quiz.html');

const fail = (message) => { console.error(`${SOURCE}: ${message}`); process.exit(3); };
const read = (path) => {
  try { return readFileSync(path, 'utf8').replace(/\r\n/g, '\n'); }
  catch (error) { console.error(`Не удалось прочитать ${path}: ${error.message}`); return process.exit(3); }
};

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function link(href, label) {
  if (!/^https?:\/\//.test(href)) fail(`ссылка должна быть полной: ${href}`);
  if (href.startsWith(SITE_URL)) {
    const local = href.slice(SITE_URL.length);
    const download = /\.(zip|md)$/.test(local) ? ' download' : '';
    return `<a href="${escapeHtml(local)}"${download}>${label}</a>`;
  }
  // Адрес учебного стенда открывается только у того, кто его запустил: на сайте это текст, а не ссылка.
  if (/^https?:\/\/(?:127\.0\.0\.1|localhost)(?=[:/]|$)/.test(href)) return `<code>${escapeHtml(href)}</code>`;
  return `<a href="${escapeHtml(href)}" rel="noreferrer">${label}</a>`;
}

// Код, ссылки и автоссылки вынимаются первыми, чтобы разметка внутри них не разбиралась.
function inline(text, lineNumber) {
  const kept = [];
  const keep = (html) => { kept.push(html); return `\u0000${kept.length - 1}\u0000`; };
  let rest = text
    .replace(/`([^`]+)`/g, (_, code) => keep(`<code>${escapeHtml(code)}</code>`))
    .replace(/<(https?:\/\/[^>\s]+)>/g, (_, href) => keep(link(href, escapeHtml(href))))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => keep(link(href, escapeHtml(label))));
  if (/[`]|\]\(/.test(rest)) fail(`строка ${lineNumber}: не разобрана разметка: ${text}`);
  rest = escapeHtml(rest)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\s][^*]*)\*/g, '<em>$1</em>');
  if (rest.includes('*')) fail(`строка ${lineNumber}: непарная звёздочка: ${text}`);
  while (/\u0000\d+\u0000/.test(rest)) rest = rest.replace(/\u0000(\d+)\u0000/g, (_, index) => kept[Number(index)]);
  return rest;
}

const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));

function parse(markdown) {
  const lines = markdown.split('\n');
  const sections = [];
  let title = '';
  let current = { id: 'intro', title: '', html: [] };
  let i = 0;
  const push = (html) => current.html.push(html);
  while (i < lines.length) {
    const line = lines[i];
    const number = i + 1;
    if (!line.trim() || line.trim() === '---') { i += 1; continue; }
    if (/^\s/.test(line)) fail(`строка ${number}: вложенные блоки не поддерживаются`);
    if (/^>|^!\[|^<(?!https?:)|^#{4,}|^\* /.test(line)) fail(`строка ${number}: неизвестная конструкция: ${line.slice(0, 60)}`);

    const heading = /^(#{1,3}) (.+)$/.exec(line);
    if (heading) {
      const text = heading[2].trim();
      if (heading[1].length === 1) {
        if (title) fail(`строка ${number}: второй заголовок первого уровня`);
        title = text;
      } else if (heading[1].length === 2) {
        sections.push(current);
        const lab = /^ЛР_(\d+)\./.exec(text);
        const rules = /^0\./.test(text);
        const appendix = /^Приложение ([ABC])\./.exec(text);
        if (!lab && !rules && !appendix) fail(`строка ${number}: у раздела нет якоря: ${text}`);
        const id = lab ? `lr-${lab[1]}` : rules ? 'rules' : `app-${appendix[1].toLowerCase()}`;
        current = { id, title: inline(text, number), short: lab ? `ЛР_${lab[1]}` : rules ? 'Правила и рубрика' : `Приложение ${appendix[1]}`, html: [] };
      } else {
        push(`<h3>${inline(text, number)}</h3>`);
      }
      i += 1;
      continue;
    }

    if (line.startsWith('```')) {
      const code = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) { code.push(lines[i]); i += 1; }
      if (i >= lines.length) fail(`строка ${number}: блок кода не закрыт`);
      i += 1;
      push(`<div class="code-card"><div class="code-card-inner"><pre tabindex="0"><code>${escapeHtml(code.join('\n'))}</code></pre></div></div>`);
      continue;
    }

    if (line.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) { rows.push(cells(lines[i])); i += 1; }
      if (rows.length < 3 || !rows[1].every((cell) => /^:?-+:?$/.test(cell))) fail(`строка ${number}: таблица без строки-разделителя`);
      if (rows.some((row) => row.length !== rows[0].length)) fail(`строка ${number}: в таблице разное число ячеек`);
      const row = (items, tag) => `<tr>${items.map((cell) => `<${tag}>${inline(cell, number)}</${tag}>`).join('')}</tr>`;
      push(`<div class="table-wrap" tabindex="0"><table><thead>${row(rows[0], 'th')}</thead><tbody>\n${rows.slice(2).map((items) => row(items, 'td')).join('\n')}\n</tbody></table></div>`);
      continue;
    }

    const listItem = /^(-|(\d+)\.) (.+)$/;
    if (listItem.test(line)) {
      const ordered = /^\d/.test(line);
      const start = ordered ? Number(listItem.exec(line)[2]) : 1;
      const items = [];
      while (i < lines.length && listItem.test(lines[i]) && /^\d/.test(lines[i]) === ordered) {
        items.push(`<li>${inline(listItem.exec(lines[i])[3], i + 1)}</li>`);
        i += 1;
      }
      const tag = ordered ? 'ol' : 'ul';
      push(`<${tag}${start > 1 ? ` start="${start}"` : ''}>\n${items.join('\n')}\n</${tag}>`);
      continue;
    }

    const paragraph = [];
    while (i < lines.length && lines[i].trim() && !/^(#|\||```|- |\d+\. |---)/.test(lines[i])) {
      const lead = paragraph.length && lines[i].startsWith('**') ? '<br>' : paragraph.length ? ' ' : '';
      paragraph.push(lead + inline(lines[i].trim(), i + 1));
      i += 1;
    }
    if (!paragraph.length) fail(`строка ${number}: не разобрана: ${line.slice(0, 60)}`);
    push(`<p>${paragraph.join('')}</p>`);
  }
  sections.push(current);
  return { title, intro: sections[0], sections: sections.slice(1) };
}

const { title, intro, sections } = parse(read(sourcePath));
const labs = sections.filter((section) => section.id.startsWith('lr-'));
if (labs.length !== 12 || labs.some((section, index) => section.id !== `lr-${index}`)) {
  fail(`ожидались ЛР_0–ЛР_11 по порядку, найдено: ${labs.map((section) => section.id).join(', ') || 'ни одной'}`);
}

// Заголовка мало: у каждой работы должны быть цель, шаги, доказательства, а с ЛР_1 – причина и исправление.
const plainText = (part) => part.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
labs.forEach((section, index) => {
  const [, ...blocks] = section.html.join('\n').split('<h3>');
  const parts = new Map(blocks.map((block) => block.split('</h3>')).map(([name, body]) => [name, body]));
  const required = ['Цель', 'Ход работы', 'Доказательства', ...(index ? ['Первопричина', 'Исправление и регрессия'] : [])];
  for (const name of required) {
    const body = parts.get(name);
    if (body === undefined) fail(`${section.short}: нет раздела «${name}»`);
    if (plainText(body).length < 60) fail(`${section.short}: раздел «${name}» пуст или слишком короткий`);
  }
  // Работы, где ответ нельзя сверить на глаз, обязаны говорить, как проверить себя.
  // Строка в кавычках – то, с чем слушатель сверяет результат: без неё абзац ничего не проверяет.
  const expected = { 2: '', 8: '', 10: 'INTERNAL_METADATA=synthetic-lab-value', 11: '' };
  if (index in expected) {
    const own = section.html.join('\n').split('<strong>Как себя проверить.</strong>')[1]?.split('</p>')[0] ?? '';
    if (plainText(own).length < 60) fail(`${section.short}: нет абзаца «Как себя проверить»`);
    if (!own.includes(expected[index])) fail(`${section.short}: в самопроверке нет «${expected[index]}»`);
  }
  const steps = (parts.get('Ход работы').match(/<li>/g) ?? []).length;
  if (steps < 3) fail(`${section.short}: в разделе «Ход работы» шагов меньше трёх: ${steps}`);
});

// Счётчик, меню и подвал берутся из соседней страницы, чтобы не разойтись с ней.
const donor = read(donorPath);
const piece = (pattern, name) => {
  const found = pattern.exec(donor);
  if (!found) { console.error(`${donorPath}: не найден фрагмент «${name}»`); process.exit(3); }
  return found[0];
};
const metrika = piece(/  <script>\n    \(function\(m,e,t,r,i,k,a\)[\s\S]*?<\/script>\n/, 'счётчик');
const theme = piece(/  <script>try\{const h=new Date\(\)[^\n]*<\/script>\n/, 'тема');
const icon = piece(/  <link rel="icon"[^\n]*\n/, 'значок');
const styles = piece(/  <link rel="stylesheet"[^\n]*\n/, 'стили');
const header = piece(/  <header class="site-header">[\s\S]*?<\/header>\n/, 'шапка')
  .replace(' aria-current="page"', '')
  .replace('<a href="practice.html">', '<a href="practice.html" aria-current="true">');
const footer = piece(/  <footer class="site-footer">[\s\S]*?<\/footer>\n/, 'подвал');
const script = piece(/  <script src="assets\/site\.js[^\n]*\n/, 'сценарий');

const description = 'Двенадцать лабораторных работ по безопасности приложений: цель, ход работы, как себя проверить, первопричина и исправление. Можно выполнять самостоятельно на локальном стенде.';
const jsonLd = JSON.stringify({
  '@context': 'https://schema.org', '@type': 'LearningResource', name: title, inLanguage: 'ru',
  url: `${SITE_URL}labs.html`, learningResourceType: 'Практикум', author: { '@type': 'Person', name: 'Виталий Александрович Пиков', url: 'https://pikov.expert/' },
  license: 'https://creativecommons.org/licenses/by/4.0/',
}).replace(/</g, '\\u003c');

const html = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${description}">
  <meta name="author" content="Виталий Александрович Пиков">
  <meta name="robots" content="index,follow">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="ru_RU">
  <meta property="og:title" content="12 лабораторных работ по безопасности приложений">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${SITE_URL}labs.html">
  <meta property="og:image" content="${SITE_URL}assets/appsec-practice-hero.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="canonical" href="${SITE_URL}labs.html">
${icon}  <title>12 лабораторных работ по безопасности приложений</title>
${theme}${styles}  <script type="application/ld+json">${jsonLd}</script>
${metrika}</head>
<body>
  <a class="skip-link" href="#main">К содержанию</a><div class="reading-line" aria-hidden="true"></div>
${header}  <main id="main" class="labs-body">
    <section class="section" aria-labelledby="labs-title"><div class="content" style="padding-top:2rem">
      <p class="eyebrow">Практикум · 12 заданий</p>
      <h1 id="labs-title" style="max-width:18ch">Лабораторные работы <span class="accent">ЛР_0–ЛР_11</span></h1>
${intro.html.join('\n')}
      <p class="button-row"><a class="button primary" href="practice.html#start">Запустить стенд →</a><a class="button" href="${SOURCE}" download>Скачать задания файлом (Markdown) ↓</a><a class="button" href="materials/шаблон-отчёта-лабораторной-работы.md" download>Шаблон отчёта ↓</a></p>
      <nav class="toc" aria-labelledby="labs-toc"><p class="toc-title" id="labs-toc">Содержание</p><ul class="toc-list">${sections.map((section) => `<li><a href="#${section.id}">${section.id.startsWith('lr-') ? `<b>${section.short}</b> ${section.title.replace(/^ЛР_\d+\.\s*/, '')}` : section.short}</a></li>`).join('')}</ul></nav>
    </div></section>
${sections.map((section, index) => `    <section class="section${index % 2 ? '' : ' section-band'}" id="${section.id}" aria-labelledby="${section.id}-title"><div class="content">
<h2 id="${section.id}-title">${section.title}</h2>
${section.html.join('\n')}
    </div></section>`).join('\n')}
  </main>
${footer}${script}</body>
</html>
`;

if (check) {
  if (read(outputPath) !== html) {
    console.error('labs.html устарела. Соберите заново: node _build/build-labs-page.mjs');
    process.exit(1);
  }
  console.log(`labs.html совпадает с исходником: ${labs.length} работ, ${sections.length} разделов`);
} else {
  const temporary = `${outputPath}.tmp`;
  writeFileSync(temporary, html, 'utf8');
  renameSync(temporary, outputPath);
  console.log(`labs.html собрана: ${labs.length} работ, ${sections.length} разделов`);
}
