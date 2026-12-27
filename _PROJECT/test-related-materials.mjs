// Блок «Что дальше» на страницах материалов: разбирает готовые страницы, а не код вставки.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readCatalogue } from './new-site-catalogue.mjs';
import { withRelated } from './related-materials.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = name => readFileSync(join(root, name), 'utf8');
const config = JSON.parse(read('_PROJECT/related-materials.json'));
const sites = JSON.parse(read('_PROJECT/lectures.json')).lectures;
const folderOf = new Map(sites.map(x => [new URL(x.url).hostname, x.folder]));
const folders = [...new Set(sites.map(x => x.folder))];

// причина: три презентации учебного кейса владелец запретил менять (27.11.2026), хеши держит test-root-professional-profile.mjs;
// слайды vkr – картинки во весь экран, блок закрыл бы их.
const WITHOUT = ['rbpo-audit', 'rbpo-audit-start-result', 'sbom-license-audit', 'vkr'];
// Кроме первых страниц папок блок стоит на отдельных страницах с собственной карточкой в каталоге и на русской странице лаборатории.
const EXTRA = ['appsec-lections/practice.html', 'neural-network-digit-recognition/ru/index.html', 'new-courses/pentest-02.html'];
// Расписание занятий: в каталоге главной его нет, поэтому и вести на него не нужно.
const NOT_LISTED = ['mai'];

const plain = html => html.replace(/<(style)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;|\u00a0/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const fileOf = url => {
  const { hostname, pathname } = new URL(url);
  assert.ok(folderOf.has(hostname), `${url}: такого поддомена нет в lectures.json`);
  return `${folderOf.get(hostname)}${pathname}${pathname.endsWith('/') ? 'index.html' : ''}`;
};

/** Блоки страницы: заголовок, карточки и ссылка на каталог. У 27001 их два – в странице и в шаблоне сценария. */
function blocks(name, html = read(name)) {
  const texts = [html];
  const bundled = html.match(/<script type="__bundler\/template">([\s\S]*?)<\/script>/);
  if (bundled) texts.push(JSON.parse(bundled[1]));
  return texts.map((text, i) => {
    const own = i ? text : text.replace(bundled?.[0] ?? '\0', '');
    const found = [...own.matchAll(/<div id="rel-next"[^>]*>([\s\S]*?)<\/div>/g)];
    assert.equal(found.length, 1, `${name}: блоков «Что дальше» ${found.length}`);
    const [whole, body] = found[0];
    return {
      whole,
      page: own,
      title: body.match(/<h2[^>]*>([^<]*)<\/h2>/)?.[1],
      cards: [...body.matchAll(/<li><a href="([^"]+)"><b>([^<]+)<\/b><span>([^<]+)<\/span><\/a><\/li>/g)].map(x => ({ url: x[1], title: x[2], why: x[3] })),
      all: body.match(/<p><a href="([^"]+)">([^<]+)<\/a><\/p>/)?.slice(1),
      links: [...body.matchAll(/<a\s/g)].length,
    };
  });
}

const pages = [...folders.filter(x => !WITHOUT.includes(x)).map(x => `${x}/index.html`), ...EXTRA].sort();
const placed = new Map(pages.map(name => [name, blocks(name)]));

test('Блок стоит на первой странице каждого материала, исключения названы', () => {
  assert.ok(folders.length > 40, `поддоменов ${folders.length}`);
  assert.deepEqual(Object.keys(config.pages).sort(), pages);
  assert.deepEqual(Object.keys(config.without).sort(), WITHOUT.map(x => `${x}/index.html`).sort());
  for (const name of Object.keys(config.without)) {
    assert.doesNotMatch(read(name), /rel-next/, name);
    assert.ok(config.without[name].length > 20, `${name}: нет причины`);
  }
});

