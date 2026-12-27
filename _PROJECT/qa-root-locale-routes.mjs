// Адреса и язык главной: / всегда английская, /ru/ всегда русская, язык браузера ни на что не влияет.
//
//   node qa-root-locale-routes.mjs              проверить страницы
//   node qa-root-locale-routes.mjs --self-test  вносит в страницы ошибки по одной; каждая обязана быть замечена
//
// Коды: 0 – чисто, 1 – нарушение (или незамеченная ошибка), 2 – неверный вызов, 3 – проверить не удалось.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const projectDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.dirname(projectDir);
const stop = (code, message) => { console.error(`ROOT LOCALE ROUTES QA: ${message}`); process.exit(code); };
const options = process.argv.slice(2);
if (options.some(option => option !== "--self-test")) stop(2, `неизвестный ключ: ${options.join(" ")}; есть только --self-test`);
const playwrightPath = path.join(projectDir, ".browser-node", "node_modules", "playwright");
if (!fs.existsSync(playwrightPath)) stop(3, "Playwright не установлен в _PROJECT/.browser-node");
const { chromium } = require(playwrightPath);

let plant = null; // внесённая ошибка: (html, адрес) => html
const mime = new Map([[".html", "text/html; charset=utf-8"], [".jpg", "image/jpeg"], [".svg", "image/svg+xml"], [".ico", "image/x-icon"], [".png", "image/png"]]);
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url || "/", "http://localhost").pathname);
  let requested = pathname.replace(/^\/+/, "");
  if (!requested || pathname.endsWith("/")) requested = path.join(requested, "index.html");
  const resolved = path.resolve(rootDir, requested);
  if (!resolved.startsWith(`${rootDir}${path.sep}`) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    response.writeHead(404).end();
    return;
  }
  let body = fs.readFileSync(resolved);
  if (plant && Object.hasOwn(PAGES, pathname)) body = plant(body.toString("utf8"), pathname);
  response.writeHead(200, { "content-type": mime.get(path.extname(resolved)) || "application/octet-stream" });
  response.end(body);
});

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ headless: true }).catch(error => stop(3, `браузер не запустился – ${error.message}`));

const PAGES = {
  "/": { lang: "en", url: "https://pikov.expert/", ogLocale: "en_US", hero: /Vitaliy Pikov/, role: /Information security architect/, other: "/ru/", otherLang: "ru" },
  "/ru/": { lang: "ru", url: "https://pikov.expert/ru/", ogLocale: "ru_RU", hero: /Виталий Пиков|Пиков Виталий/, role: /Архитектор информационной безопасности/, other: "/", otherLang: "en" },
};
const CYRILLIC = /[Ѐ-ӿ]/;
const MINUTE = 60_000;
let checked = 0, steps = 0;

/** Вкладка, часы которой проматывает проверка: переход, отложенный таймером, случается сразу, а не после её ухода со страницы. */
async function clocked(context) {
  const page = await context.newPage();
  // причина: вместе с часами Playwright подменяет и performance, и страница перестаёт узнавать, что её перезагрузили.
  // Сведения о переходе возвращаются настоящие; если это не получится, самопроверка не поймает ошибки при перезагрузке.
  await context.addInitScript(() => { window.trueEntries = performance.getEntriesByType.bind(performance); });
  await page.clock.install();
  await context.addInitScript(() => { performance.getEntriesByType = window.trueEntries; delete window.trueEntries; });
  return page;
}

