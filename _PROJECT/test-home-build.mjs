// Сборщик главной _PROJECT/home/build.py: коды выхода, сохранность прежних страниц, правила источников,
// чужие знаки в названиях материалов. Сборщик работает во временной копии нужных файлов, настоящие
// страницы тест только читает. Образцы берутся из данных по их виду, а не по нынешнему содержанию:
// правка материала или текста, верная по правилам, эти проверки не ломает.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { CATEGORY_ORDER, MATERIAL_KINDS, TASK_IDS, catalogueFromRegistry } from './new-site-catalogue.mjs';
import { PAGE_FILES, SCRIPT_LABELS, pageOf, siteRoot, typography } from './root-page.mjs';

const BUILDER = '_PROJECT/home/build.py', REGISTRY = '_PROJECT/lectures.json';
const HOME = name => `_PROJECT/home/${name}`;
const PAGES = Object.values(PAGE_FILES);
// TEMP бывает записан коротко (RUNNER~1 вместо полного имени), а сборщик называет полный путь
const copy = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'home-build-')));
after(() => fs.rmSync(copy, { recursive: true, force: true }));
const at = name => path.join(copy, name);
for (const name of ['_PROJECT/home', REGISTRY, ...PAGES]) fs.cpSync(path.join(siteRoot, name), at(name), { recursive: true });

function python(options, input = '') {
  const run = spawnSync('python', ['-X', 'utf8', '-B', ...options], { encoding: 'utf8', input, windowsHide: true, maxBuffer: 1 << 26 });
  if (run.error) throw run.error;
  return { code: run.status, said: run.stdout, errors: run.stderr };
}
const build = (...options) => python([at(BUILDER), ...options]);
/** Все файлы копии и их содержимое: лишний .tmp или тронутая страница меняют этот список. */
const everything = () => Object.fromEntries(fs.readdirSync(copy, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
  .map(entry => path.join(entry.parentPath, entry.name)).sort()
  .map(file => [path.relative(copy, file), createHash('sha256').update(fs.readFileSync(file)).digest('hex')]));
/** На время проверки подменяет файлы копии: значение – новое содержимое, null – файла нет. Потом возвращает прежние. */
function replaced(files, run) {
  const was = Object.keys(files).map(name => [name, fs.readFileSync(at(name))]);
  try {
    for (const [name, content] of Object.entries(files)) if (content === null) fs.rmSync(at(name)); else fs.writeFileSync(at(name), content);
    return run();
  } finally {
    for (const [name, content] of was) { fs.rmSync(at(name), { recursive: true, force: true }); fs.writeFileSync(at(name), content); }
  }
}
const text = name => fs.readFileSync(at(name), 'utf8');
const data = name => JSON.parse(text(name));
const registry = () => data(REGISTRY);
const listed = source => source.lectures.filter(entry => !entry.catalogueHidden);
// Прежние страницы намеренно не похожи на собранные: одинаковую сборщик мог бы молча записать заново.
const OLD = Object.fromEntries(PAGES.map(name => [name, 'прежняя страница\n']));

/** Сборка обязана отказаться: код 3, названы файл и место, в папке не изменилось ничего. */
function refused(files, words, label) {
  return replaced({ ...OLD, ...files }, () => {
    const before = everything(), { code, errors } = build();
    assert.equal(code, 3, `${label}: код ${code}\n${errors}`);
    for (const word of [words].flat()) assert.ok(typeof word === 'string' ? errors.includes(word) : word.test(errors), `${label}: в сообщении нет «${word}»\n${errors}`);
    assert.deepEqual(everything(), before, `${label}: отказ сборщика изменил файлы`);
    return errors;
  });
}

test('the untouched project gives code 0 and the same bytes', () => {
  const before = everything();
  assert.ok(Object.keys(before).length > 12, 'копия проекта неполная');
  const check = build('--check');
  assert.equal(check.code, 0, check.said + check.errors);
  assert.equal(check.said.match(/: совпадает$/gm)?.length, PAGES.length, check.said);
  const run = replaced(OLD, () => ({ ...build(), after: everything() }));
  assert.equal(run.code, 0, run.errors);
  assert.deepEqual(run.said.match(/материалов \d+$/gm), PAGES.map(() => `материалов ${listed(registry()).length}`), run.said);
  assert.deepEqual(run.after, before, 'сборка дала другие страницы или оставила лишние файлы');
  assert.equal(build('--no-such-option').code, 2);
});

test('the same data written with other spaces gives the same pages', t => {
  const names = [REGISTRY, ...['texts.json', 'search.json', 'faq.json', 'profile.json'].map(HOME)];
  const escaped = value => JSON.stringify(value).replace(/[^\x20-\x7e]/g, sign => `\\u${sign.charCodeAt(0).toString(16).padStart(4, '0')}`);
  // Целое число бывает записано и как 1.0.
  const pretty = value => JSON.stringify(value, null, 4).replace(/^(\s*"\w+"): (\d+)(?=,?$)/gm, '$1 : $2.0');
  const ways = { 'в одну строку': JSON.stringify, 'с табуляцией и CRLF': value => `${JSON.stringify(value, null, '\t')}\n`.replaceAll('\n', '\r\n'), 'с четырьмя пробелами и числами 1.0': pretty, 'буквы кодами': escaped };
  // Как записан сам источник, неважно: различаться обязаны способы между собой, иначе проверялся бы один и тот же файл.
  for (const name of names) assert.equal(new Set(Object.values(ways).map(write => write(data(name)))).size, Object.keys(ways).length, `${name}: способы записи совпали`);
  for (const [way, write] of Object.entries(ways)) {
    const files = Object.fromEntries(names.map(name => [name, write(data(name))]));
    for (const name of names) assert.deepEqual(JSON.parse(files[name]), data(name), `${way}: ${name} записан с другими данными`);
    const { code, said, errors } = replaced(files, () => build('--check'));
    assert.equal(code, 0, `${way}: ${said}${errors}`);
  }
  t.diagnostic(`файлов ${names.length}, способов записи ${Object.keys(ways).length}`);
});

test('--check compares bytes: a spoiled page gives code 1 and stays as it was', t => {
  let checked = 0;
  for (const name of PAGES) {
    const page = fs.readFileSync(at(name)), html = page.toString('utf8'), heading = html.indexOf('</h1>');
    assert.ok(heading > 0);
    for (const [label, content, words] of [
      ['другая буква', `${html.slice(0, heading)}!${html.slice(heading)}`, `первая другая строка – ${html.slice(0, heading).split('\n').length}`],
      ['метка BOM', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), page]), 'лишняя метка BOM'],
      ['CRLF во всех строках', html.replaceAll('\n', '\r\n'), 'концы строк CRLF вместо LF'],
      ['CRLF в одной строке', html.replace('\n', '\r\n'), 'концы строк CRLF вместо LF'],
      ['лишняя пустая строка в конце', `${html}\n`, `первая другая строка – ${html.split('\n').length + 1}`],
      ['нет последнего перевода строки', html.slice(0, -1), `первая другая строка – ${html.split('\n').length}`],
      ['файла нет', null, 'файла нет'],
    ]) replaced({ [name]: content }, () => {
      const before = everything(), { code, said } = build('--check');
      const lines = said.split(/\r?\n/), about = file => lines.find(line => line.startsWith(`${at(file)}: `)) ?? '';
      assert.equal(code, 1, `${name}, ${label}: код ${code}\n${said}`);
      assert.ok(about(name).endsWith(words), `${name}, ${label}: сказано «${about(name)}»`);
      for (const other of PAGES) if (other !== name) assert.match(about(other), /: совпадает$/, `${name}, ${label}: другая страница`);
      assert.deepEqual(everything(), before, `${name}, ${label}: проверка изменила файлы`);
      checked++;
    });
  }
  assert.equal(checked, 14);
  t.diagnostic(`испорченных страниц ${checked}`);
});

