import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

const base = fileURLToPath(new URL('../', import.meta.url));
const site = resolve(base, 'kapo');
const read = name => readFileSync(resolve(site, name), 'utf8');
const url = 'https://kapo.pikov.expert/lesson/';
const four = [1, 2, 3, 4];
const slides = [33, 34, 33, 33];
const hidden = name => /^(?:teacher|slides-\d|prompter-\d)\.html$/.test(name);
const pages = readdirSync(join(site, 'lesson')).filter(name => name.endsWith('.html')).sort();
const html = Object.fromEntries(pages.map(name => [name, read(`lesson/${name}`)]));
const downloads = [...four.flatMap(n => [`slides-${n}.pdf`, `lesson-${n}.pptx`, `prompter-${n}.html`]), 'workbook.docx', 'workbook.pdf', 'blanks.docx', 'teacher-plan.docx', 'teacher-plan.pdf'].sort();
const archives = ['student.zip', 'teacher.zip'];                     // собирает lesson-all.py --zip, в git их нет

test('Учебный день из четырёх занятий: 133 слайда, у каждого есть рассказ', () => {
  assert.deepEqual(pages, ['index.html', 'teacher.html', ...four.flatMap(n => [`lesson-${n}.html`, `slides-${n}.html`, `prompter-${n}.html`])].sort());
  slides.forEach((count, i) => {
    assert.equal((html[`slides-${i + 1}.html`].match(/<article class="slide[ "]/g) || []).length, count, `слайды занятия ${i + 1}`);
    assert.equal((html[`lesson-${i + 1}.html`].match(/class="say-box"/g) || []).length, count, `рассказ занятия ${i + 1}`);
  });
  for (const time of ['09:30', '11:00', '11:10', '12:40', '13:30', '15:00', '15:10', '16:40']) assert.ok(html['index.html'].includes(time), time);
});

test('На странице занятия есть задания, вопросы с закрытыми ответами и файлы, презентаций с речью нет', () => {
  const lessons = pages.filter(name => name.startsWith('lesson-'));
  assert.ok(lessons.length > 0);
  for (const name of lessons) {
    const part = id => html[name].split(`<section id="${id}">`)[1]?.split('</section>')[0] ?? '';
    assert.ok(part('tasks').includes('<article class="card task">'), `${name}: задания`);
    assert.ok(part('questions').includes('<details class="qa"><summary>'), `${name}: вопросы`);
    assert.doesNotMatch(part('questions'), /<details[^>]*\sopen/, `${name}: ответ открыт`);
    assert.ok(part('files').includes('href="files/student.zip"'), `${name}: архив слушателя`);
    assert.doesNotMatch(html[name], /\.pptx|teacher-plan|teacher\.zip/, name);
  }
});

