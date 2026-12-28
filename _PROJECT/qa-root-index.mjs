// Главная страница в браузере: / (английская) и /ru/ (русская).
//
//   node qa-root-index.mjs                  все группы
//   node qa-root-index.mjs tasks keyboard   только названные
//   node qa-root-index.mjs --self-test      вносит в страницу ошибки по одной; названная группа обязана заметить каждую
//
// Коды: 0 – чисто, 1 – нарушение (или незамеченная ошибка), 2 – неверный вызов, 3 – проверить не удалось.
// ROOT_SITE_ROOT – другая папка с index.html и ru/index.html (по умолчанию корень репозитория).
//
// Что ожидается: состав материалов и списков – из _PROJECT/lectures.json, разделы каталога и ответы – из texts.json
// и faq.json в _PROJECT/home, строки ответа поиска считает тот же search.js по реестру и словарю search.json.
// Остальное записано здесь буквально.
// Адреса и язык подробно проверяет qa-root-locale-routes.mjs, движок поиска – test-home-search.mjs.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readCatalogue } from "./new-site-catalogue.mjs";
import { SCRIPT_LABELS } from "./root-page.mjs";

const projectDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.dirname(projectDir);
const siteRoot = path.resolve(process.env.ROOT_SITE_ROOT || rootDir);

/** Проверить не удалось: нет файла, браузера или места для внесённой ошибки. Это не «чисто». */
class CannotCheck extends Error {}
function cannot(message) { throw new CannotCheck(message); }

// ---------------------------------------------------------------- ожидания

const LANGS = ["en", "ru"];
const ROUTE = { en: "/", ru: "/ru/" };
const DESK = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const isWide = size => size.width > 960; // с 961 px список открыт справа, уже – разворачивается под кнопкой

const MAIN = ["start", "implement", "certify", "check-code", "teach"];
const OTHER = ["systems", "law", "thesis", "ai", "team"];
const SELECTED = { en: "Selected", ru: "Выбрано" };
// Первый материал каждой кнопки и пять читателей: кто, какую кнопку нажал, что обязано стоять на первых двух местах.
const FIRST_OF_TASK = { start: "gost56939", implement: "main-rbpo", certify: "fstec-sdlc", "check-code": "sast", teach: "5485-1" };
const READERS = [
  ["manager", "implement", "main-rbpo"], ["student", "check-code", "sast"], ["teacher", "teach", "fstec-sdlc"],
  ["certification specialist", "certify", "fstec-sdlc"], ["engineer", "check-code", "kapo"],
];
// Запрос – материал, который на странице стоит первым. Полный набор запросов – в test-home-search.mjs.
const COURSE_ROW = "#learning-paths";
const SEARCH = {
  ru: {
    "что такое рбпо": "gost56939", "рпбо": "gost56939", "гост р 56939-2024": "gost56939", "как внедрить рбпо": "main-rbpo", "приказ 240": "fstec-sdlc",
    "статический анлиз": "sast", "sbom это": "kapo", "динамический анализ кода": "dast", "ложные срабатывания": "local-triage", "категорирование кии": "risk",
    "как получить лицензию фстэк": "lic-tzi", "astra linux обучение": "astra-intro", "модель угроз": "threats", "тема диплома": "vkr", "ии": "kamaz-ai", "пентест": "pentest",
    "внедрить рбпо": "main-rbpo", "подготовка к сертификации": "fstec-sdlc", "проверить код": "sast", "презентация для занятия": "fstec-sdlc",
    // причина: решение владельца – сначала открытая лекция, программа по договорённости дальше
    "фаззинг": "dast",
    // причина: на запрос о курсе по РБПО первой стоит строка с порядком изучения из десяти шагов
    "обучение рбпо": COURSE_ROW, "учебный курс рбпо": COURSE_ROW,
  },
  en: {
    "what is sbom": "kapo", "static analysis": "sast", "statci analysis": "sast", "threat modeling": "threats", "gost r 56939-2024": "gost56939",
    "how to implement secure development": "main-rbpo", "pentest course": "pentest", "pentest": "pentest", "fuzzing": "dast", "implement secure development": "main-rbpo", "slides for a class": "fstec-sdlc", "check code": "sast", "prepare for certification": "fstec-sdlc", "astra linux": "astra", "ai": "kamaz-ai",
    // причина: решение владельца – сначала открытая лекция, программа по договорённости дальше
    "fuzzing course": "dast",
    // причина: английский запрос о курсе тоже показывает порядок изучения из десяти шагов
    "secure development course": COURSE_ROW,
    "рбпо": "gost56939", "категорирование кии": "risk",
  },
};
// Запрос словами дела показывает и само дело. Пустая строка – дело не предлагается.
const TASK_OF_QUERY = {
  ru: { "внедрить РБПО": "implement", "подготовка к сертификации": "certify", "презентация для занятия": "teach", "проверить код": "check-code", "SBOM": "", "КИИ": "" },
  en: { "implement secure development": "implement", "prepare for certification": "certify", "slides for a class": "teach", "check code": "check-code", "SBOM": "", "threat modeling": "" },
};
const CERTIFY_QUERY = { ru: "подготовка к сертификации", en: "prepare for certification" };
// Запрос, на который находится больше шести материалов, и запрос, на который их не больше шести.
// причина: сколько именно материалов отвечает на «dast», проверяет test-home-search.mjs, а страница сверяется со всем ответом движка.
const LONG_ANSWER = { ru: "рбпо", en: "secure development" }, SHORT_ANSWER = "dast";
const OLD_SECTIONS = ["cat-rbpo", "cat-os", "cat-reg", "cat-offense", "cat-edu"];
const OLD_ANCHORS = ["sections", "lectures", "learning-paths", "about", "contacts"];
// Типы материалов в списке ItemList для поисковых систем.
const LIST_TYPES = [
  ["https://kapo.pikov.expert/", "Course"], ["https://fstec-sdlc.pikov.expert/", "Course"], ["https://sast.pikov.expert/", "LearningResource"],
  ["https://seclab.pikov.expert/", "LearningResource"], ["https://spdx.pikov.expert/", "CreativeWork"], ["https://threats.pikov.expert/", "CreativeWork"],
];
// Репозиторий публичный, поэтому название бывшего работодателя пишется \u-последовательностями.
const FORMER_EMPLOYER = "\u041c\u0410\u0421\u041a\u041e\u041c";

