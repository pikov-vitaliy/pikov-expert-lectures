import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { catalogueLinkProblem } from './catalogue-link.mjs';
import { readPages } from './root-page.mjs';

const base = fileURLToPath(new URL('../', import.meta.url));
const read = name => readFileSync(resolve(base, name), 'utf8');
const folder = 'mossecos-lessons';
const url = 'https://' + folder + '.pikov.expert/';
const release = JSON.parse(read('_PROJECT/lectures.json'));
const entry = release.lectures.find(x => x.domain === folder);

test('MosSecOS is visible in both catalogues and in the map', () => {
  assert.ok(entry && !entry.catalogueHidden);
  assert.equal(entry.url, url);
  assert.equal(entry.folder, folder);
  for (const name of ['index.html','ru/index.html','course-map.html','ru/course-map.html','new/index.html','new/ru/index.html']) {
    const src = read(name);
    assert.ok(src.includes(url), name);
    assert.match(src, /MosSecOS/);
  }
  // причина: каталог теперь в реестре, поэтому запись считается там, а карточка – на каждой странице.
  assert.equal(release.lectures.filter(x => x.url === url).length, 1, 'записей с этим адресом в реестре должно быть одна');
  assert.ok(entry.card, 'карточка в реестре');
  for (const page of readPages()) assert.equal(page.cards().filter(card => card.url === url).length, 1, page.file + ': карточка курса должна быть одна');
});

test('MosSecOS has install notes, two decks, a browser lab and a teacher route', () => {
  const files = new Set(entry?.publicFiles || []);
  for (const name of ['index.html','lecture-1.html','lecture-2.html','practice.html','guide.html','stand.html','campus.html','reference.html','teachers.html','robots.txt','sitemap.xml','.htaccess']) {
    assert.ok(files.has(name), name);
    const page = read(folder + '/' + name);
    if (!name.endsWith('.html')) continue;
    assert.equal((page.match(/<h1(?: |>|\n)/g)||[]).length,1,name);
    assert.ok(page.includes(url + (name === 'index.html' ? '' : name)), name);
    assert.doesNotMatch(page,/17[.]12|17\s+декабря|mossecos[.]test|192[.]168[.]|file:\/\/|[DV]:\\/i);
    assert.equal(catalogueLinkProblem(page),'',name);
    assert.match(page,/webvisor\s*:\s*false/);
  }
  for(const name of files){
    assert.ok(!/(?:^|\/)_(?:build|src)\/|(?:^|\/)media\/|\.iso$|\.mp4$|\.rpm$/i.test(name),name);
    assert.ok(existsSync(resolve(base,folder,name)),name);
  }
  const cover = read(folder + '/index.html');
  for(const t of ['09:30','11:00','11:10','12:40','13:30','15:00','15:10','16:40','16:50','18:20']) assert.ok(cover.includes(t),t);
  for(const id of [1,2]){
    const lecture=read(folder+'/lecture-'+id+'.html');
    assert.ok((lecture.match(/id="slide-\d+"/g)||[]).length >= 100);
    assert.match(lecture,/SAST/);
    assert.match(lecture,/SCA/);
  }
  assert.match(read(folder+'/lecture-2.html'),/DAST/);
  assert.match(read(folder+'/lecture-2.html'),/фаззинг/i);
});

