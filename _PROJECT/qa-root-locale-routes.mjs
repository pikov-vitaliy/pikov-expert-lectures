// Адреса и язык главной: / всегда английская, /ru/ всегда русская, язык браузера ни на что не влияет.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const projectDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.dirname(projectDir);
const playwrightPath = path.join(projectDir, ".browser-node", "node_modules", "playwright");
assert.ok(fs.existsSync(playwrightPath), "Playwright is not installed in _PROJECT/.browser-node");
const { chromium } = require(playwrightPath);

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
  response.writeHead(200, { "content-type": mime.get(path.extname(resolved)) || "application/octet-stream" });
  fs.createReadStream(resolved).pipe(response);
});

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ headless: true });

const PAGES = {
  "/": { lang: "en", url: "https://pikov.expert/", ogLocale: "en_US", hero: /Vitaliy Pikov/, role: /Information security architect/, other: "/ru/", otherLang: "ru" },
  "/ru/": { lang: "ru", url: "https://pikov.expert/ru/", ogLocale: "ru_RU", hero: /Виталий Пиков|Пиков Виталий/, role: /Архитектор информационной безопасности/, other: "/", otherLang: "en" },
};
const CYRILLIC = /[Ѐ-ӿ]/;
let checked = 0;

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

try {
  // Русский браузер на / видит английскую страницу и одну строку со ссылкой на русскую; английский на /ru/ – русскую.
  for (const locale of ["en-US", "ru-RU"]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale });
    await context.route(url => url.origin !== base, route => route.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
    const page = await context.newPage(), visited = [], errors = [];
    // причина: переход – это запрос новой страницы; запись состояния страницы в историю (replaceState) переходом не считается
    page.on("request", request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) visited.push(new URL(request.url()).pathname); });
    page.on("pageerror", error => errors.push(error.message));

    await page.goto(`${base}/`, { waitUntil: "load" });
    await expectPage(page, "/");
    assert.deepEqual(visited, ["/"], `${locale}: the browser language does not redirect`);
    // причина: новое условие владельца – язык браузера только показывает строку со ссылкой «Русская версия»
    const line = page.getByRole("link", { name: "Русская версия" });
    assert.equal(await line.count(), locale === "ru-RU" ? 1 : 0, `${locale}: links “Русская версия” on /`);
    if (locale === "ru-RU") {
      await line.click();
      await expectPage(page, "/ru/");
      await page.goBack();
      await expectPage(page, "/");
    }
    await page.goto(`${base}/ru/`, { waitUntil: "load" });
    await expectPage(page, "/ru/");
    assert.equal(await page.locator("#ruLine:visible").count(), 0, `${locale}: no line about the Russian version on /ru/`);

    // Ссылка языка в шапке: туда, перезагрузка, обратно.
    await page.goto(`${base}/`, { waitUntil: "load" });
    await page.click("#langLink");
    await expectPage(page, "/ru/");
    await page.reload({ waitUntil: "load" });
    await expectPage(page, "/ru/");
    await page.click("#langLink");
    await expectPage(page, "/");
    await page.reload({ waitUntil: "load" });
    await expectPage(page, "/");

    // Запись прежней главной о языке в хранилище на адрес не влияет.
    await page.evaluate(() => localStorage.setItem("lang", "ru"));
    await page.goto(`${base}/`, { waitUntil: "load" });
    await expectPage(page, "/");
    await page.evaluate(() => localStorage.setItem("lang", "en"));
    await page.goto(`${base}/ru/`, { waitUntil: "load" });
    await expectPage(page, "/ru/");

    // Прежние ссылки ?lang=: нужный язык, остальные параметры и якорь на месте.
    for (const [from, pathname, rest] of [
      ["/?lang=ru", "/ru/", {}],
      ["/?lang=ru&source=audit#about", "/ru/", { search: "?source=audit", hash: "#about" }],
      ["/?utm_source=t&lang=ru&q=SBOM", "/ru/", { search: "?utm_source=t&q=SBOM" }],
      ["/ru/?lang=en&source=audit#about", "/", { search: "?source=audit", hash: "#about" }],
      ["/?lang=en&source=audit", "/", { search: "?source=audit" }],
      ["/ru/?lang=ru&source=audit#certify", "/ru/", { search: "?source=audit", hash: "#certify" }],
    ]) {
      await page.goto("about:blank");
      await page.goto(base + from, { waitUntil: "load" });
      await page.waitForURL(url => url.pathname === pathname && !url.searchParams.has("lang"), { timeout: 5000 });
      await expectPage(page, pathname, rest);
    }
    assert.deepEqual(errors, [], `${locale}: script errors`);
    await context.close();
  }

  const noJsContext = await browser.newContext({ javaScriptEnabled: false, locale: "ru-RU" });
  await noJsContext.route(url => url.origin !== base, route => route.abort());
  for (const [route, want] of Object.entries(PAGES)) {
    const page = await noJsContext.newPage();
    await page.goto(`${base}${route}`, { waitUntil: "domcontentloaded" });
    const state = await page.evaluate(() => ({ lang: document.documentElement.lang, intro: document.querySelector(".intro")?.innerText || "", heading: document.querySelector("h1")?.innerText || "", switchHref: document.getElementById("langLink")?.getAttribute("href") }));
    assert.equal(state.lang, want.lang, `${route} no JS`);
    assert.match(state.intro, want.hero, `${route} no JS`);
    assert.equal(CYRILLIC.test(state.heading), want.lang === "ru", `${route} no JS: ${state.heading}`);
    assert.equal(state.switchHref, want.other, `${route} no JS`);
    // Второго языка в разметке нет: прежде обе версии лежали в одном файле. Исключение – ссылки на русскую версию.
    const foreign = await page.evaluate(() => { const box = document.body.cloneNode(true); box.querySelectorAll('[lang="ru"], script, style, template').forEach(node => node.remove()); return box.textContent; });
    assert.ok(foreign.length > 5000, `${route} no JS: text found ${foreign.length}`);
    if (want.lang === "en") assert.doesNotMatch(foreign, CYRILLIC, `${route} no JS: Russian text on the English page`);
    await page.locator("#langLink").click();
    assert.equal(new URL(page.url()).pathname, want.other, `${route} no JS: the language link`);
    await page.close();
    checked++;
  }
  await noJsContext.close();

  console.log(`ROOT LOCALE ROUTES QA OK: ${checked} page states`);
} finally {
  await browser.close();
  server.close();
}
