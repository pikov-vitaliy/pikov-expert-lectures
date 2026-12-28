import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Карточки каталога хранятся в _PROJECT/lectures.json, в объекте card каждой записи.
// Здесь – чтение, проверка и подписи разделов.
export const CATEGORY_ORDER = Object.freeze(['rbpo', 'os', 'reg', 'offense', 'edu']);
export const MATERIAL_KINDS = Object.freeze(['lecture', 'course', 'practice', 'reference']);
export const MATERIAL_ACCESS = Object.freeze(['open', 'programme']);
export const TASK_IDS = Object.freeze(['start', 'implement', 'certify', 'check-code', 'teach', 'systems', 'law', 'thesis', 'ai', 'team']);

const CATEGORY_PRESENTATION = {
  rbpo: {
    name: 'Безопасная разработка ПО (РБПО)', nameEn: 'Secure software development',
    label: 'Безопасная разработка', labelEn: 'Secure development',
    description: 'От требований и архитектуры до анализа кода и цепочки поставок ПО.',
    descriptionEn: 'From requirements and architecture to code analysis and the software supply chain.',
  },
  os: {
    name: 'ОС и платформы', nameEn: 'Operating systems and platforms',
    label: 'ОС и платформы', labelEn: 'Systems & platforms',
    description: 'Astra Linux, Windows, аппаратная безопасность и инструменты защиты.',
    descriptionEn: 'Astra Linux, Windows, hardware security and security tools.',
  },
  reg: {
    name: 'Регулирование и право', nameEn: 'Regulation and law',
    label: 'Регулирование и право', labelEn: 'Regulation & law',
    description: 'Сертификация, лицензирование, управление рисками и защита КИИ.',
    descriptionEn: 'Certification, licensing, risk management and critical infrastructure protection.',
  },
  offense: {
    name: 'Пентест, фаззинг и статанализ', nameEn: 'Pentesting, fuzzing and static analysis',
    label: 'Тестирование безопасности', labelEn: 'Security testing',
    description: 'Пентест, фаззинг и статический анализ: методология и практика.',
    descriptionEn: 'Pentesting, fuzzing and static analysis: methods and practice.',
  },
  edu: {
    name: 'Учебные курсы и справочники', nameEn: 'University courses and references',
    label: 'Учёба и справочники', labelEn: 'Study & references',
    description: 'Курс, семинар и лаборатория по ИИ, проектирование информационных систем, выпускные работы, лицензии SPDX и самопроверка.',
    descriptionEn: 'An AI course, seminar and lab, information systems design, graduation projects, SPDX licences and a self-assessment.',
  },
};

function requireText(record, field, context) {
  if (typeof record[field] !== 'string' || !record[field].trim()) {
    throw new Error(`${context}: missing or empty ${field}`);
  }
}

