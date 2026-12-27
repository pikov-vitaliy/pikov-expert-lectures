import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {MATERIAL_KINDS, readCatalogue} from './new-site-catalogue.mjs';
import {elementsBy, readPages, siteRoot as root, textOf, typography} from './root-page.mjs';
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const catalogue=readCatalogue(root),registry=JSON.parse(read('_PROJECT/lectures.json'));
const pages=readPages();
const byUrl=new Map(catalogue.lectures.map(x=>[x.url,x]));
test('every independently published section is represented and aliases stay out of the catalogue',()=>{
 const cards=new Set(catalogue.lectures.map(x=>x.url));
 assert.equal(cards.size,catalogue.lectures.length);
 // запись с catalogueHidden опубликована (домен, карта курсов), но временно не показана на главной
 const listed=registry.lectures.filter(x=>!x.catalogueHidden);
 assert.deepEqual([...cards].sort(),listed.map(x=>x.url).sort());
 for(const entry of registry.additionalSites){assert.ok(entry.redirectTo,'Unlisted site: '+entry.domain);assert.ok(cards.has(entry.redirectTo));assert.ok(!cards.has(entry.url));}
 assert.equal(registry.summary.cards,cards.size);
 assert.equal(registry.summary.thirdLevelDomains,new Set(registry.lectures.map(x=>new URL(x.url).hostname)).size);
 assert.equal(registry.summary.publishedThirdLevelDomains,new Set([...registry.lectures,...registry.additionalSites].map(x=>x.domain)).size);
});

test('both pages carry a card for every catalogue entry and nothing else',t=>{
 // причина: каталог и реестр теперь одно и то же, поэтому с реестром сверяется готовая страница.
 const listed=registry.lectures.filter(x=>!x.catalogueHidden),hidden=registry.lectures.filter(x=>x.catalogueHidden);
 assert.ok(listed.length>50,'реестр короче ожидаемого: '+listed.length);
 for(const page of pages){
  const urls=page.cards().map(card=>card.url);
  assert.deepEqual([...urls].sort(),listed.map(x=>x.url).sort(),page.file+': карточки не совпали с реестром');
  for(const x of hidden)assert.ok(!page.html.includes(x.url),page.file+': показана скрытая запись '+x.url);
  for(const x of registry.additionalSites)assert.ok(!urls.includes(x.url),page.file+': показан старый адрес '+x.url);
 }
 t.diagnostic(`карточек ${listed.length} на каждой из ${pages.length} страниц, скрытых записей ${hidden.length}`);
});

test('a card says what the material is, how long it takes, its language and where to start',t=>{
 const words={ru:{open:/можно начать сразу/,programme:/Программа, занятие по договорённости/,russian:/на русском/},en:{open:/start now/,programme:/Programme, by arrangement/,russian:/\bin (?:English and )?Russian/}};
 let values=0;
 for(const page of pages){
  const say=words[page.lang],own=page.lang==='en'?'En':'';
  for(const card of page.cards()){
   const item=byUrl.get(card.url),place=`${page.file}: ${card.url}`;
   assert.equal(card.title,typography(item['title'+own]),place+': название');
   assert.equal(card.category,item.category,place+': раздел');
   // Вид программы подписан отдельно: в каталоге это курс, начать его сразу нельзя.
   assert.ok([item.kind,item.access].includes(card.kind),place+': вид '+card.kind);
   const time=item['time'+own];
   if(time)assert.ok(card.meta.includes(typography(time)),`${place}: в подписи «${card.meta}» нет времени «${time}»`);
   assert.match(card.meta,say[item.access],place+': доступ');
   assert.doesNotMatch(card.meta,say[item.access==='open'?'programme':'open'],place+': доступ назван дважды');
   assert.match(card.meta,say.russian,place+': язык');
   // причина: в карточке стоит готовое короткое описание или начало полного до конца предложения;
   // полное описание осталось в данных для поисковиков, его сверяет test-root-locale-routes.mjs.
   const short=item['short'+own],full=typography(item['description'+own]);
   if(short)assert.equal(card.description,typography(short),place+': короткое описание');
   else assert.ok(card.description.length>30&&full.startsWith(card.description)&&/[.!?»)]$/.test(card.description),`${place}: описание «${card.description}» не начало полного`);
   const start=typography(item['start'+own]);
   assert.ok(card.start.toLowerCase().endsWith(start.toLowerCase()),`${place}: с чего начать: «${card.start}»`);
   assert.ok(card.buttonFull.includes(card.title)&&card.button.length>5,place+': кнопка');
   values+=8;
  }
 }
 assert.equal(values,8*2*registry.summary.cards);
 t.diagnostic('сверено значений '+values);
});

