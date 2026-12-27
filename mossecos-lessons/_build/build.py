"""Generate the public pages from the selected course materials."""
import json,re,html,sys,hashlib
from pathlib import Path
from urllib.parse import urlparse
from html import escape as E
ROOT=Path(__file__).resolve().parents[1]
SRC=ROOT/'_src'
sys.path.append(str(ROOT.parent/'_PROJECT'))
import related_materials
domain='https://mossecos-lessons.pikov.expert/'
# Тема по времени суток: с 20:00 до 07:00 тёмная, днём светлая. Выбор кнопкой
# хранится в localStorage до ближайшей смены дня и ночи (07:00 или 20:00).
# Скрипт стоит в head до стилей, чтобы страница не мигала другой темой. Выбор в памяти
# (mem) нужен, только если localStorage недоступен; иначе источник - localStorage.
THEME="(function(){var K='ms-lesson-theme',r=document.documentElement;r.classList.add('js');function night(){var h=new Date().getHours();return h>=20||h<7}function until(){var d=new Date(),h=d.getHours();if(h>=20){d.setDate(d.getDate()+1);d.setHours(7,0,0,0)}else if(h<7)d.setHours(7,0,0,0);else d.setHours(20,0,0,0);return d.getTime()}var mem=null;function chosen(){if(mem&&mem.u>Date.now())return mem.t;try{var c=JSON.parse(localStorage.getItem(K)||'null');if(c&&(c.t==='dark'||c.t==='light')&&c.u>Date.now())return c.t}catch(e){}return null}try{localStorage.removeItem('ms-lesson-mode')}catch(e){}window.msTheme={paint:function(){r.dataset.mode=chosen()||(night()?'dark':'light')},flip:function(){var c={t:r.dataset.mode==='dark'?'light':'dark',u:until()};try{localStorage.setItem(K,JSON.stringify(c));mem=null}catch(e){mem=c}this.paint()}};window.msTheme.paint()})();"
def load(f):return json.loads((SRC/f).read_bytes())
def text(f):return (SRC/f).read_text('utf-8')
def out(path,data):
 f=ROOT/path
 if ROOT not in f.resolve().parents or f.is_symlink():raise ValueError(path)
 data=(data.strip()+'\n').encode()
 if f.exists() and data==f.read_bytes():return
 if '--check' in sys.argv:raise ValueError('Rebuild '+path)
 f.write_bytes(data)
def icon(key):
 paths={
 'sun':'<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M4.2 4.2l2.2 2.2m11.2 11.2 2.2 2.2M1 12h3m16 0h3m-3.2-7.8-2.2 2.2M6.4 17.6l-2.2 2.2"/>',
 'moon':'<path d="M20.9 13A9 9 0 0 1 11 3a9 9 0 1 0 9.9 10Z"/>',
 'menu':'<path d="M3 5.5h18M3 12h18M3 18.5h18"/>',
 'play':'<path d="M6 4.2 19.5 12 6 19.8Z" fill="currentColor"/>',
 'go':'<path d="M4 12h16m-6-6 6 6-6 6"/>',
 'next':'<path d="m9 5 7 7-7 7"/>','prev':'<path d="m15 5-7 7 7 7"/>',
 'time':'<circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l4 2.5"/>',
 'book':'<path d="M12 6v15m0-15C10.5 4 5 3.5 2 4v15c4-.5 7 0 10 2 3-2 6-2.5 10-2V4c-4-.5-8 0-10 2Z"/>',
 'full':'<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',
 'download':'<path d="M12 3v12M7 10l5 5 5-5M4 16v5h16v-5"/>',
 'close':'<path d="m5 5 14 14m0-14L5 19"/>',
 'zoom':'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5m-10.5-14v7M7 10.5h7"/>',
 'link':'<path d="M6 18 18 6M8 6h10v10"/>',
 'check':'<path d="m4 12 5 5L20 6"/>',
 'reset':'<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>',
 'disc':'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M6 12a6 6 0 0 1 6-6"/>',
 }
 return '<svg aria-hidden="true" class="i i-'+key+'" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths[key]+'</svg>'
pages={
 'index':('Как собрать свой дистрибутив Linux и проверить его безопасность','Учебный проект Виталия Пикова. Меняем строку в LibreOffice Writer, собираем MosSecOS на основе openSUSE и разбираем решения SAST и SCA.'),
 'stand':('Как устроена MosSecOS','От VS Code и Git до RPM, ISO и виртуальной машины. Конфигурация учебного стенда, реальные измерения и назначение каждой проверки.'),
 'lecture-1':('От требования до ISO','Первая лекция. Как провести правку через Git, Jenkins и локальную Open Build Service. Проверки Semgrep, Trivy и Dependency-Track на примере MosSecOS.'),
 'lecture-2':('Что проверять после сборки','Вторая лекция. Модульные, интеграционные и функциональные проверки, установка с ISO. Где в конвейере могут пригодиться DAST и фаззинг.'),
 'guide':('Три работы, один отчёт','Памятка слушателя. Где открыть задания, как проверить правку в Writer, сверить образ и сдать один отчёт по трём работам.'),
 'practice':('Практикум по безопасной разработке','Три занятия в браузере. Правка в Writer, проверка состава и обоснованное решение о выпуске по сохранённым данным MosSecOS.'),
 'campus':('Установка MosSecOS Campus','Учебная сборка MosSecOS для самостоятельной работы. Подготовка виртуальной машины, проверка образа, установка и упражнения без сети.'),
 'reference':('Словарь и источники','Термины сборки Linux и безопасной разработки, версии инструментов, материалы к занятиям и ответы на вопросы.'),
 'teachers':('Сценарий занятия','План преподавателя. Время показа, точки остановки, критерии проверки работ, разбор ответов и запасной сценарий без сети.')}
nav=[('index.html#day','Программа'),('stand.html','Стенд'),('index.html#talks','Лекции'),('practice.html','Практикум'),('campus.html','Установка'),('reference.html','Справочник')]
brand='<a class="brand" href="index.html" aria-label="MosSecOS. К началу"><img src="assets/mark.svg" width="43" height="43" alt=""><b>MosSecOS</b></a>'
def a(h,t,cl='',end=''):return f'<a href="{E(h)}" class="{cl}">{t}{icon(end) if end else ""}</a>'
def link(h,t):return a(h,E(t),'textlink','link' if h.startswith('https') else 'next')
def versioned(path):
 return path+'?v='+hashlib.sha256((ROOT/path).read_text('utf-8').encode()).hexdigest()[:12]

