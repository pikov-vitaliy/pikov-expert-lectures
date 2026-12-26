// Сборщик PDF должен остановиться до записи, если вместо методички пришла другая страница.
// Запуск: PLAYWRIGHT_DIR=<папка playwright> node --test dast/_build/test-render-pdfs.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const playwright = process.env.PLAYWRIGHT_DIR || path.resolve(site, '../_PROJECT/.browser-node/node_modules/playwright');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dast-pdf-'));
after(() => fs.rmSync(work, { recursive: true, force: true }));

// Имя папки – только латиница: fs.cpSync в Windows с не-UTF-8 кодовой страницей (так на GitHub) портит русские пути.
let copies = 0;
function build(change) {
  const root = path.join(work, `copy-${++copies}`, 'dast');
  for (const dir of ['_build', 'practice', 'assets', 'downloads']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.copyFileSync(path.join(site, '_build/render-pdfs.mjs'), path.join(root, '_build/render-pdfs.mjs'));
  for (const dir of ['practice', 'assets']) fs.cpSync(path.join(site, dir), path.join(root, dir), { recursive: true });
  for (const f of ['index.html', 'favicon.svg']) if (fs.existsSync(path.join(site, f))) fs.copyFileSync(path.join(site, f), path.join(root, f));
  for (const f of fs.readdirSync(path.join(site, 'downloads'))) if (f.endsWith('.md')) fs.copyFileSync(path.join(site, 'downloads', f), path.join(root, 'downloads', f));
  fs.writeFileSync(path.join(root, 'downloads/pns-dynamic-analysis.pdf'), 'прежний файл');
  change(root);
  const run = spawnSync(process.execPath, [path.join(root, '_build/render-pdfs.mjs')], { encoding: 'utf8', windowsHide: true, env: { ...process.env, PLAYWRIGHT_DIR: playwright } });
  const downloads = path.join(root, 'downloads');
  return { ...run, files: fs.readdirSync(downloads).filter(f => !f.endsWith('.md')).sort(), old: fs.readFileSync(path.join(downloads, 'pns-dynamic-analysis.pdf')) };
}
const lib = 'practice/libfuzzer_main_cpp_student.html';

test('исправные страницы печатаются все четыре', () => {
  const r = build(() => {});
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.files, ['aflpp_fuzzing_windows10_student.pdf', 'fuzzing_bug_fix_demo.pdf', 'libfuzzer_main_cpp_student.pdf', 'pns-dynamic-analysis.pdf']);
  assert.equal(r.old.subarray(0, 5).toString(), '%PDF-');
});

for (const [name, change] of [
  ['нет файла', root => fs.rmSync(path.join(root, lib))],
  ['чужая страница', root => fs.copyFileSync(path.join(root, 'practice/fuzzing_bug_fix_demo.html'), path.join(root, lib))],
  ['страница оборвана', root => { const s = fs.readFileSync(path.join(root, lib), 'utf8'); fs.writeFileSync(path.join(root, lib), s.slice(0, s.indexOf('<h2>7.')) + '</main></body></html>'); }],
  ['последний раздел пуст', root => { const s = fs.readFileSync(path.join(root, lib), 'utf8'); fs.writeFileSync(path.join(root, lib), s.slice(0, s.indexOf('</h2>', s.lastIndexOf('<h2')) + 5) + '</main></body></html>'); }],
  ['последний раздел оборван', root => { const s = fs.readFileSync(path.join(root, lib), 'utf8'), last = s.lastIndexOf('<h2'); fs.writeFileSync(path.join(root, lib), s.slice(0, s.indexOf('corpus/seed2', last)) + '</pre></main></body></html>'); }],
  ['нет картинки', root => fs.rmSync(path.join(root, 'assets/defect-lifecycle.svg'))],
]) test(`${name}: ненулевой код, прежние PDF не тронуты`, () => {
  const r = build(change);
  assert.notEqual(r.status, 0, r.stdout);
  assert.doesNotMatch(r.stdout, /PDF OK/);
  assert.deepEqual(r.files, ['pns-dynamic-analysis.pdf']);
  assert.equal(r.old.toString(), 'прежний файл');
});
