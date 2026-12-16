(()=>{
'use strict';
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],nodes=all('[data-answer]'),skey='ms-work-v1';
const po=$('#po'),preview=$('#menu-label'),wanted='Статистика группы МосСек…',poMsg=$('#po-reply'),pmsg=$('#patch-result');
let log=[],asked=new Set(),tested=false,patched=false,writeOK=true,saved={};
const initial=new Map(nodes.map(el=>[el,el.type==='checkbox'||el.type==='radio'?el.defaultChecked:el.defaultValue]));
const pad=$('#hashpad'),raw=Uint8Array.from(atob(pad.dataset.bytes),v=>v.charCodeAt(0)),decode=x=>new TextDecoder().decode(x);
let copy=raw.slice(),mutated=false,serial=0;
function pick(){
 const x={};
 for(const n of nodes){
  if(n.type==='radio'&&!n.checked)continue;
  x[n.dataset.answer]=n.type==='checkbox'?n.checked:n.value;
 }
 return x;
}
function status(message){$('#save-state').textContent=message}
function history(){
 const t=$('#attempts');t.replaceChildren();
 for(const row of log){const it=document.createElement('li');it.textContent=(row.edited?'Изменённая копия':'Копия исходника')+' · '+row.hash.slice(0,14)+'… · '+(row.hash===pad.dataset.sha?'совпадает':'различается');t.append(it)}
}
function note(e,v,s){e.textContent=s;e.className='feedback'+(s?(v?' good':' bad'):'')}
function quizStatus(q){
 const inp=q.querySelector('input:checked'),e=q.querySelector('.feedback');
 if(!inp){note(e,false,'Сначала выберите ответ.');return}
 asked.add(q.id);const ok=inp.value===q.dataset.correct;
 note(e,ok,(ok?'Верно. ':'Проверьте ещё раз. ')+q.dataset.hint);
}
function labelStatus(){
 const ok=po.value===wanted;
 const explain=po.value.endsWith('...')?'Вместо трёх точек нужен один знак многоточия.':po.value!==po.value.trim()?'Проверьте пробелы по краям.':'Сравните строку с формулировкой WR-04, включая регистр и многоточие.';
 note(poMsg,ok,ok?'Подпись совпала с заданием. Идентификатор команды сохранился.':explain);
 tested=true;
}
function patchStatus(){
 const t=pick(),ok=t.keep&&!t.var&&!t.print&&po.value===wanted;
 note(pmsg,ok,ok?'Сохранена только требуемая подпись. В упражнении обе отладочные строки удалены.':!t.keep||po.value!==wanted?'В исправленной версии нужна точная подпись из WR-04.':t.print?'В журнал по-прежнему выводится идентификатор.':'Найдите переменную, которая после исправления не используется.');
 patched=true;
}
function renderFile(){
 serial++;$('#compute').disabled=false;
 $('#file-preview').textContent=decode(copy);
 const v=JSON.parse(decode(copy)).components.find(x=>x.name==='mossecos-hello');
 $('#pkg-version').textContent=v.name+'  '+v.version;
 $('#byte-state').textContent=(mutated?'Изменён один байт':'Исходные байты')+' · '+copy.length+' Б';
 $('#digest-value').textContent=log.length?'Вычислите хеш, если хотите проверить текущую копию. История расчётов ниже.':'Вычисление ещё не запущено';note($('#integrity'),false,'');
 $('#tamper').disabled=mutated;$('#restore').disabled=!mutated;
}
function renderProgress(save=true){
 for(const info of all('.export-info, #report-note'))if(info.textContent)info.textContent='';
 const p=pick();preview.textContent=p.label||'Пустая подпись';
 const fields=nodes.filter(n=>n.tagName==='TEXTAREA');
 const steps=[...fields.map(n=>[n.id,document.querySelector('label[for="'+n.id+'"]').textContent,Boolean(n.value.trim())]),
  ...all('.quiz').map(q=>[q.id,q.querySelector('legend').textContent,asked.has(q.id)]),
  ['po','Проверить подпись',tested],['patch-set','Проверить исправление',patched],
  ['digest','Сравнить исходную копию, изменение и восстановление',log.some((t,i)=>i>1&&!t.edited&&t.hash===pad.dataset.sha&&log[i-1].edited&&log[i-1].hash!==t.hash&&log.slice(0,i-1).some(l=>!l.edited&&l.hash===t.hash))]];
 const todo=steps.filter(s=>!s[2]);
 $('#filled').textContent='Выполнено действий '+(steps.length-todo.length)+' из '+steps.length;
 $('#answered').max=steps.length;$('#answered').value=steps.length-todo.length;
 const remaining=$('#remaining');remaining.replaceChildren();
 if(!todo.length)remaining.textContent='Все действия отмечены. Проверьте обоснования в отчёте.';
 const revisit=$('#revisit');
 if(revisit){
  const flags=steps.filter(([id,,done])=>done&&id!=='digest'&&(
   id==='po'?poMsg.classList.contains('bad'):id==='patch-set'?pmsg.classList.contains('bad'):
   id.startsWith('quiz-')&&document.getElementById(id).querySelector('.feedback.bad')
  ));
  revisit.replaceChildren();revisit.hidden=!flags.length;
  if(flags.length){
   const b=document.createElement('strong');b.textContent='Проверьте ещё раз';revisit.append(b);
   for(const [id,title] of flags){const a=document.createElement('a');a.textContent=title;a.href='#'+id;revisit.append(a)}
  }
 }
 for(const [id,title] of todo.slice(0,5)){const a=document.createElement('a');a.textContent=title;a.href='#'+id;remaining.append(a)}
 if(todo.length>5)remaining.append('И ещё '+(todo.length-5));
 if(save){try{localStorage.setItem(skey,JSON.stringify({p,log,asked:[...asked],tested,patched}));writeOK=true;status('Черновик сохранён в этом браузере.')}catch{writeOK=false}}
 if(!writeOK)status('Браузер ограничил хранение. Скачайте черновик до закрытия страницы.');
}
function init(){
 try{saved=JSON.parse(localStorage.getItem(skey)||'{}')||{}}catch{writeOK=false}
 if(saved.p&&typeof saved.p==='object'){
  for(const n of nodes){
   const v=saved.p[n.dataset.answer];
   if(n.type==='checkbox'&&typeof v==='boolean')n.checked=v;
   else if(n.type==='radio')n.checked=v===n.value;
   else if(typeof v==='string'&&n.maxLength>0)n.value=v.slice(0,n.maxLength);
  }
  if(Array.isArray(saved.log))log=saved.log.filter(t=>t&&typeof t.edited==='boolean'&&typeof t.hash==='string'&&/^[a-f0-9]{64}$/.test(t.hash)).slice(-40);
  if(Array.isArray(saved.asked))for(const q of all('.quiz'))if(saved.asked.includes(q.id)&&q.querySelector('input:checked'))quizStatus(q);
  if(saved.tested)labelStatus();if(saved.patched)patchStatus();
  status(log.length?'Черновик восстановлен. Открыта исходная копия файла. Прежние расчёты есть в отчёте.':'Черновик восстановлен в этом браузере.');
 }
 history();renderFile();renderProgress(false);
}
for(const n of nodes)n.addEventListener('input',()=>{
 if(n.type==='radio'){const q=n.closest('.quiz');asked.delete(q.id);note(q.querySelector('.feedback'),false,'')}
 if(n===po){tested=false;note(poMsg,false,'')}
 if(n===po||n.type==='checkbox'){patched=false;note(pmsg,false,'')}
 renderProgress();
});
for(const q of all('.quiz'))q.querySelector('button').onclick=()=>{quizStatus(q);renderProgress()};
$('#try-po').onclick=()=>{labelStatus();renderProgress()};
$('#test-patch').onclick=()=>{patchStatus();renderProgress()};
$('#ellipsis').onclick=()=>{if(po.value.length-(po.selectionEnd-po.selectionStart)<po.maxLength)po.setRangeText('…',po.selectionStart,po.selectionEnd,'end');po.focus();po.dispatchEvent(new Event('input'))};
$('#resetpo').onclick=()=>{po.value=po.defaultValue;po.dispatchEvent(new Event('input'));po.focus()};
$('#tamper').onclick=()=>{
 copy=raw.slice();const pos=decode(raw).indexOf('0.1.1-lp161.1.1');
 if(pos<0)throw Error('sample version');
 const i=new TextEncoder().encode(decode(raw).slice(0,pos+4)).length;
 if(copy[i]!==49)throw Error('sample bytes');
 copy[i]=50;mutated=true;renderFile()
};
$('#restore').onclick=()=>{copy=raw.slice();mutated=false;renderFile()};
$('#compute').onclick=async()=>{
 const mark=++serial;$('#compute').disabled=true;
 try{
  const sum=await crypto.subtle.digest('SHA-256',copy);
  if(mark!==serial)return;
  const hash=[...new Uint8Array(sum)].map(x=>x.toString(16).padStart(2,'0')).join(''),ok=hash===pad.dataset.sha;
  log.push({edited:mutated,hash});
  if(log.length>40){
   // Keep the change and recovery visible even after many repeat checks.
   const repeat=log.findIndex((r,i)=>i>0&&r.edited===log[i-1].edited&&r.hash===log[i-1].hash);
   log.splice(repeat>0?repeat-1:0,1);
  }
  $('#digest-value').textContent=hash;
  note($('#integrity'),ok,ok?'Совпадает с эталоном выдержки.':'Стоп. Получено другое значение. Эти байты не соответствуют эталону.');
  history();renderProgress();
 }catch{if(mark===serial)note($('#integrity'),false,'Расчёт недоступен. Проверьте файл по инструкции ниже и запишите хеши вручную.')}
 finally{if(mark===serial)$('#compute').disabled=false}
};
function exportWork(event){
 const md=['# MosSecOS. Рабочий лист','', 'Сохранённый пример 0.1.1. Самостоятельная установка Campus 0.1.2 отмечается отдельно.','','Самопроверка в браузере. Оценку выставляет преподаватель.',''];
 const indent=t=>String(t||'Нет ответа').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').split(/\r\n|\r|\n/).map(x=>'    '+x).join('\n');
 const p=pick();
 for(const el of all('#warm h2,#work1 h2,#work2 h2,#work3 h2,.workfield,.quiz,#po,#patch-set,#hashpad')){
  if(el.tagName==='H2')md.push('## '+el.textContent,'');
  if(el.classList.contains('workfield'))md.push('### '+el.querySelector('label').textContent,'',indent(el.querySelector('textarea').value),'');
  if(el.id==='po')md.push('### UI.po. Строка 37 689','',indent(p.label),'',poMsg.textContent||'Сверка не запущена.','');
  if(el.id==='patch-set'){
   md.push('### Сохранённые строки','');
   for(const n of el.querySelectorAll('input'))md.push('- ['+(n.checked?'x':' ')+'] '+n.closest('label').textContent.trim());
   md.push('',pmsg.textContent||'Сверка не запущена.','');
  }
  if(el.classList.contains('quiz')){
   const checked=el.querySelector('input:checked');
   md.push('### '+el.querySelector('legend').textContent,'','Ответ участника','',indent(checked?.closest('label').textContent.trim()),'',asked.has(el.id)?el.querySelector('.feedback').textContent:'Ответ не проверен.','');
  }
  if(el===pad){
   md.push('### SHA-256 выдержки sample.json','','Эталон из комплекта','',indent(pad.dataset.sha),'');
   if(!log.length)md.push('Нет расчётов в браузере.','');
   for(const [i,t] of log.entries())md.push((i+1)+'. '+(t.edited?'Изменённая копия':'Копия исходника')+'  '+t.hash,'');
  }
 }
 const url=URL.createObjectURL(new Blob([md.join('\n')+'\n'],{type:'text/markdown;charset=utf-8'}));
 const progress=$('#answered'), draft=progress.value<progress.max;
 const file=draft?'mossecos-draft-'+progress.value+'-of-'+progress.max+'.md':'mossecos-report.md';
 const a=document.createElement('a');a.href=url;a.download=file;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),20000);
 const retry=$('#revisit')&&!$('#revisit').hidden;
 const note='Проверьте в загрузках '+file+'. '+(draft?'Это черновик. ':'')+(retry?'Есть замечания к ответам. ':'')+'Файл остаётся у вас.';
 $('#report-note').textContent=note;
 const info=event.currentTarget.nextElementSibling;
 if(info?.classList.contains('export-info'))info.textContent=note;
 else if(!event.currentTarget.closest('#report'))status(note+(writeOK?'':' Браузер ограничил хранение.'));
}
all('[data-export]').forEach(n=>n.onclick=exportWork);
$('#clear-work').onclick=()=>{
 if(!confirm('Стереть ответы и расчёты этого тренажёра в браузере? Скачанные файлы сохранятся.'))return;
 asked.clear();tested=false;patched=false;log=[];copy=raw.slice();mutated=false;
 for(const [el,v] of initial)if(el.type==='checkbox'||el.type==='radio')el.checked=v;else el.value=v;
 all('.feedback').forEach(e=>note(e,false,''));
 history();renderFile();
 try{localStorage.removeItem(skey);writeOK=true;status('Черновик очищен.')}catch{writeOK=false}
 renderProgress(false);$('#report-note').textContent=writeOK?'Черновик удалён.':'Поля очищены. Не удалось подтвердить очистку хранилища.';
};
init();
})();
