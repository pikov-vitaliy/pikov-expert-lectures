import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { readCatalogue } from "./new-site-catalogue.mjs";
import { attribute, elementsBy, openAddress, readPages, textOf, typography } from "./root-page.mjs";

const projectDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(projectDir, "..");
const [englishPage, russianPage] = readPages(rootDir);
const pages = [englishPage, russianPage];
const cyrillic = /[Ѐ-ӿ]/;

test("English and Russian routes have static self-canonical metadata", () => {
  const english = englishPage.html, russian = russianPage.html;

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
  for (const [page, href, text] of [[englishPage, "/new/", "Explore the new website"], [russianPage, "/new/ru/", "Новая версия сайта"]]) {
    const links = elementsBy(page.html, '<a\\b[^>]*\\shref="(?:https://pikov\\.expert)?/new/[^"]*"');
    assert.deepEqual(links.map(link => [attribute(link, "href"), textOf(link)]), [[href, text]], `${page.file}: ссылка на другую версию`);
    assert.ok(page.html.indexOf(links[0]) > page.html.indexOf("<footer"), `${page.file}: ссылка на другую версию должна стоять в подвале`);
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
    local(textOf(elementsBy(page.html, '<label [^>]*for="q"')[0]), "поле поиска");
    local(textOf(elementsBy(page.html, '<a class="skip"')[0]), "переход к содержанию");
    const about = page.byId("about");
    for (const [name, pattern] of [["направления", '<ul class="profile-chips"'], ["стандарты", '<ul class="standards-list"']]) local(attribute(opening(elementsBy(about, pattern)[0]), "aria-label"), name);
    const independent = elementsBy(about, '<[a-z]+\\b[^>]*\\saria-label="[^"]*"').map(html => attribute(opening(html), "aria-label")).filter(value => /project|проект/i.test(value));
    assert.equal(independent.length, 1, `${page.file}: подпись о статусе проекта`);
    local(independent[0], "статус проекта");
    for (const image of page.html.match(/<img\b[^>]*>/g)) local(attribute(image, "alt"), "фото");
    // Все прежние подписи со сменой языка: ни одной без перевода.
    for (const tag of page.html.slice(page.html.indexOf("<body")).match(/<[a-z][^>]*\saria-label="[^"]*"[^>]*>/g)) if (!tag.includes('id="langLink"') && !tag.includes("lang=")) local(attribute(tag, "aria-label"), "aria-label");
  }
  const language = page => attribute(elementsBy(page.html, '<a class="[^"]*" id="langLink"')[0], "aria-label");
  assert.match(language(englishPage), /switch to the Russian version/i);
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

test("addresses saved by readers still open the same place", t => {
  const anchors = ["sections", "lectures", "learning-paths", "about", "contacts", "cat-rbpo", "cat-os", "cat-reg", "cat-offense", "cat-edu"];
  for (const page of pages) {
    for (const id of anchors) assert.match(page.byId(id), /^<(?:section|div|details)\b/, `${page.file}: #${id}`);
    const script = page.scripts(page.html.slice(page.html.indexOf("</head>"))).join("\n");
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
    title: "Secure software development courses, GOST R 56939 – Vitaliy Pikov",
    description: "Free courses, lectures and workshops on secure software development: SSDLC, GOST R 56939-2024, SAST, DAST, SBOM, fuzzing, Astra Linux hardening. Most materials are in Russian.",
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
    const page = readFileSync(resolve(rootDir, file), "utf8");
    const values = pattern => [...page.matchAll(pattern)].map(match => match[1]);
    assert.deepEqual(values(/<title>([^<]*)<\/title>/g), [expected.title], `${file}: title`);
    for (const [name, value] of [["og:title", expected.title], ["twitter:title", expected.title], ["description", expected.description], ["og:description", expected.description], ["twitter:description", expected.description]]) {
      assert.deepEqual(values(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)">`, "g")), [value], `${file}: ${name}`);
    }
  }
  // Скрипты главной заголовок и описание не переписывают.
  for (const page of pages) assert.doesNotMatch(page.scripts().join("\n"), /document\.title\s*=|meta\[(?:name|property)=\\?["']?(?:og:|twitter:|description)/, page.file);
});

test("the words people search for stand in the title, the description and the section headings", () => {
  // Слово владельца 27.12.2026: «учебный курс», «РБПО» и номер стандарта – в заголовке, описании и заголовках разделов.
  const words = [/учебн\S+ курс/i, /РБПО/, /ГОСТ Р 56939-2024/];
  const { html } = russianPage;
  const headings = [...html.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/g)].map(match => textOf(match[1]));
  assert.ok(headings.length > 10);
  for (const word of words) {
    assert.match(SEARCH_TEXTS["ru/index.html"].title, word);
    assert.match(SEARCH_TEXTS["ru/index.html"].description, word);
    assert.ok(headings.some(heading => word.test(heading)), `${word} нет ни в одном заголовке раздела`);
  }
  for (const page of pages) assert.equal((page.html.match(/<h1[ >]/g) || []).length, 1, `${page.file}: один h1`);
});

test("the course map returns to the catalogue in its own language", () => {
  for (const [file, href] of [["course-map.html", "https://pikov.expert/"], ["ru/course-map.html", "https://pikov.expert/ru/"]]) {
    const links = [...readFileSync(resolve(rootDir, file), "utf8").matchAll(/<a class="brand brand-back" href="([^"]*)">/g)].map(match => match[1]);
    assert.deepEqual(links, [href], file);
  }
});
