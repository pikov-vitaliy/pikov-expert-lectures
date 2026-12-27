import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { readCatalogue } from './new-site-catalogue.mjs';
import { catalogueLinkProblem } from './catalogue-link.mjs';

const base = fileURLToPath(new URL('../', import.meta.url));
const read = name => readFileSync(resolve(base, name), 'utf8');
const folder = 'fstec-sdlc';
const url = `https://${folder}.pikov.expert/`;
const entry = JSON.parse(read('_PROJECT/lectures.json')).lectures.find(x => x.domain === folder);
const files = entry.publicFiles;
const pages = files.filter(name => /^[^/]+\.html$/.test(name));
const hidden = name => /^(?:teacher|slides-\d|prompter-(?:\d|all))\.html$/.test(name);
const html = Object.fromEntries(pages.map(name => [name, read(`${folder}/${name}`)]));
const walk = (dir, prefix = '') => readdirSync(join(base, folder, dir), { withFileTypes: true }).flatMap(x => {
  // причина: release/ – архив выпуска, его кладёт сюда build-release.ps1, в git и в сам выпуск он не входит. Попади он в реестр, сверка его назовёт.
  if (/^_/.test(x.name) || x.name.endsWith('.tmp') || (!prefix && x.name === 'release')) return [];
  return x.isDirectory() ? walk(join(dir, x.name), `${prefix}${x.name}/`) : [prefix + x.name];
});

test('Реестр перечисляет ровно то, что лежит в папке сайта', () => {
  assert.equal(pages.length, 23);
  assert.deepEqual([...files].sort(), walk('.').sort());
  for (const name of ['files/student.zip', 'files/teacher.zip', '.htaccess', 'robots.txt', 'sitemap.xml', 'assets/og.png']) assert.ok(files.includes(name), name);
  assert.ok(!files.some(name => /(?:^|\/)_|\.(?:mp4|py|ps1|tmp)$/.test(name)));
});

test('Каталог, карта курсов и реестр называют сайт одинаково', () => {
  const card = readCatalogue(base).lectures.filter(x => x.url === url);
  assert.equal(card.length, 1);
  assert.equal(card[0].title, entry.title);
  assert.match(entry.title, /№ 240/);
  for (const name of ['index.html', 'ru/index.html', 'course-map.html', 'ru/course-map.html', 'new/index.html', 'new/ru/index.html']) assert.ok(read(name).includes(url), name);
  assert.ok(read('README.md').includes(`| ${entry.title} |`));
});

test('У каждой страницы один заголовок, свой адрес и нет чужих ресурсов', () => {
  for (const [name, page] of Object.entries(html)) {
    assert.equal((page.match(/<h1[\s>]/g) || []).length, 1, `${name}: h1`);
    assert.ok(page.includes(`<link rel="canonical" href="${url}${name === 'index.html' ? '' : name}">`), `${name}: canonical`);
    assert.equal(/<meta name="robots" content="noindex/.test(page), hidden(name), `${name}: noindex`);
    assert.match(page, /webvisor\s*:\s*false/, name);
    if (!/^(?:slides|prompter)/.test(name)) assert.equal(catalogueLinkProblem(page), '', name);
    const loaded = [...page.matchAll(/<(?:script|img|iframe|source|video|audio)\b[^>]*\ssrc="([^"]+)"|<link\b[^>]*rel="(?:stylesheet|preload|icon)"[^>]*href="([^"]+)"/g)].map(m => m[1] || m[2]);
    for (const src of loaded) assert.ok(src === 'https://mc.yandex.ru/watch/109116119' || !/^(?:https?:)?\/\//.test(src), `${name}: ${src}`);
    assert.doesNotMatch(page, /[CDV]:\\|file:\/\/|localhost|127\.0\.0\.1/i, name);
  }
});

test('Внутренние ссылки ведут на файл и место, которые есть', () => {
  const ids = Object.fromEntries(Object.entries(html).map(([name, page]) => [name, new Set([...page.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]))]));
  let seen = 0;
  for (const [name, page] of Object.entries(html)) {
    for (const [, href] of page.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
      if (/^(?:https?:|mailto:|tel:)/.test(href)) continue;
      const [path, hash] = href.split('#');
      const target = (path || name).split('?')[0];
      assert.ok(files.includes(decodeURIComponent(target)), `${name}: ${href}`);
      if (hash && ids[target]) assert.ok(ids[target].has(decodeURIComponent(hash)) || /^slide-\d+$/.test(hash), `${name}: ${href}`);
      seen += 1;
    }
  }
  assert.ok(seen > 500, `проверено ссылок: ${seen}`);
});

test('Карта сайта: открытые страницы есть, страниц преподавателя нет', () => {
  const listed = [...read(`${folder}/sitemap.xml`).matchAll(/<loc>([^<]+)</g)].map(m => m[1]).sort();
  assert.deepEqual(listed, pages.filter(name => !hidden(name)).map(name => url + (name === 'index.html' ? '' : name)).sort());
});

test('Содержание на месте: 25 процессов, 118 требований, 148 слайдов, четыре занятия', () => {
  for (let n = 1; n <= 25; n += 1) assert.ok(html['processes.html'].includes(`id="p5-${n}"`), `процесс 5.${n}`);
  const points = new Set([...html['processes.html'].matchAll(/<b>(5\.\d+\.2\.\d+)<\/b>|<t[dh][^>]*>(5\.\d+\.2\.\d+)<\/t[dh]>/g)].map(m => m[1] || m[2]));
  assert.equal(points.size, 118);
  [39, 33, 46, 30].forEach((count, i) => assert.equal((html[`slides-${i + 1}.html`].match(/<article class="slide[ "]/g) || []).length, count, `занятие ${i + 1}`));
  for (const page of [html['prompter-all.html'], read(`${folder}/files/prompter-all.html`)]) assert.equal((page.match(/<article class="slide[ "]/g) || []).length, 148, 'общий суфлёр');
  for (const time of ['09:30', '11:00', '11:10', '12:40', '13:30', '15:00', '15:10', '16:40']) assert.ok(html['lessons.html'].includes(time), time);
  for (const n of [1, 2, 3, 4]) for (const name of [`files/lesson-${n}.pptx`, `files/slides-${n}.pdf`, `files/prompter-${n}.html`]) assert.ok(existsSync(resolve(base, folder, name)), name);
});

