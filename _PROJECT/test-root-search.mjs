// Поиск по каталогу главной: контрольные запросы на обоих языках, быстрые темы,
// поле kind и чистота словаря. Движок вырезается из index.html по маркерам
// search-engine:start/end и выполняется в vm вместе с массивами каталога.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { classifyMaterial } from './new-site-catalogue.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function literal(name) {
  const match = html.match(new RegExp(`^const ${name} = (\\[[\\s\\S]*?^\\]);`, 'm'));
  assert.ok(match, `${name} declaration`);
  return match[1];
}
const engineSource = html.slice(html.indexOf('/* search-engine:start */'), html.indexOf('/* search-engine:end */'));
assert.ok(engineSource.includes('function createCatalogSearch'), 'engine markers');

const context = vm.createContext({});
vm.runInContext(`
  const LECTURES = ${literal('LECTURES')};
  const SEARCH_SYNONYMS = ${literal('SEARCH_SYNONYMS')};
  const SEARCH_KEYS = ${literal('SEARCH_KEYS')};
  const QUICK_TOPICS = ${literal('QUICK_TOPICS')};
  ${engineSource}
  globalThis.api = { LECTURES, SEARCH_SYNONYMS, SEARCH_KEYS, QUICK_TOPICS, engine: createCatalogSearch(LECTURES, SEARCH_SYNONYMS, SEARCH_KEYS) };
`, context, { timeout: 2000 });
const { LECTURES, SEARCH_SYNONYMS, SEARCH_KEYS, QUICK_TOPICS, engine } = context.api;

const short = url => url.replace('https://', '').replace('.pikov.expert', '').replace(/\/$/, '');
const found = (query, kind = '') => Array.from(engine.search(query, kind).results, r => short(r.item.url)).sort();
const order = (query, kind = '') => Array.from(engine.search(query, kind).results, r => short(r.item.url));

test('every card carries the material kind used by /new/ and only known tags', () => {
  const tags = new Set(SEARCH_SYNONYMS.filter(g => g.tag).map(g => g.tag));
  for (const item of LECTURES) {
    const { kind, ...rest } = item;
    assert.equal(kind, classifyMaterial(rest), short(item.url));
    for (const tag of item.tags || []) assert.ok(tags.has(tag), `${short(item.url)}: unknown tag ${tag}`);
  }
  assert.deepEqual(Array.from(LECTURES.filter(l => (l.tags || []).includes('ai')), l => short(l.url)).sort(),
    ['isprasopen-2026-day-01', 'isprasopen-2026-day-02', 'kamaz-ai', 'local-triage', 'neural-network-digit-recognition', 'rubin']);
});

test('control queries give the same result on both languages', () => {
  const ai = ['isprasopen-2026-day-01', 'isprasopen-2026-day-02', 'kamaz-ai', 'local-triage', 'neural-network-digit-recognition', 'rubin'];
  for (const q of ['ИИ', 'ии', 'AI', 'ai', 'нейросеть', 'LLM', 'искусственный интеллект', 'artificial intelligence']) assert.deepEqual(found(q), ai, q);
  assert.deepEqual(found('ии для инженеров'), ['kamaz-ai']);
  for (const q of ['Рубин', 'rubin']) assert.deepEqual(found(q), ['rubin'], q);
  const fstec = found('ФСТЭК');
  assert.equal(fstec.length, 15);
  for (const q of ['декомпиляция', 'decompilation']) assert.deepEqual(found(q), ['reverse'], q);
  for (const q of ['reverse', 'реверс']) assert.ok(found(q).includes('reverse'), q);
  assert.deepEqual(found('seclab', 'practice'), ['seclab']);
  for (const q of ['испытательными лабораториями', 'testing laboratories']) assert.deepEqual(found(q, 'practice'), ['reverse', 'seclab'], q);
  for (const q of ['FSTEC', 'ФСТЭК России', 'FSTEC of Russia']) assert.deepEqual(found(q), fstec, q);
  const astra = found('astra');
  assert.equal(astra.length, 5);
  for (const q of ['астра', 'Astra Linux']) assert.deepEqual(found(q), astra, q);
  const pentest = found('пентест');
  assert.equal(pentest.length, 3);
  for (const q of ['Pentesting', 'тестирование на проникновение']) assert.deepEqual(found(q), pentest, q);
  assert.deepEqual(found('КИИ'), found('CII'));
  assert.equal(found('КИИ').length, 2);
  assert.deepEqual(found('dast'), ['dast'], 'qa-catalogue-completeness expects exactly one card for dast');
  assert.equal(found('xyzzy').length, 0);
  assert.ok(found('ОС').length < 15, 'short word ОС must not match inside other words');
});

