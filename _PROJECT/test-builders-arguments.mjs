// Ключи шести сборщиков и проверки secure-sql: --check только сравнивает, незнакомый ключ ничего не запускает.
// Правка исходника видна --check и доходит до готового файла, сбой посреди записи виден и поправим.
// Работает в копии нужных папок во временном каталоге. Нужны Python с lxml и Playwright и Playwright из _PROJECT/.browser-node.
// Запуск: node --test _PROJECT/test-builders-arguments.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { inflateSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MODULES = '_PROJECT/.browser-node/node_modules';
// results – всё, что сборщик пишет; source – файл, без которого собрать нельзя; browser – рисует в Chromium.
// edits – правки исходника: stale – какие файлы от неё устаревают (без него – все), seen – видна ли она в готовом файле.
// seen читает готовый файл сам, без сборщика, и получает новый текст исходника.
const DAST_ZIP = 'dast/downloads/my-first-python-project-v02.zip';
const BUILDERS = [
  { script: '_PROJECT/build-seclab-bundles.py', source: 'seclab/materials/notes.html', results: ['seclab/files/student.zip', 'seclab/files/course.zip'],
    edits: [
      { file: 'seclab/materials/notes.html', from: '<h1>Конспект', to: '<h1>Правка 7f3a, конспект', stale: ['seclab/files/course.zip'],
        seen: { 'seclab/files/course.zip': () => inZip('seclab/files/course.zip', 'seclab/materials/notes.html').includes('Правка 7f3a') } },
      { file: 'seclab/materials/practice.txt', from: 'Группа или фамилия', to: 'Правка 7f3a',
        seen: {
          'seclab/files/student.zip': () => inZip('seclab/files/student.zip', 'Бланк практики.txt').includes('Правка 7f3a'),
          'seclab/files/course.zip': () => inZip('seclab/files/course.zip', 'seclab/materials/practice.txt').includes('Правка 7f3a')
            && inZip('seclab/files/course.zip', 'seclab/files/student.zip').equals(readFileSync(at('seclab/files/student.zip'))),
        } },
    ] },
  { script: '_PROJECT/build-site-icons.mjs', source: 'favicon.svg', results: ['favicon.ico', 'apple-touch-icon.png'], browser: true,
    edits: [{ file: 'favicon.svg', from: '.tile{fill:#00664F}', to: '.tile{fill:#8A1538}',
      seen: {
        'favicon.ico': () => icoFrames(readFileSync(at('favicon.ico'))).every(frame => tileColour(frame) === '8a1538'),
        'apple-touch-icon.png': () => tileColour(readFileSync(at('apple-touch-icon.png'))) === '8a1538',
      } }] },
  { script: 'dast/_build/build-package.py', source: 'dast/_build/student-source-manifest.json', results: [DAST_ZIP, 'dast/downloads/SHA256SUMS.txt'],
    edits: [
      { file: 'dast/practice/fuzzing_bug_fix_demo.html', from: '<h1>Демонстрация', to: '<h1>Правка 7f3a',
        seen: { [DAST_ZIP]: () => inZip(DAST_ZIP, 'my-first-python-project/fuzzing_bug_fix_demo.html').includes('Правка 7f3a') } },
      { file: 'dast/downloads/fuzzing_bug_fix_demo.md', from: '# Демонстрация', to: '# Правка 7f3a',
        seen: {
          [DAST_ZIP]: text => inZip(DAST_ZIP, 'my-first-python-project/fuzzing_bug_fix_demo.md').equals(Buffer.from(text)),
          'dast/downloads/SHA256SUMS.txt': text => [['fuzzing_bug_fix_demo.md', text], ['my-first-python-project-v02.zip', readFileSync(at(DAST_ZIP))]]
            .every(([name, data]) => readFileSync(at('dast/downloads/SHA256SUMS.txt'), 'utf8').includes(`${sha256(data)}  ${name}\n`)),
        } },
    ] },
  { script: 'kapo/_build/build-og.py', source: 'kapo/_build/home-data.json', results: ['kapo/assets/og.png'], browser: true,
    // Цвет --hot есть на картинке только у деталей с уязвимостью: без них его там не остаётся.
    edits: [{ file: 'kapo/_build/home-data.json', from: '"state": "hot"', to: '"state": "unk"',
      seen: { 'kapo/assets/og.png': () => !pixels(readFileSync(at('kapo/assets/og.png'))).colours.has('a8331a') } }] },
  { script: 'reverse/_build/make_labdata.py', source: 'reverse/_build/labsrc/echo.c', results: ['reverse/assets/labdata.js'],
    edits: [{ file: 'reverse/_build/labsrc/echo.c', from: 'Учебная программа', to: 'Правка 7f3a',
      seen: { 'reverse/assets/labdata.js': () => {
        const page = { window: {} };
        vm.runInNewContext(readFileSync(at('reverse/assets/labdata.js'), 'utf8'), page);
        const sample = page.window.LABDATA.lab1.samples.find(item => item.kind === 'text');
        return Buffer.from(sample.b64, 'base64').includes('Правка 7f3a');
      } } }] },
  { script: '29-07-2026/_build/build-materials-zip.py', source: '29-07-2026/code/seed.sql', results: ['29-07-2026/materials.zip', '29-07-2026/_build/materials-zip-manifest.txt'],
    edits: [{ file: '29-07-2026/code/seed.sql', from: "'crypto-core'", to: "'pravka-7f3a'",
      seen: {
        '29-07-2026/materials.zip': () => inZip('29-07-2026/materials.zip', 'code/seed.sql').includes("'pravka-7f3a'"),
        '29-07-2026/_build/materials-zip-manifest.txt': text => [`sha256 = ${sha256(readFileSync(at('29-07-2026/materials.zip')))}\n`, `${sha256(text.replaceAll('\r\n', '\n'))}  code/seed.sql`]
          .every(line => readFileSync(at('29-07-2026/_build/materials-zip-manifest.txt'), 'utf8').includes(line)),
      } }] },
];
const VERIFY = '29-07-2026/_build/verify-package.py';
const NEEDED = ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'seclab', 'dast', '29-07-2026', 'kapo/_build', 'kapo/assets', 'reverse/_build', 'reverse/assets/labdata.js',
  '_PROJECT/builder_check.py', '_PROJECT/build-seclab-bundles.py', '_PROJECT/build-site-icons.mjs', MODULES];

