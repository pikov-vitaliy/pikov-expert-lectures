"""Build the stand-alone handout from the catalogue allowlist."""
import argparse, hashlib, io, json, re, zipfile
from pathlib import Path, PurePosixPath

base = Path(__file__).resolve().parents[1]
registry = json.loads((base.parent / '_PROJECT' / 'lectures.json').read_bytes())
entry, = (row for row in registry['lectures'] if row['folder'] == base.name)
readme = """MosSecOS. Как собрать Linux и проверить его безопасность

Распакуйте архив целиком. Откройте index.html в Firefox или Microsoft Edge.
Сохраните папки assets и notes рядом со страницами. Для заданий включите JavaScript.

Для практикума откройте памятку guide.html или notes/12-guide.md.
Начните с раздела «Перед началом» на странице practice.html и вопроса о Git.
Если занимаетесь сами, ждать времени из расписания не нужно.
Ответы с сайта не переносятся в распакованную копию. Работайте в одном месте.

Для чтения в редакторе откройте README.md. Отдельный бланк отчёта лежит в notes/06-report.md.

В лекциях выберите «Показать слайды» или «Читать конспект».
После каждой работы сохраняйте копию отчёта. Если в имени файла есть draft,
остались пропуски. Сдаётся один итоговый файл .md с тремя работами и расчётами
хеша. Передайте его преподавателю согласованным способом.
Не пишите в отчёте персональные данные, пароли и адреса рабочих систем.

Задания можно выполнить без сети, без установки Linux и без доступа к серверам.
Для просмотра видео и перехода к внешним источникам понадобится подключение.
В архиве нет установочного образа, видеозаписей и исходных пакетов системы.
Учебная сборка для самостоятельной установки описана в campus.html.

Онлайн-версия курса
https://mossecos-lessons.pikov.expert/
"""

def offline(text):
    text = re.sub(r'(assets/[a-z]+\.(?:css|js))\?v=[0-9a-f]{12}',r'\1',text)
    text = text.replace('lecture-1.html?play=solo#movie','lecture-1.html').replace('lecture-1.html#movie','lecture-1.html')
    text = text.replace('Смотреть все 5 подряд','Открыть первую лекцию')
    for tag in ('analytics', 'film', 'practice-movie', 'distribution', 'download'):
        text = re.sub('<!-- '+tag+' begin -->.*?<!-- '+tag+' end -->', '', text, flags=re.S)
    for tag in ('movie-link', 'film-link'):
        text = re.sub('<!-- '+tag+' -->.*?<!-- /'+tag+' -->', '', text, flags=re.S)
    text = re.sub('<!-- kit begin -->.*?<!-- kit end -->',
                  '<a class="btn" href="practice.html">Открыть задания</a>', text, flags=re.S)
    text = text.replace('<!-- campus-site -->', '<p>Скачайте ISO и исходники на <a href="https://mossecos-lessons.pikov.expert/campus.html#download">странице Campus</a>. Поиск по пакетам ниже работает и в этой копии.</p>').replace('>Скачать ISO<', '>Проверить ISO<')
    assert not re.search(r'(?:mc\.yandex|<video|<track|data-at=|href="#movie"|(?:href|src)="(?:[^"]*/)?media/|\.mp4|/metrika/)', text), 'Online element'
    return text.encode()


from html.parser import HTMLParser
import base64

# Only the fixed, generated HTML of the course pages is parsed.
# Native Markdown generation keeps the archive reproducible with Python alone.
class Part:
    def __init__(self,tag,attrs):
        self.tag=tag
        self.props=dict(attrs)
        self.parts=[]
    def text(self):
        return ''.join(s if isinstance(s,str) else s.text() for s in self.parts)
    def walk(self,tag):
        for s in self.parts:
            if isinstance(s,Part):
                if s.tag==tag:
                    yield s
                yield from s.walk(tag)
    def get(self,name):
        return self.props.get(name) or ''
    def has(self,name):
        return name in self.get('class').split()