test('typing letter by letter narrows without noise', () => {
  assert.equal(engine.search('Р', '').active, false);
  assert.deepEqual(found('Руб'), ['rubin']);
  assert.deepEqual(found('нейр'), ['isprasopen-2026-day-01', 'isprasopen-2026-day-02', 'kamaz-ai', 'local-triage', 'neural-network-digit-recognition', 'rubin']);
  // Пока набирается первое слово многословного термина, выдача не обнуляется.
  for (const group of SEARCH_SYNONYMS) for (const term of group.terms) {
    if (!term.includes(' ') || !found(term).length) continue;
    for (let k = 4; k <= term.length; k++) {
      const prefix = term.slice(0, k);
      if (prefix.endsWith(' ')) continue;
      assert.ok(found(prefix).length > 0, `«${prefix}» from «${term}» gives nothing`);
    }
  }
});

test('word forms, abbreviations and addresses', () => {
  const ai = ['isprasopen-2026-day-01', 'isprasopen-2026-day-02', 'kamaz-ai', 'local-triage', 'neural-network-digit-recognition', 'rubin'];
  for (const q of ['нейросетями', 'нейросетей', 'искусственного интеллекта', 'языковыми моделями', 'neural networks']) assert.deepEqual(found(q), ai, q);
  // причина: с 27.12.2026 частичное совпадение показывается с пометкой, поэтому «Рубин» виден по слову «ИИ».
  // Если бы «ОС» совпало с «остановки», «Рубин» стал бы полным совпадением и пометки не было бы.
  assert.equal(engine.search('ИИ ОС', '').near, true, 'ОС must not match «остановки» in the prefix fallback');
  assert.deepEqual(found('rubin.pikov.expert'), ['rubin']);
  assert.deepEqual(found('https://kamaz-ai.pikov.expert/'), ['kamaz-ai']);
  assert.deepEqual(found('ГОСТ'), found('GOST'));
  assert.deepEqual(found('license'), found('licenses'));
  assert.ok(found('courses').length > 0);
  const ranked = Array.from(engine.search('искусственный интеллект', '').results, r => short(r.item.url));
  assert.equal(ranked[0], 'kamaz-ai', 'exact title match goes first');
  assert.deepEqual(found('ИИ' + ' '.repeat(130) + 'xyzzy'), ai, 'queries are cut to MAX_QUERY like the field and the address');
  for (const q of ['нейронными сетями', 'нейронных сетей', 'машинным обучением', 'нейросетям']) assert.deepEqual(found(q), ai, q);
  assert.ok(found('FSTEC of ru', 'lecture').length > 0, 'unfinished phrase after a short synonym');
  assert.ok(!found('studies').includes('new-courses/#pvsstat'), 'studies must not match Studio');
  assert.ok(!found('grades').includes('vkr'), 'grades must not match graduation');
  assert.deepEqual(found('https://tests.pikov.expert/'), ['tests']);
  assert.deepEqual(found('https://new-courses.pikov.expert/#pvsstat'), ['new-courses/#pvsstat']);
  assert.deepEqual(found('https://new-courses.pikov.expert/?utm_source=mail#pvsstat'), ['new-courses/#pvsstat']);
  assert.deepEqual(found('https://tests.pikov.expert/', 'lecture'), [], 'the exact address keeps its own kind');
  assert.ok(!found('https://tests.pikov.expert.example.org/').includes('tests') || found('https://tests.pikov.expert.example.org/').length > 1, 'a foreign host is not a catalogue address');
  assert.ok(!(found('https://example.org/tests.pikov.expert/').length === 1 && found('https://example.org/tests.pikov.expert/')[0] === 'tests'), 'a host inside a foreign path is not an address');
  assert.deepEqual(found('https://new-courses.pikov.expert:443/?x=1#pvsstat'), ['new-courses/#pvsstat']);
  assert.ok(!(found('https://tests.pikov.expert@example.org/').length === 1 && found('https://tests.pikov.expert@example.org/')[0] === 'tests'), 'user info before a foreign host is not an address');
  for (const q of ['https://tests.pikov.expert%40example.org/', 'https://tests.pikov.expert_x.example.org/', 'https://tests.pikov.expert\@example.org/']) assert.ok(!(found(q).length === 1 && found(q)[0] === 'tests'), q);
  for (const q of ['гость', 'гостями', 'капая']) assert.deepEqual(found(q), [], q);
  assert.deepEqual(found('facility'), found('facilities'));
  assert.ok(found('facilities').length > 0, 'the exact English word is kept before stemming');
  assert.deepEqual(found('капот'), [], 'капот is not a form of КАПО');
  assert.deepEqual(found('гостиница'), [], 'гостиница is not a form of ГОСТ');
});

