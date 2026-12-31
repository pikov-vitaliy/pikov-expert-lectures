import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {MATERIAL_KINDS, readCatalogue} from './new-site-catalogue.mjs';
import {elementAt, elementsBy, pageOf, readPages, siteRoot as root, textOf, typography} from './root-page.mjs';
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
 const words={ru:{open:/можно начать сразу/,programme:/Программа, занятие по договорённости/,language:{ru:/на русском/,en:/\sанглийском/}},en:{open:/start now/,programme:/Team training on request/,language:{ru:/\bin (?:English and )?Russian/,en:/\bin English/}}};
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
   // причина: появились материалы только на английском, поэтому сверяется каждый язык записи и отсутствие лишнего.
   // Своё примечание о языке (languageNote) пишется свободно, в нём проверяется только сам язык.
   for(const code of ['ru','en'])if(!item['languageNote'+own]||(item.languages??['ru']).includes(code))assert.equal(say.language[code].test(card.meta),(item.languages??['ru']).includes(code),`${place}: язык ${code} в подписи «${card.meta}»`);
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
  const said=textOf(page.live.match(/<p class="what">[\s\S]*?<\/p>/)[0]);
  assert.deepEqual(said.match(/\d+/g).map(Number),[total,open],`${page.file}: первый экран «${said}»`);
  const section=page.byId('lectures');
  assert.match(textOf(section.match(/<h2[^>]*>[\s\S]*?<\/h2>/)[0]),new RegExp(`(?:^|\\D)${total}(?:\\D|$)`),page.file+': заголовок каталога');
  // Число названо и в других местах: в ссылках на каталог и в ответе о бесплатных материалах.
  const links=elementsBy(page.live,'<a\\b[^>]*\\shref="#lectures"').map(textOf).filter(text=>/\d/.test(text));
  assert.ok(links.length>0,page.file+': нет ссылки на все материалы');
  for(const text of links)assert.deepEqual(text.match(/\d+/g).map(Number),[total],`${page.file}: ссылка «${text}»`);
  for(const [phrase,number] of textOf(page.byId('faq')).matchAll(/(\d+) (?:материалов открыты|resources are open)/g)){assert.equal(Number(number),open,`${page.file}: ответ «${phrase}»`);counters++;}
  const stats=[...page.byId('about').matchAll(/<div class="stat"><b>([^<]+)<\/b><span>([^<]+)<\/span>/g)].map(m=>[m[1],m[2]]);
  assert.equal(stats.find(([,name])=>/материал|resources?/.test(name))?.[0],String(total),page.file+': число материалов в «Обо мне»');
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

/** Где порядок карточек не тот. В разделе он идёт по position реестра, а раздел, разбитый на темы, стоит так, как в texts.json. */
function orderProblems(page,{sections,groups},records=registry.lectures){
 const problems=[],cards=page.cards(),position=new Map(records.map(x=>[x.url,x.position]));
 // Номера идут от 1 без пропусков и повторов по всему реестру, вместе со скрытыми записями; data-id карточки – её номер.
 const all=records.map(x=>x.position).sort((a,b)=>a-b);
 if(!all.length||all.some((number,n)=>number!==n+1))problems.push(`номера реестра не 1…${all.length}: ${all.join(', ')}`);
 for(const card of cards)if(card.id!==String(position.get(card.url)))problems.push(`${card.url}: номер ${card.id}, в реестре ${position.get(card.url)}`);
 for(const {id} of sections.filter(section=>!groups.some(group=>group.category===section.id))){
  const numbers=cards.filter(card=>card.category===id).map(card=>position.get(card.url));
  if(!numbers.length)problems.push(`${id}: карточек нет`);
  if(numbers.some((number,n)=>n&&number<=numbers[n-1]))problems.push(`${id}: ${numbers.join(', ')}`);
 }
 const short=url=>url.replace('https://','').replace('.pikov.expert','').replace(/\/$/,'');
 for(const {id,items} of groups){
  const shown=[...page.byId('cat-'+id).matchAll(/<a class="btn" href="([^"]+)"/g)].map(match=>short(match[1]));
  if(shown.join()!==items.join())problems.push(`${id}: ${shown.join(', ')}`);
 }
 return problems;
}

test('cards stand in the order of the registry',t=>{
 const texts=JSON.parse(read('_PROJECT/home/texts.json'));
 let planted=0;
 for(const page of pages){
  assert.deepEqual(orderProblems(page,texts),[],page.file);
  // Две соседние карточки меняются местами в каждом списке, где их хотя бы две: это обязано быть замечено.
  const lists=elementsBy(page.byId('lectures'),'<ul class="mats"').filter(list=>list.split('<li data-id=').length>2);
  assert.ok(lists.length>0,page.file+': переставлять нечего');
  for(const list of lists){
   const at=list.indexOf('<li data-id='),first=elementAt(list,at),second=elementAt(list,at+first.length);
   const swapped=page.live.replace(list,()=>list.replace(first+second,()=>second+first));
   assert.notEqual(swapped,page.live);
   assert.equal(orderProblems(pageOf(swapped,page.lang),texts).length,1,page.file+': не замечено: '+textOf(second).slice(0,60));
   planted++;
  }
  const [card]=page.cards(),renumber=(html,from,to)=>{const changed=html.replace(`<li data-id="${from}"`,`<li data-id="${to}"`);assert.notEqual(changed,html);return changed;};
  assert.deepEqual(orderProblems(pageOf(renumber(page.live,card.id,'999'),page.lang),texts),[`${card.url}: номер 999, в реестре ${card.id}`],page.file);
  // Неверный номер стоит и в реестре, и на странице: между собой они совпали, а ряд номеров нарушен.
  const other=page.cards().find(({category})=>category!==card.category),records=(url,to)=>registry.lectures.map(x=>x.url===url?{...x,position:to}:x);
  for(const to of [0,registry.lectures.length+1,Number(other.id)]){
   const found=orderProblems(pageOf(renumber(page.live,card.id,to),page.lang),texts,records(card.url,to));
   assert.match(found[0]??'',/^номера реестра не 1…/,`${page.file}: не замечен номер ${to}`);
  }
  planted+=4;
 }
 t.diagnostic('внесённых ошибок '+planted);
});