test('В блоке три-четыре разных материала с пояснением и ссылка в каталог на языке страницы', () => {
  for (const [name, found] of placed) {
    for (const { page, title, cards, all, links } of found) {
      const en = /<html[^>]*\blang="en/.test(page);
      assert.equal(en, name === 'neural-network-digit-recognition/index.html', `${name}: язык`);
      assert.equal(title, en ? 'What next' : 'Что дальше', name);
      assert.deepEqual(all, en ? ['https://pikov.expert/', 'All materials'] : ['https://pikov.expert/ru/', 'Все материалы'], name);
      assert.ok(cards.length === 3 || cards.length === 4, `${name}: материалов ${cards.length}`);
      assert.equal(links, cards.length + 1, `${name}: лишняя или пустая ссылка`);
      assert.equal(new Set(cards.map(x => x.url)).size, cards.length, `${name}: повтор`);
      for (const { url, title: label, why } of cards) {
        assert.notEqual(fileOf(url), name, `${name}: ссылка на себя`);
        assert.ok(label.length > 5 && why.length > 20 && why.length < 130, `${name}: ${label} – ${why}`);
        assert.match(why, /\.$/, `${name}: ${why}`);
        assert.equal(/[а-яё]/i.test(label + why), !en, `${name}: язык подписи «${label}»`);
        assert.doesNotMatch(label + why, /[—→←]/, `${name}: ${why}`);
        assert.doesNotMatch(label + why, /ФСТЭК(?! России)/, `${name}: ${why}`);
      }
    }
    if (found.length > 1) assert.equal(found[0].whole, found[1].whole, `${name}: блоки в странице и в шаблоне разошлись`);
  }
  assert.equal(placed.get('27001/index.html').length, 2);
});

test('Адреса ведут на существующие страницы и якоря', () => {
  let anchors = 0;
  for (const [name, [{ cards }]] of placed) for (const { url } of cards) {
    const file = fileOf(url), { hash } = new URL(url);
    assert.ok(existsSync(join(root, file)), `${name}: нет ${file}`);
    if (hash) { anchors++; assert.ok(read(file).includes(`id="${hash.slice(1)}"`), `${name}: на ${file} нет ${hash}`); }
  }
  assert.ok(anchors > 0);
});

test('На каждую карточку каталога ведёт хотя бы одна страница другого материала', () => {
  // Первая страница и /ru/ лаборатории – один материал на двух языках.
  const key = url => url.replace('neural-network-digit-recognition.pikov.expert/ru/', 'neural-network-digit-recognition.pikov.expert/');
  const incoming = new Set();
  for (const [name, [{ cards }]] of placed) for (const { url } of cards) if (!fileOf(url).startsWith(`${name.split('/')[0]}/`)) incoming.add(key(url));
  const catalogue = readCatalogue(root).lectures.map(x => key(x.url));
  assert.ok(catalogue.length > 50, `карточек ${catalogue.length}`);
  assert.deepEqual(catalogue.filter(x => !incoming.has(x)), []);
  // И на каждый поддомен, кроме расписания, которого нет в каталоге.
  const reached = new Set([...incoming].map(x => folderOf.get(new URL(x).hostname)));
  assert.deepEqual(folders.filter(x => !reached.has(x)), NOT_LISTED);
  for (const folder of NOT_LISTED) assert.ok(!catalogue.some(x => folderOf.get(new URL(x).hostname) === folder), folder);
});

test('Обещанное в подписи есть на странице, куда она ведёт', () => {
  let checked = 0;
  const verify = (url, proof, label) => {
    assert.ok(proof?.length, `${label}: нет слов для сверки`);
    const text = plain(read(fileOf(url)));
    for (const word of proof) { checked++; assert.ok(text.includes(word), `${label}: на ${fileOf(url)} нет «${word}»`); }
  };
  for (const [id, x] of Object.entries(config.materials)) verify(x.url, x.proof, id);
  for (const [name, x] of Object.entries(config.pages)) for (const item of x.next) if (item.why) verify(config.materials[item.to].url, item.proof, `${name}, ${item.to}`);
  assert.ok(checked > 100, `сверено слов ${checked}`);
});

