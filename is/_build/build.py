"""Сборка is.pikov.expert: is/index.html, материалы примера и карта сайта.

python is/_build/build.py          собрать и записать
python is/_build/build.py --check  собрать и сравнить с файлами на диске, ничего не записывая

Коды выхода: 0 – всё сошлось, 1 – нашлось нарушение или файл на диске устарел.
"""
import html,json,os,re,sqlite3,sys
from html.parser import HTMLParser
from pathlib import Path
HERE=Path(__file__).resolve().parent; SITE=HERE.parent
sys.path.insert(0,str(HERE)); sys.dont_write_bytecode=True
import slides1,slides2,slides3,sources
sys.path.append(str(SITE.parent/'_PROJECT'))
import related_materials
from kit import S

UPDATED='2026-12-22'
LASTMOD='2026-12-27'  # карта сайта: последнее изменение страницы; UPDATED – редакция содержания курса
TITLE='Проектирование информационных систем: курсовая по шагам | РосНОУ'
DESC='Как выполнить курсовую по проектированию информационных систем: предметная область, ER-модель, нормализация, транзакции, интерфейс, сквозной пример с SQL и свежие исследования 2024–2026 годов.'
class Bad(Exception): pass
def need(ok,msg):
    if not ok: raise Bad(msg)
def read(name): return (HERE/name).read_text('utf-8').strip()

# ---- источники -------------------------------------------------------------
def linked(page,used):
    def one(m):
        key,_,label=m[1].partition('|')
        need(key in sources.S,f'неизвестный источник [[{key}]]')
        used.add(key); group,short,full,urls=sources.S[key]; label=label or short
        return f'<a href="{html.escape(urls[0])}">{label}</a>' if urls else label
    return re.sub(r'\[\[([^\]]+)\]\]',one,page)
SMALL=r'а|в|и|к|о|с|у|во|до|за|из|ко|на|не|ни|но|об|от|по|со|для|без|или|при|под|над|как|что|№|п\.|ст\.|ч\.'
def typeset(page):
    """Неразрывные пробелы после коротких слов и перед «%», номера ГОСТ одной строкой. Код и теги не трогаются."""
    out=[]; code=0
    for t in re.split(r'(<[^>]+>)',page):
        if t.startswith('<'):
            code+=bool(re.match(r'<(pre|code)\b',t))-bool(re.match(r'</(pre|code)\b',t))
        elif not code:
            for _ in 1,2: t=re.sub(rf'(?i)(?<![\w-])({SMALL}) (?=\S)','\\1\u00a0',t)
            t=re.sub(r'(?<=\d) (?=%)','\u00a0',t)
            t=re.sub(r'ГОСТ(?: Р)? \d[\d.]*-\d+',lambda m:f'<span class="nb">{m[0]}</span>',t)
        out.append(t)
    return ''.join(out)
def shown(url): return url.replace('https://','').replace('http://','')
def source_slide(used):
    out=''; listed=set()
    for g in sources.GROUPS:
        rows=[(k,v) for k,v in sources.S.items() if v[0]==g and k in used]
        need(rows,f'пустая группа источников: {g}')
        out+=f'<section><h3>{g}</h3><ul>'
        for k,(_,short,full,urls) in rows:
            local=lambda u: u.startswith('materials/')
            out+='<li>'+full+''.join('. '*(i==0)+' '*(i>0)+f'<a href="{html.escape(u)}">{"открыть файл" if local(u) else shown(u)}</a>' for i,u in enumerate(urls))+'</li>'
        out+='</ul></section>'; listed|={k for k,_ in rows}
    need(listed==used,f'источник не попал в список, проверьте его группу: {sorted(used-listed)}')
    return S('sources','Источники','Источники',f'<span class="kicker">Проверить самостоятельно</span>\n<h2>Источники</h2>\n<p class="lead">Все работы и документы, на которые ссылается страница. Рейтинги, версии программ и сроки поддержки проверены 22.12.2026.</p>\n<div class="src-groups" style="margin-top:28px">{out}</div>')

