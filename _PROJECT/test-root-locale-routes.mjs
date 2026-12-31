import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { CONTENT_COMMANDS, requiredChecksProblems } from "./ci-checks.mjs";
import { readCatalogue } from "./new-site-catalogue.mjs";
import { attribute, elementsBy, liveMarkup, openAddress, pageOf, readPages, textOf, typography } from "./root-page.mjs";

const projectDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(projectDir, "..");
const [englishPage, russianPage] = readPages(rootDir);
const pages = [englishPage, russianPage];
const cyrillic = /[Ѐ-ӿ]/;

test("only the tags that a browser applies are the markup of a page", t => {
  const tag = '<meta name="x" content="1">';
  // Как эти образцы читает браузер со включёнными сценариями: первые тег применяют, вторые – нет.
  const applied = [
    tag, `<!-- a -->${tag}`, `<!-->${tag}<!-- -->`, `<!--->${tag}<!-- -->`, `<!-- a --!>${tag}<!-- -->`, `<script>"<!--"</script>${tag}<!-- -->`, `<title>a</TITLE >${tag}`, `<title-bar>${tag}</title-bar>`,
    `<template></template>${tag}`, `<TEMPLATE></TEMPLATE>${tag}`, `<template-bar>${tag}</template>`, `<template><template></template></template>${tag}`, `<script>"<template>"</script>${tag}`, `<noscript></noscript>${tag}`, `<p title="<!--">${tag}`, `<p title='<template>'>${tag}`, `<p title=it's>${tag}<p title=it's>`,
  ];
  const ignored = [
    `<!-- ${tag} -->`, `<!-- > ${tag}`, `<!-- a -- > ${tag} -->`, `<!${tag}`, `<?${tag}`, `<template>${tag}</template>`, `<template><template></template>${tag}</template>`, `<TEMPLATE id="a"><template>a</template>${tag}</TEMPLATE >`, `<template>${tag}`,
    `<template><script>"</template>"</script>${tag}</template>`, ...["script", "style", "title", "textarea", "iframe", "xmp", "noembed", "noframes", "noscript"].flatMap(name => [`<${name}>${tag}</${name}>`, `<${name.toUpperCase()} id="a>b">${tag}</${name} >`, `<${name}>${tag}`]),
    `<p title='${tag}'>`, `<p title = '> ${tag}'>`, `<textarea title='${tag}'></textarea>`,
  ];
  const count = html => liveMarkup(html).split("<meta").length - 1;
  for (const html of applied) assert.equal(count(html), 1, html);
  for (const html of ignored) assert.equal(count(html), 0, html);
  // Повторный разбор действующей разметки обеих главных ничего не меняет, а код из неё читается таким же, как в файле.
  for (const { file, html, live, scripts } of pages) {
    assert.equal(liveMarkup(live), live, file);
    for (const code of scripts(live, true)) assert.ok(html.includes(code), `${file}: код изменился: ${code.slice(0, 60)}`);
  }
  // Угловые скобки в кавычках не мешают найти тег и прочитать его целиком, а в данных остаются как были.
  assert.deepEqual(elementsBy(liveMarkup(`<p title="a < b > c" id="y">text</p>`), '<p\\b[^>]* id="y"').map(p => attribute(p, "title")), ["a < b > c"]);
  assert.deepEqual(pageOf('<script type="application/json" id="y">["a < b > c"]</script>', "en").json("y"), ["a < b > c"]);
  // Знак, которым разбор помечает текст, может стоять и на самой странице.
  assert.deepEqual(pageOf('<script type="application/json" id="y">["a \uE000 b < c"]</script>', "en").json("y"), ["a \uE000 b < c"]);
  // И сразу после «<» тоже: в данных и в скрипте остаётся ровно то, что было в файле.
  for (const text of ["< \uE000", "<\uE000", "<\uE000<\uE001", "\uE000<"]) {
    const page = pageOf(`<script type="application/json" id="y">["${text}"]</script><script>"${text}"</script>`, "en");
    assert.deepEqual([page.json("y"), page.scripts()], [[text], [`"${text}"`]], JSON.stringify(text));
  }
  // Сценарий находит заготовку по id, поэтому сам элемент остаётся, а содержимого в действующей разметке нет.
  for (const inside of [tag, `<template id="z">${tag}</template>`]) assert.equal(liveMarkup(`<template id="y">${inside}</template><p>a</p>`), '<template id="y"></template><p>a</p>');
  t.diagnostic(`образцов ${applied.length + ignored.length}`);
});

test("attributes and script types are read the way a browser reads them", () => {
  // Настоящее значение стоит после чужого, внутри которого записано похожее. [тег, что читает браузер]
  for (const [tag, want] of [
    [`<a href="/x">`, "/x"], [`<a href='/x'>`, "/x"], [`<a href=/x>`, "/x"], [`<a HREF = "/x">`, "/x"], [`<a class="b"href="/x">`, "/x"], [`<br/href="/x"/>`, "/x"], [`<a hidden href="/x">`, "/x"], [`<a href="/x" href="/y">`, "/x"], [`<a href="a&amp;b">`, "a&b"], [`<a href>`, ""], [`<a href="">`, ""],
    [`<a data-note=' href="/old"' href="/x">`, "/x"], [`<a title=" href='/old'" href='/x'>`, "/x"], [`<a data-a=" href=/old " href=/x>`, "/x"],
    [`<a data-note=' href="/old"'>`, null], [`<a data-href="/old">`, null], [`<a>text href="/old"</a>`, null], [`<a></a><a href="/old">`, null], [`<ahref="/old">`, null],
  ]) assert.equal(attribute(tag, "href"), want, tag);
  const marks = pageOf(`<p title=' id="a"' id="b">one</p><p data-a=' id="b"' id='a'>two</p><p id="c">three</p>`, "en");
  assert.deepEqual([marks.ids(), marks.byId("b"), marks.byId("c")], [["b", "a", "c"], `<p title=' id="a"' id="b">one</p>`, '<p id="c">three</p>']);
  const runs = opening => pageOf(`${opening}run()</script>`, "en").scripts().length === 1;
  for (const type of ["", " type", ` type=""`, ` type="text/javascript"`, ` type='text/javascript'`, " type=text/javascript", ` type="application/javascript"`, ` type="module"`, ` TYPE="Text/JavaScript"`, ` data-note=' type="text/plain"'`]) assert.ok(runs(`<script${type}>`), `выполняется: ${type}`);
  for (const type of [` type="text/plain"`, ` type='application/json'`, " type=application/ld+json", ` type="text/template"`, ` type="javascript"`, ` data-note=' type="module"' type="text/plain"`]) assert.ok(!runs(`<script${type}>`), `не выполняется: ${type}`);
});