const box = mkdtempSync(join(tmpdir(), 'builders-'));
const at = name => join(box, name);

function run(script, args = [], env = {}) {
  const command = script.endsWith('.mjs') ? [process.execPath, script] : ['python', '-X', 'utf8', script];
  const done = spawnSync(command[0], [...command.slice(1), ...args], { cwd: box, encoding: 'utf8', windowsHide: true, env: { ...process.env, ...env } });
  assert.equal(done.error, undefined, `${script}: не запустился`);
  return { code: done.status, out: done.stdout, all: done.stdout + done.stderr };
}

// Размер и время записи каждого файла: видна и запись тех же самых байтов, и лишний файл рядом.
function snapshot() {
  const files = {};
  const walk = folder => {
    for (const item of readdirSync(at(folder), { withFileTypes: true })) {
      const name = folder ? `${folder}/${item.name}` : item.name;
      if (name === MODULES) continue;
      if (item.isDirectory()) walk(name);
      else {
        const { size, mtimeNs } = statSync(at(name), { bigint: true });
        files[name] = `${size} ${mtimeNs}`;
      }
    }
  };
  walk('');
  assert.ok(Object.keys(files).length > 100, 'копия папок пуста');
  return files;
}

function runWithoutWriting(script, args, env) {
  const old = snapshot();
  const done = run(script, args, env);
  assert.deepEqual(snapshot(), old, `${script} ${args.join(' ')}: файлы изменились`);
  return done;
}