test('counters on both pages match the catalogue',t=>{
 const total=catalogue.lectures.length,open=catalogue.lectures.filter(x=>x.access==='open').length;
 assert.ok(open>0&&open<total);
 let counters=0;
 for(const page of pages){
  const said=textOf(page.html.match(/<p class="what">[\s\S]*?<\/p>/)[0]);
  assert.deepEqual(said.match(/\d+/g).map(Number),[total,open],`${page.file}: первый экран «${said}»`);
  const section=page.byId('lectures');
  assert.match(textOf(section.match(/<h2[^>]*>[\s\S]*?<\/h2>/)[0]),new RegExp(`(?:^|\\D)${total}(?:\\D|$)`),page.file+': заголовок каталога');
  // Число названо и в других местах: в ссылках на каталог и в ответе о бесплатных материалах.
  const links=elementsBy(page.html,'<a\\b[^>]*\\shref="#lectures"').map(textOf).filter(text=>/\d/.test(text));
  assert.ok(links.length>0,page.file+': нет ссылки на все материалы');
  for(const text of links)assert.deepEqual(text.match(/\d+/g).map(Number),[total],`${page.file}: ссылка «${text}»`);
  for(const [phrase,number] of textOf(page.byId('faq')).matchAll(/(\d+) (?:материалов открыты|materials are open)/g)){assert.equal(Number(number),open,`${page.file}: ответ «${phrase}»`);counters++;}
  const stats=[...page.byId('about').matchAll(/<div class="stat"><b>([^<]+)<\/b><span>([^<]+)<\/span>/g)].map(m=>[m[1],m[2]]);
  assert.equal(stats.find(([,name])=>/материал|materials?/.test(name))?.[0],String(total),page.file+': число материалов в «Обо мне»');
  counters+=4+links.length;
  // У каждого раздела и темы – своё число карточек, у каждого вида – сколько материалов он покажет.
  const cards=page.cards();
  const kindTotals=Object.fromEntries([...section.matchAll(/data-only="([\w-]+)">[^<]*?(\d+)<\/a>/g)].map(m=>[m[1],Number(m[2])]));
  assert.deepEqual(Object.keys(kindTotals).sort(),[...MATERIAL_KINDS].sort(),page.file+': виды материалов');
  // Решение 27.12.2026: ?kind=course показывает и программы по договорённости, после открытых курсов.
  for(const kind of MATERIAL_KINDS){assert.equal(kindTotals[kind],catalogue.lectures.filter(x=>x.kind===kind).length,`${page.file}: число у вида ${kind}`);counters++;}
  let folds=0;
  for(const id of page.ids().filter(x=>x.startsWith('cat-'))){
   const group=page.byId(id),count=group.match(/<span class="cnt">(\d+)/);
   assert.ok(count,`${page.file}: у раздела ${id} нет числа`);
   assert.equal(Number(count[1]),(group.match(/<li data-id="/g)||[]).length,`${page.file}: число у раздела ${id}`);
   counters++;if(group.startsWith('<details'))folds+=Number(count[1]);
  }
  assert.equal(folds,cards.length,page.file+': сумма по разделам');
 }
 t.diagnostic('чисел '+counters);
});

test('the complete catalogue is readable without JavaScript',()=>{
 // причина: запасной список в noscript не нужен, карточки стоят прямо в разметке.
 for(const page of pages){
  const section=page.byId('lectures');
  assert.ok(section.includes('<details'));
  for(const fold of section.match(/<details\b[^>]*>/g))assert.match(fold,/\sopen(?=[\s>])/,page.file+': без скрипта раздел закрыт: '+fold);
  assert.doesNotMatch(section,/<[a-z][^>]*\shidden(?=[\s=>])/,page.file+': часть каталога скрыта в разметке');
  assert.ok(!page.html.slice(0,page.html.indexOf(section)).match(/<(?:template|noscript)\b(?![\s\S]*<\/(?:template|noscript)>)/),page.file+': каталог лежит внутри заготовки');
  assert.doesNotMatch(page.html,/<noscript/,page.file+': запасной список не нужен');
  // Без скрипта не работают поиск и переключатели: они скрыты стилем, пока скрипт не отметит страницу.
  assert.match(page.byId('finder').match(/^<[^>]*>/)[0],/class="[^"]*needs-js/,page.file+': поле поиска');
  assert.match(page.html.match(/<style>[\s\S]*?<\/style>/)[0],/needs-js[^{]*\{[^}]*display:\s*none/,page.file+': элементы без скрипта не скрыты');
 }
});