test('kind filter applies with and without a query', () => {
  assert.equal(found('', 'course').length, LECTURES.filter(l => l.kind === 'course').length);
  assert.deepEqual(found('ИИ', 'course'), ['kamaz-ai', 'local-triage']);
  // Запасной поиск по началу слова выбирается уже внутри выбранного типа.
  assert.ok(found('se', 'course').length > 0);
  assert.ok(found('As', 'practice').length > 0);
});

test('quick topics: Russian and English labels find the same non-empty set', () => {
  for (const topic of QUICK_TOPICS) {
    const ru = found(topic.name), en = found(topic.nameEn);
    assert.ok(ru.length > 0, topic.id);
    assert.deepEqual(en, ru, topic.id);
    // Тема по метке (ИИ) упорядочена одинаково на обоих языках.
    const order = label => Array.from(engine.search(label, '').results, r => short(r.item.url));
    if (topic.id === 'ai') assert.deepEqual(order(topic.nameEn), order(topic.name), 'ai: the same order on both languages');
    assert.doesNotMatch(topic.nameEn, /[а-яё]/i, `${topic.id}: Cyrillic in the English label`);
  }
});

test('dictionary hygiene and markup safety', () => {
  for (const group of SEARCH_SYNONYMS) for (const term of group.terms) {
    assert.equal(term, term.toLowerCase(), term);
    for (const word of term.split(/\s+/)) assert.ok(!(/[а-яё]/.test(word) && /[a-z]/.test(word)), `mixed alphabets: ${term}`);
  }
  const block = html.slice(html.indexOf('const SEARCH_SYNONYMS = ['), html.indexOf('/* search-engine:end */'));
  assert.ok(!block.includes('url: "'), 'smoke-check counts url literals');
  assert.equal(found('<img src=x onerror=alert(1)>').length, 0);
});

test('Local Triage is searchable by name and exercise', () => {
  for (const q of ['Local Triage', 'локальный триаж', 'триаж', 'Juice Shop', 'Ollama']) {
    assert.ok(found(q, 'course').includes('local-triage'), q);
  }
});

/* Как люди спрашивают и какой материал должен стоять первым. Ожидаемое записано
   буквально, из указателя страницы не выводится. */
