// Запись лекции EP01 на 56939-lections: данные о записи целы и согласованы со слайдами, страница
// подключает плеер по хешам содержимого, адреса записи только в данных (не в HTML), сервер знает тип .m4a,
// на странице нет следов подготовки записи. Работу плеера в браузере проверяет qa-56939-audio.mjs (локально).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import vm from 'node:vm';

const base = fileURLToPath(new URL('../56939-lections/', import.meta.url));
const read = name => readFileSync(resolve(base, name), 'utf8');
const html = read('EP01/index.html');
const playerJs = read('EP01/assets/player.js');
const playerCss = read('EP01/assets/player.css');
const dataJs = read('EP01/assets/episode-data.js');
const sandbox = { window: {} };
vm.runInNewContext(dataJs, sandbox, { filename: 'episode-data.js' });
const data = sandbox.window.EP01_DATA;
const MEDIA = /^\.\.\/media\/ep01\/ep01-(full|slide-(\d{2}))-[0-9a-f]{12}\.m4a$/;

test('every slide has its own recording and the whole lecture is their exact sum', () => {
  assert.ok(data && data.audio, 'в данных выпуска нет записи');
  const { full, slides } = data.audio;
  assert.equal(slides.length, data.slides.length);
  assert.equal(slides.length, 29);
  assert.match(full.src, MEDIA);
  assert.equal(MEDIA.exec(full.src)[1], 'full');
  let start = 0;
  slides.forEach((a, i) => {
    assert.equal(a.id, i + 1, `слайд ${i + 1}: номер`);
    const m = MEDIA.exec(a.src);
    assert.ok(m, `слайд ${i + 1}: адрес ${a.src}`);
    assert.equal(Number(m[2]), i + 1, `слайд ${i + 1}: файл другого слайда`);
    assert.ok(a.duration > 10 && a.duration < 600, `слайд ${i + 1}: длительность ${a.duration}`);
    assert.ok(Math.abs(a.start - start) < 0.01, `слайд ${i + 1}: начало ${a.start}, ожидалось ${start.toFixed(3)}`);
    start += a.duration;
  });
  assert.ok(Math.abs(full.duration - start) < 0.05, `целая запись ${full.duration} против суммы ${start}`);
  assert.ok(full.duration > 30 * 60 && full.duration < 70 * 60, `длительность выпуска ${full.duration}`);
  assert.equal(new Set(slides.map(a => a.src)).size, 29, 'у каждого слайда свой файл');
});

