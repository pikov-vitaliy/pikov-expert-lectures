// Чтение собранной главной (index.html и ru/index.html) для проверок в Node.
// Страницы собирает _PROJECT/home/build.py. Здесь читается готовый HTML: ни сборщик,
// ни его тексты не используются, поэтому проверка сравнивает страницу с реестром сама.
// Промах разбора – ошибка с именем файла: пустой список не считается удачей.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const siteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PAGE_FILES = Object.freeze({ en: 'index.html', ru: 'ru/index.html' });
export const LANGS = Object.freeze(['en', 'ru']);

/**
 * Подписи texts.json для app.js и слова, которые он подставляет в каждую вместо {имени}. Что это знает сборщик, сверяет
 * test-home-build.mjs; что так поступает сама страница – qa-root-index.mjs.
 */
export const SCRIPT_LABELS = Object.freeze({
  hFound: ['q', 'n', 'word', 'kind'], hStart: ['q', 'n', 'word', 'kind'], hNone: ['q', 'n', 'word', 'kind'], hPartial: ['q', 'n', 'word', 'kind'], hKind: ['q', 'n', 'word', 'kind'],
  nNone: ['n', 'word', 'kind'], nSpell: ['n', 'word', 'kind'], nPartial: ['n', 'word', 'kind'], nFixed: ['n', 'word', 'kind'], nKind: ['n', 'word', 'kind'],
  more: ['n'], openAll: [], closeAll: [], toLight: [], toDark: [],
});

const INLINE = 'a|abbr|b|bdi|cite|code|em|i|small|span|strong|sub|sup|time|wbr';
const ENTITIES = { nbsp: ' ', laquo: '«', raquo: '»', quot: '"', apos: "'", amp: '&', lt: '<', gt: '>', ndash: '–', mdash: '—' };

export function decode(text) {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (all, hex, dec, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : ENTITIES[name.toLowerCase()] ?? all);
}

// Где браузер читает не теги, а текст. Страница читается слева направо, поэтому знаки комментария внутри скрипта – часть
// скрипта, а скрипт внутри комментария не выполняется. Знак «>» в кавычках у атрибута тег не закрывает.
const TAG_END = String.raw`(?=[\s/>])(?:=\s*(?:"[^"]*"|'[^']*')|(?!=\s*["'])[^>])*>`;
const TEXT_ONLY = 'script|style|title|textarea|iframe|xmp|noembed|noframes|noscript';
const TOKENS = new RegExp(String.raw`<!--(?:-?>|[^]*?(?:--!?>|$))|<[!?][^>]*>|(<(${TEXT_ONLY})${TAG_END})([^]*?)(<\/\2(?=[\s/>])[^>]*>|$)|<[a-z][^\s/>]*${TAG_END}`, 'gi');
const TEMPLATE = new RegExp(String.raw`<template(${TAG_END})(?:(?!<template(?=[\s/>]))[^])*?</template(?=[\s/>])[^>]*>`, 'gi');
const OPEN_TEMPLATE = new RegExp(`<template(${TAG_END})[^]*$`, 'i');
const MARK = '\uE000'; // ставится после «<» там, где браузер читает текст: такая запись на тег не похожа, и повторный разбор её не трогает. Коду страницы знак возвращают scripts и json
const quoted = tag => tag.replace(/=\s*(?:"[^"]*"|'[^']*')/g, value => value.replaceAll('<', '&lt;').replaceAll('>', '&gt;'));
/** Метка, которой на странице нет: иначе «<» с таким же знаком после него в самих данных не отличить от помеченного. */
function freeMark(html) {
  let code = MARK.codePointAt(0);
  while (html.includes(String.fromCodePoint(code))) code++;
  return String.fromCodePoint(code);
}

/**
 * Действующая разметка: теги, которые применяет браузер с включёнными сценариями. Комментариев, noscript и содержимого заготовок
 * template в ней нет, а строка кода, заголовка или атрибута, похожая на тег, тегом не считается. Требование «на странице есть …»
 * проверяется по ней, запрет «нигде нет …» – по файлу как есть.
 */
export function liveMarkup(html, mark = MARK) {
  let live = html.replace(TOKENS, (all, open, name, text, close) => {
    if (open) return /^noscript$/i.test(name) ? '' : quoted(open) + text.replaceAll(`<${mark}`, '<').replaceAll('<', `<${mark}`) + close;
    return /^<[a-z]/i.test(all) ? quoted(all) : '';
  });
  // Заготовки бывают одна в другой, поэтому опустошаются изнутри наружу; сам элемент с его id остаётся. Незакрытая тянется до конца страницы.
  for (let before; before !== live;) { before = live; live = live.replace(TEMPLATE, '<emptied$1</emptied>'); }
  return live.replace(OPEN_TEMPLATE, '<emptied$1</emptied>').replace(/(<\/?)emptied(?=[\s/>])/g, '$1template');
}

/** Текст, который видит человек: без скриптов, стилей, заготовок и рисунков; неразрывный пробел равен обычному. */
export function textOf(html) {
  return decode(html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|template|svg)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(new RegExp(`</?(?:${INLINE})\\b[^>]*>`, 'gi'), '')
    .replace(/<[^>]+>/g, ' ')).replace(/[\s\u00a0\u202f]+/g, ' ').trim();
}

