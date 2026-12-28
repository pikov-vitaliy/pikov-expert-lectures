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
const hidden = name => /^(?:teacher|slides-\d|prompter-(?:\d|all))\.html$/.test(name);
const pages = readdirSync(join(site, 'lesson')).filter(name => name.endsWith('.html')).sort();
const html = Object.fromEntries(pages.map(name => [name, read(`lesson/${name}`)]));
const downloads = [...four.flatMap(n => [`slides-${n}.pdf`, `lesson-${n}.pptx`, `prompter-${n}.html`]), 'prompter-all.html', 'workbook.docx', 'workbook.pdf', 'blanks.docx', 'teacher-plan.docx', 'teacher-plan.pdf'].sort();
// абзацы для слушателя, как told() в build-lesson.py: пустые и целиком взятые в скобки ремарки не в счёт
const told = box => [...box.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(p => p[1].trim()).filter(text => text && !/^\[[\s\S]*\]$/.test(text));
const untold = boxes => boxes.flatMap((box, at) => (told(box).length ? [] : [at + 1]));     // номера слайдов без рассказа
const archives = ['student.zip', 'teacher.zip'];                     // собирает lesson-all.py --zip, в git их нет

test('Рассказом считается всё, кроме пустого абзаца и ремарки', () => {
  for (const good of ['<p>Откройте файл.</p>', '<p> Откройте файл.</p>', '<p>[Пауза.] Откройте файл.</p>', '<p>[Показать.]</p><p>Откройте файл.</p>', '<p>Откройте\nфайл [bom.json]</p>']) assert.equal(told(good).length, 1, good);
  for (const bad of ['', '<p></p>', '<p> \n</p>', '<p>[Показать\nсхему.] </p>', '<h3>Заголовок</h3><p class="from-lib">В справочнике: М01</p>']) assert.deepEqual(told(bad), [], bad);
  assert.deepEqual(untold(['<p>Раз.</p>', '<p>[Пауза.]</p>', '<p> Два.</p>', '']), [2, 4]);
});

test('Учебный день из четырёх занятий: 133 слайда, у каждого есть рассказ', () => {
  assert.deepEqual(pages, ['index.html', 'teacher.html', 'prompter-all.html', ...four.flatMap(n => [`lesson-${n}.html`, `slides-${n}.html`, `prompter-${n}.html`])].sort());
  slides.forEach((count, i) => {
    assert.equal((html[`slides-${i + 1}.html`].match(/<article class="slide[ "]/g) || []).length, count, `слайды занятия ${i + 1}`);
    const boxes = html[`lesson-${i + 1}.html`].split('<div class="say-box"').slice(1).map(box => box.split('</div>')[0]);
    assert.equal(boxes.length, count, `рассказ занятия ${i + 1}`);
    assert.deepEqual(untold(boxes), [], `занятие ${i + 1}: слайды без рассказа для слушателя`);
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

test('План преподавателя, тетрадь и слайды говорят одно и то же: минуты, номера слайдов, задания, ответы на вопросы', () => {
  const src = name => read(`lesson/_src/${name}`);
  const plain = text => text.replace(/<ref\b[^>]*><\/ref>/g, '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const part = (page, n) => page.split(`<section id="lesson-${n}">`)[1].split('</section>')[0];
  const [plan, book, day] = [src('kit/teacher-plan.html'), src('kit/workbook.html'), JSON.parse(src('day.json'))];
  const clock = minutes => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
  const start = { 1: 570, 2: 670, 3: 810, 4: 910 };
  let asked = 0, answered = 0;
  for (const n of four) {
    const lesson = JSON.parse(src(`lessons/lesson-${n}.json`)), text = part(plan, n), own = part(book, n);
    const list = numbers => `${numbers.slice(0, -1).join(', ')} и ${numbers.at(-1)}`;
    const work = lesson.slides.filter(slide => slide.kind === 'task').reduce((sum, slide) => sum + slide.min, 0);
    const row = read('lesson/teacher.html').split('</tr>').find(x => x.includes(`<a href="slides-${n}.html">`));
    assert.ok(row.includes(`<td>${text.match(/<h3>Задание \d\. .*?\. Ответ<\/h3>/g).length} на ${work} мин</td>`), `занятие ${n}: число заданий на странице преподавателя`);
    const order = lesson.slides.map(slide => slide.b).filter((id, i, all) => id !== all[i - 1]);
    assert.deepEqual(order, lesson.plan.map(block => block.id), `занятие ${n}: части слайдов идут не в порядке плана, номера слайдов в плане неверны`);
    let from = 0, first = 1;
    const rows = lesson.plan.map(block => {
      const count = lesson.slides.filter(slide => slide.b === block.id).length, to = from + block.min;
      const row = [`${from}–${to}`, `${clock(start[n] + from)}–${clock(start[n] + to)}`, `${first}–${first + count - 1}`];
      [from, first] = [to, first + count];
      return row;
    });
    const given = [...text.split('</table>')[0].matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td>/g)].map(m => m.slice(1, 4));
    assert.deepEqual(given, rows, `занятие ${n}: таблица по минутам`);
    const { late, short } = day.lessons[n];
    assert.ok(plain(text).includes(`пропустите слайды ${list(late.slides)}, освободится ${late.min} минут`), `занятие ${n}: что пропустить`);
    assert.ok(plain(text).includes(`Есть только ${short.min} минут: слайды ${short.slides.join(', ')}.`), `занятие ${n}: короткий вариант`);
    const taught = [...text.matchAll(/<h3>Задание (\d)\. (.*?)\. Ответ<\/h3>\s*<p>(.*?)<\/p>/g)].map(m => [m[1], plain(m[2]), plain(m[3])]);
    const tasks = {};
    lesson.slides.forEach((slide, i) => {
      const m = slide.kind === 'task' && /^Задание (\d)(?:, шаг \d)?\. (.*)$/.exec(slide.title);
      if (slide.kind === 'task') assert.ok(m, `занятие ${n}: заголовок «${slide.title}»`);
      if (m) (tasks[m[1]] ??= []).push({ at: i + 1, min: slide.min });
    });
    assert.deepEqual(taught.map(x => x[0]), Object.keys(tasks), `занятие ${n}: ответы ко всем заданиям`);
    for (const [number, title, lead] of taught) {
      const steps = tasks[number], minutes = steps.map(s => s.min);
      const said = steps.length === 1 ? `Слайд ${steps[0].at}, ${minutes[0]} минут` : `Слайды ${steps.map(s => s.at).join(' и ')}, ${minutes[0] === minutes[1] ? `по ${minutes[0]}` : minutes.join(' и ')} минут`;
      assert.ok(lead.startsWith(said), `занятие ${n}, задание ${number}: «${lead.slice(0, 40)}», а по слайдам «${said}»`);
      const sheet = own.split('<h3').find(x => plain(`<h3${x}`).startsWith(`Задание ${number}. ${title}`));
      assert.ok(sheet, `занятие ${n}, задание ${number}: в тетради нет «${title}»`);
      assert.ok(plain(`<h3${sheet}`).includes(` ${minutes.reduce((a, b) => a + b)} минут`), `занятие ${n}, задание ${number}: минуты в тетради`);
      asked += 1;
    }
    const replies = [...text.split(`Ответы к занятию ${n}</h4>`)[1].split('</ol>')[0].matchAll(/<li>(.*?)<\/li>/g)].map(m => plain(m[1]));
    assert.deepEqual(replies, lesson.questions.map(q => plain(q.a)), `занятие ${n}: ответы на вопросы`);
    const printed = [...own.split(`Проверьте себя: занятие ${n}</h3>`)[1].matchAll(/<tr><td>\d\. (.*?)<\/td>/g)].map(m => plain(m[1]));
    assert.deepEqual(printed, lesson.questions.map(q => plain(q.q)), `занятие ${n}: вопросы в тетради`);
    answered += replies.length;
  }
  assert.deepEqual([asked, answered], [25, 20]);
});

test('Суфлёр из архива открывается без сайта', () => {
  const offline = readdirSync(join(site, 'lesson/files')).filter(name => /^prompter-(?:\d|all)\.html$/.test(name));
  assert.equal(offline.length, pages.filter(name => name.startsWith('prompter-')).length);
  assert.ok(offline.length > 0);
  for (const name of offline) {
    const page = read(`lesson/files/${name}`);
    assert.doesNotMatch(page, /<script\b[^>]*\ssrc=|<link\b[^>]*rel="stylesheet"/, name);
    assert.doesNotMatch(page, /mc\.yandex/, name);
  }
});

test('Общий суфлёр: все слайды, вопросы, нормы и пометки; на сайте и без сети одна разметка', () => {
  const src = name => JSON.parse(read(`lesson/_src/${name}.json`));
  const lessons = four.map(n => src(`lessons/lesson-${n}`)), [qa, norms, day] = ['qa', 'norms', 'day'].map(src);
  const questions = qa.length + lessons.reduce((sum, x) => sum + x.questions.length + x.slides.reduce((k, s) => k + (s.qa ?? []).length, 0), 0);
  const late = lessons.reduce((sum, x) => sum + day.lessons[x.n].late.slides.length, 0);
  const total = lessons.reduce((sum, x) => sum + x.slides.length, 0);
  const taken = lessons.reduce((sum, x) => sum + x.slides.filter(s => s.kind === 'task' || day.lessons[x.n].files.some(f => f.slide === s.id)).length, 0);
  const brief = lessons.reduce((sum, x) => sum + day.lessons[x.n].files.filter(f => f.short).length, 0);       // ещё по карточке – листам, которые в варианте на 45 минут выдают на другом слайде
  assert.equal(brief, 2, 'листов со своим местом в варианте на 45 минут');
  assert.deepEqual([total, questions > 200, norms.length > 40, late > 4, taken > 25], [133, true, true, true, true], `слайдов ${total}, вопросов ${questions}, норм ${norms.length}, можно пропустить ${late}, с файлами ${taken}`);
  const count = (page, what) => page.split(what).length - 1;
  for (const [where, page] of [['сайт', html['prompter-all.html']], ['без сети', read('lesson/files/prompter-all.html')]]) {
    for (const [what, times] of [['<article class="slide', total], ['<li data-item data-s="', total], ['<details class="x-q"', questions], ['<article class="x-norm"', norms.length], [' data-point="', norms.length], ['<i class="x-late">', late], ['<div class="x-take"', taken + brief], ['" data-brief>', brief],
      ['class="x-found"', 4], ['data-act="all"', 4], ['data-act="place"', 1], ['data-act="forget"', 1], ['class="lost"', 1], ['data-act="take"', 1]]) assert.equal(count(page, what), times, `${where}: ${what}`);
  }
});

test('Страница преподавателя: общий суфлёр стоит первым, четыре отдельных остались', () => {
  const page = html['teacher.html'], at = page.indexOf('href="prompter-all.html"');
  assert.ok(at > 0 && page.includes('href="files/prompter-all.html" download'));
  for (const n of four) {
    assert.ok(page.indexOf(`href="prompter-${n}.html"`) > at, `суфлёр занятия ${n}`);
    assert.ok(page.includes(`href="files/prompter-${n}.html" download`), `суфлёр занятия ${n} без сети`);
  }
});

test('Пункт меню «Занятия» есть на главной, странице 404 и в справочнике', () => {
  assert.match(read('index.html'), /<nav[^>]*>.*<a href="lesson\/index\.html">Занятия<\/a>/);
  assert.match(read('404.html'), /<nav[^>]*>.*<a href="\/lesson\/index\.html">Занятия<\/a>/);
  const library = readdirSync(join(site, 'library')).filter(name => name.endsWith('.html'));
  assert.ok(library.length > 700, `страниц справочника: ${library.length}`);
  for (const name of library) if (!read(`library/${name}`).includes('<a href="../lesson/index.html">Занятия</a>')) assert.fail(`library/${name}: нет пункта меню`);
});
