(()=>{
'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const root=document.documentElement;
const theme=$('#mode'), burger=$('#burger'), nav=$('#links');
function label(){
 const next=root.dataset.mode==='dark'?'светлую':'тёмную';
 theme.title='Включить '+next+' тему';theme.setAttribute('aria-label',theme.title);
}
// Тему ставит скрипт в head (build.py, THEME): по времени суток или по выбору кнопкой до 07:00/20:00.
label();theme.addEventListener('click',()=>{
 if(window.msTheme)window.msTheme.flip();
 else root.dataset.mode=root.dataset.mode==='dark'?'light':'dark';
 label();
});
// Вкладка могла простоять открытой через 07:00 или 20:00: при возврате тема пересчитывается.
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&window.msTheme){window.msTheme.paint();label()}});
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
(()=>{
'use strict';
const modal=document.getElementById('tour'),openBtn=document.getElementById('start-tour');
if(!modal?.showModal||!openBtn)return;
const get=q=>modal.querySelector(q);
const pages=get('.story-pages'),stops=[...pages.querySelectorAll('article')];
const count=get('.story-index'),first=get('.story-prev'),next=get('.story-next'),detail=get('.story-detail'),full=get('.story-zoom');
let current=0,ours=false,entry='';
const dots=stops.map((stop,i)=>{
 const b=document.createElement('button');b.type='button';
 b.title=(i+1)+'. '+stop.querySelector('h2').textContent;b.setAttribute('aria-label',b.title);
 b.onclick=()=>go(i);get('.story-dots').appendChild(b);return b;
});
function go(to){
 current=Math.max(0,Math.min(to,stops.length-1));
 for(const [i,s] of stops.entries()){
  s.hidden=i!==current;
  if(i===current)dots[i].setAttribute('aria-current','step');else dots[i].removeAttribute('aria-current');
  if(Math.abs(i-current)<2){const pic=s.querySelector('img');if(pic)pic.loading='eager'}
 }
 const s=stops[current],t=s.querySelector('h2').textContent;
 detail.href='#'+s.dataset.story;
 detail.setAttribute('aria-label','Подробнее об этом шаге. '+t);
 count.textContent=(current+1)+' / '+stops.length;count.setAttribute('aria-label','Экран '+(current+1)+' из '+stops.length+'. '+t);
 if((document.activeElement===first&&current===0)||(document.activeElement===next&&current===stops.length-1))pages.focus();
 first.disabled=current===0;next.disabled=current===stops.length-1;
 pages.scrollTop=0;
}
function show(i=0,hash=''){
 entry=hash;
 if(!modal.open)modal.showModal();
 go(i);pages.focus({preventScroll:true});
}
openBtn.hidden=false;openBtn.onclick=()=>show();
next.onclick=()=>go(current+1);first.onclick=()=>go(current-1);
get('.story-close').onclick=()=>modal.close();
function fullLabel(){
 full.hidden=!document.fullscreenEnabled||!document.documentElement.requestFullscreen;
 full.title=document.fullscreenElement?'Выйти из полноэкранного режима':full.dataset.entireTitle;
 full.setAttribute('aria-label',full.title);full.setAttribute('aria-pressed',String(!!document.fullscreenElement));
 if(!document.fullscreenElement)ours=false;
}
full.onclick=async()=>{
 try{
  if(document.fullscreenElement)await document.exitFullscreen();
  else{await document.documentElement.requestFullscreen();ours=true}
 }catch{full.title='Попробуйте полноэкранный режим браузера'}
};
fullLabel();document.addEventListener('fullscreenchange',fullLabel);
modal.addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
 const k=e.key;
 if(['ArrowRight','ArrowLeft','PageUp','PageDown','Home','End'].includes(k)){
  e.preventDefault();
  go(k==='Home'?0:k==='End'?stops.length-1:current+(['ArrowRight','PageDown'].includes(k)?1:-1));
 }
});
let touch=null;
pages.addEventListener('touchstart',e=>{touch=e.touches.length===1?e.touches[0]:null},{passive:true});
pages.addEventListener('touchend',e=>{
 if(!touch||!e.changedTouches.length)return;
 const dx=e.changedTouches[0].clientX-touch.clientX,dy=e.changedTouches[0].clientY-touch.clientY;touch=null;
 if(Math.abs(dx)>72&&Math.abs(dx)>2*Math.abs(dy))go(current-(dx>0?1:-1));
},{passive:true});
function chooseHash(){const m=/^#show(?:-([1-6]))?$/.exec(location.hash);if(m)show(Number(m[1]||1)-1,m[0])}
detail.onclick=e=>{
 if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
 e.preventDefault();const anchor=stops[current].dataset.story;
 entry='';modal.close();
 location.hash=anchor;const el=document.getElementById(anchor);if(el){el.tabIndex=-1;el.focus({preventScroll:true});el.scrollIntoView()}
};
modal.addEventListener('close',()=>{
 if(modal.open)return;
 if(ours&&document.fullscreenElement)document.exitFullscreen().catch(()=>{});
 if(entry&&location.hash===entry){
  try{history.replaceState(null,'',location.pathname+location.search)}catch{}
 }
});
addEventListener('hashchange',chooseHash);chooseHash();
})();
(()=>{
'use strict';
const $$=s=>[...document.querySelectorAll(s)];
// Set the media once before assigning src. One timeline keeps fullscreen and audio across all chapters.
const programmes=new WeakMap();
function prepareProgramme(film){
 const choices=[...film.querySelectorAll('.play-choices a')];
 const wanted=new URLSearchParams(location.search).get('play');
 const selected=choices.find(a=>a.dataset.play===wanted)||choices[0];
 const {file,digest,sub,bytes,count}=selected.dataset;
 const tracks=JSON.parse(film.querySelector('.speaker-data').textContent).slice(0,Number(count));
 const main=film.querySelector('video'), info=film.querySelector('.movie-info');
 const download=info.querySelector('a[data-media]'), text=info.querySelector('a[href*=".vtt"]');
 const label=selected.querySelector('b').textContent, duration=selected.querySelector('span').textContent;
 selected.setAttribute('aria-current','true');
 for(const item of [main,download]){
  item.dataset.media=file;
  item.dataset.sha256=digest;
 }
 main.setAttribute('aria-label','MosSecOS. '+label+' · '+duration);
 main.querySelector('track').src=text.href=sub;
 info.querySelector('b').textContent=duration+' · Видео 1080p';
 download.lastChild.textContent=' Скачать MP4 · '+Math.round(+bytes/1048576)+' МиБ';
 const times=[],words=[];
 let millis=0;
 for(const [index,track] of tracks.entries()){
  const start=millis/1000;
  times.push(start);
  for(const [i,[heading,lines,starts]] of track.words.entries()){
   words.push([heading,lines,starts.map(t=>start+t),index,i]);
  }
  millis+=Math.round(track.seconds*1000);
 }
 programmes.set(main,{tracks,part:{label,words,seconds:millis/1000,film:file,cc:sub,question:tracks.at(-1).question}});
 const jumps=film.querySelector('.play-jumps'),buttons=[...jumps.querySelectorAll('button')];
 const slideLink=film.querySelector('#to-slides'),caption=slideLink.firstChild.nodeValue;
 const sectionAt=t=>indexAt(times,t,x=>x);
 jumps.hidden=tracks.length===1;
 for(const [i,button] of buttons.entries()){
  if(i>=times.length){button.hidden=true;continue}
  button.addEventListener('click',()=>{
   const at=times[i]+.025;
   if(!main.dispatchEvent(new CustomEvent('mos-seek',{detail:at,cancelable:true})))return;
   main.currentTime=at;
   main.scrollIntoView({block:'center',behavior:'instant'});
   main.play().catch(()=>main.focus({preventScroll:true}));
  });
 }
 let active=-1;
 function mark(t){
  const at=sectionAt(t);
  if(active===at)return;
  if(active>=0)buttons[active].removeAttribute('aria-current');
  buttons[at].setAttribute('aria-current','true');active=at;
  slideLink.firstChild.nodeValue=at>=2?'К заданию '+(at-1)+' ':caption;
 }
 main.addEventListener('timeupdate',()=>mark(main.currentTime));
 main.addEventListener('mos-time',ev=>mark(ev.detail));
 mark(0);
 // Slides on this page refer only to lecture 1. Follow the selected chapter when leaving the player.
 slideLink.addEventListener('click',ev=>{
  const t=main.currentTime, at=sectionAt(t);
  if(at===0)return;
  ev.stopImmediatePropagation();main.pause();
  const id=indexAt(tracks[at].words,t-times[at],x=>x[2][0]);
  location.assign(at===1?'lecture-2.html?slide='+(id+1)+'#slides':'practice.html#work'+(at-1));
 },true);
}
for(const film of $$('.movie'))if(film.querySelector('.play-choices'))prepareProgramme(film);

// Media objects are versioned separately from the deployable course pages.
for(const node of $$('video[data-media],a[data-media]')){
 const name=node.dataset.media, hash=node.dataset.sha256;
 if(!/^[a-f0-9]{64}$/.test(hash)||!/^mossecos-[a-z0-9._-]+\.(mp4|zip|iso|json|txt|sha256)$/.test(name))continue;
 const url=new URL('/media/'+name,'https://mossecos-lessons.pikov.expert/');
 if(node.tagName==='VIDEO')node.src=url.href;
 else node.href=url.href;
}
let live=null;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function clock(t){
 const s=Math.max(0,Math.floor(t||0));
 const mins=Math.floor(s/60), secs=String(s%60).padStart(2,'0');
 return mins<60?mins+':'+secs:Math.floor(mins/60)+':'+String(mins%60).padStart(2,'0')+':'+secs;
}
function indexAt(list,t,at){
 let lo=0,hi=list.length;
 while(lo<hi){const md=(lo+hi)>>1;if(at(list[md])<=t+.001)lo=md+1;else hi=md}
 return Math.max(0,lo-1);
}
function cssUrl(){
 const link=[...document.querySelectorAll('link[rel="stylesheet"]')].find(t=>new URL(t.href).pathname.endsWith('/site.css'));
 return link?.href||new URL('assets/site.css',document.baseURI).href;
}
function restore(v,time){
 const f=()=>{try{v.currentTime=clamp(time,0,Math.max(0,v.duration-.01))}catch{}};
 if(v.readyState){f();return}
 v.addEventListener('loadedmetadata',f,{once:true});
 if(v.preload==='none'){v.preload='metadata';v.load()}
}
for(const film of document.querySelectorAll('.movie')){
 const main=film.querySelector('video'),wrap=film.querySelector('.projection');
 if(!main||!wrap||!main.src)continue;
 const q=sel=>wrap.querySelector(sel);
 const card=q('.speaker'),launch=q('.projection-open'),hint=q('.pop-hint'),warn=q('.pop-help'),info=film.querySelector('.movie-info');
 const opener=q('.project-open'), programme=programmes.get(main);
 const tracks=programme?.tracks||JSON.parse(q('.speaker-data').textContent);
 const canvas=q('.speaker-view'),drawing=canvas.getContext('2d',{alpha:false});
 const seek=q('.speaker-time'),elapsed=q('.speaker-at'),play=q('.show-play'),prev=q('.show-prev'),next=q('.show-next');
 const pos=q('.speech-pos'),title=q('.speech-title'),paras=q('.speech-sentences'),extra=q('.speech-extra'),state=q('.speaker-state');
 const showMsg=t=>{warn.replaceChildren();warn.hidden=!t;if(t)warn.textContent=t};
 wrap.hidden=false;
 const hash=/^#watch-(\d{1,8})$/.exec(location.hash);
 if(hash&&film.id==='movie'){restore(main,Number(hash[1])/1000);film.scrollIntoView({block:'center',behavior:'instant'})}
 opener.addEventListener('click',()=>{
  if(live){live.focus();return}
  // Open before any asynchronous work. Leave the local player intact if denied.
  const child=window.open('','_blank','popup=yes,width=1280,height=760,resizable=yes,scrollbars=no');
  if(!child||child.closed){showMsg('Браузер заблокировал второе окно. Разрешите всплывающие окна для этой страницы или продолжайте смотреть здесь.');return}
  let doc;
  try{doc=child.document;child.opener=null}catch{try{child.close()}catch{}showMsg('Не удалось подготовить второе окно. Продолжайте смотреть здесь.');return}
  const part=programme?.part||tracks[0];
  const oldTime=main.ended?0:main.currentTime,wasPlaying=!main.paused&&!main.ended;
  let playingRate=main.playbackRate,volume=main.volume,muted=main.muted,cc=main.textTracks[0]?.mode==='showing';
  const make=(tag,cn,parent=doc.body,t='')=>{const el=doc.createElement(tag);el.className=cn;el.textContent=t;parent.appendChild(el);return el};
  const link=make('link','',doc.head);link.rel='stylesheet';link.href=cssUrl();
  doc.documentElement.lang='ru';doc.body.className='screen-only';doc.body.style.backgroundColor='#090715';
  const stage=make('main','only-stage'),video=make('video','only-video',stage);
  video.controls=true;video.playsInline=true;video.preload='auto';
  const tools=make('div','only-tools',stage),wide=make('button','only-full',tools,'На весь экран');
  const overlay=make('div','only-pause',stage),begin=make('button','only-begin',overlay,'Начать показ'),tip=make('p','only-tip',overlay,'Перенесите окно на второй монитор. Клавиша F включает полный экран.');
  const finish=make('div','only-finish',stage);finish.hidden=true;
  const logo=make('img','',finish);logo.src=new URL('assets/mark.svg',document.baseURI).href;logo.alt='MosSecOS';
  make('div','only-word',finish,'Вопрос для обсуждения');const question=make('h1','',finish);
  const notice=make('div','only-notice',stage);notice.setAttribute('role','status');notice.hidden=true;
  let slide=-1,sentence=-1,time=oldTime,running=true,done=false,closing=false,failed=false,expected=0,drag=false,waiting=false,rev=0;
  let dispose=()=>{},timer=0,hideTimer=0,stallTimer=0;
  const focus=()=>{try{if(!child.closed)child.focus()}catch{}};
  const rendering=()=>{if(video.readyState>=2&&drawing){try{drawing.drawImage(video,0,0,canvas.width,canvas.height)}catch{}}};
  function expandLabel(){
   wide.hidden=!doc.fullscreenEnabled||!stage.requestFullscreen;
   wide.textContent=doc.fullscreenElement?'Выйти из полного экрана':'На весь экран';
  }
  async function expand(){
   try{
    if(doc.fullscreenElement)await doc.exitFullscreen();
    else if(stage.requestFullscreen)await stage.requestFullscreen({navigationUI:'hide'});
    else throw Error();
   }catch{tip.textContent='Используйте полноэкранный режим браузера или разверните окно.'}
   expandLabel();
  }
  function reveal(){
   tools.hidden=false;clearTimeout(hideTimer);
   if(!video.paused&&!done)hideTimer=setTimeout(()=>{if(!video.paused&&!tools.matches(':focus-within'))tools.hidden=true},1650);
  }
  function status(){
   const msg=done?'Показ завершён':failed?'Ошибка загрузки':waiting?'Загрузка':video.paused?'На паузе':'Идёт показ';
   if(state.textContent!==msg)state.textContent=msg;
   const act=done?'С начала':failed?'Повторить':video.paused?(time>0?'Продолжить':'Начать'):'Пауза';
   if(play.textContent!==act)play.textContent=act;
   overlay.hidden=done||!video.paused&&!failed;
   begin.textContent=failed?'Повторить загрузку':time>.1?'Продолжить':'Начать показ';
   if(failed)tip.textContent='Видео недоступно. Проверьте подключение и повторите с этой позиции.';
   else if(time>.1)tip.textContent='Пробел продолжает показ. Клавиша F меняет размер экрана.';
   finish.hidden=!done;
   if(done){question.textContent=part.question;notice.hidden=true}
  }
  function render(force=false){
   if(!running)return;
   if(!failed&&video.readyState&&!video.seeking)time=video.currentTime;
   const sec=clamp(time||0,0,part.seconds);
   const id=indexAt(part.words,sec,o=>o[2][0]);
   const word=part.words[id],j=indexAt(word[2],sec,z=>z);
   if(id!==slide||force){
    slide=id;
    const chapter=word[3]??0, section=tracks[chapter], number=(word[4]??id)+1;
    q('.speech-name').textContent=section.label;
    title.textContent=word[0];pos.textContent='Слайд '+number+' из '+section.words.length;
    canvas.setAttribute('aria-label','Слайд '+number+'. '+word[0]);
    paras.replaceChildren(...word[1].map((s,k)=>{const a=document.createElement('span');a.textContent=s+(k<word[1].length-1?' ':'');return a}));
    prev.disabled=id===0;next.disabled=id===part.words.length-1;
    extra.textContent=done?part.question:id+1<part.words.length?'Далее · '+part.words[id+1][0]:'Для обсуждения · '+part.question;
    if(film.id==='movie'&&chapter===0)main.dispatchEvent(new CustomEvent('mos-slide',{detail:id}));
    if(programme)main.dispatchEvent(new CustomEvent('mos-time',{detail:sec}));
    sentence=-1;
   }
   if(sentence!==j){
    sentence=j;
    [...paras.children].forEach((el,k)=>{if(j===k)el.setAttribute('aria-current','true');else el.removeAttribute('aria-current')});
   }
   elapsed.textContent=clock(sec);if(!drag)seek.value=String(sec);
   rendering();status();
  }
  function stopBuffer(){
   clearTimeout(stallTimer);waiting=false;notice.hidden=true;
  }
  function buffering(){
   if(video.paused||done||failed||waiting)return;
   waiting=true;status();clearTimeout(stallTimer);
   stallTimer=setTimeout(()=>{if(waiting&&!done&&!video.paused){notice.textContent='Загружается видео…';notice.hidden=false}},2200);
  }
  function fail(){
   if(closing)return;
   stopBuffer();failed=true;video.pause();status();reveal();
  }
  function resume(){
   const id=rev;const p=video.play();
   if(p)p.catch(e=>{if(id===rev&&running&&e.name!=='AbortError'){
    if(e.name==='NotAllowedError'){video.pause();tip.textContent='Нажмите кнопку, чтобы разрешить воспроизведение.';status();reveal()}
    else fail()
   }});
  }
  function load(start,autoplay){
   dispose();rev++;stopBuffer();
   done=false;failed=false;slide=-1;sentence=-1;time=start;expected=start;drag=false;
   const handlers=[];
   const on=(key,fn)=>{video.addEventListener(key,fn);handlers.push([key,fn])};
   dispose=()=>{for(const [k,f]of handlers)video.removeEventListener(k,f)};
   video.pause();
   doc.title='MosSecOS · '+part.label;
   video.setAttribute('aria-label',part.label);
   seek.max=String(part.seconds);q('.speaker-end').textContent=clock(Math.round(part.seconds));
   const vol=video.volume,rate=playingRate;
   video.replaceChildren();
   const sub=make('track','',video);sub.kind='subtitles';sub.label='Русский';sub.srclang='ru';sub.src=new URL(part.cc,document.baseURI).href;
   video.defaultPlaybackRate=rate;video.muted=muted;
   try{video.volume=volume}catch{volume=vol}
   video.src=new URL(part.film,main.src).href;
   const address=video.src;
   const meta=()=>{
    if(!running||address!==video.src||video.readyState<1)return;
    video.playbackRate=rate;
    if(video.textTracks[0])video.textTracks[0].mode=cc?'showing':'disabled';
    if(expected>0)video.currentTime=clamp(expected,0,Math.max(0,video.duration-.01));
    time=expected;render(true);
   };
   on('loadedmetadata',meta);on('loadeddata',()=>render(true));
   on('timeupdate',()=>render());
   on('playing',()=>{stopBuffer();render();reveal()});
   on('play',()=>{status();reveal()});
   on('pause',()=>{stopBuffer();render();reveal()});
   on('waiting',buffering);on('stalled',()=>{if(video.readyState<3)buffering()});
   on('canplay',()=>{stopBuffer();render()});
   on('seeked',()=>{if(done&&video.currentTime<video.duration-.15){done=false;render(true)}else render()});
   on('error',()=>{if(video.error&&address===video.src)fail()});
   on('ratechange',()=>{if(video.readyState)playingRate=video.playbackRate});
   on('volumechange',()=>{volume=video.volume;muted=video.muted});
   on('ended',()=>{
    if(!running||!video.ended)return;
    cc=video.textTracks[0]?.mode==='showing';playingRate=video.playbackRate;
    volume=video.volume;muted=video.muted;
    stopBuffer();done=true;render(true);reveal();
   });
   render(true);reveal();
   if(autoplay)resume();
  }
  function seekTo(t,playNow){
   time=expected=clamp(t,0,Math.max(0,part.seconds-.01));
   if(failed){load(time,playNow);return}
   const wasDone=done;done=false;
   try{if(video.readyState)video.currentTime=time}catch{fail();return}
   render(wasDone);if(playNow&&video.paused)resume();
  }
  function step(shift){
   const want=slide+shift,auto=!video.paused;
   if(want>=0&&want<part.words.length)seekTo(part.words[want][2][0]+.025,auto);
  }
  function toggle(){
   if(done){load(0,true);return}
   if(failed){load(time,true);return}
   if(video.paused){resume();reveal()}else video.pause();
  }
  function shutdown(byUser=false){
   if(closing)return;
   closing=true;running=false;dispose();clearInterval(timer);clearTimeout(hideTimer);clearTimeout(stallTimer);
   try{
    if(!failed&&video.readyState&&!video.seeking)time=video.currentTime;
    cc=video.textTracks[0]?.mode==='showing';
    playingRate=video.playbackRate;muted=video.muted;volume=video.volume;
    video.pause();
   }catch{}
   live=null;card.hidden=true;launch.hidden=false;hint.hidden=false;
   main.hidden=false;if(info)info.hidden=false;
   try{
    main.pause();main.muted=muted;main.volume=volume;main.playbackRate=playingRate;
    if(main.textTracks[0])main.textTracks[0].mode=cc?'showing':'disabled';
   }catch{}
   film.classList.remove('showing');
   restore(main,time);showMsg(done?'Показ завершён. '+part.question:'Показ на паузе. Продолжайте с '+clock(time)+' на этой странице.');
   if(byUser)try{child.close()}catch{}
   if(byUser){film.scrollIntoView({block:'center',behavior:'instant'});main.focus({preventScroll:true})}
   window.removeEventListener('pagehide',leave);
   main.removeEventListener('mos-seek',jumpRequest);main.removeEventListener('play',pauseMain);
  }
  function jumpRequest(ev){
   ev.preventDefault();const p=Number(ev.detail);
   if(!Number.isFinite(p)||p<0||p>=part.seconds)return;
   seekTo(p,true);
   card.scrollIntoView({block:'center',behavior:'instant'});
  }
  function leave(){try{child.close()}catch{}shutdown(false)}
  function pauseMain(){if(running)main.pause()}
  main.addEventListener('play',pauseMain);
  main.addEventListener('mos-seek',jumpRequest);
  window.addEventListener('pagehide',leave);
  child.addEventListener('pagehide',()=>shutdown(false),{once:true});
  timer=setInterval(()=>{try{if(child.closed||child.document!==doc)shutdown(false)}catch{shutdown(false)}},450);
  live={focus,pause:()=>video.pause(),main};
  play.onclick=toggle;begin.onclick=()=>{begin.blur();toggle()};
  prev.onclick=()=>step(-1);next.onclick=()=>step(1);
  q('.show-focus').onclick=focus;
  q('.show-return').onclick=()=>shutdown(true);
  seek.oninput=()=>{drag=true;elapsed.textContent=clock(+seek.value)};
  seek.onchange=()=>{drag=false;seekTo(+seek.value,!video.paused)};
  seek.onblur=()=>{drag=false};
  wide.onclick=()=>{wide.blur();expand();reveal()};
  doc.addEventListener('fullscreenchange',expandLabel);expandLabel();
  stage.addEventListener('pointermove',reveal);stage.addEventListener('focusin',reveal);
  doc.addEventListener('keydown',e=>{
   if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
   if(e.code==='KeyF'){e.preventDefault();expand();return}
   if(e.target.matches('button,input,select'))return;
   if(e.code==='Space'||e.code==='Enter'){e.preventDefault();toggle()}
  });
  // Keep the new window independent of the speed at which the parent is repainted.
  document.querySelectorAll('video').forEach(v=>v.pause());
  main.hidden=true;if(info)info.hidden=true;film.classList.add('showing');
  card.hidden=false;launch.hidden=true;hint.hidden=true;showMsg('');
  load(oldTime,wasPlaying);
  card.scrollIntoView({block:'center',behavior:'instant'});
  focus();
 });
}
// Other videos and slides on this page must never compete with the presentation.
document.addEventListener('play',e=>{if(live&&e.target instanceof HTMLVideoElement&&e.target!==live.main)live.pause()},true);
document.addEventListener('click',e=>{if(live&&e.target.closest('[data-goto]'))live.pause()},true);
})();