/** Одна запись в реестре и на странице: сборщик правит тире и полное наименование регулятора. */
export function typography(text) {
  return text.replace(/[\s\u00a0\u202f]+/g, ' ').replaceAll('—', '–')
    .replace(/ФСТЭК(?! России)/g, 'ФСТЭК России').replace(/\bFSTEC\b(?! of Russia)/g, 'FSTEC of Russia').trim();
}

/** Значение атрибута открывающего тега или null. Атрибуты читаются по порядку, как в браузере: похожее на атрибут внутри чужого значения не в счёт, из одинаковых действует первый. */
export function attribute(tag, name) {
  const next = /[\s/]*([^\s/>][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/y;
  next.lastIndex = tag.match(/^<[a-z][^\s/>]*/i)?.[0].length ?? tag.length;
  for (let found = next.exec(tag); found; found = next.exec(tag)) {
    if (found[1].toLowerCase() === name) return decode(found[2] ?? found[3] ?? found[4] ?? '');
  }
  return null;
}

/** Элемент целиком, вместе с вложенными того же имени. */
export function elementAt(html, start) {
  const name = html.slice(start).match(/^<([a-z][\w-]*)/i)?.[1];
  if (!name) throw new Error(`здесь нет открывающего тега: ${html.slice(start, start + 40)}`);
  const tags = new RegExp(`<(/?)${name}(?=[\\s>/])[^>]*>`, 'gi');
  tags.lastIndex = start;
  let depth = 0;
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    depth += tag[1] ? -1 : 1;
    if (depth === 0) return html.slice(start, tags.lastIndex);
  }
  throw new Error(`не закрыт тег <${name}>: ${html.slice(start, start + 60)}`);
}

export function elementsBy(html, opening) {
  return [...html.matchAll(new RegExp(opening, 'g'))].map(match => elementAt(html, match.index));
}

function one(list, label) {
  if (list.length !== 1) throw new Error(`${label}: найдено ${list.length}, нужно 1`);
  return list[0];
}

export function readPage(lang, root = siteRoot) {
  const file = PAGE_FILES[lang];
  return pageOf(readFileSync(resolve(root, file), 'utf8'), lang, file);
}
export const readPages = (root = siteRoot) => LANGS.map(lang => readPage(lang, root));

/** Типы, с которыми браузер выполняет script; без type и с пустым он выполняется тоже. */
const RUNS = new Set(['', 'text/javascript', 'application/javascript', 'module']);

/**
 * Страница и её части. Части ищутся при обращении, чтобы проверка назвала то, чего не хватило.
 * html – файл как есть, для запретов; live – действующая разметка, части страницы берутся из неё.
 */
export function pageOf(html, lang, file = PAGE_FILES[lang]) {
  const mark = freeMark(html), live = liveMarkup(html, mark), codeOf = text => text.replaceAll(`<${mark}`, '<');
  const byId = id => one(elementsBy(live, `<[a-z][\\w-]*(?=\\s)[^>]*\\sid="${id}"`).filter(element => attribute(element, 'id') === id), `${file}: id="${id}"`);
  return {
    html, live, lang, file, byId,
    ids: () => [...live.matchAll(/<[a-z][^>]*>/gi)].map(([tag]) => attribute(tag, 'id')).filter(Boolean),
    json: id => JSON.parse(codeOf(byId(id)).replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '')),
    /** Скрипты страницы, которые выполняет браузер, по порядку: без данных, а счётчик – только по просьбе. */
    scripts: (part = live, counter = false) => [...part.matchAll(/(<script(?=[\s/>])[^>]*>)([\s\S]*?)<\/script(?=[\s/>])/gi)].filter(([, tag]) => RUNS.has((attribute(tag, 'type') ?? '').trim().toLowerCase())).map(match => codeOf(match[2])).filter(code => counter || !code.includes('mc.yandex.ru')),
    head: () => live.slice(0, live.indexOf('</head>')),
    cards: () => cardsOf(byId('lectures'), file),
    task: id => taskOf(one(elementsBy(live, `<div\\b[^>]*\\sdata-task="${id}"`), `${file}: задача ${id}`), id, file),
    course: () => stepsOf(byId('learning-paths'), `${file}: порядок изучения`),
  };
}

