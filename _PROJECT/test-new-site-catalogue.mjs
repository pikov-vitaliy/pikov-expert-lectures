import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { CATEGORY_ORDER, MATERIAL_KINDS, TASK_IDS, catalogueFromRegistry, readCatalogue, validateCatalogue } from './new-site-catalogue.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const actual = readCatalogue(root);
const fixture = () => ({
  categories: [{ id: 'rbpo', name: 'Разработка', nameEn: 'Development' }],
  lectures: [{
    category: 'rbpo', kind: 'lecture', url: 'https://example.test/#one', title: 'Лекция', titleEn: 'Lecture',
    description: 'Описание', descriptionEn: 'Description', format: 'Лекция', formatEn: 'Lecture',
  }],
});

test('all source URLs match the independent registry, including course anchors', () => {
  const registry = JSON.parse(readFileSync(resolve(root, '_PROJECT', 'lectures.json'), 'utf8'));
  assert.equal(actual.lectures.length, registry.summary.cards);
  const listed = registry.lectures.filter(item => !item.catalogueHidden);
  assert.equal(actual.lectures.length, listed.length);
  assert.deepEqual(actual.lectures.map(item => item.url).sort(), listed.map(item => item.url).sort());
  assert.equal(new Set(actual.lectures.map(item => item.url)).size, actual.lectures.length);
  assert.deepEqual(actual.categories.map(category => category.id), CATEGORY_ORDER);
});

// причина: прежний массив в index.html убран, исходник полей теперь реестр; сверяются все поля card, а не восемь.
test('every registry field reaches the catalogue unchanged', () => {
  const registry = JSON.parse(readFileSync(resolve(root, '_PROJECT', 'lectures.json'), 'utf8'));
  let values = 0;
  for (const { title, url, card } of registry.lectures.filter(item => !item.catalogueHidden)) {
    assert.deepEqual(actual.lectures.find(item => item.url === url), { title, url, ...card }, url);
    values += Object.keys(card).length;
  }
  assert.ok(values > 54 * 12, `проверено только ${values} полей`);
  assert.equal(actual.lectures.find(item => item.url === 'https://main-rbpo.pikov.expert/').featured, true);
});

test('real formats distinguish lectures, programmes, workshops and references', () => {
  const kindAt = url => actual.lectures.find(item => item.url === url).kind;
  assert.equal(kindAt('https://main-rbpo.pikov.expert/'), 'lecture');
  assert.equal(kindAt('https://astra-hardening.pikov.expert/'), 'practice');
  assert.equal(kindAt('https://appsec-lections.pikov.expert/practice.html'), 'practice');
  assert.equal(kindAt('https://new-courses.pikov.expert/#fuzzing'), 'course');
  assert.equal(kindAt('https://spdx.pikov.expert/'), 'reference');
  assert.equal(kindAt('https://threats.pikov.expert/'), 'reference');
  assert.ok(actual.lectures.every(item => MATERIAL_KINDS.includes(item.kind)));
});

test('the threat reference belongs to secure development and declares its Russian content', () => {
  const reference = actual.lectures.find(item => item.url === 'https://threats.pikov.expert/');
  assert.equal(reference.category, 'rbpo');
  assert.equal(reference.title, 'Каталог угроз для анализа безопасности ПО');
  assert.equal(reference.titleEn, 'Threat catalog for software security analysis');
  assert.match(reference.descriptionEn, /Content in Russian\./);
});

test('a missing translation fails before a mixed-language page can be generated', () => {
  for (const field of ['title', 'titleEn', 'description', 'descriptionEn', 'format', 'formatEn']) {
    const value = fixture();
    delete value.lectures[0][field];
    assert.throws(() => validateCatalogue(value), new RegExp(`missing or empty ${field}`));
  }
  const value = fixture();
  value.categories[0].nameEn = ' ';
  assert.throws(() => validateCatalogue(value), /missing or empty nameEn/);
});

test('duplicate URLs fail, but different anchors remain distinct materials', () => {
  const value = fixture();
  value.lectures.push({ ...value.lectures[0] });
  assert.throws(() => validateCatalogue(value), /Duplicate material URL/);
  value.lectures[1].url = 'https://example.test/#two';
  assert.doesNotThrow(() => validateCatalogue(value));
});