/** Действия во вкладке. После каждого сверяется всё, что за ним последовало: какие страницы запрошены и какие пути побывали в адресной строке. */
function follow(page, who, { clock = true } = {}) {
  const asked = [], shown = [];
  let address = "", events = 0;
  // причина: переход – это запрос новой страницы или другой путь в адресной строке, в том числе без загрузки (history.pushState).
  // Главная при открытии записывает своё состояние в историю; путь при этом прежний, и переходом это не считается.
  page.on("request", request => {
    if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
    events++;
    asked.push(new URL(request.url()).pathname);
  });
  page.on("framenavigated", frame => {
    if (frame !== page.mainFrame()) return;
    events++;
    const { pathname } = new URL(frame.url());
    if (pathname !== address) shown.push(pathname);
    address = pathname;
  });
  /** pages – какие страницы должны быть запрошены, paths – какие пути появиться в адресной строке, по порядку. */
  const step = async (what, action, pages, paths = pages) => {
    // Переход может начаться и после загрузки, поэтому часы страницы проматываются на минуту вперёд. Начатому переходу нужно
    // настоящее время, и тишина – это 300 мс ни одного запроса страницы и ни одного адреса.
    // Часам не подчиняется только <meta http-equiv="refresh">: его с любой задержкой запрещает test-root-locale-routes.mjs.
    try {
      await action();
      for (let seen = -1, turn = 0; seen !== events; turn++) {
        if (turn >= 20) throw new Error(`the page never settles, requested pages ${asked.slice(0, 6).join(" ")} …`);
        seen = events;
        if (clock) await page.clock.runFor(MINUTE);
        await page.waitForTimeout(300);
      }
    } catch (error) { assert.fail(`${who}, ${what}: ${error.message.split("\n")[0]}`); }
    // Списки освобождаются только после сверки: переход, случившийся между действиями, увидит следующее.
    for (const [name, list, want] of [["requested pages", asked, pages], ["paths", shown, paths]]) {
      const got = list.splice(0);
      assert.deepEqual(got, want, `${who}, ${what}: ${name} ${got.join(" ") || "none"} instead of ${want.join(" ") || "none"}`);
    }
    steps++;
  };
  return {
    step,
    leave: () => step("leave the site", () => page.goto("about:blank"), [], ["blank"]),
    end: () => step("the end", async () => {}, []),
    open: route => step(`open ${route}`, () => page.goto(`${base}${route}`, { waitUntil: "load" }), [route], address === route ? [] : [route]),
    reload: () => step(`reload ${address}`, () => page.reload({ waitUntil: "load" }), [address], []),
    press: (link, route) => step(`link from ${address} to ${route}`, async () => { await link.click(); await page.waitForURL(url => url.pathname === route, { timeout: 5000 }); }, [route]),
  };
}

/** Страница показана на своём языке и по своему адресу; search и hash – то, что должно остаться в адресной строке. */
async function expectPage(page, pathname, { search = "", hash = "" } = {}) {
  const want = PAGES[pathname];
  await page.waitForLoadState("load");
  const state = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll('script[type="application/ld+json"]')].map(node => { try { return JSON.parse(node.textContent); } catch { return null; } });
    const person = blocks.flatMap(block => block?.["@graph"] || [block]).find(node => node?.["@type"] === "Person");
    const link = document.getElementById("langLink");
    return {
      path: location.pathname, search: location.search, hash: location.hash, lang: document.documentElement.lang, shown: document.documentElement.checkVisibility(),
      canonical: [...document.querySelectorAll('link[rel="canonical"]')].map(node => node.href),
      alternates: Object.fromEntries([...document.querySelectorAll('link[rel="alternate"][hreflang]')].map(node => [node.hreflang, node.href])),
      ogUrl: document.querySelector('meta[property="og:url"]')?.content, ogLocale: document.querySelector('meta[property="og:locale"]')?.content,
      title: document.title, jobTitle: person?.jobTitle || "", who: document.querySelector(".intro")?.innerText || "", role: document.querySelector("#about .role")?.innerText || "",
      switchPath: link && new URL(link.href).pathname, switchLang: link?.hreflang,
      // ссылка на другой язык называет его на нём самом, поэтому её подпись здесь не сверяется
      aria: [...document.querySelectorAll("[aria-label]")].filter(node => node !== link).map(node => node.getAttribute("aria-label")),
    };
  });
  const place = `${page.url()}`;
  assert.deepEqual([state.path, state.search, state.hash], [pathname, search, hash], place);
  assert.equal(state.lang, want.lang, place);
  assert.equal(state.shown, true, `${place}: the page is visible`);
  assert.deepEqual(state.canonical, [want.url], place);
  // причина: новое условие владельца – x-default ведёт на английскую страницу
  assert.deepEqual(state.alternates, { en: "https://pikov.expert/", ru: "https://pikov.expert/ru/", "x-default": "https://pikov.expert/" }, place);
  assert.equal(state.ogUrl, want.url, place);
  assert.equal(state.ogLocale, want.ogLocale, place);
  assert.match(state.who, want.hero, place);
  assert.match(state.role, want.role, place);
  for (const [name, text] of [["title", state.title], ["jobTitle", state.jobTitle], ...state.aria.map(label => ["aria-label", label])]) {
    assert.ok(text, `${place}: empty ${name}`);
    // названия продуктов и сетей на русской странице пишутся латиницей, поэтому наличие кириллицы требуется от заголовка и должности
    if (want.lang === "en" || name !== "aria-label") assert.equal(CYRILLIC.test(text), want.lang === "ru", `${place}: ${name} «${text}»`);
  }
  assert.ok(state.aria.length >= 3, `${place}: aria labels found ${state.aria.length}`);
  if (want.lang === "ru") assert.ok(state.aria.filter(label => CYRILLIC.test(label)).length >= 3, `${place}: ${JSON.stringify(state.aria)}`);
  assert.equal(state.switchPath, want.other, place);
  assert.equal(state.switchLang, want.otherLang, place);
  checked++;
}