// Адрес материала – ещё и ключ: по нему поиск и темы главной находят карточку. Поэтому пишется он одним способом:
// https, имя сайта строчными латинскими буквами, без логина и порта. Тот же образец – в home/build.py.
const MATERIAL_ADDRESS = /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z](?:[a-z0-9-]*[a-z0-9])?(?:\/(?:[\w%][\w.~%-]*\/)*(?:[\w%][\w.~%-]*)?(?:\?[\w.~%=&+-]+)?(?:#[\w.~%-]+)?)?$/;

/** Validate source data before it reaches generated HTML or a locale fallback. */
export function validateCatalogue({ categories, lectures }) {
  if (!Array.isArray(categories) || !categories.length) throw new Error('CATEGORIES must be a non-empty array');
  if (!Array.isArray(lectures) || !lectures.length) throw new Error('LECTURES must be a non-empty array');
  const categoryIds = new Set();
  for (const category of categories) {
    for (const field of ['id', 'name', 'nameEn']) requireText(category, field, 'Category');
    if (!CATEGORY_ORDER.includes(category.id)) throw new Error(`Unsupported category: ${category.id}`);
    if (categoryIds.has(category.id)) throw new Error(`Duplicate category: ${category.id}`);
    categoryIds.add(category.id);
  }
  const slugs = new Set();
  for (const [index, item] of lectures.entries()) {
    const context = `Material ${index + 1}`;
    for (const field of ['category', 'url', 'title', 'titleEn', 'description', 'descriptionEn', 'format', 'formatEn']) {
      requireText(item, field, context);
    }
    if (!categoryIds.has(item.category)) throw new Error(`${context}: unsupported category ${item.category}`);
    let url;
    try { url = new URL(item.url); } catch { throw new Error(`${context}: invalid URL ${item.url}`); }
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error(`${context}: expected a public HTTPS URL`);
    if (!MATERIAL_ADDRESS.test(item.url)) throw new Error(`${context}: expected an address like https://name.pikov.expert/page.html#part, got ${item.url}`);
    // Keep path and fragment: the course programme has several valid cards on one host.
    // Косая черта в конце материалы не различает: поиск и темы главной её отбрасывают.
    const slug = item.url.replace('.pikov.expert', '').replace(/\/$/, '');
    if (slugs.has(slug)) throw new Error(`Duplicate material URL: ${item.url}`);
    slugs.add(slug);
    if (!MATERIAL_KINDS.includes(item.kind)) throw new Error(`${context}: unsupported kind ${item.kind}`);
    if (item.tags !== undefined && (!Array.isArray(item.tags) || item.tags.some(tag => typeof tag !== 'string' || !tag))) throw new Error(`${context}: tags must be an array of strings`);
  }
  return { categories, lectures };
}

// Поля карточки: обязательные, парные (на двух языках или ни на одном) и остальные.
const CARD_REQUIRED = ['kind', 'access', 'category', 'format', 'formatEn', 'titleEn', 'description', 'descriptionEn', 'start', 'startEn'];
const CARD_PAIRS = [['short', 'shortEn'], ['time', 'timeEn'], ['languageNote', 'languageNoteEn'], ['statLabel', 'statLabelEn']];
const CARD_OTHER = ['order', 'tags', 'featured', 'spotlight', 'stat', 'languages', 'downloads', 'display', 'homeDisplay', 'queries', 'tasks'];
const CARD_FIELDS = [...CARD_REQUIRED, ...CARD_PAIRS.flat(), ...CARD_OTHER];
const DISPLAY_FIELDS = ['kind', 'kindEn', 'open', 'openEn', 'where', 'whereEn'];

function requireOnly(record, allowed, context) {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) throw new Error(`${context}: expected an object`);
  // Опечатка в имени поля не должна молча терять значение.
  const unknown = Object.keys(record).filter(key => !allowed.includes(key));
  if (unknown.length) throw new Error(`${context}: unknown field ${unknown.join(', ')}`);
}

function requireStrings(value, context) {
  if (!Array.isArray(value) || !value.length || value.some(item => typeof item !== 'string' || !item.trim())) throw new Error(`${context}: expected a non-empty array of strings`);
  if (new Set(value).size !== value.length) throw new Error(`${context}: repeated value`);
}

function validateCard(entry) {
  const { card } = entry;
  const context = `Card ${entry.url}`;
  if (card === undefined) throw new Error(`${context}: missing card`);
  requireOnly(card, CARD_FIELDS, context);
  for (const field of CARD_REQUIRED) requireText(card, field, context);
  for (const pair of CARD_PAIRS) {
    if (pair.some(field => card[field] !== undefined)) for (const field of pair) requireText(card, field, context);
  }
  if (!MATERIAL_ACCESS.includes(card.access)) throw new Error(`${context}: unsupported access ${card.access}`);
  if (card.access === 'programme' && card.kind !== 'course') throw new Error(`${context}: a programme must have kind course`);
  for (const field of ['featured', 'spotlight']) if (card[field] !== undefined && card[field] !== true) throw new Error(`${context}: ${field} must be true or absent`);
  if (card.stat !== undefined) requireText(card, 'stat', context);
  for (const field of ['tags', 'languages', 'downloads']) if (card[field] !== undefined) requireStrings(card[field], `${context}, ${field}`);
  for (const field of ['display', 'homeDisplay']) {
    if (card[field] === undefined) continue;
    requireOnly(card[field], DISPLAY_FIELDS, `${context}, ${field}`);
    for (const key of DISPLAY_FIELDS) requireText(card[field], key, `${context}, ${field}`);
  }
  requireOnly(card.queries ?? null, ['ru', 'en'], `${context}, queries`);
  for (const lang of ['ru', 'en']) requireStrings(card.queries[lang], `${context}, queries.${lang}`);
  if (!Array.isArray(card.tasks) || !card.tasks.length) throw new Error(`${context}: tasks must be a non-empty array`);
  for (const task of card.tasks) {
    // Место в задаче: шаг с подписью на двух языках или строка в «Ещё по теме».
    const step = task?.step !== undefined;
    requireOnly(task, step ? ['id', 'step', 'goal', 'goalEn'] : ['id', 'more'], `${context}, tasks`);
    if (!TASK_IDS.includes(task.id)) throw new Error(`${context}: unknown task ${task.id}`);
    if (step) for (const key of ['goal', 'goalEn']) requireText(task, key, `${context}, task ${task.id}`);
  }
  if (new Set(card.tasks.map(task => task.id)).size !== card.tasks.length) throw new Error(`${context}: repeated task`);
}

function requireSequence(numbers, context) {
  const sorted = [...numbers].sort((a, b) => a - b);
  if (sorted.some((number, index) => number !== index + 1)) throw new Error(`${context}: expected 1…${numbers.length} without gaps, got ${sorted.join(', ')}`);
}

/** Каталог из реестра: только показываемые записи, в порядке card.order. */
export function catalogueFromRegistry(registry) {
  if (!Array.isArray(registry?.lectures)) throw new Error('Registry: lectures must be an array');
  // Номера идут по всему реестру вместе со скрытыми записями: по ним стоят карточки в разделах.
  requireSequence(registry.lectures.map(entry => entry?.position), 'Record position');
  for (const { url, catalogueHidden } of registry.lectures) if (catalogueHidden !== undefined && catalogueHidden !== true) throw new Error(`Card ${url}: catalogueHidden must be true or absent`);
  const listed = registry.lectures.filter(entry => !entry.catalogueHidden);
  for (const entry of listed) validateCard(entry);
  requireSequence(listed.map(entry => entry.card.order), 'Card order');
  for (const id of TASK_IDS) {
    const places = listed.flatMap(entry => entry.card.tasks.filter(task => task.id === id));
    requireSequence(places.filter(task => task.step !== undefined).map(task => task.step), `Task ${id}, step`);
    requireSequence(places.filter(task => task.step === undefined).map(task => task.more), `Task ${id}, more`);
  }
  return validateCatalogue({
    categories: CATEGORY_ORDER.map(id => ({ id, ...CATEGORY_PRESENTATION[id] })),
    lectures: listed.map(({ title, url, card }) => ({ title, url, ...card })).sort((a, b) => a.order - b.order),
  });
}

/** Единственный источник каталога для сборщиков и проверок – реестр. */
export function readCatalogue(rootPath) {
  const file = join(rootPath, '_PROJECT', 'lectures.json');
  const source = readFileSync(file, 'utf8');
  let registry;
  try { registry = JSON.parse(source); } catch (error) { throw new Error(`${file}: ${error.message}`, { cause: error }); }
  return catalogueFromRegistry(registry);
}