function check(script, code, env) {
  const done = runWithoutWriting(script, ['--check'], env);
  assert.equal(done.code, code, `${script} --check: код ${done.code}, ожидался ${code}\n${done.all}`);
  return done;
}

const namedIn = (done, results) => results.filter(name => done.out.includes(`${name}: `));

function keeping(names, action) {
  const originals = names.map(name => readFileSync(at(name)));
  try {
    return action();
  } finally {
    names.forEach((name, i) => writeFileSync(at(name), originals[i]));
  }
}

function withBytes(name, bytes, action) {
  return keeping([name], () => {
    writeFileSync(at(name), bytes);
    return action();
  });
}

function withoutFile(name, action) {
  renameSync(at(name), at(`${name}.away`));
  try {
    return action();
  } finally {
    renameSync(at(`${name}.away`), at(name));
  }
}

// Папка с именем файла есть на диске, но прочитать её как файл нельзя ни в Windows, ни в Linux.
function withFolderInstead(name, action) {
  return withoutFile(name, () => {
    mkdirSync(at(name));
    try {
      return action();
    } finally {
      rmdirSync(at(name));
    }
  });
}

// Один бит посередине: длина прежняя, поэтому сравнения размеров недостаточно.
function flipped(name) {
  const bytes = readFileSync(at(name));
  bytes[bytes.length >> 1] ^= 1;
  return bytes;
}

const sha256 = data => createHash('sha256').update(data).digest('hex');

function python(code, args) {
  const done = spawnSync('python', ['-X', 'utf8', '-B', '-c', code, ...args], { windowsHide: true, maxBuffer: 1 << 28 });
  assert.equal(done.status, 0, String(done.stderr));
  return done.stdout;
}

const inZip = (name, member) => python('import sys,zipfile; sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))', [at(name), member]);

// Точки картинки PNG от Chromium: 8 бит на цвет, без чересстрочной развёртки.
function pixels(png) {
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const step = { 2: 3, 6: 4 }[png[25]];
  assert.ok(step && png[24] === 8 && png[28] === 0, 'такой PNG тест читать не умеет');
  const parts = [];
  for (let from = 8; from < png.length; from += 12 + png.readUInt32BE(from)) {
    if (png.toString('latin1', from + 4, from + 8) === 'IDAT') parts.push(png.subarray(from + 8, from + 8 + png.readUInt32BE(from)));
  }
  const raw = inflateSync(Buffer.concat(parts));
  const row = width * step;
  const data = Buffer.alloc(row * height);
  for (let i = 0; i < data.length; i += 1) {
    const y = Math.floor(i / row);
    const left = i % row < step ? 0 : data[i - step];
    const up = y ? data[i - row] : 0;
    const corner = y && i % row >= step ? data[i - row - step] : 0;
    const paeth = [left, up, corner].reduce((best, value) => (Math.abs(left + up - corner - value) < Math.abs(left + up - corner - best) ? value : best));
    data[i] = raw[i + y + 1] + [0, left, up, (left + up) >> 1, paeth][raw[y * (row + 1)]];
  }
  const colour = (x, y) => data.toString('hex', y * row + x * step, y * row + x * step + 3);
  const colours = new Set();
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) colours.add(colour(x, y));
  return { width, height, colour, colours };
}

function icoFrames(ico) {
  const frames = [];
  for (let from = 6; from < 6 + 16 * ico.readUInt16LE(4); from += 16) frames.push(ico.subarray(ico.readUInt32LE(from + 12), ico.readUInt32LE(from + 12) + ico.readUInt32LE(from + 8)));
  assert.equal(frames.length, 3);
  return frames;
}

// Точка плитки слева внизу: линии знака туда не заходят.
function tileColour(png) {
  const { width, height, colour } = pixels(png);
  return colour(Math.floor(width * 4.6 / 24), Math.floor(height * 20 / 24));
}

