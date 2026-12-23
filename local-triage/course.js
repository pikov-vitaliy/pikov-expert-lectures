const $=q=>document.querySelector(q),all=q=>Array.from(document.querySelectorAll(q))
$('#font').onclick=()=>document.body.classList.toggle('large')
if($('#find')){
 $('#find').oninput=e=>{let q=e.target.value.toLowerCase().trim(),n=0;for(let el of all('details')){el.hidden=!el.textContent.toLowerCase().includes(q);if(!el.hidden)n++}$('#count').textContent='Найдено статей: '+n}
}
if($('#version')){
 $('#version').onchange=()=>$('#verdict').textContent=''
 for(let b of all('[data-match]'))b.onclick=()=>{let v=$('#version').value,k=+v.split('.')[1],a=k>=3&&k<5;$('#verdict').textContent=(a===Boolean(+b.dataset.match)?'Верно. ':'Проверьте границы. ')+v+(a?' входит в диапазон. ':' вне диапазона. ')+ 'Нижняя граница включена, верхняя исключена.'}
}
if($('#grade')){
 function grade(){
 let score=0,done=0
 for(let f of all('fieldset')){
 const q=f.querySelector(':checked'),ok=q&&q.value===f.dataset.answer,p=f.querySelector('.result')
 if(!p.dataset.orig)p.dataset.orig=p.textContent
 if(q)done++;if(ok)score++
 p.textContent=(!q?'Нет ответа. ':ok?'Верно. ':'Стоит пересмотреть. ')+p.dataset.orig;p.hidden=false
 }
 $('#score').textContent='Верно '+score+' из 8. Без ответа: '+(8-done)+'.'
 }
 $('#grade').onclick=grade
 for(let btn of all('.export'))btn.onclick=()=>{
 const body=['# Local Triage · Мои решения',...all('textarea').map(x=>'## '+x.dataset.label+'\n\n'+(x.value.trim()||'Не заполнено').split('\n').map(l=>'    '+l).join('\n')),'## Самопроверка',...all('fieldset').map(f=>f.querySelector('legend').textContent+'\n\n'+(f.querySelector(':checked')?.parentNode.textContent||'Без ответа'))].join('\n\n')
 const u=URL.createObjectURL(new Blob([body],{type:'text/markdown;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='triage-notes.md';a.click();setTimeout(()=>URL.revokeObjectURL(u),4000)}
}
if($('#graph')){
 const {nodes,edges}=window.diagramData,g=$('#graph'),v=$('.viewport'),plane=$('.plane'),sel=$('#nodes'),panel=$('#node'),start=panel.innerHTML
 let x=0,y=0,z=1,cur='',p=null
 function theme(){g.src=document.documentElement.dataset.lt==='dark'?'diagram-dark.png':'diagram-light.png'}
 theme();document.addEventListener('lt-theme',theme)
 function draw(){x=Math.max(50-1127*z,Math.min(v.clientWidth-50,x));y=Math.max(50-806*z,Math.min(v.clientHeight-50,y));plane.style.transform='translate('+x+'px,'+y+'px) scale('+z+')'}
 function focus(){const n=nodes.find(a=>a.id===cur);z=n?Math.min(5,v.clientWidth/126):Math.min(v.clientWidth/1127,v.clientHeight/806);x=v.clientWidth/2-(n?n.x:563.5)*z;y=v.clientHeight/2-(n?n.y:403)*z;draw()}
 function choose(id){
 cur=sel.value=id;focus();all('.plane button').forEach(b=>b.classList.toggle('sel',b.dataset.id===id))
 if(!id){panel.innerHTML=start;return}
 const n=nodes.find(a=>a.id===id);panel.replaceChildren()
 const h=document.createElement('h3');h.textContent=n.ru;panel.append(h)
 if(n.path){const a=document.createElement('a');a.href='https://github.com/pikov-vitaliy/local-triage-for-students/blob/c72f98aaf3761f6990daf7e173e9d72c29357152/'+n.path;a.textContent='Открыть '+n.path;a.target='_blank';a.rel='noopener';panel.append(a)}
 for(let [key,other,txt] of [['from','to','Исходящие связи'],['to','from','Входящие связи']]){
 let relevant=edges.filter(e=>e[key]===id);if(!relevant.length)continue
 let row=document.createElement('div');row.className='flex';row.append(txt)
 for(let e of relevant){const q=nodes.find(a=>a.id===e[other]);let b=document.createElement('button');b.textContent=q.ru;b.title=e.label;b.onclick=()=>choose(q.id);row.append(b)}panel.append(row)
 }}
 for(let n of nodes){sel.add(new Option(n.ru+(n.path?' · '+n.path:''),n.id));let b=document.createElement('button');b.title=n.ru;b.setAttribute('aria-label',n.ru);b.style.cssText='left:'+n.x+'px;top:'+n.y+'px;width:'+(n.path?51:36)+'px;height:'+(n.path?23:36)+'px';b.dataset.id=n.id;b.onclick=()=>choose(n.id);b.onfocus=()=>{if(b.matches(':focus-visible'))choose(n.id)};plane.append(b)}
 function zoom(k,a=v.clientWidth/2,b=v.clientHeight/2){let newZ=Math.max(.15,Math.min(10,z*k));x=a-(a-x)*newZ/z;y=b-(b-y)*newZ/z;z=newZ;draw()}
 sel.onchange=()=>choose(sel.value);$('#fit').onclick=()=>choose('');$('#plus').onclick=()=>zoom(1.5);$('#minus').onclick=()=>zoom(1/1.5)
 $('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():v.parentElement.requestFullscreen().catch(()=>v.classList.toggle('big'))
 v.onwheel=e=>{e.preventDefault();let b=v.getBoundingClientRect();zoom(e.deltaY<0?1.18:1/1.18,e.clientX-b.left,e.clientY-b.top)}
 v.onpointerdown=e=>{p=[e.clientX-x,e.clientY-y,e.clientX,e.clientY]}
 v.onpointermove=e=>{if(p&&Math.hypot(e.clientX-p[2],e.clientY-p[3])>5){v.setPointerCapture(e.pointerId);x=e.clientX-p[0];y=e.clientY-p[1];draw()}}
 v.onpointercancel=v.onpointerup=()=>p=null
 v.onkeydown=e=>{if(e.key.startsWith('Arrow')){e.preventDefault();x+=e.key==='ArrowRight'?-60:e.key==='ArrowLeft'?60:0;y+=e.key==='ArrowDown'?-60:e.key==='ArrowUp'?60:0;draw()}}
 new ResizeObserver(focus).observe(v);focus()
}
