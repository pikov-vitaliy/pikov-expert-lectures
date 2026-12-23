(function(){
var $=function(id){return document.getElementById(id)},root=document.documentElement;
var slides=[].slice.call(document.querySelectorAll('.slide')),bar=$('topbar'),dlg=$('contents'),mode=$('mode');
var calm=window.matchMedia('(prefers-reduced-motion:reduce)'),aim=null,timer=0;
function limit(){return Math.max(0,root.scrollHeight-window.innerHeight)}
function top(s){return Math.round(s.getBoundingClientRect().top+window.scrollY-bar.offsetHeight)}
function at(pos){var n=0;slides.forEach(function(s,i){if(top(s)<=pos+6)n=i});return n}
function free(){aim=null;clearTimeout(timer)}
function go(y){y=Math.max(0,Math.min(limit(),Math.round(y)));aim=y;clearTimeout(timer);timer=setTimeout(free,1200);mark(slides[at(y)].id);window.scrollTo({top:y,behavior:calm.matches?'auto':'smooth'})}
// Адрес всегда указывает на открытый слайд, лишних записей в истории браузера нет.
function mark(id){if(location.hash!=='#'+id)try{history.replaceState(null,'','#'+id)}catch(e){}}
// Пока открыто оглавление, страница под ним стоит.
function shut(){dlg.close();root.classList.remove('locked')}
function move(dir){
 var pos=aim===null?window.scrollY:aim,view=window.innerHeight-bar.offsetHeight,i=at(pos),s=slides[i],start=top(s),end=start+s.offsetHeight,page=view*.85;
 if(dir>0){
  var rest=end-(pos+view);
  if(rest>4)return go(pos+(rest-page>4?page:rest));
  if(i+1<slides.length)return go(top(slides[i+1]));
  return go(limit());
 }
 if(pos-start>4)return go(pos-page-start>4?pos-page:start);
 if(i===0)return go(0);
 var p=slides[i-1],a=top(p),low=p.offsetHeight-view;go(low>4?a+low:a);
}
function paint(){var dark=root.dataset.mode==='dark';mode.textContent=dark?'☀':'☾';mode.setAttribute('aria-label',dark?'Включить светлую тему':'Включить тёмную тему');mode.title=mode.getAttribute('aria-label')}
function line(){var m=limit();$('progress').style.width=(m?window.scrollY/m*100:0)+'%'}
mode.addEventListener('click',function(){window.isTheme.flip();paint()});
setInterval(function(){window.isTheme.paint();paint()},60000);
$('prevSlide').addEventListener('click',function(){move(-1)});
$('nextSlide').addEventListener('click',function(){move(1)});
$('openContents').addEventListener('click',function(e){
 if(!dlg.showModal||e.ctrlKey||e.metaKey||e.shiftKey)return;
 e.preventDefault();
 var id=slides[at(window.scrollY)].id;
 [].forEach.call(dlg.querySelectorAll('a'),function(a){if(a.getAttribute('href')==='#'+id)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current')});
 dlg.showModal();root.classList.add('locked');
 var here=dlg.querySelector('[aria-current]');if(here){here.focus({preventScroll:true});here.scrollIntoView({block:'nearest'})}
});
dlg.addEventListener('click',function(e){
 var a=e.target.closest('a');
 if(a&&!(e.ctrlKey||e.metaKey||e.shiftKey)){
  // Сначала закрыть окно: пока оно открыто, страница под ним не прокручивается.
  e.preventDefault();shut();
  setTimeout(function(){var h=a.getAttribute('href');if(location.hash===h)document.querySelector(h).scrollIntoView();else location.hash=h},0);
 }else if(e.target===dlg||e.target.closest('button'))shut();
});
dlg.addEventListener('close',function(){root.classList.remove('locked')});
window.addEventListener('scroll',line,{passive:true});
window.addEventListener('resize',function(){free();line()});
window.addEventListener('scrollend',free);
['wheel','touchstart','hashchange'].forEach(function(n){window.addEventListener(n,free,{passive:true})});
window.addEventListener('keydown',function(e){
 if(e.defaultPrevented||dlg.open||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
 if(/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)||e.target.isContentEditable)return;
 var k=e.key;
 if(k==='ArrowDown'||k==='PageDown')move(1);
 else if(k==='ArrowUp'||k==='PageUp')move(-1);
 else if(k==='Home')go(0);
 else if(k==='End')go(limit());
 else return;
 e.preventDefault();
});
paint();line();
})();