def page(name,body):
 title,desc=pages[name]
 t=E(title)+' · MosSecOS · Виталий Пиков'
 canonical=domain+('' if name=='index' else name+'.html')
 menu=''.join('<a href="'+h+'"'+(' aria-current="page"' if h.startswith(name+'.') and name!='index' or name.startswith('lecture') and '#talks' in h else '')+'>'+val+'</a>' for h,val in nav)
 schema={'@context':'https://schema.org','@type':'Course' if name=='index' else 'LearningResource','name':title,'url':canonical,'description':desc,'inLanguage':'ru','image':domain+'assets/cover.webp','author':{'@type':'Person','name':'Виталий Александрович Пиков','url':'https://pikov.expert/'},'provider':{'@type':'Person','name':'Пиков Виталий Александрович','url':'https://pikov.expert/'}}
 if name=='index':schema['timeRequired']='PT7H30M'
 if name.startswith('lecture'):schema['learningResourceType']='Лекция'
 css=''.join(f'<link rel="stylesheet" href="{versioned("assets/"+s+".css")}">' for s in ['site']+(['deck'] if name.startswith('lecture') else [])+(['lab'] if name=='practice' else [])+(['guide'] if name=='guide' else []))
 scripts=''.join(f'<script defer src="{versioned("assets/"+s+".js")}"></script>' for s in ['site']+(['deck'] if name.startswith('lecture') else [])+(['lab'] if name=='practice' else []))
 def installicons(doc):return re.sub(r'\{\{icon:([a-z]+)\}\}',lambda m:icon(m[1]),doc)
 body=installicons(body)
 if re.search(r'\{\{[a-z]',body):raise ValueError(re.findall(r'\{\{[^}]*\}\}',body)[:5])
 return f'''<!doctype html>
<html lang="ru" data-view="{name}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t}</title>
<meta name="description" content="{E(desc)}">
<meta name="author" content="Виталий Александрович Пиков">
<meta name="robots" content="index,follow">
<meta property="og:type" content="website">
<meta property="og:locale" content="ru_RU">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{E(desc)}">
<meta property="og:image" content="{domain}assets/cover.webp">
<meta property="og:url" content="{canonical}">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="{canonical}">
<link rel="icon" href="assets/mark.svg" type="image/svg+xml">
<link rel="preload" href="assets/golos.ttf" as="font" type="font/ttf" crossorigin>
<script>{THEME}</script>
{css}
<script type="application/ld+json">{json.dumps(schema,ensure_ascii=False,separators=(',',':'))}</script>
{scripts}
<!-- analytics begin -->
<script>
if(location.protocol==='https:'&&location.hostname==='mossecos-lessons.pikov.expert'&&document.documentElement.dataset.view!=='practice'&&!location.search.includes("offline=1")){{
(function(m,e,t,r,i,k,a){{m[i]=m[i]||function(){{(m[i].a=m[i].a||[]).push(arguments)}};m[i].l=1*new Date();k=e.createElement(t);a=e.getElementsByTagName(t)[0];k.async=1;k.src=r;a.parentNode.insertBefore(k,a)}})(window,document,'script','https://mc.yandex.ru/metrika/tag.js','ym');
ym(109116119,'init',{{ssr:true,webvisor:false,clickmap:false,trackLinks:false,accurateTrackBounce:true}});
}}
</script>
<!-- analytics end -->
</head>
<body>
<a class="skip" href="#main">К содержанию</a>
<header class="topbar"><div class="wrap top">{brand}
<nav id="links" aria-label="Разделы курса">{menu}</nav>
<div class="opts">
<button class="round tool" type="button" id="mode" title="Сменить тему" aria-label="Сменить тему">{icon("sun")}{icon("moon")}</button>
<button class="round tool" id="burger" aria-controls="links" type="button" aria-expanded="false" aria-label="Открыть меню">{icon("menu")}{icon("close")}</button>
</div></div></header>
<main id="main">
{body}
</main>
<footer><div class="wrap last"><div>{brand}<p>Автор курса<br><strong>Виталий Александрович Пиков</strong></p><a class="brand-back" href="https://pikov.expert/ru/">Все материалы автора {icon("link")}</a></div>
<div><strong>Занятия</strong><a href="lecture-1.html">От требования до ISO</a><a href="lecture-2.html">Проверки после сборки</a><a href="practice.html">Три практические работы</a></div>
<div><strong>Материалы</strong><a href="stand.html">Схема стенда</a><a href="campus.html">Установка Campus</a><a href="reference.html#sources">Первоисточники</a><a href="teachers.html">Преподавателю</a></div></div>
<div class="wrap closing"><span>Авторский учебный проект на основе openSUSE. Самостоятельная сборка для занятий.</span><a href="#main">В начало страницы</a></div></footer>
<dialog id="viewer" aria-label="Снимок системы"><div><button type="button" class="round" aria-label="Закрыть снимок" autofocus>{icon("close")}</button><img alt=""><p></p></div></dialog>
</body></html>'''
def intro(kicker,title,lead,actions=''):
 return f'<div class="intro"><div class="wrap"><div class="eyebrow">{kicker}</div><h1>{title}</h1><p>{lead}</p>{actions}</div></div>'
SCREEN_TEXT={
 "campus-boot": "Загрузчик MosSecOS со щитом на фоне Москвы. Выделена установка Campus 0.1.2.",
 "campus-confirm": "Предупреждение об удалении всех данных на /dev/vda. В диалоге выделено Yes, рядом есть кнопка No.",
 "campus-install": "Полоса переноса образа на диск почти заполнена. Установщик ещё работает.",
 "campus-verify": "Отдельный индикатор проверки данных после записи образа.",
 "campus-welcome": "Заставка MosSecOS при первом запуске с установленного диска.",
 "campus-setup": "Первая настройка GNOME. Русский язык отмечен в списке.",
 "campus-keys": "Окно выбора языка ввода с английской раскладкой США.",
 "campus-privacy": "На экране конфиденциальности выключено определение местоположения.",
 "campus-time": "Мастер часовых поясов с выбранной Москвой, UTC+3.",
 "campus-profile": "Пустая форма для имени и имени пользователя при первом входе.",
 "campus-ready": "Финальный экран мастера с кнопкой для начала работы в системе.",
 "campus-desk": "В обзоре GNOME внизу закреплены учебный браузер, файловый менеджер, Writer и терминал.",
 "campus-wall": "На фоне панорамы Москва-Сити видны надпись MosSecOS и щит с буквой М.",
 "campus-home": "Окно учебного браузера на рабочем столе GNOME. Внутри открыто локальное меню заданий.",
 "campus-web": "Три раздела на домашней странице браузера Campus. Можно изучить версию системы, меню Writer и обмен DNS.",
 "campus-version": "Первое задание в браузере Campus с командами для проверки версии ОС, пакетов и репозиториев.",
 "campus-work": "Задание «Где видна правка?» со строкой для Writer и начало задания в Wireshark.",
 "campus-dns": "Третье задание в браузере указывает, какой файл открыть в Wireshark и что сравнить.",
 "campus-menu": "Меню «Сервис» в Writer содержит пункт «Статистика группы МосСек…».",
 "campus-words": "Диалог Writer сообщает о семи словах, 41 знаке с пробелами и 35 без пробелов.",
 "campus-wire": "В списке Wireshark две строки с обменом DNS для writer.test.",
 "campus-reply": "Второй пакет содержит ответ на первый запрос, адрес 192.0.2.42 и интервал 24 мс.",
 "desktop": "Рабочий стол MosSecOS 0.1.1. На фоне видны башни и щит с буквой М.",
 "dt-full": "Подробности результата Dependency-Track в Jenkins. У сообщения указаны идентификатор и компонент.",
 "dt-inventory": "Jenkins связывает допуск SAST № 21 и SCA № 8. У Trivy 65 строк, у Dependency-Track 149. Выпуск заблокирован.",
 "dt-issues": "В представлении Dependency-Track открыта строка с идентификатором GHSA-8r27-mm5g-38ww.",
 "jenkins-issue": "В отчёте Semgrep отмечена запись учебного идентификатора в журнал, compile-writer.py, строка 85.",
 "jenkins-red": "В карточке SAST № 19 статус Blocked. Проверен 271 файл, исключено 60. Semgrep сообщил об одной проблеме.",
 "jenkins-sca": "Первые три этапа отмечены зелёным. Последний этап SCA gate во всех показанных строках завершился с отказом.",
 "jenkins-trend": "На графике Semgrep одна точка High над номером 19. У соседних запусков значение нулевое.",
 "obs-overview": "Обзор проекта для коммита becc783 в OBS. В списке один пакет mossecos-hello и результат succeeded для x86_64.",
 "obs-package": "Список из 14 файлов mossecos-hello, включая UI.po, compile-writer.py, WriterCommands.xcu и файл spec.",
 "trivy-full": "Подробности сообщения Trivy в интерфейсе Jenkins с идентификатором и названием компонента.",
 "trivy-issues": "В отчёте Trivy выделено сообщение GHSA-8r27-mm5g-38ww.",
 "writer-count": "Диалог статистики показывает 7 слов, 41 знак с пробелами и 35 без.",
 "writer-entire": "В документе Writer введена контрольная фраза и открыто меню «Сервис».",
 "writer-menu": "В меню «Сервис» виден пункт «Статистика группы МосСек…».",
 "writer-proof": "Окно Writer с исходной фразой и диалогом статистики. Получилось 7 слов и 41 знак с пробелами."
}
def fig(key,caption,alt=None,cls=''):
 alt=alt or SCREEN_TEXT[key]
 f='assets/screens/'+key+'.png'
 if not (ROOT/f).is_file():raise ValueError(f)
 return f'<figure class="frame {cls}"><a href="{f}" data-zoom aria-label="Увеличить. {E(alt)}"><img src="{f}" alt="{E(alt)}" loading="lazy">{icon("zoom")}</a><figcaption>{E(caption)}</figcaption></figure>'
