import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import vm from "node:vm";
import { readCatalogue } from "./new-site-catalogue.mjs";
import { attribute, elementsBy, openAddress, pageOf, readPages, siteRoot, textOf } from "./root-page.mjs";

// причина: каталог больше не лежит в скрипте index.html, его источник – реестр. Обе страницы
// собраны заранее, каждая на своём языке, поэтому словари подписей и функции переключения
// проверять негде: вместо них проверяются готовые страницы.
const [english, russian] = readPages();
const pages = [english, russian];
const { categories: CATEGORIES, lectures: LECTURES } = readCatalogue(siteRoot);
const cyrillic = /[Ѐ-ӿ]/;

test("every page script parses as valid JavaScript", t => {
  let scripts = 0;
  for (const page of pages) {
    const sources = page.scripts(page.live, true);
    assert.ok(sources.length >= 3, `${page.file}: ожидались скрипт до отрисовки, скрипт страницы и счётчик посещений, найдено ${sources.length}`);
    assert.equal(page.scripts().length, sources.length - 1, `${page.file}: счётчик посещений должен быть один, без него берут скрипты остальные проверки`);
    for (const source of sources) {
      assert.doesNotThrow(() => new vm.Script(source), `${page.file}: скрипт не разбирается`);
      scripts++;
    }
  }
  t.diagnostic(`скриптов ${scripts}`);
});