async function routes() {
  // Русский браузер на / видит английскую страницу и одну строку со ссылкой на русскую; английский на /ru/ – русскую.
  for (const locale of ["en-US", "ru-RU"]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale });
    await context.route(url => url.origin !== base, route => route.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
    const page = await clocked(context), errors = [], { step, open, reload, press, leave, end } = follow(page, locale);
    page.on("pageerror", error => errors.push(error.message));

    await open("/");
    await expectPage(page, "/");
    // причина: новое условие владельца – язык браузера только показывает строку со ссылкой «Русская версия»
    const line = page.getByRole("link", { name: "Русская версия" });
    assert.equal(await line.count(), locale === "ru-RU" ? 1 : 0, `${locale}: links “Русская версия” on /`);
    if (locale === "ru-RU") {
      await press(line, "/ru/");
      await expectPage(page, "/ru/");
      await step("Back", () => page.goBack(), ["/"]);
      await expectPage(page, "/");
    }
    await open("/ru/");
    await expectPage(page, "/ru/");
    assert.equal(await page.locator("#ruLine:visible").count(), 0, `${locale}: no line about the Russian version on /ru/`);

    // Ссылка языка в шапке: туда, перезагрузка, обратно.
    await open("/");
    await press(page.locator("#langLink"), "/ru/");
    await expectPage(page, "/ru/");
    await reload();
    await expectPage(page, "/ru/");
    await press(page.locator("#langLink"), "/");
    await expectPage(page, "/");
    await reload();
    await expectPage(page, "/");

    // Запись прежней главной о языке в хранилище на адрес не влияет.
    await page.evaluate(() => localStorage.setItem("lang", "ru"));
    await open("/");
    await expectPage(page, "/");
    await page.evaluate(() => localStorage.setItem("lang", "en"));
    await open("/ru/");
    await expectPage(page, "/ru/");

    // Прежние ссылки ?lang=: нужный язык, остальные параметры и якорь на месте. Переход на другой язык ровно один,
    // а если язык тот же, параметр убирается без перехода. [адрес, разрешённые переходы, что в адресной строке после них]
    for (const [from, allowed, rest] of [
      ["/?lang=ru", ["/", "/ru/"], {}],
      ["/?lang=ru&source=audit#about", ["/", "/ru/"], { search: "?source=audit", hash: "#about" }],
      ["/?utm_source=t&lang=ru&q=SBOM", ["/", "/ru/"], { search: "?utm_source=t&q=SBOM" }],
      ["/ru/?lang=en&source=audit#about", ["/ru/", "/"], { search: "?source=audit", hash: "#about" }],
      ["/?lang=en&source=audit", ["/"], { search: "?source=audit" }],
      ["/ru/?lang=ru&source=audit#certify", ["/ru/"], { search: "?source=audit", hash: "#certify" }],
    ]) {
      const pathname = allowed.at(-1);
      await leave();
      await step(`open ${from}`, async () => {
        await page.goto(base + from, { waitUntil: "load" });
        await page.waitForURL(url => url.pathname === pathname && !url.searchParams.has("lang"), { timeout: 5000 });
      }, allowed);
      await expectPage(page, pathname, rest);
    }
    await end();
    assert.deepEqual(errors, [], `${locale}: script errors`);
    await context.close();
  }

  const noJsContext = await browser.newContext({ javaScriptEnabled: false, locale: "ru-RU" });
  await noJsContext.route(url => url.origin !== base, route => route.abort());
  for (const [route, want] of Object.entries(PAGES)) {
    const page = await noJsContext.newPage(), { open, press, end } = follow(page, "no JS", { clock: false }); // таймеров без сценариев нет
    await open(route);
    const state = await page.evaluate(() => ({ lang: document.documentElement.lang, intro: document.querySelector(".intro")?.innerText || "", heading: document.querySelector("h1")?.innerText || "", switchHref: document.getElementById("langLink")?.getAttribute("href") }));
    assert.equal(state.lang, want.lang, `${route} no JS`);
    assert.match(state.intro, want.hero, `${route} no JS`);
    assert.equal(CYRILLIC.test(state.heading), want.lang === "ru", `${route} no JS: ${state.heading}`);
    assert.equal(state.switchHref, want.other, `${route} no JS`);
    // Второго языка в разметке нет: прежде обе версии лежали в одном файле. Исключение – ссылки на русскую версию.
    const foreign = await page.evaluate(() => { const box = document.body.cloneNode(true); box.querySelectorAll('[lang="ru"], script, style, template').forEach(node => node.remove()); return box.textContent; });
    assert.ok(foreign.length > 5000, `${route} no JS: text found ${foreign.length}`);
    if (want.lang === "en") assert.doesNotMatch(foreign, CYRILLIC, `${route} no JS: Russian text on the English page`);
    await press(page.locator("#langLink"), want.other);
    await end();
    await page.close();
    checked++;
  }
  await noJsContext.close();
}