class CoursePage(HTMLParser):
    def __init__(self,raw):
        super().__init__()
        self.top=Part('root',[])
        self.stack=[self.top]
        self.ids={}
        self.feed(raw.decode('utf8'))
        self.close()
    def handle_starttag(self,tag,attrs):
        p=Part(tag,attrs)
        if p.get('id'):
            self.ids[p.get('id')]=p
        self.stack[-1].parts.append(p)
        if tag not in 'br img meta link input source track area base col embed hr param wbr'.split():
            self.stack.append(p)
    def handle_data(self,s):
        self.stack[-1].parts.append(s)
    def handle_endtag(self,tag):
        for i in range(len(self.stack)-1,0,-1):
            if self.stack[i].tag==tag:
                self.stack[i:]=[]
                break

def spaces(s):
    return re.sub(r'\s+',' ',s).strip()

def clean(s):
    s=re.sub(r' *\n *','\n',s.replace('\xa0',' '))
    return re.sub(r'\n{3,}','\n\n',s).strip()+'\n'

def link(path,caption):
    if path.startswith(('https://','http://')):
        dest=path
    else:
        dest='../'+path
    return '['+caption+']('+dest.replace(' ','%20').replace('(','%28').replace(')','%29')+')'

def content(p,file):
    if isinstance(p,str):
        return re.sub(r'\s+',' ',p)
    k=p.tag
    if p.get('for')=='term-search':
        return 'Поиск по названию или смыслу доступен в '+link('reference.html','словаре')+'.'
    if p.get('for')=='package-name':
        return spaces(p.text())
    if p.get('id')=='package-info':
        return 'Откройте '+link('campus.html#package-name','каталог пакетов')+'. Введите имя установленного пакета или выберите пример. Поиск работает без сети.'
    if k in ('script','noscript','svg','style','progress','input','button','textarea','output','select','dialog','nav','template') or any(p.has(v) for v in ('labstatus','feedback','actions','pop-help','chooser','copy-status')):
        return ''
    if p.has('quiz'):
        rows=[spaces(n.text()) for n in p.walk('label')]
        label=spaces(next(p.walk('legend')).text())
        return '\n\n**'+label+'**\n\n'+'\n'.join('- [ ] '+z for z in rows)+'\n\n'
    if p.has('workfield'):
        return '\n\n**В отчёт.** '+spaces(next(p.walk('label')).text())+' '+spaces(next(p.walk('small')).text())+'\n\n'
    if p.has('workbench'):
        return '\n\nОткройте копию '+link('assets/lab/label.txt','фрагмента перевода')+' или '+link('practice.html#work1','тренажёр')+'. В файле `label.txt` меняйте только русский текст в кавычках у `msgstr`. Имя команды хранится отдельно, в `WriterCommands.xcu`. Впишите в отчёт, какую подпись выбрали и почему оставили действие `.uno:WordCountDialog`. В тренажёре действие видно рядом с подписью. Там нажмите «Проверить правку».\n\n'
    if p.has('hashpad'):
        return '\n\nВ '+link('practice.html#work2','тренажёре')+' нажмите «Вычислить SHA-256». Сравните результат с эталоном. Выберите «Изменить один байт», повторите проверку, затем «Восстановить» и проверьте снова. Локальный '+link('assets/lab/sample.json','sample.json')+' останется прежним.\n\n'
    if k=='pre':
        s=p.text().strip()
        if list(p.walk('del')) and list(p.walk('ins')):
            s='\n'.join(n.text().strip() for tag in ('del','ins')for n in p.walk(tag))
        return '\n\n```text\n'+s+'\n```\n\n' if s else ''
    if k=='table':
        tbl=[]
        for tr in p.walk('tr'):
            row=[spaces(content(s,file)).replace('|',r'\|') for s in tr.parts if isinstance(s,Part)and s.tag in ('th','td')]
            if row:
                tbl.append(row)
        if not tbl:
            return ''
        count=max(len(v)for v in tbl)
        tbl.insert(1,['---']*count)
        return '\n\n'+'\n'.join('| '+' | '.join(v+['']*(count-len(v)))+' |' for v in tbl)+'\n\n'
    if k=='img':
        return '\n\n!'+link(p.get('src'),p.get('alt')or 'Снимок экрана')+'\n\n'
    if k=='br':
        return '  \n'
    s=''.join(content(n,file)for n in p.parts)
    if not s.strip():
        return ''
    if k=='a':
        target=p.get('href')
        if not target or target.endswith('.png') or '![' in s:
            return s
        return link(file+target if target.startswith('#') else target,spaces(s))
    if k in ('h2','h3','h4','h5','h6','summary'):
        return '\n\n'+('#'*int(k[1])if k.startswith('h')else '####')+' '+spaces(s)+'\n\n'
    if k in ('article','section','div','aside','figure','details','dd','fieldset','ol','ul','dl','p','header','blockquote'):
        return '\n\n'+s.strip()+'\n\n'
    if k in ('dt','legend','figcaption'):
        return '\n\n**'+spaces(s)+'**\n\n'
    if k=='li':
        return '\n- '+s.strip()+'\n'
    if k=='label':
        return '\n- [ ] '+spaces(s)+'\n'
    if k in ('span','small','strong','b','mark','time','em','i','sup'):
        return ' '+s.strip()+' '
    if k=='code':
        return "`"+spaces(s)+"`"
    return s