const FIRST = {
  'gost56939': ['рбпо', 'рбпо это', 'рбпо расшифровка', 'брпо', 'разработка безопасного программного обеспечения', 'разработка безопасного по', 'безопасная разработка программного обеспечения', 'безопасная разработка гост', 'рбпо гост', 'процессы рбпо', 'гост р 56939-2024', 'гост 56939', 'гост р 56939-2024 скачать', 'гост р 56939 кратко', 'поверхность атаки', 'моделирование угроз', 'безопасная разработка это'],
  'main-rbpo': ['безопасная разработка', 'внедрение рбпо', 'регламент безопасной разработки'],
  'fstec-sdlc': ['безопасная разработка фстэк', 'рбпо фстэк', 'рбпо сертификация', 'сертификация процессов безопасной разработки', 'сертификация процессов рбпо', 'приказ фстэк 240', 'руководство по безопасной разработке программного обеспечения', 'fstec'],
  'new-courses/#pvsstat': ['безопасная разработка курсы', 'курсы по безопасной разработке', 'курсы рбпо', 'курс рбпо', 'обучение рбпо', 'учебный курс рбпо', 'pvs-studio'],
  'gost56939-webinars': ['рбпо вебинар'],
  'local-triage': ['рбпо ии', 'триаж уязвимостей', 'триаж', 'локальная llm', 'sast triage', 'sast false positives'],
  'rbpo-audit': ['аудит рбпо'],
  '56939-lections': ['гост р 56939-2016', 'secure software development course', 'secure software development training', 'gost r 56939', 'nist ssdf'],
  'rbpo-bpmn': ['процесс безопасной разработки', 'нотация bpmn'],
  'kapo': ['композиционный анализ', 'композиционный анализ кода', 'композиционный анализ программного обеспечения', 'sca анализ', 'osa sca отличия', 'sbom это', 'sbom', 'sbom cyclonedx', 'анализ зависимостей', 'заимствованные программные компоненты', 'software composition analysis', 'what is sbom', 'sbom vs sca', 'software supply chain security'],
  'ppk': ['sbom фстэк', 'ппк фстэк'],
  'sast': ['статический анализ кода', 'sast это', 'sast dast sca', 'гост р 71207-2024', 'svace', 'sast vs dast vs sca', 'static application security testing'],
  'dast': ['динамический анализ кода', 'dast', 'dynamic application security testing'],
  'new-courses/#fuzzing': ['фаззинг', 'фаззинг тестирование', 'fuzzing course'],
  'threats': ['модель угроз', 'бду фстэк угрозы'],
  'appsec-lections': ['appsec курсы', 'безопасность приложений', 'application security course', 'appsec course'],
  'appsec-lections/practice.html': ['безопасность веб приложений', 'owasp juice shop', 'owasp top 10 на русском'],
  'secure-sql': ['sql инъекция', 'secure coding course'],
  'secure-lifecycle': ['безопасное программирование', 'жизненный цикл разработки по', 'secure software development life cycle', 'secure sdlc', 'ssdlc vs sdlc'],
  'reverse': ['реверс инжиниринг', 'декомпиляция', 'reverse engineering course'],
  'cert': ['уровни доверия фстэк', 'сертификация средств защиты информации', 'сертификация сзи фстэк'],
  'astralinux01': ['astra linux', 'уровни защищенности astra linux'],
  'astra-intro': ['astra linux обучение', 'astra linux курсы'],
  'astra-hardening': ['мандатный контроль целостности astra linux', 'харденинг linux', 'astra linux security', 'linux hardening'],
  'astralinux02': ['мандатное управление доступом', 'модель белла лападулы'],
  'windows': ['безопасность windows'],
  'pc-elbrus': ['архитектура эвм', 'эльбрус процессор'],
  'komrad': ['komrad siem', 'siem обучение'],
  'scaner-vs': ['сканер вс 7', 'сканер уязвимостей фстэк'],
  'seclab': ['испытательная лаборатория фстэк'],
  'lic-tzi': ['лицензия фстэк', 'лицензия фстэк на тзки', 'как получить лицензию фстэк'],
  'tzi-dept': ['техническая защита информации'],
  'risk': ['кии', 'значимые объекты кии', 'категорирование кии', 'управление инцидентами информационной безопасности', 'оценка рисков информационной безопасности'],
  'threats-kii': ['приказ 239 фстэк', 'методика оценки угроз фстэк'],
  '27001': ['iso 27001', 'смиб', 'iso 27001 course'],
  '5485-1': ['информация ограниченного доступа', 'гриф дсп', 'служебная тайна'],
  'tz': ['техническое задание на разработку по', 'техническое задание гост 34', 'программа и методика испытаний'],
  'spdx': ['лицензии open source', 'лицензия gpl', 'apache 2.0 лицензия простыми словами', 'spdx license list'],
  'sbom-license-audit': ['лицензионная чистота'],
  'vkr': ['темы вкр информационная безопасность', 'как сформулировать тему вкр'],
  'is': ['проектирование информационных систем', 'проектирование информационных систем курсовая работа'],
  'neural-network-digit-recognition': ['как работает нейросеть', 'neural network digit recognition'],
  'rubin': ['автоматизация бизнес процессов ии'],
  'mossecos-lessons': ['как собрать свой дистрибутив linux', 'build your own linux distro'],
  'isprasopen-2026-day-01': ['открытая конференция исп ран 2026'],
  'tests': ['тест по информационной безопасности'],
  'new-courses/pentest-02.html': ['penetration testing course'],
  'obs': ['open build service tutorial'],
  'kamaz-ai': ['ai for engineers course']
};

test('what people type leads to the right material first', () => {
  let checked = 0;
  for (const [slug, queries] of Object.entries(FIRST)) for (const query of queries) {
    assert.equal(order(query)[0], slug, `«${query}»`);
    checked++;
  }
  // причина: на странице tzi-dept типового положения нет, запрос перенесён в NEAR – там он с пометкой.
  assert.equal(checked, 158, 'every control query was checked');
});