const host = href => String(href).replace(/^https:\/\//, "").replace(".pikov.expert", "").replace(/\/$/, "");
const normalize = href => String(href).replace(/\/$/, "");

/** Источники, с которыми сверяется страница. Не прочитались – проверить не удалось; нарушением на странице это не считается. */
function source(name, read) {
  try { return read(path.join(projectDir, name)); } catch (error) { return cannotStart(`_PROJECT/${name}: ${error.message}`); }
}
const json = file => JSON.parse(fs.readFileSync(file, "utf8"));
const TEXTS = source("home/texts.json", json), FAQ = source("home/faq.json", json), WORDS = source("home/search.json", json);
const createHomeSearch = source("home/search.js", createRequire(import.meta.url));
let lectures = source("lectures.json", () => readCatalogue(rootDir).lectures); // самопроверка подставляет и другой реестр
if (!lectures.length || !lectures.every(item => Array.isArray(item.tasks) && item.access)) {
  cannotStart("_PROJECT/lectures.json: у материалов нет полей card.tasks и card.access, сверять состав страницы не с чем");
}
// Программа по договорённости – тоже курс: ?kind=course показывает и её, после открытых.
const kindOf = item => (item.access === "programme" ? "programme" : item.kind);
const ofKind = kind => lectures.filter(item => item.kind === kind);
/** Программы стоят после всех открытых материалов. */
const programmesLast = kinds => kinds.indexOf("programme") === -1 || kinds.slice(kinds.indexOf("programme")).every(kind => kind === "programme");
/** Материалы дела по порядку: шаги и «Ещё по теме». */
function taskMaterials(id) {
  const rows = lectures.flatMap(item => item.tasks.filter(place => place.id === id).map(place => ({ ...place, url: item.url })));
  const by = field => rows.filter(row => row[field]).sort((a, b) => a[field] - b[field]).map(row => row.url);
  return { steps: by("step"), more: by("more") };
}
/**
 * Всё, что на странице раскрывается и при выбранном деле видно, и адреса, которые человек обязан увидеть внутри:
 * «Ещё по теме» этого дела, разделы каталога, ответы.
 */
function sectionsOf(lang, task) {
  const { groups, sections } = TEXTS, answers = FAQ[lang], { more } = taskMaterials(task);
  const urls = list => list.map(item => item.url), links = html => [...html.matchAll(/<a\s[^>]*?href="([^"#][^"]*)"/g)].map(match => match[1].replaceAll("&amp;", "&"));
  const catalogue = sections.flatMap(({ id }) => {
    const parts = groups.filter(group => group.category === id);
    return parts.length ? parts.map(part => [`cat-${part.id}`, urls(lectures.filter(item => part.items.includes(host(item.url))))]) : [[`cat-${id}`, urls(lectures.filter(item => item.category === id))]];
  });
  if (!catalogue.length || !answers.length) cannot("texts.json и faq.json: нет разделов каталога или ответов");
  return new Map([...(more.length ? [[`more ${task}`, more]] : []), ...catalogue, ...answers.map(({ id, answer }) => [`faq-${id}`, links(answer)])]);
}
const plain = text => text.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9+]+/g, " ").trim();
let finders = {};
/** Строки, которые страница обязана показать на запрос, сверху вниз: порядок изучения, материалы, а на второй строке – ответ на вопрос. */
function expectedRows(lang, query, kind = "") {
  finders[lang] ??= createHomeSearch(lectures, WORDS, lang, TEXTS.tasks.map(({ id, [lang]: said }) => {
    const { steps, more } = taskMaterials(id);
    return { id, names: [said.name, said.button, said.why, said.tab].filter(Boolean), urls: [...steps, ...more] };
  }));
  const { list, course } = finders[lang].search(query, kind);
  const rows = [...(course && (!kind || kind === "course") ? [COURSE_ROW] : []), ...list.map(item => item.url)];
  if (FAQ[lang].some(({ question, queries }) => [question, ...queries].some(text => plain(text) === plain(query)))) rows.splice(1, 0, "answer");
  return rows;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Чего из первого списка нет во втором. Одинаковые адреса считаются по числу: в ответе ссылка может законно стоять дважды. */
function without(list, other) {
  const rest = [...other];
  return list.filter(item => { const at = rest.indexOf(item); if (at >= 0) rest.splice(at, 1); return at < 0; });
}

function cannotStart(message) {
  console.error(`ROOT INDEX QA: проверить не удалось – ${message}`);
  process.exit(3);
}

// ---------------------------------------------------------------- сервер и браузер

const MIME = new Map([
  [".html", "text/html; charset=utf-8"], [".css", "text/css; charset=utf-8"], [".js", "text/javascript; charset=utf-8"],
  [".svg", "image/svg+xml"], [".jpg", "image/jpeg"], [".png", "image/png"], [".ico", "image/x-icon"],
]);
/** Политика безопасности хостинга: скрипт или стиль, который она запретит, не должен пройти и здесь. */
function hostingPolicy() {
  const file = path.join(rootDir, ".htaccess");
  const found = fs.readFileSync(file, "utf8").match(/Content-Security-Policy "([^"]+)"/);
  if (!found) cannot(`${file}: нет Content-Security-Policy`);
  return found[1].replace(/;\s*upgrade-insecure-requests/, ""); // локальный сервер работает по http
}

let plant = null; // внесённая ошибка: (html, lang) => html
let base = "", browser, server;

async function start() {
  const policy = hostingPolicy();
  server = http.createServer((request, response) => {
    const url = new URL(request.url || "/", "http://localhost");
    if (url.pathname === "/" && /^\?lang=ru$/i.test(url.search)) { // правило из .htaccess
      response.writeHead(302, { location: "/ru/" }).end();
      return;
    }
    const name = decodeURIComponent(url.pathname);
    const file = path.resolve(siteRoot, `.${name.endsWith("/") ? `${name}index.html` : name}`);
    if (!file.startsWith(`${siteRoot}${path.sep}`) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      response.writeHead(404).end();
      return;
    }
    let body = fs.readFileSync(file);
    try {
      if (plant && (name === "/" || name === "/ru/")) body = plant(body.toString("utf8"), name === "/ru/" ? "ru" : "en");
    } catch (error) {
      response.writeHead(500, { "content-type": "text/plain; charset=utf-8" }).end(`PLANT ${error.message}`);
      return;
    }
    response.writeHead(200, { "content-type": MIME.get(path.extname(file)) || "application/octet-stream", "content-security-policy": policy });
    response.end(body);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  const playwrightPath = path.join(projectDir, ".browser-node", "node_modules", "playwright");
  if (!fs.existsSync(playwrightPath)) cannot("Playwright не установлен в _PROJECT/.browser-node");
  browser = await createRequire(import.meta.url)(playwrightPath).chromium.launch({ headless: true });
}

/** Новая вкладка. page.noise – ошибки скриптов и запросы в сеть; счётчик посещений отвечает пустым файлом. rewrite меняет главную перед показом. */
async function open(lang, { size = DESK, tail = "", locale = "en-US", rewrite, ...options } = {}) {
  const context = await browser.newContext({ viewport: size, locale, timezoneId: "Europe/Moscow", ...options });
  context.setDefaultTimeout(10_000);
  await context.addInitScript(`window.seenByReader = ${seenByReader}; window.underHeader = ${underHeader};`);
  const noise = [];
  await context.route(url => url.origin !== base, route => {
    const url = route.request().url();
    if (/^https:\/\/mc\.yandex\.(?:ru|com)\//.test(url)) return route.fulfill({ status: 200, contentType: "text/javascript", body: "" });
    noise.push(`request ${url}`);
    return route.request().isNavigationRequest()
      ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: "<!doctype html><title>material</title><p>material" })
      : route.abort();
  });
  if (rewrite) await context.route(url => url.origin === base && url.pathname === ROUTE[lang], async route => {
    const response = await route.fetch(), html = await response.text();
    await route.fulfill({ response, body: response.ok() ? rewrite(html) : html });
  });
  const page = await context.newPage();
  page.on("pageerror", error => noise.push(`error ${error}`));
  page.on("console", message => { if (["error", "warning"].includes(message.type())) noise.push(`console ${message.text()}`); });
  page.noise = noise;
  page.scripted = options.javaScriptEnabled !== false;
  await go(page, lang, tail);
  return page;
}
/** Переход как по новой ссылке: через пустую страницу, иначе смена якоря не перезагружает документ. */
async function go(page, lang, tail = "") {
  await page.goto("about:blank");
  const response = await page.goto(base + ROUTE[lang] + tail, { waitUntil: "load" });
  if (response?.status() === 500) cannot((await response.text()).replace("PLANT ", "внести ошибку не удалось: "));
  if (response?.status() !== 200) cannot(`${ROUTE[lang]}${tail}: ответ ${response?.status()}`);
  if (page.scripted) await settle(page);
}
/** Прокрутка закончилась: десять кадров подряд страница стоит на месте. Время плавной прокрутки зависит от машины. */
function settle(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    let last = scrollY, still = 0, frames = 0;
    const tick = () => {
      still = scrollY === last ? still + 1 : 0;
      last = scrollY;
      if (still >= 10) resolve();
      else if (++frames > 900) reject(new Error("the page keeps scrolling"));
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
}
/** Начатые переходы цвета закончились. Их длительность берётся со страницы: постоянной паузы на занятой машине может не хватить. */
const still = page => page.evaluate(async () => {
  const moving = document.getAnimations().filter(item => item.playState === "running" && Number.isFinite(item.effect.getComputedTiming().endTime));
  await Promise.allSettled(moving.map(item => item.finished));
});
const openDetails = page => page.evaluate(() => document.querySelectorAll("details").forEach(item => { item.open = true; }));
const setTheme = (page, theme) => page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);

// ---------------------------------------------------------------- учёт

let failures = [], checks = 0;
const notes = []; // что добавить в строку с итогом группы
let scope = { langs: LANGS, sizes: [DESK, PHONE] }; // самопроверка сужает, чтобы не ждать лишнего
function check(name, condition, details = "") {
  checks++;
  if (condition) return;
  const text = details === "" ? "" : `: ${(typeof details === "string" ? details : JSON.stringify(details)).slice(0, 700)}`;
  failures.push(name + text);
  if (!plant) console.log(`FAIL ${name}${text}`);
}
/**
 * Раскрыты ровно те разделы, которые должны быть, и в каждом видно всё: каждая карточка, ссылка и текст.
 * Число текстов на странице этого не доказывает, а скрытое в замер контраста не попадает.
 */
function checkSections(name, seen, lang, task) {
  const want = sectionsOf(lang, task), got = new Map(seen.map(part => [part.id, part]));
  const closed = [...want.keys()].filter(id => !got.has(id)), unexpected = seen.map(({ id }) => id).filter(id => !want.has(id));
  const lost = [...want].filter(([id]) => got.has(id)).map(([id, links]) => {
    const { links: found, unseen } = got.get(id);
    return { id, missing: without(links, found).map(host), extra: without(found, links).map(host), unseen: unseen.slice(0, 3) };
  }).filter(({ missing, extra, unseen }) => missing.length + extra.length + unseen.length);
  check(`${name}: every section is unfolded and its content is seen`, got.size === seen.length && !closed.length && !unexpected.length && !lost.length, { closed, unexpected, lost });
}
/** Какое дело открыто при таком адресе: на широком экране до выбора – первое, в результатах поиска и на узком – никакое. */
const taskAt = (tail, size) => (tail.startsWith("#") ? tail.slice(1) : !tail && isWide(size) ? MAIN[0] : "");
const eachLang = run => Promise.all(scope.langs.map(run)); // две вкладки одного браузера
async function eachSize(lang, run) { for (const size of scope.sizes) await run(size, `${lang} ${size.width}px`); }

// ---------------------------------------------------------------- измерения внутри страницы

/** Видит ли элемент человек: он не скрыт, не прозрачен и не обрезан больше чем наполовину краем любого блока вокруг – списка, раздела, всего каталога.
    Обрезка у body относится к окну, а не к тексту. Функция работает на странице: туда её добавляет open(). */
function seenByReader(el) {
  if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) return false;
  const own = el.getBoundingClientRect();
  let { top, bottom, left, right } = own;
  for (let box = el.parentElement; box !== document.body; box = box.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(box), edge = box.getBoundingClientRect();
    if (overflowY !== "visible") { top = Math.max(top, edge.top); bottom = Math.min(bottom, edge.bottom); }
    if (overflowX !== "visible") { left = Math.max(left, edge.left); right = Math.min(right, edge.right); }
  }
  return own.width > 0 && own.height > 0 && bottom - top >= own.height / 2 && right - left >= own.width / 2;
}

/** Где в окне начинается страница: верх закрывает закреплённая шапка. Тоже работает на странице. */
function underHeader() { return Math.max(0, document.querySelector(".site-header").getBoundingClientRect().bottom); }

// Что видно в окне после выбора дела: какой список открыт, его название, первый материал с кнопкой, отметка, остальные дела.
const taskState = (page, id) => page.evaluate(task => {
  const inside = el => { const b = el.getBoundingClientRect(); return b.height > 0 && b.top >= underHeader() && b.bottom <= innerHeight + .5 && b.left >= 0 && b.right <= innerWidth + .5; };
  const onTop = el => { const b = el.getBoundingClientRect(), x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!x && (el === x || el.contains(x)); };
  const seen = selector => [...document.querySelectorAll(selector)].filter(seenByReader);
  const list = document.querySelector(`.task[data-task="${task}"]`), panel = list.closest(".panel");
  const on = seen(".tbtn.on"), marks = seen(".t-sel"), others = seen(".tbtn:not(.on)"), open = list.querySelector(".steps .btn");
  const hue = el => getComputedStyle(el).getPropertyValue("--t1").trim();
  return {
    lists: seen(".task").map(el => el.dataset.task), button: on.map(el => el.dataset.go), buttonSeen: on.length === 1 && inside(on[0]),
    marks: marks.map(el => el.textContent), marksSeen: marks.every(inside),
    headingSeen: inside(list.querySelector("h3")) && (innerWidth <= 960 || inside(panel.querySelector(".p-name"))),
    firstSeen: inside(list.querySelector(".steps > li")), openSeen: inside(open) && onTop(open), href: open.href,
    others: others.length, othersSeen: others.filter(inside).length, sameHue: on.length === 1 && hue(on[0]) !== "" && hue(on[0]) === hue(panel),
    focus: document.activeElement.id, steps: seen(`.task[data-task="${task}"] .steps .btn`).map(el => el.getAttribute("href")),
  };
}, id);
const buttonFor = id => (MAIN.includes(id) ? id : "others");
const isChosen = (state, id, lang) => state.lists.join() === id && state.button.join() === buttonFor(id) && state.buttonSeen && state.marks.join() === SELECTED[lang]
  && state.marksSeen && state.headingSeen && state.firstSeen && state.openSeen && state.others === 5 && state.sameHue;

/** Одно нажатие для дела; у «Других тем», кроме первой, – ещё одно на закладку. */
async function pick(page, id) {
  if (MAIN.includes(id)) await page.click(`.tbtn[data-go="${id}"]`);
  else {
    if (!(await page.locator(".panel.others").isVisible())) await page.click('.tbtn[data-go="others"]');
    if (id !== OTHER[0]) await page.click(`.tab[href="#${id}"]`);
  }
  await settle(page);
}

// Все строки ответа, и скрытые тоже: что в строке и видна ли она. Кнопка «Показать ещё» и её подпись – отдельно: без подписи кнопка
// сжимается до нуля, но остаётся на странице, и это ошибка, поэтому размер у неё не спрашивается.
const resultRows = page => page.evaluate(() => {
  const rows = [...document.querySelectorAll("#resultList > li")], more = document.querySelector("#moreResults");
  return { rows: rows.map(li => li.querySelector("a.btn")?.getAttribute("href") ?? li.className), shown: rows.map(seenByReader), button: more.checkVisibility({ opacityProperty: true, visibilityProperty: true }), label: more.textContent.replaceAll("\u00a0", " "), focus: rows.findIndex(li => li.contains(document.activeElement)) };
});
/** Чем ответ отличается от ожидаемого: чего нет, что лишнее. */
const rowsGap = ({ rows, shown, ...rest }, want) => ({ rows: rows.length, shown: shown.filter(Boolean).length, missing: without(want, rows).map(host).slice(0, 5), extra: without(rows, want).map(host).slice(0, 5), ...rest });

// Адреса ответа сверху вниз, как их видит человек.
const answer = page => page.evaluate(() => [...document.querySelectorAll("#results a[href]")]
  .filter(el => el.checkVisibility() && (/^https:\/\/[a-z0-9-]+\.pikov\.expert\//.test(el.href) || el.getAttribute("href") === "#learning-paths"))
  .map(el => el.getAttribute("href")));
async function find(page, query) {
  await page.fill("#q", query);
  await page.press("#q", "Enter");
  return answer(page);
}

// Цвет через canvas: getComputedStyle отдаёт и rgb(), и oklch(), и color-mix().
const COLOR = `
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  const rgba = value => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = "#000"; pen.fillStyle = value; pen.fillRect(0, 0, 1, 1); return [...pen.getImageData(0, 0, 1, 1).data]; };
  const light = color => { const [r, g, b] = color.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const ratio = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const hasText = el => [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim());
  const visible = [...document.querySelectorAll("body *")].filter(el => el.checkVisibility() && !el.closest(".vh, .skip, svg"));
`;
// Фон под текстом – сплошной цвет или все остановки перелива; считается худшая из них.
const CONTRAST = `(() => { ${COLOR}
  const own = el => { const s = getComputedStyle(el);
    if (s.backgroundImage !== "none") { const stops = s.backgroundImage.match(/(?:rgba?|oklch|oklab|color)\\([^)]*\\)/g); if (stops) return stops.map(rgba); }
    const flat = rgba(s.backgroundColor); return flat[3] > 250 ? [flat] : null; };
  const under = el => { for (; el; el = el.parentElement) { const found = own(el); if (found) return found; } return [[255, 255, 255]]; };
  const worst = (color, list) => Math.min(...list.map(back => ratio(color, back)));
  const bad = []; let texts = 0, controls = 0, onGradient = 0;
  for (const el of visible) { const s = getComputedStyle(el), name = el.className || el.id || el.tagName;
    if (hasText(el)) { texts++; const back = under(el); if (back.length > 1) onGradient++; const r = worst(rgba(s.color), back); if (r < 4.5) bad.push(["text", name, el.textContent.trim().slice(0, 24), r.toFixed(2)]); }
    if (el.matches(".btn, .pill, .hbtn, .tbtn, .tab, .go, .fold, .more, .fld input, .contact-row a")) { controls++;
      const back = under(el.parentElement), fill = own(el);
      const edge = parseFloat(s.borderTopWidth) >= 1 && rgba(s.borderTopColor)[3] > 250 ? worst(rgba(s.borderTopColor), back) : 0;
      const best = Math.max(edge, fill ? Math.min(...fill.map(stop => worst(stop, back))) : 0);
      if (best < 3) bad.push(["edge", name, el.textContent.trim().slice(0, 24), best.toFixed(2)]); } }
  return { texts, controls, onGradient, bad: bad.slice(0, 6) }; })()`;
const NAME_OF = `(item => item.id || "more " + item.closest(".task")?.dataset.task)`;
// Раскрытые разделы, в которых что-то видно: links – адреса видимых ссылок, unseen – тексты и ссылки, которых человек не видит.
// У строки раздела (summary) свои подписи для узкого экрана и бумаги.
const SECTIONS = `[...document.querySelectorAll("details[open]")].map(section => {
  const inside = [...section.querySelectorAll(":scope > :not(summary), :scope > :not(summary) *")].filter(el => !el.closest(".vh, svg"));
  const texts = inside.filter(el => el.matches("a, img") || [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()));
  const shown = new Set(texts.filter(seenByReader));
  return { id: ${NAME_OF}(section), links: [...shown].filter(el => el.matches('a[href]:not([href^="#"])')).map(el => el.getAttribute("href")), unseen: texts.filter(el => !shown.has(el)).map(el => el.textContent.trim().slice(0, 40)), any: shown.size > 0 };
}).filter(part => part.any)`;
// Цвета, которые в разделах ещё меняются. Прежний и новый цвет могут читаться, а смесь на середине перехода – нет,
// поэтому одного замера контраста мало. Стили вычисляются сразу, и начатый переход уже есть в списке.
const FADING = `(() => { for (const el of document.querySelectorAll("details *")) getComputedStyle(el).color;
  return document.getAnimations().filter(item => item.effect.target.closest("details") && item.effect.getKeyframes().some(frame => Object.keys(frame).some(name => /color$|^(?:opacity|filter)$/i.test(name))))
    .map(item => [item.transitionProperty || item.animationName, item.effect.target.className || item.effect.target.tagName]); })()`;
// На бумаге фон не печатается, поэтому каждый текст обязан быть тёмным сам по себе.
const PRINT = `(() => { ${COLOR} let texts = 0; const pale = [];
  for (const el of visible) if (hasText(el)) { texts++; if (ratio(rgba(getComputedStyle(el).color), [255, 255, 255]) < 4.5) pale.push([el.className || el.tagName, el.textContent.trim().slice(0, 20)]); }
  return { texts, pale: pale.slice(0, 5) }; })()`;

const sideways = page => page.evaluate(() => ({
  page: document.documentElement.scrollWidth, window: innerWidth,
  outside: [...document.querySelectorAll("body *")].filter(el => el.checkVisibility() && !el.closest(".vh, .skip, .brand-name") && el.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(el => el.className || el.tagName),
}));
const fits = r => r.page <= r.window && r.outside.length === 0;
const smallTargets = page => page.evaluate(() => [...document.querySelectorAll("button, .btn, .pill, .hbtn, .tbtn, .tab, summary, .site-nav a, .more li a, .fld input, .back, .ru-line a, .site-footer a")]
  .filter(el => el.checkVisibility()).map(el => { const b = el.getBoundingClientRect(); return [el.textContent.trim().slice(0, 30), Math.round(b.width), Math.round(b.height * 10) / 10, el.matches(".pill")]; })
  // от 701 px экран уже не телефон: примерам под полем поиска хватает 32 px
  .filter(([, width, height, pill]) => (pill && innerWidth > 700 ? height < 31.5 : width < 43.5 || height < 43.5)).slice(0, 4));
// Текст шире своего блока, слово на двух строках, число без своей единицы, тире в начале строки, отметка «Выбрано» поверх названия.
const brokenText = page => page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll(".t-txt, .tab, .btn, .pill, .go, .t-sel, .hbtn, .p-name, .t-name, .panel h3, .m-goal, .num")) {
    if (!el.checkVisibility() || el.closest(".vh")) continue;
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline") out.push(["wider than its box", el.textContent.trim().slice(0, 30)]);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement.closest(".vh")) continue;
      for (const word of node.data.matchAll(/[\p{L}\d]{3,}/gu)) {
        const range = document.createRange();
        range.setStart(node, word.index); range.setEnd(node, word.index + word[0].length);
        if (new Set([...range.getClientRects()].filter(r => r.width > 1).map(r => Math.round(r.top))).size > 1) out.push(["word on two lines", word[0]]);
      }
    }
  }
  // «10 | дней», «до 13 | ч», «Подробности | – в вебинарах»
  for (const el of document.querySelectorAll(".m-meta, .m-goal, .m-title, .m-desc, .m-start, .inrow, .t-txt")) {
    if (!el.checkVisibility()) continue;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) for (const gap of node.data.matchAll(/(?<=\d)[ \u00a0](?=[a-zа-я])|[ \u00a0](?=–)/g)) {
      const top = (from, to) => { const range = document.createRange(); range.setStart(node, from); range.setEnd(node, to); return range.getBoundingClientRect(); };
      const before = top(Math.max(0, gap.index - 1), gap.index || 1), after = top(gap.index + 1, gap.index + 2);
      if (before.height && after.top - before.top > before.height / 2) out.push(["torn", node.data.slice(Math.max(0, gap.index - 15), gap.index + 15)]);
    }
  }
  const mark = [...document.querySelectorAll(".t-sel")].find(el => el.checkVisibility());
  if (mark) {
    const m = mark.getBoundingClientRect(), name = mark.closest(".tbtn").querySelector(".t-name"), range = document.createRange();
    range.selectNodeContents(name);
    for (const r of range.getClientRects()) if (r.right > m.left + 1 && r.left < m.right - 1 && r.top + .5 < m.bottom && r.bottom > m.top) out.push(["mark over the name", name.textContent]);
  }
  return out.slice(0, 5);
});

/** Точки снимка разбирает сам браузер: отдельной программы для PNG в проекте нет. */
let eyes;
async function look(png, reader) {
  eyes ??= await (await browser.newContext()).newPage();
  return eyes.evaluate(`(async read => {
    const image = await createImageBitmap(await (await fetch("data:image/png;base64,${png.toString("base64")}")).blob());
    const pen = new OffscreenCanvas(image.width, image.height).getContext("2d");
    pen.drawImage(image, 0, 0);
    return read(pen.getImageData(0, 0, image.width, image.height).data, image.width, image.height);
  })(${reader})`);
}
const leftColumn = (data, width, height) => Array.from({ length: height }, (_, y) => { const i = (y * width + 3) * 4; return data[i] + data[i + 1] + data[i + 2]; });
/** Строки, где цвет у левого края заметно отличается от основного цвета полосы. null – полосы не видно. */
function seams(column) {
  if (column.length < 20) return null;
  const usual = [...column].sort((a, b) => a - b)[column.length >> 1];
  return column.flatMap((value, y) => (Math.abs(value - usual) > 12 ? [y] : []));
}
/** Доля насыщенных точек и число цветовых тонов, каждый из которых занимает заметное место. */
const vividness = data => {
  const hues = new Array(12).fill(0); let vivid = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]], max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (max <= 45 || d / max <= .35) continue;
    vivid++;
    const hue = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hues[Math.floor(hue * 2) % 12]++;
  }
  const all = data.length / 4;
  return { share: Math.round(vivid / all * 1000) / 1000, hues: hues.filter(n => n > all * .008).length };
};

// ---------------------------------------------------------------- группы