# ---- пример: SQL из слайдов обязан выполняться -----------------------------
def sql_file():
    return ('-- Автосервис: сквозной пример к курсовой по проектированию информационных систем\n'
     '-- https://is.pikov.expert/#example-1\n-- Имена, телефоны и номера вымышлены.\n-- Выполняйте в пустой базе. Проверено на PostgreSQL 17 и SQLite. В SQLite сначала выполните: PRAGMA foreign_keys = ON;\n-- Запрета менять цену после записи здесь нет: для него нужен триггер или права.\n\n-- 1. Таблицы\n'+slides2.DDL+
     '\n\n-- 2. Данные\n'+slides2.DATA+'\n\n-- 3. Клиент по телефону, затем его заказы. Подставьте найденный client_id\n'+slides2.FIND+'\n'+slides2.QUERY+
     '\n\n-- 4. Сумма заказа 101. Цена взята из позиции заказа, а не из прайса: ответ 3500\n'+slides2.SUM+
     '\n\n-- 5. Новый заказ с одной позицией. При ошибке выполните ROLLBACK вместо COMMIT.\n-- Цена берётся действующая: для заказа задним числом нужна история цен\n'+slides2.WRITE+
     '\n\n-- 6. База должна отказать. Уберите знаки комментария и выполняйте по одной команде\n'
     +'\n'.join(f'-- {why}\n-- {cmd}' for why,cmd in REFUSE)+'\n')
REFUSE=[('Мастера 99 нет: внешний ключ',"INSERT INTO order_item VALUES (102, 1, 1, 2000, 99);"),
 ('Услуга 3 в заказе 102 уже есть: составной первичный ключ',"INSERT INTO order_item VALUES (102, 3, 1, 1200, 1);"),
 ('Количество 0: CHECK',"INSERT INTO order_item VALUES (102, 2, 0, 1500, 1);"),
 ('Госномер повторяется: UNIQUE',"INSERT INTO car VALUES (3, 1, 'А001АА', 'Седан');")]
def check_sql():
    db=sqlite3.connect(':memory:',isolation_level=None); db.execute('PRAGMA foreign_keys=ON')
    db.executescript(slides2.DDL+slides2.DATA)
    need(db.execute(slides2.QUERY).fetchall()==slides2.RESULT,'запрос вернул не то, что стоит на слайде')
    need(db.execute(slides2.FIND).fetchall()==[(1,'Орлова Анна','А001АА')],'клиент по телефону не найден')
    need(db.execute(slides2.FIND.replace('00-01','00-02')).fetchall()==[(2,'Белов Пётр','В002ВВ')],'по второму телефону найден не тот клиент')
    need(not db.execute(slides2.QUERY.replace('client_id = 1','client_id = 2')).fetchall(),'у клиента без заказов нашлись заказы')
    need(not db.execute(slides2.FIND.replace('00-01','00-09')).fetchall(),'найден клиент с телефоном, которого нет')
    db.execute('UPDATE service SET price=2400 WHERE service_id=1')
    need(db.execute(slides2.SUM).fetchone()[0]==3500,'сумма заказа 101 изменилась вместе с прайсом')
    need(db.execute(slides2.SUM.replace('= 101','= 102')).fetchone()[0]==4800,'в сумме заказа 102 потеряно количество')
    db.executescript(slides2.WRITE)
    need(db.execute('SELECT status FROM repair_order WHERE order_id=103').fetchone()==('принят',),'статус по умолчанию не подставился')
    need(db.execute('SELECT price_in_order FROM order_item WHERE order_id=103').fetchone()[0]==2400,'цена не скопирована из прайса')
    for why,cmd in REFUSE:
        try: db.execute(cmd)
        except sqlite3.IntegrityError: continue
        raise Bad('база не отказала: '+why)
    # Та же транзакция со слайда, но мастера 99 нет: вторая команда падает, откат убирает первую.
    wrong=slides2.WRITE.replace('103','104').replace('service_id = 1), 1)','service_id = 1), 99)')
    need(wrong.count('104')==2 and ', 99)' in wrong,'транзакция на слайде изменилась, поправьте проверку отката')
    failed=False
    for cmd in filter(None,map(str.strip,wrong.split(';'))):
        try: db.execute(cmd)
        except sqlite3.IntegrityError: failed=True; break
    need(failed,'мастер, которого нет, записался')
    need(db.in_transaction,'в примере нет BEGIN: первая команда уже записана, откатывать нечего')
    db.execute('ROLLBACK')
    need(not db.execute('SELECT 1 FROM repair_order WHERE order_id=104').fetchone(),'после отката остался пустой заказ')

# ---- контраст ---------------------------------------------------------------
def ratio(a,b):
    def lum(h):
        v=[int(h[i:i+2],16)/255 for i in (1,3,5)]
        f=lambda x: x/12.92 if x<=.03928 else ((x+.055)/1.055)**2.4
        return .2126*f(v[0])+.7152*f(v[1])+.0722*f(v[2])
    a,b=sorted((lum(a),lum(b)),reverse=True); return (a+.05)/(b+.05)
def over(bg,layer):
    # цвет фона под линиями сетки: на пересечении лежат два слоя
    r,g,b,a=layer; v=[int(bg[i:i+2],16) for i in (1,3,5)]
    for _ in 1,2: v=[x*(1-a)+y*a for x,y in zip(v,(r,g,b))]
    return '#'+''.join(f'{round(x):02x}' for x in v)