/* ---------- Правила источников: сотни образцов за один запуск ---------- */

// Правила сборщика вызываются прямо, по одной записи на строку ввода. Неожиданный сбой правила – не отказ: он назван «СБОЙ».
const RULES = String.raw`
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("build", sys.argv[1])
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)
RULES = {"registry": build.materials_of, "search": build.search_faults, "script": lambda data: list(build.script_faults(data, "script"))}

def judge(rule, line):
    try:
        said = RULES[rule](json.loads(line, parse_float=build.number, parse_constant=build.no_number))
        return "" if rule == "registry" else "\n".join(said)
    except build.BuildError as error:
        return str(error)
    except Exception as error:
        return f"СБОЙ {error!r}"

print(json.dumps([judge(sys.argv[2], line) for line in sys.stdin]))
`;
/** Что сборщик говорит о каждом образце; пустая строка – принял. */
function judged(rule, samples) {
  const { code, said, errors } = python(['-c', RULES, at(BUILDER), rule], samples.map(sample => `${JSON.stringify(sample)}\n`).join(''));
  assert.equal(code, 0, errors);
  const answers = JSON.parse(said);
  assert.equal(answers.length, samples.length);
  const crashed = answers.findIndex(answer => answer.startsWith('СБОЙ'));
  assert.equal(crashed, -1, `правило сборщика упало: ${answers[crashed]} на ${JSON.stringify(samples[crashed])?.slice(0, 600)}`);
  return answers;
}

/** Адреса всех мест внутри записи: ['card', 'tasks', '0', 'id']. */
function placesOf(value, place = []) {
  const inner = value !== null && typeof value === 'object' ? Object.keys(value).flatMap(key => placesOf(value[key], [...place, key])) : [];
  return place.length ? [place, ...inner] : inner;
}
/** Копия записи с другим значением в одном месте; undefined убирает поле. */
function changed(source, place, value) {
  const result = structuredClone(source), last = place.at(-1);
  const parent = place.slice(0, -1).reduce((inner, key) => inner[key], result);
  if (value !== undefined) parent[last] = structuredClone(value);
  else if (Array.isArray(parent)) parent.splice(Number(last), 1);
  else delete parent[last];
  return result;
}
// Всё, что окажется в поле после опечатки или чужой программы.
const ODD = [undefined, null, true, false, 0, 1, 2, 1.5, '', ' ', '–', 'слово', '1', [], ['слово'], ['слово', 'слово'], [' '], [1], [[]], {}, { note: 'слово' }];

const DISPLAY = { kind: 'Семинар', kindEn: 'Seminar', open: 'Открыть', openEn: 'Open', where: 'На сайте', whereEn: 'On the site' };
/** Маленький реестр, где у первой карточки заполнены все поля, какие бывают. */
const SAMPLE = {
  lectures: [
    { position: 1, title: 'Первая', url: 'https://one.example.test/', card: {
      order: 2, category: 'rbpo', kind: 'lecture', access: 'open', titleEn: 'One', format: 'Лекция', formatEn: 'Lecture', description: 'О первой.', descriptionEn: 'About one.',
      start: 'Откройте слайд', startEn: 'Open a slide', short: 'Коротко.', shortEn: 'In short.', time: '2 ч', timeEn: '2 hours', languageNote: 'на русском', languageNoteEn: 'in Russian',
      stat: '40+', statLabel: 'слайдов', statLabelEn: 'slides', featured: true, spotlight: true, tags: ['ai', 'sast'], languages: ['ru', 'en'], downloads: ['PDF'], display: DISPLAY, homeDisplay: DISPLAY,
      queries: { ru: ['первая', 'один'], en: ['one'] }, tasks: [{ id: 'start', step: 1, goal: 'Прочитать', goalEn: 'Read' }, { id: 'law', more: 1 }],
    } },
    { position: 2, title: 'Скрытая', url: 'https://hidden.example.test/', catalogueHidden: true },
    { position: 3, title: 'Программа', url: 'https://three.example.test/#part', card: {
      order: 1, category: 'edu', kind: 'course', access: 'programme', titleEn: 'Programme', format: 'Курс', formatEn: 'Course', description: 'О программе.', descriptionEn: 'About the programme.',
      start: 'Напишите', startEn: 'Write', queries: { ru: ['программа'], en: ['programme'] }, tasks: [{ id: 'start', step: 2, goal: 'Договориться', goalEn: 'Arrange' }],
    } },
  ],
};
const card = change => source => change(source.lectures[0].card, source.lectures[0]);
// [что в реестре, верно ли это, как изменить образец]
const REGISTRY_CASES = [
  ['образец', true, () => {}],
  ['ни одной необязательной пары', true, card(x => { for (const field of ['short', 'time', 'languageNote', 'statLabel']) { delete x[field]; delete x[`${field}En`]; } })],
  ['только обязательные поля', true, card(x => { for (const field of ['stat', 'featured', 'spotlight', 'tags', 'languages', 'downloads', 'display', 'homeDisplay']) delete x[field]; })],
  ['запись снова показана', true, x => { delete x.lectures[1].catalogueHidden; x.lectures[1].card = { ...x.lectures[0].card, order: 3, tasks: [{ id: 'law', more: 2 }] }; }],
  ['программа с видом «лекция»', false, x => { x.lectures[2].card.kind = 'lecture'; }],
  ['открытый курс', true, x => { x.lectures[2].card.access = 'open'; }],
  ['featured строкой', false, card(x => { x.featured = 'false'; })],
  ['скрыта строкой', false, x => { x.lectures[1].catalogueHidden = 'false'; }],
  ['опечатка в имени поля', false, card(x => { x.desciption = x.description; })],
  ['поле записи внутри карточки', false, card(x => { x.title = 'Первая'; })],
  ['шаг и «Ещё по теме» сразу', false, card(x => { x.tasks[0].more = 1; })],
  ['одна задача дважды', false, card(x => { x.tasks.push({ id: 'start', more: 1 }); })],
  ['номер 0', false, x => { x.lectures[0].position = 0; }],
  ['номер повторяется в другом разделе', false, x => { x.lectures[2].position = 1; }],
  ['номер повторяет скрытую запись', false, x => { x.lectures[0].position = 2; }],
  ['пропуск в номерах', false, x => { x.lectures[2].position = 4; }],
  ['записи в другом порядке', true, x => { x.lectures.reverse(); }],
  ['порядок карточек с пропуском', false, card(x => { x.order = 3; })],
  ['шаги задачи с пропуском', false, x => { x.lectures[2].card.tasks[0].step = 3; }],
  ['«Ещё по теме» не с первого номера', false, card(x => { x.tasks[1].more = 2; })],
  ['один адрес у двух материалов', false, x => { x.lectures[2].url = x.lectures[0].url; }],
  ['адреса различает только косая черта', false, x => { x.lectures[2].url = 'https://one.example.test'; }],
  ['нет ни одной записи', false, x => { x.lectures = []; }],
  ['показывать нечего', false, x => { x.lectures = [{ ...x.lectures[1], position: 1 }]; }],
  ['записи не списком', false, x => { x.lectures = { ...x.lectures }; }],
  ...['https://one.example.test', 'https://a-1.example.test/page.html', 'https://one.example.test/part/#two', 'https://one.example.test/a/b.html?x=1&y=2#z', 'https://one.example.test/%D0%B0'].map(url => [`адрес ${url}`, true, card((_, entry) => { entry.url = url; })]),
  ...['https://', 'https:///page.html', 'https://one..test/', 'https://one example.test/', 'HTTPS://one.example.test/', 'https://One.example.test/', 'http://one.example.test/', '//one.example.test/', 'https://one.example.test:8443/', 'https://user:secret@one.example.test/',
    'https://user@one.example.test/', 'https://localhost/', 'https://127.0.0.1/', 'https://-one.example.test/', 'https://one.example.test//page.html', 'https://one.example.test/../page.html', 'https://one.example.test/a b', 'https://one.example.test/лекция', ' https://one.example.test/',
    'https://one.example.test/\n', 'https://one.example.test#two', 'https://one.example.test/"onclick="', 'javascript:alert(1)'].map(url => [`адрес ${JSON.stringify(url)}`, false, card((_, entry) => { entry.url = url; })]),
];