// ---------------------------------------------------------------- самопроверка

const early = code => html => html.replace("<head>", () => `<head><script>${code}</script>`);
const on = (route, change) => (html, asked) => (asked === route ? change(html) : html);
const once = code => `if (!sessionStorage.planted) { sessionStorage.planted = 1; ${code} }`;
const refresh = to => `<meta http-equiv="refresh" content="0;url=${to}">`;
/** Каждая из названных страниц по одному разу отправляет на следующую, потом все обычные. */
function sendThrough(...left) {
  return (html, asked) => {
    if (left.length < 2 || asked !== left[0]) return html;
    left.shift();
    return html.replace("<head>", `<head>${refresh(left[0])}`);
  };
}
// [что сломано, какое нарушение ожидается, как сломать]. В первых одиннадцати строках страница в конце открывается верная,
// поэтому заметить ошибку можно только по переходам.
const PLANTS = [
  ["/ goes to the path /ru/ and back while it is being read", /en-US, open \/ru\/: paths \/ru\/ \/ \/ru\/ instead of \/ru\/$/, on("/", early(`const real = document.getElementById.bind(document); document.getElementById = id => { if (id === "langLink") { history.pushState(null, "", "/ru/"); history.pushState(null, "", "/"); } return real(id); };`))],
  ["/ goes to the path /ru/ and back without loading a page", /en-US, open \/: paths \/ \/ru\/ \/ instead of \/$/, on("/", early(`history.pushState(null, "", "/ru/"); history.pushState(null, "", "/");`))],
  ["/ru/ goes to the path / after loading, then Back", /en-US, open \/ru\/: paths \/ru\/ \/ \/ru\/ instead of \/ru\/$/, on("/ru/", early(`addEventListener("load", () => setTimeout(() => { history.pushState(null, "", "/"); history.back(); }, 50));`))],
  ["/ru/ is replaced by / and returns", /en-US, open \/ru\/: requested pages \/ru\/ \/ \/ru\/ instead of \/ru\/$/, (html, asked) => (asked === "/ru/" ? early(once(`location.replace("/");`)) : early(`if (sessionStorage.planted == 1) { sessionStorage.planted = 2; location.replace("/ru/"); }`))(html)],
  ["/ru/ opens itself twice", /en-US, open \/ru\/: requested pages \/ru\/ \/ru\/ instead of \/ru\/$/, on("/ru/", early(once("location.replace(location.href);")))],
  ["a meta refresh of / to /ru/ and back", /en-US, open \/: requested pages \/ \/ru\/ \/ instead of \/$/, sendThrough("/", "/ru/", "/")],
  ["a meta refresh of /ru/ to / and back", /en-US, open \/ru\/: requested pages \/ru\/ \/ \/ru\/ instead of \/ru\/$/, sendThrough("/ru/", "/", "/ru/")],
  ["a reload of /ru/ loads it twice", /en-US, reload \/ru\/: requested pages \/ru\/ \/ru\/ instead of \/ru\/$/, on("/ru/", early(`if (performance.getEntriesByType("navigation")[0].type === "reload") ${once("location.replace(location.href);")}`))],
  ["a reload of / passes through the path /ru/", /en-US, reload \/: paths \/ru\/ \/ instead of none$/, on("/", early(`if (performance.getEntriesByType("navigation")[0].type === "reload") { history.replaceState(null, "", "/ru/"); history.replaceState(null, "", "/"); }`))],
  ["an old address goes through one more page", /en-US, open \/\?lang=ru: requested pages \/ \/ \/ru\/ instead of \/ \/ru\/$/, on("/", html => html.replace("location.replace(target);", `location.replace(sessionStorage.planted ? target : (sessionStorage.planted = 1, location.href));`))],
  ["an old address of the same language loads the page again", /en-US, open \/\?lang=en&source=audit: requested pages \/ \/ instead of \/$/, html => html.replace(`history.replaceState(null, "", target); return;`, "location.replace(target); return;")],
  ["without scripts /ru/ sends to /", /no JS, link from \/ to \/ru\/: requested pages \/ru\/ \/ instead of \/ru\/$/, on("/ru/", html => html.replace("<head>", `<head><noscript>${refresh("/")}</noscript>`))],
  ["/ sends to /ru/ in a second and a half", /en-US, open \/: requested pages \/ \/ru\/ instead of \/$/, on("/", early(`setTimeout(() => location.replace("/ru/"), 1500);`))],
  ["/ru/ sends to / in half a minute, through two timers", /en-US, open \/ru\/: requested pages \/ru\/ \/ instead of \/ru\/$/, on("/ru/", early(`setTimeout(() => setTimeout(() => location.replace("/"), 15000), 15000);`))],
  ["the browser language redirects", /ru-RU, open \/: requested pages \/ \/ru\/ instead of \/$/, on("/", early(`if (/^ru/.test(navigator.language)) location.replace("/ru/");`))],
  ["the pages send to each other without end", /en-US, open \/: the page never settles/, (html, asked) => early(`addEventListener("load", () => location.replace("${asked === "/" ? "/ru/" : "/"}"));`)(html)],
];