test('unsupported categories and formats cannot silently disappear from filters', () => {
  const value = fixture();
  value.lectures[0].category = 'unknown';
  assert.throws(() => validateCatalogue(value), /unsupported category unknown/);
  value.categories.push({ id: 'unknown', name: 'Другое', nameEn: 'Other' });
  assert.throws(() => validateCatalogue(value), /Unsupported category: unknown/);
  // причина: вид больше не угадывается по подписи, поэтому карточка без вида – ошибка, какой бы ни была подпись.
  for (const kind of [undefined, 'Institution name']) {
    const unclassified = fixture();
    unclassified.lectures[0].kind = kind;
    assert.throws(() => validateCatalogue(unclassified), /Material 1: unsupported kind/);
  }
});

test('non-HTTPS and credential-bearing links are rejected', () => {
  for (const url of ['javascript:alert(1)', 'http://example.test/', 'https://user:secret@example.test/']) {
    const value = fixture();
    value.lectures[0].url = url;
    assert.throws(() => validateCatalogue(value), /expected a public HTTPS URL/);
  }
});

test('an address is written in one way, because the search and the groups use it as a key', () => {
  const judge = url => { const value = fixture(); value.lectures[0].url = url; return validateCatalogue(value); };
  for (const url of ['https://example.test', 'https://example.test/', 'https://a-1.example.test/page.html', 'https://example.test/part/#two', 'https://example.test/a/b/?x=1&y=2#z']) assert.doesNotThrow(() => judge(url), url);
  for (const url of ['https://', 'https:///page.html', 'https://example..test/', 'https://exa mple.test/']) assert.throws(() => judge(url), /invalid URL|expected an address/, url);
  for (const url of ['HTTPS://example.test/', 'https://Example.test/', 'https://example.test:8443/', 'https://localhost/', 'https://example.test//page.html', 'https://example.test/../page.html', 'https://example.test/a b', ' https://example.test/', 'https://example.test#one']) {
    assert.throws(() => judge(url), /expected an address like/, url);
  }
  const twice = fixture();
  twice.lectures.push({ ...twice.lectures[0], url: 'https://example.test/part/' }, { ...twice.lectures[0], url: 'https://example.test/part' });
  assert.throws(() => validateCatalogue(twice), /Duplicate material URL/);
});

/* Реестр: объект card у каждой записи _PROJECT/lectures.json. */
const card = (order, extra = {}) => ({
  order, category: 'rbpo', kind: 'lecture', access: 'open', format: 'Лекция', formatEn: 'Lecture', titleEn: 'Lecture',
  description: 'Описание', descriptionEn: 'Description', start: 'Откройте первый слайд', startEn: 'Open slide one',
  queries: { ru: ['лекция'], en: ['lecture'] }, tasks: [{ id: 'start', step: order, goal: 'Прочитать', goalEn: 'Read' }], ...extra,
});
const registryFixture = () => ({
  lectures: [
    { position: 1, title: 'Вторая', url: 'https://two.example.test/', card: card(2) },
    { position: 2, title: 'Скрытая', url: 'https://hidden.example.test/', catalogueHidden: true },
    { position: 3, title: 'Первая', url: 'https://one.example.test/', card: card(1) },
  ],
});

test('registry entries become catalogue items in card order, without hidden entries', () => {
  const { categories, lectures } = catalogueFromRegistry(registryFixture());
  assert.deepEqual(lectures.map(item => [item.title, item.url, item.titleEn]), [
    ['Первая', 'https://one.example.test/', 'Lecture'], ['Вторая', 'https://two.example.test/', 'Lecture'],
  ]);
  assert.equal('publicFiles' in lectures[0], false);
  assert.deepEqual(categories.map(category => category.id), ['rbpo', 'os', 'reg', 'offense', 'edu']);
});

