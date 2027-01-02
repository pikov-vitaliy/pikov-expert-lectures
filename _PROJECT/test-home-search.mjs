// Поиск главной: _PROJECT/home/search.js с указателем и словарями search.json на
// карточках реестра. Каждый запрос проверяется на русской и английской странице.
// Ожидаемое записано буквально; там, где оно отличается от прежнего поиска главной,
// рядом стоит «причина: …».
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readCatalogue } from './new-site-catalogue.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = path.join(root, '_PROJECT', 'home');
const source = fs.readFileSync(path.join(home, 'search.js'), 'utf8');
const words = JSON.parse(fs.readFileSync(path.join(home, 'search.json'), 'utf8'));
const createHomeSearch = createRequire(import.meta.url)(path.join(home, 'search.js'));
const materials = readCatalogue(root).lectures;

const short = url => url.replace('https://', '').replace('.pikov.expert', '').replace(/\/$/, '');
const LANGS = ['ru', 'en'];
const finders = Object.fromEntries(LANGS.map(lang => [lang, createHomeSearch(materials, words, lang)]));
/* Ответ одной страницы: адреса без общего окончания и всё, что говорится человеку. */
const ask = (query, lang = 'ru', kind = '') => {
  const { list, ...said } = finders[lang].search(query, kind);
  assert.equal(new Set(list).size, list.length, `${lang}: «${query}» показывает материал дважды`);
  return { ...said, list: list.map(item => short(item.url)) };
};
/* Набор проверяется на обеих страницах; счёт не даёт пройти на пустом наборе. */
function eachQuery(groups, count, check) {
  let checked = 0;
  for (const [want, queries] of Object.entries(groups)) for (const query of queries) {
    for (const lang of LANGS) check(ask(query, lang), want, `${lang}: «${query}»`);
    checked++;
  }
  assert.equal(checked, count, 'every query of the set was checked');
}
const firstIs = (answer, want, name) => assert.equal(answer.list[0], want, `${name} ${answer.mode}`);

test('the catalogue gives the search everything it reads', () => {
  assert.equal(materials.length, 58);
  for (const item of materials) {
    for (const lang of LANGS) assert.ok(Array.isArray(item.queries?.[lang]), `${short(item.url)}: queries.${lang}`);
    assert.ok(item.queries.ru.length + item.queries.en.length > 0, `${short(item.url)}: no queries`);
  }
  assert.deepEqual(materials.filter(item => item.access === 'programme').map(item => short(item.url)).sort(),
    ['new-courses/#fuzzing', 'new-courses/#pentest01', 'new-courses/#pvsstat', 'new-courses/pentest-02.html']);
});

test('the same file works inside a page: no document, no module, no imports', () => {
  assert.doesNotMatch(source, /<\/script|<!--/i, 'the builder puts the text into a script element');
  const page = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
  vm.runInContext(source, page, { timeout: 2000 });
  page.data = JSON.stringify({ materials, words });
  const inPage = vm.runInContext(`{ const { materials, words } = JSON.parse(data); const finder = createHomeSearch(materials, words, 'ru');
    (query) => JSON.stringify(finder.search(query)); }`, page, { timeout: 5000 });
  for (const query of ['рбпо', 'статичесий аналз', 'лицензия на оружие', 'xyzzy', '']) {
    assert.deepEqual(JSON.parse(inPage(query)), JSON.parse(JSON.stringify(finders.ru.search(query))), query);
  }
});

