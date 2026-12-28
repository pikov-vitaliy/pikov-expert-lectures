import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { catalogueLinkProblem, catalogueNameProblem, courseMapLinkProblem } from './catalogue-link.mjs';
import { liveMarkup } from './root-page.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const page = (lang, links) => `<html lang="${lang}"><body>${links}</body></html>`;

test('Правильная обратная ссылка принимается', () => {
  assert.equal(catalogueLinkProblem(page('ru', '<a class="brand-back" href="https://pikov.expert/ru/">x</a>')), '');
  assert.equal(catalogueLinkProblem(page('ru', '<a href="https://pikov.expert/ru/" class="brand brand-back">x</a>')), '');
  assert.equal(catalogueLinkProblem(page('en', '<a class="brand-back" href="https://pikov.expert/">x</a>')), '');
});

test('Ссылка в каталог на другом языке, без адреса и её отсутствие отклоняются', () => {
  for (const [lang, links, words] of [
    ['ru', '<a class="brand-back" href="https://pikov.expert/">x</a>', /нужно на https:\/\/pikov\.expert\/ru\//],
    ['ru', '<a class="brand-back" href="https://pikov.expert">x</a>', /нужно на https:\/\/pikov\.expert\/ru\//],
    ['en', '<a class="brand-back" href="https://pikov.expert/ru/">x</a>', /нужно на https:\/\/pikov\.expert\/$/],
    ['ru', '<a class="brand-back" href="https://pikov.expert/ru/">x</a><a class="brand-back" href="https://pikov.expert/">y</a>', /ведёт на https:\/\/pikov\.expert\/,/],
    ['ru', '<a class="brand-back">x</a>', /undefined/],
    ['ru', '<a class="my-brand-back" href="https://pikov.expert/ru/">x</a>', /нет ссылки brand-back/],
  ]) assert.match(catalogueLinkProblem(page(lang, links)), words, `${lang}: ${links}`);
  assert.match(catalogueLinkProblem('<html><a class="brand-back" href="https://pikov.expert/ru/">x</a></html>'), /не указан язык/);
});

test('Язык берётся из lang, а не из data-lang, при любых кавычках и регистре', () => {
  const link = '<a class="brand-back" href="https://pikov.expert/ru/">x</a>';
  for (const tag of ['<html data-lang="en" lang="ru">', "<html lang='ru'>", '<html lang=RU-ru dir="ltr">']) assert.equal(catalogueLinkProblem(tag + link), '', tag);
  assert.match(catalogueLinkProblem('<html data-lang="ru">' + link), /не указан язык/);
});

test('Первые страницы всех поддоменов ведут в каталог на своём языке', () => {
  const folders = [...new Set(JSON.parse(readFileSync(resolve(root, '_PROJECT/lectures.json'), 'utf8')).lectures.map(x => x.folder))];
  assert.ok(folders.length > 40, `поддоменов ${folders.length}`);
  for (const folder of folders) assert.equal(catalogueLinkProblem(readFileSync(resolve(root, folder, 'index.html'), 'utf8')), '', folder);
  assert.equal(catalogueLinkProblem(readFileSync(resolve(root, 'neural-network-digit-recognition/ru/index.html'), 'utf8')), '');
});

// Страницы сайта из git: без корня, исходников и сборок.
function sitePages() {
  const listed = spawnSync('git', ['-c', 'core.quotepath=off', 'ls-files', '-z', '--', '*.html'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
  assert.equal(listed.status, 0, listed.stderr);
  const pages = listed.stdout.split('\0').filter(x => /^[^_/][^/]*\//.test(x) && !/\/(?:_[^/]+|release|node_modules)\//.test(x));
  assert.ok(pages.length > 1500, `страниц ${pages.length}`);
  return pages;
}

test('Ссылка с названием «Все материалы» ведёт в каталог, а не в раздел курса', () => {
  const link = (href, name, more = '') => `<a${more} href="${href}">${name}</a>`;
  for (const [lang, links] of [
    ['ru', link('https://pikov.expert/ru/', '← Все материалы')],
    ['en', link('https://pikov.expert/', 'All materials')],
    ['ru', link('../index.html#cockpit', '← К материалам семинара')],
    ['ru', link('materials.zip', 'Все материалы одним архивом')],
  ]) assert.equal(catalogueNameProblem(page(lang, links)), '', links);
  for (const [lang, links] of [
    ['ru', link('../index.html#cockpit', '← Все материалы', ' class="spk-home"')],
    ['ru', link('https://pikov.expert/', '<svg></svg> Все&nbsp;<b>материалы</b>')],
    ['en', link('https://pikov.expert/ru/', 'All materials')],
    ['ru', '<a>Все материалы</a>'],
    ['ru', link('https://pikov.expert/ru/', 'Все материалы') + link('#top', 'Все материалы')],
  ]) assert.match(catalogueNameProblem(page(lang, links)), /ведёт на .*, со страницы lang=/, links);
  // Каталог стоит на самих главных: там «Все материалы» ведёт к нему по странице.
  const homes = ['index.html', 'ru/index.html'];
  for (const name of homes) {
    const html = readFileSync(resolve(root, name), 'utf8'), live = liveMarkup(html);
    assert.match(live, /<a href="#lectures">(?:Все материалы|All materials)<\/a>/, name);
    assert.match(live, / id="lectures"/, name);
    assert.equal(catalogueNameProblem(html, '#lectures'), '', name);
    // Вторая ссылка с тем же названием и другим адресом рядом с верной не пройдёт.
    assert.match(catalogueNameProblem(html.replace('</footer>', `${link('#top', name === 'index.html' ? 'All materials' : 'Все материалы')}</footer>`), '#lectures'), /ведёт на #top/, name);
  }
  let named = 0;
  for (const name of sitePages()) {
    const html = readFileSync(resolve(root, name), 'utf8');
    if (/Все материалы|All materials/i.test(html)) named++;
    if (homes.includes(name)) continue;
    assert.equal(catalogueNameProblem(html), '', name);
  }
  assert.ok(named > 100, `страниц со ссылкой «Все материалы» ${named}`);
});

test('Материалы докладчика «Рубина» ведут и к семинару, и в каталог, а размеры файлов на странице настоящие', () => {
  const listed = readFileSync(resolve(root, 'rubin/assets/materials.js'), 'utf8');
  const { video, ...materials } = JSON.parse(listed.replace(/^window\.RUBIN_MATERIALS = /, '').replace(/;\s*$/, ''));
  assert.match(video.href, /\.mp4$/, 'видео лежит на хостинге, в git его нет');
  const files = Object.values(materials).filter(x => x.href);
  assert.equal(files.length, 7);
  for (const { href, bytes } of files) assert.equal(bytes, statSync(resolve(root, 'rubin', href)).size, `materials.js: размер ${href}`);
  const pages = sitePages().filter(x => /^rubin\/(?:speaker|files)\//.test(x));
  assert.equal(pages.length, 7);
  for (const name of pages) {
    const html = readFileSync(resolve(root, name), 'utf8');
    assert.equal(catalogueLinkProblem(html), '', name);
    assert.match(html, /<a class="spk-home" href="(?:\.\.|https:\/\/rubin\.pikov\.expert)\/index\.html#cockpit">← К материалам семинара<\/a>/, name);
  }
  assert.match(readFileSync(resolve(root, 'rubin/index.html'), 'utf8'), /<section id="cockpit"/);
});

test('Карта курсов открывается на языке страницы', () => {
  const link = href => `<a href="${href}">карта</a>`;
  assert.equal(courseMapLinkProblem(page('ru', link('https://pikov.expert/ru/course-map.html#sast'))), '');
  assert.equal(courseMapLinkProblem(page('en', link('https://pikov.expert/course-map.html'))), '');
  assert.match(courseMapLinkProblem(page('ru', link('https://pikov.expert/course-map.html'))), /на другом языке/);
  assert.match(courseMapLinkProblem(page('ru', link('https://pikov.expert/course-map.html#dast'))), /на другом языке/);
  assert.match(courseMapLinkProblem(page('en', link('https://pikov.expert/ru/course-map.html'))), /на другом языке/);
  const pages = sitePages();
  let linking = 0;
  for (const name of pages) {
    const html = readFileSync(resolve(root, name), 'utf8');
    if (html.includes('pikov.expert/ru/course-map.html') || html.includes('pikov.expert/course-map.html')) linking++;
    assert.equal(courseMapLinkProblem(html), '', name);
  }
  assert.ok(linking >= 6, `страниц со ссылкой на карту ${linking}`);
});