def lessons(files):
    def src(f):
        return json.loads((base/'_src'/(f+'.json')).read_bytes())
    def write(path,s):
        assert path not in files
        files[path]=clean(s).encode('utf-8')
    pages={key:CoursePage(files[key+'.html'])for key in ('practice','stand','campus','reference','index','teachers','guide')}
    plan=[
        ('00-plan','Расписание и порядок работы','index.html'),
        ('01-lecture','От требования до ISO','lecture-1.html'),
        ('02-lecture','Что проверять после сборки','lecture-2.html'),
        ('03-code','Практика 1. Требование, правка и SAST','practice.html#work1'),
        ('04-iso','Практика 2. Состав и проверка образа','practice.html#work2'),
        ('05-sca','Практика 3. Разбор сообщений SCA','practice.html#work3'),
        ('06-report','Бланк отчёта','practice.html#report'),
        ('07-rubric','Проверка работы и оценка','practice.html#grade'),
        ('08-stand','Домашний стенд и журнал сборки','stand.html'),
        ('09-reference','Словарь, вопросы и источники','reference.html'),
        ('10-campus','Установка Campus в виртуальную машину','campus.html'),
    ]
    def note(i,s):
        name,title,page=plan[i]
        nav='[Комплект дня](../README.md) · '+link(page,'Открыть страницу')
        if i+1<len(plan):
            nav+=' · [Дальше]('+plan[i+1][0]+'.md)'
        write('notes/'+name+'.md','# '+title+'\n\n'+nav+'\n\n'+s+'\n\n'+nav)
    def sections(key,ids=None):
        pg=pages[key]
        nodes=[pg.ids[x] for x in ids] if ids else list(pg.ids['main'].walk('section'))
        result=''.join(content(sec,key+'.html') for sec in nodes)
        chunks=result.split('```')
        for i in range(0,len(chunks),2):
            s=re.sub(r'[ \t]{2,}',' ',chunks[i])
            chunks[i]=re.sub(r' +(?=[,?!)»]|[.](?:\s|$))','',s)
            chunks[i]=chunks[i].replace(')[',') · [')
        return '```'.join(chunks)
    def put_asset(name,s):
        assert 'assets/lab/'+name not in files
        files['assets/lab/'+name]=s
    put_asset('label.txt','msgid "~Word Count..."\nmsgstr "Подсчитать слова в отчёте…"\n'.encode('utf8'))
    put_asset('writer.txt',b'MosSecOS was built offline using our OBS.')
    # The same two synthetic DNS frames are preinstalled in Campus.
    pc=base64.b64decode('1MOyoQIABAAAAAAAAAAAAP//AAABAAAAgACSZQAAAABHAAAARwAAAAIAAAAAUwIAAAAAEAgARQAAOQABQABAEbZzwAACCsAAAjXMygA1ACUW7E1TAQAAAQAAAAAAAAZ3cml0ZXIEdGVzdAAAAQABgACSZcBdAABXAAAAVwAAAAIAAAAAEAIAAAAAUwgARQAASQACQABAEbZiwAACNcAAAgoANczKADUcyE1TgYAAAQABAAAAAAZ3cml0ZXIEdGVzdAAAAQABwAwAAQABAAAAPAAEwAACKg==',validate=True)
    assert hashlib.sha256(pc).hexdigest()=='969fb3ec96d6a48a7ee9e43a4bb870ec810bf67bdf4468cc019bc8e662e265b3'
    put_asset('lesson.pcap',pc)

    plan.append(('11-demonstrations','Текст трёх разборов практических работ','practice.html'))
    plan.append(('12-guide','Памятка слушателя. Три работы, один отчёт','guide.html'))
    note(0,'''Если вы работаете самостоятельно, переходите к [заданиям](../practice.html#warm) в удобное время. См. [памятку слушателя](12-guide.md). Все часы указаны по Москве. Распакуйте каталог целиком. Для трёх работ достаточно [тренажёра](../practice.html) и вложенных данных. Ответы можно записывать в [копию бланка](06-report.md) вместо браузера.

| Начало | Конец | Что делаем |
|---|---|---|
| 09:30 | 11:00 | [Лекция 1](01-lecture.md). Как изменение проходит путь от требования до ISO |
| 11:00 | 11:10 | Перерыв |
| 11:10 | 12:40 | [Лекция 2](02-lecture.md). Как выбрать проверку для каждого этапа |
| 12:40 | 13:30 | Обед |
| 13:30 | 15:00 | [Работа 1](03-code.md). Требование, правка в Writer и комментарий к коду |
| 15:00 | 15:10 | Перерыв |
| 15:10 | 16:40 | [Работа 2](04-iso.md). Сборка, хеш, опись и проверка установленной программы |
| 16:40 | 16:50 | Перерыв |
| 16:50 | 18:20 | [Работа 3](05-sca.md). Применимость сообщений, решение и сдача отчёта |

За день получится 450 минут занятий. Время на обсуждение включено. После первой и второй работы сохраняйте промежуточный файл. После третьей проверьте, остались ли в итоговом файле ответы за весь день.

## Перед началом

1. Откройте [страницу стенда](../stand.html). Найдите на схеме компьютер разработчика и машину, которая собирает пакеты.
2. Запишите, чем отличается исправление программы от разрешения на выпуск. Сравните с решением в конце дня.
3. Откройте [практикум](../practice.html#warm). Договоритесь, как передать преподавателю один файл Markdown. Не включайте рабочие адреса и персональные данные.

[Что проверяется при оценке](07-rubric.md) · [Как устроен стенд](08-stand.md) · [Словарь](09-reference.md)

## Установка по желанию

Устанавливать систему к началу занятия не требуется. [Инструкция для Campus](10-campus.md) объясняет, как подготовить пустую виртуальную машину. Только для этого дополнительного задания нужен отдельный образ.
''')
    def stamp(t):
        n=int(t)
        return f'{n//60:02}:{n%60:02}'
    media=src('media')
    for num in (1,2):
        uid='lecture-'+str(num)
        slides=src(uid)
        times=media[uid]['times']
        assert len(slides)==len(times)==(113 if num==1 else 117)
        chunks=['Виталий Пиков · Лекция '+str(num)+' · '+str(len(slides))+' слайдов',
                'Время отсчитано от начала фильма. Номер слайда совпадает с номером в интерактивной версии. Текст и изображения доступны без сети.']
        chapter=None
        for line,t in zip(slides,times):
            if line['chapter']!=chapter:
                chapter=line['chapter']
                chunks.append('## '+str(chapter)+'. '+line['section'])
            chunks.append('### Слайд '+str(line['id'])+' · '+stamp(t)+' · '+line['title'])
            v=line['visual']
            k=line['kind']
            if k=='shot':
                name='assets/screens/'+v[0]+'.png'
                assert name in files
                chunks.append('!'+link(name,v[1])+'\n\n'+' · '.join(v[1:]))
            elif k=='code':
                chunks.append('**'+v[0]+'**\n\n```text\n'+'\n'.join(v[1:])+'\n```')
            elif k=='chart':
                chunks.append('**'+v[-1]+'**\n\n'+'\n'.join('- '+a+' · '+b for a,b in zip(v[:-1:2],v[1:-1:2])))
            elif k in ('change','split','pair') and len(v)%2==0:
                chunks.append('\n'.join('- **'+a+'** '+b for a,b in zip(v[::2],v[1::2])))
            elif k in ('list','stack','table','route','map','case','timeline'):
                chunks.append('\n'.join('- '+a for a in v))
            else:
                chunks.append('> '+' · '.join(v))
            chunks.append(' '.join(line['paragraphs']))
        note(num,'\n\n'.join(chunks))
    guidance=[
        'Работайте с [копией перевода](../assets/lab/label.txt). В браузере та же строка есть в [тренажёре](../practice.html#work1). В этом задании код выполняться не будет. Сопоставьте замечание по сохранённому запуску с [историей](../assets/lab/runs.json).',
        'Сначала сохраните эталонный [sample.json](../assets/lab/sample.json) без изменений. Для команд ниже откройте терминал в папке `assets/lab`. Посмотрите результат в [тренажёре](../practice.html#work2) либо работайте с отдельной копией файла в другой папке. Текст для проверки команды Writer лежит в [writer.txt](../assets/lab/writer.txt). Достаточно свериться со снимками.',
        'Используйте [семь строк](../assets/lab/observations.json) и [историю запусков](../assets/lab/runs.json). Внешние ссылки пригодятся для дополнительной сверки. Все данные, необходимые для ответа, уже даны в упражнении.']
    blanks=['**Сохраните копию этого файла под новым именем.** Если работаете в тренажёре, используйте его кнопку «Скачать отчёт» вместо повторного заполнения. Не указывайте личные данные и адреса рабочих систем.',
            'Версия образа и способ проверки (снимки или собственная установка) …']
    sample=hashlib.sha256(files['assets/lab/sample.json']).hexdigest()
    assert sample==json.loads(files['assets/lab/runs.json'])['sample_sha256']
    guidance[1]+='\n\n**Эталон SHA-256 для файла sample.json**\n\n```text\n'+sample+'\n```\n\nЭто значение поля `sample_sha256` в '+link('assets/lab/runs.json','runs.json')+'. У полного установочного образа своя контрольная сумма.'
    practice=pages['practice']
    nfields=nquestions=0
    for i in (1,2,3):
        part='work'+str(i)
        ids=['warm',part] if i==1 else [part]
        if i==3:
            ids.append('report')
        note(i+2,guidance[i-1]+'\n\n'+sections('practice',ids))
        blanks.append('## '+link('practice.html#'+part,plan[i+2][1]))
        if i==1:
            blanks.append('Новая строка msgstr и идентификатор действия\n\n…\n\nКакие изменения оставить и что удалить перед повторной проверкой\n\n…')
        for area in ids:
            for field in practice.ids[area].walk('div'):
                if field.has('workfield'):
                    nfields+=1
                    title=spaces(next(field.walk('label')).text())
                    txt=spaces(next(field.walk('small')).text())
                    blanks.append('### '+title+'\n\n'+txt+'\n\n…')
        blanks.append('### Самопроверка')
        for area in ids:
            for quiz in practice.ids[area].walk('div'):
                if not quiz.has('quiz'):
                    continue
                q=next(quiz.walk('legend'))
                nquestions+=1
                blanks.append('- '+spaces(q.text())+' Мой ответ и обоснование. …')
    assert (nfields,nquestions)==(12,17)
    blanks.append('## Перед отправкой\n\n- [ ] Указаны источник данных и границы проверки.\n- [ ] Выводы относятся к одному определённому образу.\n- [ ] Названы действие, ответственный, срок и признак успешной перепроверки.\n- [ ] Включены все три работы и нет персональных данных.')
    note(6,'\n\n'.join(blanks))
    note(7,sections('practice',['grade'])+'\n\n### После попытки\n\nНа [странице преподавателя](../teachers.html#key) раскрывается разбор вопросов. Сначала зафиксируйте собственное решение.')
    note(8,'Здесь разобран внутренний образ Writer 0.1.1. Файл для самостоятельной установки относится к другой версии, Campus 0.1.2.\n\n'+sections('stand'))
    note(9,'Статьи, условия лицензий и документация в этом разделе открываются через интернет. Определения и ответы остаются доступны из архива.\n\n'+sections('reference'))
    iso=src('downloads')['iso']
    assert re.fullmatch('[a-f0-9]{64}',iso['hash'])
    image='Файл `'+iso['name']+'` · '+f"{iso['bytes']:,}".replace(',',' ')+' байта. Контрольная сумма SHA-256 для этой версии\n\n```text\n'+iso['hash']+'\n```\n\n'
    values=sections('campus').replace('скачайте только архив проекта.', 'скачайте только [архив проекта](https://mossecos-lessons.pikov.expert/campus.html#src-0).')
    note(10,'**Только для новой виртуальной машины с одним пустым диском. Установщик стирает выбранный диск.** Образ скачивается отдельно, после чтения предупреждения на [странице Campus](https://mossecos-lessons.pikov.expert/campus.html#download). Для трёх основных заданий установка не нужна.\n\n'+image+
         'Если Wireshark уже есть на вашем компьютере, откройте [lesson.pcap](../assets/lab/lesson.pcap). В нём две учебные записи, такие же, как в Campus. Захват сетевого трафика не требуется. Сравните номер запроса и ответа, имя узла и время между событиями.\n\n'+values)
    demos=['Эти тексты соответствуют трём видео практикума. Перед самостоятельной работой откройте задания по ссылкам в каждом разделе.']
    for i,p in enumerate(src('practicals').values(),1):
        demos.append('## '+link('practice.html#work'+str(i),str(i)+'. '+p['title']))
        assert len(p['times'])==len(p['slides'])
        for t,line in zip(p['times'],p['slides']):
            demos.append('### '+stamp(t)+' · '+line['title']+'\n\n'+' '.join(line['paragraphs']))
    note(11,'\n\n'.join(demos))
    note(12,sections('guide',['start','tasks','finish']))

    entries='\n'.join('- ['+title+'](notes/'+name+'.md) · [в браузере]('+page+')'for name,title,page in plan)
    write('README.md','''# MosSecOS. Комплект слушателя

Виталий Пиков · Учебный день по безопасной разработке

Откройте [index.html](index.html) в Edge или Firefox из распакованной папки. Обе лекции доступны без сети в виде слайдов и конспектов. Три работы можно выполнить по сохранённым данным.

Для практикума откройте [памятку слушателя](guide.html) или её [текст](notes/12-guide.md). Начните с [вопроса о Git](practice.html#warm). Если работаете самостоятельно, ждать времени из расписания не нужно. Сайт и распакованная копия хранят ответы отдельно. После каждой работы сохраняйте копию отчёта.

Если удобнее читать в редакторе, откройте [расписание](notes/00-plan.md), затем сохраните отдельную копию [бланка отчёта](notes/06-report.md) рядом с ним. В тренажёре можно получить отчёт по введённым ответам автоматически. Выберите один способ. Проверьте содержимое своего файла перед отправкой.

## Материалы в Markdown и в браузере

'''+entries+'''

## Файлы для практики

- [Строка из UI.po](assets/lab/label.txt). Измените русский перевод в копии. Это учебный фрагмент для правки, он не заменяет пакет расширения.
- [История запусков](assets/lab/runs.json). Номера Jenkins, коммиты и признаки проверенной сборки.
- [Фрагмент описи](assets/lab/sample.json). Сверьте SHA-256 исходных байтов. Сохранение файла редактором может поменять перевод строки.
- [Строка для Writer](assets/lab/writer.txt). В файле сохранена ровно одна фраза без перевода строки в конце.
- [Семь сообщений](assets/lab/observations.json). Сравните модули, идентификаторы и область применимости.
- [Два учебных пакета DNS](assets/lab/lesson.pcap). Можно открыть в Wireshark, если он установлен. Дополнительное задание к разделу об установке.

## Самопроверка

Условия и шкала указаны в [разделе оценки](practice.html#grade). Проверив своё решение, откройте [разбор вопросов](teachers.html#key). В разделе «Проверить ответы после самостоятельной работы» собраны ответы на все 17 вопросов.

## Что загружается отдельно

[Сайт курса](https://mossecos-lessons.pikov.expert/) нужен для просмотра пяти видео и перехода к внешним источникам. [Установочный образ Campus](https://mossecos-lessons.pikov.expert/campus.html#download) нужен только для дополнительной установки. Используйте новую виртуальную машину с одним пустым диском. Данные на нём будут стёрты. [Исходники системы](https://mossecos-lessons.pikov.expert/campus.html#sources) доступны отдельно для изучения и доработки. Для практических работ 1, 2 и 3 они не требуются.
''')
    # The static course remains the only entry point. File links work via file://
    # without fetch(), a service worker, any storage permission or a web server.
    links=''.join('<li><a href="notes/'+name+'.md">'+title+'</a></li>'for name,title,_ in plan)
    intro=('<section id="files" class="block paper"><div class="wrap">'
           '<div class="eyebrow">Материалы без интернета</div><h2>Комплект слушателя</h2>'
           '<p class="lead">Откройте <a href="practice.html">практикум</a> в браузере или работайте с файлами Markdown в папке <code>notes</code>. '
           'Начните с <a href="guide.html">памятки слушателя</a>. Список примеров есть в <a href="README.md">README.md</a>.</p>'
           '<div class="grid2 up"><div class="card flow"><h3>Тексты и бланк</h3><ol>'+links+
           '</ol></div><div class="card flow"><h3>Исходные данные</h3><ul>'
           '<li><a href="assets/lab/label.txt">Фрагмент перевода Writer</a></li>'
           '<li><a href="assets/lab/runs.json">Ход сборок</a></li>'
           '<li><a href="assets/lab/sample.json" download>Опись для расчёта SHA-256</a></li>'
           '<li><a href="assets/lab/writer.txt">Строка для подсчёта слов</a></li>'
           '<li><a href="assets/lab/observations.json">Семь сообщений SCA</a></li>'
           '<li><a href="assets/lab/lesson.pcap" download>Учебная пара DNS для Wireshark</a></li>'
           '</ul><p>Для самостоятельной установки есть <a href="campus.html">инструкция со снимками</a>. '
           'Образ и исходники ОС скачиваются отдельно. Их можно пропустить.</p></div></div></div></section>')
    page=files['index.html'].decode()
    key='<section class="block" id="day">'
    assert page.count(key)==1
    page=page.replace(key,intro+key).replace('<span>5 занятий</span>','<span>5 занятий</span><a href="#files" style="color:inherit">Файлы для работы</a>')
    files['index.html']=page.encode()