test('Суфлёр из архива открывается без сайта', () => {
  for (const n of [1, 2, 3, 4, 'all']) {
    const page = read(`${folder}/files/prompter-${n}.html`);
    assert.doesNotMatch(page, /<script\b[^>]*\ssrc=|<link\b[^>]*rel="stylesheet"/, `prompter-${n}`);
    assert.doesNotMatch(page, /mc\.yandex/, `prompter-${n}`);
  }
});

test('Общий суфлёр: на сайте и без сети одна разметка для поиска, возврата к слайду и окна слушателей', () => {
  const pair = [html['prompter-all.html'], read(`${folder}/files/prompter-all.html`)];
  const count = (page, what) => page.split(what).length - 1;
  const norms = count(pair[0], '<article class="x-norm"');
  assert.ok(norms > 100, `выписок: ${norms}`);
  for (const page of pair) {
    assert.equal(count(page, ' data-point="'), norms, 'номер пункта есть у каждой выписки');
    for (const [what, times] of [['class="x-found"', 4], ['data-act="all"', 4], ['data-act="place"', 1], ['data-act="forget"', 1], ['class="lost"', 1], ['data-act="take"', 1]]) assert.equal(count(page, what), times, what);
  }
});

test('Ответы преподавателя: говорит от себя, а решение по найденной уязвимости принимают по оценке', () => {
  const data = name => JSON.parse(read(`${folder}/_src/data/${name}.json`).replace(/\u00a0/g, ' '));
  const qa = data('qa'), said = qa.map(q => [q.id, [q.short, ...q.more].join(' ')]);
  assert.ok(said.length > 200, `ответов: ${said.length}`);
  assert.deepEqual(said.filter(([, text]) => /(подсчёт|подборка|мнение|вывод|совет|расчёт) автора/i.test(text)).map(([id]) => id), [], 'ответ произносит сам автор: «мой подсчёт», «моя подборка»');
  // п. 5.23.2.4: «…принимать решение о необходимости их устранения по результатам оценки»
  const rule = [...said.filter(([, text]) => text.includes('5.23.2.4')), ...data('norms').filter(x => x.p === 'п. 5.23.2.4').map(x => [x.id, x.note]), ...data('matrix').requirements.filter(x => x.req === '5.23.2.4').map(x => [x.req, x.text])];
  assert.ok(rule.length >= 3, `мест о п. 5.23.2.4: ${rule.length}`);
  for (const [id, text] of rule) assert.match(text, /по результатам оценки/, id);
});