test('the same question in other words gives the same first material', () => {
  const same = {
    'gost56939': ['Что такое БРПО?', 'РБПО: что это такое', 'рбпо простыми словами', '56939 гост', 'моделирования угроз'],
    'new-courses/#pvsstat': ['обучение по РБПО', 'РБПО курсы', 'курсы брпо онлайн', 'обучение безопасной разработке'],
    'kapo': ['что такое SBOM?', 'SBOM – это', 'композиционный анализ ПО', 'зависимостей анализ'],
    'lic-tzi': ['получить лицензию ФСТЭК России', 'лицензия ФСТЭК на ТЗИ', 'лицензия фстек'],
    'risk': ['категорирования КИИ', 'КИИ категорирование'],
    'astra-intro': ['обучение Astra Linux', 'курсы по астра линукс'],
    'threats': ['образец модели угроз', 'модели угроз'],
    'sast': ['what is SAST', 'static analysis'],
    'fstec-sdlc': ['сертификация БРПО', 'приказ № 240'],
  };
  for (const [slug, queries] of Object.entries(same)) for (const query of queries) assert.equal(order(query)[0], slug, `«${query}»`);
});

test('service words neither empty the results nor show the whole catalogue', () => {
  // Рядом с темой служебные слова ничего не меняют.
  for (const [plain, asked] of [['sbom', 'что такое sbom'], ['sbom', 'sbom это'], ['dast', 'what is dast'], ['гост р 56939-2024', 'гост р 56939-2024 скачать']]) {
    assert.deepEqual(found(asked), found(plain), asked);
  }
  // Вопрос без темы не показывает весь каталог.
  for (const q of ['что такое', 'что это', 'как', 'what is', 'for the']) {
    const result = engine.search(q, '');
    assert.equal(result.active, true, q);
    assert.ok(result.results.length < 20, `«${q}»: ${result.results.length}`);
  }
  // «Курс» и «обучение» без темы – материалы, которые так и называются, а не всё подряд.
  for (const q of ['курс', 'обучение', 'бесплатные курсы', 'training']) {
    const kinds = new Set(Array.from(engine.search(q, '').results, r => r.item.kind));
    assert.ok(kinds.has('course'), q);
    assert.ok(found(q).length > 10 && found(q).length < 30, `«${q}»: ${found(q).length}`);
  }
  // С темой слово «курсы» сужает выдачу, а если курса по теме нет – оставляет саму тему.
  assert.ok(found('курсы рбпо').length < found('рбпо').length);
  assert.ok(!found('курсы рбпо').includes('threats'), 'a reference is not a course');
  assert.deepEqual(found('обучение белла лападулы'), ['astralinux02']);
  assert.deepEqual(found('лекции пентест', 'lecture'), []);
});

test('nonsense and topics the site does not have stay empty', () => {
  // причина: запросы, где часть слов каталогу знакома («рбпо xyzzy», «gost standards in english»), теперь дают близкое
  // с пометкой – см. NEAR. Пусто остаётся там, где не узнано ничего.
  for (const q of ['что такое xyzzy', 'курсы xyzzy', 'обучение кулинарии', 'как пройти', 'капуста', 'ссс', 'xyzzy qwerty', 'рецепт борща', 'погода в москве', 'order pizza online', 'курс валют', 'студент общежитие', 'система отопления']) {
    assert.deepEqual(found(q), [], q);
    assert.equal(engine.search(q, '').near, false, q);
  }
});

/* Запросы не из указателя: набраны так, как спрашивает новичок или студент. Первый материал назван буквально. */
const NEWCOMERS = {
  'astra-intro': ['как установить astra linux', 'установка astra linux', 'введение в astra linux'],
  'new-courses/#pvsstat': ['с чего начать изучение рбпо', 'хочу научиться безопасной разработке'],
  'new-courses/pentest-02.html': ['курс пентест для начинающих'],
  'sast': ['статический анализатор', 'static code analyzer', 'обзор sast'],
  'dast': ['динамический анализатор'],
  'gost56939': ['гост56939', 'ГОСТ Р56939-2024', 'рбпо для начинающих', 'основы рбпо', 'рбпо с нуля', 'введение в рбпо', 'разбор гост р 56939'],
  'kapo': ['сбом', 'software bill of materials'],
  'new-courses/#fuzzing': ['фазинг'],
  '27001': ['кибербезопасность', 'cyber security course', 'основы информационной безопасности', 'iso27001'],
  'astra-hardening': ['linux hardening guide'],
  'appsec-lections/practice.html': ['owasp top ten'],
  'appsec-lections': ['кто такой appsec'],
  'neural-network-digit-recognition': ['neural networks for beginners'],
  'risk': ['материалы по кии'],
};
test('questions from newcomers lead to a material without a note', () => {
  for (const [slug, queries] of Object.entries(NEWCOMERS)) for (const query of queries) {
    assert.equal(order(query)[0], slug, `«${query}»`);
    assert.equal(engine.search(query, '').near, false, `«${query}»`);
  }
  assert.equal(found('рбпо для начинающих').length, found('рбпо').length);
  // Мягкое слово в названии карточки учитывается, а само по себе ищется буквально.
  assert.deepEqual(found('введение в astra linux'), ['astra-intro']);
  assert.ok(found('материалы').length > 1);
});