def expand(doc):
 doc=re.sub(r'\[\[shot:([a-z0-9-]+)\|([^\]]+)\]\]',lambda m:fig(m[1],m[2]),doc)
 return doc
def section(label,title,intro=''):
 return '<div class="eyebrow">'+label+'</div><h2>'+title+'</h2>'+('<p class="lead">'+intro+'</p>' if intro else '')

def kitbutton(top=False):
 result=a('practice.html','Открыть задания','btn','book')
 if (SRC/'kit.json').exists():
  f=load('kit.json')
  assert re.fullmatch(r'[0-9a-f]{64}',f['hash']) and f['name']=='mossecos-kit-'+f['hash'][:12]+'.zip'
  mb=f"{f['bytes']/1000000:.1f}".replace('.',',')
  if top:
   return f"""<!-- download begin --><a class="btn outline" data-media="{f['name']}" data-sha256="{f['hash']}" title="Материалы дня без видео и ISO · ZIP, {mb} МБ" download>{icon('download')} Скачать материалы</a><!-- download end -->"""
  result=f"""<a class="btn" data-media="{f['name']}" data-sha256="{f['hash']}" download>Скачать без видео · ZIP, {mb} МБ{icon('download')}</a><noscript>Адрес архива <code>{domain}media/{f['name']}</code></noscript>"""
 if top:return ''
 return '<!-- kit begin -->'+result+'<!-- kit end -->'

def table(head,rows,label=''):
 return '<div class="scroll" tabindex="0" role="region" aria-label="'+E(label or head[0])+'"><table>'+('<caption>'+E(label)+'</caption>' if label else '')+'<thead><tr>'+''.join('<th scope="col">'+c+'</th>' for c in head)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+s+'</td>' for s in r)+'</tr>' for r in rows)+'</tbody></table></div>'
def index(kit):
 rows=[
 ('09:30','11:00','Лекция 1','От требования до ISO','Договоримся о смысле правки. Свяжем коммит, проверку кода, пакет, образ и его состав.','lecture-1.html'),
 ('11:00','11:10','Перерыв'),
 ('11:10','12:40','Лекция 2','Что проверять после сборки','Испытаем функцию и сопоставим её поведение с результатом в системе. Разберём место DAST и фаззинга в проекте.','lecture-2.html'),
 ('12:40','13:30','Обед'),
 ('13:30','15:00','Практика 1','Почему сборка не началась','Зададим критерии, изменим подпись, найдём строку в отчёте Semgrep и проверим исправление.','practice.html#work1'),
 ('15:00','15:10','Перерыв'),
 ('15:10','16:40','Практика 2','Что именно установлено','Проверим контрольную сумму, объясним числа в описи, сравним работу Writer с требованием.','practice.html#work2'),
 ('16:40','16:50','Перерыв'),
 ('16:50','18:20','Практика 3','Можно ли передать образ команде','Сопоставим семь сообщений двух анализаторов в трёх группах и подготовим ответ разработчику.','practice.html#work3')]
 agenda=''
 for r in rows:
  start,end,k=r[:3]
  rest=len(r)==3
  tag='rest' if rest else 'lesson'
  more='<p>'+k+'</p>' if rest else f'<div><div class="over">{k}</div><h3>{r[3]}</h3><p>{r[4]}</p></div>'+a(r[5],'К лекции' if 'Лекция' in k else 'К заданию','btn outline tight','next')
  agenda+=f'<article data-start="{start}" data-end="{end}" class="{tag}"><div class="time">{start}–{end}'+('' if rest else '<small>90 минут</small>')+'</div>'+more+'</article>\n'
 outcomes=table(['Что сможете сделать','Что проверить','Что сохранить','Признак верного решения','Основание'],[
 ['Объяснить остановку SAST','Два изменения в Git','Замечание к коду','Названы файл, строка и причина',a('reference.html#cwe','CWE-532')],
 ['Связать ISO с коммитом по отчёту','Сопоставить результаты сборки и проверить sample.json','Коммит и контрольные суммы','Изменение sample.json обнаружено. После восстановления хеш совпал',a('reference.html#ssdf','SSDF PS.3')],
 ['Проверить требование','Сверить текст и итог в Writer','Вход и результат','Проверены подпись, действие и подсчёт',a('reference.html#writer','Writer')],
 ['Обосновать решение','Разобрать семь строк SCA в трёх группах','Заключение для команды','Указаны применимость, пробелы, владелец и повторная проверка',a('reference.html#sca','CycloneDX, Dependency-Track')]],'Проверяемые результаты')
 return text('index.html').replace('{{agenda}}',agenda).replace('{{outcomes}}',outcomes).replace('{{kit}}',kit).replace('{{topzip}}',kitbutton(True))
heading=load('heading.json')
glueWords=set(heading['glue'])
def bind(label):
 words=label.split(' ')
 return ''.join(w+('' if i==len(words)-1 else '\u00a0' if w.lower() in glueWords else ' ') for i,w in enumerate(words))
def box(t,cls=''):return f'<div class="{cls}">{t}</div>'
def illustrate(s):
 kind=s['kind'];v=list(map(E,s['visual']))
 def dual(a,b):return '<span class="v-name">'+a+'</span><span class="v-desc">'+b+'</span>'
 if kind=='cover':
  return '<h2>'+E(bind(s['title']))+'</h2><p>'+v[2]+'</p><div class="cue-block"><span class="v-sig">'+v[1]+'</span><span>Безопасная разработка ПО</span></div>'
 if kind=='shot':
  key,caption,detail,*more=v
  path='assets/screens/'+key+'.png'
  if not (ROOT/path).exists():
   if 'draft' not in sys.argv:raise ValueError(path)
   return '<div class="placeholder">'+caption+'</div>'
  wide=key in ('jenkins-red','jenkins-issue','dt-inventory','obs-overview','trivy-issues','dt-issues')
  bits=dual(caption,detail)+('' if not more else '<span class="quote-line">'+more[0]+'</span>')
  return '<div class="v-img '+('wide' if wide else '')+'"><img loading="lazy" src="'+path+'" alt="'+E(s['visual'][1])+'">'+box(bits,'v-copy')+'</div>'
 if kind in ('pair','split','change'):
  return box(''.join(box('<span class="step-index">0'+str(i+1)+'</span>'+dual(v[2*i],v[2*i+1]),'paircell p'+str(i)) for i in [0,1]),'duo')
 if kind in ('metric','formula'):
  return box(box(v[0],'measure'+(' smaller' if len(v[0])>15 else ''))+box(v[1],'metric-info')+box(v[2],'metric-note'),'numeric')
 if kind=='chart':
  nums=[int(x.replace(' ','')) for x in v[1:-1:2]]
  return box(''.join('<div class="v-row"><div>'+label+'</div><div class="v-band"><i style="width:'+str(round(num*100/max(nums),2))+'%"></i></div><b>'+str(num)+'</b></div>' for label,num in zip(v[:-1:2],nums))+box(v[-1],"v-legend"),'v-bars')
 if kind in ('route','timeline'):
  return box(''.join(box(f'<span>0{i+1}</span><b>{E(bind(label))}</b>','step') for i,label in enumerate(s['visual'])),'route n'+str(len(v)))
 if kind in ('case','list','map','stack','table'):
  return box(''.join(box(f'<span>0{i+1}</span><strong>{item}</strong>','v-item') for i,item in enumerate(v)),'stripes')
 if kind=='code':
  return box(box(v[0],'c-label')+'<code>'+'\n'.join(v[1:])+'</code>','v-code')
 if kind=='question':
  return box('<div class="q-main">'+v[0]+'</div>'+box(''.join('<span>'+item+'</span>' for item in v[1:]),'q-reply'),'v-q')
 if kind=='quote':
  return box(box(v[0],'quote-main')+box(v[1],'quote-source'),'bigquote')
 raise ValueError(kind)