test('Сценарий вставки замечает устаревший блок, чинит его и отказывается от неясного места', t => {
  const box = mkdtempSync(join(tmpdir(), 'related-'));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  // Четыре материала, шаблон, три материала, английская страница, своя подпись у ссылки.
  const names = ['mai/index.html', '27001/index.html', 'is/index.html', 'neural-network-digit-recognition/index.html', 'risk/index.html'];
  mkdirSync(join(box, '_PROJECT'));
  const some = { ...config, pages: Object.fromEntries(names.map(x => [x, config.pages[x]])) };
  const save = value => writeFileSync(join(box, '_PROJECT/related-materials.json'), JSON.stringify(value));
  save(some);
  for (const name of names) cpSync(join(root, name), join(box, name));
  const run = (args = [], input = '') => spawnSync('python', ['-X', 'utf8', join(root, '_PROJECT/related_materials.py'), ...args, '--root', box], { input, encoding: 'utf8', windowsHide: true });
  const page = join(box, names[0]), good = readFileSync(page, 'utf8');

  let out = run(['--check']);
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /Проверено страниц: 5, устарело: 0/);

  writeFileSync(page, good.replace('<h2 id="rel-next-title">Что дальше', '<h2 id="rel-next-title">Что раньше'));
  out = run(['--check']);
  assert.equal(out.status, 1);
  assert.match(out.stdout, /mai\/index\.html: блок «Что дальше» не соответствует/);
  assert.match(readFileSync(page, 'utf8'), /Что раньше/, 'проверка не должна менять страницу');
  out = run();
  assert.equal(out.status, 0);
  assert.match(out.stdout, /Страниц с блоком: 5, обновлено: 1/);
  assert.equal(readFileSync(page, 'utf8'), good);

  const bundled = join(box, names[1]), both = readFileSync(bundled, 'utf8');
  const spoiled = both.lastIndexOf('Что дальше') > both.indexOf('Что дальше') && both.slice(0, both.lastIndexOf('Что дальше')) + 'Что раньше' + both.slice(both.lastIndexOf('Что дальше') + 10);
  assert.ok(spoiled);
  writeFileSync(bundled, spoiled);
  assert.equal(run(['--check']).status, 1, 'порча блока только в шаблоне 27001');
  assert.equal(run().status, 0);
  assert.equal(readFileSync(bundled, 'utf8'), both);

  const refuse = (value, words) => { save(value); const bad = run(['--check']); assert.equal(bad.status, 3, bad.stdout); assert.match(bad.stderr, words); };
  const mai = extra => ({ ...some, pages: { 'mai/index.html': { ...some.pages['mai/index.html'], ...extra } } });
  refuse(mai({ before: '</p>' }), /mai\/index\.html: место «<\/p>» встречается \d+ раз, нужен один/);
  refuse(mai({ next: ['tz', 'tz', 'cert'] }), /нужно три или четыре разных материала/);
  refuse(mai({ next: ['tz', 'cert'] }), /а не 2/);
  refuse(mai({ next: ['tz', 'cert', 'nope'] }), /нет «nope»/);
  refuse(mai({ next: ['tz', 'cert', 'is', 'gost56939', 'vkr'] }), /а не 5/);
  refuse({ ...some, pages: {} }, /список страниц пуст/);
  save(some);
  writeFileSync(page, good.replace('<!-- related-materials:end -->', ''));
  out = run();
  assert.equal(out.status, 3);
  assert.match(out.stderr, /метка блока без пары/);
  out = run(['--чек']);
  assert.equal(out.status, 2);
  assert.match(out.stderr, /--check/, 'неверный вызов показывает справку');

  // --apply: страница на входе, готовая на выходе; им пользуются сборщики на Node.
  const bare = '<!doctype html>\n<html lang="ru"><head>\n</head>\n<body>\n<footer>x</footer>\n</body></html>\n';
  save(mai({ before: '<footer>' }));
  out = run(['--apply', 'mai/index.html'], bare);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(blocks('mai/index.html', out.stdout)[0].cards.length, 4);
  assert.equal(run(['--apply', 'mai/index.html'], out.stdout).stdout, out.stdout, 'повторная вставка ничего не меняет');
  out = run(['--apply', 'mai/index.html'], bare.replace(' lang="ru"', ''));
  assert.equal(out.status, 3);
  assert.match(out.stderr, /не указан язык/);
  out = run(['--apply', 'vkr/index.html'], bare);
  assert.equal(out.status, 3);
  assert.match(out.stderr, /vkr\/index\.html: страницы нет/);
});

test('Сборщики на Node получают блок или понятный отказ', () => {
  const ready = read('tz/index.html');
  assert.equal(withRelated(ready, 'tz/index.html'), ready);
  assert.throws(() => withRelated(ready, 'vkr/index.html'), /vkr\/index\.html: страницы нет/);
});
