(()=>{
'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const root=document.documentElement;
// Media objects are versioned separately from the deployable course pages.
for(const node of $$('video[data-media],a[data-media]')){
 const name=node.dataset.media, hash=node.dataset.sha256;
 if(!/^[a-f0-9]{64}$/.test(hash)||!/^mossecos-[a-z0-9._-]+\.(mp4|zip|iso|json|txt|sha256)$/.test(name))continue;
 const url=new URL('/media/'+name,'https://mossecos-lessons.pikov.expert/');
 if(node.tagName==='VIDEO')node.src=url.href;
 else node.href=url.href;
}
const theme=$('#mode'), burger=$('#burger'), nav=$('#links');
function label(){
 const next=root.dataset.mode==='dark'?'светлую':'тёмную';
 theme.title='Включить '+next+' тему';theme.setAttribute('aria-label',theme.title);
}
label();theme.addEventListener('click',()=>{
 root.dataset.mode=root.dataset.mode==='dark'?'light':'dark';
 try{localStorage.setItem('ms-lesson-mode',root.dataset.mode)}catch{}
 label();
});
function menu(on){
 nav.toggleAttribute('data-show',on);burger.setAttribute('aria-expanded',String(on));
 burger.setAttribute('aria-label',on?'Закрыть меню':'Открыть меню');
}
burger.onclick=()=>menu(!nav.hasAttribute('data-show'));
nav.onclick=()=>menu(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.hasAttribute('data-show')){menu(false);burger.focus()}});
const pop=$('#viewer');
if(pop?.showModal){
 document.addEventListener('click',e=>{
  const a=e.target.closest('a[data-zoom]');
  if(!a||e.ctrlKey||e.shiftKey||e.altKey||e.metaKey)return;
  e.preventDefault();const p=a.closest('figure')?.querySelector('figcaption')?.innerText||a.querySelector('img')?.alt;
  const pic=pop.querySelector('img');pic.alt=a.querySelector('img')?.alt||p;pic.src=a.href;
  pop.querySelector('p').textContent=p;pop.showModal();
 });
 pop.querySelector('button').onclick=()=>pop.close();
 pop.onclick=e=>{if(e.target===pop)pop.close()};
}
function showAnchor(){
 let id;
 try{id=decodeURIComponent(location.hash.slice(1))}catch{return}
 if(!id)return;
 const target=document.getElementById(id);
 if(!target)return;
 let el=target.closest('details'),opened=false;
 while(el){if(!el.open){el.open=true;opened=true}el=el.parentElement?.closest('details')}
 if(opened)requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));
}
addEventListener('hashchange',showAnchor);showAnchor();
const timetable=$('#agenda');
if(timetable){
 const asM=s=>{const [h,m]=s.split(':').map(Number);return h*60+m};
 const args=new URLSearchParams(location.search);
 const given=args.get('now'),fake=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(given||'')?given:null;
 const display=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const list=$$('#agenda article').map(el=>{
  const a=asM(el.dataset.start),b=asM(el.dataset.end);
  const mark=document.createElement('i');mark.style.setProperty('--dur',b-a);
  if(el.classList.contains('rest'))mark.className='off';$('.track').append(mark);
  return {el,a,b,mark,time:el.dataset.start,title:el.querySelector('h3')?.textContent||el.querySelector('p').textContent,href:el.querySelector('a')?.getAttribute('href')};
 });
 const countdown=d=>((d>=60?Math.floor(d/60)+' ч ':'')+(d%60?d%60+' мин':'')).trim();
 function update(){
  const time=fake||display.format(new Date()),m=asM(time);
  $('#msk').textContent=time;$('#msk').dateTime=time;
  let index=list.findIndex(({a,b})=>a<=m&&m<b);
  list.forEach(({a,b,mark,el},i)=>{
   mark.style.setProperty('--passed',Math.max(0,Math.min(1,(m-a)/(b-a))));
   el.classList.toggle('current',i===index);
   if(i===index)el.setAttribute('aria-current','time');else el.removeAttribute('aria-current');
  });
  const here=list[index],start=m<list[0].a,next=index<0?start?list[0]:null:list[index+1],go=$('#go-now');
  $('#active-name').textContent=(fake?'Репетиция · ':'')+(here?.title||(start?'Занятия ещё не начались':'Занятия завершены'));
  $('#remain').textContent=here?'Осталось '+countdown(here.b-m):start?'До начала '+countdown(list[0].a-m):'Завершение в 18:20';
  $('#coming').textContent=next?(start?'Первое занятие':'Далее')+' в '+next.time+' · '+next.title:here?'В конце сохраните отчёт по практикуму.':'Материалы доступны для самостоятельной работы.';
  const target=here?.href||next?.href;
  go.href=target||'#day';
  go.firstChild.nodeValue=(here?.href?'К занятию':next?.href?'К следующему':'К расписанию')+' ';
 }
 update();if(!fake)setInterval(update,15000);
}
const finder=$('#term-search');
if(finder){
 const entries=$$('[data-term]');
 function apply(){
  const v=finder.value.trim().toLocaleLowerCase('ru').replace(/ё/g,'е');
  let n=0;
  entries.forEach(e=>{e.hidden=!e.textContent.toLocaleLowerCase('ru').replace(/ё/g,'е').includes(v);if(!e.hidden)n++});
  $('#count').textContent=n?'Найдено '+n+' из '+entries.length:'Совпадений нет. Попробуйте другое слово.';
 }
 finder.oninput=apply;$('#clear').onclick=()=>{finder.value='';apply();finder.focus()};apply();
}
for(const b of $$('[data-copy]')){
 b.addEventListener('click',async()=>{
  const el=document.getElementById(b.dataset.copy);if(!el)return;
  const original=b.textContent;
  try{await navigator.clipboard.writeText(el.textContent);b.textContent='Скопировано'}catch{
   const r=document.createRange();r.selectNodeContents(el);const sel=getSelection();sel.removeAllRanges();sel.addRange(r);b.textContent='Нажмите Ctrl+C';
  }
  setTimeout(()=>b.textContent=original,2500);
 });
}
for(const switcher of $$('[data-choices]')){
 const buttons=[...switcher.querySelectorAll('button[aria-controls]')];
 if(!buttons.length)continue;
 const set=b=>{
  for(const other of buttons){
   other.setAttribute('aria-pressed',String(b===other));document.getElementById(other.getAttribute('aria-controls')).hidden=b!==other;
  }
 };
 buttons.forEach(b=>b.onclick=()=>set(b));set(buttons[0]);
}
})();