test('Versioned media references exactly match the two lecture files and the offline kit', () => {
  const media=JSON.parse(read(folder+'/_src/media.json'));
  const kit=JSON.parse(read(folder+'/_src/kit.json'));
  for(const name of ['index','lecture-1','lecture-2']){
    const blob=name==='index'?kit:media[name];
    const path=name==='index'?kit.name:blob.url.replace(/^media\//,'');
    const hash=blob.sha256||blob.hash;
    assert.match(hash,/^[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(blob.bytes)&&blob.bytes>1000000);
    const kind=name==='index'?'kit':'0'+name.split('-')[1];
    assert.equal(path,'mossecos-'+kind+'-'+hash.slice(0,12)+(name==='index'?'.zip':'.mp4'));
    const page=read(folder+'/'+name+'.html');
    const links=[...page.matchAll(/data-media="([^"]*)" data-sha256="([^"]*)"/g)];
    assert.equal(links.length,2);
    if(name==='index')assert.match(page,/<div class="hero">[^]*?download>[^]*?Скачать материалы<\/a>[^]*?<div class="now"/);
    for(const entry of links)assert.deepEqual(entry.slice(1),[path,hash]);
    assert.ok(page.includes(url+'media/'+path),name+' plain URL');
    if(blob.subtitles)assert.ok(entry.publicFiles.includes(blob.subtitles));
  }
});

test('The three worked examples provide their own movie, captions and presenter notes',()=>{
  const videos=JSON.parse(read(folder+'/_src/practicals.json'));
  const page=read(folder+'/practice.html');
  for(const n of [1,2,3]){
    const movie=videos['practical-'+n];
    const file='mossecos-practice-'+n+'-'+movie.sha256.slice(0,12)+'.mp4';
    assert.equal(movie.url,'media/'+file);
    assert.equal(page.split('data-media="'+file+'" data-sha256="'+movie.sha256+'"').length,3);
    assert.ok(entry.publicFiles.includes(movie.subtitles));
    assert.equal(movie.slides.length,movie.phrases.length);
    assert.ok(page.includes('id="video-'+n+'"'));
  }
  assert.equal(page.split('class="project-open"').length,4);
  const first=read(folder+'/lecture-1.html');
  const programme=JSON.parse(read(folder+'/_src/programme.json'));
  const solo=JSON.parse(read(folder+'/_src/media.json'))['lecture-1'];
  const choices=[...first.matchAll(/<a [^>]*data-play="([^"]+)"[^>]*>/g)];
  assert.deepEqual(choices.map(m=>m[1]),['day','talks','solo']);
  for(const [tag,mode] of choices){
    const movie=mode==='solo'?solo:programme[mode];
    const count={day:5,talks:2,solo:1}[mode];
    const query=mode==='day'?'':'?play='+mode;
    assert.ok(tag.includes('href="lecture-1.html'+query+'#movie"'),mode);
    assert.ok(tag.includes('data-count="'+count+'"'),mode);
    assert.ok(tag.includes('data-file="'+movie.url.split('/').pop()+'"'),mode);
    assert.ok(tag.includes('data-digest="'+movie.sha256+'"'),mode);
    assert.ok(tag.includes('data-bytes="'+movie.bytes+'"'),mode);
    assert.ok(tag.includes('data-sub="'+movie.subtitles+'?v='),mode);
    assert.ok(entry.publicFiles.includes(movie.subtitles),mode);
  }
  assert.match(read(folder+'/stand.html'), /Показать 6 экранов/);
});

test('Campus links to the exact image and sources and embeds the offline index',()=>{
  const d=JSON.parse(read(folder+'/_src/downloads.json'));
  const page=read(folder+'/campus.html');
  assert.equal(d.upstream.reduce((n,f)=>n+f.count,0),614);
  const links=[d.iso,d.project,d.sums,d.catalog,...d.upstream];
  for(const item of links){
    assert.match(item.hash,/^[a-f0-9]{64}$/);
    assert.ok(item.name.includes('-'+item.hash.slice(0,12)+'.'));
    assert.equal(page.split('data-media="'+item.name+'" data-sha256="'+item.hash+'"').length,2);
  }
  assert.equal(page.split('data-media=').length,links.length+1);
  assert.equal(new Set(d.rows.map(row=>row[0])).size,981);
  assert.equal(d.rows.filter(row=>row[4]===0).length,11);
  const table=JSON.parse(page.match(/id="source-table">([^<]+)<\/script>/)[1]);
  assert.deepEqual(table.rows,d.rows);
  for(const [, , , ,id] of table.rows)assert.ok(page.includes('id="src-'+id+'"'));
  const kernel=table.rows.find(row=>row[0]==='kernel-default');
  assert.match(kernel[3],/kernel-default-.*\.nosrc\.rpm$/);
  assert.match(kernel[5],/kernel-source-.*\.src\.rpm$/);
  assert.ok(page.includes('sha256sum '+d.iso.name));
});

test('Students can start with the Git question, review their progress and keep one report', () => {
  const guide=read(folder+'/guide.html');
  for(const name of ['index','practice','teachers']){
    assert.ok(read(folder+'/'+name+'.html').includes('href="guide.html"'),name);
  }
  for(const id of ['warm','work1','work2','work3','grade','report']){
    assert.ok(guide.includes('href="practice.html#'+id+'"'),id);
  }
  const lab=read(folder+'/practice.html');
  assert.match(lab, /href="#warm"[^>]*>Начать с первого вопроса/);
  assert.match(lab, /id="quiz-in"/);
  assert.match(lab, /id="revisit"/);
  assert.match(lab, /href="teachers.html#self-check"/);
  assert.match(read(folder+'/teachers.html'), /<section [^>]*id="self-check">[^]*?<details><summary>Проверить ответы/);
  assert.equal((lab.match(/<textarea /g)||[]).length,12);
  assert.equal((lab.match(/data-check>/g)||[]).length,17);
  const kit=JSON.parse(read(folder+'/_src/kit.json'));
  assert.ok(guide.includes('data-media="'+kit.name+'" data-sha256="'+kit.hash+'"'));
  assert.ok(entry.publicFiles.includes('assets/guide.css'));
  assert.ok(read(folder+'/sitemap.xml').includes(url+'guide.html'));
});

// Скрипт темы стоит в head каждой страницы. Он выполняется здесь с подменёнными часами и памятью браузера.
function themeAt(script, hour, stored = null, minutes = 0) {
  const now = new Date(2026, 5, 10, hour, minutes).getTime();
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
  const memory = new Map(stored ? [['ms-lesson-theme', JSON.stringify(stored)]] : []);
  const root = { dataset: {}, classList: { add() {} } }, window = {};
  vm.runInNewContext(script, { window, Date: Clock, JSON, document: { documentElement: root }, localStorage: {
    getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) } });
  return { mode: root.dataset.mode, root, theme: window.msTheme, memory, now };
}

test('MosSecOS theme follows the clock and keeps a manual choice until 07:00 or 20:00', () => {
  const names = entry.publicFiles.filter(x => /^[^/]+\.html$/.test(x));
  assert.ok(names.length >= 9);
  const scripts = names.map(n => {
    const head = read(folder + '/' + n).split('</head>')[0];
    const found = [...head.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(x => x.includes('msTheme'));
    assert.equal(found.length, 1, n);
    assert.ok(head.indexOf('msTheme') < head.indexOf('assets/site.css'), n + ': тема ставится до стилей');
    return found[0];
  });
  assert.equal(new Set(scripts).size, 1);
  const s = scripts[0];
  for (const [h, want] of [[0,'dark'],[6,'dark'],[7,'light'],[12,'light'],[19,'light'],[20,'dark'],[23,'dark']]) assert.equal(themeAt(s, h).mode, want, String(h));
  const day = themeAt(s, 12); day.theme.flip();
  assert.equal(day.root.dataset.mode, 'dark');
  const kept = JSON.parse(day.memory.get('ms-lesson-theme'));
  assert.equal(new Date(kept.u).getHours(), 20);
  assert.equal(themeAt(s, 19, kept, 59).mode, 'dark');
  assert.equal(themeAt(s, 12, { t: 'dark', u: day.now - 1 }).mode, 'light', 'просроченный выбор не действует');
  const night = themeAt(s, 23); night.theme.flip();
  const next = new Date(JSON.parse(night.memory.get('ms-lesson-theme')).u);
  assert.deepEqual([next.getDate(), next.getHours()], [11, 7]);
});

test('MosSecOS jump buttons name the slide for a screen reader', () => {
  for (const n of ['lecture-1.html', 'lecture-2.html']) {
    const jumps = read(folder + '/' + n).match(/<button[^>]*\sdata-at="[^"]*"[^>]*>/g) || [];
    assert.ok(jumps.length > 10, n);
    for (const b of jumps) assert.match(b, /aria-label="Смотреть видео с \d+:\d\d(?::\d\d)?, слайд \d+"/, b);
  }
});