test('the page loads the player by content hash and has no static recording links', () => {
  for (const asset of ['assets/player.css', 'assets/player.js', 'assets/episode-data.js', 'assets/presentation.js']) {
    const digest = createHash('sha256').update(read('EP01/' + asset)).digest('hex').slice(0, 12);
    assert.ok(html.includes(`${asset}?v=${digest}"`), `${asset}: нет ссылки с хешем ${digest} (пересобрать build-content.py)`);
  }
  assert.doesNotMatch(html, /\.m4a|\/media\//, 'адреса записи – только в данных выпуска');
  assert.ok(html.indexOf('assets/presentation.js') < html.indexOf('assets/player.js'), 'плеер подключается после презентации');
  assert.doesNotThrow(() => new vm.Script(playerJs, { filename: 'player.js' }));
});

test('the slide lookup follows the recording boundaries', () => {
  const m = /function slideAt\(starts, t\) \{[\s\S]*?\n  \}/.exec(playerJs);
  assert.ok(m, 'в плеере есть функция slideAt');
  const slideAt = new Function(m[0] + '; return slideAt;')();
  const starts = [0, 60.5, 130, 200];
  const cases = [[0, 0], [30, 0], [60.4, 0], [60.5, 1], [129.9, 1], [130, 2], [199.99, 3], [500, 3], [-1, 0]];
  for (const [t, index] of cases) assert.equal(slideAt(starts, t), index, `t=${t}`);
  const real = data.audio.slides.map(a => a.start);
  real.forEach((s, i) => {
    assert.equal(slideAt(real, s + 0.2), i, `начало слайда ${i + 1}`);
    if (i) assert.equal(slideAt(real, s - 0.2), i - 1, `конец слайда ${i}`);
  });
});

test('the hosting serves .m4a as audio', () => {
  assert.match(read('.htaccess'), /^AddType audio\/mp4 \.m4a\r?$/m);
});

test('the listener sees a lecture recording, not how it was prepared', () => {
  const visible = playerJs + playerCss + html + JSON.stringify(data.audio);
  assert.doesNotMatch(visible, /synth|text[- ]to[- ]speech|\bTTS\b|voice ?clon|\bAI\b|artificial|neural|generated voice|model/i);
  assert.doesNotMatch(JSON.stringify(data.audio), /[\u0400-\u04ff]/);
});

test('both colour themes are defined and the choice expires at the next day/night boundary', () => {
  assert.match(html, /<meta name="color-scheme" content="light dark">/);
  const head = html.slice(0, html.indexOf('</head>'));
  assert.match(head, /getHours\(\)/, 'тема по времени суток ставится до отрисовки');
  assert.ok(head.indexOf('data-theme') < head.indexOf('assets/style.css'), 'тема ставится до стилей');
  assert.match(playerCss, /:root\[data-theme="dark"\]\{[^}]*--paper:/);
  const m = /function nextBoundary\(now\) \{[\s\S]*?\n  \}/.exec(playerJs);
  assert.ok(m, 'в плеере есть nextBoundary');
  const nextBoundary = new Function(m[0] + '; return nextBoundary;')();
  const at = (h, min = 0) => new Date(2030, 0, 10, h, min);
  assert.equal(nextBoundary(at(6, 59)), at(7).getTime());
  assert.equal(nextBoundary(at(7)), at(20).getTime());
  assert.equal(nextBoundary(at(19, 59)), at(20).getTime());
  assert.equal(nextBoundary(at(20)), new Date(2030, 0, 11, 7).getTime());
  assert.equal(nextBoundary(at(23, 30)), new Date(2030, 0, 11, 7).getTime());
});

test('the release lists the new player files', () => {
  const lectures = JSON.parse(readFileSync(fileURLToPath(new URL('./lectures.json', import.meta.url)), 'utf8'));
  const entries = [].concat(...Object.values(lectures).filter(Array.isArray));
  const site = entries.find(e => e && e.domain === '56939-lections');
  assert.ok(site, 'нет записи 56939-lections в lectures.json');
  for (const f of ['EP01/assets/player.js', 'EP01/assets/player.css']) assert.ok(site.publicFiles.includes(f), `${f} нет в publicFiles`);
});

test('build-content.py rejects inconsistent recording data and rebuilds the same page from valid data', async () => {
  const { mkdtempSync, cpSync, rmSync, writeFileSync } = await import('node:fs');
  const { spawnSync } = await import('node:child_process');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const original = JSON.parse(read('EP01/audio-timing.json'));
  const run = (mutate, optimize = false) => {
    const dir = mkdtempSync(join(tmpdir(), 'ep01-build-'));
    try {
      cpSync(resolve(base, 'EP01'), dir, { recursive: true });
      rmSync(join(dir, 'assets', 'episode-data.js'));   // результат строится заново, а не берётся из прежней сборки
      if (mutate) {  // без правки – файл как есть: числа вида 65.0 должны дойти до сборщика без изменений
        const timing = JSON.parse(JSON.stringify(original));
        mutate(timing);
        writeFileSync(join(dir, 'audio-timing.json'), JSON.stringify(timing));
      }
      const r = spawnSync('python', [...(optimize ? ['-O'] : []), '-X', 'utf8', join(dir, 'build-content.py')], { encoding: 'utf8', windowsHide: true });
      return { status: r.status, err: (r.stderr || '') + String(r.error || ''), data: r.status === 0 ? readFileSync(join(dir, 'assets', 'episode-data.js'), 'utf8') : '' };
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  const good = run(null);
  assert.equal(good.status, 0, good.err);
  assert.equal(good.data.replace(/\r\n/g, '\n'), dataJs.replace(/\r\n/g, '\n'), 'сборка из тех же данных даёт тот же episode-data.js');
  const bad = [
    ['файл другого слайда', t => { t.slides[4].src = t.slides[5].src; }, /Unexpected slide recording path/],
    ['чужой каталог', t => { t.full.src = '../media/other/ep01-full-0123456789ab.m4a'; }, /Unexpected recording path/],
    ['слайд вместо целой записи', t => { t.full.src = t.slides[0].src; }, /Unexpected recording path/],
    ['разрыв между слайдами', t => { t.slides[7].start += 1; }, /must follow the previous slide/],
    ['целая запись не равна сумме', t => { t.full.duration += 2; }, /equal the sum/],
    ['пропущен слайд', t => { t.slides.splice(10, 1); }, /cover every slide/],
    ['длительность на границе 900 с', t => { const d = 900 - t.slides[2].duration; t.slides[2].duration = 900; for (const s of t.slides.slice(3)) s.start += d; t.full.duration += d; }, /implausible recording length/],
    ['нулевая длительность', t => { const d = t.slides[2].duration; t.slides[2].duration = 0; for (const s of t.slides.slice(3)) s.start -= d; t.full.duration -= d; }, /implausible recording length/],
  ];
  for (const [name, mutate, message] of bad) {
    const r = run(mutate);
    assert.notEqual(r.status, 0, `${name}: сборка должна остановиться`);
    assert.match(r.err, message, `${name}: понятная причина`);
  }
  const optimized = run(bad.find(b => b[0] === 'файл другого слайда')[1], true);
  assert.notEqual(optimized.status, 0, 'проверки работают и под python -O');
  assert.match(optimized.err, /ValueError: Unexpected slide recording path/);
  // Новые допустимые имена доходят до страницы, старых в результате нет.
  const renamed = run(t => {
    t.full.src = '../media/ep01/ep01-full-0123456789ab.m4a';
    t.slides[6].src = '../media/ep01/ep01-slide-07-ba9876543210.m4a';
  });
  assert.equal(renamed.status, 0, renamed.err);
  assert.ok(renamed.data.includes('"../media/ep01/ep01-full-0123456789ab.m4a"') && renamed.data.includes('"../media/ep01/ep01-slide-07-ba9876543210.m4a"'), 'новые адреса в episode-data.js');
  assert.ok(!renamed.data.includes(original.full.src) && !renamed.data.includes(original.slides[6].src), 'старых адресов в результате нет');
});

test('upload-audio.sh refuses an incomplete or inconsistent manifest before contacting the hosting', async t => {
  const { mkdtempSync, cpSync, rmSync, writeFileSync, existsSync, mkdirSync } = await import('node:fs');
  const { spawnSync } = await import('node:child_process');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  // Git Bash: на Windows в PATH может стоять bash из WSL, он здесь не подходит.
  const gitBash = 'C:\\Program Files\\Git\\bin\\bash.exe';
  const bash = process.platform === 'win32' ? gitBash : 'bash';
  if (process.platform === 'win32' && !existsSync(gitBash)) { t.skip('нет Git Bash'); return; }
  const original = JSON.parse(read('EP01/audio-timing.json'));
  const run = (mutate, makeFiles) => {
    const dir = mkdtempSync(join(tmpdir(), 'ep01-upload-'));
    try {
      cpSync(resolve(base, 'EP01', 'upload-audio.sh'), join(dir, 'upload-audio.sh'));
      const timing = JSON.parse(JSON.stringify(original));
      mutate(timing);
      writeFileSync(join(dir, 'audio-timing.json'), JSON.stringify(timing, null, 1));
      const media = join(dir, 'media'); mkdirSync(media);
      if (makeFiles) for (const a of [timing.full, ...timing.slides]) writeFileSync(join(media, a.src.split('/').pop()), 'x');
      // ssh и scp подменены: любое обращение к хостингу оставляет след и завершается ошибкой
      const bin = join(dir, 'bin'); mkdirSync(bin);
      for (const name of ['ssh', 'scp']) writeFileSync(join(bin, name), `#!/bin/bash\necho called >> "${join(dir, 'remote.log').replace(/\\/g, '/')}"\nexit 9\n`, { mode: 0o755 });
      const script = `export PATH="$(cygpath -u '${bin}' 2>/dev/null || echo '${bin}'):$PATH"; bash "$0" "$1"`;
      const r = spawnSync(bash, ['-c', script, join(dir, 'upload-audio.sh'), media], { encoding: 'utf8', windowsHide: true });
      return { status: r.status, out: (r.stdout || '') + (r.stderr || ''), remote: existsSync(join(dir, 'remote.log')) };
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  const cases = [
    ['повтор слайда', t => { t.slides[6].src = t.slides[5].src; }, /не полный набор/, 2],
    ['нет целой записи', t => { t.full.src = t.slides[0].src; }, /не полный набор/, 2],
    ['лишняя запись', t => { t.slides.push({ ...t.slides[0] }); }, /ожидалось 30/, 2],
    ['недопустимое имя', t => { t.slides[3].src = '../media/ep01/ep01-slide-04-zzzzzzzzzzzz.m4a'; }, /недопустимое имя/, 2],
  ];
  for (const [name, mutate, message, code] of cases) {
    const r = run(mutate, false);
    assert.equal(r.status, code, `${name}: код выхода (${r.out.trim()})`);
    assert.match(r.out, message, name);
    assert.equal(r.remote, false, `${name}: до хостинга дело не дошло`);
  }
  const mismatch = run(() => {}, true);   // файлы есть, но содержимое не совпадает с хешем в имени
  assert.equal(mismatch.status, 3, mismatch.out);
  assert.match(mismatch.out, /не совпадает с хешем/);
  assert.equal(mismatch.remote, false);
});

test('upload-audio.sh uploads missing files, skips matching ones and never publishes a corrupted copy', async t => {
  const { mkdtempSync, cpSync, rmSync, writeFileSync, existsSync, mkdirSync, readdirSync, readFileSync: rd } = await import('node:fs');
  const { spawnSync } = await import('node:child_process');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const gitBash = 'C:\\Program Files\\Git\\bin\\bash.exe';
  const bash = process.platform === 'win32' ? gitBash : 'bash';
  if (process.platform === 'win32' && !existsSync(gitBash)) { t.skip('нет Git Bash'); return; }
  const dir = mkdtempSync(join(tmpdir(), 'ep01-upload-ok-'));
  try {
    cpSync(resolve(base, 'EP01', 'upload-audio.sh'), join(dir, 'upload-audio.sh'));
    // 30 небольших файлов, имена – по хешу содержимого, как у настоящих записей
    const media = join(dir, 'media'); mkdirSync(media);
    const name = (kind, body) => `ep01-${kind}-${createHash('sha256').update(body).digest('hex').slice(0, 12)}.m4a`;
    const timing = { full: {}, slides: [] };
    const fullBody = 'full recording';
    timing.full.src = '../media/ep01/' + name('full', fullBody); writeFileSync(join(media, timing.full.src.split('/').pop()), fullBody);
    for (let i = 1; i <= 29; i++) {
      const body = 'slide ' + i, n = name('slide-' + String(i).padStart(2, '0'), body);
      timing.slides.push({ id: i, src: '../media/ep01/' + n }); writeFileSync(join(media, n), body);
    }
    writeFileSync(join(dir, 'audio-timing.json'), JSON.stringify(timing, null, 1));
    // «Хостинг» – папка home: ssh выполняет команду в ней, scp копирует туда; CORRUPT портит копию
    const home = join(dir, 'home'); mkdirSync(home);
    const bin = join(dir, 'bin'); mkdirSync(bin);
    writeFileSync(join(bin, 'ssh'), '#!/bin/bash\nwhile [ "${1:0:1}" = "-" ]; do shift 2; done\nshift\n[ -n "$FAIL_LIST" ] && [[ "$*" == *nullglob* ]] && exit 5\nHOME="$FAKE_HOME" bash -c "cd ~ && $*"\n', { mode: 0o755 });
    writeFileSync(join(dir, 'scp.log'), '');
    writeFileSync(join(bin, 'scp'), '#!/bin/bash\necho "$@" >> "$FAKE_HOME/../scp.log"\n[ "$1" = "-q" ] && shift\ndst="$FAKE_HOME/${2#*:}"\ncp "$1" "$dst"\n[ -n "$CORRUPT" ] && case "$dst" in *"$CORRUPT"*) echo x >> "$dst";; esac\nexit 0\n', { mode: 0o755 });
    const run = (corrupt = '', failList = '') => {
      const script = `export FAKE_HOME="$(cygpath -u '${home}' 2>/dev/null || echo '${home}')" CORRUPT='${corrupt}' FAIL_LIST='${failList}'; export PATH="$(cygpath -u '${bin}' 2>/dev/null || echo '${bin}'):$PATH"; bash "$0" "$1"`;
      const r = spawnSync(bash, ['-c', script, join(dir, 'upload-audio.sh'), media], { encoding: 'utf8', windowsHide: true });
      return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
    };
    const remote = join(home, '56939-lections.pikov.expert', 'www', 'media', 'ep01');
    // 0) список хешей на хостинге не прочитан – остановка до передачи файлов
    const noList = run('', '1');
    assert.equal(noList.status, 3, noList.out);
    assert.match(noList.out, /не удалось прочитать хеши/);
    assert.equal(rd(join(dir, 'scp.log'), 'utf8'), '', 'файлы не передавались');
    // 1) испорченная при передаче копия не публикуется под своим именем
    const victim = timing.slides[4].src.split('/').pop();
    const bad = run(victim);
    assert.equal(bad.status, 3, bad.out);
    assert.match(bad.out, new RegExp('ошибка проверки ' + victim.replace(/\./g, '\\.')));
    assert.ok(!existsSync(join(remote, victim)), 'испорченный файл не опубликован');
    const before = readdirSync(remote).filter(f => f.endsWith('.m4a')).length;
    assert.ok(before > 0 && before < 30, `до сбоя загружена часть файлов (${before})`);
    // 2) чистый прогон загружает недостающее, уже загруженное пропускает
    const ok1 = run();
    assert.equal(ok1.status, 0, ok1.out);
    assert.match(ok1.out, /UPLOAD-AUDIO-DONE/);
    const published = readdirSync(remote).filter(f => f.endsWith('.m4a')).sort();
    assert.deepEqual(published, [timing.full, ...timing.slides].map(a => a.src.split('/').pop()).sort());
    for (const f of published) assert.equal(rd(join(remote, f), 'utf8'), rd(join(media, f), 'utf8'), f);
    assert.equal((ok1.out.match(/^грузим /gm) || []).length, 30 - before, 'загружены только недостающие');
    assert.equal((ok1.out.match(/^есть /gm) || []).length, before, 'уже загруженные пропущены');
    const ok2 = run();
    assert.equal(ok2.status, 0, ok2.out);
    assert.equal((ok2.out.match(/^есть /gm) || []).length, 30, 'повторный запуск ничего не грузит');
    // файл на хостинге повреждён под тем же именем – заменяется только он
    const damaged = published[7];
    writeFileSync(join(remote, damaged), 'damaged');
    const ok3 = run();
    assert.equal(ok3.status, 0, ok3.out);
    assert.deepEqual(ok3.out.match(/^грузим \S+/gm), ['грузим ' + damaged]);
    assert.equal((ok3.out.match(/^есть /gm) || []).length, 29);
    assert.equal(rd(join(remote, damaged), 'utf8'), rd(join(media, damaged), 'utf8'), 'исходные байты восстановлены');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