test('У каждой страницы один заголовок, свой адрес и нет чужих ресурсов', () => {
  for (const [name, page] of Object.entries(html)) {
    assert.equal((page.match(/<h1[\s>]/g) || []).length, 1, `${name}: h1`);
    assert.ok(page.includes(`<link rel="canonical" href="${url}${name}">`), `${name}: canonical`);
    assert.equal(/<meta name="robots" content="noindex/.test(page), hidden(name), `${name}: noindex`);
    assert.match(page, /webvisor\s*:\s*false/, name);
    const loaded = [...page.matchAll(/<(?:script|img|iframe|source|video|audio)\b[^>]*\ssrc="([^"]+)"|<link\b[^>]*rel="(?:stylesheet|preload|icon)"[^>]*href="([^"]+)"/g)].map(m => m[1] || m[2]);
    for (const src of loaded) assert.ok(src === 'https://mc.yandex.ru/watch/109116119' || !/^(?:https?:)?\/\//.test(src), `${name}: ${src}`);
    assert.doesNotMatch(page, /[CDV]:\\|file:\/\/|localhost|127\.0\.0\.1/i, name);
  }
});

test('Ссылки ведут на файл и место, которые есть', () => {
  const ids = new Map();
  const has = (path, id) => {
    if (!ids.has(path)) ids.set(path, new Set([...readFileSync(path, 'utf8').matchAll(/\sid="([^"]+)"/g)].map(m => m[1])));
    return ids.get(path).has(id);
  };
  let seen = 0;
  for (const [name, page] of Object.entries(html)) {
    for (const [, href] of page.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
      if (/^(?:https?:|mailto:|tel:)/.test(href)) continue;
      const [path, hash] = href.split('#');
      const file = path ? path.split('?')[0] : name;
      const target = resolve(site, 'lesson', decodeURIComponent(file));
      assert.ok(target.startsWith(site), `${name}: ${href}`);
      if (!archives.includes(file.replace('files/', ''))) assert.ok(existsSync(target), `${name}: ${href}`);
      const slide = /^slide-(\d+)$/.exec(hash || '');
      if (slide) assert.ok(new RegExp(`data-say="${slide[1]}"`).test(readFileSync(target, 'utf8')), `${name}: ${href}`);
      else if (hash) assert.ok(has(target, decodeURIComponent(hash)), `${name}: ${href}`);
      seen += 1;
    }
  }
  assert.ok(seen > 50, `проверено ссылок: ${seen}`);
});

test('Карта сайта: открытые страницы дня есть, страниц преподавателя нет', () => {
  const listed = [...read('sitemap.xml').matchAll(/<loc>([^<]+)</g)].map(m => m[1]).filter(x => x.startsWith(url)).sort();
  assert.deepEqual(listed, pages.filter(name => !hidden(name)).map(name => url + name).sort());
});

test('Файлы для скачивания на месте и разрешены в git и в выпуске', () => {
  const ignore = readFileSync(resolve(base, '.gitignore'), 'utf8').split(/\r?\n/);
  const release = readFileSync(resolve(base, '_PROJECT/build-release.ps1'), 'utf8');
  for (const name of downloads) {
    if (!name.endsWith('.html')) {
      assert.ok(ignore.includes(`!kapo/lesson/files/${name}`), `.gitignore: ${name}`);
      assert.ok(release.includes(`'lesson\\files\\${name}'`), `build-release.ps1: ${name}`);
    }
  }
  for (const name of archives) {
    assert.ok(release.includes(`'lesson\\files\\${name}'`), `build-release.ps1: ${name}`);
    assert.ok(release.includes(`'kapo/lesson/files/${name}'`), `build-release.ps1: ${name}`);
  }
  assert.deepEqual(readdirSync(join(site, 'lesson/files')).filter(name => !archives.includes(name)).sort(), downloads);
  for (const name of downloads) assert.ok(statSync(join(site, 'lesson/files', name)).size > 10000, name);
});

test('Суфлёр из архива открывается без сайта', () => {
  const offline = readdirSync(join(site, 'lesson/files')).filter(name => /^prompter-\d\.html$/.test(name));
  assert.equal(offline.length, pages.filter(name => name.startsWith('prompter-')).length);
  assert.ok(offline.length > 0);
  for (const name of offline) {
    const page = read(`lesson/files/${name}`);
    assert.doesNotMatch(page, /<script\b[^>]*\ssrc=|<link\b[^>]*rel="stylesheet"/, name);
    assert.doesNotMatch(page, /mc\.yandex/, name);
  }
});

test('Пункт меню «Занятия» есть на главной, странице 404 и в справочнике', () => {
  assert.match(read('index.html'), /<nav[^>]*>.*<a href="lesson\/index\.html">Занятия<\/a>/);
  assert.match(read('404.html'), /<nav[^>]*>.*<a href="\/lesson\/index\.html">Занятия<\/a>/);
  const library = readdirSync(join(site, 'library')).filter(name => name.endsWith('.html'));
  assert.ok(library.length > 700, `страниц справочника: ${library.length}`);
  for (const name of library) if (!read(`library/${name}`).includes('<a href="../lesson/index.html">Занятия</a>')) assert.fail(`library/${name}: нет пункта меню`);
});