test('the builder and new-site-catalogue.mjs give one answer about every registry', t => {
  // Образец обязан содержать все поля карточек, которые есть в настоящем реестре: иначе часть правил осталась бы без проверки.
  const known = new Set(SAMPLE.lectures.flatMap(entry => Object.keys(entry.card ?? {})));
  assert.deepEqual([...new Set(listed(registry()).flatMap(entry => Object.keys(entry.card)))].filter(field => !known.has(field)), [], 'в образце нет этих полей карточки');
  const samples = REGISTRY_CASES.map(([label, valid, change]) => { const value = structuredClone(SAMPLE); change(value); return { label, valid, value }; });
  // Каждое место образца по очереди получает каждое странное значение.
  for (const place of placesOf(SAMPLE)) for (const odd of ODD) samples.push({ label: `${place.join('.')} = ${JSON.stringify(odd)}`, place, odd, value: changed(SAMPLE, place, odd) });
  const catalogue = value => { try { catalogueFromRegistry(value); return ''; } catch (error) { return error.message; } };
  const answers = judged('registry', samples.map(({ value }) => value)), different = [], unnamed = [];
  let accepted = 0, named = 0;
  for (const [n, { label, valid, place, odd, value }] of samples.entries()) {
    const ours = answers[n], theirs = catalogue(value);
    if (Boolean(ours) !== Boolean(theirs)) different.push(`${label}: сборщик – ${ours || 'принял'}; new-site-catalogue.mjs – ${theirs || 'принял'}`);
    if (valid !== undefined) assert.equal(!ours, valid, `${label}: ${ours || 'принято'}`);
    if (!ours) { accepted++; continue; }
    // Когда из списка пропала строка, не подходят номера соседних материалов: названы они, а не этот.
    if (!place || (odd === undefined && /^\d+$/.test(place.at(-1)))) continue;
    // Отказ называет материал и поле: любую часть пути, кроме общих слов. Записи без отметки catalogueHidden не хватает карточки.
    const entry = value.lectures?.[place[1]], fields = place.slice(2).filter(part => part !== 'card' && !/^\d+$/.test(part)).map(part => (part === 'catalogueHidden' && odd === undefined ? 'card' : part));
    if (!entry || !fields.length) continue;
    named++;
    const name = typeof entry.url === 'string' && entry.url.trim() ? entry.url : `запись ${Number(place[1]) + 1}`;
    if (!ours.includes(name) || !fields.some(field => ours.includes(field))) unnamed.push(`${label}: ${ours}`);
  }
  assert.deepEqual(different, []);
  assert.deepEqual(unnamed, [], 'в отказе не названы материал и поле');
  assert.ok(accepted > 60 && named > 1000, `принято ${accepted} из ${samples.length}, отказов с адресом и полем ${named}`);
  t.diagnostic(`реестров ${samples.length}, из них принято ${accepted}, отказов с адресом и полем ${named}`);
});

test('sections and tasks of the page are those of the registry rules', () => {
  const { sections, groups, tasks } = data(HOME('texts.json'));
  assert.deepEqual(sections.map(({ id }) => id).sort(), [...CATEGORY_ORDER].sort());
  assert.deepEqual(tasks.map(({ id }) => id).sort(), [...TASK_IDS].sort());
  assert.ok(groups.every(({ category }) => CATEGORY_ORDER.includes(category)));
});

// Маленький каталог и словарь поиска с записями всех видов. Запросы обращаются к каждому разделу словаря: порча любого из них
// меняет хотя бы один ответ.
const FOUND = [
  ['composition', 'lecture', 'rbpo', 'Состав программы', 'Software composition', ['перечень библиотек'], ['list of libraries'], { tags: ['sbom'] }],
  ['fuzzing', 'practice', 'offense', 'Фаззинг программ', 'Fuzzing of programs', ['случайные данные', 'sast dast'], ['random input']],
  ['linux', 'lecture', 'os', 'Защита Linux', 'Linux hardening', ['права доступа'], ['access rights']],
  ['windows', 'course', 'os', 'Устройство Windows', 'Windows internals', ['реестр и службы'], ['services']],
  ['standard', 'reference', 'reg', 'ГОСТ о разработке', 'Development standard', ['требования стандарта'], ['requirements']],
  ['school', 'course', 'edu', 'Школа разработки', 'Development school', ['обучение команды'], ['team training'], { access: 'programme' }],
  ['review', 'practice', 'offense', 'Разбор кода', 'Code review', ['ошибки в коде'], ['defects']],
].map(([name, kind, category, title, titleEn, ru, en, rest]) => ({ url: `https://${name}.pikov.expert/`, kind, category, title, titleEn, access: 'open', queries: { ru, en }, ...rest }));
const WORDS = {
  keys: [{ to: ['standard', 'composition'], q: ['главный документ', 'первая тема'] }],
  synonyms: [{ terms: ['перечень', 'опись'] }, { terms: ['sbom', 'спецификация'], tag: 'sbom' }, { terms: ['операционная система', 'ос'], category: 'os' }],
  service: { ru: ['как', 'на'], en: ['how', 'of'] },
  intents: [{ id: 'course', kinds: ['course'], also: ['lecture'], words: ['курс', 'course'] }, { id: 'practice', kinds: ['practice'], also: ['lecture'], words: ['практикум', 'workshop'] }],
  abbreviations: { whole: ['кии'], names: ['гост'] }, whole: ['sast dast'], absent: ['гост на английском'], present: ['вебинар'], apart: ['widows'],
  course: { ru: ['разработка'], en: ['development'], around: ['гост'] },
  tasks: { ru: { start: ['прочит', '=с нуля'] }, en: { start: ['read'], law: ['law$'] } },
};
const QUERIES = ['главный документ', 'первая тема', 'опись', 'спецификация', 'sbom', 'ос', 'операционная система', 'первая тема windows', 'фазинг', 'dast', 'dast фаззинг', 'как', 'how', 'как защита', 'кии', 'гостями', 'гост', 'гост на английском', 'курс', 'курс windows', 'курс защита', 'практикум', 'практикум программ',
  'курс гост разработка', 'course development', 'прочитать', 'с нуля', 'read', 'law', 'widows', 'linux.pikov.expert', 'xyzzy', ''];