def build():
    files = {'README.txt': readme.replace('\n','\r\n').encode('utf-8-sig')}
    for name in sorted(entry['publicFiles']):
        if name in ('.htaccess','robots.txt','sitemap.xml') or name.endswith('.vtt'):
            continue
        path = PurePosixPath(name)
        assert not path.is_absolute() and '..' not in path.parts and '\\' not in name
        assert (len(path.parts) == 1 and path.suffix=='.html') or path.parts[0]=='assets'
        f = base / path
        assert base in f.resolve().parents and f.resolve()==f and f.is_file()
        files[name] = offline(f.read_text('utf-8')) if path.suffix=='.html' else f.read_bytes()
    assert sum(x.endswith('.html') for x in files)==9
    lessons(files)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        for name, content in sorted(files.items()):
            info = zipfile.ZipInfo(name)
            info.create_system=3
            info.external_attr=0o100644 << 16
            z.writestr(info, content, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(buf) as z:
        assert z.testzip() is None
        assert sorted(z.namelist()) == sorted(files)
    return buf.getvalue()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--register', action='store_true')
    args=parser.parse_args()
    out = args.output.resolve()
    assert out != base.parent and base.parent not in out.parents
    out.mkdir(parents=True,exist_ok=True)
    result = build()
    digest = hashlib.sha256(result).hexdigest()
    name = 'mossecos-kit-'+digest[:12]+'.zip'
    path = out / name
    if path.exists():
        assert not path.is_symlink() and path.read_bytes()==result
    else:
        with path.open('xb') as f:
            f.write(result)
    info = {'name': name, 'hash': digest, 'bytes': len(result)}
    if args.register:
        (base / '_src' / 'kit.json').write_bytes((json.dumps(info, indent=2)+'\n').encode())
    print(json.dumps(info))

if __name__ == '__main__':
    main()