def check_contrast(css):
    blocks=[css[:css.index('@media')],css[css.index(':root[data-mode="dark"]'):].split('}')[0]]
    base={}
    for name,b in zip(('день','ночь'),blocks):
        base={**base,**dict(re.findall(r'--([\w-]+):(#[0-9a-f]{6})',b))}
        grid=re.search(r'--grid:rgba\((\d+),(\d+),(\d+),([\d.]+)\)',b); need(grid,f'{name}: не найдена сетка фона')
        grid=(*map(int,grid.groups()[:3]),float(grid[4]))
        for bg in ('bg1','bg2'): base[bg]=over(base[bg],grid)
        for fg,bg,least in (('ink','bg1',4.5),('ink','bg2',4.5),('ink','card',4.5),('soft','bg1',4.5),('soft','bg2',4.5),('soft','card',4.5),('gold','card',4.5),('gold','bg2',4.5),('chip-ink','chip',4.5),('gold','bg1',3)):
            need(ratio(base[fg],base[bg])>=least,f'{name}: контраст {fg} на {bg} = {ratio(base[fg],base[bg]):.2f}, нужно {least}')

# ---- страница ---------------------------------------------------------------
def page():
    used=set(); body=[]
    ready=[S(s.id,s.title,s.part,linked(s.html,used)) for s in slides1.PART1+slides2.PART2+slides3.PART3]
    last=S(*slides1.LAST[:3],linked(slides1.LAST.html,used))
    lost=set(sources.S)-used
    need(not lost,f'источники есть в списке, но на слайдах не названы: {sorted(lost)}')
    every=ready+[source_slide(used),last]; total=len(every)
    for n,s in enumerate(every,1):
        h=re.search(r'<h[12]>',s.html); need(h,f'{s.id}: нет заголовка')
        inner=typeset(s.html.strip().replace(h[0],h[0][:-1]+f' id="{s.id}-title">',1))
        body.append(f'<section class="slide" id="{s.id}" aria-labelledby="{s.id}-title">\n<div class="slide-inner">\n{inner}\n</div>\n<div class="slide-foot"><span>Слайд {n:02d} / {total}</span><span>{s.title}</span></div>\n</section>')
    parts={}
    for s in every: parts.setdefault(s.part if s.part and s.part!='Источники' else 'Справка',[]).append(s)
    menu=''.join(f'<section><h3>{p}</h3><ul>'+''.join(f'<li><a href="#{s.id}">{s.title}</a></li>' for s in v)+'</ul></section>' for p,v in parts.items())
    schema={'@context':'https://schema.org','@type':'Course','name':'Проектирование информационных систем','description':DESC,'url':'https://is.pikov.expert/','inLanguage':'ru','dateModified':UPDATED,'provider':{'@type':'CollegeOrUniversity','name':'Российский новый университет'},'author':{'@type':'Person','name':'Виталий Александрович Пиков'}}
    css=read('page.css'); check_contrast(css)
    return f'''<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>{read('theme.js')}</script>
<title>{TITLE}</title>
<meta name="description" content="{DESC}">
<meta name="author" content="Виталий Александрович Пиков">
<link rel="canonical" href="https://is.pikov.expert/">
<meta property="og:title" content="{TITLE}">
<meta property="og:description" content="{DESC}">
<meta property="og:type" content="article">
<meta property="og:url" content="https://is.pikov.expert/">
<meta property="og:image" content="https://pikov.expert/photo.jpg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800;900&amp;display=swap" rel="stylesheet">
<style>
{css}
</style>
<script type="application/ld+json">{json.dumps(schema,ensure_ascii=False,separators=(',',':'))}</script>
<!-- Yandex.Metrika counter -->
<script>
if(location.protocol==='https:'&&location.hostname==='is.pikov.expert'){{
(function(m,e,t,r,i,k,a){{m[i]=m[i]||function(){{(m[i].a=m[i].a||[]).push(arguments)}};m[i].l=1*new Date();k=e.createElement(t);a=e.getElementsByTagName(t)[0];k.async=1;k.src=r;a.parentNode.insertBefore(k,a)}})(window,document,'script','https://mc.yandex.ru/metrika/tag.js?id=109116119','ym');
ym(109116119,'init',{{ssr:true,webvisor:false,clickmap:false,trackLinks:true,accurateTrackBounce:true}});
}}
</script>
<!-- /Yandex.Metrika counter -->
</head>
<body>
<a class="skip" href="#slide-1">К содержанию</a>
<div class="progress" id="progress"></div>
<header class="topbar" id="topbar">
<a class="brand" href="#slide-1" aria-label="Российский новый университет, к титульному слайду"><img src="logo/Логотип-02.svg" alt="" width="58" height="58"><span>Российский новый университет</span></a>
<nav class="nav" aria-label="Навигация по странице">
<a class="brand-back site-home-link" href="https://pikov.expert/ru/">← Все материалы</a>
<a id="openContents" href="#slide-2" aria-label="Содержание"><span class="t">Содержание</span><span class="ic" aria-hidden="true">☰</span></a>
<button type="button" class="sq needs-js wide-only" id="prevSlide" aria-label="Предыдущий слайд" title="Предыдущий слайд">↑</button>
<button type="button" class="sq needs-js wide-only" id="nextSlide" aria-label="Следующий слайд" title="Следующий слайд">↓</button>
<a class="sq wide-only" href="#slide-18" aria-label="Контакты" title="Контакты">✉</a>
<button type="button" class="sq needs-js" id="mode" aria-label="Включить тёмную тему">☾</button>
</nav>
</header>
<main class="slides" id="main">
{chr(10).join(body)}
</main>
<dialog id="contents" aria-labelledby="contents-title">
<div class="dlg-head"><h2 id="contents-title">Содержание</h2><button type="button" aria-label="Закрыть содержание">✕</button></div>
<div class="dlg-cols">{menu}</div>
</dialog>
<script>
{read('page.js')}
</script>
</body>
</html>
'''
class Links(HTMLParser):
    def __init__(self): super().__init__(); self.ids=[]; self.refs=[]
    def handle_starttag(self,tag,attrs):
        for k,v in attrs:
            if k=='id': self.ids.append(v)
            if k in ('href','src') and v: self.refs.append(v)
    handle_startendtag=handle_starttag