const createHomeSearch = createRequire(import.meta.url)(at(HOME('search.js')));
/** Ответы настоящего поиска с таким словарём; если он остановился с ошибкой – её текст. */
function answersOf(words) {
  const lists = [{ id: 'start', names: ['Разобраться с нуля'], urls: [FOUND[0].url] }];
  try {
    return JSON.stringify(['ru', 'en'].map(lang => { const finder = createHomeSearch(FOUND, words, lang, lists); return QUERIES.flatMap(query => ['', 'course'].map(kind => finder.search(query, kind))); }));
  } catch (error) { return `остановился: ${error.message}`; }
}
// Чем словарь портят: пропал раздел, строка вместо списка, пустое слово, опечатка в имени, тема без значащего слова.
const BROKEN_WORDS = [
  ...placesOf(WORDS).filter(place => !/\d/.test(place.join()) && !(place[0] === 'tasks' && place.length === 3)).map(place => [place, undefined]),
  ...['to', 'q'].flatMap(field => [undefined, 'standard'].map(odd => [['keys', '0', field], odd])),
  ...[undefined, 'опись', [''], ['–'], ['опись', '']].map(odd => [['synonyms', '0', 'terms'], odd]),
  [['synonyms', '1', 'tag'], ['sbom']], [['synonyms', '1'], { terms: ['sbom', 'спецификация'], tags: 'sbom' }], [['synonyms', '2', 'category'], 'oss'], [['synonyms', '2'], { terms: ['операционная система', 'ос'], section: 'os' }],
  ...['id', 'kinds', 'also', 'words'].map(field => [['intents', '0', field], undefined]), [['intents', '0', 'kinds'], ['courses']], [['intents', '1', 'also'], ['courses']], [['intents', '0', 'words'], 'курс'],
  [['service', 'ru'], 'как'], [['service', 'en'], ['']], [['course', 'ru'], 'разработка'], [['course', 'around'], ['–']], [['course', 'around'], [null]],
  ...['ru', 'en', 'around'].flatMap(name => ['как', 'of', 'курс', 'я', 'как на практикум'].map(odd => [['course', name], [odd]])),
  [['apart'], 'widows'], [['apart'], ['']], [['apart'], ['–']], [['apart'], [null]],
  [['tasks', 'ru', 'start'], 'прочит'], [['tasks', 'en', 'start', '0'], 7], [['tasks', 'ru'], { begin: WORDS.tasks.ru.start }],
];
// Разделы, которые бывают пустыми: сравнений, отсутствующих тем, похожих слов и сокращений в словаре может не быть.
const EMPTY_WORDS = [['whole'], ['absent'], ['present'], ['apart'], ['abbreviations', 'whole'], ['abbreviations', 'names'], ['course', 'ru'], ['course', 'en'], ['course', 'around'], ['intents', '0', 'also'], ['tasks', 'ru', 'start']];

test('every part of search.json that the search reads is required in its form', t => {
  assert.deepEqual(judged('search', [WORDS, data(HOME('search.json')), ...EMPTY_WORDS.map(place => changed(WORDS, place, []))]).filter(Boolean), [], 'верный словарь не принят');
  const reference = answersOf(WORDS), modes = reference.startsWith('остановился') ? [] : [...new Set(JSON.parse(reference).flat().map(({ mode }) => mode))].sort();
  assert.deepEqual(modes, ['empty', 'exact', 'fixed', 'kind', 'none', 'partial', 'start'], `запросы обращаются не ко всему поиску: ${reference.slice(0, 200)}`);
  // Испорченный словарь: сборщик называет место, а настоящий поиск с ним останавливается или отвечает иначе.
  const broken = BROKEN_WORDS.map(([place, odd]) => changed(WORDS, place, odd)), answers = judged('search', broken), harmless = [];
  let stopped = 0;
  for (const [n, [place, odd]] of BROKEN_WORDS.entries()) {
    const label = `${place.join('.')} = ${JSON.stringify(odd)}`, answer = answersOf(broken[n]);
    assert.ok(answers[n].includes(place.join('.')), `${label}: сборщик сказал «${answers[n]}»`);
    if (answer.startsWith('остановился')) stopped++;
    else if (answer === reference) harmless.push(label);
  }
  assert.deepEqual(harmless, [], 'ответы поиска от этой порчи не изменились: пример ничего не доказывает');
  // И наоборот: какое бы значение ни стояло в словаре, принятый сборщиком словарь поиск не останавливает.
  const samples = placesOf(WORDS).flatMap(place => ODD.map(odd => ({ label: `${place.join('.')} = ${JSON.stringify(odd)}`, value: changed(WORDS, place, odd) })));
  const verdicts = judged('search', samples.map(({ value }) => value)), passed = samples.filter((_, n) => !verdicts[n]);
  for (const { label, value } of passed) assert.doesNotMatch(answersOf(value), /^остановился/, label);
  assert.ok(passed.length > 50 && samples.length - passed.length > 500, `принято ${passed.length} из ${samples.length}`);
  t.diagnostic(`испорченных словарей ${broken.length}, поиск остановился на ${stopped}; странных значений ${samples.length}, принято ${passed.length}`);
});

test('every topic of the study order gives the search a condition', t => {
  // Тема без условия подходит к любому запросу: на одно слово «курс» поиск ответил бы порядком изучения.
  const hollow = (words, text) => createHomeSearch(FOUND, { ...words, course: { ru: [text], en: [text], around: [] } }, 'ru').search('курс').course;
  const empty = [...Object.values(WORDS.service).flat(), ...WORDS.intents.flatMap(({ words }) => words), 'Как', 'я', 'x', 'курс на практикум', 'я – how'];
  const full = ['гост', 'ГОСТ', '2024', '7', 'c++', 'С++', 'ещё', 'курс разработки', 'как писать', 'учебник', 'курсовая', 'laboratory'];
  for (const [texts, want] of [[empty, true], [full, false]]) for (const name of ['ru', 'en', 'around']) {
    const answers = judged('search', texts.map(text => changed(WORDS, ['course', name], [text])));
    for (const [n, text] of texts.entries()) {
      assert.equal(hollow(WORDS, text), want, `поиск: «${text}»`);
      assert.match(answers[n], want ? new RegExp(`^в поле course\\.${name}\\.0 нет темы: «`) : /^$/, `сборщик: «${text}»`);
    }
  }
  // Другую форму слова узнаёт только сам поиск, поэтому темы настоящего словаря проверяет он.
  const real = data(HOME('search.json')), topics = Object.values(real.course).flat();
  assert.deepEqual(['для', 'курсов', 'лекций', 'trained'].filter(text => !hollow(real, text)), [], 'пустая тема не замечена');
  assert.deepEqual(topics.filter(text => hollow(real, text)), [], 'тема не даёт условия поиска');
  t.diagnostic(`тем в словаре ${topics.length}, образцов ${empty.length + full.length}`);
});