test("the requested route is the durable language source of truth", () => {
  for (const [page, path] of [[english, "/"], [russian, "/ru/"]]) {
    assert.equal(attribute(page.live.match(/<html\b[^>]*>/)[0], "lang"), page.lang, `${page.file}: язык документа`);
    // Слово владельца 27.12.2026: / – английская страница, /ru/ – русская; язык браузера её не меняет.
    for (const language of ["ru-RU", "ru", "en-US", "de-DE"]) {
      for (const address of [path, `${path}?q=sbom&utm_source=mail#about`]) {
        assert.deepEqual(openAddress(page, address, language), { address, moves: [], lang: page.lang }, `${page.file}: ${address}, браузер ${language}`);
      }
    }
    assert.doesNotMatch(page.html, /localStorage\.(?:getItem|setItem)\(["']lang["']/, "language storage must not override a durable route");
    // Обычный скрипт страницы никуда не уводит: переход по ?lang= делает только скрипт в head.
    const body = page.scripts(page.live.slice(page.live.indexOf("</head>"))).join("\n");
    assert.ok(body.length > 5000, `${page.file}: скрипт страницы не найден`);
    assert.doesNotMatch(body, /location\s*=[^=]|location\.(?:href\s*=[^=]|(?:replace|assign)\s*\()/, `${page.file}: скрипт страницы не должен менять страницу`);
  }
  // ?lang= must be able to force a language, and it must happen before <body>.
  assert.deepEqual(openAddress(english, "/?lang=ru").moves, ["/ru/"], "index.html: ?lang=ru не открывает русскую страницу");
  assert.deepEqual(openAddress(russian, "/ru/?lang=en").moves, ["/"], "ru/index.html: ?lang=en не открывает английскую страницу");
});

test("a visitor with a Russian browser gets one hidden line, not another page", () => {
  const line = english.byId("ruLine");
  assert.match(line, /^<div[^>]*\slang="ru"[^>]*\shidden>/, "строка должна быть скрыта, пока её не покажет скрипт");
  assert.equal(textOf(line), "Русская версия");
  assert.deepEqual([...line.matchAll(/<a\b[^>]*>/g)].map(match => attribute(match[0], "href")), ["/ru/"]);
  assert.match(english.scripts().join("\n"), /navigator\.language/, "строку показывает язык браузера");
  assert.ok(!russian.ids().includes("ruLine"), "на русской странице строки нет");
});

test("every catalogue section carries an English name", () => {
  assert.ok(CATEGORIES.length === 5);
  for (const category of CATEGORIES) {
    assert.ok(category.nameEn, `category ${category.id} has no nameEn`);
    assert.notEqual(category.nameEn, category.name, `category ${category.id} nameEn is untranslated`);
  }
  const headings = page => ["rbpo", "os", "reg", "offense", "edu"].map(id => textOf(page.byId(`cat-${id}`).match(/<h[34][^>]*>[\s\S]*?<\/h[34]>/)[0]));
  const en = headings(english), ru = headings(russian);
  en.forEach((name, i) => {
    assert.ok(name && !cyrillic.test(name), `English section heading: ${name}`);
    assert.match(ru[i], cyrillic, `Russian section heading: ${ru[i]}`);
  });
});

test("every lecture carries an English title, label and description", () => {
  assert.ok(LECTURES.length >= 34, `expected the full catalogue, got ${LECTURES.length}`);
  for (const lecture of LECTURES) {
    assert.ok(lecture.titleEn, `no titleEn for ${lecture.url}`);
    assert.ok(lecture.formatEn, `no formatEn for ${lecture.url}`);
    assert.ok(lecture.descriptionEn, `no descriptionEn for ${lecture.url}`);
    assert.ok(
      CATEGORIES.some(category => category.id === lecture.category),
      `lecture ${lecture.url} points at unknown category ${lecture.category}`,
    );
  }
});

test("English catalogue copy carries no untranslated Cyrillic", t => {
  let fields = 0;
  for (const category of CATEGORIES) {
    assert.doesNotMatch(category.nameEn, cyrillic, `category ${category.id} nameEn still has Cyrillic`);
  }
  // Все английские поля карточки, сколько бы их ни стало: списки и вложенные подписи тоже.
  const check = (value, label) => {
    if (typeof value === "string") { assert.doesNotMatch(value, cyrillic, `${label} still has Cyrillic: ${value}`); fields++; }
    else for (const [key, item] of Object.entries(value ?? {})) check(item, `${label}.${key}`);
  };
  for (const lecture of LECTURES) {
    for (const field of ["titleEn", "formatEn", "descriptionEn"]) assert.equal(typeof lecture[field], "string", `${lecture.url} ${field}`);
    for (const [field, value] of Object.entries(lecture)) if (field.endsWith("En")) check(value, `${lecture.url} ${field}`);
    check(lecture.queries.en, `${lecture.url} queries.en`);
    for (const place of lecture.tasks) if (place.step !== undefined) check(place.goalEn, `${lecture.url} ${place.id}.goalEn`);
  }
  assert.ok(fields > LECTURES.length * 4, `проверено только ${fields} значений`);
  t.diagnostic(`английских значений ${fields}`);
});

test("English copy uses the agreed rendering of Russian regulatory terms", () => {
  const english = LECTURES.map(lecture => `${lecture.titleEn} ${lecture.descriptionEn}`).join(" ");
  // причина: решение 31.12.2026, слова GOST в английском тексте нет: стандарт называется словами, номер остаётся.
  assert.match(english, /Russian national standard 56939-2024/);
  // Видимый текст и описания для поисковиков; адреса ссылок и ключевые слова поиска по сайту сюда не входят.
  const page = pages.find(item => item.lang === "en"), described = html => [...html.matchAll(/<title>([^<]*)|<meta\b[^>]*?\bcontent="([^"]*)"/g)].map(match => match[1] ?? match[2]).join(" ");
  const said = `${textOf(page.live)} ${described(page.html)}`;
  assert.ok(said.length > 10000, "видимый текст прочитан");
  assert.doesNotMatch(said, /\bGOST\b|\bRBPO\b/);
  assert.match(textOf(page.live.replace("56939-2024", "GOST R")), /\bGOST\b/);
  assert.match(described(page.html.replace(/(<meta name="description" content=")/, "$1GOST R ")), /\bGOST\b/);
  assert.match(english, /FSTEC/);
  assert.doesNotMatch(english, /ГОСТ|ФСТЭК/);
  // Аббревиатуры, непонятные без расшифровки, должны быть раскрыты хотя бы раз.
  assert.match(english, /critical information infrastructure \(CII\)/);
  assert.match(english, /Federal Service for Technical and Export Control/i);
});

/** Всё, что человек увидит или услышит на странице, кроме частей с пометкой lang другого языка. */
function spoken(page, otherLang) {
  let html = page.html.slice(page.html.indexOf("<body"));
  const foreign = new RegExp(`<([a-z][\\w-]*)\\b[^>]*\\slang="${otherLang}"[^>]*>[\\s\\S]*?</\\1>`, "g");
  html = html.replace(foreign, " ");
  const tags = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, " ").match(/<[a-z][^>]*>/g) ?? [];
  const labels = tags.flatMap(tag => ["aria-label", "alt", "title", "placeholder", "data-name", "data-hint"].map(name => [name, attribute(tag, name), tag])).filter(([, value]) => value);
  return { text: textOf(html), labels };
}

test("the English page speaks English", t => {
  const { text, labels } = spoken(english, "ru");
  assert.ok(text.length > 20000 && labels.length > 20, `прочитано знаков ${text.length}, подписей ${labels.length}`);
  assert.equal(text.match(/[^.]{0,40}[Ѐ-ӿ]+[^.]{0,40}/)?.[0], undefined, "русский текст на английской странице");
  // Ссылка на русскую версию называет язык сама собой, остальные подписи – английские.
  const russianLabels = labels.filter(([, value, tag]) => cyrillic.test(value) && !tag.includes('id="langLink"'));
  assert.deepEqual(russianLabels.map(([name, value]) => `${name}: ${value}`), []);
  // Подписи скрипта лежат в данных страницы, их язык тоже проверяется; по разметке скрипта их не видно.
  assert.doesNotMatch(JSON.stringify(english.json("texts")), cyrillic, "подписи скрипта на английской странице");
  t.diagnostic(`знаков текста ${text.length}, подписей ${labels.length}`);
});

test("both pages expose the same structure and the same script labels", () => {
  // Свои у каждой страницы только строка о русской версии и состав вопросов.
  const own = new Set(["ruLine", "askRu"]);
  const shared = page => page.ids().filter(id => !own.has(id) && !id.startsWith("faq-")).sort();
  assert.ok(shared(english).length > 40);
  assert.deepEqual(shared(english), shared(russian), "разделы и элементы управления страниц различаются");
  const shape = value => value === null || typeof value !== "object" ? typeof value : Array.isArray(value) ? "array" : Object.fromEntries(Object.keys(value).sort().map(key => [key, shape(value[key])]));
  const en = shape(english.json("texts")), ru = shape(russian.json("texts"));
  assert.ok(Object.keys(en).length > 10);
  assert.deepEqual(en, ru, "both pages must define the same script labels");
});

test("numbers and nouns agree on both pages", t => {
  const forms = { ru: { материал: n => n === 1, материала: n => n === 2, материалов: n => n === 5 }, en: { resource: n => n === 1, resources: n => n !== 1 } };
  const plural = n => n % 10 === 1 && n % 100 !== 11 ? 1 : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 2 : 5;
  assert.deepEqual([1, 3, 12, 21, 54, 111].map(plural), [1, 2, 5, 1, 2, 5]);
  let checked = 0;
  for (const page of pages) {
    // По разметке, а не по тексту: в подписи раздела сразу за числом стоит слово кнопки.
    const markup = page.html.slice(page.html.indexOf("<body")).replace(/<(script|style)\b[\s\S]*?<\/\1>/g, " ");
    for (const [phrase, number, noun] of markup.matchAll(/(\d+)(?:\s|&nbsp;)(материалов|материала|материал|resources|resource)(?![\p{L}])/gu)) {
      const n = Number(number);
      assert.ok(forms[page.lang][noun]?.(page.lang === "ru" ? plural(n) : n), `${page.file}: «${phrase}»`);
      checked++;
    }
  }
  assert.ok(checked >= 30, `проверено только ${checked} сочетаний`);
  t.diagnostic(`сочетаний ${checked}`);
});

const MONTHS = {
  ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
/** Что страница говорит о ГОСТ Р 56939-2024 и академическом часе: даты, число процессов, минуты. Дата бывает цифрами и с названием месяца. */
function standardFacts(page) {
  const answer = textOf(page.byId("faq-gost")), months = MONTHS[page.lang], unique = values => [...new Set(values)].sort();
  const numbers = (text, pattern) => unique([...text.matchAll(pattern)].map(match => Number(match[1])));
  const iso = (year, month, day) => [year, String(month).padStart(2, "0"), day.padStart(2, "0")].join("-");
  return {
    dates: unique([
      ...[...answer.matchAll(/(\d{1,2})\.(\d{2})\.(\d{4})/g)].map(([, day, month, year]) => iso(year, month, day)),
      ...[...answer.matchAll(/(\p{L}+) (\d{1,2}), (\d{4})/gu)].filter(([, month]) => months.includes(month)).map(([, month, day, year]) => iso(year, months.indexOf(month) + 1, day)),
      ...[...answer.matchAll(/(\d{1,2}) (\p{L}+) (\d{4})/gu)].filter(([, , month]) => months.includes(month)).map(([, day, month, year]) => iso(year, months.indexOf(month) + 1, day)),
    ]),
    processes: numbers(answer, /(\d+) (?:процесс|process)/g),
    minutes: numbers(textOf(page.byId("lectures")), /1 (?:ак\. ч|academic hour) = (\d+) (?:минут|minutes)/g),
  };
}

/** Дата введения в действие и 25 процессов – по самому стандарту, академический час на сайте – 45 минут. Обе страницы называют одни и те же числа. */
function standardProblems(pair) {
  const facts = pair.map(standardFacts), expected = { dates: "2024-12-20", processes: 25, minutes: 45 };
  return Object.entries(expected).flatMap(([name, value]) => [
    ...pair.flatMap(({ file }, n) => (facts[n][name].includes(value) ? [] : [`${file}, ${name}: нет ${value}, есть ${facts[n][name].join(", ") || "пусто"}`])),
    ...(facts[0][name].join() === facts[1][name].join() ? [] : [`${name}: на двух страницах разное`]),
  ]);
}

test("both pages give the same start date of the standard, number of processes and academic hour", t => {
  assert.deepEqual(standardProblems(pages), []);
  // Ошибка вносится в число на его месте, какими бы словами оно ни было окружено.
  const inAnswer = change => page => { const answer = page.byId("faq-gost"); return page.live.replace(answer, () => change(answer)); };
  const DATE = /(?:\d{1,2}(?:\.\d{2}\.| \p{L}+ )|\p{L}+ \d{1,2}, )\d{4}/u, HOUR = /(1 (?:ак\. ч|academic hour) = )\d+/;
  const planted = [
    ["другой месяц цифрами", /dates: нет 2024-12-20, есть 2024-10-24/, inAnswer(answer => answer.replace(DATE, "24.10.2024"))],
    ["другой месяц словом", /dates: нет 2024-12-20, есть 2024-11-20/, page => inAnswer(answer => answer.replace(DATE, `20 ${MONTHS[page.lang][10]} 2024`))(page)],
    ["даты нет", /dates: нет 2024-12-20, есть пусто/, inAnswer(answer => answer.replace(DATE, ""))],
    ["вторая дата только на одной странице", /^dates: на двух страницах разное$/, inAnswer(answer => answer.replace(DATE, "$&, 24.10.2024"))],
    ["другое число процессов", /processes: нет 25, есть 24/, inAnswer(answer => answer.replace(/\d+(?= (?:процесс|process))/, "24"))],
    ["число процессов не названо", /processes: нет 25, есть пусто/, inAnswer(answer => answer.replace(/\d+(?= (?:процесс|process))/, ""))],
    ["другой академический час", /minutes: нет 45, есть 40/, page => page.live.replace(HOUR, "$140")],
  ];
  for (const [name, words, spoil] of planted) for (const [n, page] of pages.entries()) {
    const html = spoil(page), spoiled = pageOf(html, page.lang);
    assert.notEqual(html, page.live, `${page.file}: ошибка «${name}» не внеслась`);
    assert.match(standardProblems(pages.map((other, k) => (k === n ? spoiled : other))).join("; "), words, `${page.file}: не замечено – ${name}`);
  }
  // Та же дата, записанная иначе, ошибкой не считается.
  for (const page of pages) for (const same of ["20.12.2024", `20 ${MONTHS[page.lang][11]} 2024`]) {
    const spoiled = pageOf(inAnswer(answer => answer.replace(DATE, same))(page), page.lang);
    assert.deepEqual(standardProblems(pages.map(other => (other === page ? spoiled : other))), [], `${page.file}: ${same}`);
  }
  t.diagnostic(`внесённых ошибок ${planted.length * pages.length}`);
});

test("head declares both languages for search engines", () => {
  for (const [page, own, locale, other] of [[english, "https://pikov.expert/", "en_US", "ru_RU"], [russian, "https://pikov.expert/ru/", "ru_RU", "en_US"]]) {
    const only = (pattern, expected) => assert.deepEqual([...page.head().matchAll(pattern)].map(match => match[1]), expected, `${page.file}: ${pattern}`);
    assert.match(page.live, new RegExp(`<html lang="${page.lang}"[ >]`));
    only(/<link rel="alternate" hreflang="en" href="([^"]*)">/g, ["https://pikov.expert/"]);
    only(/<link rel="alternate" hreflang="ru" href="([^"]*)">/g, ["https://pikov.expert/ru/"]);
    only(/<link rel="alternate" hreflang="x-default" href="([^"]*)">/g, ["https://pikov.expert/"]);
    // Канонический адрес – только путь: рекламные метки в него не попадают, скрипт его не меняет.
    only(/<link rel="canonical" href="([^"]*)">/g, [own]);
    only(/property="og:url" content="([^"]*)"/g, [own]);
    only(/property="og:locale" content="([^"]*)"/g, [locale]);
    only(/property="og:locale:alternate" content="([^"]*)"/g, [other]);
    assert.doesNotMatch(page.scripts().join("\n"), /rel=\\?"?canonical|og:url/, `${page.file}: скрипт не должен менять канонический адрес`);
  }
});

test("both pages lead to the English webinar series, and every card names its language", () => {
  assert.match(textOf(english.live.match(/<p class="what">[\s\S]*?<\/p>/)[0]), /Most are in Russian/, "первый экран должен называть язык материалов");
  // причина: слово владельца 31.12.2026 – на серию вебинаров и на первый вебинар надо попадать с главной на обоих языках.
  // Русская страница ведёт к описанию серии на русском.
  for (const [page, series, words] of [[english, "https://56939-lections.pikov.expert/", /Webinar series[^]*First webinar/], [russian, "https://56939-lections.pikov.expert/ru/", /Серия вебинаров[^]*Первый вебинар/]]) {
    const available = page.byId("english");
    assert.match(textOf(available), words, page.file);
    assert.deepEqual([...available.matchAll(/<a class="btn[^"]*" href="([^"]+)"/g)].map(match => match[1]), [series, "https://56939-lections.pikov.expert/EP01/", "https://fuzz-kit.pikov.expert/", "https://neural-network-digit-recognition.pikov.expert/"], page.file);
  }
  const deck = readFileSync(resolve(siteRoot, "56939-lections/EP01/index.html"), "utf8");
  assert.match(deck, /<html lang="en">/, "лекция по ссылке должна быть на английском");
  assert.deepEqual([...english.live.matchAll(/<a href="([^"]+)">Video lecture in English<\/a>/g)].map(match => match[1]), ["https://56939-lections.pikov.expert/EP01/"], "ссылка в ответе о стандарте");
  assert.match(english.byId("contacts"), /href="mailto:vitaly@pikov\.expert"/);
  // Язык каждого материала назван в его карточке и совпадает с реестром.
  const languages = new Map(LECTURES.map(item => [item.url, item.languages ?? ["ru"]]));
  let inEnglish = 0;
  for (const card of english.cards()) {
    // причина: появились материалы только на английском.
    const known = languages.get(card.url), own = known.length > 1 ? "in English and Russian" : known[0] === "en" ? "in English" : "in Russian";
    assert.equal(card.meta.match(/\bin (?:English and Russian|English|Russian)\b/)?.[0], own, `${card.url}: язык в подписи «${card.meta}» не совпал с реестром`);
    inEnglish += known.includes("en");
  }
  assert.ok(inEnglish >= 3, "в реестре должны быть материалы на английском");
});

test("the language switch is visible in every theme state", () => {
  for (const page of pages) {
    const link = elementsBy(page.live, '<a class="[^"]*" id="langLink"');
    assert.equal(link.length, 1, `${page.file}: ссылка на другой язык`);
    assert.equal(attribute(link[0], "href"), page.lang === "en" ? "/ru/" : "/");
    assert.equal(attribute(link[0], "hreflang"), page.lang === "en" ? "ru" : "en");
    const style = page.live.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = style.match(/\.hbtn\s*\{([^}]*)\}/)?.[1] ?? "";
    const tokens = [...new Set([...rule.matchAll(/(?:background|color|border)[^:;]*:[^;]*?var\((--[\w-]+)\)/g)].map(match => match[1]))];
    assert.ok(tokens.length >= 3, `${page.file}: рамка, фон и текст переключателя заданы токенами, найдено ${tokens.join(", ")}`);
    // Светлая палитра, тёмная по кнопке и тёмная по настройке системы: пропуск любой
    // из трёх делал бы переключатель невидимым в одном из состояний.
    const dark = style.indexOf('@media (prefers-color-scheme: dark)');
    const blocks = [["светлая", ":root{"], ["тёмная по кнопке", ':root[data-theme="dark"]{'], ["тёмная системы", ':root:not([data-theme="light"]){']].map(([name, opening]) => {
      const start = style.replace(/\s*\{/g, "{").indexOf(opening);
      assert.ok(start >= 0, `${page.file}: нет палитры «${name}»`);
      return [name, style.replace(/\s*\{/g, "{").slice(start).match(/\{([^}]*)\}/)[1]];
    });
    assert.ok(dark > 0, `${page.file}: нет палитры для тёмной темы системы`);
    const values = tokens.map(token => blocks.map(([name, block]) => {
      const found = [...block.matchAll(new RegExp(`(?:^|[;\\s])${token}\\s*:\\s*([^;]+)`, "g"))].map(match => match[1].trim());
      assert.equal(found.length, 1, `${page.file}: ${token} не задан в палитре «${name}»`);
      return found[0];
    }));
    for (const [i, [light, manual, system]] of values.entries()) {
      assert.equal(manual, system, `${page.file}: ${tokens[i]} различается в двух тёмных палитрах`);
      assert.notEqual(light, manual, `${page.file}: ${tokens[i]} одинаков в светлой и тёмной теме`);
    }
  }
});

test("the page of one language carries no parts of the other", () => {
  for (const page of pages) assert.doesNotMatch(page.html, /\sdata-(?:l|lang|i18n-aria)=/, `${page.file}: осталась разметка парами языков`);
  assert.ok(readFileSync(resolve(siteRoot, "_PROJECT/home/about.html"), "utf8").includes('data-l="en"'), "источник хранит пары языков");
});

test("the search inside each page answers a question in either language with the same materials", t => {
  // Равенства запросов на двух языках, которых нет в test-home-search.mjs. Движок и данные
  // берутся из готовой страницы: проверяется то, что получит читатель.
  // причина: 31.12.2026 в каталог добавлен учебный день fuzz-kit на английском, модель пишет в нём обёртки.
  // причина: 01.01.2027 добавлена программа Pikov LiveSTT, речь распознают локальные модели.
  const ai = ["fuzz-kit", "isprasopen-2026-day-01", "isprasopen-2026-day-02", "kamaz-ai", "local-triage", "neural-network-digit-recognition", "pikov-live-stt", "rubin"];
  const astra = ["astra-hardening", "astra-intro", "astralinux01", "astralinux02", "komrad"];
  const pentest = ["new-courses/#pentest01", "new-courses/pentest-02.html", "pentest"];
  const exact = [
    [["ИИ", "ии", "AI", "ai", "нейросеть", "нейр", "нейросетей", "нейросетям", "LLM", "искусственный интеллект", "artificial intelligence"], ai],
    [["Рубин", "rubin"], ["rubin"]], [["астра", "Astra Linux"], astra], [["пентест", "Pentesting", "тестирование на проникновение"], pentest],
  ];
  // Пары, у которых важен один и тот же ответ, а его длина может меняться с каталогом.
  const equal = [["РБПО", "Secure development"], ["ГОСТ Р 56939", "GOST R 56939"], ["Astra Linux", "astra"], ["ФСТЭК России", "FSTEC of Russia"], ["SBOM и SCA", "SBOM and SCA"], ["КИИ", "CII"], ["МАИ", "MAI"]];
  let queries = 0;
  for (const page of pages) {
    const source = page.scripts().find(code => code.includes("function createHomeSearch"));
    assert.ok(source, `${page.file}: поиск не встроен в страницу`);
    const context = vm.createContext({});
    vm.runInContext(source, context, { timeout: 2000 });
    const finder = context.createHomeSearch(page.json("materials"), page.json("searchWords"), page.lang);
    const short = url => url.replace("https://", "").replace(".pikov.expert", "").replace(/\/$/, "");
    const found = query => Array.from(finder.search(query, "").list, item => short(item.url)).sort();
    for (const [asked, want] of exact) for (const query of asked) { assert.deepEqual(found(query), want, `${page.file}: «${query}»`); queries++; }
    for (const [ru, en] of equal) { assert.ok(found(ru).length > 0, `${page.file}: «${ru}» ничего не находит`); assert.deepEqual(found(en), found(ru), `${page.file}: «${en}» и «${ru}»`); queries += 2; }
    for (const query of ["reverse", "реверс"]) { assert.ok(found(query).includes("reverse"), `${page.file}: «${query}»`); queries++; }
    assert.ok(found("courses").length > 0, `${page.file}: «courses» ничего не находит`);
    // Каждая фраза указателя приводит все свои материалы, не только первый.
    for (const key of page.json("searchWords").keys) for (const phrase of key.q) { const list = found(phrase); for (const slug of key.to) assert.ok(list.includes(slug), `${page.file}: «${phrase}» не находит ${slug}`); queries++; }
  }
  assert.ok(queries > 400, `проверено только ${queries} запросов`);
  t.diagnostic(`запросов ${queries}`);
});