/** Разметка: состав материалов и списков равен реестру, записи для поисковых систем, слова, которых быть не должно. */
async function markup() {
  await eachLang(async lang => {
    const page = await open(lang);
    await openDetails(page);
    const r = await page.evaluate(() => {
      const hrefs = selector => [...document.querySelectorAll(selector)].map(el => el.getAttribute("href"));
      const cards = [...document.querySelectorAll("#lectures .mats > li")];
      const text = (el, selector) => el.querySelector(selector)?.textContent.trim() || "";
      const shown = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), russian = [];
      for (let node = shown.nextNode(); node; node = shown.nextNode()) if (/[Ѐ-ӿ]/.test(node.data) && !node.parentElement.closest('[lang="ru"], script, style, template')) russian.push(node.data.trim().slice(0, 60));
      return {
        title: document.title, lang: document.documentElement.lang, heading: text(document, "h1"),
        cards: cards.map(li => ({ href: li.querySelector("a.btn")?.getAttribute("href"), kind: li.dataset.access || li.dataset.kind, title: text(li, ".m-title"), about: text(li, ".m-desc"), meta: text(li, ".m-meta"), start: text(li, ".m-start") })),
        catalogueHeading: text(document, "#lectures h2"),
        groups: [...document.querySelectorAll("#lectures .fold")].map(el => [el.id, el.querySelectorAll(".mats > li").length, parseInt(text(el, ".cnt"), 10)]),
        filters: Object.fromEntries([...document.querySelectorAll("a[data-only]")].map(el => [el.dataset.only, +el.textContent.match(/\d+/)])),
        tasks: Object.fromEntries([...document.querySelectorAll(".task")].map(el => [el.dataset.task, {
          steps: [...el.querySelectorAll(".steps .btn")].map(a => a.getAttribute("href")), more: [...el.querySelectorAll(".more li a")].map(a => a.getAttribute("href")),
          empty: [...el.querySelectorAll(".steps > li")].filter(li => !li.querySelector(".m-goal")?.textContent.trim() || !li.querySelector(".m-meta")?.textContent.trim()).length }])),
        path: hrefs("#learning-paths .steps .btn"),
        ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map(el => { try { return JSON.parse(el.textContent); } catch { return null; } }),
        ids: [...document.querySelectorAll("[id]")].map(el => el.id), inner: hrefs('a[href^="#"]').map(href => decodeURIComponent(href.slice(1))),
        svgs: [...document.querySelectorAll("svg")].filter(el => !el.hasAttribute("aria-hidden") && !el.hasAttribute("role")).length,
        newSite: hrefs(".site-footer a").filter(href => /\/new\/(?:ru\/)?$/.test(href)).length, newSiteAbove: hrefs("header a, main a").filter(href => /\/new\//.test(href)).length,
        map: hrefs('#lectures a[href*="course-map"]'), visible: document.body.innerText,
        controls: [...document.querySelectorAll("a, button")].filter(el => !el.closest("#about, #contacts")).map(el => el.textContent.trim()),
        russian: russian.slice(0, 5),
      };
    });

    check(`${lang}: page language`, r.lang === lang, r.lang);
    check(`${lang}: title and heading are in the page language`, /[А-я]/.test(r.title) === (lang === "ru") && /[А-я]/.test(r.heading) === (lang === "ru"), [r.title, r.heading]);
    const urls = lectures.map(item => item.url).sort();
    check(`${lang}: every registry material has exactly one card`, JSON.stringify(r.cards.map(card => card.href).sort()) === JSON.stringify(urls),
      { cards: r.cards.length, registry: urls.length, missing: urls.filter(url => !r.cards.some(card => card.href === url)) });
    const byUrl = new Map(lectures.map(item => [item.url, item]));
    const wrongKind = r.cards.filter(card => byUrl.has(card.href) && card.kind !== kindOf(byUrl.get(card.href))).map(card => [host(card.href), card.kind]);
    check(`${lang}: card kinds equal the registry`, wrongKind.length === 0, wrongKind);
    const thin = r.cards.filter(card => card.title.length < 5 || card.about.length < 20 || card.start.length < 10 || (card.meta.match(/·/g) || []).length < 1).map(card => host(card.href));
    check(`${lang}: every card has a title, description, kind, language and a first action`, thin.length === 0, thin);
    const noTime = r.cards.filter(card => { const item = byUrl.get(card.href); return item?.time && !card.meta.includes(lang === "ru" ? item.time : item.timeEn); }).map(card => [host(card.href), card.meta]);
    check(`${lang}: every card says how long it takes, as in the registry`, lectures.filter(item => item.time && item.timeEn).length > lectures.length - 5 && noTime.length === 0, noTime);
    check(`${lang}: the catalogue heading names the number of materials`, Number(r.catalogueHeading.match(/\d+/)) === lectures.length, r.catalogueHeading);
    check(`${lang}: groups add up, name their size and hold at most eight cards`, r.groups.length >= 5 && r.groups.reduce((sum, [, n]) => sum + n, 0) === lectures.length && r.groups.every(([, n, named]) => n === named && n <= 8), r.groups);
    check(`${lang}: “Show only” has four kinds and names as many materials as it shows`, Object.keys(r.filters).sort().join() === "course,lecture,practice,reference" && Object.entries(r.filters).every(([kind, n]) => n === ofKind(kind).length), r.filters);

    for (const id of [...MAIN, ...OTHER]) {
      const want = taskMaterials(id), got = r.tasks[id];
      check(`${lang} ${id}: the list equals the registry`, !!got && want.steps.length > 0 && JSON.stringify(got.steps) === JSON.stringify(want.steps) && JSON.stringify(got.more) === JSON.stringify(want.more), { want: want.steps.map(host), got: got?.steps.map(host), more: got?.more.length });
      check(`${lang} ${id}: every step says what for and how long`, got?.empty === 0, String(got?.empty));
    }
    check(`${lang}: no lists besides the ten tasks`, Object.keys(r.tasks).length === 10, Object.keys(r.tasks));
    check(`${lang}: the study order has ten steps, all from the catalogue`, r.path.length === 10 && r.path.every(href => byUrl.has(href)), r.path);

    check(`${lang}: JSON-LD blocks parse`, r.ld.length > 0 && r.ld.every(Boolean));
    const nodes = r.ld.flatMap(block => block?.["@graph"] || [block]).filter(Boolean), of = type => nodes.filter(node => node["@type"] === type);
    check(`${lang}: one Person, one WebSite, one ItemList`, of("Person").length === 1 && of("WebSite").length === 1 && of("ItemList").length === 1, nodes.map(node => node["@type"]));
    const list = of("ItemList")[0], items = list?.itemListElement || [], url = item => item.item?.url || item.url, at = address => items.find(item => normalize(url(item)) === normalize(address));
    check(`${lang}: ItemList counts every material`, list?.numberOfItems === lectures.length && items.length === lectures.length && lectures.every(item => at(item.url)), { numberOfItems: list?.numberOfItems, items: items.length });
    check(`${lang}: ItemList positions are 1…N`, items.length > 0 && items.every((item, index) => item.position === index + 1));
    for (const [address, type] of LIST_TYPES) check(`${lang}: ItemList type of ${address} is ${type}`, at(address)?.item?.["@type"] === type, String(at(address)?.item?.["@type"]));
    check(`${lang}: ItemList provider is a Person, not an organization`, items.length > 0 && items.every(item => item.item?.provider?.["@type"] === "Person"), [...new Set(items.map(item => String(item.item?.provider?.["@type"])))]);

    check(`${lang}: no repeated id`, new Set(r.ids).size === r.ids.length, r.ids.filter((id, i) => r.ids.indexOf(id) !== i));
    check(`${lang}: inner links lead somewhere`, r.inner.length >= 15 && r.inner.every(id => r.ids.includes(id)), r.inner.filter(id => !r.ids.includes(id)));
    check(`${lang}: decorative pictures are hidden from screen readers`, r.svgs === 0, String(r.svgs));
    check(`${lang}: the new version of the site is linked once, in the footer`, r.newSite === 1 && r.newSiteAbove === 0, [r.newSite, r.newSiteAbove]);
    check(`${lang}: the course map link starts from the site root`, r.map.length === 1 && r.map[0] === (lang === "ru" ? "/ru/course-map.html" : "/course-map.html"), r.map);
    check(`${lang}: the former employer is absent from the rendered page`, r.visible.length > 5000 && !r.visible.includes(FORMER_EMPLOYER), String(r.visible.length));
    check(`${lang}: no long dash or arrows`, !/[—→←↑↓⇒➜]/.test(r.visible), r.visible.match(/.{0,30}[—→←↑↓⇒➜].{0,30}/)?.[0]);
    check(`${lang}: the regulator is named in full`, !/ФСТЭК(?! России)/i.test(r.visible.replace(/\s+/g, " ")) && !/\bFSTEC\b(?! of Russia)/i.test(r.visible.replace(/\s+/g, " ")), r.visible.replace(/\s+/g, " ").match(/.{0,30}(?:ФСТЭК(?! России)|\bFSTEC\b(?! of Russia)).{0,30}/i)?.[0]);
    const jargon = r.controls.filter(label => /артефакт|маршрут|rollback|finding|hardening|artefact/i.test(label) && !lectures.some(item => label.includes(item.title) || label.includes(item.titleEn)));
    check(`${lang}: no jargon and no bare “Learn more” on links and buttons`, r.controls.length > 100 && jargon.length === 0 && !r.controls.some(label => /^(?:Подробнее|Learn more|More)$/i.test(label)), jargon.slice(0, 3));
    if (lang === "en") check("en: no untranslated Russian text", r.russian.length === 0, r.russian);
    check(`${lang}: no script errors and no requests outside the site`, page.noise.length === 0, page.noise.slice(0, 3));
    await page.context().close();
  });
}

/** Первый экран: вопрос, поиск и дела видны без прокрутки, вопрос крупнее всего остального. */
async function firstScreen() {
  await eachLang(async lang => {
    for (const locale of ["en-US", "ru-RU"]) { // читающему по-русски английская страница показывает ещё одну строку сверху
      await eachSize(lang, async size => {
        const page = await open(lang, { size, locale }), n = `${lang} ${size.width}px ${locale}`;
        const r = await page.evaluate(() => {
          const boxes = selector => [...document.querySelectorAll(selector)].filter(el => el.checkVisibility()).map(el => { const b = el.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; });
          const px = el => parseFloat(getComputedStyle(el).fontSize);
          return { top: ["h1", "#ask", "#q", ".go"].map(selector => boxes(selector)[0]), buttons: boxes(".tbtn"), ask: px(document.querySelector("#ask")), hash: location.hash,
            biggest: Math.max(...[...document.querySelectorAll("body *")].filter(el => el.id !== "ask" && !el.closest("#ask") && el.checkVisibility() && el.getBoundingClientRect().top < innerHeight).map(px)) };
        });
        check(`${n}: heading, question, field and “Search” are on the first screen`, r.top.every(box => box && box[0] >= 0 && box[1] <= size.height), r.top);
        check(`${n}: five tasks are entirely on the first screen`, r.buttons.length === 6 && r.buttons.slice(0, 5).every(([, bottom]) => bottom <= size.height), r.buttons);
        check(`${n}: “Other topics” is near the first screen`, r.buttons.length === 6 && r.buttons[5][1] <= (isWide(size) ? 1 : 1.3) * size.height, r.buttons[5]);
        check(`${n}: the question is the largest text`, r.ask > r.biggest, [r.ask, r.biggest]);
        const state = await taskState(page, "start");
        if (isWide(size)) check(`${n}: the first list is open before any click`, isChosen(state, "start", lang) && state.othersSeen === 5 && r.hash === "", state);
        else check(`${n}: everything is folded on a phone`, state.lists.length === 0 && state.button.length === 0 && state.marks.length === 0, state);
        if (lang === "en") {
          const line = await page.evaluate(() => { const el = document.querySelector("#ruLine"); return { shown: !!el?.checkVisibility(), text: el?.innerText.trim() || "", href: el?.querySelector("a")?.getAttribute("href"), rows: el ? Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight) || 1) : 0 }; });
          if (locale === "ru-RU") check(`${n}: one line offers the Russian version`, line.shown && /Русская версия/.test(line.text) && !line.text.includes("\n") && line.href === "/ru/", line);
          else check(`${n}: no line about the Russian version`, !line.shown, line);
        }
        await page.context().close();
      });
    }
  });
}

/** Пути человека: одно нажатие – виден результат; «Назад» возвращает; второе нажатие открывает материал. */
async function tasks() {
  await eachLang(lang => eachSize(lang, async (size, n) => {
    const page = await open(lang, { size }), wide = isWide(size), start = base + ROUTE[lang];
    for (const id of [...MAIN, ...OTHER]) { // следующее дело – прямо из предыдущего
      await pick(page, id);
      const state = await taskState(page, id);
      check(`${n} ${id}: the chosen task, its heading and first material are in the window`, isChosen(state, id, lang), state);
      check(`${n} ${id}: focus moves to the list heading`, state.focus === id, state.focus);
      check(`${n} ${id}: every step of the list is seen`, same(state.steps, taskMaterials(id).steps), state.steps.map(host));
      if (wide && MAIN.includes(id)) check(`${n} ${id}: the other tasks stay in the window`, state.othersSeen === 5, String(state.othersSeen));
      if (FIRST_OF_TASK[id]) check(`${n} ${id}: ${FIRST_OF_TASK[id]} comes first`, host(state.href) === FIRST_OF_TASK[id], state.href);
    }
    for (const [reader, id, goal] of READERS) {
      await go(page, lang);
      await page.click(`.tbtn[data-go="${id}"]`);
      const two = await page.evaluate(task => [...document.querySelectorAll(`.task[data-task="${task}"] .steps .btn`)].filter(el => el.checkVisibility()).slice(0, 2).map(el => el.href), id);
      check(`${n}: the ${reader} opens ${goal} with the second click`, two.map(host).includes(goal), two);
    }

    await go(page, lang);
    await page.click('.tbtn[data-go="certify"]');
    await page.goBack();
    await settle(page);
    check(`${n}: Back after a task returns to the beginning`, page.url() === start && (await taskState(page, "start")).lists.join() === (wide ? "start" : ""), page.url());
    await page.goBack();
    check(`${n}: the second Back leaves the site`, page.url() === "about:blank", page.url());
    await page.goto(start);
    if (wide) {
      await page.click('.tbtn[data-go="start"]');
      await settle(page);
      await page.goBack();
      check(`${n}: clicking the open task adds no empty Back step`, page.url() === "about:blank", page.url());
    } else {
      await page.click('.tbtn[data-go="teach"]');
      await settle(page);
      await page.click('.tbtn[data-go="teach"]');
      await settle(page);
      check(`${n}: the second click folds the list`, (await taskState(page, "teach")).lists.length === 0);
      await page.click('.tbtn[data-go="teach"]');
      await settle(page);
      await page.click('.panel.on [data-act="back"]');
      await settle(page);
      check(`${n}: “Choose another task” folds the list and returns focus`, await page.evaluate(() => !document.querySelector(".panel.on") && !location.hash && document.activeElement.dataset.go === "teach"));
    }

    // Материал открывается, «Назад» показывает тот же список. Наружу страница обращается только по этому нажатию.
    await go(page, lang);
    await pick(page, "implement");
    check(`${n}: nothing is requested outside the site before a material is opened`, page.noise.length === 0, page.noise.slice(0, 3));
    await Promise.all([page.waitForURL("https://main-rbpo.pikov.expert/**"), page.click('.task[data-task="implement"] .steps .btn')]);
    await page.goBack();
    await settle(page);
    const again = await taskState(page, "implement");
    check(`${n}: Back from a material shows the same list`, again.lists.join() === "implement" && again.button.join() === "implement", again);

    // Раскрытое остаётся раскрытым, а нажатая ссылка – на том же месте окна.
    const [block] = await page.evaluate(() => [...document.querySelectorAll("#lectures .fold")].filter(el => el.querySelectorAll(".mats > li").length > 3).slice(1, 2).map(el => el.id));
    for (const [what, tail, unfold, link, list, want] of [
      ["a catalogue section", "", `#${block} > summary`, `#${block} .mats > li:nth-child(4) .btn`, `#${block} .mats > li .btn`, sectionsOf(lang, "").get(block)],
      ["“More on this topic”", "#implement", '.task[data-task="implement"] .more summary', '.task[data-task="implement"] .more li:last-child a', '.task[data-task="implement"] .more li a', taskMaterials("implement").more],
      ["the full list of results", `?q=${encodeURIComponent(LONG_ANSWER[lang])}`, "#moreResults", "#resultList > li:nth-child(12) .btn", "#resultList > li .btn", expectedRows(lang, LONG_ANSWER[lang]).filter(row => row !== "answer")],
    ]) {
      await go(page, lang, tail);
      await page.click(unfold);
      await settle(page);
      const place = () => page.evaluate(selector => { const el = document.querySelector(selector); return el?.checkVisibility() ? Math.round(el.getBoundingClientRect().top) : null; }, link);
      const seen = () => page.evaluate(selector => [...document.querySelectorAll(selector)].filter(seenByReader).map(el => el.getAttribute("href")).sort(), list);
      await page.evaluate(selector => document.querySelector(selector).scrollIntoView({ block: "center", behavior: "instant" }), link);
      await settle(page);
      const was = await place(), whole = await seen(), url = await page.getAttribute(link, "href");
      await Promise.all([page.waitForURL(address => normalize(address.href) === normalize(url)), page.click(link)]);
      await page.goBack();
      await settle(page);
      const now = await place();
      check(`${n}: Back keeps ${what} open and the link in its place`, was > 0 && now !== null && Math.abs(now - was) <= 2, { was, now });
      const back = await seen();
      check(`${n}: ${what} is complete before leaving and after Back`, same(whole, [...want].sort()) && same(back, whole), { want: want.length, before: whole.length, after: back.length });
    }
    await go(page, lang);
    check(`${n}: a new visit starts folded`, await page.evaluate(() => !document.querySelector("#lectures .fold[open], .more[open]")));
    await page.context().close();
  }));
}