const textIn = (html, tag, name) => { const found = elementsBy(html, `<${tag} class="${name}"`); return found.length ? textOf(found[0]) : ''; };

/** Кнопка материала: адрес и подпись без скрытого уточнения. */
function button(html, label) {
  const tag = one(elementsBy(html, '<a class="btn(?: main)?"'), `${label}: кнопка`);
  return { url: attribute(tag, 'href'), button: textOf(tag.replace(/<span class="vh">[\s\S]*?<\/span>/g, '')), buttonFull: textOf(tag) };
}

/** Карточки каталога в порядке страницы. */
export function cardsOf(section, file) {
  const cards = [...section.matchAll(/<li\b[^>]*\sdata-id="/g)].map(match => {
    const html = elementAt(section, match.index);
    const opening = html.slice(0, html.indexOf('>') + 1);
    // Раздел – ближайшая группа выше по тексту: у РБПО она разбита на темы.
    const group = [...section.slice(0, match.index).matchAll(/\sid="cat-(rbpo|os|reg|offense|edu)"/g)].at(-1)?.[1] ?? '';
    return {
      html, category: group, kind: attribute(opening, 'data-kind'), id: attribute(opening, 'data-id'),
      title: textIn(html, 'p', 'm-title'), meta: textIn(html, 'p', 'm-meta'), description: textIn(html, 'p', 'm-desc'), start: textIn(html, 'p', 'm-start'),
      ...button(html, `${file}: карточка`),
    };
  });
  if (!cards.length) throw new Error(`${file}: в каталоге нет ни одной карточки`);
  return cards;
}

function stepsOf(html, label) {
  const list = one(elementsBy(html, '<ol class="steps"'), `${label}: список шагов`);
  const steps = elementsBy(list, '<li>').map(item => ({
    number: Number(textIn(item, 'span', 'num')), goal: textIn(item, 'p', 'm-goal'), title: textIn(item, 'p', 'm-title') || textIn(item, 'p', 'm-goal'),
    meta: textIn(item, 'p', 'm-meta'), ...button(item, label),
  }));
  if (!steps.length) throw new Error(`${label}: нет ни одного шага`);
  return steps;
}

function taskOf(html, id, file) {
  const label = `${file}: задача ${id}`;
  const heading = one(elementsBy(html, `<h3 id="${id}"`), `${label}: заголовок`);
  const more = elementsBy(html, '<details class="more"');
  return {
    html, name: attribute(html.slice(0, html.indexOf('>') + 1), 'data-name'), heading: textOf(heading), steps: stepsOf(html, label),
    more: more.length ? [...one(more, `${label}: «Ещё по теме»`).matchAll(/<a href="([^"]+)"/g)].map(match => decode(match[1])) : [],
    moreLabel: more.length ? textOf(more[0].match(/<summary>[\s\S]*?<\/summary>/)[0]) : '',
  };
}

/**
 * Открывает адрес: выполняет скрипты из head с подставленным окном браузера.
 * Возвращает адрес после них и переходы на другие страницы. Из сети ничего не загружается.
 * С counter: true выполняется и код счётчика, тогда в ответе есть visits – номера, с которыми он запущен.
 */
export function openAddress(page, address, language = 'en-US', { counter = false } = {}) {
  const base = 'https://pikov.expert', moves = [];
  let now = new URL(address, base);
  const html = page.live.match(/<html\b[^>]*>/)[0];
  const element = { lang: attribute(html, 'lang'), dataset: {}, hidden: false, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, removeAttribute() {} };
  const leave = target => { now = new URL(target, now); moves.push(now.pathname + now.search + now.hash); };
  const location = {
    get href() { return now.href; }, set href(target) { leave(target); },
    get pathname() { return now.pathname; }, get search() { return now.search; }, get hash() { return now.hash; }, get origin() { return now.origin; },
    replace: leave, assign: leave, toString: () => now.href,
  };
  const window = {
    location, navigator: { language, languages: [language] }, URL, URLSearchParams, console,
    document: { documentElement: element, location, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {},
      scripts: [], referrer: '', createElement: () => ({}), getElementsByTagName: () => [{ parentNode: { insertBefore() {} } }] },
    history: { state: null, replaceState(_, __, target) { now = new URL(target, now); }, pushState(_, __, target) { now = new URL(target, now); } },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, setTimeout() {},
  };
  window.window = window;
  const context = vm.createContext(window);
  const scripts = page.scripts(page.head(), counter);
  if (!scripts.length) throw new Error(`${page.file}: в head нет скриптов страницы`);
  for (const code of scripts) vm.runInContext(code, context, { timeout: 1000 });
  const opened = { address: now.pathname + now.search + now.hash, moves, lang: element.lang };
  return counter ? { ...opened, visits: Array.from(window.ym?.a ?? []).filter(call => call[1] === 'init').map(call => call[0]) } : opened;
}
