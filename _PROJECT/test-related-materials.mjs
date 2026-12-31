// Блок «Что дальше» на страницах материалов: разбирает готовые страницы, а не код вставки.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
const EXTRA = ['56939-lections/ru/index.html', 'appsec-lections/practice.html', 'neural-network-digit-recognition/ru/index.html', 'new-courses/pentest-02.html'];
// Расписание занятий: в каталоге главной его нет, поэтому и вести на него не нужно.
const NOT_LISTED = ['mai'];

// Текст самого материала: без блока «Что дальше» (слово из соседней карточки ничего не доказывает), стилей и сценариев.
// Содержание 27001 лежит в шаблоне внутри сценария, поэтому шаблон раскрывается до их удаления.
const plain = html => {
  const template = html.match(/<script type="__bundler\/template">([\s\S]*?)<\/script>/);
  return (html + (template ? JSON.parse(template[1]) : ''))
  .replace(/<!-- related-materials:start -->[\s\S]*?<!-- related-materials:end -->/g, ' ')
  .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;|\u00a0/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
};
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
      assert.equal(en, ['56939-lections/index.html', 'fuzz-kit/index.html', 'neural-network-digit-recognition/index.html'].includes(name), `${name}: язык`);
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

// Презентации, где блок лежит ниже видимой части последнего слайда. У pentest End и стрелки приводят к самому блоку.
const WITH_LINK = ['astra-intro', 'astralinux01', 'astralinux02', 'cert', 'lic-tzi', 'pc-elbrus', 'risk', 'threats-kii', 'tz', 'tzi-dept', 'windows'];
// Обработчик записан буквально: без клавиш Ctrl, Cmd и Shift прокрутка к блоку и фокус на первой ссылке, адрес прежний.
const GO_LINK = `<a id="rel-go" href="#rel-next" onclick="if(event.ctrlKey||event.metaKey||event.shiftKey)return;event.preventDefault();const next=document.getElementById('rel-next');next.scrollIntoView();next.querySelector('a').focus({preventScroll:true})">Что дальше</a>`;
test('На последнем слайде презентаций стоит ссылка на блок, на других страницах её нет', () => {
  const found = pages.filter(name => {
    const html = read(name), links = html.match(/<a\b[^>]*\bid="rel-go"[^>]*>[\s\S]*?<\/a>/g) ?? [];
    if (!links.length) { assert.doesNotMatch(html, /rel-go/, `${name}: стиль без ссылки`); return false; }
    assert.deepEqual(links, [GO_LINK], name);
    assert.match(html, /\n#rel-go\{all:unset;/, `${name}: ссылка без оформления`);
    const slides = [...html.matchAll(/<(?:section|div) class="slide(?:"| )/g)], at = html.indexOf(links[0]);
    assert.ok(slides.length > 20, `${name}: слайдов ${slides.length}`);
    assert.ok(slides.at(-1).index < at && at < html.indexOf('<div id="rel-next"'), `${name}: ссылка не на последнем слайде`);
    return true;
  });
  assert.deepEqual(found, WITH_LINK.map(x => `${x}/index.html`));
});

// Связки между словами подписи: сами ничего не обещают.
const LINKING = new Set('какие какой какого чем как почему зачем откуда потом сначала своём своего такой такие следующий последний сайт маршрута'.split(' '));
/* Слова подписи, которых на странице нет ни в какой форме, – пересказ своими словами. Сверены с содержанием
   27.12.2026. Меняешь подпись – либо слово есть на странице, либо оно добавляется сюда после сверки. */