test("English and Russian routes have static self-canonical metadata", () => {
  const [english, russian] = pages.map(page => page.live);

  // причина: страница собрана на одном языке, пометка data-lang для переключения не нужна.
  assert.match(english, /<html lang="en">/);
  assert.match(english, /<link rel="canonical" href="https:\/\/pikov\.expert\/">/);
  assert.match(english, /hreflang="ru" href="https:\/\/pikov\.expert\/ru\/">/);
  assert.match(english, /property="og:url" content="https:\/\/pikov\.expert\/">/);
  assert.match(english, /property="og:locale" content="en_US"/);

  assert.match(russian, /<html lang="ru">/);
  assert.match(russian, /<link rel="canonical" href="https:\/\/pikov\.expert\/ru\/">/);
  assert.match(russian, /hreflang="ru" href="https:\/\/pikov\.expert\/ru\/">/);
  assert.match(russian, /property="og:url" content="https:\/\/pikov\.expert\/ru\/">/);
  assert.match(russian, /property="og:locale" content="ru_RU"/);
});

test("the current homepage offers a localized parallel version in the footer", () => {
  // причина: полоса со ссылкой над шапкой снята, ссылка осталась внизу страницы (решение 27.12.2026).
  for (const [page, href, text] of [[englishPage, "/new/", "New version of the site"], [russianPage, "/new/ru/", "Новая версия сайта"]]) {
    const links = elementsBy(page.live, '<a\\b[^>]*\\shref="(?:https://pikov\\.expert)?/new/[^"]*"');
    assert.deepEqual(links.map(link => [attribute(link, "href"), textOf(link)]), [[href, text]], `${page.file}: ссылка на другую версию`);
    assert.ok(page.live.indexOf(links[0]) > page.live.indexOf("<footer"), `${page.file}: ссылка на другую версию должна стоять в подвале`);
    assert.doesNotMatch(page.html, /http-equiv="refresh"/i, "the current homepage must not automatically redirect");
  }
  const htaccess = readFileSync(resolve(rootDir, ".htaccess"), "utf8");
  assert.doesNotMatch(htaccess, /RewriteRule[^\r\n]*\/new\//, "the current homepage remains the default");
});

test("static profile JSON-LD follows each document language", () => {
  const node = (page, type) => page.json("ld-profile")["@graph"].find(item => item["@type"] === type);
  const enPerson = node(englishPage, "Person"), ruPerson = node(russianPage, "Person");
  const enSite = node(englishPage, "WebSite"), ruSite = node(russianPage, "WebSite");

  assert.equal(enPerson.name, "Vitaliy Pikov");
  assert.doesNotMatch(enPerson.jobTitle, cyrillic);
  assert.ok(enPerson.knowsAbout.every(value => !cyrillic.test(value)));
  assert.doesNotMatch(enSite.description, cyrillic);

  assert.equal(ruPerson.name, "Пиков Виталий Александрович");
  assert.match(ruPerson.jobTitle, cyrillic);
  assert.ok(ruPerson.knowsAbout.some(value => cyrillic.test(value)));
  assert.match(ruSite.description, cyrillic);
});

test("the material list for search engines matches the cards on the page", t => {
  // причина: список теперь собирается заранее, поэтому его содержание проверяется прямо в разметке.
  const byUrl = new Map(readCatalogue(rootDir).lectures.map(item => [item.url, item]));
  let items = 0;
  for (const page of pages) {
    const list = page.json("ld-lectures"), cards = page.cards();
    assert.equal(list["@type"], "ItemList");
    assert.ok(list["@id"] && list.name, `${page.file}: у списка нет @id или названия`);
    assert.equal(cyrillic.test(list.name), page.lang === "ru", `${page.file}: язык названия «${list.name}»`);
    assert.equal(list.inLanguage, page.lang);
    assert.equal(list.numberOfItems, cards.length, `${page.file}: numberOfItems не равно числу карточек`);
    assert.deepEqual(list.itemListElement.map(item => item.position), cards.map((_, index) => index + 1), `${page.file}: номера списка`);
    const entries = list.itemListElement.map(item => item.item ?? item);
    assert.deepEqual(entries.map(item => item.url), cards.map(card => card.url), `${page.file}: адреса списка и их порядок на странице`);
    const titles = new Map(cards.map(card => [card.url, card.title]));
    for (const item of entries) {
      const place = `${page.file}: ${item.url}`;
      assert.equal(item.name, titles.get(item.url), `${place}: название`);
      assert.ok(item["@type"] && item["@type"] !== "ListItem", `${place}: тип записи`);
      // Разметка Course – только у курсов.
      assert.equal([item["@type"]].flat().includes("Course"), byUrl.get(item.url).kind === "course", `${place}: тип ${item["@type"]}`);
      // Полное описание материала, как раньше в списке для просмотра без скрипта.
      const full = byUrl.get(item.url)[page.lang === "en" ? "descriptionEn" : "description"];
      assert.equal(typography(item.description), typography(full), `${place}: описание`);
      assert.deepEqual([item.inLanguage].flat(), byUrl.get(item.url).languages ?? ["ru"], `${place}: язык материала`);
      assert.deepEqual(item.provider, { "@type": "Person", name: page.lang === "en" ? "Vitaliy Pikov" : "Пиков Виталий Александрович", url: "https://pikov.expert/" }, `${place}: автор`);
      items++;
    }
  }
  assert.ok(items > 100);
  t.diagnostic(`записей ${items}`);
});

test("accessible names follow the language of the page", t => {
  // причина: словаря подписей с переключением нет, у каждой страницы свои готовые подписи.
  let labels = 0;
  for (const page of pages) {
    const local = (value, label) => {
      assert.ok(value, `${page.file}: нет подписи: ${label}`);
      assert.equal(cyrillic.test(value), page.lang === "ru", `${page.file}: ${label} не на языке страницы: ${value}`);
      labels++;
    };
    const opening = html => html.slice(0, html.indexOf(">") + 1);
    local(attribute(opening(page.byId("nav")), "aria-label"), "меню");
    local(attribute(opening(page.byId("themeBtn")), "aria-label"), "кнопка темы");
    local(textOf(elementsBy(page.live, '<label [^>]*for="q"')[0]), "поле поиска");
    local(textOf(elementsBy(page.live, '<a class="skip"')[0]), "переход к содержанию");
    const about = page.byId("about");
    for (const [name, pattern] of [["направления", '<ul class="profile-chips"'], ["стандарты", '<ul class="standards-list"']]) local(attribute(opening(elementsBy(about, pattern)[0]), "aria-label"), name);
    const independent = elementsBy(about, '<[a-z]+\\b[^>]*\\saria-label="[^"]*"').map(html => attribute(opening(html), "aria-label")).filter(value => /project|проект/i.test(value));
    assert.equal(independent.length, 1, `${page.file}: подпись о статусе проекта`);
    local(independent[0], "статус проекта");
    for (const image of page.html.match(/<img\b[^>]*>/g)) local(attribute(image, "alt"), "фото");
    // Все прежние подписи со сменой языка: ни одной без перевода.
    for (const tag of page.html.slice(page.html.indexOf("<body")).match(/<[a-z][^>]*\saria-label="[^"]*"[^>]*>/g)) if (!tag.includes('id="langLink"') && !tag.includes("lang=")) local(attribute(tag, "aria-label"), "aria-label");
  }
  const language = page => attribute(elementsBy(page.live, '<a class="[^"]*" id="langLink"')[0], "aria-label");
  assert.match(language(englishPage), /switch to Russian/i);
  assert.match(language(russianPage), /перейти на английскую версию/i);
  assert.ok(labels > 16, `проверено только ${labels} подписей`);
  t.diagnostic(`подписей ${labels}`);
});

test("legacy ?lang= normalizes to a durable path without losing query or hash", t => {
  // причина: язык больше не переключается на месте, ссылка ведёт на другую страницу. Требование
  // то же: итоговый адрес без lang, остальные параметры и якорь целы.
  const cases = [
    [englishPage, "/?lang=ru", "/ru/"],
    [englishPage, "/?lang=ru&utm_source=t#about", "/ru/?utm_source=t#about"],
    [englishPage, "/?utm_source=t&lang=ru&q=%D0%BA%D0%B8%D0%B8#cat-os", "/ru/?utm_source=t&q=%D0%BA%D0%B8%D0%B8#cat-os"],
    [englishPage, "/?lang=en&kind=course#lectures", "/?kind=course#lectures"],
    [russianPage, "/ru/?lang=en&q=sbom#contacts", "/?q=sbom#contacts"],
    [russianPage, "/ru/?lang=ru&kind=practice", "/ru/?kind=practice"],
  ];
  for (const [page, address, expected] of cases) assert.equal(openAddress(page, address).address, expected, `${page.file}: ${address}`);
  // Похожие параметры языком не считаются и остаются на месте.
  for (const address of ["/?slang=ru", "/?lang=rus", "/?q=lang%3Dru", "/#lang=ru"]) assert.deepEqual(openAddress(englishPage, address, "ru-RU"), { address, moves: [], lang: "en" }, address);
  t.diagnostic(`адресов ${cases.length + 4}`);
});

test("an old link to the other language counts one visit, on the page it opens", t => {
  // Браузер может дойти до счётчика и после location.replace, поэтому скрипты из head здесь выполняются до конца.
  // [страница, адрес, сколько переходов, сколько посещений она посчитала сама]
  const cases = [
    [englishPage, "/", 0, 1], [englishPage, "/?utm_source=mail", 0, 1], [englishPage, "/?lang=en&utm_source=mail", 0, 1], [englishPage, "/?lang=ru&utm_source=mail", 1, 0],
    [russianPage, "/ru/", 0, 1], [russianPage, "/ru/?lang=ru#about", 0, 1], [russianPage, "/ru/?lang=en#about", 1, 0],
  ];
  const count = (page, address) => { const { moves, visits } = openAddress(page, address, "en-US", { counter: true }); return [moves.length, visits.length]; };
  for (const [page, address, moves, visits] of cases) assert.deepEqual(count(page, address), [moves, visits], `${page.file}: ${address}`);
  // Без заглушки счётчика посещение посчитали бы обе страницы: и прежняя, и открывшаяся.
  for (const page of pages) {
    const html = page.html.replace("window.ym = function(){};", "");
    assert.notEqual(html, page.html, `${page.file}: заглушки счётчика нет`);
    assert.deepEqual(count(pageOf(html, page.lang, page.file), page.lang === "ru" ? "/ru/?lang=en" : "/?lang=ru"), [1, 1], `${page.file}: лишнее посещение не замечено`);
  }
  t.diagnostic(`адресов ${cases.length}, внесённых ошибок ${pages.length}`);
});

test("addresses saved by readers still open the same place", t => {
  const anchors = ["sections", "lectures", "learning-paths", "about", "contacts", "cat-rbpo", "cat-os", "cat-reg", "cat-offense", "cat-edu"];
  for (const page of pages) {
    for (const id of anchors) assert.match(page.byId(id), /^<(?:section|div|details)\b/, `${page.file}: #${id}`);
    const script = page.scripts(page.live.slice(page.live.indexOf("</head>"))).join("\n");
    // Чтение ?q= и ?kind= выполняет скрипт страницы; саму выдачу открывает qa-root-locale-routes.mjs.
    for (const name of ["q", "kind"]) assert.match(script, new RegExp(`\\.get\\("${name}"\\)`), `${page.file}: параметр ${name}`);
  }
  t.diagnostic(`якорей ${anchors.length} на каждой странице`);
});

test("legacy query and sitemap generation point to the Russian route", () => {
  const control = readFileSync(resolve(projectDir, "update-site-control-files.ps1"), "utf8");
  const htaccess = readFileSync(resolve(rootDir, ".htaccess"), "utf8");
  const sitemap = readFileSync(resolve(rootDir, "sitemap.xml"), "utf8");
  assert.match(control, /https:\/\/pikov\.expert\/ru\//);
  assert.match(control, /QUERY_STRING/);
  assert.match(
    control,
    /RewriteRule \^\$ https:\/\/pikov\.expert\/ru\/\? \[R=302,L\]/,
    "the control-file generator must preserve the explicit HTTPS legacy redirect",
  );
  assert.match(htaccess, /QUERY_STRING/);
  assert.match(htaccess, /\/ru\//);
  assert.match(
    htaccess,
    /RewriteRule \^\$ https:\/\/pikov\.expert\/ru\/\? \[R=302,L\]/,
    "the server-side legacy redirect must preserve HTTPS, 302 status, and query removal",
  );
  assert.match(sitemap, /<loc>https:\/\/pikov\.expert\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/pikov\.expert\/ru\/<\/loc>/);
});

test("both homepages and the course map are generated and checked in CI", () => {
  // причина: главную собирает home/build.py из реестра, за build-root-locales.mjs осталась карта курсов.
  const workflow = readFileSync(resolve(rootDir, ".github", "workflows", "site-checks.yml"), "utf8").split(/\r?\n/).map(line => line.trim());
  const home = readFileSync(resolve(projectDir, "home", "build.py"), "utf8");
  assert.match(home, /--check/);
  assert.match(home, /["']index\.html["']/);
  assert.match(home, /["']ru\/index\.html["']|["']ru["']\s*\/\s*["']index\.html["']/);
  assert.ok(workflow.includes("python -X utf8 .\\_PROJECT\\home\\build.py --check"), "CI must rebuild both homepages");
  const generatorPath = resolve(projectDir, "build-root-locales.mjs");
  assert.ok(existsSync(generatorPath), "missing _PROJECT/build-root-locales.mjs");
  const generator = readFileSync(generatorPath, "utf8");
  assert.match(generator, /--check/);
  assert.match(generator, /--write/);
  assert.match(generator, /path\.join\(rootDir, "ru", "course-map\.html"\)/);
  assert.ok(workflow.includes("node .\\_PROJECT\\build-root-locales.mjs --check"), "CI must reject a stale Russian course map");
});

test("CI runs the check that guards every other required command", () => {
  // Перечень обязательных команд сторожит test-release-workflow-order.mjs, а его собственный вызов – этот тест.
  const workflow = readFileSync(resolve(rootDir, ".github", "workflows", "site-checks.yml"), "utf8").replaceAll("\r\n", "\n");
  const command = "node --test .\\_PROJECT\\test-release-workflow-order.mjs";
  assert.ok(CONTENT_COMMANDS.includes(command), command);
  assert.deepEqual(requiredChecksProblems(workflow), []);
  const alone = ["", `# ${command}`, `Write-Host "${command}"`, `if ($false) { ${command} }`].map(change => [command, change]);
  // Ветвь или блок вокруг вызова и его соседей отключает его так же, как вокруг него одного: сколько строк захвачено до него и после.
  const lines = workflow.split("\n"), at = lines.indexOf(`          ${command}`);
  const groups = [[0, 0], [1, 0], [0, 1], [1, 1], [5, 5]].map(([before, after]) => lines.slice(at - before, at + after + 1).join("\n"));
  // причина: пустой catch ниже – образец проглоченной ошибки, который тест обязан заметить.
  const wrapped = groups.flatMap(group => [["if ($false) {", "}"], ["try {", "} catch { }"]].map(([open, close]) => [group, `          ${open}\n${group}\n          ${close}`]));
  for (const [from, to] of [...alone, ...wrapped]) {
    assert.equal(workflow.split(from).length, 2, from);
    const found = requiredChecksProblems(workflow.replace(from, () => to));
    assert.ok(found.length > 0 && found.every(problem => problem.startsWith("Run content regression tests: ")), `${found.join("; ") || "не замечено"}: ${to || "вызов удалён"}`);
  }
  assert.equal(alone.length + wrapped.length, 14);
});

test("the smoke boundary permits only the generated Russian locale entry point", () => {
  const smoke = readFileSync(resolve(projectDir, "smoke-check.ps1"), "utf8");
  assert.match(smoke, /\$rootLocaleDirs\s*=\s*@\(['"]ru['"]\)/);
  assert.match(smoke, /Unexpected root locale files/);
  assert.match(smoke, /ru[\\/]index\.html/);
});

/* Заголовок и описание для поисковиков записаны здесь буквально: их утверждает владелец,
   сборщик обязан ставить именно эти тексты.
   причина: тексты двух главных изменены вместе со страницей (решение 27.12.2026). */
const SEARCH_TEXTS = {
  "index.html": {
    title: "Secure software development courses and Russian national standard 56939-2024 – Vitaliy Pikov",
    description: "Free courses, lectures, and workshops on secure software development: Russian national standard 56939-2024, SAST, DAST, SBOMs, fuzzing, and Astra Linux hardening. Most are in Russian.",
  },
  "ru/index.html": {
    title: "Учебные курсы по РБПО и ГОСТ Р 56939-2024 – Виталий Пиков",
    description: "Бесплатные учебные курсы, лекции и практикумы по безопасной разработке ПО (РБПО, БРПО): ГОСТ Р 56939-2024, сертификация по приказу ФСТЭК России № 240, SAST, DAST, SBOM. Также Astra Linux, КИИ и ИИ для инженеров.",
  },
  "course-map.html": {
    title: "Course map: secure development and information security – Vitaliy Pikov",
    description: "Who each secure development and information security course is for, what to know in advance, what it teaches, how results are checked and in what order to take the materials.",
  },
  "ru/course-map.html": {
    title: "Карта курсов по безопасной разработке и ИБ – Виталий Пиков",
    description: "Для кого каждый курс по РБПО и информационной безопасности, что нужно знать заранее, чему научит, как проверяется результат и в каком порядке проходить материалы.",
  },
};

test("search engines and shared links get one title and one description per page", () => {
  for (const [file, expected] of Object.entries(SEARCH_TEXTS)) {
    const page = liveMarkup(readFileSync(resolve(rootDir, file), "utf8"));
    const values = pattern => [...page.matchAll(pattern)].map(match => match[1]);
    assert.deepEqual(values(/<title>([^<]*)<\/title>/g), [expected.title], `${file}: title`);
    for (const [name, value] of [["og:title", expected.title], ["twitter:title", expected.title], ["description", expected.description], ["og:description", expected.description], ["twitter:description", expected.description]]) {
      assert.deepEqual(values(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)">`, "g")), [value], `${file}: ${name}`);
    }
  }
  // Скрипты главной заголовок и описание не переписывают.
  for (const page of pages) assert.doesNotMatch(page.scripts().join("\n"), /document\.title\s*=|meta\[(?:name|property)=\\?["']?(?:og:|twitter:|description)/, page.file);
});

/* Остальное, что главная сообщает поисковым системам, мессенджерам и счётчику посещений. */
const SITE = "https://pikov.expert/";
const HEAD_TAGS = {
  viewport: "width=device-width, initial-scale=1",
  robots: "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1",
  googlebot: "index, follow",
  yandex: "index, follow",
  "og:type": "profile",
  "twitter:card": "summary",
};
const IMAGE_STARTS = { ".jpg": "ffd8ff", ".png": "89504e47", ".ico": "00000100", ".svg": Buffer.from("<svg ").toString("hex") };

const addressOf = page => (page.lang === "ru" ? `${SITE}ru/` : SITE);

/** Что не так с картинкой; пустая строка – файл есть в репозитории, и это картинка. Неполный адрес отсчитывается от страницы base. */
function imageProblem(address, base) {
  const { origin, pathname } = new URL(address, base);
  if (`${origin}/` !== SITE) return `чужой адрес ${address}`;
  let file = rootDir;
  for (const part of pathname.slice(1).split("/")) {
    // Имена берутся из списка папки: на хостинге регистр букв важен, а existsSync в Windows нашёл бы и Photo.jpg.
    if (!readdirSync(file).includes(part)) return `файла ${pathname} нет`;
    file = resolve(file, part);
  }
  const start = IMAGE_STARTS[extname(pathname)];
  return start && readFileSync(file).toString("hex").startsWith(start) ? "" : `${pathname} – не картинка`;
}

/** Номера, с которыми страница запускает счётчик. Его код выполняется с подставным окном, из сети ничего не загружается. */
function startedCounters(page) {
  const window = { location: { href: SITE }, document: { scripts: [], referrer: "", createElement: () => ({}), getElementsByTagName: () => [{ parentNode: { insertBefore() {} } }] } };
  window.window = window;
  const context = vm.createContext(window);
  for (const code of page.scripts(page.live, true)) if (code.includes("mc.yandex.ru")) vm.runInContext(code, context, { timeout: 1000 });
  return Array.from(window.ym?.a ?? []).filter(call => call[1] === "init").map(call => call[0]);
}

/** Ошибки в служебных тегах, счётчике и записях об авторе, сайте и списке. Пустой список – всё верно. */
function headProblems(page, counter) {
  // Со сценариями содержимое noscript – просто текст, без них – обычные теги. Страница обязана быть верной в обоих случаях.
  const views = [page.live, liveMarkup(page.html.replace(/<\/?noscript\b[^>]*>/gi, ""))];
  return [...new Set(views.flatMap(markup => problemsIn(markup, page, counter)))];
}

function problemsIn(markup, page, counter) {
  const problems = [];
  const expect = (what, got, want) => { if (got !== want) problems.push(`${what}: ${got}`); };
  const head = markup.slice(0, markup.indexOf("</head>")), own = addressOf(page);
  const tagsIn = (part, name) => [...part.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map(([tag]) => tag);
  const metas = tagsIn(markup, "meta").map(tag => [(attribute(tag, "name") || attribute(tag, "property") || "").toLowerCase(), attribute(tag, "content") ?? ""]);
  const only = name => { const values = metas.filter(([key]) => key === name).map(([, content]) => content); return values.length === 1 ? values[0] : `тегов ${values.length}, нужен 1`; };
  for (const [name, content] of Object.entries(HEAD_TAGS)) expect(name, only(name), content);
  for (const [name, content] of metas) if (/\b(?:noindex|nofollow)\b/i.test(content)) problems.push(`${name}: запрещает индексирование`);
  expect("тегов meta в head", tagsIn(head, "meta").length, metas.length);
  // Такой переход случается без сценариев и с любой задержкой, часы страницы в qa-root-locale-routes.mjs им не управляют.
  for (const tag of tagsIn(markup, "meta")) if (/^\s*refresh/i.test(attribute(tag, "http-equiv") ?? "")) problems.push(`страница сама уводит на другой адрес: ${tag}`);
  const links = tagsIn(head, "link"), related = rel => links.filter(tag => attribute(tag, "rel") === rel);
  expect("canonical", related("canonical").map(tag => attribute(tag, "href")).join(", "), own);
  expect("hreflang", related("alternate").map(tag => `${attribute(tag, "hreflang")} ${attribute(tag, "href")}`).join(", "), `en ${SITE}, ru ${SITE}ru/, x-default ${SITE}`);

  const graph = page.json("ld-profile")["@graph"], list = page.json("ld-lectures");
  const [person, site] = graph;
  expect("записи об авторе и сайте", graph.map(item => item["@type"]).join(", "), "Person, WebSite");
  // Адреса записей записаны буквально, поэтому и различаются: по ним поисковая система отличает автора от сайта и списка.
  expect("автор, @id", person["@id"], `${SITE}#person`);
  expect("автор, url", person.url, SITE);
  expect("сайт, @id", site["@id"], `${SITE}#website`);
  expect("сайт, url", site.url, SITE);
  expect("сайт, автор", site.author?.["@id"], `${SITE}#person`);
  expect("список, @id", list["@id"], `${SITE}#lectures`);

  const icons = links.filter(tag => /\bicon$/.test(attribute(tag, "rel") ?? ""));
  expect("значки", icons.map(tag => attribute(tag, "rel")).join(", "), "icon, icon, apple-touch-icon");
  // Эти адреса читают чужие программы без самой страницы, поэтому они полные.
  for (const [what, address] of [...["og:image", "og:image:secure_url", "twitter:image"].map(name => [name, only(name)]), ["автор, image", person.image]]) {
    expect(what, /^https:\/\//.test(address) ? imageProblem(address, own) : `нужен полный адрес, а там ${address}`, "");
  }
  for (const tag of icons) expect(attribute(tag, "rel"), imageProblem(attribute(tag, "href") ?? "", own), "");
  // Пустая картинка счётчика стоит на его сайте, остальные – свои.
  const photos = tagsIn(markup, "img").map(tag => attribute(tag, "src") ?? "").filter(address => !address.startsWith("https://mc.yandex.ru/"));
  expect("фото на странице", photos.length, 2);
  for (const address of photos) expect("фото", imageProblem(address, own), "");
  expect("счётчик", startedCounters(page).join(", "), String(counter));
  return problems;
}

/** Номер счётчика на остальных страницах сайта: он обязан быть один. */
function siteCounter() {
  const files = ["course-map.html", ...readdirSync(rootDir, { withFileTypes: true }).filter(entry => entry.isDirectory() && /^[a-z\d]/i.test(entry.name) && entry.name !== "ru").map(entry => `${entry.name}/index.html`)].filter(file => existsSync(resolve(rootDir, file)));
  const calls = files.flatMap(file => [...readFileSync(resolve(rootDir, file), "utf8").matchAll(/\bym\(\s*(\d+)\s*,\s*["']init["']/g)].map(match => [match[1], file]));
  const numbers = [...new Set(calls.map(([number]) => number))];
  assert.equal(numbers.length, 1, `на сайте несколько счётчиков: ${numbers.map(number => `${number} – ${calls.find(call => call[0] === number)[1]}`).join(", ")}`);
  assert.ok(calls.length > 40, `номер счётчика найден только на ${calls.length} страницах`);
  return { number: numbers[0], pages: new Set(calls.map(([, file]) => file)).size };
}

const COUNTER_TAG = /<script type="text\/javascript">(?=(?:(?!<\/script>)[^])*mc\.yandex\.ru)/;
/** Другая запись того же самого: страница остаётся верной. */
const SAME_HEAD = [
  ...["<script>", '<script type="">', '<script type="application/javascript">', "<script type='text/javascript'>"].map(tag => [`счётчик: ${tag}`, html => html.replace(COUNTER_TAG, tag)]),
  ["viewport с пояснением рядом", html => html.replace(/<meta name="viewport" content="([^"]*)">/, `<meta name='viewport' data-note='old content="width=1920"' content='$1'>`)],
];
const PLANTED_HEAD = [
  ["robots запрещает", /robots: noindex/, html => html.replace('name="robots" content="index', 'name="robots" content="noindex')],
  ["googlebot не идёт по ссылкам", /googlebot: index, nofollow/, html => html.replace('name="googlebot" content="index, follow"', 'name="googlebot" content="index, nofollow"')],
  ["Яндексу запрещено всё", /yandex: none/, html => html.replace('name="yandex" content="index, follow"', 'name="yandex" content="none"')],
  // Каждый обязательный тег в комментарии: текст на месте, а для браузера его нет.
  ...Object.keys(HEAD_TAGS).map(name => [`${name} в комментарии`, new RegExp(`${name}: тегов 0`), html => html.replace(new RegExp(`<meta (?:name|property)="${name}"[^>]*>`), "<!-- $& -->")]),
  ["robots внутри скрипта", /robots: тегов 0/, html => html.replace(/<meta name="robots"[^>]*>/, "<script>'$&'</script>")],
  // Тег на странице записан, но браузер его не применяет. Все такие места перечислены в проверке самой разметки выше.
  ...[["заготовке", "<template>", "</template>"], ["заготовке внутри заготовки", "<template><template></template>", "</template>"], ["noscript", "<noscript>", "</noscript>"], ["тексте заголовка", "<title>", "</title>"], ["поле ввода", "<textarea>", "</textarea>"], ["кавычках", "<link title='", "'>"]]
    .map(([place, open, close]) => [`viewport в ${place}`, /viewport: тегов 0/, html => html.replace(/<meta name="viewport"[^>]*>/, tag => open + tag + close)]),
  ["без сценариев страница постоянной ширины", /viewport: тегов 2/, html => html.replace("</head>", '<noscript><meta name="viewport" content="width=1920"></noscript></head>')],
  ["canonical в комментарии", /canonical: (?:;|$)/, html => html.replace(/<link rel="canonical"[^>]*>/, "<!--$&-->")],
  ["второй canonical", /canonical: \S+, https:\/\/pikov\.expert\/new\//, html => html.replace(/<link rel="canonical"[^>]*>/, '$&<link rel="canonical" href="https://pikov.expert/new/">')],
  ["страница на другом языке в комментарии", /hreflang: en \S+, x-default/, html => html.replace(/<link rel="alternate" hreflang="ru"[^>]*>/, "<!--$&-->")],
  ["значок в комментарии", /значки: icon, icon(?!, apple)/, html => html.replace(/<link rel="apple-touch-icon"[^>]*>/, "<!--$&-->")],
  ["служебный тег не в head", /тегов meta в head/, html => html.replace(/<meta name="yandex"[^>]*>/, "").replace("<main", '<meta name="yandex" content="index, follow"><main')],
  ["нет тега googlebot", /googlebot: тегов 0/, html => html.replace(/<meta name="googlebot"[^>]*>/, "")],
  ["второй тег robots в теле страницы", /robots: тегов 2.*robots: запрещает/, html => html.replace("<main", '<META NAME="ROBOTS" CONTENT="NOINDEX"><main')],
  ["запрет ещё одному роботу", /bingbot: запрещает/, html => html.replace("</head>", "<meta content=noindex name='bingbot'></head>")],
  ["переход через пять секунд", /уводит на другой адрес: <meta http-equiv=refresh/, html => html.replace("</head>", "<meta http-equiv=refresh content='5;url=/new/'></head>")],
  ["переход без сценариев", /уводит на другой адрес: <META/, html => html.replace("</head>", `<noscript><META content="60;url=/new/" HTTP-EQUIV = 'Refresh'></noscript></head>`)],
  ["нет viewport", /viewport: тегов 0/, html => html.replace(/<meta name="viewport"[^>]*>/, "")],
  ["страница постоянной ширины", /viewport: width=1920/, html => html.replace("width=device-width, initial-scale=1", "width=1920")],
  ["страница постоянной ширины, а прежнее значение – в чужом атрибуте", /viewport: width=1920/, html => html.replace(/<meta name="viewport"[^>]*>/, `<meta name="viewport" data-note='old content="width=device-width, initial-scale=1"' content="width=1920">`)],
  ["прежний canonical – в чужом атрибуте", /canonical: https:\/\/pikov\.expert\/new\//, html => html.replace(/<link rel="canonical" href="([^"]*)">/, `<link rel="canonical" title=' href="$1"' href="https://pikov.expert/new/">`)],
  ["нет og:type", /og:type: тегов 0/, html => html.replace(/<meta property="og:type"[^>]*>/, "")],
  ["другая карточка ссылки", /twitter:card: player/, html => html.replace('name="twitter:card" content="summary"', 'name="twitter:card" content="player"')],
  ["картинки нет в репозитории", /og:image: файла \/photo-2\.jpg нет/, html => html.replace('property="og:image" content="https://pikov.expert/photo.jpg"', 'property="og:image" content="https://pikov.expert/photo-2.jpg"')],
  ["имя картинки с большой буквы", /twitter:image: файла \/Photo\.jpg нет/, html => html.replace('name="twitter:image" content="https://pikov.expert/photo.jpg"', 'name="twitter:image" content="https://pikov.expert/Photo.jpg"')],
  ["картинка с другого сайта", /og:image:secure_url: чужой адрес/, html => html.replace('property="og:image:secure_url" content="https://pikov.expert/', 'property="og:image:secure_url" content="https://example.com/')],
  ["вместо картинки другой файл", /автор, image: \/robots\.txt – не картинка/, html => html.replace(/("image":\s*")[^"]*"/, '$1https://pikov.expert/robots.txt"')],
  ["нет файла значка", /icon: файла \/favicon-2\.svg нет/, html => html.replace('href="/favicon.svg"', 'href="/favicon-2.svg"')],
  ["нет значка для телефона", /значки: icon, icon(?!, apple)/, html => html.replace(/<link rel="apple-touch-icon"[^>]*>/, "")],
  ["неполный адрес картинки ссылки", /og:image: нужен полный адрес, а там photo\.jpg/, html => html.replace('property="og:image" content="https://pikov.expert/photo.jpg"', 'property="og:image" content="photo.jpg"')],
  ["неполный адрес фото автора", /автор, image: нужен полный адрес, а там photo\.jpg/, html => html.replace(/("image":\s*")[^"]*"/, '$1photo.jpg"')],
  ["у автора нет фото", /автор, image: нужен полный адрес, а там undefined/, html => html.replace(/"image":(?=\s*")/, '"picture":')],
  ["весь счётчик в комментарии", /счётчик: $/, html => html.replace(/<script[^>]*>(?:(?!<\/script>)[^])*mc\.yandex\.ru(?:(?!<\/script>)[^])*<\/script>/, "<!-- $& -->")],
  ["счётчик записан как текст", /счётчик: $/, html => html.replace(COUNTER_TAG, '<script type="text/plain">')],
  ["чужой номер счётчика", /счётчик: 100000000/, html => html.replace(/ym\(\d+, "init"/, 'ym(100000000, "init"')],
  ["запуск счётчика в комментарии", /счётчик: $/, html => html.replace(/ym\(\d+, "init"/, "// $&")],
  ["счётчик запущен дважды", /счётчик: (\d+), \1$/, html => html.replace(/^ym\(\d+, "init".*$/m, "$&\n$&")],
  ["записи об авторе и списке под одним адресом", /список, @id: https:\/\/pikov\.expert\/#person/, html => html.replace("https://pikov.expert/#lectures", "https://pikov.expert/#person")],
  ["чужой адрес записи об авторе", /автор, @id: .*#author/, html => html.replace("https://pikov.expert/#person", "https://pikov.expert/#author")],
  ["сайт без автора", /сайт, автор: undefined/, html => html.replace(/"author":(?=\s*\{\s*"@id")/, '"creator":')],
  ["адрес автора ведёт не на главную", /автор, url: https:\/\/pikov\.expert\/new\//, html => html.replace(/("url":\s*")https:\/\/pikov\.expert\/"/, '$1https://pikov.expert/new/"')],
];
/** Адрес без «/» в начале на английской главной верен, а на русской ведёт в папку ru, где этого файла нет. */
const PLANTED_RU = [
  ["значок без косой черты", /apple-touch-icon: файла \/ru\/apple-touch-icon\.png нет/, html => html.replace('href="/apple-touch-icon.png"', 'href="apple-touch-icon.png"')],
  ["фото без косой черты", /фото: файла \/ru\/photo\.jpg нет/, html => html.replace('<img src="/photo.jpg"', '<img src="photo.jpg"')],
];

test("search engines may index both homepages, their pictures exist and the visit counter is the common one", t => {
  const counter = siteCounter();
  for (const page of pages) {
    assert.deepEqual(headProblems(page, counter.number), [], page.file);
    for (const [name, change] of SAME_HEAD) {
      const html = change(page.html);
      assert.notEqual(html, page.html, `${page.file}: замена «${name}» не внеслась`);
      assert.deepEqual(headProblems(pageOf(html, page.lang, page.file), counter.number), [], `${page.file}: ${name}`);
    }
    // Каждая внесённая ошибка обязана быть названа, иначе сверке верить нельзя.
    for (const [name, words, spoil] of PLANTED_HEAD) {
      const html = spoil(page.html);
      assert.notEqual(html, page.html, `${page.file}: ошибка «${name}» не внеслась`);
      assert.match(headProblems(pageOf(html, page.lang, page.file), counter.number).join("; "), words, `${page.file}: не замечено – ${name}`);
    }
  }
  for (const [name, words, spoil] of PLANTED_RU) for (const page of pages) {
    const html = spoil(page.html);
    assert.notEqual(html, page.html, `${page.file}: ошибка «${name}» не внеслась`);
    const said = headProblems(pageOf(html, page.lang, page.file), counter.number).join("; ");
    if (page.lang === "ru") assert.match(said, words, `не замечено – ${name}`); else assert.equal(said, "", `верный адрес не принят – ${name}`);
  }
  t.diagnostic(`страниц с тем же счётчиком ${counter.pages}, внесённых ошибок ${PLANTED_HEAD.length} на каждой главной и ${PLANTED_RU.length} на русской`);
});

test("the words people search for stand in the title, the description and the section headings", () => {
  // Слово владельца 27.12.2026: «учебный курс», «РБПО» и номер стандарта – в заголовке, описании и заголовках разделов.
  const words = [/учебн\S+ курс/i, /РБПО/, /ГОСТ Р 56939-2024/];
  const { live } = russianPage;
  const headings = [...live.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/g)].map(match => textOf(match[1]));
  assert.ok(headings.length > 10);
  for (const word of words) {
    assert.match(SEARCH_TEXTS["ru/index.html"].title, word);
    assert.match(SEARCH_TEXTS["ru/index.html"].description, word);
    assert.ok(headings.some(heading => word.test(heading)), `${word} нет ни в одном заголовке раздела`);
  }
  for (const page of pages) assert.equal((page.live.match(/<h1[ >]/g) || []).length, 1, `${page.file}: один h1`);
});

test("the course map returns to the catalogue in its own language", () => {
  for (const [file, href] of [["course-map.html", "https://pikov.expert/"], ["ru/course-map.html", "https://pikov.expert/ru/"]]) {
    const links = [...liveMarkup(readFileSync(resolve(rootDir, file), "utf8")).matchAll(/<a class="brand brand-back" href="([^"]*)">/g)].map(match => match[1]);
    assert.deepEqual(links, [href], file);
  }
});