/** Поиск на странице: что видно после ввода и «Найти», порядок, пустой ответ, фильтры. */
async function search() {
  await eachLang(lang => eachSize(lang, async (size, n) => {
    const page = await open(lang, { size }), wide = isWide(size), start = base + ROUTE[lang];
    // Название дела, набранное как на кнопке или закладке, открывает материалы этого дела.
    const named = await page.evaluate(() => [
      ...[...document.querySelectorAll('.tbtn:not([data-go="others"]) :is(.t-name, .t-why)')].map(el => [el.closest(".tbtn").dataset.go, el.textContent]),
      ...[...document.querySelectorAll(".tab")].map(el => [el.hash.slice(1), el.textContent]), ...[...document.querySelectorAll(".task")].map(el => [el.dataset.task, el.dataset.name]),
    ].map(([id, text]) => { const found = window.peSearch(text.replaceAll("\u00a0", " ")); return { id, text, task: found.task, first: found.list[0]?.url }; }));
    check(`${n}: the name of a task finds that task`, named.length === 25 && named.every(row => row.task === row.id && row.first === taskMaterials(row.id).steps[0]), named.filter(row => row.task !== row.id).concat(named.length));
    await page.click("#q");
    await page.keyboard.type("SBOM", { delay: 30 });
    await page.waitForFunction(() => !document.querySelector("#results").hidden && document.querySelector("#q").value === "SBOM" && document.querySelector("#resultHead").textContent.includes("SBOM"), null, { timeout: 5000 }).catch(error => check(`${n}: results appear while typing`, false, error.message));
    await settle(page);
    let r = await page.evaluate(() => ({ title: document.querySelector("#resultList .m-title")?.getBoundingClientRect().bottom, head: document.querySelector("#resultHead").textContent, live: document.querySelector("#live").textContent, polite: document.querySelector("#live").getAttribute("aria-live"), field: document.querySelector("#q").getBoundingClientRect().top - underHeader() }));
    // на телефоне нижнюю половину окна закрывает клавиатура: остаются верхние 420 px
    check(`${n}: typing shows the number and the first title`, /\d/.test(r.head) && r.live === r.head && r.polite === "polite" && r.field >= 0 && r.title <= (wide ? size.height : 420), r);
    await page.click(".go");
    await settle(page);
    r = await page.evaluate(() => ({ focus: document.activeElement.id, open: document.querySelector("#resultList .btn")?.getBoundingClientRect().bottom, tasks: document.querySelector("#tasks").checkVisibility() }));
    check(`${n}: “Search” shows the first material with its button`, r.focus === "resultHead" && r.open <= size.height && !r.tasks, r);
    // Исправленный запрос произносится вместе с числом найденного: при вводе, и больше ни разу – «Найти» его не повторяет.
    const [typo, right] = lang === "ru" ? ["рпбо", "рбпо"] : ["statci analysis", "static analysis"];
    await go(page, lang);
    await page.evaluate(() => { window.spoken = []; new MutationObserver(() => spoken.push(document.querySelector("#live").textContent)).observe(document.querySelector("#live"), { childList: true, characterData: true, subtree: true }); });
    await page.fill("#q", typo);
    await page.waitForFunction(() => spoken.length > 0, null, { timeout: 5000 }).catch(error => check(`${n}: a repaired query is spoken`, false, error.message));
    await page.press("#q", "Enter");
    await settle(page);
    const said = await page.evaluate(() => ({ spoken, head: document.querySelector("#resultHead").textContent, note: document.querySelector("#resultNote").textContent }));
    check(`${n}: the live region names the repaired query, once`, said.spoken.length === 1 && said.spoken[0] === `${said.head}. ${said.note}` && said.head.includes(typo) && said.note.includes(right), said);
    await page.goBack();
    await settle(page);
    check(`${n}: Back after a search returns the tasks`, await page.evaluate(() => document.querySelector("#results").hidden && !document.querySelector("#q").value && document.querySelector("#tasks").checkVisibility()));

    await go(page, lang, "?q=SBOM");
    check(`${n}: a ?q= link opens the results`, await page.evaluate(() => document.querySelector("#q").value === "SBOM" && !document.querySelector("#results").hidden) && host((await answer(page))[0]) === "kapo");
    await page.click(".brand");
    await settle(page);
    check(`${n}: the logo resets the search`, page.url() === start && await page.evaluate(() => document.querySelector("#results").hidden), page.url());

    // Сначала видно шесть результатов, остальные – после нажатия на «Показать ещё».
    // Какие это результаты, считает движок по реестру, поэтому потеря любой строки видна и до нажатия, и после него.
    const many = expectedRows(lang, LONG_ANSWER[lang]), few = expectedRows(lang, SHORT_ANSWER);
    if (many.length < 8 || !few.length || few.length > 6) cannot(`LONG_ANSWER и SHORT_ANSWER: в ответах ${many.length} и ${few.length} строк, а нужно не меньше восьми и от одной до шести`);
    await go(page, lang, `?q=${encodeURIComponent(LONG_ANSWER[lang])}`);
    const caption = TEXTS.pages[lang].script.more.replace("{n}", many.length - 6);
    let list = await resultRows(page);
    check(`${n}: six results at first, the button names how many are left`, same(list.rows, many) && list.shown.every((shown, i) => shown === i < 6) && list.button && list.label === caption, rowsGap(list, many));
    await page.click("#moreResults");
    list = await resultRows(page);
    check(`${n}: the button shows the rest and moves on to the seventh result`, same(list.rows, many) && list.shown.every(Boolean) && !list.button && list.focus === 6, rowsGap(list, many));
    await find(page, SHORT_ANSWER);
    list = await resultRows(page);
    check(`${n}: a short answer is shown whole, without the button`, same(list.rows, few) && list.shown.every(Boolean) && !list.button, rowsGap(list, few));

    await find(page, CERTIFY_QUERY[lang]);
    await settle(page);
    r = await page.evaluate(() => ({ task: document.querySelector("#taskHint .btn").getBoundingClientRect().bottom, open: document.querySelector("#resultList .btn").getBoundingClientRect().bottom }));
    check(`${n}: a task and the first material are both in the window`, r.task > 0 && r.task < r.open && r.open <= size.height, r);
    if (r.task > 0) {
      await page.click("#taskHint .btn");
      await settle(page);
      const state = await taskState(page, "certify");
      check(`${n}: “Show” opens the task`, isChosen(state, "certify", lang) && state.focus === "certify", state);
      await page.goBack();
      await settle(page);
      check(`${n}: Back from the task returns the results`, await page.inputValue("#q") === CERTIFY_QUERY[lang] && await page.evaluate(() => !document.querySelector("#results").hidden));
    }

    await go(page, lang);
    await page.click('a[data-only="lecture"]');
    await settle(page);
    r = await page.evaluate(() => ({ kinds: [...document.querySelectorAll("#resultList > li")].map(li => li.dataset.kind), head: document.querySelector("#resultHead").getBoundingClientRect().top - underHeader() }));
    check(`${n}: “Show only: lectures”`, r.kinds.length === ofKind("lecture").length && r.kinds.every(kind => kind === "lecture") && r.head >= 0 && r.head < size.height, { shown: r.kinds.length, head: r.head });
    // Ответ на странице всегда о том, что сейчас в поле.
    const now = () => page.evaluate(() => ({ field: document.querySelector("#q").value, query: new URLSearchParams(location.search).get("q") || "", kind: new URLSearchParams(location.search).get("kind") || "", open: !document.querySelector("#results").hidden, rows: [...document.querySelectorAll("#resultList > li[data-kind]")].map(li => li.dataset.access || li.dataset.kind), head: document.querySelector("#resultHead").textContent, note: document.querySelector("#resultNote").checkVisibility() ? document.querySelector("#resultNote").textContent : "", answer: document.querySelector("#resultList .answer")?.textContent || "" }));
    await find(page, "sbom");
    await page.fill("#q", "s");
    await page.waitForFunction(() => document.querySelector("#results").hidden, null, { timeout: 3000 }).catch(() => {});
    let s = await now();
    check(`${n}: one letter left – the old results are gone, the letter stays`, s.field === "s" && !s.query && !s.open, s);
    await find(page, "sbom");
    await page.fill("#q", "");
    await page.press("#q", "Enter");
    s = await now();
    check(`${n}: an empty field and Enter – the old results are gone`, !s.query && !s.open, s);
    await find(page, "sbom");
    await page.fill("#q", "s");
    await page.press("#q", "Enter");
    s = await now();
    check(`${n}: one letter and Enter at once – the same as one letter`, s.field === "s" && !s.query && !s.open, s);
    await go(page, lang);
    await page.click('a[data-only="course"]');
    await page.fill("#q", "SBOM");
    await page.waitForFunction(() => new URLSearchParams(location.search).get("q") === "SBOM", null, { timeout: 5000 }).catch(error => check(`${n}: the query gets into the address after a kind`, false, error.message));
    s = await now();
    check(`${n}: typing keeps the chosen kind`, s.kind === "course" && s.rows.length > 0 && s.rows.every(kind => kind === "course" || kind === "programme") && s.note.length > 30, s);
    await page.fill("#q", "");
    await page.waitForFunction(() => !new URLSearchParams(location.search).get("q"), null, { timeout: 5000 }).catch(error => check(`${n}: the query leaves the address`, false, error.message));
    s = await now();
    check(`${n}: an emptied field returns the whole chosen kind`, s.kind === "course" && s.open && s.rows.length === ofKind("course").length, s);
    await go(page, lang, "?q=SBOM&kind=course");
    s = await now();
    check(`${n}: a query with a kind says that not everything is shown`, s.rows.length > 0 && s.rows.length < 8 && s.rows.every(kind => kind === "course" || kind === "programme") && s.note.length > 30, s);
    await page.click(".go");
    s = await now();
    check(`${n}: “Search” then shows every kind`, s.query === "SBOM" && !s.kind && new Set(s.rows).size > 1 && !s.note, s);
    // Поле принимает 120 знаков, и запрос из адреса обрезается до них же.
    const long = "sbom".repeat(50);
    await go(page, lang, `?q=${long}`);
    s = await now();
    check(`${n}: a long query from the address is cut to 120 characters`, s.open && s.field === long.slice(0, 120) && !s.head.includes(long.slice(0, 121)), { field: s.field.length, head: s.head.length });
    await go(page, lang, `?q=${encodeURIComponent("курсы по гост 56939")}&kind=reference`);
    s = await now();
    check(`${n}: the study order is not an answer about references`, !(await page.locator('#resultList a[href="#learning-paths"]').count()) && s.rows.every(kind => kind === "reference") && !/\D1$/.test(s.head), s);
    const questions = await page.evaluate(() => [...document.querySelectorAll(".faq .fold h3")].map(el => el.textContent.replaceAll("\u00a0", " ")));
    for (const question of questions) {
      await find(page, question);
      s = await now();
      check(`${n}: the question “${question}” shows its answer`, s.open && s.answer.length > 40 && (s.rows.length ? s.answer.includes(question.slice(0, 12)) : s.head.replaceAll("\u00a0", " ") === question), s);
    }
    check(`${n}: every question was asked`, questions.length >= 5, questions);
    check(`${n}: no script errors and no requests outside the site`, page.noise.length === 0, page.noise.slice(0, 3));

    if (size === scope.sizes[0]) { // порядок ответа от ширины окна не зависит
      await go(page, lang);
      for (const [query, want] of Object.entries(SEARCH[lang])) {
        const got = await find(page, query), all = await resultRows(page), rows = expectedRows(lang, query);
        check(`${lang}: “${query}” shows ${want} first`, want === COURSE_ROW ? got[0] === want : host(got[0] || "").startsWith(want), got.slice(0, 3));
        check(`${lang}: “${query}” gets every material the search finds`, same(all.rows, rows) && all.shown.every((shown, i) => shown === i < 6) && all.button === rows.length > 6, rowsGap(all, rows));
      }
      for (const query of ["zzqq", lang === "ru" ? "курсы xyzzy" : "course xyzzy"]) {
        const got = await find(page, query);
        check(`${lang}: nonsense “${query}” finds nothing and offers the tasks`, got.length === 0 && await page.locator("#tasks").isVisible(), got.slice(0, 3));
      }
      await find(page, lang === "ru" ? "курсы" : "courses");
      const kinds = await page.evaluate(() => [...document.querySelectorAll("#resultList > li")].map(li => li.dataset.access || li.dataset.kind).filter(Boolean));
      check(`${lang}: the word “courses” puts programmes after open courses`, kinds.length === ofKind("course").length && programmesLast(kinds), kinds);
      for (const [query, want] of Object.entries(TASK_OF_QUERY[lang])) {
        await find(page, query);
        const got = await page.evaluate(() => (document.querySelector("#taskHint").checkVisibility() ? document.querySelector("#taskHint button").dataset.task : ""));
        check(`${lang}: “${query}” offers the task “${want}”`, got === want, got);
      }
      if (lang === "en") {
        await find(page, "категорирование кии");
        const link = await page.evaluate(() => { const el = document.querySelector("#askRu"), url = new URL(el.href); return el.checkVisibility() ? [url.pathname, url.searchParams.get("q")].join(" ") : ""; });
        check("en: a Russian query offers the same search on the Russian page", link === "/ru/ категорирование кии", link);
      }
      await labels(lang);
    }
    await page.context().close();
  }));
}
/** Подписи для app.js: каждая показывается в своём случае, и подставляются в неё ровно те слова, которые разрешает SCRIPT_LABELS. */
async function labels(lang) {
  const slots = ["q", "n", "word", "kind"], found = new Map();
  // Вместо подписи – её имя и все слова сразу. Чего app.js в эту подпись не передаёт, то он показывает как undefined.
  const probe = (_, start, json, end) => { const { kinds, ...said } = JSON.parse(json); return start + JSON.stringify({ kinds, ...Object.fromEntries(Object.keys(said).map(name => [name, `${name}: ${slots.map(slot => `${slot}=[{${slot}}]`).join(" ")}`])) }) + end; };
  const page = await open(lang, { rewrite: html => html.replace(/(<script type="application\/json" id="texts">)([\s\S]*?)(<\/script>)/, probe) });
  const read = async () => {
    const said = await page.evaluate(() => [...["#resultHead", "#resultNote", "#moreResults", "#allBtn"].map(id => document.querySelector(id).textContent), document.querySelector("#themeBtn").getAttribute("aria-label")].join(" "));
    for (const [, name, ...values] of said.matchAll(/(\w+): q=\[(.*?)\] n=\[(.*?)\] word=\[(.*?)\] kind=\[(.*?)\]/g)) {
      const given = slots.filter((slot, i) => values[i] !== "undefined" && values[i] !== `{${slot}}`).join(" ");
      found.set(name, (found.get(name) ?? new Set()).add(given));
    }
  };
  // Найдено, найдено много, ничего на одно слово и на два, не все слова, опечатка, одна буква, вид без запроса и с запросом.
  for (const tail of ["", "?q=sbom", `?q=${encodeURIComponent(LONG_ANSWER[lang])}`, "?q=zzqq", "?q=zzqq xyzzy", "?q=sbom xyzzy", "?q=statci analysis", "?q=s", "?kind=course", "?q=sbom&kind=course"]) {
    await go(page, lang, tail);
    await read();
  }
  await page.click("#allBtn");
  await page.click("#themeBtn");
  await read();
  const wrong = [...new Set([...Object.keys(SCRIPT_LABELS), ...found.keys()])].filter(name => !same([...(found.get(name) ?? [])], [SCRIPT_LABELS[name]?.join(" ")])).map(name => ({ label: name, gets: [...(found.get(name) ?? ["never shown"])], allowed: SCRIPT_LABELS[name] }));
  check(`${lang}: every label is shown and gets exactly the words it may use`, found.size > 0 && wrong.length === 0, wrong);
  check(`${lang}: labels – no script errors`, page.noise.length === 0, page.noise.slice(0, 3));
  await page.context().close();
}

