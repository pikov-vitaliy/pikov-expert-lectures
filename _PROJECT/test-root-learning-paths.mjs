import assert from 'node:assert/strict';
import test from 'node:test';
import { TASK_IDS, readCatalogue } from './new-site-catalogue.mjs';
import { readPages, siteRoot, typography } from './root-page.mjs';

/* причина: три маршрута по ролям заменены на главной вопросом «что вам нужно» и порядком
   изучения из десяти шагов (решение владельца, 27.12.2026). Прежние Предпосылки, Длительность,
   Результат и Артефакт были у трёх карточек; теперь у каждого шага проверяются цель, время, адрес
   и кнопка, а первое действие внутри материала – в карточке (test-catalogue-coverage.mjs). */
const pages = readPages();
const { lectures } = readCatalogue(siteRoot);
const byUrl = new Map(lectures.map(item => [item.url, item]));
const at = name => { const [host, path = ''] = name.split(/\/(.*)/s); return `https://${host}.pikov.expert/${path}`; };

// Порядок изучения записан буквально: это решение автора, из данных сборщика он не берётся.
// причина: лекция о том, откуда взялись требования, – на русском, а русская страница серии теперь /ru/.
const COURSE = ['gost56939', '56939-lections/ru/', 'main-rbpo', 'tz', 'sast', 'kapo', 'dast', 'rbpo-bpmn', 'fstec-sdlc', 'tests'].map(at);

/** Шаг ведёт на материал каталога и называет цель, время и действие на языке страницы. */
function checkStep(step, index, { lang, file }, label) {
  const place = `${file}, ${label}, шаг ${index + 1}`;
  const item = byUrl.get(step.url);
  assert.ok(item, `${place}: адреса ${step.url} нет в каталоге`);
  const pick = field => item[lang === 'en' ? `${field}En` : field];
  assert.equal(step.number, index + 1, `${place}: номер шага`);
  assert.ok(step.goal, `${place}: нет цели`);
  assert.ok(pick('time'), `${place}: у материала ${step.url} в реестре нет времени`);
  assert.ok(step.meta.includes(typography(pick('time'))), `${place}: в подписи «${step.meta}» нет времени «${pick('time')}»`);
  // Программу по договорённости нельзя открыть сразу, об этом сказано до кнопки.
  assert.equal(/Программа, занятие по договорённости|Team training on request/.test(step.meta), item.access === 'programme', `${place}: доступ в подписи «${step.meta}»`);
  assert.match(step.button, lang === 'en' ? /^(?:Open the|See the|View|Browse|Start the|Try the|Take the) \S/ : /^(?:Открыть|Посмотреть) \S/, `${place}: кнопка «${step.button}» не называет действие`);
  assert.ok(step.buttonFull.includes(step.title), `${place}: кнопка не называет материал для программы чтения с экрана`);
  return item;
}

test('every task leads to existing materials in the order written in the registry', t => {
  let steps = 0, more = 0;
  assert.equal(TASK_IDS.length, 10);
  for (const page of pages) for (const id of TASK_IDS) {
    const task = page.task(id);
    const places = lectures.flatMap(item => item.tasks.filter(place => place.id === id).map(place => ({ ...place, url: item.url })));
    const wanted = places.filter(place => place.step !== undefined).sort((a, b) => a.step - b.step);
    assert.ok(wanted.length > 1, `${id}: в реестре меньше двух шагов`);
    assert.deepEqual(task.steps.map(step => step.url), wanted.map(place => place.url), `${page.file}, ${id}: шаги не совпали с реестром`);
    task.steps.forEach((step, index) => {
      const item = checkStep(step, index, page, id);
      assert.equal(step.goal, typography(page.lang === 'en' ? wanted[index].goalEn : wanted[index].goal), `${page.file}, ${id}, шаг ${index + 1}: цель`);
      // Программы по договорённости стоят только в своей задаче: в остальных можно начать сразу.
      assert.equal(item.access, id === 'team' ? 'programme' : 'open', `${page.file}, ${id}: доступ к ${step.url}`);
      steps++;
    });
    const rest = places.filter(place => place.step === undefined).sort((a, b) => a.more - b.more).map(place => place.url);
    assert.deepEqual(task.more, rest, `${page.file}, ${id}: «Ещё по теме» не совпало с реестром`);
    if (rest.length) assert.ok(task.moreLabel.includes(String(rest.length)), `${page.file}, ${id}: в подписи «${task.moreLabel}» не то число`);
    more += rest.length;
    assert.ok(task.heading.startsWith(task.name) && task.name.length > 5, `${page.file}, ${id}: заголовок «${task.heading}» не повторяет задачу`);
  }
  assert.ok(steps >= 2 * 2 * TASK_IDS.length && more > 0, `проверено только ${steps} шагов`);
  t.diagnostic(`задач ${TASK_IDS.length} на двух страницах, шагов ${steps}, материалов «Ещё по теме» ${more}`);
});

