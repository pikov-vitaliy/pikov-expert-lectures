// Ключи шести сборщиков и проверки secure-sql: --check только сравнивает, незнакомый ключ ничего не запускает.
// Работает в копии нужных папок во временном каталоге. Нужны Python с lxml и Playwright и Playwright из _PROJECT/.browser-node.
// Запуск: node --test _PROJECT/test-builders-arguments.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MODULES = '_PROJECT/.browser-node/node_modules';
// results – всё, что сборщик пишет; source – файл, без которого собрать нельзя; browser – рисует в Chromium.
const BUILDERS = [
  { script: '_PROJECT/build-seclab-bundles.py', source: 'seclab/materials/notes.html', results: ['seclab/files/student.zip', 'seclab/files/course.zip'] },
  { script: '_PROJECT/build-site-icons.mjs', source: 'favicon.svg', results: ['favicon.ico', 'apple-touch-icon.png'], browser: true },
  { script: 'dast/_build/build-package.py', source: 'dast/_build/student-source-manifest.json', results: ['dast/downloads/my-first-python-project-v02.zip', 'dast/downloads/SHA256SUMS.txt'] },
  { script: 'kapo/_build/build-og.py', source: 'kapo/_build/home-data.json', results: ['kapo/assets/og.png'], browser: true },
  { script: 'reverse/_build/make_labdata.py', source: 'reverse/_build/labsrc/echo.c', results: ['reverse/assets/labdata.js'] },
  { script: '29-07-2026/_build/build-materials-zip.py', source: '29-07-2026/code/seed.sql', results: ['29-07-2026/materials.zip', '29-07-2026/_build/materials-zip-manifest.txt'] },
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

function withBytes(name, bytes, action) {
  const original = readFileSync(at(name));
  writeFileSync(at(name), bytes);
  try {
    return action();
  } finally {
    writeFileSync(at(name), original);
  }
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

for (const { script, source, results, browser } of BUILDERS) {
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
  const done = spawnSync('python', ['-X', 'utf8', '-c', repack, at(name)], { windowsHide: true, maxBuffer: 1 << 28 });
  assert.equal(done.status, 0, String(done.stderr));
  const other = done.stdout;
  assert.notEqual(other.length, readFileSync(at(name)).length, 'архив сжался так же, сравнивать нечего');
  withBytes(name, other, () => check('_PROJECT/build-seclab-bundles.py', 0));
  const header = Buffer.from(other);
  header[10] ^= 1; // время первого файла в его собственном заголовке, оглавление архива прежнее
  for (const bytes of [Buffer.concat([other, Buffer.from('!')]), Buffer.concat([Buffer.from('!'), other]), header]) {
    withBytes(name, bytes, () => assert.deepEqual(namedIn(check('_PROJECT/build-seclab-bundles.py', 1), [name]), [name]));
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