/* Полного совпадения нет: показывается то, что узнано, и только с пометкой. */
const NEAR = {
  'gost56939': ['рбпо xyzzy', 'xyzzy рбпо'],
  'windows': ['windows hardening', 'ремонт windows'],
  'lic-tzi': ['документы для лицензии фстэк'],
  'sbom-license-audit': ['sbom формат spdx'],
  'astralinux01': ['лабораторная работа астра линукс'],
  'secure-sql': ['практическая работа sql'],
  'tzi-dept': ['типовое положение о подразделении по защите информации', 'положение о подразделении по защите информации'],
  'gost56939-webinars': ['gost standards in english'],
};
test('a partly known query shows the closest materials and says so', () => {
  for (const [slug, queries] of Object.entries(NEAR)) for (const query of queries) {
    assert.equal(engine.search(query, '').near, true, `«${query}»`);
    assert.equal(order(query)[0], slug, `«${query}»`);
  }
  // Остаётся узнанное лучше всего и названное указателем, а не всё, где встретилось одно из слов.
  assert.deepEqual(order('документы для лицензии фстэк'), ['lic-tzi', 'fstec-sdlc']);
  assert.deepEqual(order('sbom формат spdx'), ['sbom-license-audit', 'kapo', 'rbpo-audit', 'spdx']);
  // Общие слова «приказ» и «студент» сами темой не считаются.
  assert.deepEqual(found('приказ xyzzy'), []);
  // Тип материала действует и здесь; полное совпадение другого типа близким не подменяется.
  assert.deepEqual(found('windows xyzzy', 'course'), ['komrad']);
  assert.deepEqual(found('рбпо xyzzy курсы'), found('рбпо курсы'));
  for (const query of ['рбпо', 'sbom', 'ИИ', '', 'rubin.pikov.expert']) assert.ok(!engine.search(query, '').near, `«${query}»`);
});

test('an unfinished question already shows the material', () => {
  assert.deepEqual(order('категориров'), ['risk', 'threats-kii']);
  assert.deepEqual(found('гриф дс'), ['5485-1']);
  assert.deepEqual(found('мандатное управ'), ['astralinux02']);
  assert.deepEqual(found('категориров', 'course'), [], 'the kind filter applies to an unfinished question too');
});

test('the question index points at existing cards and has no dead or repeated phrases', () => {
  const slugs = new Set(LECTURES.map(l => short(l.url)));
  const seen = new Map();
  assert.ok(SEARCH_KEYS.length > 40);
  for (const key of SEARCH_KEYS) {
    assert.ok(key.to.length > 0 && key.q.length > 0, JSON.stringify(key));
    for (const slug of key.to) assert.ok(slugs.has(slug), `no card for ${slug}`);
    for (const phrase of key.q) {
      assert.equal(phrase, phrase.toLowerCase(), phrase);
      assert.ok(!seen.has(phrase), `«${phrase}» is listed twice: ${seen.get(phrase)} and ${key.to[0]}`);
      seen.set(phrase, key.to[0]);
      assert.equal(order(phrase)[0], key.to[0], `«${phrase}»`);
      for (const slug of key.to) assert.ok(found(phrase).includes(slug), `«${phrase}»: ${slug}`);
    }
  }
});

test('quick topics start with secure development and its standard', () => {
  assert.deepEqual(Array.from(QUICK_TOPICS.slice(0, 2), t => [t.name, t.nameEn]), [['РБПО', 'Secure development'], ['ГОСТ Р 56939', 'GOST R 56939']]);
  assert.equal(QUICK_TOPICS.length, 9);
  assert.equal(order('РБПО')[0], 'gost56939');
  assert.equal(order('GOST R 56939')[0], '56939-lections', 'the English label starts with the material that has an English edition');
});