/** Чем таблица README «Карта лекций и материалов» отличается от реестра. Строка с опечаткой в разметке тоже считается пропавшей. */
function readmeProblems(text){
 const problems=[],rows=new Map();
 for(const [,number,title,label,url,status] of text.matchAll(/^\| (\d+) \| (.+?) \| \[([^\]]+)\]\(([^)]+)\) \| [^|]+ \| `([^`]+)` \|$/gm)){
  if(rows.has(+number))problems.push(`строка ${number} повторяется`);
  rows.set(+number,{title,label,url,status});
 }
 for(const {position,title,url,status} of registry.lectures){
  const row=rows.get(position);
  rows.delete(position);
  if(!row){problems.push(`нет строки ${position}: ${url}`);continue;}
  for(const [field,want] of Object.entries({title,url,status}))if(row[field]!==want)problems.push(`строка ${position}, ${field}: «${row[field]}», в реестре «${want}»`);
  // Ссылка подписана доменом; у страницы внутри сайта подпись бывает и вместе с путём.
  if(row.label!==new URL(url).hostname&&row.label!==url.replace('https://',''))problems.push(`строка ${position}, подпись ссылки: «${row.label}»`);
 }
 for(const number of rows.keys())problems.push(`строки ${number} нет в реестре`);
 for(const [name,count] of [['Записей в каталоге',registry.lectures.length],...['ready-local','published-snapshot'].map(status=>['`'+status+'`',registry.lectures.filter(x=>x.status===status).length])])
  if(!text.includes(`| ${name} | ${count} |`))problems.push(`${name}: в реестре ${count}`);
 return problems;
}

test('the README table repeats the title, the address and the status of the registry',t=>{
 const readme=read('README.md');
 assert.deepEqual(readmeProblems(readme),[]);
 // Образец – любая запись, у которой ссылка подписана одним доменом.
 const {position:n,title,url,status}=registry.lectures.find(x=>readme.includes(`| [${new URL(x.url).hostname}](${x.url}) |`));
 const row=readme.split(/\r?\n/).find(line=>line.startsWith(`| ${n} | `)),more=text=>String(Number(text)+1);
 const planted=[
  [row,row.replace(title,title+' (редакция 2)'),`строка ${n}, title`],[row,row.replace(`(${url})`,`(${url}index.html)`),`строка ${n}, url`],[row,row.replace('`'+status+'`','`archived`'),`строка ${n}, status`],
  [row,row.replace(`[${new URL(url).hostname}]`,'[another.example.test]'),`строка ${n}, подпись ссылки`],[row,'',`нет строки ${n}:`],[row,row+'\n'+row,`строка ${n} повторяется`],
  [row,row+'\n'+row.replace(`| ${n} |`,'| 999 |'),'строки 999 нет в реестре'],[row,row.replace('`'+status+'`',status),`нет строки ${n}:`],
  [/(?<=\| `ready-local` \| )\d+/,more,'`ready-local`: в реестре'],[/(?<=\| Записей в каталоге \| )\d+/,more,'Записей в каталоге: в реестре'],
 ];
 for(const [from,to,words] of planted){
  const spoiled=readme.replace(from,typeof to==='string'?()=>to:to);
  assert.notEqual(spoiled,readme,'ошибка не внеслась: '+words);
  assert.ok(readmeProblems(spoiled).join('; ').includes(words),'не замечено: '+words);
 }
 t.diagnostic(`строк ${registry.lectures.length}, внесённых ошибок ${planted.length}`);
});

test('the complete catalogue is readable without JavaScript',()=>{
 // причина: запасной список в noscript не нужен, карточки стоят прямо в разметке.
 for(const page of pages){
  const section=page.byId('lectures');
  assert.ok(section.includes('<details'));
  for(const fold of section.match(/<details\b[^>]*>/g))assert.match(fold,/\sopen(?=[\s>])/,page.file+': без скрипта раздел закрыт: '+fold);
  assert.doesNotMatch(section,/<[a-z][^>]*\shidden(?=[\s=>])/,page.file+': часть каталога скрыта в разметке');
  // причина: byId ищет только в действующей разметке, поэтому каталог внутри заготовки не находится сам; здесь это проверяет внесённая ошибка.
  for(const name of ['template','noscript']){
   const spoiled=page.html.replace(/<section\b[^>]*\sid="lectures"[^]*?(?=<section\b|<\/main>)/,part=>`<${name}>${part}</${name}>`);
   assert.notEqual(spoiled,page.html,page.file+': ошибка не внеслась');
   assert.throws(()=>pageOf(spoiled,page.lang).byId('lectures'),/id="lectures": найдено 0/,`${page.file}: каталог внутри ${name} не замечен`);
  }
  assert.doesNotMatch(page.html,/<noscript/,page.file+': запасной список не нужен');
  // Без скрипта не работают поиск и переключатели: они скрыты стилем, пока скрипт не отметит страницу.
  assert.match(page.byId('finder').match(/^<[^>]*>/)[0],/class="[^"]*needs-js/,page.file+': поле поиска');
  assert.match(page.live.match(/<style>[\s\S]*?<\/style>/)[0],/needs-js[^{]*\{[^}]*display:\s*none/,page.file+': элементы без скрипта не скрыты');
 }
});