def check_page(p):
    from urllib.parse import unquote
    got=Links(); got.feed(p); ids,refs=got.ids,got.refs; need(ids and refs,'на странице не нашлось ни id, ни ссылок')
    need(len(ids)==len(set(ids)),'повторяются id: '+str({i for i in ids if ids.count(i)>1}))
    for u in refs:
        if u.startswith('#'): need(unquote(u[1:]) in ids,f'ссылка в никуда: {u}')
        elif not re.match(r'https?://',u): need((SITE/unquote(u)).is_file() or u=='materials/avtoservis.txt',f'нет файла {u}')
    order=re.findall(r'<section class="slide" id="([^"]+)"',p)
    need(order[:17]==[f'slide-{i}' for i in range(1,18)] and order[-1]=='slide-18','нарушен порядок прежних слайдов')
    need(re.findall(r'Слайд (\d+) / (\d+)',p)==[(f'{i:02d}',str(len(order))) for i in range(1,len(order)+1)],'сбилась нумерация')
    text=html.unescape(re.sub(r'<[^>]+>',' ',re.sub(r'<(script|style|header|pre)\b.*?</\1>','',p,flags=re.S)))
    for bad in ('—','→','[[',']]','  .'): need(bad not in text,f'в тексте осталось «{bad}»: …{text[max(0,text.find(bad)-40):text.find(bad)+20]}…')
    need(not re.search(r'ФСТЭК(?! России)',text),'«ФСТЭК» без «России»')
    return len(order)
def main():
    checking='--check' in sys.argv
    need(set(sys.argv[1:])<={'--check'},'неизвестный ключ')
    check_sql(); p=related_materials.apply(page(),'is/index.html'); n=check_page(p)
    files={SITE/'index.html':p,SITE/'materials/avtoservis.txt':sql_file(),
     SITE/'sitemap.xml':f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>https://is.pikov.expert/</loc>\n    <lastmod>{LASTMOD}</lastmod>\n  </url>\n</urlset>\n'}
    for f,data in files.items():
        old=f.read_bytes().replace(b'\r\n',b'\n').decode('utf-8') if f.exists() else None
        if old==data: continue
        need(not checking,f'{f.relative_to(SITE)} устарел: запустите is/_build/build.py')
        tmp=f.with_name(f'{f.name}.{os.getpid()}.tmp')
        try: tmp.write_text(data,'utf-8',newline='\n'); tmp.replace(f)
        finally: tmp.unlink(missing_ok=True)
    print(f'{"сверено" if checking else "собрано"}: слайдов {n}, источников {len(sources.S)}, файлов {len(files)}')
if __name__=='__main__':
    sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
    try: main()
    except (Bad,related_materials.RelatedError) as e: print('ОШИБКА:',e,file=sys.stderr); sys.exit(1)
    except sqlite3.Error as e: print('ОШИБКА: SQL примера не выполняется:',e,file=sys.stderr); sys.exit(1)