async function selfTest() {
  // Пойманная ошибка что-то значит, только если без неё те же проверки чисты.
  await routes();
  let missed = 0;
  for (const [name, expected, change] of PLANTS) {
    let changed = 0, said = "no violations";
    plant = (html, asked) => { const next = change(html, asked); if (next !== html) changed++; return next; };
    try { await routes(); } catch (error) {
      if (!(error instanceof assert.AssertionError)) throw error;
      said = error.message.split("\n")[0]; // дальше Node дописывает своё сравнение списков
    }
    plant = null;
    for (const context of browser.contexts()) await context.close(); // после нарушения вкладки остались открытыми
    if (!changed) throw new Error(`«${name}»: ошибка не внеслась`);
    const caught = expected.test(said);
    if (!caught) missed++;
    console.log(`${caught ? "caught" : "MISSED"} | ${name} | ${said}`);
  }
  console.log(`ROOT LOCALE ROUTES SELF-TEST ${missed ? "FAILED" : "OK"}: planted ${PLANTS.length}, missed ${missed}`);
  return missed ? 1 : 0;
}

let code = 3;
try {
  if (options.length) code = await selfTest();
  else {
    await routes();
    console.log(`ROOT LOCALE ROUTES QA OK: ${checked} page states, ${steps} actions with exact transitions`);
    code = 0;
  }
} catch (error) {
  if (error instanceof assert.AssertionError) code = 1;
  console.error(code === 1 ? error : `ROOT LOCALE ROUTES QA: проверить не удалось – ${error.stack}`);
} finally {
  await browser.close();
  server.close();
}
process.exitCode = code;
