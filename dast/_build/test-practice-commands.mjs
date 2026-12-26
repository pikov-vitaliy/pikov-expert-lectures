// Команды методичек выполняются в bash на подставных файлах и подставных программах.
// Запуск: node --test dast/_build/test-practice-commands.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dast-cmd-'));
after(() => fs.rmSync(work, { recursive: true, force: true }));
const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// В Windows нужен именно Git Bash: просто «bash» там запускает WSL.
const bash = process.env.GIT_BASH || (process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash');
const AFL = 'aflpp_fuzzing_windows10_student', LIB = 'libfuzzer_main_cpp_student', DEMO = 'fuzzing_bug_fix_demo';
const read = file => fs.readFileSync(path.join(site, file), 'utf8').replaceAll('\r\n', '\n');
const unescape = s => s.replaceAll(/<[^>]+>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
const mdBlocks = name => [...read(`downloads/${name}.md`).matchAll(/^(?:> )?```\w*\n([\s\S]*?)^(?:> )?```$/gm)].map(m => m[1].replaceAll(/^> /gm, '').trim());
const htmlBlocks = name => [...read(`practice/${name}.html`).matchAll(/<pre>([\s\S]*?)<\/pre>/g)].map(m => unescape(m[1]).trim());

function block(name, ...marks) {
  const found = mdBlocks(name).filter(b => marks.every(m => b.includes(m)));
  assert.equal(found.length, 1, `${name}: блок с ${marks.join(' + ')} найден ${found.length} раз`);
  return found[0];
}
// Подставная программа: пишет имена входов в called.txt; вход со словом BAD даёт ошибку.
const FAKE = '#!/bin/bash\nfor a in "$@"; do case "$a" in -*) ;; *) echo "$a" >> called.txt; grep -q BAD "$a" && exit 1;; esac; done\nexit 0\n';
function stand(files) {
  const dir = fs.mkdtempSync(path.join(work, 's-'));
  const script = Object.entries({ 'build/fuzz_target': FAKE, 'build/main_libfuzzer': FAKE, 'build/demo_afl_asan': FAKE, ...files })
    .map(([f, text]) => `mkdir -p "$(dirname '${f}')"; printf '%s' '${text.replaceAll("'", "'\\''")}' > '${f}'`).join('\n');
  const made = run(dir, script + '\nchmod +x build/*');
  assert.equal(made.status, 0, made.stderr);
  return dir;
}
const run = (dir, script) => spawnSync(bash, ['--noprofile', '--norc', '-c', script], { cwd: dir, encoding: 'utf8', windowsHide: true });
const called = dir => fs.existsSync(path.join(dir, 'called.txt')) ? fs.readFileSync(path.join(dir, 'called.txt'), 'utf8').trim().split('\n') : [];
const loop = () => block(AFL, 'queue', 'FAIL');

test('команды в Markdown и на странице одинаковы', () => {
  for (const name of [AFL, LIB, DEMO]) {
    const md = mdBlocks(name), html = htmlBlocks(name);
    assert.ok(md.length > 5, `${name}: прочитано блоков ${md.length}`);
    const commands = list => list.filter(b => /afl-|main_libfuzzer|fuzz_target|unzip|xxd|demo_afl/.test(b));
    assert.ok(commands(md).length > 2, name);
    assert.deepEqual(commands(html), commands(md), name);
  }
});

test('маска не передаётся программам, которые ждут один файл', () => {
  for (const name of [AFL, LIB, DEMO]) for (const b of mdBlocks(name))
    assert.doesNotMatch(b, /(?:xxd|fuzz_target|main_libfuzzer|demo_afl_asan|-runs=\d+)[^\n|]*(?:\\\n[^\n]*)*[^\n|]*(?:crash-|crashes\/id[^ ]*)\*/, name);
});

for (const [title, pick] of [['раздел 7', () => [block(LIB, 'ls -l findings/'), mdBlocks(LIB).find(b => /^xxd .*(?:CRASH|crash-)/.test(b))].join('\n')],
  ['памятка', () => block(LIB, 'sudo apt', 'findings_after_fix').split('\n').filter(l => /CRASH|crash-\*|Код выхода/.test(l) && !l.includes('minimize')).join('\n')]]) {
  test(`libFuzzer, ${title}: при двух файлах падения оба остаются прежними`, () => {
    const script = pick();
    const dir = stand({ 'findings/crash-aaa': 'FUZ1-first', 'findings/crash-bbb': 'FUZ1-second' });
    const r = run(dir, script);
    assert.equal(fs.readFileSync(path.join(dir, 'findings/crash-aaa'), 'utf8'), 'FUZ1-first');
    assert.equal(fs.readFileSync(path.join(dir, 'findings/crash-bbb'), 'utf8'), 'FUZ1-second');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /46 55 5a 31/, 'дамп показан');
    assert.equal(called(dir)[0]?.startsWith('findings/crash-'), true);
  });
}

test('AFL++: прогон накопленных входов считает их и ловит ошибку', () => {
  const queue = { 'out_my/default/queue/id:000000,a': 'x', 'out_my/default/queue/id:000001,b c': 'y', 'out_my/default/crashes/id:000000,s': 'z', 'out_my/default/crashes/README.txt': 'BAD' };
  let dir = stand(queue), r = run(dir, 'OUT=out_my\n' + loop());
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /queue: проверено 2/); assert.match(r.stdout, /crashes: проверено 1/);
  assert.equal(called(dir).length, 3);
  dir = stand({ ...queue, 'out_my/default/queue/id:000002': 'BAD' }); r = run(dir, 'OUT=out_my\n' + loop());
  assert.notEqual(r.status, 0); assert.match(r.stdout, /FAIL .*id:000002/); assert.match(r.stdout, /Код проверки: 1/);
  // папка вместо файла: содержимое не прочитать, засчитать вход нельзя
  dir = stand({ ...queue, 'out_my/default/queue/id:000003/x': 'y' }); r = run(dir, 'OUT=out_my\n' + loop());
  assert.notEqual(r.status, 0); assert.match(r.stdout, /FAIL .*id:000003/);
});