def canvas(s,num,count):
 ident=s['id'];kind=s['kind'];ch=s['chapter']
 night=kind in ('cover','code','quote','metric') or kind in ('map','question','formula','route','split') and ident%2==0
 paper='night' if night else 'chalk'
 key=s['visual'][0] if kind=='shot' else ''
 return f'''<section data-index="{ident}" data-type="{kind}" data-shot="{E(key)}" class="canvas {kind} {paper}" aria-label="Слайд {ident} из {count}">
<div class="slide-head"><span class="wordmark"><img src="assets/mark.svg" width="48" height="48" alt="">MosSecOS</span><span class="lec-title">Лекция {num:02}</span><span class="chapter-mark">Глава {ch:02} / 07</span></div>
{'' if kind=='cover' else '<h2>'+E(bind(s['title']))+'</h2>'}
<div class="visual">{illustrate(s)}</div>
<div class="slide-foot"><span>{E(s['section'])}</span><span class="folio">{ident:02} <b>/</b> {count}</span></div>
<i class="line" style="--pct:{round(100*ident/count,3)}%"></i>
</section>'''
def deck_html(num):
 items=load(f'lecture-{num}.json')
 return ''.join(canvas(s,num,len(items)) for s in items)
def render_draft(num):
 return '<!doctype html><html lang="ru"><meta charset="utf-8"><link rel="stylesheet" href="assets/site.css"><link rel="stylesheet" href="assets/deck.css"><style>body{width:1280px;height:720px;overflow:hidden}.canvas:not(.active){display:none}</style><title>MosSecOS</title><body>'+deck_html(num)+'</body></html>'

def timecode(t):
 t=int(t+.5);return f'{t//3600}:{t//60%60:02}:{t%60:02}' if t>=3600 else f'{t//60}:{t%60:02}'
def practice_track(n,film):
 key='practical-'+str(n)
 title='Практика '+str(n)+' · '+film['title']
 question=['Что доказывает проверка кода до сборки?','Как связать наблюдение в Writer с конкретным образом?','Какие сведения вы перенесёте в задачу разработчику?'][n-1]
 return (key,film,film['slides'],title,question)

def direct_address(label,movie):
 return f'<p><b>{E(label)}</b><br><code>{domain}{E(movie["url"])}</code></p>'

def no_script(num,media):
 direct=[]
 if num==1:
  combined=load('programme.json')
  direct.extend([direct_address('Все 5 подряд',combined['day']),direct_address('Обе лекции',combined['talks'])])
  direct.extend(direct_address(f'Лекция {n}',media['lecture-'+str(n)]) for n in (1,2))
  direct.extend(direct_address(f'Практика {n}',m) for n,m in enumerate(load('practicals.json').values(),1))
 else:direct.append(direct_address('Лекция 2',media['lecture-2']))
 return '<noscript><div class="direct-video">Чтобы смотреть без JavaScript, скопируйте адрес нужного видео в строку браузера.'+''.join(direct)+'</div></noscript>'

def programme(media,practice):
 combined=load('programme.json')
 singles=[media['lecture-1'],media['lecture-2']]+[practice['practical-'+str(i)] for i in range(1,4)]
 label=['Лекция 1','Лекция 2','Практика 1','Практика 2','Практика 3']
 nav=[];jump=[]
 for key,length,name,suffix in [('day',5,'Все 5 подряд',''),('talks',2,'Обе лекции','?play=talks'),('solo',1,'Только лекция 1','?play=solo')]:
  f=combined[key] if length>1 else singles[0]
  assert re.fullmatch(r'media/mossecos-[a-z0-9-]+[.]mp4',f['url'])
  assert re.fullmatch('[a-f0-9]{64}',f['sha256']) and f['sha256'][:12] in f['url']
  assert re.fullmatch('assets/[a-z0-9-]+[.]ru[.]vtt',f['subtitles'])
  assert abs(sum(m['duration'] for m in singles[:length])-f['duration'])<.0001
  nav.append(f'''<a href="lecture-1.html{suffix}#movie" data-play="{key}" data-count="{length}" data-file="{f['url'][6:]}" data-bytes="{f['bytes']}" data-digest="{f['sha256']}" data-sub="{versioned(f['subtitles'])}"><b>{name}</b><span>{timecode(f['duration'])}</span></a>''')
 for i,part in enumerate(label):
  start=sum(round(x['duration']*1000) for x in singles[:i])/1000
  jump.append(f'''<button type="button" data-chapter="{i}"><span>{timecode(start)}</span> {part}</button>''')
 return (f'''<nav class="play-choices" aria-label="Что воспроизвести">{''.join(nav)}</nav>''',
 f'''<div class="play-jumps" role="group" aria-label="Перейти к разделу видео">{''.join(jump)}</div>''')

