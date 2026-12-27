import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { catalogueLinkProblem, courseMapLinkProblem } from './catalogue-link.mjs';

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

test('Первые страницы всех поддоменов ведут в каталог на своём языке', () => {
  const folders = [...new Set(JSON.parse(readFileSync(resolve(root, '_PROJECT/lectures.json'), 'utf8')).lectures.map(x => x.folder))];
  assert.ok(folders.length > 40, `поддоменов ${folders.length}`);
  // причина: эти презентации владелец запретил менять (27.11.2026), их хеши держит test-root-professional-profile.mjs.
  const frozen = ['rbpo-audit', 'rbpo-audit-start-result', 'sbom-license-audit'];
  for (const folder of frozen) assert.ok(folders.includes(folder), folder);
  for (const folder of folders.filter(x => !frozen.includes(x))) assert.equal(catalogueLinkProblem(readFileSync(resolve(root, folder, 'index.html'), 'utf8')), '', folder);
  assert.equal(catalogueLinkProblem(readFileSync(resolve(root, 'neural-network-digit-recognition/ru/index.html'), 'utf8')), '');
});

test('Карта курсов открывается на языке страницы', () => {
  const link = href => `<a href="${href}">карта</a>`;
  assert.equal(courseMapLinkProblem(page('ru', link('https://pikov.expert/ru/course-map.html#sast'))), '');
  assert.equal(courseMapLinkProblem(page('en', link('https://pikov.expert/course-map.html'))), '');
  assert.match(courseMapLinkProblem(page('ru', link('https://pikov.expert/course-map.html'))), /на другом языке/);
  assert.match(courseMapLinkProblem(page('ru', link('https://pikov.expert/course-map.html#dast'))), /на другом языке/);
  assert.match(courseMapLinkProblem(page('en', link('https://pikov.expert/ru/course-map.html'))), /на другом языке/);
  const listed = spawnSync('git', ['-c', 'core.quotepath=off', 'ls-files', '-z', '--', '*.html'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
  assert.equal(listed.status, 0, listed.stderr);
  const pages = listed.stdout.split('\0').filter(x => /^[^_/][^/]*\//.test(x) && !/\/(?:_[^/]+|release|node_modules)\//.test(x));
  let linking = 0;
  for (const name of pages) {
    const html = readFileSync(resolve(root, name), 'utf8');
    if (html.includes('pikov.expert/ru/course-map.html') || html.includes('pikov.expert/course-map.html')) linking++;
    assert.equal(courseMapLinkProblem(html), '', name);
  }
  assert.ok(pages.length > 1500, `страниц ${pages.length}`);
  assert.ok(linking >= 6, `страниц со ссылкой на карту ${linking}`);
});