test('an incomplete or misspelt card stops the build and names the material', () => {
  const broken = [
    [c => { delete c.descriptionEn; }, /missing or empty descriptionEn/],
    [c => { c.start = ' '; }, /missing or empty start$/],
    [c => { c.desciption = 'x'; }, /unknown field desciption/],
    [c => { c.title = 'Второе название'; }, /unknown field title/],
    [c => { c.time = '2 ч'; }, /missing or empty timeEn/],
    [c => { c.shortEn = 'Short'; }, /missing or empty short$/],
    [c => { c.access = 'closed'; }, /unsupported access closed/],
    [c => { c.access = 'programme'; }, /a programme must have kind course/],
    [c => { c.featured = 'yes'; }, /featured must be true or absent/],
    [c => { c.stat = ''; }, /missing or empty stat$/],
    [c => { c.downloads = []; }, /downloads: expected a non-empty array/],
    [c => { c.downloads = ['PDF', ' ']; }, /downloads: expected a non-empty array/],
    [c => { c.languages = 'ru'; }, /languages: expected a non-empty array/],
    [c => { c.languages = ['ru', 'ru']; }, /languages: repeated value/],
    [c => { c.display = { kind: 'Семинар' }; }, /display: missing or empty kindEn/],
    [c => { c.homeDisplay = { kind: 'Семинар', label: 'x' }; }, /homeDisplay: unknown field label/],
    [c => { delete c.queries; }, /queries: expected an object/],
    [c => { c.queries.en = []; }, /queries\.en: expected a non-empty array/],
    [c => { c.tasks = []; }, /tasks must be a non-empty array/],
    [c => { c.tasks[0].id = 'begin'; }, /unknown task begin/],
    [c => { delete c.tasks[0].goalEn; }, /missing or empty goalEn/],
    [c => { c.tasks[0].more = 1; }, /tasks: unknown field more/],
    [c => { c.tasks.push({ id: 'start', more: 1 }); }, /repeated task/],
    [c => { c.tasks[0].step = 5; }, /Task start, step: expected 1…2 without gaps, got 2, 5/],
    [c => { c.tasks.push({ id: 'ai', more: 2 }); }, /Task ai, more: expected 1…1 without gaps, got 2/],
    [c => { c.order = 2; }, /Card order: expected 1…2 without gaps, got 2, 2/],
    [c => { delete c.order; }, /Card order: expected 1…2/],
    [c => { c.category = 'unknown'; }, /unsupported category unknown/],
    [c => { c.kind = 'webinar'; }, /unsupported kind webinar/],
  ];
  for (const [change, message] of broken) {
    const value = registryFixture();
    change(value.lectures[2].card);
    assert.throws(() => catalogueFromRegistry(value), message);
  }
  for (const wrong of [null, [], 'card']) {
    const value = registryFixture();
    value.lectures[2].card = wrong;
    assert.throws(() => catalogueFromRegistry(value), /Card https:\/\/one\.example\.test\/: expected an object/);
  }
  const lost = registryFixture();
  delete lost.lectures[0].card;
  assert.throws(() => catalogueFromRegistry(lost), /Card https:\/\/two\.example\.test\/: missing card/);
  assert.throws(() => catalogueFromRegistry({}), /lectures must be an array/);
});

test('records are numbered 1…N together with the hidden ones', () => {
  for (const [change, message] of [
    [list => { list[0].position = 0; }, /Record position: expected 1…3 without gaps, got 0, 2, 3/],
    [list => { list[1].position = 1; }, /Record position: expected 1…3 without gaps, got 1, 1, 3/],
    [list => { list[2].position = 4; }, /Record position: expected 1…3 without gaps, got 1, 2, 4/],
    [list => { list[2].position = '3'; }, /Record position/],
    [list => { delete list[1].position; }, /Record position/],
    [list => { list.splice(1, 1); }, /Record position: expected 1…2 without gaps, got 1, 3/],
    [list => { list[1].catalogueHidden = 'false'; }, /Card https:\/\/hidden\.example\.test\/: catalogueHidden must be true or absent/],
    [list => { list[0].catalogueHidden = false; }, /Card https:\/\/two\.example\.test\/: catalogueHidden must be true or absent/],
  ]) {
    const value = registryFixture();
    change(value.lectures);
    assert.throws(() => catalogueFromRegistry(value), message);
  }
});