;(()=>{
 const data=document.getElementById('source-table');
 if(!data)return;
 const {rows,labels}=JSON.parse(data.textContent);
 const input=document.getElementById('package-name'), box=document.getElementById('package-results');
 function child(node,tag,text){
  const el=document.createElement(tag);el.textContent=text;node.append(el);return el;
 }
 function show(){
  const q=input.value.trim().toLowerCase();
  box.replaceChildren();
  if(!q){child(box,'p','Введите часть названия пакета.');return}
  const matches=rows.filter(r=>r[0].toLowerCase().includes(q));
  matches.sort((a,b)=>score(a)-score(b));
  function score(r){const name=r[0].toLowerCase();return name===q?0:name.startsWith(q)?1:2}
  if(!matches.length){child(box,'p','В Campus такого имени нет. Проверьте написание или введите часть названия.');return}
  if(matches.length>6)child(box,'p','Найдено '+matches.length+'. Показаны первые 6. Уточните название.');
  for(const [name,version,spec,path,part,more] of matches.slice(0,6)){
   const row=child(box,'div','');row.className='src-item';
   child(row,'strong',name);child(row,'small',version);
   child(row,'code',path);
   if(more)child(row,'code',more);
   if(!path.endsWith('/'+spec))child(row,'small','Файл спецификации · '+spec);
   const vol=document.getElementById('src-'+part);
   const jump=child(row,'a',labels[part]);jump.href='#'+vol.id;
   jump.addEventListener('click',()=>{const group=vol.closest('details');if(group)group.open=true});
   const file=vol.querySelector('a[data-media][href]');
   if(file){
    const link=child(row,'a','Скачать ZIP');link.href=file.href;link.download=file.dataset.media;
    link.setAttribute('aria-label','Скачать ZIP с исходниками для '+name);
   }
  }
 }
 input.addEventListener('input',show);
 for(const button of document.querySelectorAll('[data-pkg]'))button.addEventListener('click',()=>{
  input.value=button.dataset.pkg;show();
 });
 show();
})();
