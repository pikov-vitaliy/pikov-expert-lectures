import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
// Названия прежнего работодателя в файле не записаны: они раскодируются из
// former-employer-terms.mjs (слово владельца 28.11.2026).
import { TERMS, DOMAIN_TOKEN, LOGO_TOKEN, MAIN_PARITY_SOURCE, MAIN_PARITY_VISIBLE, escapeRe, fixtureHelpers } from "./former-employer-terms.mjs";
import { PAGE_FILES, attribute, elementsBy, liveMarkup, pageOf, readPage, textOf } from "./root-page.mjs";

const projectDir = dirname(fileURLToPath(import.meta.url));
// причина: главная больше не двуязычная, у каждого языка своя собранная страница. Русские
// утверждения о биографии проверяются на ru/index.html, английские – на index.html, а запреты –
// на обеих сразу.
const english = readPage("en"), russian = readPage("ru");
const rawRoot = `${english.html}\n${russian.html}`;

test("each page carries the biography in its own language only", () => {
  for (const [page, own, other] of [[english, /I work in secure software development/, /Я занимаюсь безопасной разработкой/], [russian, /Я занимаюсь безопасной разработкой/, /I work in secure software development/]]) {
    const section = page.byId("about");
    assert.match(section, own, `${page.file}: biography in the page language`);
    assert.doesNotMatch(section, other, `${page.file}: biography in the other language`);
    assert.doesNotMatch(page.html, /data-l="/, `${page.file}: language pairs belong to the source, not to the page`);
  }
});

// Функция из main – дословно, для паритета с исходной проверкой (ветка ловит не меньше main).
// Видимый текст: без тегов и с декодированными сущностями (&#69; и т. п.), чтобы запрет не обходился кодированием.
function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/gi, " ").replace(/&laquo;/gi, "«").replace(/&raquo;/gi, "»").replace(/&quot;/gi, '"').replace(/&apos;|&#39;/gi, "'").replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ");
}

// ── Проверка «нет прежнего работодателя» (слово владельца 27.11.2026) ─────────────
// Это быстрый слой без браузера для обычных ошибок. Полную проверку, устойчивую к
// маскировке (как страницу прочтёт браузер), выполняет _PROJECT/qa-former-employer.mjs в CI.
// Страница проверяется слоями: исходный HTML (адреса, имена файлов), видимый текст
// (как его прочтёт человек, включая noscript), значения всех атрибутов, CSS content,
// а также содержимое script и template (текст, который скрипт может показать).
const INLINE_TAGS = "a|abbr|b|bdi|bdo|cite|code|data|del|dfn|em|font|i|ins|kbd|label|mark|q|s|samp|small|span|strong|sub|sup|time|u|var|wbr";
const NAMED_ENTITIES = { nbsp: " ", laquo: "«", raquo: "»", bdquo: "„", ldquo: "“", rdquo: "”", quot: '"', apos: "'", amp: "&", lt: "<", gt: ">", ndash: "–", mdash: "—", shy: "", zwj: "", zwnj: "", lrm: "", rlm: "" };

// Сущности раскрываются за один проход: «&#x26;#69;» даёт буквальное «&#69;», а не «E».
// Числовые – и без точки с запятой, как это делает браузер.
function decodeEntities(text) {
  return text.replace(/&(?:#x([0-9a-f]+);?|#(\d+);?|([a-z]+);)/gi, (all, hex, dec, name) => {
    if (hex) return String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff));
    if (dec) return String.fromCodePoint(Math.min(Number(dec), 0x10ffff));
    const key = name.toLowerCase();
    return key in NAMED_ENTITIES ? NAMED_ENTITIES[key] : all;
  });
}

// Для сравнения: NFKC, без невидимых символов (U+00AD, U+200B…, \p{Cf}), похожие буквы
// кириллицы сведены к латинице – смешение кириллицы и латиницы и полноширинные формы ловятся.
const CYR_TO_LAT = { А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", Х: "X", У: "Y", а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", І: "I", ј: "j", ѕ: "s" };
function normaliseForMatch(text, upper = true) {
  const t = upper ? text.toUpperCase().normalize("NFKC").toUpperCase() : text.normalize("NFKC");
  return t.replace(/[\p{Cf}­͏ᅟᅠ឴឵᠎ㅤﾠ]/gu, "")
    .replace(/[А-Яа-яЁёІіЈјЅѕ]/g, ch => CYR_TO_LAT[ch] ?? ch);
}
// Те же слова после свёртки (похожие кириллические буквы стали латинскими), буквы можно
// разделять точкой. Кириллические аббревиатуры – с падежными окончаниями, латинские –
// целым словом.
const dotted = w => [...normaliseForMatch(w)].map(escapeRe).join("\\.?");
const EMPLOYER_WORD = new RegExp(`(?<![\\p{L}\\p{N}])(?:${dotted(TERMS.cyrA)}|${dotted(TERMS.cyrB)}|(?:${dotted(TERMS.latA)}|${dotted(TERMS.latB)}|${dotted(TERMS.latC)})(?![\\p{L}\\p{N}]))`, "iu");
const EMPLOYER_SOURCE = new RegExp(`${escapeRe(DOMAIN_TOKEN)}|${escapeRe(LOGO_TOKEN)}`, "i");
const hasEmployerWord = text => EMPLOYER_WORD.test(normaliseForMatch(text));