def companion(items):
 assert items
 tracks=[]
 for name,movie,s,topic,finish in items:
  assert re.fullmatch('media/mossecos-[a-z0-9-]+[.]mp4',movie['url'])
  assert re.fullmatch('[a-f0-9]{64}',movie['sha256']) and movie['sha256'][:12] in movie['url']
  assert re.fullmatch('assets/[a-z0-9-]+[.]ru[.]vtt',movie['subtitles'])
  texts=[]
  for i,r in enumerate(s):
   starts=movie['phrases'][i]
   assert len(starts)==len(r['paragraphs'])>0 and starts[0]==movie['times'][i]
   texts.append([r['title'],r['paragraphs'],starts])
  tracks.append(dict(label=topic,name=name,film=movie['url'].split('/')[-1],words=texts,seconds=movie['duration'],cc=versioned(movie['subtitles']),question=finish))
 packed=json.dumps(tracks,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c').replace('>',r'\u003e').replace('&',r'\u0026')
 return f'''<div class="projection" hidden>
 <div class="projection-open"><button type="button" class="project-open">{icon('link')} Открыть видео в отдельном окне</button></div>
 <p class="pop-hint">Перенесите окно на второй монитор. В нём останутся видео и слайды, а здесь можно будет следить за текстом.</p>
 <p class="pop-help" role="status" hidden></p>
 <div class="speaker" hidden>
  <div class="speaker-top"><span class="speech-name"></span><strong class="speaker-state" role="status"></strong></div>
  <div class="speaker-main">
   <div class="speaker-console">
    <canvas class="speaker-view" width="960" height="540" role="img" aria-label="Текущий кадр"></canvas>
    <div class="speaker-clock"><span class="speaker-at">0:00</span><input type="range" min="0" max="1" value="0" step="0.05" class="speaker-time" aria-label="Позиция видео"><span class="speaker-end"></span></div>
    <div class="speaker-keys"><button type="button" class="show-prev" aria-label="Предыдущий слайд" title="Предыдущий слайд">{icon('prev')}</button><button type="button" class="show-play">Начать</button><button type="button" class="show-next" aria-label="Следующий слайд" title="Следующий слайд">{icon('next')}</button><button type="button" class="show-focus">К окну</button></div>
   </div>
   <div class="speech-note"><div class="speech-pos"></div><h3 class="speech-title"></h3><div class="speech-sentences"></div></div>
  </div>
  <div class="speaker-more"><p class="speech-extra"></p><button type="button" class="show-return">Вернуть на страницу</button></div>
 </div>
 <script type="application/json" class="speaker-data">{packed}</script>
 </div>'''
def show_lecture(num,media):
 items=[]
 for k in range(num,3):
  nm='lecture-'+str(k)
  if nm not in media:continue
  label='Лекция '+str(k)+' · '+pages[nm][0]
  q='Образ собрался. Каких доказательств ещё не хватает для выпуска?' if k==1 else 'Какой тест вы добавите первым и что он позволит проверить?'
  items.append((nm,media[nm],load(nm+'.json'),label,q))
 if num==1:
  for i,film in enumerate(load('practicals.json').values(),1):items.append(practice_track(i,film))
 return companion(items)

def lecture(num):
 name='lecture-'+str(num);ss=load(name+'.json')
 t=pages[name][0]
 media=load('media.json') if (SRC/'media.json').is_file() else {}
 signal=media.get(name)
 count=len(ss)
 pre,opening,follow,fname=('09:30–11:00','Возьмите надпись из меню «Сервис». Где искать доказательство, что её получил каждый новый пользователь? Начнём с экрана Writer, вернёмся к требованию и пройдём через Git, Jenkins и OBS.','Проверки после сборки','lecture-2.html') if num==1 else ('11:10–12:40','Вчера тест прошёл, сегодня пользователь открыл старое меню. Разберём, какие наблюдения связывают функцию, пакет и запущенную машину. Обсудим, где в этой цепочке нужны DAST и фаззинг.','Перейти к практикуму','practice.html')
 deck=deck_html(num)
 cues=signal['times'] if signal else None
 if cues:assert len(cues)==len(ss) and cues[0]==0 and all(x<y for x,y in zip(cues,cues[1:]))
 film=''
 if signal:
  options,jumps=programme(media,load('practicals.json')) if num==1 else ('','')
  vtt=signal['subtitles']
  assert re.fullmatch(r'media/mossecos-0[12]-[a-f0-9]{12}\.mp4',signal['url'])
  attrs='data-media="'+signal['url'][6:]+'" data-sha256="'+signal['sha256']+'"'
  film=f'''<!-- film begin --><div id="movie" class="movie">{options}<video controls preload="metadata" playsinline poster="assets/cover.webp" {attrs} aria-label="{E(t)}. Лекция с голосом Виталия Пикова"><track src="{versioned(vtt)}" kind="subtitles" label="Русский" srclang="ru"></video><div class="movie-info"><b>{timecode(signal['duration'])} &nbsp;·&nbsp; Видео 1080p</b>{no_script(num,media)}<a {attrs} download>{icon("download")} Скачать MP4 · {round(signal['bytes']/1048576)} МиБ</a><a href="{versioned(vtt)}" download>Субтитры</a><button type="button" class="textlink" id="to-slides">К слайду на этой минуте {icon('next')}</button></div>{show_lecture(num,media)}{jumps}</div><!-- film end -->'''
 head=intro(f'Лекция 0{num} &nbsp; / &nbsp; {pre} мск',t,opening,'<div class="actions">'+(('<!-- movie-link -->'+a('#movie','Выбрать видео' if num==1 else 'Смотреть лекцию','btn','play')+'<!-- /movie-link -->') if film else '')+a('#slides','Показать слайды','btn outline' if film else 'btn','full')+a('#text','Читать конспект','btn outline','book')+'</div>')
 ch=[s for s in ss if s['id']==1 or ss[s['id']-2]['chapter']!=s['chapter']]
 if len(ch)!=7:raise ValueError('chapters')
 jumps='';options='';notes='';links=''
 for s in ch:
  cid=s['chapter'];i=s['id'];label=E(s['section']);mini=f'{cid:02}';end=next((x['id']-1 for x in ch if x['chapter']==cid+1),len(ss))
  options+=f'<option value="{i}">{mini} · {label}</option>'
  jump=f'<button class="textlink" type="button" data-goto="{i}">Слайды {i}–{end} {icon("next")}</button>'
  at=f'<!-- film-link --><button type="button" class="seek" data-at="{cues[i-1]}" aria-label="Смотреть видео с {timecode(cues[i-1])}, слайд {i}">{icon("play")} {timecode(cues[i-1])}</button><!-- /film-link -->' if cues else ''
  jumps+=f'<article class="part-row"><b>{mini}</b><h3>{label}</h3>{at}{jump}<a href="#chapter-{cid}">Текст</a></article>'
  links+=f'<a href="#chapter-{cid}">{mini}. {label}</a>'
  notes+=f'<section class="chapter-body" id="chapter-{cid}"><div class="eyebrow">Глава {mini}</div><h2>{label}</h2>'
  for x in ss[i-1:end]:
   nid=x['id']
   watch=f'<!-- film-link --><button class="textlink" type="button" data-at="{cues[nid-1]}" aria-label="Смотреть видео с {timecode(cues[nid-1])}, слайд {nid}">{icon("play")} {timecode(cues[nid-1])}</button><!-- /film-link -->' if cues else ''
   body=' '.join(E(para) for para in x['paragraphs'])
   pic=fig(x['visual'][0],x['visual'][1]+'. '+x['visual'][2]) if x['kind']=='shot' and (ROOT/('assets/screens/'+x['visual'][0]+'.png')).is_file() else ''
   if x['kind']=='code':pic='<pre><code>'+E('\n'.join(x['visual'][1:]))+'</code></pre>'
   notes+=f'''<article class="note-body" id="slide-{nid}"><div class="note-title"><h3>{E(x['title'])}</h3><div>{watch}<button type="button" class="textlink" data-goto="{nid}">Слайд {nid}</button></div></div><p>{body}</p>{pic}</article>'''
  notes+='</section>'
 movie='<div class="wrap moviespace">'+film+'</div>' if film else ''
 route=f'<section class="block"><div class="wrap"><div class="eyebrow">В программе</div><h2>Семь глав</h2><p class="lead">Откройте нужное место или пройдите все {count} слайдов по порядку.</p><div class="chapter-parts">{jumps}</div></div></section>'
 projector=f'''<section class="paper block project" id="slides"><div class="wrap">
<div class="eyebrow">На экране</div><h2>Слайды лекции</h2>
<p class="lead">Листайте кнопками, стрелками на клавиатуре или свайпом. В полноэкранном режиме вернуться к странице можно клавишей Esc.</p>
<div class="cinema" tabindex="0" role="region" aria-label="Презентация, используйте стрелки влево и вправо">
<div class="screen"><div class="mat">{deck}</div></div>
<div class="remote"><button type="button" id="prev" class="round" aria-label="Предыдущий слайд">{icon("prev")}</button><span class="folio-now" aria-live="polite" aria-atomic="true"></span><button type="button" id="next" class="round" aria-label="Следующий слайд">{icon("next")}</button>
<select aria-label="Перейти к главе" id="chapter-jump">{options}</select>
<button type="button" id="maximize" class="round" aria-label="На весь экран" title="На весь экран">{icon("full")}</button></div></div>
<p class="lect-status"><a class="textlink" id="to-note" href="#slide-1">Текст этого слайда {icon('book')}</a><span id="now-title"></span></p>
</div></section>'''
 return head+movie+route+projector+f'''<section class="block" id="text"><div class="wrap"><div class="eyebrow">Конспект · Лекция 0{num}</div>
<div class="text-layout"><aside class="contents"><h2>По главам</h2>{links}<hr><a href="reference.html#sources">Источники и оговорки</a><a href="stand.html">Схема стенда</a><a href="#slides">Перейти к показу</a></aside><div>{notes}</div></div>
<div class="actions">{a(fname,follow,"btn","next")}{a('index.html#day','К расписанию','btn outline','time')}</div></div></section>'''

def stand():
 head=intro('История проекта &nbsp; / &nbsp; Домашняя лаборатория','Как устроена MosSecOS','Я собрал дома стенд, чтобы разобраться, как работает Open Build Service (OBS). На примере собственного дистрибутива на базе openSUSE я проследил путь одной правки от Git до рабочего стола и проверил, можно ли собрать образ без интернета.','<div class="actions"><button class="btn" type="button" id="start-tour" aria-haspopup="dialog" title="Около 6 минут. Листайте клавишами влево и вправо" hidden>'+icon('play')+' Показать 6 экранов</button>'+a('#map','Изучить схему','btn outline','next')+a('#runs','Журнал сборок','btn outline','go')+'</div>')
 runs=table(['Что запустили','Задание и номер','Результат','Как это проверить'],[
 ['Проверили первую правку','MosSecOS № 19','<b class="fore">Остановлено</b>','Коммит 167375fb, одна находка High.'],
 ['Приняли исправление','MosSecOS № 20 и № 21','<strong>Проверки пройдены</strong>','Коммит becc783d. На каждом запуске проверен 271 файл, исключено 60.'],
 ['Собрали пакет и ISO','Локальная OBS','<strong>Образ готов</strong>','ISO 0.1.1, файл с контрольной суммой и подписью, опись состава.'],
 ['Проверили состав','MosSecOS-SCA № 7','<b class="fore">Выпуск закрыт</b>','214 сообщений двух источников. Охват неполный.'],
 ['Повторили из VS Code','MosSecOS № 22, № 23 и MosSecOS-SCA № 8','<b class="fore">Выпуск закрыт</b>','Тот же ISO после проверки кода № 21. Получили прежние 214 сообщений без новой сборки.']
 ],'История изменения пункта Writer. У каждого задания своя нумерация.')
 return head+expand(text('stand.html').replace('{{runs}}',runs))


def rubric():
 return table(['Раздел','Баллы','Что проверяет преподаватель'],[(E(t),str(v),E(r)) for t,v,r in load("rubric.json")],'100 баллов за три работы')
def practice_movie(n):
 key='practical-'+str(n)
 films=load('practicals.json')
 film=films[key]
 row=practice_track(n,film)
 title=row[3]
 attrs=f'data-media="{film["url"][6:]}" data-sha256="{film["sha256"]}"'
 console=companion([row])
 return f'''<!-- practice-movie begin --><div class="practice-video"><div class="movie" id="video-{n}"><video controls preload="none" playsinline poster="assets/cover.webp" {attrs} aria-label="{E(title)}"><track src="{versioned(film['subtitles'])}" kind="subtitles" label="Русский" srclang="ru"></video><div class="movie-info"><b>{E(film['title'])} · {timecode(film['duration'])}</b><a {attrs} download>{icon("download")} Скачать MP4 · {round(film['bytes']/1048576)} МиБ</a><a href="{versioned(film['subtitles'])}" download>Субтитры</a><noscript><div class="direct-video">Скопируйте адрес в строку браузера.{direct_address(title,film)}</div></noscript></div>{console}</div></div><!-- practice-movie end -->'''
def practice():
 import base64,hashlib
 p=text('practice.html')
 lab=ROOT/'assets/lab'
 runs=json.loads((lab/'runs.json').read_bytes())
 sample=(lab/'sample.json').read_bytes()
 if hashlib.sha256(sample).hexdigest()!=runs['sample_sha256']:raise ValueError('sample.json')
 records=json.loads((lab/'observations.json').read_bytes())['records']
 codes=load("questions.json")
 def quiz(m):
  k=m[1]
  quest,opts,ok,ex=codes[k]
  rows=''.join(f'<label><input type="radio" name="check-{k}" value="{i}" data-answer="q-{k}"><span>{E(t)}</span></label>' for i,t in enumerate(opts))
  return f'<div class="quiz" id="quiz-{k}" data-correct="{ok}" data-hint="{E(ex)}"><fieldset><legend>{E(quest)}</legend>'+rows+'</fieldset><button type="button" class="btn tight outline" data-check>Проверить ответ</button><div class="feedback" aria-live="polite"></div></div>'
 def field(m):
  k,title,sub=m[1].split('|')
  return f'<div class="workfield"><label for="field-{k}">{E(title)}</label><small id="hint-{k}">{E(sub)}</small><textarea rows="4" id="field-{k}" aria-describedby="hint-{k}" data-answer="{k}" maxlength="2600" autocomplete="off" spellcheck="false"></textarea></div>'
 p=re.sub(r'\[\[q:([a-z0-9]+)\]\]',quiz,p)
 p=re.sub(r'\[\[field:([^]]+)\]\]',field,p)
 first=runs['chain'][0]
 vals=dict(sast=table(['№','Действие','Коммит','Файлы в охвате / вне','Замечания','Итог'],[(i,r['action'],'<code>'+r['commit'][:10]+'</code>',f"{r['scanned']} / {r['excluded']}",str(len(r['findings'])),E(r['status'])) for i,r in runs['sast'].items()],'MosSecOS. Как менялись результаты SAST'),
 jobs=table(['№ SCA','Режим','Допуск SAST','SHA-256 ISO, начало','Trivy + DT','Охват','Решение'],[(i,r['action'],str(r['sast']),'<code>'+r['iso'][:12]+'</code>',f"{r['trivy']} + {r['dt']}",r['coverage'],r['threshold']) for i,r in runs['scaJobs'].items()],'MosSecOS-SCA. Два запуска с одной сборкой'),
 cases=table(['Строка','Источник','Сообщение','Модуль','Версия','Уровень'],[(str(r['index']),r['tool'],E(r['id']),'<code>'+E(r['name'])+'</code>','<code>'+E(r['version'])+'</code>',r['severity'])for r in records],'Выдержка из объединённого реестра'),
 passport='<dl class="passport">'+''.join('<dt>'+k+'</dt><dd><code>'+E(v)+'</code></dd>'for k,v in [('Коммит',first['commit']),('Исходная ревизия пакета в OBS, srcmd5',runs['rpm_revision']),('Пакет','mossecos-hello-0.1.1-lp161.1.1'),('Исходная ревизия образа в OBS, srcmd5',runs['image_revision']),('SHA-256 внутреннего ISO 0.1.1',runs['iso'])])+'</dl>',
 samplehash=runs['sample_sha256'],sample=base64.b64encode(sample).decode('ascii'),rubric=rubric())
 for n in (1,2,3):vals['video'+str(n)]=practice_movie(n)
 for k,v in vals.items():p=p.replace('{{'+k+'}}',v)
 return intro('Три работы &nbsp; / &nbsp; 270 минут','От изменения в Writer до решения о выпуске','Вы измените строку, выясните, почему первая проверка остановила правку до сборки, сверите образ с описью и вернёте результат автору. Для работы достаточно браузера.','<div class="actions">'+a('#warm','Начать с первого вопроса','btn','next')+a('guide.html','Памятка слушателя','btn outline','book')+a('#report','К своему отчёту','btn outline','download')+'</div>')+expand(p)


def reference():
 terms=load('terms.json')
 links=load('sources.json')
 faq=load('faq.json')
 pubs=load('reading.json')
 top=intro('Материалы к занятиям','Словарь и источники','Найдите понятие, перейдите к месту в практикуме и сверьте вывод с документацией. Все числа стенда относятся к сохранённым запускам.')
 tabs='<div class="localnav"><nav class="wrap" aria-label="Справочник">'+''.join(a('#'+k,v) for k,v in [('gloss','Словарь'),('faq','Вопросы'),('sources','Документация'),('papers','Исследования')])+'</nav></div>'
 cards=''.join('<div data-term><dt>'+E(n)+'</dt><dd>'+E(t)+'<div>'+link(u,'К примеру' if not u.startswith('#') else 'Подробнее')+'</div></dd></div>' for n,t,u in terms)
 gloss='<section class="block" id="gloss"><div class="wrap">'+section('Словарь',str(len(terms))+' понятий')+'<div class="ref-search"><label for="term-search">Поиск по названию или смыслу</label><div><input type="search" id="term-search" placeholder="Например, состав или SCA" autocomplete="off"><button type="button" class="btn outline tight" id="clear">Очистить</button></div><p class="fine" id="count" role="status"></p></div><dl class="term-list">'+cards+'</dl></div></section>'
 answer='<section class="paper block" id="faq"><div class="wrap cols"><div>'+section('Семинар','Вопросы об установке и заданиях','Почему push принят, а выпуска нет? Что делать, если под рукой только браузер?')+'</div><div class="details">'+''.join('<details><summary>'+E(k)+'</summary><p>'+E(v)+'</p></details>' for k,v in faq)+'</div></div></section>'
 info='<section class="block" id="sources"><div class="wrap">'+section('Документация','Где проверить утверждение','Смотрите на версию и предмет документа. Номер запуска устанавливается по данным эксперимента. Назначение инструмента и ограничения метода можно проверить независимо.')
 info+='<div class="ref-jump">'+''.join(a('#'+k,'{0:02}'.format(i)+' '+n)for i,(k,n,*_) in enumerate(links,1))+'</div>'
 for i,(k,t,body,*refs) in enumerate(links,1):
  info+=f'<article class="ref-row" id="{k}"><span class="over">{i:02}</span><h3>{E(t)}</h3><div><p>{E(body)}</p><div class="ref-links">'+''.join(link(u,v) for v,u in refs)+'</div></div></article>'
 info+='</div></section>'
 papers='<section class="block paper" id="papers"><div class="wrap">'+section('Ко второй лекции','Четыре исследования','Какой именно вывод разрешают данные? Названия работ и DOI приведены для самостоятельного чтения.')+'<div class="grid2 up">'+''.join('<article class="study"><div class="over">'+E(who)+'</div><h3>'+E(t)+'</h3><p>'+E(body)+'</p>'+link('https://doi.org/'+doi,'DOI '+doi)+'</article>'for who,t,body,doi in pubs)+'</div></div></section>'
 return top+tabs+gloss+answer+info+papers


def teachers():
 plan=[
 ('Лекция 1. От требования до ISO',[
 ('09:30–09:35','Показать меню. Согласовать WR-04.','Один критерий от участника.'),
 ('09:35–10:40','Первая лекция и три остановки для обсуждения.','Участники называют момент проверки и её границу.'),
 ('10:40–10:55','Провести показ из пяти шагов по сохранённой сборке.','Файл, строка и два решения CI.'),
 ('10:55–11:00','Можно ли передать образ после успешного SAST?','Короткий ответ с аргументом. Перерыв до 11:10.')]),
 ('Лекция 2. Проверки после сборки',[
 ('11:10–11:15','Вернуться к действию Writer.','Предсказание результата.'),
 ('11:15–12:20','Вторая лекция с остановками. Отдельно отметить планируемые методы.','Участники связывают проверку с конкретным объектом.'),
 ('12:20–12:35','Сравнить проверку функции и установленного образа.','Решение по одному требованию и его границы.'),
 ('12:35–12:40','Назвать проверку, владельца и сохранённый результат.','Один пример из группы. Обед до 13:30.')]),
 ('Работа 1. Проверка изменения',[
 ('13:30–13:40','Открыть комплект и выбрать роли.','Входной вопрос и рабочий браузер.'),
 ('13:40–13:55','Сформулировать задачу и изменить UI.po в тренажёре.','Проверяемое требование.'),
 ('13:55–14:20','Найти замечание в запуске № 19.','Файл, строка, риск и комментарий.'),
 ('14:20–14:40','Выбрать исправление и прочитать историю SAST.','Команда сохранена, отладочные строки удалены.'),
 ('14:40–14:45','Узнать статус демонстрации.','Группа знает, какой запуск сейчас обсуждают.'),
 ('14:45–14:55','По сохранённому примеру сверить исправленный коммит и оба допуска.','Объяснение роли № 21.'),
 ('14:55–15:00','Скачать черновик.','Первая часть отчёта. Перерыв до 15:10.')]),
 ('Работа 2. Состав и поведение',[
 ('15:10–15:25','Найти исходную ревизию, пакет и хеш ISO.','Паспорт внутреннего образа.'),
 ('15:25–15:45','Проверить копию, заменить байт и повторить после восстановления.','Два разных хеша и объяснение проверки подписи.'),
 ('15:45–16:05','Сопоставить строки базы и компоненты.','Расчёт с единицами учёта.'),
 ('16:05–16:30','Повторить действие в Writer по снимкам или в Campus.','Три измерения и два вида проверок.'),
 ('16:30–16:40','Разделить доказанные свойства и неизвестные, сохранить результат.','Вторая часть отчёта. Перерыв до 16:50.')]),
 ('Работа 3. Решение и обратная связь',[
 ('16:50–17:00','Найти SCA № 7 и 8 и их связь с образом.','Правильный исходный допуск.'),
 ('17:00–17:15','Сравнить строки двух анализаторов.','Обоснованное объединение сообщений.'),
 ('17:15–17:35','Рассмотреть три ситуации в парах.','Три вывода с условием пересмотра.'),
 ('17:35–17:50','Найти пропуски анализа и вопросы о правах.','Список недостающих сведений.'),
 ('17:50–18:05','Оформить решение разработчику.','Аргумент, срок, владелец, условие повторения.'),
 ('18:05–18:15','Обменяться текстами и ответить на четыре вопроса.','Одна проверяемая поправка от напарника.'),
 ('18:15–18:20','Сохранить и передать отчёт.','Файл читается, локальные черновики удалены при необходимости.')])]
 def minutes(v):h,m=map(int,v.split(':'));return h*60+m
 parts=[]
 for i,(name,rows) in enumerate(plan):
  ticks=[tuple(map(minutes,r[0].split('–'))) for r in rows]
  assert all(a<b for a,b in ticks) and all(ticks[j][1]==ticks[j+1][0]for j in range(len(ticks)-1)) and ticks[-1][1]-ticks[0][0]==90
  parts.append('<details '+('open' if i==0 else '')+'><summary>'+rows[0][0][:5]+'–'+rows[-1][0][-5:]+' &nbsp; · &nbsp; '+name+'</summary>'+table(['Интервал','Действие','Что забирает группа'],rows)+'</details>')
 timetable2='<div class="details up">'+''.join(parts)+'</div>'
 def moment(n,i):
  media=load('media.json')[f'lecture-{n}']
  secs=int(media['times'][i-1]+0.5)
  title=load(f'lecture-{n}.json')[i-1]['title']
  return a(f'lecture-{n}.html#slide-{i}',f'{secs//60:02}:{secs%60:02} · {title}')
 stops=table(['Лекция','Остановка','Вопрос для группы'],[(str(n),moment(n,i),v)for n,i,v in [
 (1,28,'Если Git принял коммит, где ещё можно остановить его продвижение?'),(1,51,'Как сохранить новую подпись, исключив нежелательное сообщение?'),(1,90,'Что доказывает неизменный SHA-256 ISO при повторном чтении?'),
 (2,6,'Сколько знаков получится, если убрать пробелы, но сохранить точку?'),(2,65,'Что изменится в проверке, если загружен установочный носитель, а не установленная система?'),(2,98,'Как узнать, сколько времени выделить новому виду проверки на нашем оборудовании?')]],'Начало фрагмента от старта фильма')
 backup=table(['Ситуация','Действие','Что проверяем дальше'],[
 ('Нет сети','Локальный комплект, слайды и текст. Видеофайлы хранятся отдельно.','Переход между работами и экспорт.'),
 ('Нет виртуализации','Используйте снимки из задания, укажите, что это наблюдение по готовым материалам.','Тот же критерий поведения команды.'),
 ('Непонятно, какой диск стирается','Отмените установку, закройте ВМ. Перейдите к приложению со снимками.','Идентификация носителя до подтверждения.'),
 ('Участник не успевает','Оставьте по одному примеру на каждую причину, работайте в паре.','Доказательство, граница вывода, условие повтора.'),
 ('Недоступны браузерные вычисления','Проверьте sample.json в PowerShell или Linux по инструкции работы 2.','Оригинал, изменение и повторная сверка оригинала.'),
 ('Сборка не завершилась','Покажите фактический статус, затем вернитесь к сохранённым данным.','Отличие отсутствия результата от разрешения выпуска.'),
 ('Группа закончила раньше','Попросите сравнить сохранённую опись 0.1.1 и установленную Campus.','Различие между пакетами, ключами и компонентами Go.')])
 return intro('Материалы преподавателя','Как провести занятие','Две лекции, три практические работы и одна история изменения. Сценарий рассчитан на группу с разным опытом работы в Linux.')+expand(text('teachers.html').replace('{{timing}}',timetable2).replace('{{pauses}}',stops).replace('{{rubric}}',rubric()).replace('{{reserve}}',backup).replace('{{qkeys}}',''.join('<li><p>'+E(question)+'</p><p><strong>'+E(options[index])+'</strong> '+E(note)+'</p></li>' for question,options,index,note in load('questions.json').values())))

def download(f,label,style='btn outline tight'):
 name,sha=f['name'],f['hash']
 assert re.fullmatch(r'[0-9a-f]{64}',sha)
 assert re.fullmatch(r'mossecos-campus-012-[a-z0-9_-]+-'+sha[:12]+r'\.(iso|zip|json|sha256)',name)
 return f"""<!-- distribution begin --><a class="{style}" data-media="{name}" data-sha256="{sha}" download>{icon('download')}{E(label)}</a><noscript>Адрес файла <code>{domain}media/{name}</code></noscript><!-- distribution end -->"""

def distribution(d):
 f=d['iso']
 gib=f"{f['bytes']/2**30:.2f}".replace('.',',')
 amount=f"{f['bytes']:,}".replace(',',' ')
 return f"""<article class="card flow up iso-card" id="download"><div class="over">Образ Campus 0.1.2 &nbsp; / &nbsp; x86-64</div>
 <h3>Выберите пустой диск новой виртуальной машины</h3>
 <p>Установщик сотрёт все данные на выбранном диске.</p>
 <div class="actions">{download(f,'Скачать ISO · '+gib+' ГиБ','btn')}{download(d['sums'],'Контрольные суммы','btn outline')}{a('#sources','Найти исходники','textlink','go')}</div>
 <!-- campus-site -->
 <div class="vmhash"><strong>Файл</strong><code>{f['name']}</code><strong>Размер</strong><span>{amount} байт</span><strong>SHA-256</strong><code id="iso-digest">{f['hash']}</code></div>
 <button type="button" class="btn outline tight" data-copy="iso-digest">Скопировать SHA-256</button>
 </article>"""

def sources(d):
 rows=d['rows']
 ups=d['upstream']
 assert len(rows)==len({r[0] for r in rows})==981 and sum(t['count'] for t in ups)==614
 assert len(ups)==10 and {r[4] for r in rows}==set(range(10))
 titles=['Проект MosSecOS','Ядро Linux','LibreOffice']+['Система · '+str(i).zfill(2) for i in range(1,8)]+['Среда сборки']
 meta=json.dumps(dict(rows=rows,labels=titles),ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
 def size(f):return f"ZIP · {f['bytes']/1000000:.1f} МБ".replace('.',',')
 refs=[]
 for i,f in enumerate(ups,1):
  names=E(f['first']) if f['first']==f['last'] else E(f['first'])+' … '+E(f['last'])
  refs.append(f"""<div class="src-volume" id="src-{i}"><div><strong>{titles[i]}</strong><small>{names} · {f['count']} шт.</small></div>{download(f,titles[i]+' · '+size(f))}</div>""")
 volumes=''.join(refs)
 return f"""<section class="block" id="sources"><div class="wrap">
 <div class="eyebrow">Исходники &nbsp; / &nbsp; Campus 0.1.2</div>
 <h2>Из какого пакета эта программа?</h2>
 <p class="lead">Для трёх работ достаточно <a href="index.html#start">комплекта слушателя</a>. Этот раздел пригодится, если захотите посмотреть исходники. Для задания с меню Writer скачайте только архив проекта. Для установки в виртуальной машине достаточно самого <a href="#download">образа</a>.</p>
 <div class="src-box up">
 <article class="card flow" id="src-0"><div class="over">Проект MosSecOS &nbsp; / &nbsp; {E(d['revision'][:7])}</div>
 <h3>Найдите свою строку в Writer</h3>
 {download(d['project'],'Проект · '+size(d['project']),'btn')}
 <p>Откройте в редакторе <code>src/Packages/mossecos-hello/UI.po</code>. Найдите «Статистика группы МосСек…». Проверьте в <code>WriterCommands.xcu</code>, какую команду вызывает этот пункт. Как убедиться, что после переименования он по-прежнему считает слова?</p>
 <details><summary>Какие версии стоит сравнить</summary><p>В Campus установлен Writer 26.8.1.1. Для расширения использованы <code>UI.po</code> и <code>WriterCommands.xcu</code> из версии 26.8.3.1. Их происхождение указано в <code>writer-source.txt</code>. Проверить результат можно на <a href="#writer">строке из задания</a>.</p></details>
 </article>
 <div class="card flow src-search"><div class="over">Установленные пакеты &nbsp; / &nbsp; 981</div>
 <h3><label for="package-name">Где лежат исходники</label></h3>
 <p id="package-info">Введите имя из <code>rpm -qa --qf '%{{NAME}}\\n'</code> или выберите пример. Поиск работает без сети.</p>
 <input type="search" id="package-name" value="kernel-default" aria-describedby="package-info" autocomplete="off" spellcheck="false">
 <div class="src-examples"><button type="button" data-pkg="kernel-default">Ядро</button><button type="button" data-pkg="libreoffice-writer">Writer</button><button type="button" data-pkg="mossecos-hello">Меню</button><button type="button" data-pkg="mossecos-campus">Браузер</button></div>
 <div id="package-results" aria-live="polite" aria-atomic="true"></div>
 <noscript>Для поиска включите JavaScript или найдите пакет в файле catalog.json внутри архива проекта.</noscript>
 </div></div>
 <script type="application/json" id="source-table">{meta}</script>
 <div class="src-index card up"><h3>Архивы исходных RPM</h3>
 <p>В каталоге для каждого из 981 пакета указаны исходники и файл спецификации. 11 пакетов собраны в домашней OBS. Остальные 970 взяты из openSUSE. Один исходный пакет может дать несколько программ.</p>
 <p>В десяти архивах собраны 614 исходных RPM. Для ядра понадобятся оба файла из первого архива. В одном находится рецепт, в другом исходный код и патчи. Последний архив содержит 51 пакет, нужный только для сборки. Условия распространения указаны в самих пакетах и в README проекта.</p>
 {download(d['catalog'],'Каталог · JSON')}
 <details class="src-list"><summary>Все 10 архивов · 4,80 ГБ</summary>{volumes}</details>
 <p class="src-tail">Чтобы прочитать исходники, доступ к домашнему стенду не нужен. Для собственной сборки потребуется настроить OBS с репозиториями и исполнителем. В комплекте нет готовой копии сервера.</p>
 </div></div></section>"""

def campus():
 d=load('downloads.json')
 hero=intro('Установка &nbsp; / &nbsp; Приложение к практикуму','MosSecOS Campus','Установите учебную систему в новую виртуальную машину. Откройте браузер, найдите изменённый пункт в Writer и разберите два пакета в Wireshark. На снимках показана установка и проверка Campus 0.1.2.','<div class="actions">'+a('#download','Скачать ISO','btn','disc')+a('#sources','Исходники','btn outline','go')+a('#try','Посмотреть задания','btn outline','book')+'</div>')
 body=text('campus.html').replace('{{distribution}}',distribution(d)).replace('{{isofile}}',d['iso']['name']).replace('{{sources}}',sources(d))
 return hero+expand(body)

if __name__=='__main__':
 out('index.html',related_materials.apply(page('index',index(kitbutton())),'mossecos-lessons/index.html'))
 for n in (1,2):out(f'lecture-{n}.html',page(f'lecture-{n}',lecture(n)))
 out('stand.html',page('stand',stand()))
 out('guide.html',page('guide',text('guide.html').replace('{{topzip}}',kitbutton(True))))
 out('practice.html',page('practice',practice()))
 out('reference.html',page('reference',reference()))
 out('teachers.html',page('teachers',teachers()))
 out('campus.html',page('campus',campus()))
 if 'draft' in sys.argv:
  for n in (1,2):out('_build/film-'+str(n)+'.html',render_draft(n).replace('<meta charset="utf-8">','<meta charset="utf-8"><base href="../">'))