/** Прежние адреса: сохранённые ссылки открывают то же место, чужие параметры не теряются. */
async function addresses() {
  await eachLang(lang => eachSize(lang, async (size, n) => {
    const page = await open(lang, { size });
    for (const kind of ["course", "lecture", "practice", "reference"]) {
      const want = ofKind(kind);
      await go(page, lang, `?kind=${kind}`);
      const r = await page.evaluate(() => ({ head: document.querySelector("#resultHead").textContent, links: [...document.querySelectorAll("#resultList > li")].map(li => [li.querySelector("a.btn").href, li.dataset.access || li.dataset.kind]), hidden: document.querySelector("#results").hidden }));
      check(`${n}: ?kind=${kind} shows ${want.length}, programmes last`, !r.hidden && Number(r.head.match(/\d+/)) === want.length && r.links.map(([href]) => href).sort().join() === want.map(item => item.url).sort().join() && programmesLast(r.links.map(([, value]) => value)), { head: r.head, shown: r.links.length, kinds: r.links.map(([, value]) => value) });
    }
    for (const id of OLD_SECTIONS) {
      await go(page, lang, `#${id}`);
      const r = await page.evaluate(name => { const el = document.getElementById(name); return el && { top: Math.round(el.getBoundingClientRect().top - underHeader()), cards: [...el.querySelectorAll(".mats > li")].filter(li => li.checkVisibility()).length, folded: el.matches("details") && !el.open }; }, id);
      check(`${n}: #${id} is in the window and unfolded`, !!r && r.top >= 0 && r.top < 220 && !r.folded && r.cards > 0, r);
    }
    for (const id of OLD_ANCHORS) {
      await go(page, lang, `#${id}`);
      const top = await page.evaluate(name => document.getElementById(name)?.getBoundingClientRect().top - underHeader(), id);
      // контакты – последние на странице, ниже листать некуда, поэтому на высоком экране они стоят в нижней половине
      check(`${n}: #${id} is in the window`, top >= -2 && top < (id === "contacts" ? .8 : .5) * size.height, String(top));
    }
    for (const id of ["check-code", "law"]) {
      await go(page, lang, `#${id}`);
      const state = await taskState(page, id);
      check(`${n}: a link to #${id} shows its list`, isChosen(state, id, lang), state);
    }
    // Та же ссылка, когда картинка грузится долго: до конца загрузки браузер сам держит якорь у верхнего края.
    {
      const slow = await open(lang, { size }), held = [];
      await slow.context().route("**/photo.jpg", route => { held.push(route); });
      await slow.goto("about:blank");
      await slow.goto(`${base}${ROUTE[lang]}#check-code`, { waitUntil: "domcontentloaded" });
      await settle(slow);
      const ready = await slow.evaluate(() => document.readyState);
      for (const route of held) await route.abort();
      await slow.waitForLoadState("load");
      await settle(slow);
      const state = await taskState(slow, "check-code");
      check(`${n}: the link works while the page is still loading`, ready !== "complete" && held.length > 0 && isChosen(state, "check-code", lang), { ready, held: held.length, ...state });
      await slow.context().close();
    }

    // «Назад» и «Вперёд» внутри страницы возвращают и раскрытые разделы.
    await go(page, lang);
    const unfolded = () => page.evaluate(() => [...document.querySelectorAll(".fold")].filter(el => el.open).map(el => el.id).join());
    const fold = async (id, open) => { await page.evaluate(([name, value]) => { document.getElementById(name).open = value; }, [id, open]); await settle(page); };
    await fold("cat-os", true);
    await pick(page, "certify");
    await fold("cat-os", false);
    await fold("faq-reuse", true);
    await page.goBack();
    await settle(page);
    const back = await unfolded();
    await page.goForward();
    await settle(page);
    const forward = await unfolded();
    check(`${n}: Back and Forward return what was unfolded`, back === "cat-os" && forward === "faq-reuse", { back, forward });

    // Нетронутая страница – тоже место в истории: «Назад» из поиска возвращает её свёрнутой.
    await go(page, lang);
    const clean = await unfolded();
    await find(page, "sbom");
    await fold("cat-os", true);
    await page.goBack();
    await settle(page);
    const untouched = await unfolded();
    await page.goForward();
    await settle(page);
    check(`${n}: Back returns the untouched page, Forward the unfolded section`, clean === "" && untouched === "" && await unfolded() === "cat-os", { clean, untouched });

    // Чужие параметры: метки рекламы живут при вводе, выборе вида, выборе дела и смене языка.
    await go(page, lang, "?utm_source=mail&utm_campaign=a%20b#about");
    const kept = () => page.evaluate(() => { const p = new URLSearchParams(location.search); return p.get("utm_source") === "mail" && p.get("utm_campaign") === "a b"; });
    check(`${n}: utm_* is kept on load`, await kept(), page.url());
    await page.fill("#q", "SBOM");
    await page.waitForFunction(() => new URLSearchParams(location.search).get("q") === "SBOM", null, { timeout: 5000 }).catch(error => check(`${n}: the query gets into the address`, false, error.message));
    check(`${n}: utm_* is kept while typing`, await kept(), page.url());
    await page.click('a[data-only="course"]');
    check(`${n}: utm_* is kept when a kind is chosen`, await kept() && new URL(page.url()).searchParams.get("kind") === "course", page.url());
    await page.click('#results [data-act="tasks"]');
    await page.click('.tbtn[data-go="certify"]');
    check(`${n}: utm_* is kept when a task is chosen`, await kept() && new URL(page.url()).hash === "#certify", page.url());
    const other = lang === "ru" ? "/" : "/ru/";
    for (const tail of ["?q=SBOM", "?kind=course", "#certify", "?q=SBOM&kind=course"]) {
      await go(page, lang, tail);
      const link = await page.evaluate(() => { const el = document.querySelector("#langLink"); return el.href.replace(location.origin, ""); });
      check(`${n}: the language link keeps ${tail}`, link === other + tail, link);
    }

    // Посещение считается один раз, даже если прежняя ссылка ?lang= сразу уводит на страницу другого языка.
    if (size === scope.sizes[0]) {
      const visit = await open(lang, { size }), next = lang === "ru" ? "en" : "ru";
      await visit.context().addInitScript(() => { window.ym = (id, action) => { if (action === "init") sessionStorage.visits = Number(sessionStorage.visits || 0) + 1; }; });
      for (const [what, tail, target] of [["an ordinary visit", "?utm_source=mail", lang], [`?lang=${next}`, `?lang=${next}&utm_source=mail`, next]]) {
        await visit.goto("about:blank");
        await visit.goto(base + ROUTE[lang] + tail, { waitUntil: "commit" });
        await visit.waitForURL(`${base}${ROUTE[target]}?utm_source=mail`, { waitUntil: "load" });
        const visits = await visit.evaluate(() => { const count = Number(sessionStorage.visits || 0); sessionStorage.clear(); return count; });
        check(`${lang}: ${what} is counted as one visit`, visits === 1, String(visits));
      }
      await visit.context().close();
    }
    check(`${n}: no script errors and no requests outside the site`, page.noise.length === 0, page.noise.slice(0, 3));
    await page.context().close();
  }));
}

/** Вид: тема по часам и по кнопке, контраст в обеих темах, системные цвета, печать, запрет движения, яркость кнопок. */
async function appearance() {
  await eachLang(async lang => {
    const page = await open(lang, { colorScheme: "dark" });
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    // Часы Москвы: ночь с 20:00 до 07:00, настройка системы намеренно противоположная.
    for (const [clock, want] of [["12:00", "light"], ["19:59", "light"], ["20:00", "dark"], ["06:59", "dark"], ["07:00", "light"]]) {
      await page.emulateMedia({ colorScheme: want === "dark" ? "light" : "dark" });
      await page.clock.setFixedTime(new Date(`2026-12-27T${clock}:00+03:00`));
      await go(page, lang);
      check(`${lang}: at ${clock} the theme is ${want}`, await theme() === want, await theme());
    }
    await page.clock.setFixedTime(new Date("2026-12-27T12:00:00+03:00"));
    await go(page, lang);
    await page.click("#themeBtn");
    await page.reload();
    check(`${lang}: the chosen theme survives a reload`, await theme() === "dark", await theme());
    await page.clock.setFixedTime(new Date("2026-12-28T12:00:00+03:00"));
    await page.reload();
    check(`${lang}: after the next change of day and night the clock decides again`, await theme() === "light", await theme());
    // Выбор живёт до ближайших 07:00 или 20:00, дальше снова решают часы. [когда выбрана, какая, что потом]
    for (const [when, chosen, later] of [
      ["28 21:00", "light", [["29 06:59", "light"], ["29 12:00", "light"], ["29 20:00", "dark"]]],
      ["28 21:00", "dark", [["29 06:59", "dark"], ["29 07:00", "light"], ["29 12:00", "light"]]],
      ["28 03:00", "light", [["28 06:59", "light"], ["28 20:00", "dark"]]],
      ["28 03:00", "dark", [["28 07:00", "light"]]],
      ["28 12:00", "dark", [["28 19:59", "dark"], ["29 07:00", "light"]]],
      ["28 12:00", "light", [["28 19:59", "light"], ["28 20:00", "dark"]]],
    ]) {
      const set = clock => page.clock.setFixedTime(new Date(`2026-12-${clock.replace(" ", "T")}:00+03:00`));
      await page.evaluate(() => localStorage.clear());
      await set(when);
      await go(page, lang);
      const clicks = await theme() === chosen ? 2 : 1; // та тема, что уже стоит по часам, выбирается двумя нажатиями
      for (let click = 0; click < clicks; click++) await page.click("#themeBtn");
      for (const [clock, want] of later) {
        await set(clock);
        await page.reload();
        check(`${lang}: ${chosen} chosen on ${when}, on ${clock} the theme is ${want}`, await theme() === want, await theme());
      }
    }
    await page.context().close();

    const sheet = await open(lang);
    for (const value of ["light", "dark"]) {
      for (const size of scope.sizes) {
        await sheet.setViewportSize(size);
        for (const tail of ["", `?q=${encodeURIComponent(lang === "ru" ? "рбпо" : "gost")}`, `?q=${encodeURIComponent(CERTIFY_QUERY[lang])}`, ...(isWide(size) ? ["#implement", "#certify", "#check-code", "#teach", "#law"] : ["#systems"])]) {
          await go(sheet, lang, tail);
          await setTheme(sheet, value);
          await openDetails(sheet);
          await still(sheet);
          const r = await sheet.evaluate(CONTRAST), n = `${lang} ${value} ${size.width}px ${tail || "start"}`;
          check(`${n}: text 4.5:1, control edges 3:1`, r.texts > 200 && r.controls > 20 && r.onGradient > 5 && r.bad.length === 0, r);
          checkSections(n, await sheet.evaluate(SECTIONS), lang, taskAt(tail, size));
        }
      }
    }
    // Раздел раскрыли, свернули, сменили тему и раскрыли снова: у свёрнутого цвета меняются только при раскрытии.
    // Раскрытие и измерение – одно действие, поэтому начатый переход цвета виден на любой машине.
    // «Ещё по теме» видно только у выбранного дела, поэтому дела выбираются по очереди.
    // Каталог и ответы раскрываются и тогда, когда «Ещё по теме» нет ни у одного дела.
    await sheet.setViewportSize(DESK);
    const measured = new Set(), withMore = [...MAIN, ...OTHER].filter(id => taskMaterials(id).more.length);
    for (const task of withMore.length ? withMore : [MAIN[0]]) {
      await go(sheet, lang, task === "start" ? "" : `#${task}`);
      for (const value of ["light", "dark"]) {
        await setTheme(sheet, value === "dark" ? "light" : "dark");
        await openDetails(sheet);
        await still(sheet);
        await sheet.evaluate(() => document.querySelectorAll("details").forEach(item => { item.open = false; }));
        await setTheme(sheet, value);
        await still(sheet);
        const r = await sheet.evaluate(`document.querySelectorAll("details").forEach(item => { item.open = true; }); ({ fading: ${FADING}, sections: ${SECTIONS}, ...${CONTRAST} })`);
        check(`${lang} ${value} ${task}: labels are readable right after unfolding`, r.texts > 200 && r.bad.length === 0, r.bad);
        check(`${lang} ${value} ${task}: no colour in a section is still changing`, r.fading.length === 0, [r.fading.length, ...r.fading.slice(0, 4)]);
        checkSections(`${lang} ${value} ${task}`, r.sections, lang, task);
        r.sections.forEach(({ id }) => measured.add(id));
      }
    }
    const blocks = await sheet.evaluate(`[...document.querySelectorAll("details")].map(${NAME_OF})`);
    check(`${lang}: every block that unfolds was measured right after unfolding`, measured.size > 0 && blocks.length === measured.size && blocks.every(id => measured.has(id)), { blocks: blocks.length, measured: measured.size, missed: blocks.filter(id => !measured.has(id)) });
    notes.push(`${lang}: sections measured right after unfolding – ${measured.size} of ${blocks.length}`);
    const tokens = () => ["--bg", "--band", "--go", "--t1", "--hue"].map(name => getComputedStyle(document.documentElement).getPropertyValue(name).trim());
    await setTheme(sheet, "dark");
    const byButton = await sheet.evaluate(tokens);
    await setTheme(sheet, "light");
    const day = await sheet.evaluate(tokens);
    check(`${lang}: light and dark palettes differ`, byButton.every(Boolean) && byButton[0] !== day[0], [day, byButton]);
    await sheet.context().close();
    const plain = await open(lang, { javaScriptEnabled: false, colorScheme: "dark" });
    check(`${lang}: without scripts the dark system theme gives the same palette`, JSON.stringify(await plain.evaluate(tokens)) === JSON.stringify(byButton), byButton);
    await plain.context().close();

    const forced = await open(lang, { forcedColors: "active", tail: "#certify" });
    const frames = await forced.evaluate(() => [".tbtn", ".panel.on", ".panel.on .btn", ".go", ".t-sel"].filter(selector => { const el = [...document.querySelectorAll(selector)].find(x => x.checkVisibility()), s = el && getComputedStyle(el); return !s || s.borderTopStyle !== "solid" || parseFloat(s.borderTopWidth) < 1; }));
    check(`${lang}: with system colours frames keep the shapes`, frames.length === 0, frames);
    check(`${lang}: with system colours the chosen task is outlined`, await forced.evaluate(() => { const s = getComputedStyle(document.querySelector(".tbtn.on")); return s.outlineStyle === "solid" && parseFloat(s.outlineWidth) >= 3; }));
    await forced.context().close();

    const calm = await open(lang, { reducedMotion: "reduce" });
    const moving = await calm.evaluate(() => ({ scroll: getComputedStyle(document.documentElement).scrollBehavior, elements: [...document.querySelectorAll("body *")].filter(el => { const s = getComputedStyle(el); return s.transitionDuration.split(",").some(v => parseFloat(v) > 0) || s.animationName !== "none"; }).slice(0, 3).map(el => el.className || el.tagName) }));
    check(`${lang}: nothing moves when motion is turned off`, moving.scroll === "auto" && moving.elements.length === 0, moving);
    await calm.context().close();

    const paper = await open(lang, { tail: "#certify" });
    await setTheme(paper, "dark");
    await openDetails(paper);
    await paper.emulateMedia({ media: "print" });
    const ink = await paper.evaluate(PRINT);
    check(`${lang}: on paper every text is dark`, ink.texts > 200 && ink.pale.length === 0, ink);
    checkSections(`${lang} on paper`, await paper.evaluate(SECTIONS), lang, "certify");
    check(`${lang}: on paper there is the list and no search field`, !(await paper.locator("#finder").isVisible()) && await paper.locator(".panel.on .steps").isVisible());
    await paper.context().close();

    // Кнопки дел цветные и объёмные: доля насыщенных точек первого экрана и число заметных тонов.
    // Пороги – замеры выбранной страницы (0,42 и 0,55) с запасом около пятой части.
    for (const size of scope.sizes) {
      const vivid = await open(lang, { size });
      for (const value of ["light", "dark"]) {
        await setTheme(vivid, value);
        await still(vivid);
        const r = await look(await vivid.screenshot(), vividness);
        check(`${lang} ${size.width}px ${value}: the first screen stays colourful`, r.share >= VIVID_SHARE[`${isWide(size) ? "wide" : "phone"} ${value}`] && r.hues >= 4, r);
      }
      const shapes = await vivid.evaluate(() => ({ hues: new Set([...document.querySelectorAll(".tbtn")].map(el => getComputedStyle(el).getPropertyValue("--t1").trim())).size,
        flat: [...document.querySelectorAll(".tbtn")].filter(el => !getComputedStyle(el).backgroundImage.includes("gradient") || getComputedStyle(el).boxShadow === "none" || !(el.querySelector("svg.ic")?.getBoundingClientRect().width >= 40)).length }));
      check(`${lang} ${size.width}px: six tasks have six colours, a gradient, an edge and an icon`, shapes.hues === 6 && shapes.flat === 0, shapes);
      await vivid.context().close();
    }
  });
}
const VIVID_SHARE = { "wide light": .34, "wide dark": .34, "phone light": .45, "phone dark": .45 };

/** «Обо мне»: содержание на месте, колонки по ширине, подписи для программ чтения с экрана. */
async function about() {
  await eachLang(async lang => {
    const page = await open(lang, { tail: "#about" });
    for (const [size, columns] of [[{ width: 1920, height: 1080 }, 2], [{ width: 1366, height: 768 }, 2], [PHONE, 1]]) {
      for (const theme of ["light", "dark"]) {
        await page.setViewportSize(size);
        await setTheme(page, theme);
        const r = await page.evaluate(() => {
          const all = selector => [...document.querySelectorAll(`#about ${selector}`)], columnsOf = list => new Set(list.map(el => Math.round(el.getBoundingClientRect().left))).size;
          const drawn = list => list.every(el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; });
          const cards = all(".about-grid > .about-block"), groups = all(".education-group"), chips = all(".profile-chips > li, .standards-list > li");
          return {
            length: document.querySelector("#about").innerText.trim().length, cards: cards.length, cardsDrawn: drawn(cards), overflowing: cards.filter(el => el.scrollWidth > el.clientWidth + 1).length,
            columns: columnsOf(cards.filter(el => !el.classList.contains("about-block--wide"))), headings: cards.every(el => el.querySelector("h3")),
            groups: groups.length, groupsDrawn: drawn(groups), groupColumns: columnsOf(groups),
            labelled: groups.every(el => el.getAttribute("role") === "group" && document.getElementById(el.getAttribute("aria-labelledby"))?.textContent.trim()),
            chips: chips.length, chipsInside: chips.every(el => { const b = el.getBoundingClientRect(), p = el.parentElement.getBoundingClientRect(); return b.left >= p.left - 1 && b.right <= p.right + 1; }),
            photo: document.querySelector("#about img")?.naturalWidth > 0 || document.querySelector("#about img")?.loading === "lazy", contacts: ["about", "contacts"].map(id => [...document.querySelectorAll(`#${id} a`)].filter(el => seenByReader(el) && !el.closest("[inert]")).map(el => el.getAttribute("href"))),
          };
        });
        const n = `${lang} ${size.width}px ${theme}: about`;
        check(`${n} – the text is there`, r.length > 2500, String(r.length));
        check(`${n} – cards are drawn, headed and not overflowing`, r.cards >= 6 && r.cardsDrawn && r.headings && r.overflowing === 0, r);
        check(`${n} – ${columns} column(s) of cards and education`, r.columns === columns && r.groupColumns === columns, [r.columns, r.groupColumns]);
        check(`${n} – four labelled education groups`, r.groups === 4 && r.groupsDrawn && r.labelled, r.groups);
        check(`${n} – profile chips stay inside their lists`, r.chips >= 15 && r.chipsInside, r.chips);
        check(`${n} – e-mail and Telegram`, ["mailto:vitaly@pikov.expert", "https://t.me/UnderLineSecurity"].every(href => r.contacts.every(links => links.includes(href))), r.contacts);
      }
    }
    await page.context().close();
  });
}