test('every task has a button or a tab that points at its list', t => {
  let links = 0;
  for (const page of pages) {
    const chooser = page.byId('tasks');
    const targets = [...chooser.matchAll(/<a class="(?:tbtn|tab)[^"]*" href="#([^"]+)"/g)].map(match => match[1]);
    // Кнопка «Другие темы» и её первая вкладка ведут в один список.
    assert.deepEqual([...new Set(targets)].sort(), [...TASK_IDS].sort(), `${page.file}: кнопки ведут не на все задачи`);
    assert.equal(targets.length, TASK_IDS.length + 1, `${page.file}: число кнопок и вкладок`);
    for (const id of targets) assert.ok(page.byId(id).startsWith('<h3'), `${page.file}: #${id} не заголовок списка`);
    links += targets.length;
  }
  t.diagnostic(`ссылок на списки ${links}`);
});

test('the study order has ten steps through materials that are already open', t => {
  let steps = 0;
  for (const page of pages) {
    const course = page.course();
    assert.deepEqual(course.map(step => step.url), COURSE, `${page.file}: порядок изучения`);
    course.forEach((step, index) => {
      assert.equal(checkStep(step, index, page, 'порядок изучения').access, 'open', `${page.file}: шаг ${index + 1} нельзя открыть сразу`);
      steps++;
    });
    const heading = page.byId('learning-paths').match(/<h2[^>]*>([\s\S]*?)<\/h2>/)[1].replace(/<[^>]+>/g, '');
    assert.match(heading, page.lang === 'en' ? /development course based on Russian national standard 56939-2024/ : /Учебный курс РБПО по ГОСТ Р 56939-2024/, `${page.file}: заголовок порядка изучения`);
  }
  assert.equal(steps, 2 * COURSE.length);
  t.diagnostic(`шагов ${steps}`);
});

test('paths use existing course URLs without adding catalog cards', () => {
  // Пять адресов прежних маршрутов: каждый должен остаться в одной из задач.
  const kept = ['risk', 'astra-hardening', 'appsec-lections', 'main-rbpo', 'pentest'].map(at);
  for (const page of pages) {
    const inTasks = new Set(TASK_IDS.flatMap(id => page.task(id).steps.map(step => step.url)));
    for (const url of kept) assert.ok(inTasks.has(url), `${page.file}: ${url} не стоит ни в одной задаче`);
    const cards = page.cards().map(card => card.url);
    assert.equal(new Set(cards).size, cards.length, `${page.file}: карточка повторяется в каталоге`);
    assert.equal(cards.length, lectures.length, `${page.file}: шаги не должны добавлять карточек`);
  }
});

test('labels and buttons speak to a newcomer', t => {
  // Условие приёмки: слова для своих не стоят в названиях задач, целях и кнопках. Названия материалов
  // не трогаются. Finding – чужое слово в русской подписи; в английской это обычное слово.
  const jargon = { ru: /артефакт|rollback|finding|маршрут|hardening|^подробнее$/i, en: /artefact|artifact|rollback|hardening|^(?:more|details)$/i };
  let labels = 0;
  for (const page of pages) {
    const said = TASK_IDS.flatMap(id => { const task = page.task(id); return [task.name, ...task.steps.flatMap(step => [step.goal, step.button])]; })
      .concat(page.course().flatMap(step => [step.goal, step.button]), page.cards().map(card => card.button));
    for (const label of said) assert.doesNotMatch(label, jargon[page.lang], `${page.file}: «${label}»`);
    labels += said.length;
  }
  assert.ok(labels > 200, `проверено только ${labels} подписей`);
  t.diagnostic(`подписей ${labels}`);
});
