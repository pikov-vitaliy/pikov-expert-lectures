// Страница видео лекций reverse/materials/video.html: встроенный плеер совпадает с исходником,
// данные о лекциях целы, у видео нет штатной панели браузера. Работу плеера в двух окнах проверяет
// qa-reverse-video.mjs (локально: ему нужны ffmpeg и Google Chrome).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { catalogueLinkProblem } from './catalogue-link.mjs';

const base = fileURLToPath(new URL('../', import.meta.url));
const read = name => readFileSync(resolve(base, name), 'utf8').replace(/\r\n/g, '\n');
const page = read('reverse/materials/video.html');
const js = read('reverse/_build/video-player.js');
const css = read('reverse/_build/video-player.css');
const block = (re, what) => {
  const m = re.exec(page);
  assert.ok(m, 'в странице нет блока: ' + what);
  return m[1];
};

test('the page embeds the player sources byte for byte', () => {
  assert.equal(block(/<script id="vjs">([\s\S]*?)<\/script>/, 'vjs'), js);
  assert.equal(block(/<style id="vcss">([\s\S]*?)<\/style>/, 'vcss'), css);
  assert.doesNotThrow(() => new vm.Script(js, { filename: 'video-player.js' }));
  assert.doesNotMatch(js + css, /<\/(?:script|style)/i);
});

test('the build stamp binds the player and the lecture data', () => {
  const raw = block(/<script type="application\/json" id="vdata">([\s\S]*?)<\/script>/, 'vdata');
  const m = /^\{"build":"([0-9a-f]{12})","lectures":([\s\S]*)\}$/.exec(raw);
  assert.ok(m, 'vdata начинается с метки сборки');
  assert.equal(m[1], createHash('sha256').update(js + css + m[2], 'utf8').digest('hex').slice(0, 12));
  assert.ok(js.includes('D.build'), 'плеер читает метку сборки');
});

test('two lectures with ordered slides, speech and versioned media', () => {
  const data = JSON.parse(block(/<script type="application\/json" id="vdata">([\s\S]*?)<\/script>/, 'vdata'));
  assert.deepEqual(data.lectures.map(l => l.id), [1, 2]);
  assert.deepEqual(data.lectures[0].slides.map(s => s.n), Array.from({ length: 23 }, (_, i) => i + 1));
  assert.deepEqual(data.lectures[1].slides.map(s => s.n), Array.from({ length: 22 }, (_, i) => i + 24));
  for (const l of data.lectures) {
    assert.match(l.url, new RegExp('^\\.\\./media/reverse-lecture-' + l.id + '-[0-9a-f]{12}\\.mp4$'));
    assert.ok(l.dur > 3600 && l.dur < 7200, 'длительность лекции ' + l.id);
    assert.ok(l.slides[0].t < 5, 'первый слайд начинается с начала видео');
    l.slides.forEach((s, i) => {
      assert.ok(i === 0 || s.t > l.slides[i - 1].t, `слайд ${s.n} идёт после предыдущего`);
      assert.ok(s.t < l.dur, `слайд ${s.n} начинается до конца видео`);
      assert.ok(s.title && s.say.length > 0 && s.say.every(p => typeof p === 'string' && p.trim()), `у слайда ${s.n} есть заголовок и текст`);
    });
  }
});

test('time labels cover seconds, minutes and hours', () => {
  const m = /function tc\(s\) \{[\s\S]*?\n  \}/.exec(js);
  assert.ok(m, 'в плеере есть функция tc');
  const tc = new Function(m[0] + '; return tc;')();
  const cases = [[0, '0:00'], [59.99, '0:59'], [61, '1:01'], [3599.4, '59:59'], [3600, '1:00:00'], [5401.44, '1:30:01'], [5450.64, '1:30:50'], [10852.08, '3:00:52'], [-3, '0:00']];
  for (const [sec, label] of cases) assert.equal(tc(sec), label, String(sec));
  // Длительности на кнопках выбора ставит сборщик страницы. Эталон считается здесь же, отдельно от плеера и сборщика.
  const clock = sec => {
    const whole = Math.trunc(sec), parts = [Math.trunc(whole / 3600), Math.trunc(whole / 60) % 60, whole % 60];
    const [h, m, x] = parts.map(n => String(n).padStart(2, '0'));
    return parts[0] ? `${parts[0]}:${m}:${x}` : `${parts[1]}:${x}`;
  };
  const data = JSON.parse(block(/<script type="application\/json" id="vdata">([\s\S]*?)<\/script>/, 'vdata'));
  for (const l of data.lectures) {
    assert.ok(page.includes(`<b>Лекция ${l.id}</b><span>${clock(l.dur)} · `), 'длительность лекции ' + l.id);
    assert.equal(tc(l.dur), clock(l.dur), 'плеер и эталон дают одну подпись для лекции ' + l.id);
  }
  const both = data.lectures[0].dur + data.lectures[1].dur;
  assert.ok(page.includes(`<b>Обе лекции подряд</b><span>${clock(both)} · `), 'общая длительность');
  assert.equal(tc(both), clock(both));
});

test('one set of controls: no native video panel, no second player for the console', () => {
  assert.doesNotMatch(page, /<video\b[^>]*\bcontrols\b/i);
  assert.doesNotMatch(js, /\.controls\s*=\s*true|setAttribute\(\s*['"]controls/);
  assert.equal((page.match(/<video\b/g) || []).length, 2, 'одно видео для страницы и одно для окна показа');
  for (const id of ['player', 'ctl', 'tag', 'goto', 'frame', 'v', 'mirror', 'seek', 'prev', 'pp', 'next-b', 'tm', 'mute', 'vol', 'fs', 'tofront', 'pop', 'status', 'pophelp', 'sv', 'sbegin', 'snote']) {
    assert.equal(page.split('id="' + id + '"').length, 2, 'элемент ' + id);
  }
  assert.match(page, /<canvas id="mirror"/);
  // Окна связаны прямой ссылкой; обмен сообщениями допустим только для правила «звук из одного места».
  assert.deepEqual([...js.matchAll(/new BroadcastChannel\('([^']+)'\)/g)].map(m => m[1]), ['reverse-video-solo']);
});

test('the page keeps the site invariants and carries no preparation traces', () => {
  assert.equal((page.match(/<h1(?: |>)/g) || []).length, 1);
  assert.match(page, /<link rel="canonical" href="https:\/\/reverse\.pikov\.expert\/materials\/video\.html">/);
  assert.equal(catalogueLinkProblem(page), '');
  assert.match(page, /webvisor\s*:\s*false/);
  assert.doesNotMatch(page + js + css, /[A-Z]:[\\/](?:tmp|Users|pikov)|file:\/\/|\u2014/);
  assert.doesNotMatch(js + css, /\b20\d\d-\d\d-\d\d\b|\b\d{1,2}\.\d{2}\.20\d\d\b/);
  const entry = JSON.parse(read('_PROJECT/lectures.json')).lectures.find(x => x.domain === 'reverse');
  assert.ok(entry.publicFiles.includes('materials/video.html'));
  assert.ok(!entry.publicFiles.some(f => /_build\//.test(f)), 'исходники плеера не входят в выпуск');
});