test('a missing or damaged registry is an error with its path, not an empty catalogue', () => {
  const folder = mkdtempSync(join(tmpdir(), 'catalogue-'));
  try {
    assert.throws(() => readCatalogue(folder), error => error.code === 'ENOENT' && error.message.includes('lectures.json'));
    mkdirSync(join(folder, '_PROJECT'));
    writeFileSync(join(folder, '_PROJECT', 'lectures.json'), '{"lectures": [');
    assert.throws(() => readCatalogue(folder), /lectures\.json: .*JSON/);
    writeFileSync(join(folder, '_PROJECT', 'lectures.json'), JSON.stringify(registryFixture()));
    assert.equal(readCatalogue(folder).lectures.length, 2);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the kind written in a card agrees with its visible label', () => {
  // Эти подписи называют учреждение, тему или формат встречи, вид у них задан вручную.
  const reviewed = {
    'kapo.pikov.expert/': 'course', 'sast.pikov.expert/': 'lecture', 'p19.pikov.expert/': 'lecture', 'ppk.pikov.expert/': 'course',
    '27001.pikov.expert/': 'lecture', 'appsec-lections.pikov.expert/': 'course', 'is.pikov.expert/': 'course', 'vkr.pikov.expert/': 'lecture',
    'rubin.pikov.expert/': 'lecture', 'rbpo-bpmn.pikov.expert/': 'reference', 'isprasopen-2026-day-01.pikov.expert/': 'reference',
    'isprasopen-2026-day-02.pikov.expert/': 'reference', 'gost56939-webinars.pikov.expert/': 'lecture', 'reverse.pikov.expert/': 'practice',
    '56939-lections.pikov.expert/': 'course', '56939-lections.pikov.expert/EP01/': 'lecture', 'fuzz-kit.pikov.expert/': 'course', 'pikov-live-stt.pikov.expert/': 'reference',
  };
  const labels = [[/\breference\b|\bguide\b/i, 'reference'], [/\bworkshop\b/i, 'practice'], [/\bcourse\b/i, 'course'], [/\blecture\b|\b(?:teaching|training) day\b/i, 'lecture']];
  const checked = new Set();
  for (const item of actual.lectures) {
    const key = item.url.replace('https://', '');
    const expected = reviewed[key] ?? labels.find(([label]) => label.test(item.formatEn))?.[1];
    assert.ok(expected, `${key}: подпись «${item.formatEn}» не говорит о виде, добавьте решение в список`);
    assert.equal(item.kind, expected, key);
    checked.add(key);
  }
  assert.deepEqual(Object.keys(reviewed).filter(key => !checked.has(key)), []);
});

test('real cards: English fields have no Russian text, all ten tasks are filled, four programmes', () => {
  let values = 0;
  for (const item of actual.lectures) {
    const english = [item.titleEn, item.formatEn, item.descriptionEn, item.shortEn, item.timeEn, item.startEn, item.statLabelEn, item.languageNoteEn,
      ...item.queries.en, ...item.tasks.map(task => task.goalEn),
      ...[item.display, item.homeDisplay].flatMap(display => display ? [display.kindEn, display.openEn, display.whereEn] : [])].filter(Boolean);
    for (const text of english) assert.doesNotMatch(text, /[а-яё]/i, item.url);
    values += english.length;
  }
  assert.ok(values > 54 * 6, `проверено только ${values} строк`);
  const steps = Object.fromEntries(TASK_IDS.map(id => [id, actual.lectures.flatMap(item => item.tasks).filter(task => task.id === id && task.step).length]));
  assert.deepEqual(steps, { start: 4, implement: 4, certify: 4, 'check-code': 4, teach: 4, systems: 4, law: 4, thesis: 2, ai: 3, team: 4 });
  assert.deepEqual(actual.lectures.filter(item => item.access === 'programme').map(item => item.url).sort(), [
    'https://new-courses.pikov.expert/#fuzzing', 'https://new-courses.pikov.expert/#pentest01',
    'https://new-courses.pikov.expert/#pvsstat', 'https://new-courses.pikov.expert/pentest-02.html',
  ]);
});
