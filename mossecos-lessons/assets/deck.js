(()=>{
'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const root=$('.cinema'),frame=$('.screen'),mat=$('.mat'),slides=$$('.canvas');
const prev=$('#prev'),next=$('#next'),full=$('#maximize'),menu=$('#chapter-jump');
const rows=$$('.note-body'),anchors=$$('.part-row'),v=$('.movie video');
if(!root||!slides.length)return;
let pos=0,stamp=0;
function resize(){
 const z=Math.min(frame.clientWidth/1280,frame.clientHeight/720);
 mat.style.transform='translate(-50%, -50%) scale('+z+')';
}
new ResizeObserver(resize).observe(frame);addEventListener('resize',resize);
function go(i,focus){
 i=Math.min(slides.length-1,Math.max(0,i));if(!Number.isInteger(i))return;
 slides[pos].classList.remove('active','cued');pos=i;slides[i].classList.add('active','cued');
 $('.folio-now').textContent=(i+1)+' / '+slides.length;
 $('#now-title').textContent=slides[i].querySelector('h2').textContent;
 $('#to-note').href='#slide-'+(i+1);prev.disabled=!i;next.disabled=i===slides.length-1;
 const opt=[...menu.options].filter(o=>+o.value<=i+1).pop();if(opt)menu.value=opt.value;
 anchors.forEach((a,k)=>a.toggleAttribute('data-on',k===menu.selectedIndex));
 if(focus){root.focus({preventScroll:true});root.scrollIntoView({block:'center',behavior:'instant'})}
 resize();
}
prev.onclick=()=>go(pos-1);next.onclick=()=>go(pos+1);menu.onchange=()=>go(+menu.value-1,true);
const activeFull=()=>document.fullscreenElement===root||root.classList.contains('expanded');
function sync(){
 const label=activeFull()?'Выйти из полноэкранного режима':'На весь экран';
 full.setAttribute('aria-label',label);full.title=label;root.focus({preventScroll:true});resize();
}
document.addEventListener('fullscreenchange',sync);
full.onclick=async()=>{
 if(document.fullscreenElement===root){await document.exitFullscreen();return}
 if(root.classList.contains('expanded')){root.classList.remove('expanded');document.body.style.overflow='';sync();return}
 try{await root.requestFullscreen({navigationUI:'hide'})}catch{root.classList.add('expanded');document.body.style.overflow='hidden';sync()}
};
root.addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||e.target.matches('select'))return;
 const k=e.key;
 if(['ArrowRight','PageDown'].includes(k)||(k===' '&&e.target===root))go(pos+1);
 else if(['ArrowLeft','PageUp'].includes(k))go(pos-1);
 else if(k==='Home')go(0);
 else if(k==='End')go(slides.length-1);
 else if(k==='Escape'&&activeFull())full.click();
 else return;
 e.preventDefault();
});
let pt=null;frame.addEventListener('touchstart',e=>{pt=e.touches.length===1?e.touches[0]:null},{passive:true});
frame.addEventListener('touchend',e=>{if(!pt)return;const u=e.changedTouches[0],x=pt.clientX-u.clientX,y=pt.clientY-u.clientY;pt=null;if(Math.abs(x)>46&&Math.abs(x)>Math.abs(y)*1.5)go(pos+(x>0?1:-1))},{passive:true});
frame.addEventListener('click',()=>root.focus({preventScroll:true}));
$$('[data-goto]').forEach(b=>b.onclick=()=>{v?.pause();go(+b.dataset.goto-1,true)});
if(v){
 v.addEventListener('mos-slide',ev=>{if(Number.isInteger(ev.detail))go(ev.detail)});
 const pool=rows.map(r=>+r.querySelector('[data-at]').dataset.at);
 $$('[data-at]').forEach(b=>b.onclick=()=>{
  if(!v.dispatchEvent(new CustomEvent('mos-seek',{detail:+b.dataset.at+.025,cancelable:true})))return;
  v.currentTime=+b.dataset.at+.025;v.scrollIntoView({block:'center',behavior:'instant'});v.focus({preventScroll:true});v.play().catch(()=>{});
 });
 $('#to-slides').onclick=()=>{v.pause();go(Math.max(0,pool.filter(t=>t<=v.currentTime+.02).length-1),true)};
}
function fromLink(){
 let n=location.hash.match(/^#slide-(\d+)$/);if(n)go(+n[1]-1);
}
const firstSlide=Number(new URLSearchParams(location.search).get('slide'));
const fromFilm=location.hash==='#slides'&&Number.isInteger(firstSlide)&&firstSlide>=1&&firstSlide<=slides.length;
go(fromFilm?firstSlide-1:0,fromFilm);
fromLink();window.addEventListener('hashchange',fromLink);
})();