const OWN_WORDS = {
  'astralinux01': ['отличаются'],
  'pc-elbrus': ['берутся', 'нужны'],
  'lic-tzi': ['отказывают'],
  'tzi-dept': ['занимается'],
  'fstec-sdlc': ['скачивания'],
  'gost56939': ['устроены'],
  'main-rbpo': ['заменит'],
  'seclab': ['сертификационным'],
  'p19': ['глазами'],
  'local-triage': ['настоящая'],
  'mossecos-lessons': ['установочного'],
  // Сверено по самим разделам страницы программ: аудитория – кто встраивает анализ в процесс, занятия – пять дней курса.
  'pvs-stat': ['внедряет'],
  'fuzzing': ['занятий'],
  'spdx': ['открытого', 'пригодности'],
  'sbom-audit': ['обрабатывает'],
  'sbom-license': ['приводят'],
  'tests': ['лежат', 'отдельно'],
  'sast/index.html > local-triage': ['настоящая'],
  'appsec-lections/index.html > p19': ['глазами'],
};
/* Английские подписи ведут на русские страницы, по словам их не сверить: текст записан буквально. */
const ENGLISH = {
  'gost56939-webinars': 'Webinars on all 25 processes in the standard, with materials you can download. In Russian.',
  'webinars-en': 'A webinar series in English. The first one follows a team with an analyzer warning in its release ticket.',
  'fuzz-kit': 'A video lecture and hands-on practice with real openSUSE packages.',
  'local-triage': 'How to decide whether a finding is real, with hints from a local or cloud language model. In Russian.',
  'kamaz-ai': 'Five days of practice with language models on engineering tasks, no programming. In Russian.',
  'rubin': 'A seminar for managers: AI projects that worked, AI projects that failed and how to choose a process. In Russian.',
};
/* И наоборот: русские подписи к английским страницам. Содержание страницы сверяют слова proof. */
const RUSSIAN = {
  'webinars-en': 'Серия Secure Software Development in Practice: процессы стандарта сравниваются с NIST SSDF и OWASP SAMM.',
  'fuzz-kit': 'Видеолекция и практика на пакетах openSUSE, на английском.',
  'ep01': 'На английском, 27 минут: предупреждение пришло в пятницу перед выпуском, команда решает, кто его разберёт.',
};
/** Текст, который увидит читатель по ссылке: вся страница, а у адреса с якорем – только этот раздел. */
function target(url, html = read(fileOf(url))) {
  const id = new URL(url).hash.slice(1);
  if (!id) return plain(html);
  const open = html.match(new RegExp(`<(\\w+)\\b[^>]*\\sid="${id}"[^>]*>`));
  assert.ok(open, `${url}: такого раздела нет`);
  let depth = 0;
  for (const tag of html.slice(open.index).matchAll(new RegExp(`<(/?)${open[1]}\\b[^>]*>`, 'g'))) {
    depth += tag[1] ? -1 : 1;
    if (!depth) return plain(html.slice(open.index, open.index + tag.index));
  }
  throw new Error(`${url}: раздел <${open[1]}> не закрыт`);
}
const NUMBERS = { два: 2, две: 2, три: 3, четыре: 4, четырёх: 4, пять: 5, шесть: 6, восемь: 8, десять: 10 };
/** Число вместе с тем, что посчитано («пять ролей», «25 процессов»): рядом стоят и в подписи, и на странице, словом или цифрой. */
function missingCounts(text, why) {
  const low = text.toLowerCase();
  return [...why.toLowerCase().matchAll(/(?<![\p{L}\d.,№-])(\p{L}+|\d+)(?= (\p{L}{3,}))/gu)].filter(([, number]) => /^\d/.test(number) || Object.hasOwn(NUMBERS, number)).filter(([, number, noun]) => {
    const value = NUMBERS[number] ?? Number(number);
    const same = [String(value), ...Object.keys(NUMBERS).filter(x => NUMBERS[x] === value)].join('|');
    return !new RegExp(`(?<![\\p{L}\\d.,-])(?:${same}) ${noun.slice(0, Math.max(3, noun.length - 2))}`, 'u').test(low);
  }).map(([, number, noun]) => `${number} ${noun}`);
}
const EVERY = /(?<!\p{L})(?:кажд|все(?!\p{L})|всех|всеми|всем(?!\p{L})|люб(?:ой|ая|ое|ые|ого|ых|ую))/iu;
/* Подпись говорит обо всех или о каждом: одного слова на странице мало, пересчитывается сама страница. */
const ALL_OF_THEM = {
  'gost56939-webinars': html => {
    const cards = html.match(/<article class="card[\s\S]*?<\/article>/g) ?? [];
    assert.equal(new Set(cards.map(x => x.match(/data-proc="(5\.\d+)"/)?.[1]).filter(Boolean)).size, 25, 'разобраны не все 25 процессов');
    assert.equal(cards.length, 41);
    assert.deepEqual(cards.filter(x => !/<a\b[^>]*href="https:\/\/disk\.yandex\.ru\/[^"]+"/.test(x)).map(x => x.slice(0, 80)), [], 'у вебинара нет ссылки на материалы');
  },
};
const missingProof = (text, proof) => proof.filter(word => !text.includes(word));
/** Значимые слова подписи (длиннее четырёх букв, числа и латиница), которых нет в тексте даже по основе. */
function missingWords(text, why) {
  const low = text.toLowerCase();
  const base = word => (/^[а-яё]+$/.test(word) ? word.slice(0, word.length > 7 ? word.length - 3 : Math.max(4, word.length - 2)) : word);
  return (why.toLowerCase().match(/[\p{L}\p{N}#+]+/gu) || [])
    .filter(word => (word.length > 4 || /[\da-z]/.test(word)) && !LINKING.has(word)).filter(word => !low.includes(base(word)));
}

test('Обещанное в подписи есть на странице, куда она ведёт', () => {
  let checked = 0, words = 0, anchored = 0, foreign = 0;
  const own = {}, every = [];
  const verify = (url, proof, label, why, title) => {
    assert.ok(proof?.length, `${label}: нет слов для сверки`);
    const text = target(url);
    checked += proof.length;
    assert.deepEqual(missingProof(text, proof), [], `${label}: на ${url} нет слов из proof`);
    // На странице с несколькими материалами и название должно быть из того раздела, куда ведёт ссылка.
    if (new URL(url).hash) { anchored++; assert.deepEqual(missingWords(text, title), [], `${label}: в разделе ${url} нет слов названия «${title}»`); }
    if (!why) return;
    if (Object.hasOwn(RUSSIAN, label)) { assert.match(read(fileOf(url)), /<html lang="en"/, `${label}: страница не на английском`); assert.equal(why, RUSSIAN[label]); foreign++; return; }
    assert.deepEqual(missingCounts(text, why), [], `${label}: на ${url} нет такого числа`);
    if (EVERY.test(why)) { every.push(label); assert.ok(ALL_OF_THEM[label], `${label}: «${why}» обещает что-то обо всех, а проверки в ALL_OF_THEM нет`); ALL_OF_THEM[label](read(fileOf(url))); }
    words++;
    const missing = missingWords(text, why);
    if (missing.length) own[label] = missing;
  };
  const english = {};
  for (const [id, x] of Object.entries(config.materials)) {
    verify(x.url, x.proof, id, x.why, x.title);
    if (x.en) { verify(x.url, x.en.proof, `${id}, en`); english[id] = x.en.why; }
  }
  for (const [name, x] of Object.entries(config.pages)) for (const item of x.next) if (item.why) verify(config.materials[item.to].url, item.proof, `${name} > ${item.to}`, item.why, config.materials[item.to].title);
  assert.deepEqual(own, OWN_WORDS, 'слова подписей, которых нет на странице, разошлись со списком OWN_WORDS');
  assert.deepEqual(english, ENGLISH);
  assert.equal(foreign, Object.keys(RUSSIAN).length);
  assert.deepEqual(every.sort(), Object.keys(ALL_OF_THEM).sort(), 'подписи со словами «все» и «каждый» разошлись со списком ALL_OF_THEM');
  assert.ok(checked > 100 && words > 50 && anchored >= 3, `сверено слов ${checked}, подписей ${words}, разделов ${anchored}`);
});

test('Слово из блока «Что дальше», стиля или сценария ничего не доказывает', () => {
  const block = '<!-- related-materials:start --><div id="rel-next">каталог угроз</div><!-- related-materials:end -->';
  const page = `<style>.угроз{}</style><script>const a = "угроз";</script><main>границы&nbsp;доверия</main>${block}`;
  assert.deepEqual(missingProof(plain(page), ['границы доверия', 'угроз']), ['угроз']);
  assert.deepEqual(missingProof(plain(page.replace('</main>', ' и модель угроз</main>')), ['границы доверия', 'угроз']), []);
  assert.deepEqual(missingWords('Установка в VirtualBox, 12 работ', 'Установку в VirtualBox и 15 работ, ключ активации.'), ['15', 'активации']);
  // Подпись с выдуманным обещанием не проходит, хотя слова proof на странице есть.
  const intro = plain(read(fileOf(config.materials['astra-intro'].url)));
  assert.ok(missingWords(intro, 'Готовые ответы на экзамен и ключ активации Astra Linux SE 1.7 бесплатно.').length >= 3);
  assert.match(plain(read('27001/index.html')), /RACI/, 'шаблон 27001 раскрыт');
});

test('Перепутанные разделы одной страницы, чужое число и слово «каждый» замечаются', () => {
  const { 'pvs-stat': pvs, fuzzing } = config.materials;
  const gaps = (x, url) => [...missingProof(target(url), x.proof), ...missingWords(target(url), x.title)];
  assert.deepEqual([gaps(pvs, pvs.url), gaps(fuzzing, fuzzing.url)], [[], []]);
  for (const [x, url] of [[pvs, fuzzing.url], [fuzzing, pvs.url]]) {
    assert.ok(missingProof(target(url), x.proof).length && missingWords(target(url), x.title).length, `«${x.title}» принято в чужом разделе ${url}`);
    assert.deepEqual(missingProof(plain(read(fileOf(url))), x.proof), [], 'на странице целиком слова есть, поэтому сверяется раздел');
  }
  const page = '<section id="a"><section>вложенный</section> хвост</section><section id="b">чужой</section>';
  assert.equal(target('https://x.pikov.expert/#a', page).trim().replace(/ +/g, ' '), 'вложенный хвост');
  assert.throws(() => target('https://x.pikov.expert/#c', page), /такого раздела нет/);
  assert.deepEqual(missingCounts('шесть стадий и 5 ролей', 'Шесть стадий и пять ролей.'), []);
  assert.deepEqual(missingCounts('шесть стадий и 15 ролей, пять лет', 'Семинар: 7 стадий и пять ролей.'), ['7 стадий', 'пять ролей']);
  for (const why of ['У каждого шага свои документы.', 'Все ответы внутри.', 'Разбор всех процессов.', 'Подходит любому и любой программе.']) assert.match(why, EVERY);
  for (const why of ['Всего 25 процессов.', 'Любителям кода.', 'Всесторонний разбор.']) assert.doesNotMatch(why, EVERY);
});

test('Страница, которая не описывает порядок курсов, не ссылается на «маршрут»', () => {
  let routed = 0;
  for (const [name, x] of Object.entries(config.pages)) for (const item of x.next) if (/маршрут/.test(item.why ?? '')) {
    routed++;
    assert.match(plain(read(name)), /Весь порядок:|Дальше/, `${name}: читатель не знает, что за маршрут`);
  }
  assert.ok(routed > 3, `подписей ${routed}`);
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
  const risk = some.pages['risk/index.html'];
  refuse({ ...some, pages: { 'risk/index.html': { ...risk, go: 'нет такого места' } } }, /risk\/index\.html: место «нет такого места» встречается 0 раз, нужен один/);
  for (const before of ['', ' ', null]) refuse(mai({ before }), /mai\/index\.html: поле «before» в related-materials\.json пустое/);
  refuse({ ...some, pages: { 'risk/index.html': { ...risk, go: '' } } }, /risk\/index\.html: поле «go» в related-materials\.json пустое/);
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
  assert.equal(run(['--apply', 'mai/index.html'], bare.replace('lang=', 'data-lang=')).status, 3, 'data-lang языка страницы не задаёт');
  assert.equal(run(['--apply', 'mai/index.html'], bare.replace('<html lang="ru">', '<title lang="ru">x</title><html>')).status, 3, 'язык другого тега языка страницы не задаёт');
  for (const own of ['lang="ru" data-lang="en"', 'data-lang="en" lang="ru"', "lang='ru'", 'LANG="RU-ru"']) {
    out = run(['--apply', 'mai/index.html'], bare.replace('lang="ru"', own));
    assert.equal(out.status, 0, `${own}: ${out.stderr}`);
    assert.match(out.stdout, /<h2 id="rel-next-title">Что дальше<\/h2>/, own);
  }
  out = run(['--apply', 'vkr/index.html'], bare);
  assert.equal(out.status, 3);
  assert.match(out.stderr, /vkr\/index\.html: страницы нет/);
});

test('Запись не удалась: страницы целы или названы, временных файлов нет, код 3', t => {
  const box = mkdtempSync(join(tmpdir(), 'related-'));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const names = ['is/index.html', 'mai/index.html', 'risk/index.html'], old = {};
  mkdirSync(join(box, '_PROJECT'));
  writeFileSync(join(box, '_PROJECT/related-materials.json'), JSON.stringify({ ...config, pages: Object.fromEntries(names.map(x => [x, config.pages[x]])) }));
  for (const name of names) {
    mkdirSync(join(box, dirname(name)));
    writeFileSync(join(box, name), old[name] = read(name).replace('<h2 id="rel-next-title">Что дальше', '<h2 id="rel-next-title">Что раньше'));
  }
  const script = join(root, '_PROJECT/related_materials.py');
  const left = () => names.map(x => `${x}.related.tmp`).filter(x => existsSync(join(box, x)));
  const changed = () => names.filter(x => readFileSync(join(box, x), 'utf8') !== old[x]);
  const run = (patch = '') => spawnSync('python', ['-X', 'utf8', '-c', `import os, runpy, sys\n${patch}\nsys.argv = sys.argv[1:]\nrunpy.run_path(sys.argv[0], run_name='__main__')`, script, '--root', box], { encoding: 'utf8', windowsHide: true });

  // Место второго временного файла занято папкой: ни одна страница не меняется.
  mkdirSync(join(box, 'mai/index.html.related.tmp'));
  let out = run();
  assert.equal(out.status, 3, out.stderr);
  assert.match(out.stderr, /mai[\\/]index\.html\.related\.tmp: не записать – .+\. Обновлено страниц: 0 из 3/);
  assert.deepEqual([changed(), left()], [[], ['mai/index.html.related.tmp']]);
  rmSync(join(box, 'mai/index.html.related.tmp'), { recursive: true });

  // Место на диске кончилось на второй странице: начатый временный файл тоже убран.
  out = run(`import builtins, io\nreal = open\nclass Full(io.FileIO):\n    def write(self, data): raise OSError(28, 'No space left on device')\nbuiltins.open = lambda name, mode='r', *more, **named: Full(name, 'w') if 'mai' in str(name) and 'w' in mode else real(name, mode, *more, **named)`);
  assert.equal(out.status, 3, out.stderr);
  assert.match(out.stderr, /mai[\\/]index\.html\.related\.tmp: не записать – No space left on device\. Обновлено страниц: 0 из 3/);
  assert.deepEqual([changed(), left()], [[], []]);

  // Вторая страница занята другой программой: в сообщении она и число уже обновлённых.
  out = run(`real = os.replace\ndef busy(source, target):\n    if 'mai' in str(target): raise PermissionError(13, 'Permission denied')\n    real(source, target)\nos.replace = busy`);
  assert.equal(out.status, 3, out.stderr);
  assert.match(out.stderr, /mai[\\/]index\.html: не записать – Permission denied\. Обновлено страниц: 1 из 3/);
  assert.deepEqual([changed(), left()], [['is/index.html'], []]);

  // И один временный файл не удалить: главное сообщение остаётся первым, остальные файлы убраны.
  writeFileSync(join(box, 'is/index.html'), old['is/index.html']);
  out = run(`import pathlib\nreal = os.replace\ndef busy(source, target):\n    if 'mai' in str(target): raise PermissionError(13, 'Permission denied')\n    real(source, target)\nos.replace = busy\ngone = pathlib.Path.unlink\ndef held(self, *more, **named):\n    if 'mai' in str(self): raise PermissionError(13, 'File in use')\n    gone(self, *more, **named)\npathlib.Path.unlink = held`);
  assert.equal(out.status, 3, out.stderr);
  assert.match(out.stderr, /^\S.*mai[\\/]index\.html: не записать – Permission denied\. Обновлено страниц: 1 из 3\r?\n.*mai[\\/]index\.html\.related\.tmp: временный файл не удалён – File in use\s*$/);
  assert.deepEqual([changed(), left()], [['is/index.html'], ['mai/index.html.related.tmp']]);
  rmSync(join(box, 'mai/index.html.related.tmp'));

  out = run();
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /Страниц с блоком: 3, обновлено: 2/);
  for (const name of names) assert.equal(readFileSync(join(box, name), 'utf8'), read(name));
});

// Стили и сценарий этих двух презентаций лежат отдельно: без новой версии в адресе вернувшийся читатель видит старые из кеша.
test('Версия в адресе стиля и сценария astralinux равна хешу файла', () => {
  for (const site of ['astralinux01', 'astralinux02']) for (const [file, place] of [['styles.css', 'href'], ['script.js', 'src']]) {
    const hash = createHash('sha256').update(read(`${site}/${file}`)).digest('hex').slice(0, 10);
    assert.ok(read(`${site}/index.html`).includes(`${place}="${file}?v=${hash}"`), `${site}/index.html: у ${file} должна быть версия ${hash}`);
  }
});

test('Сборщик вебинаров с --check ничего не пишет и называет разошедшийся файл', t => {
  const box = mkdtempSync(join(tmpdir(), 'webinars-'));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const site = join(box, 'gost56939-webinars');
  mkdirSync(join(box, '_PROJECT'));
  for (const name of ['related_materials.py', 'related-materials.json']) cpSync(join(root, '_PROJECT', name), join(box, '_PROJECT', name));
  cpSync(join(root, 'gost56939-webinars/_build'), join(site, '_build'), { recursive: true });
  const names = ['index.html', 'sitemap.xml'];
  for (const name of names) cpSync(join(root, 'gost56939-webinars', name), join(site, name));
  const run = (...args) => spawnSync('python', ['-X', 'utf8', join(site, '_build/build.py'), ...args], { encoding: 'utf8', windowsHide: true, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  const text = name => readFileSync(join(site, name), 'utf8');
  const good = Object.fromEntries(names.map(name => [name, text(name)]));
  let out = run('--check');
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.match(out.stdout, /устарело 0 из 2/);
  for (const name of names) {
    const spoiled = good[name].replace('gost56939', 'gost56938');
    assert.notEqual(spoiled, good[name]);
    writeFileSync(join(site, name), spoiled);
    out = run('--check');
    assert.equal(out.status, 1, out.stderr);
    assert.match(out.stdout, new RegExp(`^${name.replace('.', '\\.')}: не соответствует исходникам`));
    assert.equal(text(name), spoiled, 'проверка не должна менять файл');
    out = run('--chek');
    assert.equal(out.status, 2);
    assert.equal(text(name), spoiled, 'неверный вызов не должен менять файл');
    assert.equal(run().status, 0);
    assert.equal(text(name), good[name]);
  }
  rmSync(join(site, 'sitemap.xml'));
  out = run('--check');
  assert.equal(out.status, 1);
  assert.match(out.stdout, /sitemap\.xml: файла нет/);
  assert.ok(!existsSync(join(site, 'sitemap.xml')));
  // Подпись соседнего материала поменялась – страница устарела.
  assert.equal(run().status, 0);
  const shared = join(box, '_PROJECT/related-materials.json');
  writeFileSync(shared, readFileSync(shared, 'utf8').replace(config.materials.gost56939.why, 'Другая подпись.'));
  out = run('--check');
  assert.equal(out.status, 1);
  assert.match(out.stdout, /^index\.html: не соответствует/);
});

test('Сборщики на Node получают блок или понятный отказ', () => {
  const ready = read('tz/index.html');
  assert.equal(withRelated(ready, 'tz/index.html'), ready);
  assert.throws(() => withRelated(ready, 'vkr/index.html'), /vkr\/index\.html: страницы нет/);
});