/* Как люди спрашивают и какой материал стоит первым: 159 контрольных запросов прежнего поиска. */
const FIRST = {
  'gost56939': ['рбпо', 'рбпо это', 'рбпо расшифровка', 'брпо', 'разработка безопасного программного обеспечения', 'разработка безопасного по', 'безопасная разработка программного обеспечения', 'безопасная разработка гост', 'рбпо гост', 'процессы рбпо', 'гост р 56939-2024', 'гост 56939', 'гост р 56939-2024 скачать', 'гост р 56939 кратко', 'поверхность атаки', 'моделирование угроз', 'безопасная разработка это'],
  'main-rbpo': ['безопасная разработка', 'внедрение рбпо', 'регламент безопасной разработки'],
  'fstec-sdlc': ['безопасная разработка фстэк', 'рбпо фстэк', 'рбпо сертификация', 'сертификация процессов безопасной разработки', 'сертификация процессов рбпо', 'приказ фстэк 240', 'руководство по безопасной разработке программного обеспечения', 'fstec'],
  'new-courses/#pvsstat': ['pvs-studio'],
  'gost56939-webinars': ['рбпо вебинар'],
  'local-triage': ['рбпо ии', 'триаж уязвимостей', 'триаж', 'локальная llm', 'sast triage', 'sast false positives'],
  'rbpo-audit': ['аудит рбпо'],
  // причина: у серии 56939-lections теперь две страницы. На / – вебинары на английском, русская лекция переехала на /ru/.
  '56939-lections': ['secure software development course', 'secure software development training', 'gost r 56939', 'nist ssdf'],
  '56939-lections/ru': ['гост р 56939-2016',
    // причина: на новой странице на вопрос о курсе по РБПО отвечает порядок изучения из открытых
    // материалов, под ним стоит открытый курс; программа PVS-Studio по договорённости – дальше.
    'безопасная разработка курсы', 'курсы по безопасной разработке', 'курсы рбпо', 'курс рбпо', 'обучение рбпо', 'учебный курс рбпо'],
  'rbpo-bpmn': ['процесс безопасной разработки', 'нотация bpmn'],
  'kapo': ['композиционный анализ', 'композиционный анализ кода', 'композиционный анализ программного обеспечения', 'sca анализ', 'osa sca отличия', 'sbom это', 'sbom', 'sbom cyclonedx', 'анализ зависимостей', 'заимствованные программные компоненты', 'software composition analysis', 'what is sbom', 'sbom vs sca', 'software supply chain security'],
  'ppk': ['sbom фстэк', 'ппк фстэк'],
  'sast': ['статический анализ кода', 'sast это', 'sast dast sca', 'гост р 71207-2024', 'svace', 'sast vs dast vs sca', 'static application security testing'],
  'dast': ['динамический анализ кода', 'dast', 'dynamic application security testing',
    // причина: решение автора – на запросы о фаззинге первой стоит открытая лекция, программа по договорённости дальше.
    'фаззинг', 'фаззинг тестирование', 'fuzzing course'],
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
  'tzi-dept': ['техническая защита информации', 'типовое положение о подразделении по защите информации'],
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
test('what people type leads to the right material first', () => eachQuery(FIRST, 159, firstIs));

test('the same question in other words gives the same first material', () => eachQuery({
  'gost56939': ['Что такое БРПО?', 'РБПО: что это такое', 'рбпо простыми словами', '56939 гост', 'моделирования угроз'],
  // причина: о курсах по РБПО – см. FIRST.
  '56939-lections/ru': ['обучение по РБПО', 'РБПО курсы', 'курсы брпо онлайн', 'обучение безопасной разработке'],
  'kapo': ['что такое SBOM?', 'SBOM – это', 'композиционный анализ ПО', 'зависимостей анализ'],
  'lic-tzi': ['получить лицензию ФСТЭК России', 'лицензия ФСТЭК на ТЗИ', 'лицензия фстек'],
  'risk': ['категорирования КИИ', 'КИИ категорирование'],
  'astra-intro': ['обучение Astra Linux', 'курсы по астра линукс'],
  'threats': ['образец модели угроз', 'модели угроз'],
  'sast': ['what is SAST', 'static analysis'],
  'fstec-sdlc': ['сертификация БРПО', 'приказ № 240']
}, 26, firstIs));

/* Запросы, по которым принимали новую страницу. */
test('acceptance queries of the new page', () => eachQuery({
  'gost56939': ['рбпо это', 'что такое рбпо', 'брпо', 'рбпо', 'рпбо', 'гост р 56939-2024', 'гост 56939', 'gost r 56939-2024'],
  'main-rbpo': ['как внедрить рбпо', 'внедрение рбпо', 'внедрить рбпо', 'how to implement secure development'],
  'fstec-sdlc': ['сертификация рбпо', 'приказ 240', 'сертификация процессов', 'презентация', 'слайды', 'pptx', 'подготовка к сертификации', 'prepare for certification', 'slides for a class'],
  'sast': ['статический анализ', 'статанализ', 'sast это', 'проверить код', 'курс по статическому анализу', 'статический анлиз', 'static analysis', 'statci analysis', 'check code'],
  'dast': ['динамический анализ кода', 'dast', 'фаззинг', 'fuzzing'],
  'kapo': ['sbom', 'sbom это', 'cyclonedx', 'зависимости', 'what is sbom', 'software bill of materials'],
  'local-triage': ['триаж уязвимостей', 'ложные срабатывания'],
  'risk': ['категорирование кии', 'кии'],
  'lic-tzi': ['лицензия фстэк на тзки', 'как получить лицензию фстэк'],
  'astra-intro': ['astra linux обучение', 'астра'],
  // причина: прежний указатель вёл английский запрос threat modeling к общей серии о стандарте; каталог угроз ближе к теме.
  'threats': ['модель угроз', 'threat modeling'],
  'vkr': ['тема диплома', 'вкр'],
  'rubin': ['rubin.pikov.expert'],
  'kamaz-ai': ['ии', 'искусственный интеллект', 'ai'],
  'tests': ['тест'],
  'pentest': ['пентест для начинающих', 'pentest course']
}, 59, firstIs));

test('a topic brings every material that belongs to it', () => {
  const all = {
    'ии': ['kamaz-ai', 'neural-network-digit-recognition', 'rubin'], 'ai': ['kamaz-ai', 'neural-network-digit-recognition', 'rubin'],
    'астра': ['astra-intro', 'astralinux01', 'astralinux02', 'astra-hardening'],
    'фаззинг': ['dast', 'new-courses/#fuzzing'], 'fuzzing': ['dast', 'new-courses/#fuzzing'],
    'материалы для занятия': ['5485-1', 'fstec-sdlc', 'appsec-lections', 'local-triage', 'vkr', 'kamaz-ai'],
    'подготовка к сертификации': ['fstec-sdlc', 'cert', 'seclab', 'ppk'], 'prepare for certification': ['fstec-sdlc', 'cert', 'seclab'],
    'slides for a class': ['fstec-sdlc', 'appsec-lections', '5485-1']
  };
  for (const [query, need] of Object.entries(all)) for (const lang of LANGS) {
    const { list, mode } = ask(query, lang);
    assert.equal(mode, 'exact', `${lang}: «${query}»`);
    assert.deepEqual(need.filter(slug => !list.includes(slug)), [], `${lang}: «${query}»`);
  }
});

/* Вопросы, записанные до прогона: разные слова, несколько верных ответов. */
const OWN = {
  'main-rbpo|gost56939': ['рбпо с чего начать'], 'main-rbpo|gost56939|fstec-sdlc|rbpo-audit': ['какие документы нужны для рбпо'],
  'fstec-sdlc': ['сертификат на процессы разработки', '240 приказ'], 'gost56939|56939-lections': ['сколько процессов в гост 56939'], 'gost56939': ['56939'],
  'sast': ['гост по статическому анализу', 'статичесий аналз', 'https://sast.pikov.expert/'], 'sast|dast': ['чем отличается sast от dast'],
  'sast|local-triage|reverse|appsec-lections|appsec-lections/practice.html': ['найти уязвимости в коде'],
  'local-triage|sast': ['ложноположительные срабатывания анализатора', 'false positives'], 'kapo|ppk|sbom-license-audit': ['проверка сторонних библиотек'], 'kapo|ppk': ['перечень компонентов программы'],
  'sbom-license-audit|spdx|kapo': ['лицензии зависимостей', 'open source license check'], 'spdx|sbom-license-audit': ['можно ли использовать gpl в коммерческом продукте'],
  'secure-sql': ['сиквел инъекции'], 'dast': ['санитайзеры'], 'reverse': ['дизассемблер', 'ghidra', 'decompiler'],
  'pentest|new-courses/pentest-02.html|appsec-lections/practice.html': ['взлом'], 'pentest|new-courses/pentest-02.html': ['kali linux'],
  'astra-intro': ['астра линукс установка'], 'astra-hardening|astralinux01': ['замкнутая программная среда'], 'astra-intro|astralinux01': ['russian linux'],
  'risk|threats-kii': ['объекты критической инфраструктуры', 'critical infrastructure russia'], 'tzi-dept': ['ответственный за защиту информации'],
  '5485-1': ['для служебного пользования'], 'tz': ['гост 19'], 'vkr': ['диплом по информационной безопасности'], 'tests': ['проверить себя'],
  'local-triage|kamaz-ai': ['нейросети на своём компьютере'], 'mossecos-lessons': ['mossecos'], 'kapo': ['https://kapo.pikov.expert/lesson/', 'сбом'],
  'main-rbpo|gost56939|56939-lections': ['how do i start with secure development']
};
/* Пятеро читателей: руководитель, студент, преподаватель, специалист по защите информации, инженер. */
const READERS = {
  'main-rbpo|gost56939': ['сколько стоит внедрить безопасную разработку', 'рбпо для руководителей', 'безопасная разработка для руководителей', 'secure development for managers'], 'main-rbpo|rbpo-bpmn': ['план внедрения рбпо', 'роли и обязанности в безопасной разработке'],
  'fstec-sdlc': ['нужен ли сертификат на безопасную разработку', 'инспекционный контроль сертификат рбпо'], 'rubin|kamaz-ai': ['искусственный интеллект для директора', 'ai adoption risks', 'ready slides on ai'],
  'new-courses/#pentest01|new-courses/pentest-02.html|pentest': ['обучить сотрудников пентесту'], 'lic-tzi': ['проверка фстэк лицензиата'], 'tz': ['требования к подрядчику разработки'],
  'is': ['курсовая по базам данных', 'er диаграмма пример'], 'vkr': ['как написать диплом по иб', 'актуальность темы вкр'], 'dast': ['лабораторная по фаззингу', 'методичка по фаззингу', 'afl++ windows'], 'sast': ['шпаргалка sast'],
  'neural-network-digit-recognition': ['что такое нейросеть простыми словами', 'neural network visualization'], 'astralinux02': ['модель белла-лападула'], 'pc-elbrus': ['фон нейман архитектура'],
  'tests': ['тест с ответами безопасная разработка', 'вопросы для зачета по рбпо'], 'secure-sql|appsec-lections/practice.html': ['sql injection lab'],
  '56939-lections/ru|fstec-sdlc|gost56939': ['план лекции по рбпо'], 'fstec-sdlc|cert': ['слайды по сертификации'], 'appsec-lections/practice.html|appsec-lections': ['лабораторные работы по appsec'],
  'kapo': ['готовое занятие по sbom'], '5485-1': ['презентация по коммерческой тайне', 'гриф для служебного пользования'], 'reverse': ['задания для студентов по реверсу'],
  'risk|threats-kii': ['курс повышения квалификации кии', 'категория значимости кии'], 'threats|threats-kii|gost56939': ['threat modeling exercise'], 'cert': ['класс защиты сзи 4 уровень доверия'], 'tzi-dept': ['указ президента 250'],
  'cert|reverse': ['приказ 76 фстэк'], 'risk': ['госсопка инциденты'], 'threats': ['бду фстэк скачать'], 'astra-hardening': ['настройка аудита linux'],
  'astralinux02|astralinux01|astra-hardening|astra-intro': ['мандатная метка astra'], 'komrad': ['сбор событий с windows'], '27001': ['внутренний аудит смиб'],
  'mossecos-lessons': ['настроить semgrep в jenkins', 'trivy', 'dependency track setup'], 'kapo|mossecos-lessons|obs': ['генерация sbom в ci'], 'secure-lifecycle|dast|sast|reverse': ['переполнение буфера'],
  'mossecos-lessons|kapo|local-triage': ['как проверить docker образ на уязвимости'], 'secure-sql': ['параметризованный запрос'], 'spdx|sbom-license-audit': ['gpl в проприетарном коде'],
  'obs|mossecos-lessons': ['сборка rpm пакета'], 'scaner-vs': ['cvss 4.0 калькулятор'], 'local-triage': ['triage sast findings with llm'],
  'main-rbpo|gost56939|fstec-sdlc': ['что грозит за отсутствие рбпо'], 'astra-intro|astralinux01': ['импортозамещение windows на astra'],
  'gost56939-webinars|56939-lections': ['видеолекции по гост 56939']
};
const oneOf = (answer, want, name) => assert.ok(want.split('|').includes(answer.list[0]), `${name}: ждали ${want}, вышло ${answer.mode} ${answer.list.slice(0, 3)}`);
test('questions written before the search was run', () => eachQuery(OWN, 40, oneOf));
test('different spellings of one topic give the same workshops', () => {
  const want = ['tests', 'appsec-lections/practice.html', 'reverse', 'seclab', 'astra-hardening'];
  for (const query of ['практикум по кибербезопасности', 'cybersecurity workshop', 'cyber security workshop', 'infosec workshop']) for (const lang of LANGS) {
    assert.deepEqual(ask(query, lang).list.slice(0, 5), want, `${lang}: «${query}»`);
    assert.deepEqual(ask(query, lang, 'practice').list.filter(url => want.includes(url)), want, `${lang}, практикумы: «${query}»`);
  }
});
/* «Видеолекция по безопасной разработке на русском» до 01.01.2027 не находила ничего. */
test('a video lecture is found in the language asked for', () => {
  for (const lang of LANGS) {
    for (const query of ['видеолекция по безопасной разработке на русском', 'видеолекция рбпо на русском языке', 'русская видеолекция по безопасной разработке'])
      assert.deepEqual(ask(query, lang).list, ['gost56939-webinars'], `${lang}: «${query}»`);
    for (const query of ['видеолекция по безопасной разработке', 'видеолекция рбпо']) assert.equal(ask(query, lang).list[0], '56939-lections/EP01', `${lang}: «${query}»`);
    assert.equal(ask('видеолекция по фаззингу', lang).list[0], 'fuzz-kit', lang);
    // Слово о видео не заменяет тему: другие материалы остаются на своих местах, а чего нет, то не находится.
    for (const query of ['video lecture on triage in Russian', 'video lecture on OWASP Juice Shop in Russian']) assert.equal(ask(query, lang).list[0], 'local-triage', `${lang}: «${query}»`);
    assert.equal(ask('видеоурок по Astra Linux', lang).list[0], 'astra-intro', lang);
    for (const query of ['видеолекция по математике', 'видеоурок по математике']) assert.deepEqual(ask(query, lang).list, [], `${lang}: «${query}»`);
  }
});
/* Слово владельца 31.12.2026: вебинар на английском должен находиться и русскими словами, и сразу сам, а не через страницу серии. */
test('the English webinar is found in Russian and opens directly', () => {
  eachQuery({
    '56939-lections/EP01': ['вебинар на английском', 'вебинары на английском', 'вебинар по безопасной разработке на английском', 'видеолекция на английском', 'видео на английском', 'лекция на английском', 'на английском', 'рбпо на английском',
      'предупреждение анализатора', 'предупреждение анализатора перед выпуском', 'предупреждение статического анализатора', 'предупреждение перед релизом', 'кто разбирает предупреждения анализатора', 'кто разбирает предупреждение анализатора',
      'разбор предупреждения статического анализатора', 'триаж срабатываний перед релизом', 'триаж перед выпуском', 'срабатывание анализатора перед релизом', 'анализатор ругается перед релизом', 'план на 90 дней',
      'вебинар на английском языке', 'видеолекция на английском языке', 'вебинары по рбпо на английском языке', 'первый вебинар', 'первый вебинар на английском', 'вебинар по ГОСТ Р 56939 на английском', 'лекция по ГОСТ Р 56939 на английском', 'лекция по РБПО на английском', 'запись EP01', 'посмотреть EP01', 'посмотреть запись EP01', 'lecture on GOST standards in English',
      'webinar in english', 'analyzer warning', 'analyzer warning before release', 'who investigates before we ship'],
    '56939-lections': ['серия вебинаров', 'серия вебинаров на английском', 'курс по безопасной разработке на английском', 'webinar series in English', 'English webinar series', 'secure software development in practice', 'secure software development webinars'],
    // О вебинарах вообще и о триаже вообще первыми отвечают прежние материалы, английский вебинар стоит следом.
    'gost56939-webinars': ['вебинар', 'вебинары', 'вебинары рбпо', 'webinar'], 'local-triage': ['триаж', 'триаж уязвимостей', 'sast triage']
  }, 50, firstIs);
  // Просят на русском – английские материалы не показываются, и наоборот, сам стандарт на английском по-прежнему не обещан.
  for (const query of ['вебинар на русском языке', 'вебинар на русском', 'вебинар рбпо на русском языке', 'вебинар по гост 56939 на русском языке', 'webinar series in Russian', 'серия вебинаров русский язык', 'русская серия вебинаров', 'Russian-language webinar series', 'серия вебинаров (русский)', 'webinar series (Russian)', 'запись вебинара на русском', 'посмотреть вебинар на русском', 'предупреждение анализатора на русском']) for (const lang of LANGS) {
    const list = ask(query, lang).list;
    assert.ok(list.length > 0 && !list.includes('56939-lections') && !list.includes('56939-lections/EP01'), `${lang}: «${query}» – ${list}`);
  }
  for (const lang of LANGS) assert.equal(ask('вебинар на русском языке', lang).list[0], 'gost56939-webinars', lang);
  for (const query of ['NIST SSDF на русском', 'OWASP SAMM in Russian', 'Russian lecture on NIST SSDF']) for (const lang of LANGS) assert.equal(ask(query, lang).list[0], '56939-lections/ru', `${lang}: «${query}»`);
  // Стандарт в запросе – не язык: английские материалы о нём остаются.
  for (const lang of LANGS) assert.equal(ask('English webinar series on processes in Russian national standard 56939', lang).list[0], '56939-lections', lang);
  // Запрос с опечаткой отвечает так же, как набранный верно.
  for (const lang of LANGS) assert.equal(ask('лекция по РПБО на английском', lang).list[0], '56939-lections/EP01', lang);
  for (const lang of LANGS) assert.ok(ask('Russian national standard webinar', lang).list.includes('56939-lections'), lang);
  // «Flags» – форма слова из названия вебинара («flagged»), поэтому находится он.
  for (const lang of LANGS) assert.deepEqual(ask('flags', lang).list, ['56939-lections/EP01'], lang);
  for (const query of ['вебинар', 'вебинары', 'webinar', 'триаж']) for (const lang of LANGS) assert.equal(ask(query, lang).list[1], '56939-lections/EP01', `${lang}: «${query}»`);
});
test('questions of five different readers', () => eachQuery(READERS, 62, oneOf));

test('a material is among the first three for every phrase of its own card', () => {
  let checked = 0;
  for (const item of materials) for (const lang of LANGS) for (const query of item.queries[lang]) {
    const { list } = ask(query, lang), place = list.indexOf(short(item.url));
    assert.ok(place >= 0 && place < 3, `${short(item.url)}: «${query}» – место ${place + 1}, выше ${list.slice(0, 3)}`);
    checked++;
  }
  assert.ok(checked > 400, `phrases checked: ${checked}`);
});

test('a question about a secure development course asks for the study order', () => {
  for (const query of ['курсы рбпо', 'курс брпо', 'курсы брпо онлайн', 'обучение безопасной разработке', 'учебный курс гост р 56939-2024', 'курс по гост 56939 для начинающих']) assert.equal(ask(query).course, true, query);
  // О курсе по другой теме порядок изучения не предлагается, даже если РБПО упомянута.
  for (const query of ['рбпо', 'гост р 56939', 'курс по сертификации рбпо', 'курс фаззинг', 'курс', 'курсы xyzzy', 'курс гост 34']) assert.equal(ask(query).course, false, query);
  assert.equal(ask('gost r 56939 course', 'en').course, true);
  // причина: было «не предлагать»; теперь английский запрос о курсе тоже показывает порядок изучения, а сразу под ним – курс с английской презентацией.
  for (const query of ['secure development course', 'secure software development course', 'secure development training']) assert.deepEqual([ask(query, 'en').course, ask(query, 'en').list[0]], [true, '56939-lections'], query);
  assert.deepEqual([ask('sdlc course', 'en').course, ask('sdlc course', 'en').list[0]], [true, 'secure-lifecycle']);
  for (const query of ['secure development', 'sdlc', 'secure coding course', 'fuzzing course', 'devsecops course', 'course', 'xyzzy course']) assert.equal(ask(query, 'en').course, false, query);
  // Служебное слово среди окружения темы ничего не значит и поиск не останавливает.
  const odd = createHomeSearch(materials, { ...words, course: { ...words.course, around: ['для', ...words.course.around] } }, 'ru');
  assert.equal(odd.search('курс рбпо гост', '').course, true);
});

test('the task behind the words is recognised', () => {
  const tasks = {
    ru: { 'внедрить РБПО': 'implement', 'подготовка к сертификации': 'certify', 'приказ 240': 'certify', 'презентация для занятия': 'teach', 'проверить код': 'check-code', 'рбпо с нуля': 'start', 'сертификацыя': 'certify', 'обучение команды': 'team', 'внедрение ии': 'ai', 'SBOM': '', 'КИИ': '', 'astra linux с нуля': '', 'ГОСТ Р 56939-2024': '' },
    en: { 'implement secure development': 'implement', 'prepare for certification': 'certify', 'slides for a class': 'teach', 'check code': 'check-code', 'SBOM': '', 'classified information': '', 'threat modeling': '' }
  };
  for (const lang of LANGS) for (const [query, task] of Object.entries(tasks[lang])) assert.equal(ask(query, lang).task, task, `${lang}: «${query}»`);
});

test('the name of a task, typed as on its button, opens the materials of that task', () => {
  const urls = ['https://astra-intro.pikov.expert/', 'https://windows.pikov.expert/'];
  const lists = [{ id: 'systems', names: ['Настроить Astra Linux, Linux или\u00a0Windows', 'Astra Linux, Linux и Windows'], urls }];
  const finder = createHomeSearch(materials, words, 'ru', lists), say = (query, kind) => { const answer = finder.search(query, kind); return [answer.mode, answer.task, answer.list.map(item => item.url)]; };
  for (const query of ['Astra Linux, Linux и Windows', 'astra linux linux и windows', 'настроить Astra Linux, Linux или Windows']) assert.deepEqual(say(query), ['exact', 'systems', urls], query);
  assert.deepEqual(say('Astra Linux, Linux и Windows', 'reference'), ['none', 'systems', []], 'вид действует и здесь');
  // Другие слова идут обычным поиском и списком задачи не подменяются.
  assert.deepEqual(finder.search('astra linux').list, finders.ru.search('astra linux').list);
  assert.equal(finder.search('astra linux').task, '');
});

test('a comparison of two or three kinds of analysis shows each of them, in any order', () => {
  const together = {
    'sast|dast': ['SAST и DAST', 'DAST и SAST', 'чем отличается SAST от DAST', 'чем отличается DAST от SAST', 'SAST vs DAST', 'статический и динамический анализ', 'динамический и статический анализ', 'static and dynamic analysis'],
    'sast|dast|kapo': ['sast dast sca', 'SCA, DAST и SAST', 'dast sca sast'], 'sast|kapo': ['sast sca', 'SCA vs SAST'], 'dast|kapo': ['dast и sca', 'sca dast']
  };
  let checked = 0;
  for (const [want, queries] of Object.entries(together)) for (const query of queries) for (const lang of LANGS) {
    const slugs = want.split('|'), { mode, list } = ask(query, lang);
    assert.deepEqual([mode, list.slice(0, slugs.length).sort()], ['exact', [...slugs].sort()], `${lang}: «${query}»`);
    checked++;
  }
  assert.equal(checked, 30);
});

test('“no programming required” is not about programming', () => {
  for (const query of ['курс программирования', 'курсы по программированию', 'programming course', 'программирование', 'programming']) for (const lang of LANGS) {
    const { mode, list } = ask(query, lang);
    assert.deepEqual([mode, list.slice(0, 2)], ['exact', ['secure-lifecycle', 'secure-sql']], `${lang}: «${query}»`);
    assert.ok(!list.includes('kamaz-ai'), `${lang}: «${query}»`);
  }
  // Кто ищет именно «без программирования», этот курс находит.
  for (const query of ['ии без программирования', 'курс без программирования', 'no programming', 'without programming']) assert.equal(ask(query).list[0], 'kamaz-ai', query);
  for (const query of ['python', 'курс python', 'python course']) for (const lang of LANGS) assert.deepEqual(ask(query, lang).list, ['secure-sql'], `${lang}: «${query}»`);
  // Другое отрицание – другое слово.
  assert.equal(ask('ии без кулинарии').mode, 'partial');
  assert.equal(ask('ии без программирования').mode, 'exact');
  // Исправленный запрос показывается обычными словами.
  assert.equal(ask('пинтест без программирования').word, 'пентест без программирования');
});

test('typing mistakes are repaired and the repaired query is named', () => {
  const typos = {
    'статичесий аналз': ['статический анализ', 'sast'], 'статический анлиз': ['статический анализ', 'sast'], 'рпбо': ['рбпо', 'gost56939'], 'пинтест': ['пентест', 'pentest'],
    'пентсет': ['пентест', 'pentest'], 'фаззниг': ['фаззинг', 'dast'], 'фсэтк': ['фстэк', 'fstec-sdlc'], 'рбоп': ['рбпо', 'gost56939'], 'fuzing': ['fuzzing', 'dast'],
    'сертефикация': ['сертификация', 'fstec-sdlc'], 'реверс инжинириг': ['реверс инжиниринг', 'reverse'], 'каталог угорз': ['каталог угроз', 'threats'], 'statci analysis': ['static analysis', 'sast'], 'reverse enginering': ['reverse engineering', 'reverse'],
    'sasst': ['sast', 'sast'], 'питнест': ['пентест', 'pentest'], 'рббпо': ['рбпо', 'gost56939'], 'static analisys': ['static analysis', 'sast'],
    'softwear composition': ['software composition', 'kapo'], 'кибербезопастность': ['кибербезопасность', '27001'], 'cybersecurty': ['cybersecurity', '27001'],
    // удвоение в сокращении из трёх букв
    'scaa': ['sca', 'kapo'], 'ssca': ['sca', 'kapo'], 'sqll': ['sql', 'secure-sql'], 'киии': ['кии', 'risk'], 'бдду': ['бду', 'threats'], 'пппк': ['ппк', 'ppk']
  };
  for (const [query, [word, first]] of Object.entries(typos)) for (const lang of LANGS) {
    const answer = ask(query, lang);
    assert.deepEqual([answer.mode, answer.word, answer.list[0]], ['fixed', word, first], `${lang}: «${query}»`);
  }
  // Начало слова верно, и что-то уже нашлось, но вся тема открывается только после исправления.
  for (const lang of LANGS) {
    const typed = ask('композиционый анализ', lang), right = ask('композиционный анализ', lang);
    assert.deepEqual([typed.mode, typed.word, typed.list], ['fixed', 'композиционный анализ', right.list], lang);
    assert.ok(right.list.length > 5, lang);
  }
  // Слово, на которое сайт отвечает и так, похожим не заменяется, если исправленное ничего не добавляет (аудио – аудит) или теряет найденное (открывая – открытая).
  for (const query of ['modes', 'manages', 'слоеем', 'защие', 'аудио', 'открывая']) for (const lang of LANGS) {
    const answer = ask(query, lang);
    assert.deepEqual([answer.mode, answer.word, answer.list.length > 1], ['exact', '', true], `${lang}: «${query}»`);
  }
  // Чужое слово рядом со служебным (кротко – кратко) не правится: служебные слова не ищутся, и вопрос ответил бы так, будто этого слова не было.
  for (const query of ['кротко рбпо', 'рбпо кротко']) assert.deepEqual([ask(query).mode, ask(query).list], ['none', []], query);
  // Верное слово и чужое слово не правятся.
  for (const query of ['рбпо', 'анализ зависимостей']) assert.deepEqual([ask(query).mode, ask(query).word], ['exact', ''], query);
  // Те же буквы в другом порядке, фамилии, сокращения и другая первая буква – это другие слова.
  for (const query of ['гость', 'гостями', 'капая', 'капот', 'гостиница', 'капуста', 'cooking', 'сертолово', 'criticism', 'пинцет', 'пастель', 'мета', 'смеха', 'Бурин', 'Сирков', 'SADT', 'TASS', 'Typhon', 'нормальные', 'recompilation']) for (const lang of LANGS) {
    assert.deepEqual([ask(query, lang).mode, ask(query, lang).list], ['none', []], `${lang}: «${query}»`);
  }
});

/* Настоящие слова, похожие на слова сайта: программы, фамилии, обычные слова. Перечень записан отдельно от словаря, чтобы пропажу слова из него было видно. */
const APART = [
  'activex', 'analytics', 'attach', 'basis', 'competition', 'compositor', 'confidence', 'confluence', 'drift', 'fictional', 'incidental', 'isso', 'kb', 'later',
  'older', 'phase', 'processor', 'production', 'projector', 'protector', 'raas', 'reserve', 'responder', 'rras', 'space', 'stdio', 'systemd',
  'thread', 'waiting', 'wording', 'xfce', 'ведение', 'видел', 'виден', 'видно', 'графа', 'заседание', 'здание', 'инспекция', 'конвертер', 'конкуренция', 'надстройка',
  'поверить', 'поверка', 'поколение', 'понижение', 'предложений', 'представление', 'приостановление', 'проектора', 'профессор', 'процентов', 'рабин', 'реакции', 'робин',
  'рубан', 'рубен', 'рудин', 'русин', 'рябин', 'сетки', 'среза', 'упражнение', 'форматирование', 'частота', 'эргономика'
];
test('a real word that looks like a word of the site is not taken for a mistake', () => {
  // Каждое слово списка без него исправлялось бы, а с ним остаётся самим собой – и в другой форме тоже.
  const without = createHomeSearch(materials, { ...words, apart: [] }, 'ru');
  assert.deepEqual([...words.apart].sort(), [...APART].sort());
  for (const word of APART) {
    assert.ok(without.search(word, '').word || without.search(`sast ${word}`, '').word, `«${word}» и так не исправляется: в списке лишнее`);
    for (const lang of LANGS) assert.deepEqual([ask(word, lang).mode, ask(word, lang).word], ['none', ''], `${lang}: «${word}»`);
  }
  for (const query of ['контейнеры', 'безопасность контейнеров', 'threads', 'предложения', 'Windows RRAS', 'Рудину', 'sast ещё', 'защита беру', 'astra xfce', 'windows dc']) assert.equal(ask(query).word, '', query);
});

/* Одна и та же клавиша в двух раскладках, без Shift и с ним: таблица записана отдельно от поиска. */
const KEYBOARD = { q: 'й', w: 'ц', e: 'у', r: 'к', t: 'е', y: 'н', u: 'г', i: 'ш', o: 'щ', p: 'з', '[': 'х', ']': 'ъ', a: 'ф', s: 'ы', d: 'в', f: 'а', g: 'п', h: 'р', j: 'о', k: 'л', l: 'д', ';': 'ж', "'": 'э', z: 'я', x: 'ч', c: 'с', v: 'м', b: 'и', n: 'т', m: 'ь', ',': 'б', '.': 'ю', '`': 'ё',
  Q: 'Й', W: 'Ц', E: 'У', R: 'К', T: 'Е', Y: 'Н', U: 'Г', I: 'Ш', O: 'Щ', P: 'З', '{': 'Х', '}': 'Ъ', A: 'Ф', S: 'Ы', D: 'В', F: 'А', G: 'П', H: 'Р', J: 'О', K: 'Л', L: 'Д', ':': 'Ж', '"': 'Э', Z: 'Я', X: 'Ч', C: 'С', V: 'М', B: 'И', N: 'Т', M: 'Ь', '<': 'Б', '>': 'Ю', '~': 'Ё' };
const LATIN = Object.fromEntries(Object.entries(KEYBOARD).map(([en, ru]) => [ru, en]));
/* Запрос, набранный без переключения раскладки. Знаки препинания в русских словах остаются знаками. */
const mistyped = query => query.split(' ').map(word => /[а-яё]/i.test(word) ? [...word].map(sign => LATIN[sign] || sign).join('') : [...word].map(sign => /[a-z]/i.test(sign) ? KEYBOARD[sign] : sign).join('')).join(' ');

test('every letter key is known in both layouts, with Shift and without', () => {
  const lines = { ru: 'широкая электрификация южных губерний даст мощный толчок подъёму сельского хозяйства', en: 'crazy fredrick bought many very exquisite opal jewels' };
  assert.deepEqual([new Set(lines.ru.replace(/ /g, '')).size, new Set(lines.en.replace(/ /g, '')).size], [33, 26]);
  const card = { ...materials[0], url: 'https://keys.pikov.expert/', title: lines.ru, titleEn: lines.en, queries: { ru: ['клавиши'], en: ['keys'] } };
  const finder = createHomeSearch([card], words, 'ru');
  for (const word of `${lines.ru} ${lines.en}`.split(' ')) for (const typed of [word, word.toUpperCase()]) {
    const { mode, list, word: said } = finder.search(mistyped(typed), '');
    assert.deepEqual([mode, list.length, said], ['fixed', 1, word.replace(/ё/g, 'е')], `«${mistyped(typed)}» – «${typed}»`);
  }
});

test('a query typed in the other keyboard layout is understood', () => {
  const typed = {
    'h,gj': ['рбпо', 'gost56939'], 'H<GJ': ['рбпо', 'gost56939'], 'H,GJ': ['рбпо', 'gost56939'], 'ыищь': ['sbom', 'kapo'], 'агяяштп': ['fuzzing', 'dast'], 'cnfnbxtcrbq fyfkbp': ['статический анализ', 'sast'],
    'ujcn 56939': ['гост 56939', 'gost56939'], 'ghbrfp 240': ['приказ 240', 'fstec-sdlc'], 'gtyntcn': ['пентест', 'pentest'], 'rbb': ['кии', 'risk'], 'зутеуые': ['pentest', 'pentest'],
    // короткое слово со знаком на клавише буквы; обрывок «le» или «n» ответом не считается
    'b,': ['иб', '27001'], 'B<': ['иб', '27001'], ',le': ['бду', 'threats'], '<LE': ['бду', 'threats'], 'ex`n': ['учет', 'rbpo-audit-start-result'], 'EX~N': ['учет', 'rbpo-audit-start-result'], '187-ap': ['187 фз', 'risk'], 'bcg': ['исп', 'isprasopen-2026-day-01'], 'bcg hfy': ['исп ран', 'isprasopen-2026-day-01'],
    // в чужой раскладке только часть запроса
    "SBOM acn'r": ['sbom фстэк', 'ppk'], 'ыищь фстэк': ['sbom фстэк', 'ppk'], "ыищь acn'r": ['sbom фстэк', 'ppk'], 'xnj nfrjt ыищь': ['что такое sbom', 'kapo'], 'r cthnbabrfwbb': ['к сертификации', 'fstec-sdlc'], 'h,gj фс': ['рбпо фс', 'gost56939'],
    // «уче» – ещё не слово, а «ext» в наборе похоже на начало extended: правится вслед за соседом
    'h,gj ext': ['рбпо уче', 'gost56939'],
    // слово есть только в описании; раскладка и опечатка вместе
    'кфсш': ['raci', '27001'], 'увк': ['edr', 'new-courses/pentest-02.html'], 'ыщс': ['soc', 'new-courses/pentest-02.html'], 'цьш': ['wmi', 'komrad'], 'vfb': ['маи', 'sast'], 'лицензия ьше': ['лицензия mit', 'spdx'],
    // слова через косую черту и дефис; служебное слово рядом с понятным; «бесплатно» – тоже условие
    'ыищь/фстэк': ['sbom фстэк', 'ppk'], "sbom/acn'r": ['sbom фстэк', 'ppk'], "SBOM-acn'r": ['sbom фстэк', 'ppk'], 'rfr внедрить рбпо': ['как внедрить рбпо', 'main-rbpo'], "sbom 'nj": ['sbom это', 'kapo'], 'gost gj rbpo': ['gost по rbpo', 'gost56939'], 'рщц to implement secure development': ['how to implement secure development', 'main-rbpo'],
    'акуу pentest': ['free pentest', 'pentest'], ',tcgkfnysq курс пентест': ['бесплатный курс пентест', 'pentest'],
 ',tp ghjuhfvvbhjdfybz': ['без программирования', 'kamaz-ai'], 'цшерщге зкщпкфььштп': ['without programming', 'kamaz-ai'], 'cnfnbxtcbq fyfkp': ['статический анализ', 'sast'], 'hg,j': ['рбпо', 'gost56939']
  };
  for (const [query, [word, first]] of Object.entries(typed)) for (const lang of LANGS) {
    const answer = ask(query, lang);
    assert.deepEqual([answer.mode, answer.word, answer.list[0]], ['fixed', word, first], `${lang}: «${query}»`);
  }
  // Ответ целиком тот же, что на запрос, набранный верно: и на вид материала, и на «бесплатно», и на тему, которой на сайте нет.
  const more = ['курс', 'course', 'лекции', 'практикум', 'free courses', 'бесплатные курсы', 'бесплатный курс пентест', 'free fuzzing course', 'курс рбпо гост', 'гост на английском', 'gost standards in english', 'безопасная разработка борща'];
  let checked = 0;
  for (const query of [...Object.values(FIRST).flat(), ...more]) for (const right of [query, query.toUpperCase()]) {
    const wrong = mistyped(right);
    if (wrong === right) continue;
    for (const lang of LANGS) for (const kind of ['', 'course']) {
      const want = ask(right, lang, kind), answer = ask(wrong, lang, kind);
      assert.deepEqual([answer.list, answer.task, answer.course], [want.list, want.task, want.course], `${lang} ${kind}: «${wrong}» – «${right}»`);
      if (want.list.length) assert.equal(answer.mode, want.mode === 'exact' ? 'fixed' : want.mode, `${lang} ${kind}: «${wrong}»`);
    }
    checked++;
  }
  assert.ok(checked > 300, `проверено ${checked}`);
  /* То же, когда раскладку забыли сменить только на одном слове: весь список, задача, порядок изучения, отказ по условию и подпись «Исправлено на …».
     Одна буква («гост h 56939») и так ничего не значит, а «мы» и vs – одни клавиши и оба служебные: исправлять нечего.
     Две буквы, если это не служебное слово и не слово словаря, остаются набранными: dc – скорее DC, чем «ВС». */
  const short2 = word => word.length === 2 && ![...words.service.ru, ...words.service.en, ...words.abbreviations.whole, ...words.abbreviations.names, ...words.synonyms.flatMap(({ terms }) => terms)].includes(word), kept = new Set();
  const shown = text => text.toLowerCase().replace(/[^\p{L}\p{N}+ ]+/gu, ' ').replace(/ +/g, ' ').trim();
  let single = 0, captions = 0;
  for (const right of [...Object.values(FIRST).flat(), ...more, 'курс git', 'пентест soc', 'sast python', 'free course pentest', 'бесплатный pvs-studio']) {
    const parts = right.split(' ');
    if (parts.length < 2) continue;
    for (let i = 0; i < parts.length; i++) {
      const wrong = parts.map((word, k) => k === i ? mistyped(word) : word).join(' ');
      if (wrong === right) continue;
      if (short2(parts[i])) { kept.add(parts[i]); continue; }
      for (const lang of LANGS) for (const kind of ['', 'programme']) {
        const want = ask(right, lang, kind), answer = ask(wrong, lang, kind);
        const mends = parts[i].length > 1 && parts[i] !== 'vs';
        assert.deepEqual([answer.mode, answer.list, answer.task, answer.course], [want.mode === 'exact' && mends ? 'fixed' : want.mode, want.list, want.task, want.course], `${lang} ${kind}: «${wrong}» – «${right}»`);
        if (answer.mode !== 'fixed') continue;
        assert.equal(answer.word, want.word || shown(right), `${lang} ${kind}: подпись к «${wrong}»`);
        captions++;
      }
      single++;
    }
  }
  assert.ok(single > 300 && captions > 1000, `проверено ${single}, подписей ${captions}`);
  assert.deepEqual([...kept].sort(), ['вс']);
  for (const [query, word] of [['sast екшфпу', 'sast triage'], ['rehc C++', 'курс c++'], ['Курс, gj sbom!', 'курс по sbom']]) for (const lang of LANGS) assert.equal(ask(query, lang).word, word, `${lang}: «${query}»`);
  // Короткое слово рядом с понятным остаётся собой: KB – не «ли», DC – не «ВС», DS – не «вы», «мы» – не vs.
  for (const [query, first, count] of [['Windows 10 KB', 'windows', 1], ['защита Windows DC', 'windows', 1], ['Мы и ИИ', 'kamaz-ai', 8], ['как мы внедряем SAST', 'sast', 4]]) for (const lang of LANGS) {
    const { word, list } = ask(query, lang);
    assert.deepEqual([word, list[0], list.length], ['', first, count], `${lang}: «${query}»`);
  }
  for (const query of ['курс по DC', 'курс по DS', 'курс по dc']) for (const lang of LANGS) assert.deepEqual([ask(query, lang).mode, ask(query, lang).list], ['none', []], `${lang}: «${query}»`);
  // Верное русское слово и сокращение остаются собой, хотя в другой раскладке это dept, are, an, era, in, cd, [er и kb: ни опечаткой, ни раскладкой они не считаются.
  for (const [query, same] of [['информационная безопасность в вузе', 'информационная безопасность в школе'], ['в вузе', 'в школе'], ['вузе', 'школе'], ['ИБ в ФКУ', 'ИБ в школе'], ['Курс по ФТ', 'курс по школе'], ['защита УКФ', 'защита школе'], ['sast в ФКУ', 'sast в школе'],
    // рядом с латинским словом и среди русских слов, набранных латиницей
    ['SBOM ФКУ', 'SBOM школе'], ['SAST ФТ', 'SAST школе'], ['ФКУ SBOM', 'школе SBOM'], ['sbom фку', 'sbom школе'], ['sast фт', 'sast школе'], ['SBOM УКФ', 'SBOM школе'], ['sbom в вузе', 'sbom в школе']]) for (const lang of LANGS) {
    const answer = ask(query, lang), want = ask(same, lang);
    assert.deepEqual([answer.mode, answer.word, answer.list], [want.mode, '', want.list], `${lang}: «${query}»`);
  }
  // И рядом со словом, которое исправить нужно: меняется только оно.
  for (const [query, right] of [['ыищь в вузе', 'sbom в вузе'], ['ыищь в ФКУ', 'sbom в фку'], ['ыищь по ФТ', 'sbom по фт'], ['ыищь за шт', 'sbom за шт'], ['ыищь в СВ', 'sbom в св'], ['ыищь для хук', 'sbom для хук'], ['ыищь для либ', 'sbom для либ'], ['ыищь в больнице', 'sbom в больнице'],
    ['курс пше', 'курс git'], ['пентест ыщс', 'пентест soc'], ['лицензия ьше', 'лицензия mit'], ['курс по фш', 'курс по ai'], ['курс акуу', 'курс free'], ['ыуыефшт', ''],
    ['sbom пгшву', 'sbom guide'], ['курс цщклыефешщт', 'курс workstation'], ['щтдшту курс', 'online курс'], ['what шы sbom', 'what is sbom'], ['sast ащк python', 'sast for python'], ['ЦРФЕ ШЫ ЫИЩЬ', 'what is sbom']]) for (const lang of LANGS) assert.equal(ask(query, lang).word, right, `${lang}: «${query}»`);
  for (const query of ['rehc gj ФТ', 'rehc gj фт', 'ФТ rehc']) for (const lang of LANGS) assert.deepEqual([ask(query, lang).mode, ask(query, lang).list], ['none', []], `${lang}: «${query}»`);
  // Название из адреса материала (от четырёх букв) узнаётся и одно, и рядом с русским словом. Совпало с русским только dept: «вузе» остаётся собой.
  const names = [...new Set([...materials.flatMap(({ url }) => short(url).match(/[a-z]{4,}/g) || []), 'rosnou'])].filter(name => name !== 'dept' && name !== 'html');
  for (const name of ['kamaz', 'kapo', 'seclab', 'isprasopen', 'pvsstat']) assert.ok(names.includes(name), name);
  assert.ok(names.length > 40, `названий ${names.length}`);
  for (const name of names) for (const lang of LANGS) {
    const want = ask(name, lang), answer = ask(mistyped(name), lang), beside = ask(`${mistyped(name)} рбпо`, lang);
    assert.deepEqual([answer.word || name, answer.list], [want.word || name, want.list], `${lang}: «${mistyped(name)}» – ${name}`);
    assert.deepEqual(beside.list, ask(`${name} рбпо`, lang).list, `${lang}: «${mistyped(name)} рбпо»`);
  }
  // Знак после слова – знак, а не буква, и на «бесплатно» это не влияет. Но «b,» – иб, а «,le,» – бду с запятой.
  for (const [query, right] of [[',tcgkfnyj, пентест', 'бесплатно, пентест'], [',tcgkfnysq, пентест', 'бесплатный, пентест'], ['gtyntcn, бесплатно', 'пентест, бесплатно'], ['pfobnf; rbb', 'защита; кии'], [',le, угрозы', 'бду, угрозы'], ['b, гост', 'иб гост'], ['nt[yjkjub. фстэк', 'технологию фстэк'],
    // без пробела – то же самое: знак между буквами разных алфавитов кончает слово
    [',tcgkfnyj,пентест', 'бесплатно, пентест'], [',tcgkfnysq,пентест', 'бесплатный, пентест'], ['пентест,,tcgkfnyj', 'пентест, бесплатно'], ['gtyntcn,бесплатно', 'пентест, бесплатно'], ['pfobnf;кии', 'защита; кии'], ['b,гост', 'иб гост'], ['sbom,фстэк', 'sbom, фстэк'], ['фстэк,sbom', 'фстэк, sbom']]) {
    for (const lang of LANGS) for (const kind of ['', 'programme', 'course']) assert.deepEqual(ask(query, lang, kind).list, ask(right, lang, kind).list, `${lang} ${kind}: «${query}»`);
    assert.ok(ask(query).list.length > 0, query);
  }
  // Условие «бесплатно» держится и тогда, когда всё набрано одним алфавитом без пробела.
  for (const [query, word] of [['акуу,пентест', 'free пентест'], ['пентест,акуу', 'пентест free'], [',tcgkfnyj,pentest', 'бесплатно pentest'], ['pentest,,tcgkfnyj', 'pentest бесплатно']]) for (const lang of LANGS) {
    assert.deepEqual([ask(query, lang).mode, ask(query, lang).word, ask(query, lang).list], ['fixed', word, ['pentest']], `${lang}: «${query}»`);
    assert.deepEqual([ask(query, lang, 'programme').mode, ask(query, lang, 'programme').list], ['none', []], `${lang}: «${query}»`);
  }
  for (const [query, word] of [['h,gj,,tcgkfnyj', 'рбпо бесплатно'], [',tcgkfnyj,h,gj', 'бесплатно рбпо']]) for (const lang of LANGS) assert.equal(ask(query, lang).word, word, `${lang}: «${query}»`);
  for (const query of [',tcgkfnyj,пентест', 'пентест,,tcgkfnyj', 'бесплатно,пентест']) for (const lang of LANGS) assert.deepEqual([ask(query, lang, 'programme').mode, ask(query, lang, 'programme').list], ['none', []], `${lang}: «${query}»`);
  // Внутри слова запятая – по-прежнему буква «б».
  for (const query of ['h,gj', 'h,gj,фстэк', ',tpjgfcyjcnm']) assert.ok(/б/.test(ask(query).word), `«${query}»: ${ask(query).word}`);
  assert.ok(!ask(',tcgkfnyj, пентест').list.some(url => url.startsWith('new-courses/')) && ask('пентест').list.some(url => url.startsWith('new-courses/')));
  // Материалов нет и у верного запроса, а дело под ним то же. Одно «бесплатно» – это ещё не вопрос.
  for (const [right, mode, task] of [['внедрить маркетинг', 'none', 'implement'], ['free', 'start', ''], ['бесплатно', 'start', '']]) for (const lang of LANGS) for (const query of [right, mistyped(right)]) {
    const answer = ask(query, lang);
    assert.deepEqual([answer.mode, answer.list, answer.task], [mode, [], task], `${lang}: «${query}»`);
  }
  // Бесплатного по этой теме нет: платное вместо него не показывается, как бы запрос ни набрали.
  const paid = createHomeSearch(materials.filter(item => item.access === 'programme'), words, 'ru');
  assert.ok(paid.search('pvs-studio', '').list.length > 0);
  for (const query of ['бесплатный pvs-studio', ',tcgkfnysq pvs-studio', 'акуу pvs-studio']) assert.deepEqual(paid.search(query, '').list, [], query);
  // Пока слово набирают, найденное не пропадает.
  for (const whole of ["h,gj acn'r", 'cnfnbxtcrbq fyfkbp']) for (let k = whole.indexOf(' '); k <= whole.length; k++) for (const lang of LANGS) assert.ok(ask(whole.slice(0, k), lang).list.length > 0, `${lang}: «${whole.slice(0, k)}»`);
  // После смены раскладки чужое слово остаётся чужим, а начало слова из трёх букв ничего не значит: ble – не «иду», cbc – не «сис», щту – не one.
  for (const query of ['ghbdtn', 'gjujlf pfdnhf', 'йцукен', 'asdf', 'css', 'js', 'jpg', 'php', 'ddos', 'nmap', 'rjhjkm', 'руддщ', 'ble', 'cbc', 'bcc', 'acn', 'щту', 'берут', 'кэш', 'raas', 'gj', "h,gj ,jhof"]) for (const lang of LANGS) {
    assert.deepEqual([ask(query, lang).mode, ask(query, lang).list], ['none', []], `${lang}: «${query}»`);
  }
});

test('nonsense and topics the site does not have stay empty', () => {
  // О чём на сайте не пишут, того нет и у запроса с опечаткой, и у набранного в другой раскладке.
  for (const query of ['гост на английском', 'Гост на англиском', 'гост на fyukbcrjv', 'ujcn yf fyukbcrjv', 'gost standards in english', 'gost standards in englsh', 'gost standarts in english']) for (const lang of LANGS) {
    assert.deepEqual([ask(query, lang).mode, ask(query, lang).list], ['none', []], `${lang}: «${query}»`);
  }
  assert.ok(ask('гост на англиском сайте').list.length === 0 && ask('гост на русском').list.length > 0);
  const queries = ['xyzzy', 'что такое xyzzy', 'курсы xyzzy', 'обучение кулинарии', 'xyzzy рбпо', 'рбпо xyzzy', 'как пройти', 'капуста', 'ссс', 'gost standards in english', 'english text of gost standards',
    'ghbdtn', 'рецепт борща', 'расписание электричек', 'weather tomorrow', 'погода завтра', 'купить слона', 'курс доллара', 'ремонт холодильника', 'права на машину', 'работа москва', 'курсы вождения',
    'йцукен', 'asdf', '12345', 'привет', 'hello', 'football', '<img src=x onerror=alert(1)>', 'xyzzy 7', 'безопасная разработка борща',
    // одно обычное слово сайта рядом с незнакомым – не повод для ответа
    'сборка мебели', 'лицензия на оружие', 'компьютерные игры', 'доставка продуктов', 'weather in paris'];
  for (const query of queries) for (const lang of LANGS) {
    const answer = ask(query, lang);
    assert.deepEqual([answer.mode, answer.list], ['none', []], `${lang}: «${query}»`);
  }
});

test('when not every word matches, the answer says so and shows only close materials', () => {
  for (const [query, first] of [['sbom xyzzy', 'kapo'], ['лицензия gpl для стартапа', 'spdx'], ['категорирование кии в больнице', 'risk']]) for (const lang of LANGS) {
    const answer = ask(query, lang);
    assert.equal(answer.mode, 'partial', `${lang}: «${query}»`);
    assert.equal(answer.list[0], first, `${lang}: «${query}»`);
    assert.ok(answer.list.length <= 12, `${lang}: «${query}» – ${answer.list.length}`);
  }
  // Близкие материалы – не слабее 60 % лучшего, включая саму границу; выбранный вид действует и на них.
  assert.deepEqual(ask('харденинг linux кии').list, ['astra-hardening', 'risk', 'threats-kii']);
  for (const [kind, list] of [['', ['obs', 'mossecos-lessons']], ['course', ['mossecos-lessons']], ['reference', ['obs']], ['lecture', []]]) assert.deepEqual(ask('open build service для стартапа', 'ru', kind).list, list, kind);
  // Термин словаря отвечает и рядом с незнакомым словом, даже если оборота о нём в указателе нет.
  assert.deepEqual([ask('операционные системы для стартапа').mode, ask('операционные системы для стартапа').list[0]], ['partial', 'astralinux02']);
  // Редкое слово не вытесняет тему запроса: главный материал темы остаётся в ответе и стоит первым.
  for (const [query, first, second] of [['sast для python', 'sast', 'secure-sql'], ['статический анализ python', 'sast', 'secure-sql'], ['static analysis python', 'sast', 'secure-sql'], ['фаззинг python', 'dast', 'secure-sql'],
    ['sbom python', 'kapo', 'secure-sql'], ['sast ghidra', 'sast', 'reverse'], ['astra linux эльбрус', 'astralinux01', 'pc-elbrus']]) for (const lang of LANGS) {
    const answer = ask(query, lang);
    assert.deepEqual([answer.mode, ...answer.list.slice(0, 2)], ['partial', first, second], `${lang}: «${query}»`);
  }
  // причина: вебинар о предупреждении анализатора подходит к этому запросу полностью, поэтому ответ теперь точный. Спросили о вебинаре – вебинары первыми, лекция о SAST следом.
  for (const lang of LANGS) assert.deepEqual([ask('вебинар sast', lang).mode, ask('вебинар sast', lang).list], ['exact', ['gost56939-webinars', '56939-lections/EP01', 'sast']], lang);
  assert.deepEqual(ask('sast python', 'ru', 'reference').list.filter(slug => materials.find(item => short(item.url) === slug).kind !== 'reference'), []);
  // Точное совпадение и близкое не путаются.
  assert.equal(ask('sbom').mode, 'exact');
  // причина: раньше в выдаче не должно было быть rubin, теперь он стоит там честно, как материал об ИИ.
  // Требование прежнее: ОС не совпадает со словом «остановки», иначе rubin подошёл бы полностью.
  // причина: с 31.12.2026 есть материал и об ИИ, и об операционной системе – fuzz-kit; rubin в точном ответе стоять не должен.
  assert.deepEqual([ask('ИИ ОС').mode, ask('ИИ ОС').list], ['exact', ['fuzz-kit']]);
});

test('two topics of one material give one card, and it stands first', () => {
  for (const lang of LANGS) for (const kind of ['', 'course']) {
    const answer = ask('сертификация фстэк цепочка поставок', lang, kind);
    assert.deepEqual([answer.mode, answer.list[0], answer.list.length > 1], ['partial', 'fstec-sdlc', true], `${lang} ${kind}`);
  }
});

test('an empty query, a question without a topic and a bare kind', () => {
  for (const query of ['', '  ', 'р', '!!!', '???']) assert.deepEqual([ask(query).mode, ask(query).list], ['empty', []], JSON.stringify(query));
  for (const query of ['с чего начать', 'что такое', 'что это', 'как', 'what is', 'for the', 'where to start']) for (const lang of LANGS) assert.deepEqual([ask(query, lang).mode, ask(query, lang).list], ['start', []], query);
  const kinds = kind => materials.filter(item => item.kind === kind).map(item => short(item.url)).sort();
  for (const [kind, asked] of Object.entries({ course: ['курс', 'курсы', 'обучение', 'training', 'course'], lecture: ['лекции', 'lecture'], practice: ['практикум', 'workshops'], reference: ['справочник', 'reference'] })) {
    assert.ok(kinds(kind).length > 4, kind);
    for (const query of asked) {
      const answer = ask(query);
      assert.equal(answer.mode, 'exact', query);
      assert.deepEqual([...answer.list].sort(), kinds(kind), query);
    }
    assert.equal(ask('', 'ru', kind).mode, 'kind');
    assert.deepEqual([...ask('', 'ru', kind).list].sort(), kinds(kind), kind);
  }
  // «Бесплатные курсы» – только открытые: о цене программ по договорённости страница не говорит.
  const open = materials.filter(item => item.kind === 'course' && item.access !== 'programme').map(item => short(item.url)).sort();
  assert.ok(open.length > 4 && open.length < kinds('course').length);
  for (const query of ['бесплатные курсы', 'курсы бесплатно', 'бесплатное обучение', 'free courses']) for (const lang of LANGS) assert.deepEqual([...ask(query, lang).list].sort(), open, query);
  for (const query of ['free team training', 'бесплатный пентест', 'бесплатный курс по фаззингу']) for (const lang of LANGS) assert.ok(finders[lang].search(query).list.every(item => item.access !== 'programme'), query);
  assert.ok(ask('бесплатный пентест').list.includes('pentest'));
  // «Курс» и «обучение» отвечают одинаково, программы стоят после открытых курсов.
  assert.deepEqual(ask('обучение').list, ask('курс').list);
  for (const list of [ask('курс').list, ask('', 'ru', 'course').list]) assert.deepEqual(list.slice(-4).map(slug => slug.split('/')[0]), Array(4).fill('new-courses'));
});

test('service words change nothing next to a topic, a kind narrows it', () => {
  for (const [plain, asked] of [['sbom', 'что такое sbom'], ['sbom', 'sbom это'], ['dast', 'what is dast'], ['гост р 56939-2024', 'гост р 56939-2024 скачать']]) assert.deepEqual(ask(asked).list, ask(plain).list, asked);
  assert.ok(ask('курсы рбпо').list.length < ask('рбпо').list.length);
  assert.ok(!ask('курсы рбпо').list.includes('threats'), 'a reference is not a course');
  assert.deepEqual(ask('обучение белла лападулы').list, ['astralinux02'], 'no course on the topic: the topic itself');
});

test('programmes by arrangement stand after open materials unless they are named', () => {
  for (const query of ['фаззинг', 'пентест', 'статический анализ', 'libfuzzer', 'курс по фаззингу']) {
    const { list } = ask(query), programme = list.findIndex(slug => slug.startsWith('new-courses/'));
    assert.ok(programme > 0, `«${query}»: ${list}`);
  }
  // Слово есть и у открытого материала, и у программы, а в указателе его нет.
  for (const query of ['методологии', 'модулей']) {
    const access = finders.ru.search(query).list.map(item => item.access);
    assert.ok(access.includes('programme') && access.includes('open'), query);
    assert.ok(access.lastIndexOf('open') < access.indexOf('programme'), `«${query}»: ${access}`);
  }
  assert.equal(ask('pvs-studio').list[0], 'new-courses/#pvsstat');
});

test('equal answers keep the order of the catalogue', () => {
  const card = name => ({ url: `https://${name}.pikov.expert/`, kind: 'lecture', category: 'os', access: 'open', title: 'Ядро', titleEn: 'Kernel', format: 'Лекция', formatEn: 'Lecture', description: 'Ядро системы', descriptionEn: 'The kernel', queries: { ru: [], en: [] } });
  const finder = createHomeSearch(['one', 'two', 'three', 'four'].map(card), { ...words, keys: [] }, 'ru');
  assert.deepEqual(finder.search('ядро').list.map(item => short(item.url)), ['one', 'two', 'three', 'four']);
});

test('the kind filter applies to every way of finding', () => {
  assert.deepEqual(ask('seclab', 'ru', 'practice').list, ['seclab']);
  assert.deepEqual(ask('ИИ', 'ru', 'course').list, ['kamaz-ai', 'local-triage', 'fuzz-kit']);
  assert.deepEqual(ask('категориров', 'ru', 'course').list, []);
  for (const [query, kind] of [['лекции пентест', 'lecture'], ['https://tests.pikov.expert/', 'lecture'], ['gpl', 'course']]) assert.deepEqual([ask(query, 'ru', kind).mode, ask(query, 'ru', kind).list], ['none', []], query);
  assert.deepEqual(ask('фаззинг', 'ru', 'programme').list, ['new-courses/#fuzzing']);
  const fixed = ask('статический анлиз', 'ru', 'course');
  assert.equal(fixed.mode, 'fixed');
  assert.ok(fixed.list.length > 1);
  assert.deepEqual(fixed.list, ask('статический анализ', 'ru', 'course').list);
  assert.ok(ask('se', 'ru', 'course').list.length > 0 && ask('As', 'ru', 'practice').list.length > 0);
});

test('a container is found as a container, not as a misprint', () => {
  // Учебный день с лабораторией в контейнере дал слову настоящее совпадение, поэтому оно ушло из списка APART.
  for (const lang of LANGS) assert.ok(ask('контейнер', lang).list.includes('fuzz-kit'), `${lang}: ${ask('контейнер', lang).list.slice(0, 8)}`);
});

test('the fuzzing day is found by Russian and English questions', () => {
  // Слово владельца 31.12.2026 о материалах на английском: они должны находиться и русскими запросами.
  for (const query of ['fuzz kit', 'libfuzzer', 'фаззинг пакетов', 'обёртка для фаззинга', 'фаззинг на английском', 'fuzzing packages', 'fuzzing training day', 'openSUSE фаззинг']) {
    for (const lang of LANGS) assert.ok(ask(query, lang).list.slice(0, 3).includes('fuzz-kit'), `${lang}: «${query}» – ${ask(query, lang).list.slice(0, 5)}`);
  }
});

test('the meeting recorder is found by Russian and English questions', () => {
  for (const query of ['записать встречу', 'речь в текст', 'протокол встречи', 'распознавание речи', 'pikov live stt', 'speech to text', 'meeting transcription', 'audio to text']) {
    for (const lang of LANGS) assert.ok(ask(query, lang).list.slice(0, 3).includes('pikov-live-stt'), `${lang}: «${query}» – ${ask(query, lang).list.slice(0, 5)}`);
  }
  // «audio» больше не стоит в списке похожих слов: оно есть в карточке и находится само, без исправления.
  for (const lang of LANGS) assert.deepEqual([ask('audio', lang).word, ask('audio', lang).mode, ask('audio', lang).list.includes('pikov-live-stt')], ['', 'exact', true], lang);
});

test('a pasted address opens its material and a foreign one does not', () => {
  const address = {
    'rubin.pikov.expert': ['rubin'], 'https://kamaz-ai.pikov.expert/': ['kamaz-ai'], 'https://tests.pikov.expert/': ['tests'], 'https://www.sast.pikov.expert/': ['sast'], 'https://kapo.pikov.expert/lesson/': ['kapo'],
    'https://new-courses.pikov.expert/#pvsstat': ['new-courses/#pvsstat'], 'https://new-courses.pikov.expert/?utm_source=mail#pvsstat': ['new-courses/#pvsstat'], 'https://new-courses.pikov.expert:443/?x=1#pvsstat': ['new-courses/#pvsstat'],
    'https://appsec-lections.pikov.expert/practice.html': ['appsec-lections/practice.html'],
    'https://56939-lections.pikov.expert/': ['56939-lections'], 'https://56939-lections.pikov.expert/ru/': ['56939-lections/ru'], 'https://56939-lections.pikov.expert/EP01/': ['56939-lections/EP01']
  };
  for (const [query, list] of Object.entries(address)) for (const lang of LANGS) assert.deepEqual([ask(query, lang).mode, ask(query, lang).list], ['exact', list], query);
  for (const lang of LANGS) {
    for (const query of ['бесплатно https://new-courses.pikov.expert/', 'free https://new-courses.pikov.expert/#pvsstat']) assert.deepEqual([ask(query, lang).mode, ask(query, lang).list], ['none', []], query);
    assert.deepEqual(ask('бесплатно https://sast.pikov.expert/', lang).list, ['sast']);
  }
  for (const query of ['https://tests.pikov.expert.example.org/', 'https://example.org/tests.pikov.expert/', 'https://tests.pikov.expert@example.org/', 'https://tests.pikov.expert%40example.org/', 'https://tests.pikov.expert_x.example.org/', 'https://tests.pikov.expert\\@example.org/']) {
    const answer = ask(query);
    // причина: раньше чужой адрес мог дать либо не один материал, либо не тот; теперь есть частичная
    // выдача, и требование прямое – за точное совпадение чужой адрес не выдаётся.
    assert.notEqual(answer.mode, 'exact', query);
  }
});

test('word forms, abbreviations and synonyms', () => {
  const same = [['нейросеть', 'нейросетями', 'нейронными сетями', 'нейронных сетей', 'машинным обучением', 'искусственного интеллекта', 'языковыми моделями', 'neural networks', 'LLM', 'ИИ'],
    ['ФСТЭК', 'FSTEC', 'ФСТЭК России', 'FSTEC of Russia'], ['astra', 'астра', 'Astra Linux'], ['пентест', 'Pentesting', 'тестирование на проникновение'], ['КИИ', 'CII'], ['ГОСТ', 'GOST'], ['license', 'licenses'], ['vulnerability', 'vulnerabilities'],
    ['devsecops', 'девсекопс'], ['фаззинг', 'фузинг', 'fuzzing'], ['кибербезопасность', 'cybersecurity', 'cyber security', 'infosec'], ['certification', 'sertification', 'сертификация']];
  for (const [first, ...rest] of same) {
    const want = [...ask(first).list].sort();
    assert.ok(want.length > 1, first);
    for (const query of rest) assert.deepEqual([...ask(query).list].sort(), want, `${query} = ${first}`);
  }
  // C++ набирают и с русской «с».
  for (const query of ['c++', 'C++', 'с++', 'С++']) for (const lang of LANGS) assert.deepEqual([ask(query, lang).mode, ask(query, lang).list], ['exact', ['kapo']], `${lang}: «${query}»`);
  // Кто спросил о практикуме, видит сначала практикумы.
  for (const query of ['практикум по кибербезопасности', 'cybersecurity workshop']) for (const lang of LANGS) {
    const { list } = ask(query, lang);
    assert.deepEqual([list[0], ...list.slice(0, 5).map(slug => materials.find(item => short(item.url) === slug).kind)], ['tests', ...Array(5).fill('practice')], `${lang}: «${query}»`);
  }
  // У новых слов тот же первый материал и точный ответ, а «информационная безопасность» рядом с уточнением отвечает по словам, а не одной темой.
  // причина: с 31.12.2026 о фаззинге шесть материалов, добавлен fuzz-kit.
  for (const [query, first, size] of [['девсекопс', 'new-courses/pentest-02.html', 2], ['фузинг', 'dast', 6], ['infosec', '27001', 8], ['cyber security', '27001', 8], ['sertification', 'fstec-sdlc', 9]]) for (const lang of LANGS) {
    const answer = ask(query, lang);
    assert.deepEqual([answer.mode, answer.list[0], answer.list.length], ['exact', first, size], `${lang}: «${query}»`);
  }
  // причина: в описании курса о тестировании на проникновение теперь полное название базы угроз.
  for (const [query, list] of [['information security certification', ['cert']], ['information security threats', ['threats-kii', 'pentest']], ['information security vulnerabilities', ['threats-kii']], ['информационная безопасность сертификация', ['tests']]]) for (const lang of LANGS) {
    assert.deepEqual([ask(query, lang).mode, ask(query, lang).list], ['exact', list], `${lang}: «${query}»`);
  }
  assert.deepEqual([...ask('ИИ').list].sort(), ['fuzz-kit', 'isprasopen-2026-day-01', 'isprasopen-2026-day-02', 'kamaz-ai', 'local-triage', 'neural-network-digit-recognition', 'pikov-live-stt', 'rubin']);
  assert.deepEqual(ask('dast').list, ['dast']);
  // причина: раньше такой темы на сайте не было; в новой лекции есть раздел об OWASP SAMM.
  // Теперь о нём говорят три материала: серия вебинаров, русская лекция и первый вебинар.
  for (const query of ['samm', 'OWASP SAMM']) for (const lang of LANGS) assert.deepEqual([ask(query, lang).mode, ask(query, lang).list], ['exact', ['56939-lections', '56939-lections/ru', '56939-lections/EP01']], `${lang}: «${query}»`);
  assert.deepEqual(ask('ии для инженеров').list, ['kamaz-ai']);
  for (const query of ['декомпиляция', 'decompilation']) assert.deepEqual(ask(query).list, ['reverse'], query);
  for (const query of ['испытательными лабораториями', 'testing laboratories']) assert.deepEqual([...ask(query, 'ru', 'practice').list].sort(), ['reverse', 'seclab'], query);
  for (const query of ['Local Triage', 'локальный триаж', 'триаж', 'Juice Shop', 'Ollama']) assert.ok(ask(query, 'ru', 'course').list.includes('local-triage'), query);
  assert.deepEqual(ask('КИИ').list, ['risk', 'threats-kii']);
  assert.equal(ask('astra').list.length, 5);
  // причина: было 15; к словам материала добавились обороты его карточки, у scaner-vs и threats в них есть ФСТЭК России.
  assert.equal(ask('ФСТЭК').list.length, 17);
  assert.ok(ask('ОС').list.length < 15, 'the short word does not match inside other words');
  assert.ok(!ask('studies').list.includes('new-courses/#pvsstat') && !ask('grades').list.includes('vkr'));
  assert.deepEqual(ask('ИИ' + ' '.repeat(130) + 'xyzzy').list, ask('ИИ').list, 'queries are cut to MAX_QUERY');
  assert.equal(finders.ru.MAX_QUERY, 120);
  // Что стоит за границей, на ответ не влияет: краткая «й» из двух знаков не собирается, если второй уже за ней.
  const long = ' '.repeat(118) + 'ии\u0306';
  assert.equal(long.length, 121);
  assert.deepEqual(ask(long).list, ask('ии').list);
  assert.notDeepEqual(ask('ии\u0306').list, ask('ии').list);
  // Один знак бывает записью целой фразы (U+FDFA – 18 знаков): длина считается после её разворота, иначе поиск разбирает две тысячи знаков.
  assert.ok(ask('\uFDFA'.repeat(5) + ' sbom').list.length > 0);
  assert.deepEqual(ask('\uFDFA'.repeat(7) + ' sbom').list, []);
  assert.deepEqual(ask('приказ №240').list, ask('приказ 240').list);
});

test('typing letter by letter narrows without noise', () => {
  assert.deepEqual(ask('Руб').list, ['rubin']);
  assert.deepEqual(ask('категориров').list, ['risk', 'threats-kii']);
  assert.deepEqual(ask('гриф дс').list, ['5485-1']);
  assert.deepEqual(ask('мандатное управ').list, ['astralinux02']);
  assert.ok(ask('FSTEC of ru', 'ru', 'lecture').list.length > 0);
  // Пока набирают любой термин словаря или оборот указателя, найденное не пропадает. Пусты только начала вопроса, где темы ещё нет.
  const empty = new Set();
  let checked = 0;
  for (const term of [...words.synonyms.flatMap(({ terms }) => terms), ...words.keys.flatMap(({ q }) => q)]) {
    if (!ask(term).list.length) continue;
    for (let k = 4; k <= term.length; k++) {
      const prefix = term.slice(0, k);
      if (prefix.endsWith(' ')) continue;
      if (!ask(prefix).list.length) empty.add(prefix);
      checked++;
    }
  }
  assert.ok(checked > 5000, `prefixes checked: ${checked}`);
  assert.deepEqual([...empty].sort(), ['in e', 'как р', 'как работа', 'на а', 'что т', 'что такое', 'что такое б']);
  // Одна буква в конце к уже найденному ничего не добавляет.
  for (const [prefix, whole] of [['гост р', 'гост'], ['sast s', 'sast']]) for (const lang of LANGS) assert.deepEqual(ask(prefix, lang).list, ask(whole, lang).list, `${lang}: «${prefix}»`);
});

test('the question index points at existing cards and has no dead or repeated phrases', () => {
  const slugs = new Set(materials.map(item => short(item.url))), seen = new Map();
  assert.ok(words.keys.length > 60);
  for (const key of words.keys) {
    assert.ok(key.to.length > 0 && key.q.length > 0, JSON.stringify(key));
    for (const slug of key.to) assert.ok(slugs.has(slug), `no card for ${slug}`);
    for (const phrase of key.q) {
      assert.equal(phrase, phrase.toLowerCase(), phrase);
      assert.ok(!seen.has(phrase), `«${phrase}» is listed twice: ${seen.get(phrase)} and ${key.to[0]}`);
      seen.set(phrase, key.to[0]);
      for (const lang of LANGS) {
        const { list, mode } = ask(phrase, lang);
        assert.equal(mode, 'exact', `${lang}: «${phrase}»`);
        assert.equal(list[0], key.to[0], `${lang}: «${phrase}»`);
        for (const slug of key.to) assert.ok(list.includes(slug), `${lang}: «${phrase}» не показывает ${slug}`);
      }
    }
  }
});

test('dictionary hygiene', () => {
  const tags = new Set(words.synonyms.filter(group => group.tag).map(group => group.tag)), terms = new Map();
  for (const item of materials) for (const tag of item.tags || []) assert.ok(tags.has(tag), `${short(item.url)}: unknown tag ${tag}`);
  for (const group of words.synonyms) for (const term of group.terms) {
    assert.equal(term, term.toLowerCase(), term);
    assert.ok(!terms.has(term), `«${term}» is in two groups`);
    terms.set(term, group);
    for (const word of term.split(/\s+/)) assert.ok(!(/[а-яё]/.test(word) && /[a-z]/.test(word)), `mixed alphabets: ${term}`);
  }
  const intents = new Set(words.intents.flatMap(intent => intent.words));
  for (const list of Object.values(words.service)) {
    assert.equal(new Set(list).size, list.length, 'repeated service word');
    for (const word of list) assert.ok(!intents.has(word) && !terms.has(word), `«${word}» is a service word and a topic`);
  }
  assert.deepEqual(Object.keys(words.tasks.ru).sort(), Object.keys(words.tasks.en).sort());
});