test('a label for app.js may contain only what app.js puts into it, and none may be lost', t => {
  const kinds = Object.fromEntries(MATERIAL_KINDS.map(kind => [kind, 'Вид']));
  const labels = { ...Object.fromEntries(Object.keys(SCRIPT_LABELS).map(name => [name, 'Подпись'])), kinds };
  const samples = [{ label: 'без подстановок', valid: true, value: labels }];
  const add = (label, valid, change) => { const value = structuredClone(labels); change(value); samples.push({ label, valid, value }); };
  for (const [name, words] of Object.entries(SCRIPT_LABELS)) {
    for (const word of ['q', 'n', 'word', 'kind', 'nn', 'Q', 'имя']) add(`${name}: {${word}}`, words.includes(word), x => { x[name] = `Подпись {${word}}.`; });
    // app.js понимает только {имя}: всё прочее, что умеет Python, читатель увидел бы как есть.
    for (const part of ['{', '}', '{}', '{{n}}', '{ n }', '{n!r}', '{n:>3}', '{0}']) add(`${name}: ${part}`, false, x => { x[name] = `Подпись ${part}`; });
    for (const odd of [undefined, null, '', ' ', 7, ['Подпись']]) add(`${name} = ${JSON.stringify(odd)}`, false, x => { if (odd === undefined) delete x[name]; else x[name] = odd; });
  }
  for (const kind of MATERIAL_KINDS) { add(`нет вида ${kind}`, false, x => { delete x.kinds[kind]; }); add(`${kind}: {n}`, false, x => { x.kinds[kind] = 'Вид {n}'; }); }
  add('лишняя подпись', false, x => { x.hFoudn = 'Подпись'; });
  add('лишний вид', false, x => { x.kinds.programme = 'Программа'; });
  add('нет видов', false, x => { delete x.kinds; });
  for (const [n, said] of judged('script', samples.map(({ value }) => value)).entries()) assert.equal(!said, samples[n].valid, `${samples[n].label}: ${said || 'принято'}`);
  assert.ok(samples.filter(({ valid }) => valid).length > 30 && samples.length > 300);
  t.diagnostic(`подписей ${samples.length}`);
});

/* ---------- Сборка целиком ---------- */