before(() => {
  // Обычный браузер с новым профилем пробует войти в Windows с пустым паролем и может закрыть вход: проверяется до первого запуска.
  for (const { script } of BUILDERS.filter(item => item.browser)) {
    assert.doesNotMatch(readFileSync(join(root, script), 'utf8'), /headless\s*[:=]\s*false|channel\s*[:=]/i, `${script}: браузер запускается только без окна и без channel`);
  }
  for (const name of NEEDED) {
    mkdirSync(dirname(at(name)), { recursive: true });
    cpSync(join(root, name), at(name), { recursive: true, filter: file => !file.endsWith('__pycache__') });
  }
  // Свежесть файлов самого репозитория здесь не проверяется: исходная точка – только что собранная копия.
  for (const { script } of BUILDERS) {
    const done = run(script);
    assert.equal(done.code, 0, `${script}: ${done.all}`);
    assert.deepEqual(Object.keys(snapshot()).filter(name => name.includes('__pycache__')), [], `${script} оставил служебные файлы Python`);
  }
});

after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

for (const { script, source, results, browser, edits } of BUILDERS) {
  test(`${script}: --check на свежей сборке даёт 0 и ничего не пишет`, () => {
    assert.match(check(script, 0).out, new RegExp(`Проверено файлов: ${results.length}, не совпало: 0`));
  });

  test(`${script}: --check называет каждый испорченный и каждый пропавший файл`, () => {
    for (const name of results) {
      const spoiled = withBytes(name, flipped(name), () => check(script, 1));
      assert.deepEqual(namedIn(spoiled, results), [name], spoiled.all);
      const lost = withoutFile(name, () => check(script, 1));
      assert.ok(lost.out.includes(`${name}: файла нет`), lost.all);
    }
  });

  test(`${script}: незнакомый ключ даёт 2 и ничего не переписывает`, () => {
    withBytes(results[0], flipped(results[0]), () => {
      for (const args of [['--chek'], ['--check', '--force'], ['check']]) {
        const done = runWithoutWriting(script, args);
        assert.equal(done.code, 2, `${script} ${args.join(' ')}\n${done.all}`);
        assert.ok(done.all.includes(`Незнакомый ключ: ${args.at(-1)}. Допустимые ключи: --check`), done.all);
      }
    });
  });

  test(`${script}: без исходника --check даёт 3 и называет его`, () => {
    const done = withoutFile(source, () => check(script, 3));
    assert.ok(done.all.split('\n')[0].includes('проверить не удалось'), done.all);
    assert.ok(done.all.includes(source.split('/').at(-1)), done.all);
  });

  test(`${script}: файл результата не читается – --check даёт 3 и называет причину, а не «файла нет»`, () => {
    for (const name of results) {
      const done = withFolderInstead(name, () => check(script, 3));
      const reason = done.all.split('\n').find(line => line.includes('проверить не удалось')) ?? '';
      assert.match(reason, /EISDIR|IsADirectoryError|PermissionError/, `${name}\n${done.all}`);
      assert.ok(reason.includes(name.split('/').at(-1)), `${name} не назван\n${done.all}`);
      assert.ok(!done.all.includes('файла нет'), done.all);
    }
  });

  test(`${script}: без ключей возвращает испорченные файлы побайтно и не оставляет временных`, () => {
    const good = results.map(name => readFileSync(at(name)));
    const names = Object.keys(snapshot());
    for (const name of results) writeFileSync(at(name), flipped(name));
    const done = run(script);
    assert.equal(done.code, 0, done.all);
    results.forEach((name, i) => assert.ok(readFileSync(at(name)).equals(good[i]), `${name}: сборка дала другие байты`));
    assert.deepEqual(Object.keys(snapshot()), names);
  });

  for (const { file, from, to, stale = results, seen } of edits) test(`${script}: правка в ${file} видна --check и доходит до готового файла`, () => {
    keeping([file, ...results], () => {
      const old = readFileSync(at(file), 'utf8');
      const text = old.replaceAll(from, to);
      assert.notEqual(text, old, `в ${file} нет «${from}»`);
      for (const [name, look] of Object.entries(seen)) assert.equal(look(text), false, `${name}: правка видна до сборки`);
      writeFileSync(at(file), text);
      const done = check(script, 1);
      assert.deepEqual(namedIn(done, results), stale, done.all);
      const built = run(script);
      assert.equal(built.code, 0, built.all);
      check(script, 0);
      for (const [name, look] of Object.entries(seen)) assert.equal(look(text), true, `${name}: правки нет в готовом файле`);
    });
  });

  if (results.length > 1) test(`${script}: сбой второй замены даёт 3, --check называет расхождение, повторная сборка его убирает`, () => {
    keeping(results, () => {
      const [first, second] = results;
      const good = results.map(name => readFileSync(at(name)));
      const names = Object.keys(snapshot());
      for (const name of results) writeFileSync(at(name), flipped(name));
      const failed = withFolderInstead(second, () => run(script)); // на место папки файл не переименовать
      assert.equal(failed.code, 3, failed.all);
      assert.match(failed.all, /собрать не удалось/);
      assert.ok(readFileSync(at(first)).equals(good[0]), `${first}: первая замена не прошла, сбой был раньше второй`);
      assert.deepEqual(Object.keys(snapshot()), names, 'после сбоя остались временные файлы');
      const done = check(script, 1);
      assert.deepEqual(namedIn(done, results), [second], done.all);
      const again = run(script);
      assert.equal(again.code, 0, again.all);
      check(script, 0);
      results.forEach((name, i) => assert.ok(readFileSync(at(name)).equals(good[i]), name));
    });
  });

  if (browser) test(`${script}: без браузера --check даёт 3 и называет причину`, () => {
    const done = check(script, 3, { PLAYWRIGHT_BROWSERS_PATH: at('no-browsers') });
    assert.match(done.all, /Executable doesn't exist/);
  });
}

test('значки: без Playwright --check даёт 3 и подсказывает, как его поставить', () => {
  const done = withoutFile(`${MODULES}/playwright`, () => check('_PROJECT/build-site-icons.mjs', 3));
  assert.match(done.all, /нет Playwright в _PROJECT\/\.browser-node.*npm ci/);
});

test('картинка КАПО: без шрифта --check даёт 3, а не сравнивает чужие буквы', () => {
  const done = withoutFile('kapo/assets/fonts/manrope-cyrillic.woff2', () => check('kapo/_build/build-og.py', 3));
  assert.match(done.all, /не загрузились шрифты: .*Manrope/i);
});

test('labdata.js не зависит от окончаний строк, с которыми git выложил исходники', () => {
  const sources = readdirSync(at('reverse/_build/labsrc')).filter(name => name.endsWith('.c')).map(name => `reverse/_build/labsrc/${name}`);
  assert.equal(sources.length, 5);
  for (const eol of ['\n', '\r\n']) {
    for (const name of sources) writeFileSync(at(name), readFileSync(at(name), 'utf8').replace(/\r?\n/g, eol));
    check('reverse/_build/make_labdata.py', 0);
  }
});

test('архив, сжатый другой версией Python, – тот же архив, а лишние байты и подмена заголовка – нет', () => {
  const name = 'seclab/files/course.zip';
  const repack = `import io,sys,zipfile
old=zipfile.ZipFile(sys.argv[1]); out=io.BytesIO()
with zipfile.ZipFile(out,'w') as new:
    for item in old.infolist():
        info=zipfile.ZipInfo(item.filename,item.date_time); info.create_system=item.create_system; info.external_attr=item.external_attr
        info.compress_type=item.compress_type; new.writestr(info,old.read(item),compresslevel=1)
sys.stdout.buffer.write(out.getvalue())`;
  const other = python(repack, [at(name)]);
  assert.notEqual(other.length, readFileSync(at(name)).length, 'архив сжался так же, сравнивать нечего');
  withBytes(name, other, () => check('_PROJECT/build-seclab-bundles.py', 0));
  const header = Buffer.from(other);
  header[10] ^= 1; // время первого файла в его собственном заголовке, оглавление архива прежнее
  const length = Buffer.from(other);
  length[18] ^= 1; // сжатая длина первого файла в его заголовке, в оглавлении она прежняя
  for (const bytes of [Buffer.concat([other, Buffer.from('!')]), Buffer.concat([Buffer.from('!'), other]), header, length]) {
    withBytes(name, bytes, () => assert.deepEqual(namedIn(check('_PROJECT/build-seclab-bundles.py', 1), [name]), [name]));
  }
});

test('битое имя файла внутри архива – архив не совпал, код 1', () => {
  const name = 'seclab/files/student.zip';
  const bytes = readFileSync(at(name));
  bytes[30] ^= 0x80; // первая буква «Бланк практики.txt» перестаёт быть UTF-8
  const done = withBytes(name, bytes, () => check('_PROJECT/build-seclab-bundles.py', 1));
  assert.ok(namedIn(done, [name]).length, done.all);
});

test('любой бит заголовков и оглавления архива: порча – это «не совпал», а не сбой', () => {
  const out = python(`import io,sys,zipfile
sys.path.append(sys.argv[1])
from builder_check import same_archive
buffer=io.BytesIO()
with zipfile.ZipFile(buffer,'w') as new:
    for name in ('Бланк.txt','a.txt'): new.writestr(zipfile.ZipInfo(name),name*20,zipfile.ZIP_DEFLATED)
raw=buffer.getvalue()
assert same_archive(raw,raw)
packed=set()
for item in zipfile.ZipFile(buffer).infolist():
    start=item.header_offset+30+len(item.filename.encode()); packed|=set(range(start,start+item.compress_size))
passed=[]
for bit in range(len(raw)*8):
    bad=bytearray(raw); bad[bit//8]^=1<<bit%8
    if same_archive(bytes(bad),raw) and bit//8 not in packed: passed.append(bit//8)
print(len(raw)*8,passed)`, [at('_PROJECT')]).toString().trim();
  assert.match(out, /^\d{4,} \[\]$/);
});

test('временный файл прерванной сборки не попадает в опись загрузок DAST', () => {
  for (const name of [DAST_ZIP, 'dast/downloads/SHA256SUMS.txt']) {
    writeFileSync(at(`${name}.tmp`), 'обрывок');
    check('dast/_build/build-package.py', 0);
    const done = run('dast/_build/build-package.py');
    assert.equal(done.code, 0, done.all);
    assert.doesNotMatch(readFileSync(at('dast/downloads/SHA256SUMS.txt'), 'utf8'), /\.tmp/);
    check('dast/_build/build-package.py', 0);
  }
});

test('опись secure-sql сверяется с тем архивом, который лежит на диске', () => {
  const manifest = '29-07-2026/_build/materials-zip-manifest.txt';
  const text = readFileSync(at(manifest), 'utf8');
  const wrong = text.replace(/sha256 = [0-9a-f]{64}/, `sha256 = ${'0'.repeat(64)}`);
  assert.notEqual(wrong, text);
  const done = withBytes(manifest, wrong, () => check('29-07-2026/_build/build-materials-zip.py', 1));
  assert.deepEqual(namedIn(done, [manifest, '29-07-2026/materials.zip']), [manifest]);
});

test(`${VERIFY}: ничего не пишет, любой ключ даёт 2`, () => {
  const clean = runWithoutWriting(VERIFY, []);
  assert.equal(clean.code, 0, clean.all);
  assert.match(clean.out, /PACKAGE VERIFY OK/);
  for (const key of ['--check', '--fix']) {
    const done = runWithoutWriting(VERIFY, [key]);
    assert.equal(done.code, 2, done.all);
    assert.ok(done.all.includes(`Незнакомый ключ: ${key}. Допустимые ключи: нет`), done.all);
    assert.ok(!done.out.includes('PACKAGE VERIFY OK'));
  }
});