test('AFL++: пустая очередь, пустые падения, чужой каталог и отсутствие программы – ошибка', () => {
  const both = { 'out/default/queue/id:0': 'x', 'out/default/crashes/id:0': 'y' };
  for (const [label, files, pre] of [
    ['нет queue', { 'out/default/crashes/id:0': 'y' }, 'OUT=out'],
    ['нет crashes', { 'out/default/queue/id:0': 'x' }, 'OUT=out'],
    ['другое имя', both, 'OUT=out_my'], ['OUT не задана', both, 'unset OUT'],
    ['нет программы', both, 'OUT=out; rm build/fuzz_target']]) {
    const r = run(stand(files), pre + '\n' + loop());
    assert.notEqual(r.status, 0, `${label}: код 0, вывод: ${r.stdout}`);
  }
});

test('каталог из OUT доходит до запуска, воспроизведения и повтора', () => {
  for (const [name, launch, program] of [[AFL, '-o "$OUT"', 'build/fuzz_target'], [DEMO, '-o "$OUT"', 'build/demo_afl_asan']]) {
    assert.match(block(name, launch), /^OUT=\w+$/m, name);
    const replay = block(name, 'CRASH=$(ls');
    const files = { 'out_my/default/crashes/id:000000,a': 'x', 'out_my/default/crashes/id:000001,b': 'y', 'out/default/crashes/id:000000,old': 'z' };
    const dir = stand(files);
    const r = run(dir, 'OUT=out_my\n' + replay);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(called(dir), ['out_my/default/crashes/id:000000,a'], program);
    assert.notEqual(run(stand({}), 'OUT=out_my\n' + replay).status, 0, name + ': нет падений, а код 0');
  }
  assert.doesNotMatch(mdBlocks(AFL).join('\n'), /(?:-o |\s)out(?:_my|_fixed)?(?:\/|\s+-m)/);
});