const json = edit => source => { const value = JSON.parse(source); return JSON.stringify(edit(value) ?? value); };
/** Первая показанная запись: у ошибки в ней сборщик обязан назвать её адрес. */
const [FIRST] = listed(registry()), firstOf = source => source.lectures.find(entry => entry.url === FIRST.url);
/** Пары языков about.html и правка одной из них: кусок – всё место с парой, русский и английский тексты. */
const PAIR = /(<span data-l="ru">)([^]*?)(<\/span>)(\s*)(<span data-l="en">)([^]*?)(<\/span>)/g;
const pair = (n, edit) => source => { const place = [...source.matchAll(PAIR)][n]; return source.slice(0, place.index) + edit(...place.slice(1)) + source.slice(place.index + place[0].length); };
/** Правка первого числа на первом экране: число и подпись. */
const stat = edit => source => source.replace(/(<div class="stat"[^>]*>\s*<b>)([^<]*)(<\/b>)([^]*?)(<\/div>)/, (_, open, number, close, caption, end) => { const [n, name] = edit(number, caption); return open + n + close + name + end; });
// [что сломано, файл, как, что обязано быть в сообщении]
const SOURCE_FAULTS = [
  ['строка вместо записи', REGISTRY, json(x => { x.lectures[3] = 'https://example.test/'; }), /lectures\.json[^]*запись 4: нужен объект/],
  ['запись без адреса', REGISTRY, json(x => { delete x.lectures.find(entry => !entry.catalogueHidden).url; }), /lectures\.json[^]*запись \d+: нет поля url/],
  ['карточка без обязательного поля', REGISTRY, json(x => { delete firstOf(x).card.startEn; }), ['lectures.json', `${FIRST.url}: нет поля card.startEn`]],
  ['адрес без имени сайта', REGISTRY, json(x => { firstOf(x).url = 'https://'; }), ['lectures.json', 'https://: адрес в поле url пишется так: ']],
  ['номер записи не с единицы', REGISTRY, json(x => { x.lectures.find(entry => entry.position === 1).position = 0; }), /lectures\.json[^]*position: нужны номера от 1 до \d+ без пропусков и повторов\. Нет 1, не подходят https:\S+ – 0/],
  ['реестр не объект', REGISTRY, () => '[]', /lectures\.json: в поле lectures нужен непустой список/],
  ['нет итогов реестра', REGISTRY, json(x => { delete x.summary; }), /lectures\.json: нет поля 'summary'/],
  ['другое число карточек в итогах', REGISTRY, json(x => { x.summary.cards++; }), /lectures\.json: карточек \d+, в summary\.cards – \d+/],
  ['не число JSON', REGISTRY, source => json(x => { x.updated = 'сюда'; })(source).replace('"сюда"', 'NaN'), /lectures\.json: .*NaN – не число JSON/],
  ['вебинары одним куском', HOME('texts.json'), json(x => { x.pages.ru.course.webinars.pop(); }), [/texts\.json, страница ru: /, /\["webinars"\]/]],
  ['лишняя скобка в шаблоне', HOME('texts.json'), json(x => { x.pages.en.onPage = 'On {where}: {start}{'; }), ['texts.json, страница en: ', 'в шаблоне «On {where}: {start}{» лишняя скобка']],
  ['лишняя скобка рядом с числом материалов', HOME('texts.json'), json(x => { x.pages.ru.all += ' {'; }), /texts\.json, страница ru: .*лишняя скобка/],
  ['чужая подстановка в кнопке', HOME('texts.json'), json(x => { x.pages.ru.script.more = 'Показать ещё {q}'; }), ['texts.json', 'в подписи pages.ru.script.more лишнее {q}: app.js подставляет {n}']],
  ['чужая подстановка в примечании', HOME('texts.json'), json(x => { x.pages.ru.script.nFixed = 'Показано по запросу «{q}».'; }), ['texts.json', 'в подписи pages.ru.script.nFixed лишнее {q}: app.js подставляет {n}, {word}, {kind}']],
  ['подпись пропала на обоих языках', HOME('texts.json'), json(x => { delete x.pages.en.script.hNone; delete x.pages.ru.script.hNone; }), ['texts.json', 'нет поля pages.en.script.hNone', 'нет поля pages.ru.script.hNone']],
  ['подпись не текст', HOME('texts.json'), json(x => { x.pages.ru.script.hNone = x.pages.en.script.hNone = null; }), ['texts.json', 'в поле pages.ru.script.hNone нет текста']],
  ['поля нет на одном языке', HOME('texts.json'), json(x => { delete x.pages.en.script.nSpell; }), 'texts.json: у двух языков разные поля: pages.*.script.nSpell'],
  ['строка вместо раздела', HOME('texts.json'), json(x => { x.pages.ru.course = 'Курс'; }), 'texts.json: у двух языков разные поля: pages.*.course'],
  ['поля нет на обоих языках', HOME('texts.json'), json(x => { delete x.pages.en.h1; delete x.pages.ru.h1; }), "texts.json, страница en: нет поля 'h1'"],
  ['пустой заголовок', HOME('texts.json'), json(x => { x.pages.ru.question = ' '; }), 'texts.json: пустой текст в pages.ru.question'],
  ['нет раздела на английском', HOME('texts.json'), json(x => { delete x.pages.en.english; }), 'texts.json: у двух языков разные поля: pages.*.english'],
  ['нет строки о русской версии', HOME('texts.json'), json(x => { delete x.pages.en.russian; }), "texts.json, страница en: нет поля 'russian'"],
  ['шаг курса о чужом материале', HOME('texts.json'), json(x => { x.course[0].item = 'no-such-material'; }), 'texts.json: материала no-such-material нет'],
  ['задача без материалов', HOME('texts.json'), json(x => { x.tasks.push({ ...x.tasks[0], id: 'empty' }); }), /lectures\.json: в задаче empty нет ни одного шага/],
  ['раздела нет в текстах', HOME('texts.json'), json(x => { x.sections = x.sections.filter(({ id }) => id !== FIRST.card.category); }), [/lectures\.json: раздела нет в texts\.json: /, FIRST.url]],
  ['задачи нет в текстах', HOME('texts.json'), json(x => { x.tasks = x.tasks.filter(({ id }) => id !== FIRST.card.tasks[0].id); }), [/lectures\.json: задач /, `'${FIRST.card.tasks[0].id}'`]],
  ['другое число программ', HOME('texts.json'), json(x => { x.counts.programmes++; }), /Программ по договорённости .* поправить texts\.json/],
  ['шаг курса пропал', HOME('texts.json'), json(x => { x.course.pop(); }), /Шагов курса .* поправить texts\.json/],
  ['материал выпал из группы', HOME('texts.json'), json(x => { x.groups[0].items.pop(); }), /texts\.json: группы раздела \w+ не совпали с каталогом: \['/],
  ['материал в группе дважды', HOME('texts.json'), json(x => { x.groups[0].items.push(x.groups[0].items[0]); }), /texts\.json: группы раздела \w+ не совпали с каталогом: есть повтор/],
  ['незнакомый значок', HOME('texts.json'), json(x => { x.tasks[0].icon = 'no-such-icon'; }), 'texts.json: значка no-such-icon нет'],
  ['оборванный JSON', HOME('texts.json'), source => source.slice(0, source.lastIndexOf('}')), /texts\.json: ошибка в JSON, строка \d+/],
  ['не UTF-8', HOME('texts.json'), source => Buffer.concat([Buffer.from(source.slice(0, 40)), Buffer.from([0xd0, 0x20]), Buffer.from(source.slice(40))]), /texts\.json: файл не в UTF-8/],
  ['половина символа', HOME('texts.json'), json(x => { x.mail = `\ud83d${x.mail}`; }), /texts\.json: запись не того вида/],
  ['пустой файл счётчика', HOME('metrika.html'), () => '\n', /metrika\.html: файл пустой/],
  ['нет файла знака', HOME('mark.svg'), () => null, /mark\.svg/],
  ['ответа нет', HOME('faq.json'), json(x => { delete x.ru[1].answer; }), ['faq.json', 'нет поля ru.1.answer']],
  ['запросы к ответу строкой', HOME('faq.json'), json(x => { x.en[0].queries = 'sbom'; }), ['faq.json', 'в поле en.0.queries нужен список']],
  ['лишняя скобка в ответе', HOME('faq.json'), json(x => { x.ru[1].answer += '}'; }), /faq\.json: .*лишняя скобка/],
  ['список вместо двух языков', HOME('faq.json'), () => '[]', ['faq.json: записи заполнены с ошибками', 'во всём файле нужен объект']],
  ['нет записи об авторе', HOME('profile.json'), json(x => { x.ru['@graph'].shift(); }), /profile\.json: для ru нужны записи Person и WebSite/],
  ['строка вместо записи об авторе', HOME('profile.json'), json(x => { x.en['@graph'] = 'Person'; }), /profile\.json: запись не того вида/],
  ['нет синонимов поиска', HOME('search.json'), json(x => { delete x.synonyms; }), ['search.json', 'нет поля synonyms']],
  ['нет английских слов вопроса', HOME('search.json'), json(x => { delete x.service.en; }), ['search.json', 'нет поля service.en']],
  ['тема из одного служебного слова', HOME('search.json'), json(x => { x.course.around.push('для'); }), /search\.json: [^]*в поле course\.around\.\d+ нет темы: «для» не даёт условия поиска/],
  ['текст без перевода', HOME('about.html'), pair(0, (a, ru, b) => a + ru + b), /about\.html, строка \d+: у текста нет пары на другом языке: <span data-l="ru">/],
  ['два текста потеряли перевод на разных языках', HOME('about.html'), source => pair(0, (a, ru, b) => a + ru + b)(pair(3, (a, ru, b, gap, c, en, d) => c + en + d)(source)), /about\.html, строка \d+: у текста нет пары на другом языке: <span data-l="ru">/],
  ['пустой перевод', HOME('about.html'), pair(2, (a, ru, b, gap, c, en, d) => `${a}${ru}${b}${gap}${c}&nbsp;<b></b>${d}`), /about\.html, строка \d+: у текста нет пары/],
  ['слова между двумя языками', HOME('about.html'), pair(2, (a, ru, b, gap, c, en, d) => `${a}${ru}${b} и ${c}${en}${d}`), /about\.html, строка \d+: у текста нет пары/],
  ['две части на одном языке', HOME('about.html'), pair(2, (a, ru, b, gap, c, en, d) => `${a}${ru}${b}${gap}${a}${en}${d}`), /about\.html, строка \d+: у текста нет пары/],
  ['пара языков записана иначе', HOME('about.html'), pair(2, (a, ru, b, gap, c, en, d) => `<span lang="ru" data-l="ru">${ru}${b}${gap}<span lang="en" data-l="en">${en}${d}`), /about\.html: не удалось оставить один язык/],
  ['ни одной пары', HOME('about.html'), source => source.replaceAll(' data-l=', ' data-lang='), /about\.html, строка 1: у текста нет пары/],
  ['другое число материалов', HOME('about.html'), source => source.replace(/id="lectureCount">\d+/, 'id="lectureCount">1'), /about\.html: материалов в «Обо мне» \['1'\]/],
  ['слово вместо числа', HOME('about.html'), stat((number, caption) => ['много', caption]), /about\.html: в числах первого экрана нужны число и подпись/],
  ['число без подписи', HOME('about.html'), stat(() => ['25+', '']), /about\.html: в числах первого экрана нужны число и подпись/],
  ['вместо подписи знак', HOME('about.html'), stat(() => ['25', '<span data-l="ru">+</span><span data-l="en">+</span>']), /about\.html: в числах первого экрана нужны число и подпись/],
  ['нет раздела с контактами', HOME('about.html'), source => source.replace('id="contacts"', 'id="contact"'), /about\.html, контакты/],
  ['конец блока внутри сценария', HOME('app.js'), source => `${source}// </SCRIPT>\n`, /app\.js: «<\/script» закроет/],
  ['конец блока внутри стилей', HOME('style.css'), source => `${source}/* </style> */\n`, /style\.css: «<\/style» закроет/],
  ['нет тёмной палитры', HOME('style.css'), source => source.replace('/* dark:begin */', ''), /style\.css, тёмная палитра/],
];

test('any fault of a source gives code 3 with the name of the file, the previous pages stay', t => {
  for (const [label, name, spoil, words] of SOURCE_FAULTS) {
    const was = text(name), spoiled = spoil(was);
    assert.notEqual(String(spoiled), was, `${label}: файл не испорчен`);
    refused({ [name]: spoiled }, words, label);
  }
  // Проверка без записи при таком источнике тоже не говорит «страницы разошлись».
  const [label, name, spoil] = SOURCE_FAULTS[0];
  replaced({ [name]: spoil(text(name)) }, () => assert.equal(build('--check').code, 3, label));
  // Сбой в самом сборщике – тоже не код 1.
  const broken = text(BUILDER).replace('return url.removeprefix(', 'return url.no_such_method(');
  assert.notEqual(broken, text(BUILDER));
  refused({ [BUILDER]: broken }, /ошибка в самом сборщике|запись не того вида/, 'сбой сборщика');
  t.diagnostic(`источников с ошибками ${SOURCE_FAULTS.length}`);
});

/* ---------- Запись страниц ---------- */

// Сборка, в которой не удаются выбранные шаги: replace – номера переименований, unlink – конец имени файла, который не удаляется.
// После первой замены на диске нет места: ни одна запись не удаётся. Поэтому вернуть страницу можно только переименованием.
const FAILING = String.raw`
import builtins, errno, importlib.util, io, json, os, pathlib, sys
spec = importlib.util.spec_from_file_location("build", sys.argv[1])
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)
plan, calls = json.loads(sys.argv[2]), []
rename, opened, unlink = os.replace, io.open, pathlib.Path.unlink

def no_space(file, mode="r", *rest, **options):
    if set(mode) & set("wax+"):
        raise OSError(errno.ENOSPC, "нет места на диске", str(file))
    return opened(file, mode, *rest, **options)

def failing_replace(source, target, **options):
    calls.append(target)
    if len(calls) in plan.get("replace", []):
        raise PermissionError(errno.EACCES, "файл занят", str(target))
    rename(source, target, **options)
    builtins.open = io.open = no_space

def failing_unlink(path, *rest, **options):
    if str(path).endswith(plan.get("unlink", "|")):
        raise PermissionError(errno.EACCES, "файл занят", str(path))
    return unlink(path, *rest, **options)

os.replace, pathlib.Path.unlink = failing_replace, failing_unlink
for stream in (sys.stdout, sys.stderr):
    stream.reconfigure(encoding="utf-8")
sys.exit(build.main([]))
`;
const failing = plan => python(['-c', FAILING, at(BUILDER), JSON.stringify(plan)]);
const [FIRST_PAGE, SECOND_PAGE] = PAGES;

/** Что осталось не так после сбоя второй замены: прежние страницы на месте, лишних файлов нет. */
function traces() {
  return replaced(OLD, () => {
    const before = everything(), { code, errors } = failing({ replace: [2] }), now = everything();
    const found = Object.keys({ ...before, ...now }).filter(name => before[name] !== now[name]).map(name => (name in before ? 'изменился ' : 'лишний ') + name);
    for (const name of Object.keys(now)) if (!(name in before)) fs.rmSync(at(name));
    return [...(code === 3 && errors.includes('файл занят') ? [] : [`код ${code}: ${errors}`]), ...found];
  });
}

test('when the second page cannot be written, the first one returns, even with no space on the disk', () => {
  assert.deepEqual(traces(), []);
  // Та же проверка на сборщике, который возвращает страницу новой записью: на полном диске это не выйдет.
  const builder = text(BUILDER), back = 'os.replace(old[path], path)';
  assert.equal(builder.split(back).length, 2, `в сборщике нет места «${back}»`);
  assert.match(replaced({ [BUILDER]: builder.replace(back, () => 'path.write_bytes(old[path].read_bytes())') }, traces).join('; '), /изменился index\.html/);
  // Без подмен: на месте второй страницы папка, заменить её файлом нельзя ни в Windows, ни в Linux.
  for (const content of [OLD[FIRST_PAGE], null]) replaced({ [FIRST_PAGE]: content, [SECOND_PAGE]: null }, () => {
    fs.mkdirSync(at(SECOND_PAGE));
    fs.writeFileSync(path.join(at(SECOND_PAGE), 'note.txt'), 'папка вместо страницы\n');
    const before = everything(), { code, errors } = build();
    assert.equal(code, 3, errors);
    assert.deepEqual(everything(), before, content === null ? 'осталась новая первая страница' : 'первая страница не вернулась');
  });
});

test('a page closed for writing leaves no copies behind', () => {
  for (const closed of PAGES) replaced(OLD, () => {
    const before = everything();
    fs.chmodSync(at(closed), 0o444);
    try {
      // Windows такую страницу заменить не даст, Linux и macOS дадут. Копия тоже закрыта от записи, но убрать её нужно везде.
      const { code, errors } = build();
      assert.equal(code, process.platform === 'win32' ? 3 : 0, `${closed}: ${errors}`);
      if (code) assert.deepEqual(everything(), before, closed);
      assert.deepEqual(Object.keys(everything()), Object.keys(before), closed);
      assert.doesNotMatch(errors, /Временный файл остался/, closed);
    } finally { fs.chmodSync(at(closed), 0o666); }
  });
});

test('when the first page cannot return either, its copy stays and is named', () => {
  const extra = before => Object.keys(everything()).filter(name => !(name in before));
  replaced(OLD, () => {
    const before = everything(), { code, errors } = failing({ replace: [2, 3] }), left = extra(before);
    assert.equal(code, 3, errors);
    assert.match(left.join(), /^index\.html\.\w+\.old$/, 'рядом должна остаться одна копия прежней страницы');
    assert.equal(text(left[0]), OLD[FIRST_PAGE]);
    assert.notEqual(text(FIRST_PAGE), OLD[FIRST_PAGE]);
    assert.equal(text(SECOND_PAGE), OLD[SECOND_PAGE]);
    // Сказано о каждой странице: где копия первой и что вторая не тронута.
    const lines = errors.split(/\r?\n/).map(line => line.trim());
    assert.ok(lines.some(line => line.startsWith(`${at(FIRST_PAGE)}: стоит новая страница, прежняя сохранена в ${at(left[0])} (`)), errors);
    assert.ok(lines.includes(`${at(SECOND_PAGE)}: всё как было`), errors);
    // Следующая сборка чужую копию не трогает.
    assert.equal(build().code, 0);
    assert.deepEqual(extra(before), left);
    assert.equal(text(left[0]), OLD[FIRST_PAGE]);
    fs.rmSync(at(left[0]));
  });
  // Раньше первой страницы не было, и удалить новую не вышло.
  replaced({ ...OLD, [FIRST_PAGE]: null }, () => {
    const { code, errors } = failing({ replace: [2], unlink: FIRST_PAGE });
    assert.equal(code, 3, errors);
    assert.ok(errors.includes(`${at(FIRST_PAGE)}: стоит новая страница, раньше её не было (`), errors);
  });
  // Копия, которую не удалось убрать, готовую сборку не отменяет, но названа.
  replaced(OLD, () => {
    const before = everything(), { code, errors } = failing({ unlink: '.old' }), left = extra(before);
    assert.equal(code, 0, errors);
    assert.equal(left.length, 2);
    for (const name of left) { assert.ok(errors.includes(`Временный файл остался, его можно удалить: ${at(name)}`), errors); fs.rmSync(at(name)); }
    for (const name of PAGES) assert.notEqual(text(name), OLD[name]);
  });
});

/* ---------- Верные правки и чужие знаки ---------- */

test('optional texts of a card appear on both pages and disappear from them', t => {
  // Сначала у карточки нет ни одной необязательной пары, потом есть все: что стоит в реестре сейчас, неважно.
  // Берётся по карточке каждого вида доступа, какая бы ни стояла в реестре первой. Сам доступ остаётся: число программ записано и в текстах страницы.
  const pairs = { short: ['Новое короткое описание.', 'A new short description.'], time: ['7 часов', '7 hours'], languageNote: ['на русском и немецком', 'in Russian and German'] };
  const kinds = [...new Set(listed(registry()).map(entry => entry.card.access))];
  for (const access of kinds) {
    const value = registry(), entry = listed(value).find(item => item.card.access === access);
    Object.assign(entry.card, { titleEn: 'A new title', description: 'Первое предложение. Второе предложение.', descriptionEn: 'The first sentence. The second sentence.' });
    const shown = () => {
      assert.doesNotThrow(() => catalogueFromRegistry(value));
      return replaced({ [REGISTRY]: JSON.stringify(value), ...OLD }, () => {
        const files = Object.keys(everything()), { code, errors } = build();
        assert.equal(code, 0, errors);
        assert.deepEqual(Object.keys(everything()), files, 'после сборки остались лишние файлы');
        return ['ru', 'en'].map(lang => pageOf(text(PAGE_FILES[lang]), lang).cards().find(item => item.url === entry.url));
      });
    };
    // Без своей подписи язык называет общая: она есть у русского и нет у русского вместе с немецким.
    for (const field of Object.keys(pairs)) { delete entry.card[field]; delete entry.card[`${field}En`]; }
    entry.card.languages = ['ru'];
    const without = shown();
    entry.card.languages = ['ru', 'de'];
    Object.assign(entry.card, Object.fromEntries(Object.entries(pairs).flatMap(([field, [ru, en]]) => [[field, ru], [`${field}En`, en]])));
    const filled = shown();
    assert.equal(filled[1].title, 'A new title');
    assert.deepEqual(without.map(item => item.description), ['Первое предложение.', 'The first sentence.']);
    assert.deepEqual(filled.map(item => item.description), pairs.short);
    for (const [n, item] of filled.entries()) for (const field of ['time', 'languageNote']) {
      assert.ok(item.meta.includes(pairs[field][n]), `${access}, ${field}: ${item.meta}`);
      assert.ok(!without[n].meta.includes(pairs[field][n]), `${access}, ${field}: ${without[n].meta}`);
    }
  }
  t.diagnostic(`необязательных пар ${Object.keys(pairs).length}, видов доступа ${kinds.join(' и ')}`);
});

// Всё, чем текст может выйти из своего места: конец блока, кавычки, амперсанд, угловые скобки, комментарий.
const HOSTILE = ` </script><script>alert("1")</script> <b title='x'>"&amp;" & <!-- ]]> \\u003c`;
const tags = html => html.match(/<[!/a-z][^>]*>/gi);
/** Чем страница с чужими знаками отличается от такой же без них: новые теги и названия, дошедшие не дословно. */
function escapes(lang, clean, url, titles) {
  const html = text(PAGE_FILES[lang]), found = [];
  const was = tags(clean), now = tags(html);
  if (now.join('\n') !== was.join('\n')) found.push(`тегов ${was.length}, стало ${now.length}, первый другой – ${now.find((tag, n) => tag !== was[n])}`);
  const read = (label, find, want) => {
    let got;
    try { got = find(pageOf(html, lang)); } catch (error) { got = `не разбирается: ${error.message}`; }
    if (got !== want) found.push(`${label}: ${got}`);
  };
  read('карточка', page => page.cards().find(item => item.url === url).title, typography(titles[lang]));
  read('список для поисковых систем', page => page.json('ld-lectures').itemListElement.find(({ item }) => item.url === url).item.name, titles[lang]);
  read('данные поиска', page => { const item = page.json('materials').find(material => material.url === url); return `${item.title} | ${item.titleEn}`; }, `${titles.ru} | ${titles.en}`);
  return found;
}

test('foreign characters in a title create no tags in the card, in JSON-LD or in the search data', t => {
  // Одна и та же карточка заполнена одинаково, только во второй раз к каждому тексту добавлены чужие знаки.
  const filled = tail => {
    const value = registry(), entry = firstOf(value), own = (name, field) => { entry.card[field] = `${name}${tail}`; };
    entry.title = `Материал${tail}`;
    own('Material', 'titleEn');
    for (const field of ['description', 'start', 'time', 'format']) { own('Текст', field); own('Text', `${field}En`); }
    for (const place of entry.card.tasks) if (place.step) Object.assign(place, { goal: `Прочитать${tail}`, goalEn: `Read${tail}` });
    for (const lang of ['ru', 'en']) entry.card.queries[lang].push(`материал${tail}`);
    return { value, titles: { ru: entry.title, en: entry.card.titleEn } };
  };
  const built = ({ value }, files, read) => replaced({ [REGISTRY]: JSON.stringify(value), ...OLD, ...files }, () => {
    const { code, errors } = build();
    assert.equal(code, 0, errors);
    return Object.keys(PAGE_FILES).map(read);
  });
  const calm = built(filled(''), {}, lang => text(PAGE_FILES[lang])), hostile = filled(HOSTILE);
  const found = files => built(hostile, files, (lang, n) => escapes(lang, calm[n], FIRST.url, hostile.titles));
  assert.deepEqual(found({}), [[], []]);
  // Та же проверка на сборщике, который забыл обезвредить текст: сначала в разметке, потом в данных.
  const builder = text(BUILDER);
  for (const [from, to, words] of [['return html.escape(text, quote=True)', 'return text', /тегов \d+, стало \d+/], ['.replace("<", "\\\\u003c")', '', /список для поисковых систем: не разбирается/]]) {
    assert.equal(builder.split(from).length, 2, `в сборщике нет места «${from}»`);
    for (const list of found({ [BUILDER]: builder.replace(from, () => to) })) assert.match(list.join('; '), words, `не замечено: «${from}»`);
  }
  t.diagnostic(`тегов на страницах ${calm.map(html => tags(html).length).join(' и ')}`);
});