function removeComments(html) { return html.replace(/<!--[\s\S]*?-->/g, " "); }
// data: вырезается только как значение атрибута, остальной текст не трогается.
function removeDataUris(html) {
  return html.replace(/(\s[\w:-]+\s*=\s*)(["']?)data:[^"'\s>]*\2/gi, "$1$2$2");
}
function blocks(html, tag) {
  return [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, "gi"))].map(m => m[1]);
}
// Строки CSS content: "…" с раскрытием CSS-экранирования (\4D, \0041 и т. п.).
function cssContentStrings(css) {
  return [...css.matchAll(/content\s*:\s*(["'])((?:\\.|(?!\1).)*)\1/gi)]
    .map(m => m[2].replace(/\\([0-9a-f]{1,6})\s?/gi, (_, h) => String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff))).replace(/\\(.)/g, "$1"));
}

function textLayers(html) {
  const noComments = removeDataUris(removeComments(html));
  const scripts = blocks(noComments, "script").join("\n");
  const styles = blocks(noComments, "style").join("\n");
  const templates = blocks(noComments, "template").join("\n");
  const shown = noComments.replace(/<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const attrSource = [...shown.matchAll(/<[a-z][\w:-]*\b([^>]*)>/gi)].map(m => m[1]).join(" ");
  const attributes = [...attrSource.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)]
    .map(m => decodeEntities(m[2] ?? m[3] ?? m[4] ?? ""));
  const styleAttrs = [...attrSource.matchAll(/style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map(m => decodeEntities(m[1] ?? m[2] ?? ""));
  const visible = decodeEntities(shown
    .replace(new RegExp(`</?(?:${INLINE_TAGS})\\b[^>]*>`, "gi"), "")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ");
  return {
    visible,
    attributes: attributes.join(" \n "),
    css: cssContentStrings(styles + "\n" + styleAttrs.join("\n")).join(" \n "),
    scripts: decodeEntities(scripts),
    templates: decodeEntities(templates.replace(new RegExp(`</?(?:${INLINE_TAGS})\\b[^>]*>`, "gi"), "").replace(/<[^>]+>/g, " ")),
  };
}

// В адресах и именах файлов имя ищется подстрокой (имя внутри имени файла), как в
// исходной проверке; data: не проверяется – в base64 возможны случайные совпадения.
const URL_VALUE = /\s(?:href|src|srcset|action|poster|data|cite|background|formaction|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const EMPLOYER_IN_URL = new RegExp(Object.values(TERMS).map(w => escapeRe(normaliseForMatch(w))).join("|"), "u");
function urlMentions(html) {
  for (const m of removeComments(html).matchAll(URL_VALUE)) {
    const value = decodeEntities(m[1] ?? m[2] ?? m[3]);
    if (/^\s*data:/i.test(value)) continue;
    let decoded = value;
    try { decoded = decodeURIComponent(value); } catch { /* «100%» – проверяется как есть */ }
    if (EMPLOYER_IN_URL.test(normaliseForMatch(value)) || EMPLOYER_IN_URL.test(normaliseForMatch(decoded))) return true;
  }
  return false;
}

function employerMentions(html) {
  const layers = textLayers(html);
  const found = [];
  if (urlMentions(html)) found.push("url");
  if (EMPLOYER_SOURCE.test(removeDataUris(removeComments(html)))) found.push("source");
  for (const [name, text] of Object.entries(layers)) {
    if (hasEmployerWord(text) || EMPLOYER_SOURCE.test(text)) found.push(name);
  }
  return found;
}

// Все обозначения «АО «…»» в видимом тексте и в строках скриптов (подвал презентаций
// вставляется скриптом); кавычки и пробелы приведены к одному виду.
function joinStockCompanies(html) {
  const layers = textLayers(html);
  const text = normaliseForMatch(layers.visible + " \n " + layers.scripts, false).replace(/[   ]/g, " ");
  return [...text.matchAll(/(?<![\p{L}])AO\s*[«„"“]\s*([^«»„“”"]{1,40}?)\s*[»“”"]/gu)]
    .map(m => m[1].replace(/[A-Za-z]/g, ch => ({ A: "А", B: "В", E: "Е", K: "К", M: "М", H: "Н", O: "О", P: "Р", C: "С", T: "Т", X: "Х", Y: "У", a: "а", e: "е", o: "о", p: "р", c: "с", y: "у", x: "х" })[ch] ?? ch));
}

const HIDDEN_ATTR = /\shidden(?=[\s=>/]|$)|\sinert(?=[\s=>/]|$)|aria-hidden\s*=\s*["']?true|display\s*:\s*none|visibility\s*:\s*hidden|content-visibility\s*:\s*hidden/i;

// Абзац о сервисе SCA/SBOM в «Обо мне»: виден, на языке страницы и с согласованными цифрами.
const SERVICE_SENTENCE = { ru: /Единолично создал/, en: /I designed, built, and deployed/ };
function serviceParagraph(html, lang) {
  const sentence = SERVICE_SENTENCE[lang];
  const section = liveMarkup(html).replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ").match(/<section\b[^>]*\bid="about"[^>]*>([\s\S]*?)<\/section>/i);
  if (!section) return { error: "about section not found" };
  if (HIDDEN_ATTR.test(section[0].match(/^<section\b[^>]*>/i)[0])) return { error: "about section is hidden" };
  const articles = [...section[1].matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/gi)];
  const article = articles.find(a => /SCA(?:\/| and )SBOM/.test(a[2]) && sentence.test(a[2]));
  if (!article) return { error: "service article not found" };
  if (HIDDEN_ATTR.test(article[1])) return { error: "service article is hidden" };
  const paragraph = [...article[2].matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)].find(p => sentence.test(p[2]));
  if (!paragraph) return { error: "service paragraph not found" };
  if (HIDDEN_ATTR.test(paragraph[1])) return { error: "service paragraph is hidden" };
  // Скрытая часть абзаца не считается: фраза и числа должны быть видны.
  const shown = paragraph[2].replace(/<([a-z]+)\b([^>]*)>[\s\S]*?<\/\1>/gi, (all, _, attrs) => HIDDEN_ATTR.test(attrs) ? " " : all);
  return { text: textLayers(shown).visible };
}

function serviceClaimProblems(html, lang) {
  const p = serviceParagraph(html, lang);
  if (p.error) return [p.error];
  const problems = [];
  const expect = (cond, msg) => { if (!cond) problems.push(msg); };
  if (lang === "ru") {
    expect(/Единолично создал и ввёл в эксплуатацию сервис SCA\/SBOM/.test(p.text), "ru: achievement sentence");
    const money = p.text.match(/\d[\d\s,.]*\s*млн[^.,;)]*/g) ?? [];
    const code = p.text.match(/\d[\d\s,.]*\s*тыс\.\s*строк[^.;)]*/g) ?? [];
    expect(money.length === 1 && /^18 млн ₽ в год$/.test(money[0].trim()), `ru: one amount «18 млн ₽ в год» (got ${JSON.stringify(money)})`);
    expect(code.length === 1 && /^130 тыс\. строк кода$/.test(code[0].trim()), `ru: one code size «130 тыс. строк кода» (got ${JSON.stringify(code)})`);
    expect(/оценка поставщика сопоставимого on-prem-решения: порядка 18 млн ₽ в год/.test(p.text), "ru: amount is the vendor's estimate");
  } else {
    // причина: английский текст главной переписан 31.12 по слову владельца; числа и оговорка те же.
    expect(/I designed, built, and deployed an SCA and SBOM service on my own/.test(p.text), "en: achievement sentence");
    const money = p.text.match(/RUB\s*\d[\d\s,.]*\s*million[^.,;)]*/gi) ?? [];
    const code = p.text.match(/\d[\d,.]*\s*(?:million\s+|thousand\s+)?lines of code\b[^.;)]*/gi) ?? [];
    expect(money.length === 1 && /^RUB 18 million a year$/.test(money[0].trim()), `en: one amount «RUB 18 million a year» (got ${JSON.stringify(money)})`);
    expect(code.length === 1 && /^130,000 lines of code$/.test(code[0].trim()), `en: one code size «130,000 lines of code» (got ${JSON.stringify(code)})`);
    expect(/that the vendor estimated would cost about RUB 18 million a year/.test(p.text), "en: amount is the vendor's estimate");
  }
  return problems;
}

const about = russian.byId("about");
const aboutText = about
  .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
  .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;|&#160;/gi, " ")
  .replace(/&amp;/gi, "&")
  .replace(/\s+/g, " ")
  .trim();

function educationGroup(labelId) {
  return about.match(new RegExp(`<div class="education-group"[^>]*aria-labelledby="${labelId}"[\\s\\S]*?<\\/div>`, "i"))?.[0] ?? "";
}

test("public biography uses the approved neutral state-sector wording", () => {
  // Решение владельца 21.11.2026: биография совпадает с LinkedIn – государственная
  // компания, без «места службы» и испытательной лаборатории.
  assert.match(aboutText, /С 2001 по 2022 год работал в государственной компании/i);
  assert.match(textOf(english.byId("about")), /From 2001 to 2022, I worked at a state-owned company/);
  // причина: в данных поиска лежат запросы читателей, среди них «testing laboratory» у курса
  // для испытательных лабораторий; биографии там нет, остальная страница проверяется целиком.
  const outsideSearch = [english, russian].map(page => page.html.replace(page.byId("materials"), "")).join("\n");
  assert.ok(outsideSearch.length > 200000);
  assert.doesNotMatch(outsideSearch, /мест[оа] службы|После службы|public service|testing laboratory|испытательной лаборатории/i, "biography: wording about the former service or a testing laboratory");
  // Запрет на Минобороны — только в биографии. Раньше он стоял на весь файл,
  // и из-за этого из описания лекции по сертификации вырезали регулятора,
  // хотя вся лекция построена вокруг систем ФСТЭК, ФСБ и Минобороны.
  for (const text of [aboutText, textOf(english.byId("about"))]) assert.doesNotMatch(text, /Министерств[ао]\s+обороны|Минобороны|ЦНИИ\s+ВВС|Ministry of Defen/i);
  assert.doesNotMatch(rawRoot, /Тамбовск|ЦНИИ\s+ВВС/i);
  // Минобороны как ЛИЧНАЯ регалия запрещено где угодно на странице.
  assert.doesNotMatch(rawRoot, /(?:награды|звания)[^<]{0,40}Минобороны/i);
  // Бывший работодатель — нигде и ни в одной языковой ветке.
  assert.doesNotMatch(rawRoot, /\u041c\u0410\u0421\u041a\u041e\u041c|MASCOM/i);
});

test("professional profile explains current security engineering practice", () => {
  for (const required of [
    /security-by-design/i,
    /моделировани[ея] угроз/i,
    /C\/C\+\+/i,
    /SAST/i,
    /DAST/i,
    /фаззинг/i,
    /SCA/i,
    /SBOM/i,
    /CycloneDX/i,
    /SPDX/i,
    /VEX\/OpenVEX/i,
    /security gates[^<]{0,80}CI\/CD/i,
  ]) {
    assert.match(aboutText, required, `missing professional-profile concept: ${required}`);
  }
});

test("standards profile balances Russian and international practice", () => {
  for (const required of [
    /ГОСТ Р 56939-2024/i,
    /ГОСТ Р 71207-2024/i,
    /NIST SSDF/i,
    /OWASP (?:SAMM|ASVS)/i,
    /CWE/i,
    /ISO\/IEC 27001/i,
    /ISO\/IEC 27034/i,
    /CERT C\/C\+\+/i,
    /MISRA C\/C\+\+/i,
  ]) {
    assert.match(aboutText, required, `missing standards-profile concept: ${required}`);
  }
});

test("education is presented as a substantial continuing professional path", () => {
  for (const required of [
    /Высшее инженерное образование/i,
    /Автоматизированные системы обработки информации и управления/i,
    /Профессиональная переподготовка/i,
    /Информационная безопасность.{0,80}2017|2017.{0,80}Информационная безопасность/i,
    /Противодействие иностранным техническим разведкам.{0,80}2019|2019.{0,80}Противодействие иностранным техническим разведкам/i,
    /Педагогика профессионального образования.{0,80}2020|2020.{0,80}Педагогика профессионального образования/i,
    /Техническая защита информации.{0,80}2021|2021.{0,80}Техническая защита информации/i,
    /Практическая психология.{0,80}2022|2022.{0,80}Практическая психология/i,
    /Искусственный интеллект в образовании.{0,80}2024|2024.{0,80}Искусственный интеллект в образовании/i,
    /Повышение квалификации и дополнительная подготовка/i,
    /анализ архитектуры и экспертиза исходного кода/i,
    /Python/i,
    /нейронн/i,
    /KasperskyOS/i,
    /АСУ ТП/i,
    /Astra Linux/i,
    /Windows Server/i,
    /Active Directory/i,
  ]) {
    assert.match(aboutText, required, `missing education or continuing-training item: ${required}`);
  }
  assert.doesNotMatch(aboutText, /удостоверени[ея]\s*№|диплом\s*№|рег\.\s*№/i);

  const retraining = educationGroup("retraining-title");
  const continuing = educationGroup("continuing-education-title");
  const secureDevelopmentQualification = /Специалист по процессам разработки безопасного программного обеспечения/i;
  assert.doesNotMatch(retraining, secureDevelopmentQualification);
  assert.match(continuing, secureDevelopmentQualification);
  assert.match(continuing, /200\s*час/i);
  assert.equal(aboutText.match(new RegExp(secureDevelopmentQualification.source, "gi"))?.length, 1);
  assert.doesNotMatch(about, /<time(?![^>]*\bdatetime=)[^>]*>/i);
});

test("teaching and research results are specific without overstating scope", () => {
  assert.match(aboutText, /более 25 лет/i);
  assert.match(aboutText, /более 10 лет.{0,80}препода/i);
  // Числа – слово владельца 27.11.2026: более 200 защит ВКР, несколько сотен студентов в год.
  assert.match(aboutText, /выпускных квалификационных работ.{0,20}более 200 студентов/i);
  assert.match(aboutText, /несколько сотен студентов/i);
  assert.match(aboutText, /10 авторских курс/i);
  assert.doesNotMatch(aboutText, /более 100 специалист/i);
  assert.match(aboutText, /более 40.{0,40}вебинар/i);
  assert.match(aboutText, /более 40.{0,40}научн.{0,20}публикац/i);
  assert.doesNotMatch(aboutText, /все (?:курсы|материалы|лекции).{0,100}согласован.{0,40}ФСТЭК/i);
});

test("credentials are accurate and the personal site is explicitly independent", () => {
  assert.match(aboutText, /Заслуженный доцент.{0,100}РосНОУ/i);
  assert.match(aboutText, /Astra Linux Special Edition 1\.8(?!\/)/i);
  assert.doesNotMatch(aboutText, /Astra Linux Special Edition 1\.7\/1\.8/i);
  // Перечень подтверждён Виталием по его собственному слайду (2026-08-16):
  // MCT, MCITP, MCPS, MCSA, MCTS — без дат. Датировка «MCT в 2014–2016 годах»
  // была добавлена сторонним агентом и подтверждения не получила.
  assert.match(aboutText, /Microsoft Certified:.{0,80}MCT.{0,40}MCITP.{0,40}MCPS.{0,40}MCSA.{0,40}MCTS/i);
  assert.doesNotMatch(aboutText, /Microsoft Certified Trainer.{0,60}201\d/i);
  assert.match(aboutText, /независимый авторский образовательный проект/i);
  assert.match(aboutText, /независимо от прежних работодателей и учебных центров/i);
  // Слово владельца 27.11.2026: про сервис SCA/SBOM – «как в резюме, с цифрами», но как достижение,
  // без названия работодателя; сумма – только как оценка поставщика сопоставимого решения.
  for (const page of [english, russian]) assert.deepEqual(serviceClaimProblems(page.html, page.lang), [], `service paragraph in ${page.file}`);
});

/* Почта и Telegram стоят на обеих главных и в трёх источниках. Сами значения здесь не записаны: верным
   считается то, что стоит в большинстве мест, и другого не должно быть нигде. */
const CONTACT_SOURCES = ["_PROJECT/home/texts.json", "_PROJECT/home/profile.json", "_PROJECT/home/about.html"];
const CONTACT_FILES = [...Object.values(PAGE_FILES), ...CONTACT_SOURCES];
const CONTACT_VALUES = {
  почта: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  Telegram: /(?<=\bt(?:elegram)?\.me\/|Telegram[\s·]*@|"telegram":")\w+/g,
};
const CONTACT_LINKS = { почта: /^\s*mailto:/i, Telegram: /^\s*(?:tg:|(?:https?:)?\/\/(?:www\.)?t(?:elegram)?\.me\b)/i };
const projectFile = name => readFileSync(resolve(projectDir, "..", name), "utf8");
/** JSON сначала разбирается: отступы, пробелы и буквы, записанные кодами, значений не меняют. */
const contactText = (name, text) => (name.endsWith(".json") ? JSON.stringify(JSON.parse(text)) : text);

/** Что не так с контактами в файлах { имя: текст }. Пустой список – почта и Telegram везде одни и те же, и каждая ссылка на них полная. */
function contactProblems(files) {
  const problems = [], common = {};
  const same = (place, got, want) => { if (got !== want) problems.push(`${place}: «${got ?? ""}», а нужно ${want}`); };
  for (const [kind, pattern] of Object.entries(CONTACT_VALUES)) {
    const places = Object.entries(files).flatMap(([file, text]) => [...contactText(file, text).matchAll(pattern)].map(match => ({ file, value: match[0] })));
    const times = value => places.filter(place => place.value === value).length;
    common[kind] = places.map(place => place.value).sort((a, b) => times(b) - times(a))[0];
    for (const { file, value } of places) if (value !== common[kind]) problems.push(`${file}, ${kind}: ${value}, а в остальных местах ${common[kind]}`);
    for (const file of CONTACT_FILES) if (!places.some(place => place.file === file)) problems.push(`${file}, ${kind}: не найдено`);
  }
  // Пустой адрес значения не содержит, и поиск выше его не видит. Поэтому каждое место сверяется целиком.
  const addresses = { почта: `mailto:${common["почта"]}`, Telegram: `https://t.me/${common.Telegram}` }, captions = { почта: common["почта"], Telegram: `@${common.Telegram}` };
  const linksIn = html => elementsBy(liveMarkup(html), "<a\\b[^>]*>").flatMap(link => {
    const href = attribute(link, "href") ?? "", kind = Object.keys(CONTACT_LINKS).find(name => CONTACT_LINKS[name].test(href));
    return kind ? [{ kind, href, caption: textOf(link) }] : [];
  });
  const complete = (place, link) => {
    same(`${place}, ссылка, ${link.kind}`, link.href, addresses[link.kind]);
    if (!link.caption.split(" ").includes(captions[link.kind])) problems.push(`${place}, подпись ссылки, ${link.kind}: «${link.caption}», в ней нет ${captions[link.kind]}`);
  };
  const person = (place, record) => {
    same(`${place}, данные об авторе, email`, record.email, addresses["почта"]);
    same(`${place}, данные об авторе, sameAs`, [record.sameAs].flat().join(", "), addresses.Telegram);
  };
  // Адрес и подпись верны у каждой ссылки, даже в заготовке и в noscript. Доступными ниже считаются только действующие.
  const opened = html => html.replace(/<\/?(?:template|noscript)\b[^>]*>/gi, "");
  for (const [file, text] of Object.entries(files)) if (file.endsWith(".html")) for (const link of linksIn(opened(text))) complete(file, link);
  for (const [lang, file] of Object.entries(PAGE_FILES)) {
    const page = pageOf(files[file], lang);
    for (const id of ["about", "contacts"]) {
      const kinds = linksIn(page.byId(id)).map(link => link.kind);
      for (const kind of Object.keys(CONTACT_LINKS)) same(`${file}, #${id}, ссылок, ${kind}`, String(kinds.filter(name => name === kind).length), "1");
    }
    person(file, page.json("ld-profile")["@graph"][0]);
    person(`_PROJECT/home/profile.json, ${lang}`, JSON.parse(files["_PROJECT/home/profile.json"])[lang]["@graph"][0]);
  }
  const { mail, telegram } = JSON.parse(files["_PROJECT/home/texts.json"]);
  same("_PROJECT/home/texts.json, mail", mail, common["почта"]);
  same("_PROJECT/home/texts.json, telegram", telegram, common.Telegram);
  return problems;
}

test("the mail address and the Telegram name are the same on both pages and in every source", t => {
  // Новая версия сайта и карта курсов берут те же контакты, поэтому сверяются заодно.
  const others = ["new/index.html", "new/ru/index.html", "course-map.html", "ru/course-map.html"];
  const files = Object.fromEntries([...CONTACT_FILES, ...others].map(name => [name, projectFile(name)]));
  assert.deepEqual(contactProblems(files), []);
  // Те же источники, записанные с другими отступами и пробелами, – те же контакты.
  const [dense, loose] = [JSON.stringify, value => JSON.stringify(value, null, 4).replaceAll('": ', '"  :   ')].map(write =>
    Object.fromEntries(CONTACT_SOURCES.filter(name => name.endsWith(".json")).map(name => [name, write(JSON.parse(files[name]))])));
  for (const name of Object.keys(dense)) assert.notEqual(dense[name], loose[name], `${name}: способы записи совпали`);
  for (const rewritten of [dense, loose]) assert.deepEqual(contactProblems({ ...files, ...rewritten }), []);

  // Другое значение в любом одном месте обязано найтись, и названы должны быть это место и только этот файл.
  let planted = 0;
  for (const [name, text] of Object.entries(files)) for (const [kind, pattern] of Object.entries(CONTACT_VALUES)) for (const match of contactText(name, text).matchAll(pattern)) {
    const source = contactText(name, text), problems = contactProblems({ ...files, [name]: `${source.slice(0, match.index)}x${source.slice(match.index)}` });
    assert.ok(problems[0]?.startsWith(`${name}, ${kind}: x`) && problems.every(problem => problem.startsWith(`${name}, `)), `${name}, знак ${match.index}: ${problems.join("; ") || "не замечено"}`);
    planted++;
  }
  assert.ok(planted > 30, `мест с контактами только ${planted}`);
  // Адрес пропал из одного места, остальные верны. where – номер этого места в файле.
  const lose = (from, to, where = 0) => text => { const place = [...text.matchAll(from)][where]; return place ? text.slice(0, place.index) + to + text.slice(place.index + place[0].length) : text; };
  const inJson = change => text => { const value = JSON.parse(text); change(value); return JSON.stringify(value); };
  const MAIL_HREF = /href="mailto:[^"]+"/g, TELEGRAM_HREF = /href="https:\/\/t\.me\/[^"]+"/g;
  for (const [name, words, spoil] of [
    ["index.html", /index\.html, ссылка, почта: «mailto:»/, lose(MAIL_HREF, 'href="mailto:"')],
    ["ru/index.html", /ссылка, почта: «mailto:»/, lose(MAIL_HREF, 'href="mailto:"', 1)],
    ["index.html", /ссылка, Telegram: «https:\/\/t\.me\/»/, lose(TELEGRAM_HREF, 'href="https://t.me/"', 1)],
    ["ru/index.html", /ссылка, Telegram: «https:\/\/t\.me»/, lose(TELEGRAM_HREF, 'href="https://t.me"')],
    ["index.html", /#about, ссылок, почта: «0»/, lose(MAIL_HREF, 'href=""')],
    ["ru/index.html", /#contacts, ссылок, Telegram: «0»/, lose(TELEGRAM_HREF, "", 1)],
    ["ru/index.html", /#about, ссылок, Telegram: «0»/, lose(/<a\b[^>]*href="https:\/\/t\.me\/[^"]+"[^>]*>[^<]*<\/a>/g, "<!-- $& -->")],
    ["ru/index.html", /ссылка, Telegram: «http:/, lose(/href="https:\/\/t\.me\//g, 'href="http://t.me/')],
    ["index.html", /подпись ссылки, почта: «»/, lose(/(?<=href="mailto:[^"]+">)[^<]+/g, "")],
    ["ru/index.html", /подпись ссылки, Telegram: «Telegram»/, lose(/(?<=>Telegram)[\s·]*@\w+/g, "", 1)],
    ["index.html", /данные об авторе, email: «mailto:»/, lose(/"email":"mailto:[^"]+"/g, '"email":"mailto:"')],
    ["ru/index.html", /данные об авторе, email: «[^m]/, lose(/"email":"mailto:/g, '"email":"')],
    ["index.html", /данные об авторе, sameAs: «»/, lose(/"sameAs":\["[^"]*"\]/g, '"sameAs":[]')],
    ["ru/index.html", /данные об авторе, sameAs: «https:\/\/t\.me\/»/, lose(/"sameAs":\["[^"]*"\]/g, '"sameAs":["https://t.me/"]')],
    ["_PROJECT/home/profile.json", /profile\.json, ru, данные об авторе, email: «mailto:»/, inJson(value => { value.ru["@graph"][0].email = "mailto:"; })],
    ["_PROJECT/home/profile.json", /profile\.json, en, данные об авторе, sameAs: «»/, inJson(value => { delete value.en["@graph"][0].sameAs; })],
    ["_PROJECT/home/about.html", /about\.html, ссылка, Telegram: «https:\/\/t\.me\/»/, lose(TELEGRAM_HREF, 'href="https://t.me/"', 1)],
    ["_PROJECT/home/texts.json", /texts\.json, Telegram: не найдено/, inJson(value => { delete value.telegram; })],
    ["_PROJECT/home/texts.json", /texts\.json, mail: «»/, inJson(value => { value.lead = value.mail; value.mail = ""; })],
    ["new/index.html", /new\/index\.html, ссылка, почта: «mailto:»/, lose(MAIL_HREF, 'href="mailto:"')],
  ]) {
    const spoiled = spoil(files[name]);
    assert.notEqual(spoiled, files[name], `${name}: ошибка не внеслась: ${words}`);
    assert.match(contactProblems({ ...files, [name]: spoiled }).join("; "), words);
    planted++;
  }
  // Ссылка записана, но человек её не видит: она в заготовке или в тексте для браузера без сценариев.
  const LINKS = { почта: /<a\b[^>]*href="mailto:[^"]+"[^>]*>[^]*?<\/a>/g, Telegram: /<a\b[^>]*href="https:\/\/t\.me\/[^"]+"[^>]*>[^]*?<\/a>/g };
  for (const name of Object.values(PAGE_FILES)) for (const [kind, link] of Object.entries(LINKS)) for (const [open, close] of [["<template>", "</template>"], ["<template><template></template>", "</template>"], ["<noscript>", "</noscript>"]]) {
    for (const [where, id] of ["about", "contacts"].entries()) {
      let n = 0;
      const spoiled = files[name].replace(link, tag => (n++ === where ? open + tag + close : tag));
      assert.deepEqual(contactProblems({ ...files, [name]: spoiled }), [`${name}, #${id}, ссылок, ${kind}: «0», а нужно 1`], `${open}: не замечено`);
      const wrong = spoiled.replace(open + files[name].match(link)[where], place => place.replace(/href="[^"]+"/, kind === "почта" ? 'href="mailto:"' : 'href="https://t.me/"'));
      assert.notEqual(wrong, spoiled);
      assert.ok(contactProblems({ ...files, [name]: wrong }).some(problem => problem.startsWith(`${name}, ссылка, ${kind}: «`)), `${open}: неполный адрес не замечен`);
      planted += 2;
    }
  }
  t.diagnostic(`внесённых ошибок ${planted}`);
});

/** Числа текста по возрастанию. «130 тыс.» и «130,000» – одно число, «18 млн» и «18 million» тоже. */
function numbersIn(text) {
  const units = [[/^\s*(?:тыс|thousand)/i, 1e3], [/^\s*(?:млн|million)/i, 1e6], [/^\s*(?:млрд|billion)/i, 1e9]];
  return [...text.matchAll(/\d{1,3}(?:[ \u00a0,]\d{3})+(?!\d)|\d+(?:[.,]\d+)?/g)].map(match => {
    const number = Number(/[ \u00a0,]\d{3}/.test(match[0]) ? match[0].replace(/\D/g, "") : match[0].replace(",", "."));
    return number * (units.find(([unit]) => unit.test(text.slice(match.index + match[0].length)))?.[1] ?? 1);
  }).sort((a, b) => a - b);
}

/** Пары «русский текст – английский текст» из источника «Обо мне», в которых разошлись числа. */
function differentNumbers(source) {
  const pairs = [...source.matchAll(/data-l="ru">([\s\S]*?)<\/span>\s*<span(?: class="[^"]*")? data-l="en">([\s\S]*?)<\/span>/g)].map(match => [textOf(match[1]), textOf(match[2])]);
  assert.equal(pairs.length, source.split('data-l="ru"').length - 1, "about.html: у русского текста нет английского рядом");
  return pairs.filter(([ru, en]) => numbersIn(ru).join() !== numbersIn(en).join()).map(pair => pair.join(" | "));
}

test("the biography gives the same numbers in both languages", t => {
  const source = projectFile("_PROJECT/home/about.html");
  assert.deepEqual(numbersIn("130 тыс. строк, 18 млн ₽, 25 лет"), numbersIn("RUB 18 million, 130,000 lines, 25 years"));
  assert.deepEqual(numbersIn("1.8 и 12 500"), [1.8, 12500]);
  assert.deepEqual(differentNumbers(source), []);
  // Каждое число по очереди меняется в одном языке: расхождение обязано найтись.
  let planted = 0;
  for (const span of source.matchAll(/data-l="(?:ru|en)">([\s\S]*?)<\/span>/g)) for (const digit of span[1].matchAll(/(?<![\d&#])\d/g)) {
    const at = span.index + span[0].indexOf(">") + 1 + digit.index;
    const spoiled = `${source.slice(0, at)}${(Number(digit[0]) + 1) % 10}${source.slice(at + 1)}`;
    assert.equal(differentNumbers(spoiled).length, 1, `не замечено: ${source.slice(at - 20, at + 20)}`);
    planted++;
  }
  assert.ok(planted > 20, `чисел в парах только ${planted}`);
  // То же на готовых страницах: на каждую попадает весь раздел, включая числа вне пар.
  const shown = [english, russian].map(page => numbersIn(textOf(page.byId("about"))));
  assert.ok(shown[0].length > planted / 2);
  assert.deepEqual(shown[0], shown[1], "числа раздела на двух страницах");
  t.diagnostic(`внесённых ошибок ${planted}, чисел в разделе ${shown[0].length}`);
});

test("every public page lists the same Microsoft certifications", () => {
  // Расхождение уже случалось: главную правил один агент, лекционные страницы
  // остались с прежним списком, и сайт сам себе противоречил.
  const expected = ["MCT", "MCITP", "MCPS", "MCSA", "MCTS"];
  const sources = [
    [english.file, english.live],
    [russian.file, russian.live],
    ...["astralinux01", "astralinux02"].map(folder => [
      `${folder}/index.html`,
      readFileSync(resolve(projectDir, "..", folder, "index.html"), "utf8"),
    ]),
  ];
  for (const [label, html] of sources) {
    const line = html.match(/Microsoft (?:Certifi|credentials include )[^<]*<b>([^<]+)<\/b>/)?.[1].replace("Microsoft Certified Trainer (MCT)", "MCT").replace(", and ", ", ");
    assert.ok(line, `${label}: no Microsoft certification list found`);
    const listed = line.split(/[,\s]+/).filter(Boolean);
    assert.deepEqual(listed, expected, `${label} lists ${listed.join(", ")}`);
  }
});

test("hero and Person schema use language-consistent professional positioning", () => {
  // Регалии – дословно по общему образцу (kamaz-ai, rubin), слово владельца 27.11.2026.
  const roleRu = "Архитектор информационной безопасности<br>• РБПО • DevSecOps • AppSec<br>Лектор и автор образовательных программ по ИБ и РБПО";
  const roleEn = "Information security architect<br>• SSDLC • DevSecOps • AppSec<br>I design and teach courses on information security and secure software development.";
  const jobEn = "Information security architect";
  const personOf = page => page.json("ld-profile")["@graph"].find(node => node["@type"] === "Person");
  for (const [page, role] of [[russian, roleRu], [english, roleEn]]) {
    const shown = [...page.live.matchAll(/<p class="role">([\s\S]*?)<\/p>/g)].map(match => match[1]);
    assert.deepEqual(shown, [role], `${page.file}: role under the name`);
  }
  assert.equal(personOf(english).jobTitle, jobEn, "the English default document must ship English static JSON-LD");
  const universities = {
    en: ["Moscow Aviation Institute (MAI)", "Moscow Polytechnic University", "Russian New University (RosNOU)"],
    ru: ["Московский авиационный институт (МАИ)", "Московский политехнический университет", "Российский новый университет (РосНОУ)"],
  };
  for (const page of [english, russian]) {
    const { lang } = page, list = personOf(page).affiliation;
    assert.ok(Array.isArray(list), `${lang}: affiliation must be a list`);
    assert.ok(list.every(item => item["@type"] === "CollegeOrUniversity"), `${lang}: every affiliation is a university`);
    assert.deepEqual(list.map(item => item.name), universities[lang], `${lang}: MAI, Moscow Polytech and RosNOU`);
  }
});

test("former-employer guard catches disguised names and ignores look-alikes", () => {
  // Уловки, найденные Codex 27.11 (круги 3–4 и ревью плана): каждая должна срабатывать.
  const { cyrA: CN, cyrB: CM, latA: LN, latB: LM, latC: LS } = TERMS;
  const H = fixtureHelpers;
  const [A, B] = H.halves(LM);
  const caught = {
    plain: `<p>Проект ${LM}</p>`,
    cyrillic: `<p>АО ${CN} ${CM}</p>`,
    entity: `<p>${H.ent(LM, 2, ";")}</p>`,
    hexEntity: `<p>${H.hexEnt(LM, 2, ";")}</p>`,
    splitByTag: `<p>${A}<strong>${B}</strong></p>`,
    splitByIns: `<p>${CM.slice(0, 2)}<ins>${CM.slice(2)}</ins></p>`,
    titleEntity: `<p title="${H.ent(LM, 2, ";")}">x</p>`,
    hrefEntity: `<a href="https://${H.lower(LS)}-${H.ent(H.lower(LM), 2, ";")}.ru/">x</a>`,
    altText: `<img alt="Логотип ${CN}" src="x.png">`,
    domainInSource: `<link href="https://${DOMAIN_TOKEN}.ru/">`,
    logoFile: `<img src="assets/${LOGO_TOKEN}.png" alt="">`,
    logoFileCamel: `<img src="/assets/logo${LM}.svg" alt="Логотип заказчика">`,
    numericNoSemicolon: `<p>${H.ent(LM, 2)}</p>`,
    unquotedAttr: `<a title=${LM} href=#>x</a>`,
    otherAttr: `<div data-x="${CN}">x</div>`,
    zeroWidth: `<p>${A}\u200B${B}</p>`,
    softHyphen: `<p>${CM.slice(0, 2)}&shy;${CM.slice(2)}</p>`,
    mixedScript: `<p>${LM[0]}${CM.slice(1)}</p>`,
    fullWidth: `<p>${H.wide(LM)}</p>`,
    noscript: `<noscript><p>${LM}</p></noscript>`,
    template: `<template><p>${LM}</p></template><p>текст</p>`,
    cssContent: `<style>.x::after{content:'${H.cssEsc(LM, 2)}'}</style><p>x</p>`,
    styleAttr: `<p style="--a:1" data-c="x">x</p><style>.y::before{content:"${CN}"}</style>`,
    scriptText: `<script>footer.textContent = 'АО ${CN} ${CM}';</script>`,
  };
  for (const [name, html] of Object.entries(caught)) {
    assert.ok(employerMentions(html).length > 0, `${name} must be caught: ${html}`);
  }
  // Допустимое: слова и идентификаторы с теми же буквами, данные data:, литерал сущности, текст в скриптах.
  const allowed = {
    germanWord: `<p>Ver${H.lower(LM)}ung</p>`,
    identifier: `<p>l${H.lower(LS).slice(0, 3)}${LS[3]}ache</p>`,
    dataUri: `<img src="data:image/png;base64,${Buffer.from(`ABC${LM}DEF`).toString("base64")}" alt="">`,
    literalEntity: `<p>${A}&#x26;#${H.code(LM, 2)};${LM.slice(3)}</p>`,
    commented: `<!-- ${LM} --><p>текст</p>`,
    scriptIdentifier: `<script>const ${H.lower(LM)}Count = 1;</script><p>текст</p>`,
    styleSelector: `<style>.${H.lower(LN)}Like{}</style><p>текст</p>`,
  };
  for (const [name, html] of Object.entries(allowed)) {
    assert.deepEqual(employerMentions(html), [], `${name} must not be flagged: ${html}`);
  }
});

test("service paragraph guard rejects hidden, commented and contradictory variants", () => {
  const good = { ru: russian.html, en: english.html };
  for (const lang of ["ru", "en"]) assert.deepEqual(serviceClaimProblems(good[lang], lang), [], `the published ${lang} page passes`);
  const ruStart = "<p>Выстраиваю РБПО", enStart = "<p>I set up secure development as a working engineering process";
  const variants = {
    commentedEnglish: ["en", /<p>I set up secure development as a working engineering process[\s\S]*?<\/p>/, "<!-- $& -->"],
    innerTemplate: ["ru", /<p>Выстраиваю РБПО[\s\S]*?<\/p>/, "<template><template></template>$&</template>"],
    noscriptEnglish: ["en", /<p>I set up secure development as a working engineering process[\s\S]*?<\/p>/, "<noscript>$&</noscript>"],
    hiddenParagraph: ["ru", ruStart, "<p hidden>Выстраиваю РБПО"],
    hiddenEnglish: ["en", enStart, "<p aria-hidden=\"true\">I set up secure development as a working engineering process"],
    hiddenAmount: ["ru", "порядка 18 млн ₽ в год", "<span hidden>порядка 18 млн ₽ в год</span>"],
    wrongAmountTooRu: ["ru", "порядка 18 млн ₽ в год)", "порядка 18 млн ₽ в год; позже 118 млн ₽ в месяц)"],
    wrongAmountEn: ["en", "about RUB 18 million a year", "about RUB 118 million a month"],
    extraCodeSize: ["ru", "около 130 тыс. строк кода", "около 130 тыс. строк кода, позже 230 тыс. строк кода"],
    wrongCodeEn: ["en", "about 130,000 lines of code", "about 13,000 lines of code"],
    extraCodeEn: ["en", "about 130,000 lines of code", "about 130,000 lines of code, later 230,000 lines of code"],
    noEstimateEn: ["en", "that the vendor estimated would cost", "that cost"],
  };
  for (const [name, [lang, from, to]] of Object.entries(variants)) {
    const html = good[lang].replace(from, to);
    assert.notEqual(html, good[lang], `${name}: mutation applied`);
    assert.ok(serviceClaimProblems(html, lang).length > 0, `${name} must be rejected`);
  }
});

test("case decks use one pseudonym; quote styles are normalised", () => {
  assert.deepEqual(joinStockCompanies("<p>АО «Альфа» и АО „Альфа“</p>"), ["Альфа", "Альфа"]);
  assert.deepEqual(joinStockCompanies("<p>АО «Альфа», затем АО „Бета“</p>"), ["Альфа", "Бета"]);
  assert.deepEqual(joinStockCompanies("<!-- АО «Альфа» --><p>АО «Бета»</p>"), ["Бета"]);
  assert.deepEqual(joinStockCompanies("<p>АО\u00A0«Бета»</p>"), ["Бета"]);
  assert.deepEqual(joinStockCompanies("<p>АО «Альфа»</p><script>f.innerHTML = 'АО «Бета» · кейс';</script>"), ["Альфа", "Бета"]);
});

test("the former employer is not named on any page of the SCA/SBOM case", () => {
  // Слово владельца 27.11.2026: кейс – «АО «Альфа»», прямой отсылки к названию организации нигде нет.
  const pages = [
    "index.html", "ru/index.html",
    "new/index.html", "new/ru/index.html", "new/about/index.html", "new/ru/about/index.html",
    "rbpo-audit/index.html", "rbpo-audit-start-result/index.html", "sbom-license-audit/index.html",
  ];
  for (const page of pages) {
    const html = readFileSync(resolve(projectDir, "..", page), "utf8");
    assert.ok(html.length > 1000, `${page} must exist and be non-empty`);
    assert.deepEqual(employerMentions(html), [], `${page} names the former employer`);
    // Проверки из main подстрокой по исходному HTML и видимому тексту – те же выражения,
    // собранные из закодированных названий: ветка не должна ловить меньше main (имена
    // файлов в url(), download, srcset и т. п.).
    assert.doesNotMatch(html, MAIN_PARITY_SOURCE, `${page} names the former employer (main parity)`);
    assert.doesNotMatch(visibleText(html), MAIN_PARITY_VISIBLE, `${page} names the former employer in visible text (main parity)`);
  }
  // Три презентации – исторические (слово владельца 27.11): проверяем, но не правим.
  for (const deck of ["rbpo-audit", "rbpo-audit-start-result", "sbom-license-audit"]) {
    const html = readFileSync(resolve(projectDir, "..", deck, "index.html"), "utf8");
    const names = joinStockCompanies(html);
    assert.ok(names.length > 0, `${deck} shows the pseudonym`);
    assert.deepEqual([...new Set(names)], ["Альфа"], `${deck} uses only «АО «Альфа»» (got ${[...new Set(names)].join(", ")})`);
  }
});

// Три презентации кейса – исторические, по слову владельца 27.11.2026 их не трогаем.
// 27.12.2026 по его же слову исправлен только адрес кнопки возврата: русская страница ведёт на русскую главную.
// Любое изменение файлов делает тест красным; хеш обновляется только по его слову.
// Переводы строк нормализуются: CI работает на Windows.
test("the three case decks are frozen by the owner's word", () => {
  const FROZEN = {
    "rbpo-audit/index.html": "c2938724ace4e2106bfc97f0aa9dc6aabca71bcf74ed1d27ca79e3555de54253",
    "rbpo-audit/styles.css": "6596453a1d15a30bc633283631a5412956302e55b04be89c9b4f8b8f84a4a0d3",
    "rbpo-audit/deck-stage.js": "3ae7ee68eac3c14d3a8c4f26550b57f98d54ceb63ac0322c60c4c6e9a8532f76",
    "rbpo-audit-start-result/index.html": "a37fa18d7e83c9a62f81006ed158d81bb19a6b40a920d842d13b3300e38cdd43",
    "rbpo-audit-start-result/styles.css": "138284a07bd696f5baed91dbabf9cbbf4e93a9d681f91ef208f70901643324d0",
    "rbpo-audit-start-result/deck-stage.js": "3ae7ee68eac3c14d3a8c4f26550b57f98d54ceb63ac0322c60c4c6e9a8532f76",
    "sbom-license-audit/index.html": "65c1d33fd468b1d38198292eba846694bd121933fdf0d63d2ce0403c9c0fe44c",
    "sbom-license-audit/styles.css": "b3af530a245457c4fd2dbfb031c890fc13cfc3e818566a57fa7bf9f0b169e2d4",
    "sbom-license-audit/deck-stage.js": "3ae7ee68eac3c14d3a8c4f26550b57f98d54ceb63ac0322c60c4c6e9a8532f76",
  };
  for (const [file, hash] of Object.entries(FROZEN)) {
    const text = readFileSync(resolve(projectDir, "..", file), "utf8").replace(/\r\n/g, "\n");
    assert.equal(createHash("sha256").update(text, "utf8").digest("hex"), hash, `${file} changed: the case decks are frozen by the owner's word (27.11.2026)`);
  }
});