test('совет про другой каталог выполним: повторный запуск берёт новое имя', () => {
  for (const [name, old] of [[AFL, 'out'], [DEMO, 'out_afl_asan_demo']]) for (const file of [`downloads/${name}.md`, `practice/${name}.html`]) {
    // Строка OUT=… стоит в самой команде запуска: заданное заранее имя она заменит, поэтому совет – править её.
    const advice = read(file).split('\n').find(l => l.includes('cleanup failed')).replaceAll(/<[^>]+>|`/g, '');
    const change = advice.match(/замените (OUT=\w+) на (OUT=\w+)/);
    assert.equal(change?.[1], 'OUT=' + old, file);
    const launch = block(name, '-o "$OUT"');
    const script = 'mkdir bin; printf \'#!/bin/bash\\necho "ARGS $*"\\n\' > bin/afl-fuzz; chmod +x bin/afl-fuzz; PATH="$PWD/bin:$PATH"\n' + launch.replace(change[1], change[2]) + '\necho "OUT $OUT"';
    const r = run(stand({}), script);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /ARGS .*-o out_my /, file); assert.match(r.stdout, /^OUT out_my$/m, file);
  }
});

test('libFuzzer: после пересборки прежний вход запускается снова', () => {
  const memo = block(LIB, 'sudo apt', 'findings_after_fix');
  const fixed = mdBlocks(LIB).find(b => b.startsWith('clang++') && b.includes('Код выхода'));
  assert.ok(fixed, 'раздел 10 прочитан');
  for (const [where, text] of [['раздел 10', fixed.split('-o build/main_libfuzzer')[1]], ['памятка', memo.split('# исправьте')[1]]]) {
    // Непрерывный кусок: вставленная между ними команда подменила бы код.
    const check = text.match(/^\[ -f "\$CRASH" \][\s\S]*?^echo "Код выхода[^\n]*$/m)?.[0];
    assert.ok(check, where);
    const dir = stand({ 'findings/crash-aaa': 'x' });
    const r = run(dir, 'CRASH=findings/crash-aaa\n' + check);
    assert.deepEqual(called(dir), ['findings/crash-aaa'], where); assert.match(r.stdout, /Код выхода: 0/, where);
    assert.match(run(stand({}), 'CRASH=\n' + check).stdout, /Код выхода: 1/, where);
  }
});

test('libFuzzer: минимизация не берёт файл прошлого запуска', () => {
  const old = { 'findings/crash-aaa': 'FUZ1-long-input', 'minimized-old/minimized-from-1': 'a', 'minimized/minimized-from-1': 'a' };
  const text = block(LIB, 'MIN_DIR=', '-runs=10000 \\') + '\n' + block(LIB, 'MIN=$(ls');
  const fake = '#!/bin/bash\nfor a in "$@"; do case "$a" in -artifact_prefix=*) printf %s FUZ1-new > "${a#*=}minimized-from-2";; esac; done\necho "RUN $*"\n';
  for (const [made, want] of [[true, /RUN \S*minimized-from-2\n/], [false, null]]) {
    const r = run(stand({ ...old, 'build/main_libfuzzer': made ? fake : FAKE }), 'CRASH=findings/crash-aaa\n' + text);
    assert.doesNotMatch(r.stdout, /RUN \S*minimized-from-1/);
    if (want) assert.match(r.stdout, want); else assert.notEqual(r.status, 0, 'новых файлов нет, а код 0');
  }
});

test('повторная проверка после исправления не проходит без файла падения', () => {
  for (const name of [AFL, LIB]) {
    const line = mdBlocks(name).flatMap(b => b.split('\n')).filter(l => l.startsWith('[ -f "$CRASH" ]'));
    assert.ok(line.length > 1, name);
    for (const l of line) assert.notEqual(run(stand({}), 'CRASH=\n' + l).status, 0, name);
  }
});

test('повторная распаковка не заменяет исправленный файл', () => {
  const lines = [AFL, LIB, DEMO].flatMap(n => mdBlocks(n).flatMap(b => b.split('\n')).filter(l => /^unzip /.test(l)));
  assert.equal(lines.length, 3);
  for (const l of lines) assert.match(l, /^unzip -n /);
});

test('схема цикла дефекта и карточки лекции называют одни и те же пункты', () => {
  const cards = [...read('index.html').matchAll(/<article class="step"[\s\S]*?<b>Стандарт:<\/b>([\s\S]*?)<\/p>/g)].map(m => m[1]);
  assert.equal(cards.length, 7);
  for (const file of ['assets/defect-lifecycle.svg', 'diagrams/defect-lifecycle.html']) {
    const text = read(file);
    const tags = ['detected', 'reproduced', 'minimized', 'triaged', 'fixed', 'confirmed', 'regressed']
      .map(id => text.match(new RegExp(`data-node-id="${id}"[^>]*data-node-tag="([^"]+)"`))?.[1]);
    assert.deepEqual(tags, ['8.3.22', '8.3.23', 'рекомендация', '8.3.23', '7.6', '8.3.17', '8.3.18'], file);
    // Читатель видит подпись, а не атрибут.
    ['detected', 'reproduced', 'minimized', 'triaged', 'fixed', 'confirmed', 'regressed'].forEach((id, i) => {
      const node = text.split(`data-node-id="${id}"`)[1].split('data-node-id=')[0].replaceAll(/<[^>]+>/g, '\n');
      assert.ok(node.split('\n').some(l => l.trim() === tags[i]), `${file}: подпись узла ${id}`);
    });
    tags.forEach((tag, i) => assert.ok(tag && cards[i].includes(tag), `${file}, шаг ${i + 1}: на схеме ${tag}, в лекции:${cards[i]}`));
  }
  const demands = read('diagrams/defect-lifecycle.html').split('Что требует стандарт')[1]?.split('</ul>')[0];
  assert.ok(demands?.includes('Сохранять входы'), 'список требований прочитан');
  assert.doesNotMatch(demands, /инимизир|окращ/);
});