/** Ширины 320–1920 и увеличение 200 %: ничего не уезжает вбок, слова целые, области нажатия крупные, шапка доступна. */
async function widths() {
  await eachLang(async lang => {
    const page = await open(lang);
    for (const tail of ["", `?q=${encodeURIComponent(CERTIFY_QUERY[lang])}`, "#certify", "#team"]) {
      await page.setViewportSize(DESK);
      await go(page, lang, tail);
      await openDetails(page);
      // по обе стороны каждой границы стилей: 370, 700, 960, 1180, 1240, 1699
      for (const width of [320, 370, 371, 390, 480, 700, 701, 768, 960, 961, 1024, 1180, 1181, 1240, 1241, 1366, 1440, 1699, 1700, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        const n = `${lang} ${width}px ${tail || "start"}`, side = await sideways(page), text = await brokenText(page);
        check(`${n}: nothing sticks out sideways`, fits(side), side);
        check(`${n}: words and labels are whole`, text.length === 0, text);
        checkSections(n, await page.evaluate(SECTIONS), lang, taskAt(tail, { width }));
        if (width <= 960) { const small = await smallTargets(page); check(`${n}: touch targets are large enough`, small.length === 0, small); }
      }
    }
    for (const width of [390, 375, 320]) {
      await page.setViewportSize({ width, height: 780 });
      await go(page, lang);
      const header = () => page.evaluate(() => {
        const inside = el => { const b = el.getBoundingClientRect(); return el.checkVisibility() && b.width > 0 && b.left >= -1 && b.right <= innerWidth + 1; };
        const link = document.querySelector("#langLink");
        return { controls: [...document.querySelectorAll(".site-header .hbtn:not(.find-btn)")].map(inside), label: [...link.querySelectorAll("span")].filter(el => el.checkVisibility()).map(el => el.textContent).join(""), aria: link.getAttribute("aria-label"), nav: [...document.querySelectorAll(".site-nav a")].filter(inside).length };
      });
      const closed = await header();
      check(`${lang} ${width}px: menu, language and theme are inside the header`, closed.controls.length === 3 && closed.controls.every(Boolean), closed);
      check(`${lang} ${width}px: the language link is short but has a full name`, closed.label === (lang === "ru" ? "EN" : "RU") && closed.aria?.length > 5, closed);
      await page.focus("#menuBtn");
      await page.keyboard.press("Enter");
      check(`${lang} ${width}px: the menu opens all five sections`, (await header()).nav === 5);
      await page.keyboard.press("Tab");
      check(`${lang} ${width}px: Tab goes from the menu button into the menu`, await page.evaluate(() => document.activeElement === document.querySelector(".site-nav a")));
      await page.click('.site-nav a[href="#about"]');
      await settle(page);
      check(`${lang} ${width}px: a phone reaches “About”`, await page.evaluate(() => { const top = document.querySelector("#about").getBoundingClientRect().top - underHeader(); return top >= -2 && top < innerHeight / 2; }));
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    await go(page, lang);
    check(`${lang}: a wide header shows the full language name and five sections`, await page.evaluate(want => { const link = document.querySelector("#langLink"); return [...link.querySelectorAll("span")].filter(el => el.checkVisibility()).map(el => el.textContent).join("") === want && [...document.querySelectorAll(".site-nav a")].filter(el => el.checkVisibility()).length === 5; }, lang === "ru" ? "English" : "Русский"));
    await page.context().close();
    // Увеличение 200 % на 1440×900 и 1280×720: странице достаётся половина ширины.
    for (const size of [{ width: 720, height: 450 }, { width: 640, height: 360 }]) {
      const zoomed = await open(lang, { size, deviceScaleFactor: 2 }), side = await sideways(zoomed);
      check(`${lang} zoom 200% (${size.width}): nothing sticks out sideways`, fits(side), side);
      await pick(zoomed, "check-code");
      const state = await taskState(zoomed, "check-code");
      check(`${lang} zoom 200% (${size.width}): the chosen task and its heading are in the window`, state.lists.join() === "check-code" && state.buttonSeen && state.headingSeen, state);
      await zoomed.context().close();
    }
  });
}

/** Шапка: остаётся сверху и ничего под собой не прячет, а кнопка поиска в ней появляется, когда поле ушло с экрана. */
async function header() {
  const LAPTOP = { width: 1366, height: 768 };
  const sizes = scope.sizes.flatMap(size => (size === DESK ? [DESK, LAPTOP] : [size]));
  const state = page => page.evaluate(() => {
    const bar = document.querySelector(".site-header"), box = bar.getBoundingClientRect(), find = document.querySelector(".find-btn");
    const controls = [...bar.querySelectorAll("a, button")].filter(el => el.checkVisibility({ visibilityProperty: true }));
    const hit = el => { const b = el.getBoundingClientRect(), x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!x && (el === x || el.contains(x)); };
    return { top: box.top, height: box.height, solid: !/^rgba\(.*, 0?\.?\d*\)$|transparent/.test(getComputedStyle(bar).backgroundColor), find: controls.includes(find), menu: Math.round(document.querySelector(".site-nav").getBoundingClientRect().left),
      controls: controls.length, dead: controls.filter(el => !hit(el)).map(el => el.textContent.trim() || el.id || el.className) };
  });
  const scroll = async (page, top) => { await page.evaluate(y => scrollTo({ top: y, behavior: "instant" }), top); await settle(page); };
  await eachLang(async lang => {
    for (const size of sizes) for (const theme of ["light", "dark"]) {
      const page = await open(lang, { size }), n = `${lang} ${size.width}px ${theme} header`, wide = isWide(size);
      await setTheme(page, theme);
      const before = await state(page);
      check(`${n}: no search button beside the field itself`, !before.find && before.dead.length === 0, before);
      for (const top of [2500, 1e6]) {
        await scroll(page, top);
        const now = await state(page);
        check(`${n}: stays at the top, solid and of the same height (${top})`, now.top === 0 && now.solid && now.height === before.height && now.height <= 60, now);
        check(`${n}: every control of the header can be pressed (${top})`, now.controls >= (wide ? 9 : 4) && now.dead.length === 0, now);
        check(`${n}: offers the search when the field is above the window (${top})`, now.find, now);
        if (wide) check(`${n}: the menu stays in its place (${top})`, now.menu === before.menu, [before.menu, now.menu]);
      }
      // Примеры под полем ещё видны, а самого поля уже нет. Пока видна хотя бы его нижняя полоска, кнопка не нужна.
      for (const [left, want] of [[-3, true], [6, false]]) {
        await scroll(page, 0);
        await scroll(page, await page.evaluate(rest => document.querySelector("#q").getBoundingClientRect().bottom - document.querySelector(".site-header").getBoundingClientRect().height - rest, left));
        const seen = await page.evaluate(() => ({ field: document.querySelector("#q").getBoundingClientRect().bottom - underHeader(), examples: document.querySelector(".examples").getBoundingClientRect().bottom - underHeader() }));
        const now = await state(page);
        check(`${n}: ${want ? "offers the search as soon as the field itself is hidden" : "no search button while a part of the field is seen"}`, Math.abs(seen.field - left) <= 1 && seen.examples > 20 && now.find === want && now.height === before.height, { ...seen, find: now.find, height: now.height });
      }
      // Кнопка с фокусом остаётся, и шапка от этого не растёт. Фокус ушёл – ушла и она.
      await scroll(page, 2500);
      await page.focus(".find-btn");
      await scroll(page, 0);
      const held = { ...await state(page), focus: await page.evaluate(() => document.activeElement.className) };
      check(`${n}: the search button stays while focus is on it`, held.find && held.focus.includes("find-btn") && held.height === before.height && held.dead.length === 0, held);
      await page.keyboard.press("Tab");
      const freed = await state(page);
      check(`${n}: the search button leaves together with focus`, !freed.find && freed.height === before.height && await page.evaluate(() => document.activeElement !== document.body), freed);
      await scroll(page, 2500);
      await page.click(".find-btn");
      await settle(page);
      const field = await page.evaluate(() => { const b = document.querySelector("#q").getBoundingClientRect(); return { focus: document.activeElement.id, top: b.top - underHeader(), bottom: b.bottom }; });
      check(`${n}: the search button puts the cursor into the field in the window`, field.focus === "q" && field.top >= 0 && field.bottom <= size.height, field);
      check(`${n}: the search button leaves when the field is back`, !(await state(page)).find);
      await page.context().close();
    }
    const page = await open(lang, { tail: `?q=${encodeURIComponent(LONG_ANSWER[lang])}` });
    await page.click("#moreResults");
    await scroll(page, 1200);
    await page.click(".find-btn");
    check(`${lang} header: the old query is selected, a new one replaces it`, await page.evaluate(() => { const q = document.querySelector("#q"); return q.value.length > 3 && q.selectionStart === 0 && q.selectionEnd === q.value.length; }));

    // Обратный ход клавишей Tab: браузер подводит каждый элемент к верхнему краю, где стоит шапка.
    await go(page, lang);
    await page.emulateMedia({ reducedMotion: "reduce" }); // без плавной прокрутки место видно сразу после нажатия
    await page.focus(".site-footer a");
    const hidden = [];
    let steps = 0;
    for (; steps < 60; steps++) {
      await page.keyboard.press("Shift+Tab");
      const at = await page.evaluate(() => { const el = document.activeElement, b = el.getBoundingClientRect(); return { name: (el.textContent || el.id).trim().slice(0, 40), inHeader: !!el.closest(".site-header"), top: Math.round(b.top - underHeader()), bottom: Math.round(b.bottom - innerHeight) }; });
      if (at.inHeader) break;
      if (at.top < 0 || at.bottom > 0) hidden.push(at);
    }
    check(`${lang} header: focus never hides under it`, steps > 30 && hidden.length === 0, { steps, hidden: hidden.slice(0, 3) });

    await page.setViewportSize({ width: 1000, height: 400 }); // так выглядит страница при большом увеличении
    await scroll(page, 1500);
    check(`${lang} header: a low window is left to the text`, await page.evaluate(() => document.querySelector(".site-header").getBoundingClientRect().bottom < 0));
    await page.setViewportSize(DESK);
    await page.emulateMedia({ media: "print" });
    check(`${lang} header: on paper it stands once, at the beginning`, await page.evaluate(() => getComputedStyle(document.querySelector(".site-header")).position === "static"));
    await page.context().close();

    if (!scope.sizes.includes(PHONE)) return;
    // Раскрытое меню закрыло бы поле, к которому ведут кнопка и «/».
    for (const size of [PHONE, { width: 390, height: 470 }]) for (const [way, act] of [["the search button", page => page.click(".find-btn")], ["“/”", page => page.keyboard.press("/")]]) for (const top of [2500, 1e6]) {
      const hand = await open(lang, { size });
      await scroll(hand, top);
      await hand.click("#menuBtn");
      const opened = await hand.evaluate(() => document.querySelector(".site-nav").checkVisibility() && document.querySelector("#menuBtn").getAttribute("aria-expanded") === "true");
      await act(hand);
      await settle(hand);
      const r = await hand.evaluate(() => { const b = document.querySelector("#q").getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + 3); return { focus: document.activeElement.id, menu: document.querySelector(".site-nav").checkVisibility(), expanded: document.querySelector("#menuBtn").getAttribute("aria-expanded"), top: b.top - underHeader(), bottom: b.bottom - innerHeight, covered: hit?.id !== "q" }; });
      check(`${lang} ${size.width}x${size.height} header: with the menu open, ${way} closes it and shows the field (${top})`, opened && r.focus === "q" && !r.menu && r.expanded === "false" && r.top >= 0 && r.bottom <= 0 && !r.covered, { opened, ...r });
      await hand.context().close();
    }
    const phone = await open(lang, { size: { width: 360, height: 480 } });
    await scroll(phone, 2500);
    await phone.click("#menuBtn");
    const menu = await phone.evaluate(() => {
      const nav = document.querySelector(".site-nav"), last = [...nav.querySelectorAll("a")].at(-1);
      last.scrollIntoView({ block: "nearest", behavior: "instant" });
      const b = last.getBoundingClientRect(), x = document.elementFromPoint(b.left + 20, b.top + b.height / 2);
      return { links: nav.querySelectorAll("a").length, bottom: nav.getBoundingClientRect().bottom - innerHeight, last: x === last };
    });
    check(`${lang} header: the open menu of a phone fits into the window to the last link`, menu.links === 5 && menu.bottom <= 0 && menu.last, menu);
    await phone.context().close();
  });
}

/** Без JavaScript: все материалы и списки в разметке, кнопки дел – обычные ссылки, нерабочего управления не видно. */
async function noScript() {
  await eachLang(lang => eachSize(lang, async (size, n) => {
    const context = await browser.newContext({ viewport: size, javaScriptEnabled: false });
    await context.route(url => url.origin !== base, route => route.abort());
    const page = await context.newPage();
    const response = await page.goto(base + ROUTE[lang], { waitUntil: "load" });
    if (response.status() !== 200) cannot(`${ROUTE[lang]} без JavaScript: ответ ${response.status()} ${await response.text()}`);
    const seen = selector => page.locator(`${selector}:visible`).count();
    check(`${n} no JS: every material is visible with its description`, await seen("#lectures .mats > li") === lectures.length && await seen("#lectures .mats .m-desc") === lectures.length, String(await seen("#lectures .mats > li")));
    const dead = await seen(":is(#finder, .find-btn, #themeBtn, #menuBtn, .back[type=button], .only, .t-sel, #results)");
    check(`${n} no JS: controls that need scripts are hidden`, dead === 0, String(dead));
    check(`${n} no JS: ten lists and the answers can be read`, await seen(".task") === 10 && await page.locator(".faq .a").count() >= 5);
    check(`${n} no JS: the language link works`, await page.locator("#langLink").getAttribute("href") === (lang === "ru" ? "/" : "/ru/"));
    const order = await page.evaluate(() => ({ buttons: Math.max(...[...document.querySelectorAll(".tbtn")].map(el => el.getBoundingClientRect().bottom)), lists: Math.min(...[...document.querySelectorAll(".panel")].map(el => el.getBoundingClientRect().top)) }));
    check(`${n} no JS: six buttons first, the lists below`, order.buttons < order.lists && order.buttons <= 1.3 * size.height, order);
    for (const id of ["implement", "teach"]) {
      await page.goto(base + ROUTE[lang]);
      await page.click(`.tbtn[data-go="${id}"]`);
      // причина: без сценариев страница не сообщает о конце прокрутки, поэтому место опрашивается снаружи
      let top = NaN, before;
      for (let i = 0; i < 40 && top !== before; i++) { before = top; await page.waitForTimeout(150); top = await page.evaluate(name => document.getElementById(name).getBoundingClientRect().top, id); }
      check(`${n} no JS: the button leads to its list “${id}”`, top >= 0 && top < size.height / 2 && await seen(`.task[data-task="${id}"] .steps .btn`) === taskMaterials(id).steps.length, String(top));
      if (isWide(size)) check(`${n} no JS: the name of the list “${id}” is in the window`, await page.evaluate(name => { const el = document.getElementById(name).closest(".panel").querySelector(".p-name"), b = el.getBoundingClientRect(); return el.checkVisibility() && b.top >= 0 && b.bottom <= innerHeight; }, id));
    }
    if (size === scope.sizes[0]) for (const width of [320, 700, 701, 768, 960, 961]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(base + ROUTE[lang], { waitUntil: "load" });
      const side = await sideways(page), text = await brokenText(page);
      check(`${lang} ${width}px no JS: nothing sticks out, labels are whole`, fits(side) && text.length === 0, { side, text });
    }
    await context.close();
  }));
}

/** Клавиатура: до дела доходит Tab, фокус виден, Enter открывает, Escape возвращает, «/» ставит курсор в поиск. */
async function keyboard() {
  const focus = page => page.evaluate(() => { const el = document.activeElement, s = getComputedStyle(el), b = el.getBoundingClientRect(); return { tag: el.tagName, id: el.id, go: el.dataset.go || "", href: el.href || "", seen: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2 && b.height > 0 }; });
  await eachLang(lang => eachSize(lang, async (size, name) => {
    for (const theme of ["light", "dark"]) {
      const page = await open(lang, { size }), n = `${name} ${theme} keyboard`;
      await setTheme(page, theme);
      const way = [];
      for (let i = 0; i < 40 && way.at(-1)?.go !== "certify"; i++) { await page.keyboard.press("Tab"); way.push(await focus(page)); }
      check(`${n}: Tab reaches the tasks`, way.at(-1).go === "certify", way.map(step => step.go || step.id || step.tag).join(" "));
      check(`${n}: focus is always visible`, way.every(step => step.seen), way.filter(step => !step.seen).slice(0, 2));
      await page.keyboard.press("Enter");
      await settle(page);
      let at = await focus(page);
      check(`${n}: Enter moves focus to the list heading`, at.id === "certify" && at.seen, at);
      await page.keyboard.press("Tab");
      at = await focus(page);
      check(`${n}: the next Tab is the first material`, host(at.href) === "fstec-sdlc" && at.seen, at);
      await page.keyboard.press("Escape");
      await settle(page);
      at = await focus(page);
      const lists = (await taskState(page, "certify")).lists;
      // на широком экране справа всегда открыт какой-то список, поэтому Escape только возвращает к кнопке
      check(`${n}: Escape returns to the task button`, at.go === "certify" && lists.join() === (isWide(size) ? "certify" : ""), { at, lists });
      if (theme === "light") {
        await page.evaluate(() => { document.activeElement.blur(); });
        await page.keyboard.press("/");
        check(`${n}: “/” puts the cursor into an empty search field`, (await focus(page)).id === "q" && await page.inputValue("#q") === "", await focus(page));
        await page.keyboard.type("a/b");
        check(`${n}: “/” inside the field is an ordinary character`, await page.inputValue("#q") === "a/b", await page.inputValue("#q"));
        await page.keyboard.press("Escape");
        check(`${n}: Escape clears the field`, await page.inputValue("#q") === "" && (await focus(page)).id === "q");
      }
      await page.context().close();
    }
  }));
}

/** Полоса с вопросом ровная при любом масштабе экрана, поверх страницы закреплена только шапка. */
async function seamless() {
  check("seam finder: an even column is clean", seams(new Array(60).fill(120)).length === 0);
  check("seam finder: one lighter row is found", seams(Array.from({ length: 60 }, (_, y) => (y === 30 ? 320 : 120))).join() === "30");
  const lang = scope.langs.at(-1);
  await Promise.all([DESK, PHONE].filter(size => scope.sizes.includes(size)).map(async size => {
    for (const scale of [1, 1.25, 1.5, 1.75, 2.625]) {
      const page = await open(lang, { size, deviceScaleFactor: scale });
      for (const theme of ["light", "dark"]) {
        await setTheme(page, theme);
        for (const y of [0, 100.4]) {
          await page.evaluate(top => scrollTo({ top, behavior: "instant" }), y);
          await settle(page);
          const band = await page.evaluate(() => { const b = document.querySelector(".band").getBoundingClientRect(); return [Math.max(b.top, underHeader()), b.bottom]; });
          const column = await look(await page.screenshot({ clip: { x: 0, y: 0, width: 8, height: size.height } }), leftColumn);
          const found = seams(column.slice(Math.max(0, Math.floor(band[0] * scale) + 3), Math.min(column.length, Math.floor(band[1] * scale) - 3)));
          check(`seam in the band: ${size.width}px, scale ${scale}, ${theme}, scroll ${y}`, found !== null && found.length === 0, found === null ? "the band is not visible" : found.slice(0, 4));
        }
      }
      const fixed = await page.evaluate(() => [...document.querySelectorAll("body *")].filter(el => ["sticky", "fixed"].includes(getComputedStyle(el).position)).map(el => (el.matches(".site-header") ? "the header" : el.className || el.tagName)));
      check(`${size.width}px, scale ${scale}: only the header is fixed over the page`, fixed.join() === "the header", fixed);
      await page.context().close();
    }
  }));
}

const GROUPS = { markup, "first-screen": firstScreen, tasks, search, addresses, appearance, about, widths, header, "no-script": noScript, keyboard, seams: seamless };

// ---------------------------------------------------------------- самопроверка

const css = rule => html => html.replace("</head>", `<style>${rule}</style></head>`);
const early = code => html => html.replace("<head>", `<head><script>${code}</script>`);
const late = code => html => html.replace(/<\/body>(?![\s\S]*<\/body>)/, () => `<script>${code}</script></body>`);
const swap = (from, to) => html => html.replaceAll(from, to);
// Портит уже показанный ответ поиска: сразу и после каждого обновления списка.
const onResults = code => late(`{ const list = document.querySelector("#resultList"), watch = new MutationObserver(spoil); function spoil() { watch.disconnect(); const rows = [...list.children]; ${code}; watch.observe(document.querySelector("#results"), { childList: true, subtree: true }); } spoil(); }`);
// Раздел, который не раскрывается ни нажатием, ни из сценария.
const stuck = selector => `Object.defineProperty(document.querySelector(${JSON.stringify(selector)}), "open", { get: () => false, set() {} });`;
const DESKTOP = [DESK], HAND = [PHONE];
// Правила с :root.js действуют, только пока работают сценарии: проверка без JavaScript их не увидит.
// [что сломано, группа, какое нарушение ожидается, как сломать, размеры окна, язык, какой взять реестр]
const PLANTS = [
  ["a material is lost", "markup", /exactly one card/, swap("https://windows.pikov.expert/", "https://window.pikov.expert/")],
  ["two steps of a task are swapped", "markup", /certify: the list equals the registry/, late(`const steps = document.querySelector('.task[data-task="certify"] .steps'); steps.append(steps.firstElementChild);`)],
  ["no author record for search engines", "markup", /one Person/, html => html.replace(/"@type":\s*"Person",\s*"@id"/, '"@type":"Thing","@id"')],
  ["a wrong kind in ItemList", "markup", /ItemList type of https:\/\/kapo/, late(`for (const el of document.querySelectorAll('script[type="application/ld+json"]')) el.textContent = el.textContent.replace(/"Course"/g, '"Thing"');`)],
  ["a Russian phrase on the English page", "markup", /untranslated/, html => html.replace("</h1>", " и лекции</h1>"), DESKTOP, "en"],
  ["a bare name of the regulator", "markup", /named in full/, html => html.replace("</h1>", " ФСТЭК</h1>")],
  ["an outside request", "markup", /requests outside/, late(`new Image().src = "https://example.org/x.png";`)],
  ["a repeated id", "markup", /repeated id/, late(`document.querySelector("h1").id = "faq";`)],
  ["no link to the new version", "markup", /new version/, late(`document.querySelector('.site-footer a').remove();`)],
  ["nothing is open on a wide screen", "first-screen", /first list is open/, css(`@media (min-width: 961px) { :root:not(:has(.tbtn:focus)) .panel { display: none !important; } }`), DESKTOP],
  ["a list is open on a phone at once", "first-screen", /folded on a phone/, css(`.panel.others { display: block !important; } .panel.others .task[data-task="systems"] { display: block !important; }`), HAND],
  ["tall buttons on a computer", "first-screen", /1440px.*first screen/, css(`.tbtn { min-height: 92px !important; }`), DESKTOP],
  ["tall buttons on a phone", "first-screen", /390px.*tasks are entirely/, css(`.tbtn { min-height: 92px !important; }`), HAND],
  ["the question is smaller than the heading", "first-screen", /largest text/, css(`.band h2.q { font-size: 20px !important; }`), DESKTOP],
  ["the browser language redirects", "first-screen", /Russian version/, early(`if (/^ru/.test(navigator.language) && location.pathname === "/") location.replace("/ru/");`), DESKTOP, "en"],
  ["the Russian line is shown to everyone", "first-screen", /en-US: no line/, css(`#ruLine { display: block !important; }`), DESKTOP, "en"],
  ["no history", "tasks", /Back/, early(`history.pushState = history.replaceState.bind(history);`), DESKTOP],
  ["an empty Back step", "tasks", /empty Back step/, early(`const replace = history.replaceState.bind(history); history.replaceState = (...a) => (a[2] ? history.pushState(...a) : replace(...a));`), DESKTOP],
  ["no scrolling to the list", "tasks", /first material are in the window/, early(`window.scrollBy = () => {};`), HAND],
  ["the browser forgets what was open", "tasks", /Back keeps a catalogue section/, early(`const replace = history.replaceState.bind(history); history.replaceState = (state, ...rest) => replace(null, ...rest);`), DESKTOP],
  ["one step of a task is hidden", "tasks", /implement: every step of the list is seen/, css(`:root.js .task[data-task="implement"] .steps > li:nth-child(3) { display: none !important; }`), DESKTOP],
  ["the edge of a list cuts the last steps of a task off", "tasks", /implement: every step of the list is seen/, css(`:root.js .task[data-task="implement"] .steps { max-height: 260px !important; overflow: hidden !important; }`), DESKTOP],
  ["only twelve results return after Back", "tasks", /the full list of results is complete.*"after":1[12]\b/, swap("x.hidden = !all && i >= 6;", "x.hidden = i >= (all ? 12 : 6);"), DESKTOP],
  ["the untouched page is not remembered", "addresses", /Back returns the untouched page/, swap("JSON.stringify(v) !== JSON.stringify(kept())", "JSON.stringify(v) !== JSON.stringify(kept() || { open: [], all: false })"), DESKTOP],
  ["typing drops the chosen kind", "search", /typing keeps the chosen kind/, swap("go({ q: q, kind: state.kind, task: \"\" }, started)", "go({ q: q, kind: \"\", task: \"\" }, started)"), DESKTOP],
  ["eight results at first", "search", /six results at first/, swap("!all && i >= 6;", "!all && i >= 8;"), DESKTOP],
  ["the button names a wrong number", "search", /names how many are left/, swap("{ n: rows.length - 6 }", "{ n: rows.length }"), DESKTOP],
  ["the button shows twelve results and drops the others", "search", /the button shows the rest.*"rows":12,"shown":12,"missing":\["/, swap("function(x){ x.hidden = false; }); moreBtn.hidden = true;", "function(x, i){ if(i < 6){ x.hidden = false; } else { x.remove(); } }); moreBtn.hidden = true;"), DESKTOP],
  ["the pressed button stays without a caption", "search", /the button shows the rest.*"button":true,"label":""/, swap("function(x){ x.hidden = false; }); moreBtn.hidden = true;", `function(x){ x.hidden = false; }); moreBtn.textContent = "";`), DESKTOP],
  ["the button has no caption at all", "search", /six results at first.*"button":true,"label":""/, swap("moreBtn.textContent = fill(T.more, { n: rows.length - 6 });", `moreBtn.textContent = "";`), DESKTOP],
  ["a long answer loses its end", "search", /six results at first.*"missing":\["/, swap("var rows = r.list.map(", "var rows = r.list.slice(0, 20).map("), DESKTOP],
  ["the edge of an answer cuts its last rows off", "search", /six results at first.*"shown":[1-5]\b/, css(`:root.js #resultList { max-height: 700px !important; overflow: hidden !important; }`), DESKTOP],
  ["the seventh result is lost, the button is too", "search", /“SBOM это” gets every material|“sbom это” gets every material/, swap("var rows = r.list.map(", "var rows = (r.list.length < 12 ? r.list.slice(0, 6) : r.list).map("), DESKTOP],
  ["the button asks for a word it does not get", "search", /names how many are left.*undefined/, html => html.replace(/("more":"[^"]*)\{n\}/, "$1{q}"), DESKTOP],
  ["no words for an empty answer", "search", /no script errors|nonsense/, html => html.replace(/"hNone":"[^"]*",/, ""), DESKTOP],
  ["a label no longer gets the kind", "search", /every label is shown and gets.*"label":"nKind","gets":\["n word"\]/, swap("{ n: n, word: o.word, kind: o.kind.toLowerCase() }", "{ n: n, word: o.word }"), DESKTOP],
  ["the button gets a word nobody allowed", "search", /every label is shown and gets.*"label":"more","gets":\["q n"\]/, swap("fill(T.more, { n: rows.length - 6 })", "fill(T.more, { q: state.q, n: rows.length - 6 })"), DESKTOP],
  ["one label is never shown", "search", /every label is shown and gets.*"label":"nSpell","gets":\["never shown"\]/, swap("? T.nNone : T.nSpell", "? T.nNone : T.nNone"), DESKTOP],
  ["the button does not show the rest", "search", /button shows the rest/, swap("function(x){ x.hidden = false; }); moreBtn.hidden = true;", "function(){}); moreBtn.hidden = true;"), DESKTOP],
  ["the button stays under a short answer", "search", /without the button/, swap("moreBtn.hidden = all || rows.length <= 6;", "moreBtn.hidden = all;"), DESKTOP],
  ["a long query is not cut", "search", /cut to 120 characters/, swap(".slice(0, 120)", ""), DESKTOP],
  ["one letter is a query after all", "search", /one letter and Enter/, swap("return q.length === 1 ? \"\" : q;", "return q;"), DESKTOP],
  ["the place on the page is lost", "tasks", /Back keeps/, early(`const replace = history.replaceState.bind(history); history.replaceState = (state, ...rest) => replace(state && { ...state, y: 0 }, ...rest);`), HAND],
  ["focus stays on the button", "tasks", /focus moves/, early(`const focus = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (o) { if (this.tagName !== "H3") focus.call(this, o); };`), DESKTOP],
  ["no word “Selected”", "tasks", /first material are in the window/, css(`.t-sel { display: none !important; }`), DESKTOP],
  ["a list of another colour", "tasks", /certify: the chosen task/, late(`document.querySelector('.panel[data-panel="certify"]').classList.replace("h-ochre", "h-blue");`), DESKTOP],
  ["the other tasks vanish after a choice", "tasks", /start: the chosen task/, css(`.tgrid:has(.panel.on) .tbtn:not(.on) { opacity: 0; }`), DESKTOP],
  ["the best answer is last", "search", /shows sast first/, onResults(`if (rows.length > 1) list.append(rows[0]);`), DESKTOP],
  ["nonsense finds something", "search", /nonsense/, onResults(`if (!rows.length) list.append(document.querySelector("#lectures .mats > li").cloneNode(true));`), DESKTOP],
  ["programmes come first", "search", /puts programmes after/, onResults(`const p = rows.filter(li => li.dataset.access === "programme"); if (p.length) list.prepend(...p);`), DESKTOP],
  ["no task among the results", "search", /offers the task|both in the window/, css(`#taskHint { display: none !important; }`), DESKTOP],
  ["a tab name finds no task", "search", /the name of a task/, late(`document.querySelector('.tab[href="#law"]').textContent = "xyzzy"; document.querySelector('.task[data-task="law"]').dataset.name = "Договор и тайна"; const was = peSearch; window.peSearch = q => (/Договор/.test(q) ? { task: "", list: [] } : was(q));`), DESKTOP],
  ["results are pushed out of the window", "search", /typing shows/, css(`#resultHead { margin-top: 460px !important; }`), HAND],
  ["old results stay after the query is cut", "search", /one letter left/, early(`const add = EventTarget.prototype.addEventListener; EventTarget.prototype.addEventListener = function (type, run, ...rest) { return add.call(this, type, type === "input" ? event => { if (event.target.value.length !== 1) run(event); } : run, ...rest); };`), DESKTOP],
  ["a kind is applied without a word", "search", /says that not everything/, css(`#resultNote { display: none !important; }`), DESKTOP],
  ["a question does not find its answer", "search", /shows its answer/, onResults(`document.querySelector("#resultList .answer")?.remove();`), DESKTOP],
  ["Back forgets the unfolded sections", "addresses", /return what was unfolded/, early(`addEventListener("popstate", () => setTimeout(() => document.querySelectorAll(".fold").forEach(el => { el.open = false; })));`), DESKTOP],
  ["the menu stands before its button", "widths", /into the menu/, late(`document.querySelector("#menuBtn").before(document.querySelector("#nav"));`)],
  ["narrow buttons without scripts", "no-script", /labels are whole/, css(`:root:not(.js) .tgrid { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }`), DESKTOP],
  ["utm marks are erased", "addresses", /utm_\* is kept/, early(`for (const name of ["pushState", "replaceState"]) { const was = history[name].bind(history); history[name] = (s, t, u) => was(s, t, u && String(u).replace(/utm_[a-z]+=[^&#]*&?/g, "")); }`), DESKTOP],
  ["the language link loses the query", "addresses", /language link keeps/, late(`setInterval(() => { const a = document.querySelector("#langLink"); a.href = a.href.split("?")[0]; });`), DESKTOP],
  ["an old section link does not unfold", "addresses", /#cat-reg is in the window/, late(`{ const fold = document.querySelector("#cat-reg"); fold.open = false; fold.addEventListener("toggle", () => { fold.open = false; }); }`), DESKTOP],
  ["a link to a group of sections opens none", "addresses", /#cat-rbpo is in the window/, late(`document.querySelectorAll("#cat-rbpo .fold").forEach(el => { el.open = false; el.addEventListener("toggle", () => { el.open = false; }); });`), DESKTOP],
  ["the anchor wins while the page loads", "addresses", /still loading/, early(`const add = window.addEventListener; window.addEventListener = function (type, ...rest) { if (type !== "load") add.call(window, type, ...rest); };`)],
  // Chromium после location.replace остаток страницы не выполняет, поэтому переход здесь отложен. Переход без отсрочки проверяет test-root-locale-routes.mjs.
  ["a visit is counted twice on the way to the other language", "addresses", /\?lang=en is counted as one visit: 2/, html => html.replace("window.ym = function(){};", "").replace("location.replace(target);", "setTimeout(function(){ location.replace(target); }, 50);"), DESKTOP],
  ["every visit is counted twice", "addresses", /ordinary visit is counted as one visit: 2/, html => html.replace(/^ym\(\d+, "init".*$/m, "$&\n$&"), DESKTOP],
  ["programmes are lost from ?kind=course", "addresses", /\?kind=course/, onResults(`rows.filter(li => li.dataset.access === "programme").forEach(li => li.remove());`), DESKTOP],
  ["the dark theme starts at 21:00", "appearance", /at 20:00/, early(`const hours = Date.prototype.getHours; Date.prototype.getHours = function () { const h = hours.call(this); return h === 20 ? 19 : h; };`), DESKTOP],
  ["an evening choice lasts until the next evening", "appearance", /dark chosen on 28 21:00, on 29 07:00/, swap("n.setDate(n.getDate() + 1); n.setHours(7);", "n.setDate(n.getDate() + 1); n.setHours(20);"), DESKTOP],
  ["an evening choice is forgotten at once", "appearance", /light chosen on 28 21:00, on 29 06:59/, swap("n.setDate(n.getDate() + 1); n.setHours(7);", "n.setHours(7);"), DESKTOP],
  ["a choice made after midnight lasts until the evening", "appearance", /dark chosen on 28 03:00, on 28 07:00/, swap("if(d.getHours() < 7){ n.setHours(7); }", "if(d.getHours() < 7){ n.setHours(20); }"), DESKTOP],
  ["a daytime choice lasts into the night", "appearance", /light chosen on 28 12:00, on 28 20:00/, swap("else if(d.getHours() < 20){ n.setHours(20); }", "else if(d.getHours() < 20){ n.setHours(21); }"), DESKTOP],
  ["pale text on a gradient", "appearance", /text 4\.5:1/, css(`:root, :root[data-theme] { --t-ink: #c9b27c !important; }`), DESKTOP],
  ["a light bottom of a gradient", "appearance", /#certify: text 4\.5:1/, css(`.h-ochre, :root[data-theme] .h-ochre { --t2: #c98f4d !important; }`), DESKTOP],
  ["the edge of a tab cannot be seen", "appearance", /control edges/, css(`.tab:not([aria-current]) { border-color: var(--t2) !important; background: var(--t2) !important; }`), DESKTOP],
  ["labels fade in after unfolding", "appearance", /labels are readable right after unfolding/, css(`summary { transition: background-color 1s, color 1s; }`), DESKTOP],
  // Прежние и новые цвета кнопки читаются, поэтому замер контраста сразу после раскрытия эту ошибку не видит.
  ["a button in a section changes its colours gradually", "appearance", /no colour in a section is still changing/, css(`.btn { transition: color .15s ease, background-color .15s ease, border-color .15s ease; }`), DESKTOP],
  ["one catalogue section stays closed", "appearance", /start: every section is unfolded.*"closed":\["cat-reg"\]/, late(stuck("#cat-reg")), DESKTOP],
  ["“More on this topic” of a hidden task stays closed", "appearance", /ai: every section is unfolded.*"closed":\["more ai"\]/, late(stuck('.task[data-task="ai"] .more')), DESKTOP],
  ["an unfolded answer is empty", "appearance", /every section is unfolded.*"closed":\["faq-sbom"\]/, css(`#faq-sbom .a { display: none !important; }`), DESKTOP],
  ["one card of an open section is hidden", "appearance", /start: every section is unfolded.*"lost":\[\{"id":"cat-reg","missing":\["/, css(`:root.js #cat-reg .mats > li:nth-child(3) { display: none !important; }`), DESKTOP],
  ["one link of “More on this topic” is hidden", "appearance", /#implement: every section is unfolded.*"lost":\[\{"id":"more implement","missing":\["/, css(`:root.js .task[data-task="implement"] .more li:nth-child(2) { display: none !important; }`), DESKTOP],
  ["one card is transparent", "appearance", /start: every section is unfolded.*"id":"cat-os","missing":\["/, css(`:root.js #cat-os .mats > li:nth-child(2) { opacity: 0 !important; }`), DESKTOP],
  ["the edge of a list cuts its last cards off", "appearance", /start: every section is unfolded.*"id":"cat-edu","missing":\["/, css(`:root.js #cat-edu .mats { max-height: 260px !important; overflow: hidden !important; }`), DESKTOP],
  ["the edge of a section cuts its last cards off", "appearance", /start: every section is unfolded.*"id":"cat-edu","missing":\["/, css(`:root.js #cat-edu { max-height: 260px !important; overflow: hidden !important; }`), DESKTOP],
  ["the edge of the whole catalogue cuts sections off", "appearance", /start: every section is unfolded.*"closed":\["cat-[^\]]*"cat-edu"/, css(`:root.js #lectures { max-height: 900px !important; overflow: hidden !important; }`), DESKTOP],
  ["one description on a card is hidden", "appearance", /start: every section is unfolded.*"id":"cat-offense","missing":\[\],"extra":\[\],"unseen":\["/, css(`:root.js #cat-offense .mats > li:nth-child(2) .m-desc { visibility: hidden !important; }`), DESKTOP],
  ["an answer loses a link", "appearance", /start: every section is unfolded.*"id":"faq-sbom","missing":\["/, css(`:root.js #faq-sbom .a a { display: none !important; }`), DESKTOP],
  // У этого дела нет «Ещё по теме», поэтому список его в цикле не открывается и блок не виден ни разу.
  ["a block that unfolds where none is expected", "appearance", /every block that unfolds was measured.*"missed":\["more team"\]/, late(`{ const extra = document.createElement("details"); extra.innerHTML = "<summary>?</summary><p>?</p>"; document.querySelector('.task[data-task="team"]').append(extra); }`), DESKTOP],
  // «Ещё по теме» исчезло и из реестра, и со страницы, а подписи после раскрытия проявляются постепенно.
  ["labels fade in when no task has “More on this topic”", "appearance", /start: labels are readable right after unfolding/, html => css(`summary { transition: background-color 1s, color 1s; }`)(html.replace(/<details class="more">[^]*?<\/details>/g, "")), DESKTOP, "ru", list => list.map(item => ({ ...item, tasks: item.tasks.filter(place => !place.more) }))],
  ["white text on paper", "appearance", /on paper every text/, css(`@media print { :root, :root[data-theme] { --t-ink: #fff !important; } }`), DESKTOP],
  ["motion in spite of the setting", "appearance", /nothing moves/, css(`html { scroll-behavior: smooth !important; }`), DESKTOP],
  ["no frames with system colours", "appearance", /frames keep the shapes/, css(`@media (forced-colors: active) { * { border: 0 !important; } }`), DESKTOP],
  ["colourless buttons", "appearance", /colourful|gradient/, css(`.tbtn { background: var(--surface) !important; }`), DESKTOP],
  ["an education group is lost", "about", /education groups/, late(`document.querySelector("#about .education-group").remove();`)],
  ["a contact is hidden together with its box", "about", /e-mail and Telegram/, late(`{ const link = document.querySelector('#about a[href^="mailto:"]'), box = document.createElement("span"); link.before(box); box.append(link); box.hidden = true; }`)],
  ["a contact cannot be pressed", "about", /e-mail and Telegram/, late(`document.querySelector('#contacts a[href^="https://t.me/"]').parentElement.inert = true;`)],
  ["one column of cards on a wide screen", "about", /2 column/, css(`.about-grid { grid-template-columns: 1fr !important; }`)],
  ["one card is hidden on tablets only", "widths", /768px start: every section is unfolded.*"id":"cat-reg","missing":\["/, css(`@media (min-width: 720px) and (max-width: 900px) { :root.js #cat-reg .mats > li:nth-child(3) { display: none !important; } }`)],
  ["a wide search field", "widths", /sticks out/, css(`.fld { min-width: 420px !important; }`)],
  ["small examples on a phone", "widths", /touch targets/, css(`.pill { min-height: 30px !important; }`)],
  ["words are torn", "widths", /words and labels/, css(`.t-name { word-break: break-all !important; }`)],
  ["“Selected” covers the name", "widths", /words and labels/, css(`.t-sel { top: 2px !important; right: 60px !important; }`)],
  ["“Selected” touches the name", "widths", /words and labels/, css(`.t-sel { top: -13px !important; }`), DESKTOP, "en"],
  ["a number is torn from its unit", "widths", /words and labels/, html => html.replace(/(<p class="m-meta">)/g, '$1<span style="display:inline-block;width:30px">до 13 часов</span>')],
  ["the menu cannot be opened", "widths", /menu opens/, css(`.site-nav.open { display: none !important; }`)],
  ["lists are hidden without scripts", "no-script", /ten lists/, css(`:root:not(.js) .panel { display: none !important; }`), DESKTOP],
  ["the name of the list is above the window", "no-script", /name of the list/, css(`:root:not(.js) .panel h3 { scroll-margin-top: 0 !important; }`), DESKTOP],
  ["the search field is shown without scripts", "no-script", /need scripts/, css(`:root:not(.js) #finder { display: block !important; }`), DESKTOP],
  ["focus cannot be seen", "keyboard", /focus is always visible/, css(`:focus, :focus-visible { outline: none !important; }`), DESKTOP],
  ["Escape does nothing", "keyboard", /Escape returns/, early(`addEventListener("keydown", event => { if (event.key === "Escape") event.stopImmediatePropagation(); }, true);`), DESKTOP],
  ["“/” does nothing", "keyboard", /puts the cursor/, early(`addEventListener("keydown", event => { if (event.key === "/") event.stopImmediatePropagation(); }, true);`), DESKTOP],
  ["a seam in the band", "seams", /seam in the band/, css(`.band { background: linear-gradient(var(--band) 60px, #5a8a7a 60px 61px, var(--band) 61px) !important; }`), DESKTOP],
  ["something else is fixed", "seams", /only the header is fixed/, css(`.site-footer { position: sticky; bottom: 0; }`), DESKTOP],
  ["the header scrolls away", "header", /stays at the top/, css(`.site-header { position: static !important; }`), DESKTOP],
  ["the header lets the page show through", "header", /stays at the top/, css(`.site-header { background: transparent !important; }`), DESKTOP],
  ["the page covers the header", "header", /every control of the header/, css(`:root.js .site-header { z-index: -1; }`), DESKTOP],
  ["the search button is always there", "header", /no search button beside the field/, css(`:root.js .find-btn { display: inline-flex; }`)],
  ["the search button never appears", "header", /offers the search/, css(`.site-header .find-btn { display: none !important; }`)],
  ["the search button pushes the menu aside", "header", /the menu stays in its place/, late(`document.querySelector("#langLink").before(document.querySelector(".find-btn"));`), DESKTOP],
  ["the search button only scrolls", "header", /puts the cursor into the field/, swap("toField(); input.select();", "reveal(form, form);"), DESKTOP],
  ["the search button only focuses", "header", /puts the cursor into the field/, swap("input.focus({ preventScroll: true }); reveal(form, form);", "input.focus({ preventScroll: true });"), DESKTOP],
  ["the search button waits until the examples leave", "header", /offers the search as soon as/, swap(".observe(input)", ".observe(form)"), DESKTOP],
  ["the search button misses a field that has just left", "header", /offers the search as soon as/, swap("last.boundingClientRect.top < 56", "last.boundingClientRect.top < 0"), HAND],
  ["the search button comes while the field is still seen", "header", /no search button while a part/, swap('rootMargin: "-56px 0px 0px"', 'rootMargin: "-56px 0px 0px", threshold: 1'), DESKTOP],
  ["the search button vanishes under focus", "header", /stays while focus is on it/, css(`.site-header:not(.past) .find-btn { display: none !important; }`), DESKTOP],
  ["the held search button makes the header taller", "header", /390px.*stays while focus is on it/, css(`.site-header:not(.past) .brand-name { position: static !important; width: auto !important; height: auto !important; }`), HAND],
  ["the open menu covers the field", "header", /with the menu open, the search button closes it/, swap("function toField(){ menu(false);", "function toField(){"), HAND],
  ["“/” forgets the open menu", "header", /with the menu open, “\/” closes it/, swap("e.preventDefault(); toField();", "e.preventDefault(); input.focus();"), HAND],
  ["the menu button says that the closed menu is open", "header", /with the menu open, the search button closes it.*"expanded":"true"/, swap('$("#menuBtn").setAttribute("aria-expanded", open);', 'if(open){ $("#menuBtn").setAttribute("aria-expanded", open); }'), HAND],
  ["the repaired query is not spoken", "search", /the live region names the repaired query/, swap('(r.mode === "fixed" ? ". " + notes[0] : "")', '""'), DESKTOP],
  ["the repaired query is spoken twice", "search", /the live region names the repaired query/, swap("if(live.textContent !== said){ live.textContent = said; }", "live.textContent = said;"), DESKTOP],
  ["focus hides under the header", "header", /focus never hides/, css(`html { scroll-padding-top: 0 !important; }`), DESKTOP],
  ["a low window is half header", "header", /a low window/, css(`.site-header { position: sticky !important; top: 0; }`), DESKTOP],
  ["the open menu does not fit", "header", /the open menu/, css(`.site-nav.open a { min-height: 100px !important; }`), HAND],
  ["the header is printed on every sheet", "header", /on paper/, css(`@media print { :root.js .site-header { position: sticky !important; } }`), DESKTOP],
  ["a link leads under the header", "addresses", /#cat-rbpo is in the window/, css(`html { scroll-padding-top: 12px !important; }`), DESKTOP],
  ["a chosen task opens under the header", "tasks", /first material are in the window/, swap("function edge(){ return parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop); }", "function edge(){ return 14; }"), HAND],
];

async function selfTest(only) {
  const list = only.length ? PLANTS.filter(([, group]) => only.includes(group)) : PLANTS;
  let missed = 0;
  // Пойманная ошибка что-то значит, только если без неё те же проверки чисты.
  for (const group of new Set(list.map(([, name]) => name))) {
    scope = { langs: ["ru"], sizes: [DESK, PHONE] };
    failures = [];
    await GROUPS[group]();
    if (failures.length) { missed++; console.log(`NOT CLEAN before planting | ${group} | ${failures[0].slice(0, 300)}`); }
  }
  const registry = lectures;
  for (const [name, group, expected, change, sizes = [DESK, PHONE], lang = "ru", other = whole => whole] of list) {
    scope = { langs: [lang], sizes };
    failures = [];
    lectures = other(registry);
    finders = {};
    plant = (html, current) => { const next = change(html, current); if (next === html) throw new Error(`«${name}»: в странице нет места для замены`); return next; };
    let broken = null;
    try { await GROUPS[group](); } catch (error) {
      if (error instanceof CannotCheck) throw error;
      broken = error; // страница после ошибки может вести себя непредвиденно; засчитывается только названное нарушение
    }
    plant = null;
    const hit = failures.find(text => expected.test(text));
    if (!hit) missed++;
    console.log(`${hit ? "caught" : "MISSED"} | ${name} | ${(hit || failures[0] || broken?.message || "no failures").replace(/\s+/g, " ").slice(0, 170)}`);
  }
  console.log(`ROOT INDEX SELF-TEST ${missed ? "FAILED" : "OK"}: planted ${list.length}, missed ${missed}`);
  return missed ? 1 : 0;
}

// ---------------------------------------------------------------- запуск

async function main(args) {
  const self = args.includes("--self-test"), names = args.filter(arg => arg !== "--self-test");
  const unknown = names.filter(name => !Object.hasOwn(GROUPS, name));
  if (unknown.length) { console.error(`Unknown: ${unknown.join(", ")}. Groups: ${Object.keys(GROUPS).join(", ")}; option: --self-test`); return 2; }
  await start();
  if (self) return selfTest(names);
  for (const name of names.length ? names : Object.keys(GROUPS)) {
    const before = checks, found = failures.length, since = Date.now();
    try { await GROUPS[name](); } catch (error) {
      if (failures.length === found) throw error; // проверить не удалось
      console.log(`FAIL ${name}: stopped after a failure – ${error.message.split("\n")[0]}`);
    }
    if (checks === before) cannot(`группа ${name} ничего не проверила`);
    console.log([`${name}: ${checks - before} checks, ${failures.length - found} failed, ${((Date.now() - since) / 1000).toFixed(0)} s`, ...notes.splice(0).sort()].join("; "));
  }
  console.log(`ROOT INDEX QA ${failures.length ? `FAILED (${failures.length})` : "OK"}: ${checks} checks, ${lectures.length} materials`);
  return failures.length ? 1 : 0;
}

let code = 3;
try { code = await main(process.argv.slice(2)); } catch (error) {
  console.error(`ROOT INDEX QA: проверить не удалось – ${error instanceof CannotCheck ? error.message : error.stack}`);
} finally {
  await browser?.close();
  server?.close();
}
process.exitCode = code;
