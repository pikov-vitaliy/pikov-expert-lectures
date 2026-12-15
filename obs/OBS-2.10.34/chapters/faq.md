<a id="faq"></a>

## Вопросы и ответы

Здесь собраны вопросы, которые инженеры и руководители задают при внедрении OBS, и подробные ответы на них: команды, примеры файлов, типичные ошибки и ссылки на код выпуска 2.10.34. Раздел пополняется по мере того, как появляются новые вопросы.

### Нужен ли для OBS отдельный Git?

Нет. OBS не хранит исходный код в Git и не требует его: у сервера исходных файлов своё хранилище ревизий, и сборка идёт только из него. Git остаётся местом, где команда разрабатывает и проверяет правки. В OBS попадает результат: его загружает CI после проверок или забирает из Git сервис `obs_scm`.

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 400" width="100%" role="img" aria-label="Схема: Git и OBS хранят историю раздельно. Слева Git – основное хранилище исходного кода, справа сервер исходных файлов OBS со своими ревизиями. Путь 1: CI проверяет правку и загружает файлы через API, PUT с rev=upload и POST cmd=commit. Путь 2: сервис obs_scm или tar_scm в OBS сам забирает Git по url. Внизу: scmsync и SCM-workflow с токенами в 2.10.34 нет, они есть в текущей ветке master." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q1-b" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--b)"/></marker><marker id="faq-q1-good" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--good)"/></marker><marker id="faq-q1-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
<rect x="0" y="0" width="720" height="400" rx="14" fill="var(--sub)"/>
<rect x="20" y="40" width="170" height="250" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="20" y="50" width="5" height="230" rx="2" fill="var(--good)"/>
<text x="36" y="62" font-size="14" fill="var(--main)" font-weight="600">Git</text>
<text x="36" y="84" font-size="13" fill="var(--dim)">коммиты и ветки</text>
<text x="36" y="103" font-size="13" fill="var(--dim)">merge request</text>
<text x="36" y="122" font-size="13" fill="var(--dim)">проверка правок</text>
<text x="36" y="141" font-size="13" fill="var(--dim)">основное хранилище</text>
<text x="36" y="160" font-size="13" fill="var(--dim)">кода</text>
<rect x="530" y="40" width="170" height="250" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="530" y="50" width="5" height="230" rx="2" fill="var(--b)"/>
<text x="546" y="62" font-size="14" fill="var(--main)" font-weight="600">OBS</text>
<text x="546" y="84" font-size="13" fill="var(--dim)">свои ревизии</text>
<text x="546" y="103" font-size="13" fill="var(--dim)">пакета в файле .rev</text>
<text x="546" y="122" font-size="13" fill="var(--dim)">файлы по MD5</text>
<text x="546" y="141" font-size="13" fill="var(--dim)">srcmd5 списка</text>
<text x="546" y="160" font-size="13" fill="var(--dim)">сборка из своих</text>
<text x="546" y="179" font-size="13" fill="var(--dim)">ревизий</text>
<rect x="255" y="50" width="210" height="84" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="255" y="60" width="5" height="64" rx="2" fill="var(--b)"/>
<text x="271" y="72" font-size="14" fill="var(--main)" font-weight="600">1. CI</text>
<text x="271" y="94" font-size="13" fill="var(--dim)">сборка, тесты, SAST</text>
<text x="271" y="113" font-size="13" fill="var(--dim)">решение: передать в OBS?</text>
<rect x="255" y="186" width="210" height="84" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="255" y="196" width="5" height="64" rx="2" fill="var(--wait)"/>
<text x="271" y="208" font-size="14" fill="var(--main)" font-weight="600">2. Сервис obs_scm</text>
<text x="271" y="230" font-size="13" fill="var(--dim)">или tar_scm в OBS</text>
<text x="271" y="249" font-size="13" fill="var(--dim)">забирает Git по url</text>
<path d="M190 92 L251 92" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q1-good)"/>
<text x="221" y="84" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">push</text>
<path d="M465 92 L526 92" fill="none" stroke="var(--b)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q1-b)"/>
<text x="496" y="84" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">API</text>
<text x="360" y="158" font-size="13" fill="var(--main)" text-anchor="middle">PUT ?rev=upload, POST cmd=commit</text>
<path d="M190 228 L251 228" fill="none" stroke="var(--wait)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#faq-q1-wait)"/>
<text x="221" y="220" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">url</text>
<path d="M465 228 L526 228" fill="none" stroke="var(--wait)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#faq-q1-wait)"/>
<text x="360" y="292" font-size="13" fill="var(--main)" text-anchor="middle">запуск при фиксации или /trigger/runservice</text>
<rect x="20" y="318" width="680" height="66" rx="10" fill="var(--paper)" stroke="var(--dim)" stroke-width="2" stroke-dasharray="6 4"/>
<rect x="20" y="328" width="5" height="46" rx="2" fill="var(--dim)"/>
<text x="36" y="340" font-size="13" fill="var(--dim)">3. scmsync и SCM-workflow с токенами: в 2.10.34 нет, scmsync там только поле в схеме.</text>
<text x="36" y="359" font-size="13" fill="var(--dim)">В текущей ветке master OBS синхронизирует пакеты из Git сам.</text>
</svg>
<figcaption>Два хранилища истории и два способа связи в 2.10.34: CI загружает проверенные файлы через API или сервис obs_scm забирает их из Git. Синхронизации по scmsync в этом выпуске нет.</figcaption>
</figure>

#### Как OBS хранит версии

Сервер исходных файлов `bs_srcserver` кладёт файлы пакета в хранилище под именами вида `<md5>-<имя>`. При фиксации функция `addrev` решает, нужно ли запускать сервисы, проверяет имена файлов, составляет список файлов ревизии и вычисляет его контрольную сумму `srcmd5`, а затем дописывает строку в историю пакета. История лежит в файле `<проект>.pkg/<пакет>.rev`. В строке записаны номер ревизии, `vrev`, `srcmd5`, версия, время, пользователь, комментарий и номер запроса. [Хранение исходных файлов пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) [Фиксация ревизии: addrev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L545-L616) [addrev: запись ревизии через addrev_local](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L680-L681) [Поля строки истории пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L40-L40) [Запись ревизии в файл .rev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L356-L386)

Из этого устройства следуют отличия от Git (вывод автора по коду). История ведётся отдельно для каждого пакета, общей истории проекта нет. Файлы уровня проекта, например prjconf, хранятся в служебном пакете `_project` со своей историей. Веток и слияний в смысле Git тоже нет: история каждого пакета линейная, а ветвление в OBS – это отдельный пакет, который ссылается на исходный файлом `_link`. Связь ревизии OBS с коммитом Git система сама не хранит, её записывают в комментарий фиксации.

#### Как правка попадает в OBS

Проще всего через клиент `osc`. Ниже команды, которыми в штатных тестах OBS создают и собирают пакет. Проект и пакет в примере тоже тестовые. [Тест OBS: создание пакета через osc и osc r -v](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/0030_create_and_build_package.ts#L47-L108)

```text
osc co home:Admin                 # рабочая копия проекта
cd home:Admin
mkdir obs-testpackage
osc add obs-testpackage           # новый пакет в проекте
cd obs-testpackage
cp /путь/к/obs-testpackage._service _service
osc ar                            # добавить файлы в пакет
osc ci -m "initial version"       # зафиксировать ревизию
osc r -v                          # состояние сборки по репозиториям
```

Так правку вносят в домашний проект или проект разработки; в доверенные проекты прямую фиксацию через `osc ci` запрещают правами (см. «Рекомендуемая схема» ниже). CI обычно работает с API напрямую, без рабочей копии. Файлы правки загружаются во временную ревизию `upload`, затем команда `commit` фиксирует их одной записью истории. Если загрузить файл без параметра `rev`, сервер сразу создаст ревизию на этот файл, и правка из трёх файлов превратится в три ревизии. За основу `upload` берётся последняя ревизия пакета. Если файл не загрузить заново, он останется в `upload`. Поэтому файлы, удалённые в Git, убирают запросом `DELETE` с тем же `rev=upload`. Ревизия `upload` у пакета одна и не привязана ни к пользователю, ни к заданию CI: если прошлая загрузка оборвалась до фиксации, её файлы войдут в следующую. Поэтому загрузки в один пакет идут строго по очереди, перед фиксацией список файлов ревизии `upload` сверяют с ожидаемым, а любая ошибка останавливает сценарий до фиксации. [Маршруты API для файлов и команд пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L840-L846) [API: запись файла с параметром rev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L348-L367) [Запись файла: временная ревизия upload](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2747-L2759) [Удаление файла: тоже через ревизию upload](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3783-L3793) [API: команда commit](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L908-L915) [Маршруты commit, commitfilelist, copy, branch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6609-L6614) [Маршруты истории и файлов пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6629-L6635) [Ревизия upload: один файл upload-MD5SUMS на пакет](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L82-L95) [Список файлов ревизии upload: <пакет>.upload-MD5SUMS](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L494-L504)

```sh
set -euo pipefail                    # любая ошибка прерывает сценарий до фиксации
OBS=https://obs.example.org          # адрес API (условный)
PRJ=MyOS:Devel PKG=hello             # проект и пакет (условные)
AUTH="$OBS_USER:$OBS_PASSWORD"       # служебная учётная запись CI

# 1. Файлы правки во временную ревизию upload
for f in hello.spec hello-1.2.tar.xz hello.changes; do
  curl -fsS -u "$AUTH" -T "$f" "$OBS/source/$PRJ/$PKG/$f?rev=upload"
done
# 1a. Файлы, которых в Git больше нет, убрать из той же ревизии upload
curl -fsS -u "$AUTH" -X DELETE "$OBS/source/$PRJ/$PKG/hello-1.1.tar.xz?rev=upload"
# 1b. Список файлов ревизии upload. Пример его не сверяет и незавершённую загрузку заранее
#     не ищет: здесь останавливаются, и фиксацию выполняют, только если список совпал с ожидаемым
curl -fsS -u "$AUTH" "$OBS/source/$PRJ/$PKG?rev=upload"
```

Сверьте полученный список файлов с ожидаемым. Если он совпал, выполните второй блок команд в том же сеансе: переменные заданы в первом.

```sh
# 2. Одна фиксация, в комментарии хеш коммита Git
curl -fsS -u "$AUTH" -X POST "$OBS/source/$PRJ/$PKG?cmd=commit&comment=git%20$GIT_COMMIT"
# 3. История пакета: кто и с каким комментарием фиксировал
curl -fsS -u "$AUTH" "$OBS/source/$PRJ/$PKG/_history"
```

#### Ветки и `_link`

Ветку создаёт команда `branch`. Сервер исходных файлов копирует файлы исходного пакета и добавляет файл `_link`, где записаны исходный пакет, базовая ревизия `baserev` (её `srcmd5`) и пометка ветки `<branch/>`. Атрибут `project` попадает в `_link`, только если ветка лежит в другом проекте, а `package` – как правило, только если имя ветки отличается от имени исходного пакета. Ниже показано, какой `_link` создаёт функция `sourcebranch` для одноимённой ветки в другом проекте. Проект и `baserev` в примере условные. В `baserev` записывается `srcmd5` исходной ревизии (32 шестнадцатеричных знака). [Создание ветки: sourcebranch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3613-L3664) [Схема файла _link](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L859-L871) [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241)

```xml
<link project="MyOS:Devel" baserev="0123456789abcdef0123456789abcdef">
  <patches>
    <branch/>
  </patches>
</link>
```

В `osc` ветка создаётся командой `osc branch <проект> <пакет> <проект-получатель>`, так её вызывает штатный тест OBS. Правка из ветки возвращается в исходный пакет запросом на передачу изменений (submit request), а не слиянием. Путь правки от фиксации до сборки разобран в главе [«От коммита до файлов на сборочном узле»](sources.md). [Тест OBS: ветка удалённого пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/0200-check_docker_registry.ts#L42-L51)

#### Как связать OBS с Git

В 2.10.34 штатная связь с Git одна – сервисы обработки исходных файлов. Файл `_service` в пакете перечисляет программы и их параметры. Пример из тестов OBS 2.10.34: [Тестовый _service с obs_scm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/fixtures/obs-testpackage._service#L1-L14)

```xml
<services>
  <service name="obs_scm">
    <param name="versionformat">%ad</param>
    <param name="url">https://github.com/M0ses/obs-testpackage.git</param>
    <param name="scm">git</param>
    <param name="extract">dist/obs-testpackage.spec</param>
  </service>
  <service name="tar" mode="buildtime"/>
  <service name="recompress" mode="buildtime">
    <param name="compression">gz</param>
    <param name="file">*.tar</param>
  </service>
  <service name="set_version" mode="buildtime"/>
</services>
```

Сервис `obs_scm` получает репозиторий по адресу `url`. Судя по имени и значению, параметр `extract` указывает, какой spec-файл нужно извлечь из репозитория. Программа сервиса в исходный код OBS не входит, поэтому поведение её параметров здесь подробно не разбирается. Сервисы с `mode="buildtime"` служба сервисов на сервере пропускает, их запускает сценарий сборки уже в сборочной среде. Такой же набор сервисов (`obs_scm`, затем `tar`, `recompress` и `set_version` в режиме `buildtime`, только со сжатием `xz`) создаёт веб-интерфейс, когда пользователь добавляет к пакету адрес Git. Адресом Git веб-интерфейс 2.10.34 считает строку, которая начинается с `git@` или заканчивается на `.git`; для другого адреса он добавит сервис загрузки: `download_src_package` для пути, который оканчивается на `.src.rpm` или `.spm`, и `download_url` для остальных, а адрес, который не удаётся разобрать, не добавляет. [Пропуск режимов buildtime, manual и других](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L153-L163) [Режимы сервисов, buildtime – в сборочной среде](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L87-L97) [obs-build: сервисы buildtime во время сборки · build · 1352–1355](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build#L1352-L1355) [Веб-интерфейс: сервисы для адреса Git](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/service.rb#L125-L132) [Веб-интерфейс: какой адрес считается адресом Git](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/service.rb#L37-L40) [Веб-интерфейс: download_src_package и download_url](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/service.rb#L43-L67)

Программы сервисов ставятся отдельными пакетами. В текущей ветке master (не в 2.10.34) сценарий установки перечисляет `obs-service-tar_scm`, `obs-service-obs_scm`, `obs-service-set_version` и `obs-service-tar`. В 2.10.34 штатная обёртка для запуска сервисов в Docker даёт сеть только сетевым сервисам, в их числе `tar_scm` и `obs_scm`, остальные работают с `--net=none`; подробнее – в главе [«Что ещё есть в OBS для контроля»](mechanisms.md). [Текущая ветка master, не 2.10.34: пакеты сервисов в сценарии установки](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/install_rh.sh#L28) [Сервисы, которым обёртка Docker даёт сеть](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/call-service-in-docker.sh#L42-L57) [Обёртка Docker: --net=none для сервисов без сети](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/call-service-in-docker.sh#L132-L138)

Чтобы ревизия OBS однозначно указывала на коммит, в `_service` задают параметр `revision` с хешем коммита. Так сделано в тестовых данных службы сервисов в текущей ветке master; в 2.10.34 этих тестовых данных нет: [Текущая ветка master, не 2.10.34: тестовый _service с закреплённой revision](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/t/services/data/250-tar_scm-unicode/_service)

```xml
<services>
  <service name="tar_scm">
    <param name="url">https://github.com/openSUSE/obs-testpackage</param>
    <param name="scm">git</param>
    <param name="versionformat">@PARENT_TAG@</param>
    <param name="revision">c861134</param>
    <param name="changesgenerate">enable</param>
  </service>
</services>
```

Запустить сервисы пакета извне, например из CI после слияния в Git, можно запросом `POST /trigger/runservice` с токеном. Маршрут есть в 2.10.34, устройство токенов описано в главе [«Что ещё есть в OBS для контроля»](mechanisms.md). [Маршруты /trigger](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L583-L587)

#### Чего в 2.10.34 нет

В схеме `_meta` проекта и пакета есть элемент `scmsync`, но сервер исходных файлов его не обрабатывает: в коде 2.10.34 это слово встречается только в схеме BSXML и в заметках к выпуску 2.10.24 («Support usage of scmsync source from remote OBS instances»). Коммит, который добавил элемент, объясняет его назначение так: «The source content is transparent for older OBS instances, but they need to accept the additional xml element». Значит, OBS 2.10.34 может собирать поверх пакетов вышестоящего OBS, которые наполняются из Git через scmsync, но сам синхронизировать пакет с Git по `scmsync` не умеет. [Элемент scmsync в схеме проекта и пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L136-L180) [Заметки к выпуску 2.10.24: scmsync удалённых установок OBS](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/ReleaseNotes-2.10.24#L16-L19) [Коммит 9671fb5: совместимость scmsync с удалёнными установками OBS](https://github.com/openSUSE/open-build-service/commit/9671fb5ac6c7f8a14a597090ecf8ba7af0a80381)

Синхронизация из Git есть в текущей ветке master, не в 2.10.34. Там появились модуль `BSSrcServer/Scmsync.pm`, обработчик `triggerscmsync` в `bs_srcserver` и запрет обычной фиксации в пакет, которым управляет scmsync («Package … is controlled by obs-scm»). Там же есть токены рабочих процессов SCM (`Token::Workflow`): по умолчанию они читают описание из `.obs/workflows.yml` в репозитории и сообщают статус обратно в систему управления версиями. С какого выпуска это доступно, в этом разделе не уточняется. [Текущая ветка master, не 2.10.34: BSSrcServer/Scmsync.pm](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Scmsync.pm) [Текущая ветка master, не 2.10.34: triggerscmsync в bs_srcserver](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L400-L451) [Текущая ветка master, не 2.10.34: запрет фиксации в пакет под scmsync](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L747) [Текущая ветка master, не 2.10.34: токен рабочих процессов SCM](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/token/workflow.rb#L1-L77)

#### Рекомендуемая схема (вывод автора)

Основное хранилище исходного кода – Git. Правки идут через запросы на слияние в Git, CI собирает пакет, выполняет проверки и решает, можно ли передавать правку в OBS. В OBS попадает только проверенный исходный код: CI загружает его в проект разработки через API от служебной учётной записи и пишет в комментарий фиксации хеш коммита. В доверенный проект правку передают запросом на принятие с рецензией, а прямые `osc ci` в доверенные проекты запрещают правами. Если пакет получает исходный код через `obs_scm`, в `_service` закрепляют `revision`, а `url` указывает на внутренний Git, до которого у службы сервисов есть сеть.

Схему проверяют по истории пакета (`_history`). Для каждой ревизии в ней указаны автор и комментарий. Автором должна быть служебная учётная запись CI, а в комментарии должен стоять хеш существующего коммита. Порядок обмена между CI и OBS разобран в главе [«Обмен данными между CI и OBS»](integration.md).

#### Типичные ошибки

- Разработчик фиксирует правку прямо в OBS, и Git с OBS расходятся. Это видно по `_history`: автор не служебная учётная запись или в комментарии нет хеша коммита.
- Результаты сервисов кладут в коммит. Файлы `_service:*` при обычной фиксации сервер исходных файлов исключает из ревизии, а запись файла с таким именем через API отклоняет с сообщением «file … is read-only»: параметр `force`, который снимает запрет на сервере исходных файлов, frontend не передаёт. [Фиксация ревизии: addrev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L545-L616) [Запись файла: временная ревизия upload](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2747-L2759) [API: запись файла с параметром rev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L348-L367)
- В `_service` нет `revision`, и по ревизии OBS нельзя установить, из какого коммита собран пакет.
- Элемент `scmsync` записывают в `_meta` и ждут синхронизации. В 2.10.34 его только принимает схема.
- CI загружает файлы без `rev=upload`. Каждая загрузка становится отдельной ревизией, и история пакета перестаёт совпадать с историей коммитов.
- CI загружает только изменённые файлы и забывает удалить лишние. Старый архив (`hello-1.1.tar.xz` рядом с `hello-1.2.tar.xz`) остаётся в пакете, потому что ревизия `upload` начинается с последней ревизии.

### Берёт ли OBS исходный код из вышестоящего OBS SUSE или openSUSE? Что такое доверенный и внешний контур?

Сам по себе нет. Связь с вышестоящим OBS включает администратор: он создаёт проект с элементом `remoteurl` (interconnect). После этого проекты вышестоящего OBS видны под префиксом, на них можно ссылаться в путях сборки, их пакеты можно ветвить, а исходный код и готовые RPM приходят по сети в момент сборки. Всё, что так поступает из внешних репозиториев и из интернета, в том числе зависимости, ещё не прошло статический анализ и проверку на известные уязвимости. Такие компоненты держат во внешнем (непроверенном) контуре. Доверенный контур – серверы и хранилища, где находятся только проверенные компоненты: исходный код прошёл статический анализ с полным (100 %) покрытием, а заимствованные компоненты и зависимости проверены композиционным анализом (SCA) на известные уязвимости по открытым базам, например БДУ ФСТЭК России и CVE. Для доверенной сборки живая связь с вышестоящим OBS не подходит, нужен импорт проверенного исходного кода.

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 340" width="100%" role="img" aria-label="Схема живой связи: вышестоящий OBS и внешний репозиторий пакетов слева, ваш OBS справа. Проект openSUSE.org с remoteurl создаёт администратор. Рабочие проекты ссылаются через path на openSUSE.org:openSUSE:Leap:15.5, ветвят удалённые пакеты через _link. Репозиторий с элементом download получает пакеты по требованию. Исходный код и готовые RPM приходят из чужих систем в момент сборки." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q2a-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker></defs>
<rect x="0" y="0" width="720" height="340" rx="14" fill="var(--sub)"/>
<rect x="20" y="30" width="220" height="130" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="40" width="5" height="110" rx="2" fill="var(--red)"/>
<text x="36" y="52" font-size="14" fill="var(--main)" font-weight="600">Вышестоящий OBS</text>
<text x="36" y="74" font-size="13" fill="var(--dim)">api.opensuse.org/public</text>
<text x="36" y="93" font-size="13" fill="var(--dim)">исходные файлы пакетов</text>
<text x="36" y="112" font-size="13" fill="var(--dim)">собранные RPM</text>
<rect x="20" y="200" width="220" height="110" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="210" width="5" height="90" rx="2" fill="var(--red)"/>
<text x="36" y="222" font-size="14" fill="var(--main)" font-weight="600">Внешний репозиторий</text>
<text x="36" y="244" font-size="13" fill="var(--dim)">rpmmd, susetags, deb, arch</text>
<text x="36" y="263" font-size="13" fill="var(--dim)">пакеты по требованию</text>
<rect x="278" y="18" width="424" height="306" rx="12" fill="none" stroke="var(--line)" stroke-width="2"/>
<text x="298" y="44" font-size="14" fill="var(--main)" font-weight="600">Ваш OBS</text>
<rect x="298" y="58" width="386" height="64" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="298" y="68" width="5" height="44" rx="2" fill="var(--red)"/>
<text x="314" y="80" font-size="14" fill="var(--main)" font-weight="600">Проект openSUSE.org</text>
<text x="314" y="102" font-size="13" fill="var(--dim)">remoteurl, создаёт администратор</text>
<rect x="298" y="136" width="386" height="86" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="298" y="146" width="5" height="66" rx="2" fill="var(--wait)"/>
<text x="314" y="158" font-size="14" fill="var(--main)" font-weight="600">Рабочие проекты</text>
<text x="314" y="180" font-size="13" fill="var(--dim)">path на openSUSE.org:openSUSE:Leap:15.5</text>
<text x="314" y="199" font-size="13" fill="var(--dim)">_link и branch на удалённые пакеты</text>
<rect x="298" y="236" width="386" height="74" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="298" y="246" width="5" height="54" rx="2" fill="var(--wait)"/>
<text x="314" y="258" font-size="14" fill="var(--main)" font-weight="600">Репозиторий с &lt;download&gt;</text>
<text x="314" y="280" font-size="13" fill="var(--dim)">DoD: метаданные и пакеты по запросу</text>
<path d="M240 90 L294 90" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2a-red)"/>
<path d="M240 140 L268 140 L268 178 L294 178" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2a-red)"/>
<path d="M240 272 L294 272" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2a-red)"/>
</svg>
<figcaption>Живая связь: исходный код и готовые RPM приходят из вышестоящего OBS и внешних репозиториев в момент сборки, и их состав меняется без фиксации в вашем OBS.</figcaption>
</figure>

#### Как устроена связь

Interconnect создаёт администратор. В веб-интерфейсе страница доступна только ему и по умолчанию предлагает проект `openSUSE.org` с адресом `https://api.opensuse.org/public`. То же самое делает штатный тест OBS через `osc`: [Веб-интерфейс interconnect, только администратор](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/webui/interconnects_controller.rb#L1-L53) [Тест OBS: создание interconnect](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/0010_create_interconnect.ts#L8-L10) [Тестовый проект openSUSE.org](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/fixtures/openSUSE.org.xml#L1-L5)

```sh
osc meta prj openSUSE.org -F openSUSE.org.xml
```

```xml
<project name="openSUSE.org">
  <title>Remote OBS instance</title>
  <description>This project is representing a remote build service instance.</description>
  <remoteurl>https://api.opensuse.org/public</remoteurl>
</project>
```

Имя под префиксом переводится в имя удалённого проекта: `openSUSE.org:openSUSE:Leap:15.5` – это проект `openSUSE:Leap:15.5` на сервере из `remoteurl`. Функция `remoteprojid` поднимается по имени до локального проекта с `remoteurl` и отрезает префикс. [Имя под префиксом и удалённый проект](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L47-L90) [remoteurl и remoteproject в _meta проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L150-L151)

Дальше удалённые проекты используются как обычные. Тестовый домашний проект OBS собирается поверх репозиториев Leap: [Тестовый проект поверх Leap](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/fixtures/home:Admin.xml#L1-L13)

```xml
<project name="home:Admin">
  <title/>
  <description/>
  <person userid="Admin" role="maintainer"/>
  <repository name="openSUSE_Leap_15.4">
    <path project="openSUSE.org:openSUSE:Leap:15.4" repository="standard"/>
    <arch>x86_64</arch>
  </repository>
  <repository name="openSUSE_Leap_15.5">
    <path project="openSUSE.org:openSUSE:Leap:15.5" repository="standard"/>
    <arch>i586</arch>
  </repository>
</project>
```

Ветку удалённого пакета создаёт обычная команда `osc branch`. В штатном тесте реестра контейнеров это `osc branch openSUSE.org:openSUSE:Templates:Images:42.3:Base openSUSE-Leap-Container-Base BaseContainer`. Исходные файлы удалённого пакета сервер исходных файлов запрашивает у вышестоящего OBS, собранные пакеты для сборки тоже приходят по сети, а планировщик добавляет удалённые репозитории в пул зависимостей наравне со своими. [Тест OBS: ветка удалённого пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/0200-check_docker_registry.ts#L42-L51) [Исходные файлы удалённого пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L352-L488) [Двоичные пакеты удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L741-L808) [Планировщик: удалённый репозиторий в пуле](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1176-L1188)

Только администратор может записать в `_meta` элементы `remoteurl`, `remoteproject` и `download`. Для элемента `path` на чужой проект проверяют, существует ли проект и не закрыт ли он флагом `access`. При сохранении проверяют, существует ли репозиторий и не указывает ли путь репозитория на него самого. Для имени под interconnect функция `Project.get_by_name` возвращает строку вместо объекта `Project`, проверка `access` к нему не применяется, а репозиторий удалённого проекта OBS при сохранении пути заводит у себя сам. Значит, после создания interconnect путь на вышестоящий OBS может поставить любой, кто правит свой проект, в том числе домашний (вывод автора по коду). [remoteurl и download только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1389-L1407) [Проверка элемента path](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1442-L1463) [get_by_name: строка для удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L395-L403) [Сохранение path: репозиторий и запрет пути на себя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project/update_from_xml_command.rb#L207-L226) [Репозиторий удалённого проекта заводится при записи пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L48-L60)

#### Download on Demand

Второй способ получать чужие готовые пакеты – репозиторий с элементом `<download>`. Служба `bs_dodup` загружает метаданные внешнего репозитория, а планировщик помечает ещё не скачанные пакеты условным `hdrmd5` из символов `d0`. Если для сборки нужны ещё не скачанные пакеты, собираемый пакет получает состояние `blocked` с пояснением «downloading N dod packages». Задание для него не создаётся, а сервер репозиториев получает запрос на недостающие пакеты. Пример из тестовых данных OBS показывает только структуру: адреса, отпечаток и ключ в нём ненастоящие, для подключения их заменяют проверенными значениями своего репозитория. [Элемент download в схеме репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L46-L94) [Проверка данных внешнего источника](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L103-L138) [DoD: метка hdrmd5 для нескачанных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/DoD.pm#L42-L57) [DoD: проверка нужных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/DoD.pm#L146-L172) [DoD: запрос на скачивание](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/DoD.pm#L200-L237) [Задание ждёт пакеты DoD](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L964-L977) [Тестовый проект с DoD](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/test/fixtures/backend/download_on_demand/project_with_dod.xml#L1-L14)

```xml
<repository name='standard'>
  <download arch='i586' url='http://mola.org2' repotype='rpmmd'>
    <archfilter>i586, noarch</archfilter>
    <master url='http://opensuse.org' sslfingerprint='asdfasd'/>
    <pubkey>3jnlkdsjfoisdjf0932juro2ikjfdslñkfj</pubkey>
  </download>
  <arch>i586</arch>
  <arch>x86_64</arch>
</repository>
```

Механизм включает общая настройка OBS `download_on_demand`, в схеме базы frontend её значение по умолчанию – «включено». Если в `BSConfig.pm` задана переменная `$enable_download_on_demand`, действует она, и настройка из базы frontend на backend уже не влияет. [download_on_demand по умолчанию в схеме базы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/structure.sql#L430-L430) [Источник настройки download_on_demand](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfiguration.pm#L31-L58)

#### Почему для доверенной сборки нужен импорт (вывод автора)

При живой связи состав сборки определяет чужая система. Ссылка `_link` без закреплённой ревизии раскрывается в текущее состояние вышестоящего пакета. Новая версия попадает в сборку без фиксации в своём OBS. Готовые RPM из удалённого репозитория или DoD поступают в сборочную среду без независимой проверки их происхождения, и свой OBS их из исходного кода не пересобирает. Доступность и содержимое вышестоящего OBS тоже никак не контролируются: через год воспроизвести сборку с опорой на вышестоящий OBS может не получиться. Поэтому связи с внешним миром оставляют во внешнем контуре, а в доверенный передают только проверенные SRC-RPM. [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) [_link без rev раскрывается в текущую ревизию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L573-L590) [Без rev берётся последняя ревизия пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L84-L90)

#### Двухконтурная схема

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 340" width="100%" role="img" aria-label="Схема двух контуров. Вышестоящий OBS связан только с внешним контуром. Внешний (непроверенный) контур: interconnect, branch, сборка и отладка, результат – SRC-RPM. Шлюз обмена: проверка подписей SRC-RPM, сверка SHA-256 по файлу контрольных сумм, статический анализ исходного кода, композиционный анализ на известные уязвимости, проверка лицензий и поиск бинарных файлов. Доверенный контур без remoteurl и download: только проверенный код и зависимости, сборка своими пакетами, выпуск только отсюда. Внешних связей у доверенного контура нет." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q2b-good" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--good)"/></marker><marker id="faq-q2b-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker><marker id="faq-q2b-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
<rect x="0" y="0" width="720" height="340" rx="14" fill="var(--sub)"/>
<rect x="20" y="18" width="210" height="52" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="28" width="5" height="32" rx="2" fill="var(--red)"/>
<text x="36" y="49.04" font-size="14" fill="var(--main)" font-weight="600">Вышестоящий OBS</text>
<path d="M125 70 L125 96" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2b-red)"/>
<rect x="20" y="100" width="210" height="220" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="20" y="110" width="5" height="200" rx="2" fill="var(--wait)"/>
<text x="36" y="122" font-size="14" fill="var(--main)" font-weight="600">Внешний контур</text>
<text x="36" y="144" font-size="13" fill="var(--dim)">ещё не проверено</text>
<text x="36" y="163" font-size="13" fill="var(--dim)">interconnect, branch</text>
<text x="36" y="182" font-size="13" fill="var(--dim)">сборка и отладка</text>
<text x="36" y="201" font-size="13" fill="var(--dim)">результат: SRC-RPM</text>
<rect x="255" y="100" width="210" height="220" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="255" y="110" width="5" height="200" rx="2" fill="var(--b)"/>
<text x="271" y="122" font-size="14" fill="var(--main)" font-weight="600">Шлюз обмена</text>
<text x="271" y="144" font-size="13" fill="var(--dim)">SRC-RPM</text>
<text x="271" y="163" font-size="13" fill="var(--dim)">SHA-256 по файлу</text>
<text x="271" y="182" font-size="13" fill="var(--dim)">контрольных сумм</text>
<text x="271" y="201" font-size="13" fill="var(--dim)">подписи</text>
<text x="271" y="220" font-size="13" fill="var(--dim)">статический анализ</text>
<text x="271" y="239" font-size="13" fill="var(--dim)">композиционный анализ</text>
<text x="271" y="258" font-size="13" fill="var(--dim)">лицензии</text>
<text x="271" y="277" font-size="13" fill="var(--dim)">бинарные файлы</text>
<text x="271" y="296" font-size="13" fill="var(--dim)">в архивах</text>
<rect x="490" y="100" width="210" height="220" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="490" y="110" width="5" height="200" rx="2" fill="var(--good)"/>
<text x="506" y="122" font-size="14" fill="var(--main)" font-weight="600">Доверенный контур</text>
<text x="506" y="144" font-size="13" fill="var(--dim)">только проверенный</text>
<text x="506" y="163" font-size="13" fill="var(--dim)">код и зависимости</text>
<text x="506" y="182" font-size="13" fill="var(--dim)">без remoteurl</text>
<text x="506" y="201" font-size="13" fill="var(--dim)">и без &lt;download&gt;</text>
<text x="506" y="220" font-size="13" fill="var(--dim)">сборка своими пакетами</text>
<text x="506" y="239" font-size="13" fill="var(--dim)">выпуск только отсюда</text>
<path d="M230 210 L251 210" fill="none" stroke="var(--wait)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2b-wait)"/>
<path d="M465 210 L486 210" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2b-good)"/>
<text x="595" y="50" font-size="13" fill="var(--red)" text-anchor="middle" font-weight="600">внешних связей нет</text>
<path d="M545 64 L645 64" stroke="var(--red)" stroke-width="2" stroke-dasharray="4 4"/>
</svg>
<figcaption>Двухконтурная схема: связь с внешним миром есть только у внешнего контура, в доверенный попадают SRC-RPM после статического и композиционного анализа, выпуск идёт только из доверенного хранилища.</figcaption>
</figure>

В предлагаемой схеме внешний (непроверенный) контур – отдельная установка OBS со связью с вышестоящим OBS. В ней инженеры ветвят пакеты, обновляют версии, собирают и отлаживают их поверх вышестоящих репозиториев. Результат работы – SRC-RPM: в каждом обычно лежат spec-файл и файлы, которые spec-файл объявляет в строках `Source` и `Patch`. Архив, созданный сервисом, попадает в SRC-RPM, только если spec-файл на него ссылается. Хватает ли этих SRC-RPM для выбранной конфигурации, проверяют пробной сборкой без сети и без сервисов. Если она прошла, повторная сборка тоже обойдётся без них (вывод автора).

SRC-RPM сначала попадают в шлюз приёма на границе контуров. Там по файлу контрольных сумм (SHA-256) сверяют, не изменились ли файлы при передаче. При поставке от внешнего разработчика обязательна его подпись файла контрольных сумм, а подпись каждого SRC-RPM требуют, если это оговорено при согласовании формата поставки. При импорте из внешнего репозитория подписи пакетов проверяют по доверенным ключам поставщика. Затем выполняют статический анализ исходного кода с полным покрытием, композиционный анализ на известные уязвимости и проверку лицензий, ищут готовые бинарные файлы внутри архивов (об этом следующий вопрос). Пакет, не прошедший проверку, в доверенный контур не попадает.

Доверенный контур в этой схеме – другая установка OBS без внешних связей. В нём нет проектов с `remoteurl` и репозиториев с `<download>`, пути ведут только на свои проекты, а `_link` – только на свои пакеты. Туда загружают проверенные исходные файлы пакетов. Сборочные зависимости берут только из собственных пакетов (как прийти к этому с нуля, разобрано в последнем вопросе раздела), собранные пакеты подписывают ключом доверенного контура и публикуют. Выпуск и обновления получают только из доверенного хранилища.

Метаданные проектов для обоих контуров (имена условные):

```xml
<!-- Внешний контур: рабочий проект поверх Leap из вышестоящего OBS -->
<project name="Work:Leap">
  <title>Рабочий проект внешнего контура</title>
  <description/>
  <repository name="openSUSE_Leap_15.5">
    <path project="openSUSE.org:openSUSE:Leap:15.5" repository="standard"/>
    <arch>x86_64</arch>
  </repository>
</project>
```

```xml
<!-- Доверенный контур: без remoteurl, без download, пути только на свои проекты -->
<project name="MyOS:Factory">
  <title>Доверенный проект</title>
  <description/>
  <repository name="standard">
    <arch>x86_64</arch>
  </repository>
</project>
```

Репозиторий `standard` без элемента `path` собирается только из собственных пакетов. Так устроен репозиторий `standard` проекта `openSUSE:Factory` (публичные метаданные на 14.12.2026). Пока своих пакетов нет, нужна раскрутка, она разобрана в последнем вопросе. [build.opensuse.org: _meta проекта openSUSE:Factory, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory/_meta)

В доверенной установке заранее создают проект MyOS:Import для загрузки проверенных исходных файлов; из него изменения передают в MyOS:Factory запросом на принятие с рецензией. Передачу SRC-RPM можно организовать так (команды условные, адреса, имена и версии заменяются своими):

```sh
set -euo pipefail    # ошибка загрузки, сверки или подписи останавливает импорт до osc ci
# Внешний контур: список файлов результата и выгрузка SRC-RPM
OBS=https://obs-open.example.org PRJ=Work:Leap REPO=openSUSE_Leap_15.5
curl -fsS -u "$OBS_USER:$OBS_PASSWORD" "$OBS/build/$PRJ/$REPO/x86_64/hello"
curl -fsS -u "$OBS_USER:$OBS_PASSWORD" -O \
  "$OBS/build/$PRJ/$REPO/x86_64/hello/hello-1.2-1.1.src.rpm"
sha256sum *.src.rpm > MANIFEST.sha256

# Доверенный контур (osc настроен на его API): сверка SHA-256 и подписи, затем загрузка пакета, прошедшего анализ на шлюзе,
# в проект импорта MyOS:Import и запрос на принятие в MyOS:Factory с рецензией
sha256sum -c MANIFEST.sha256
rpm -K hello-1.2-1.1.src.rpm                 # подпись; строка нужна, если ключ поставщика импортирован
osc co MyOS:Import
cd MyOS:Import
mkdir hello
osc add hello
cd hello
rpm2cpio ../../hello-1.2-1.1.src.rpm | cpio -idm
osc ar
osc ci -m "импорт hello-1.2-1.1.src.rpm, SHA-256 по MANIFEST.sha256"
osc sr MyOS:Import hello MyOS:Factory -m "hello-1.2-1.1 после проверок на шлюзе"
```

#### Типичные ошибки

- В доверенной установке OBS остался хотя бы один проект с `remoteurl`. Этого достаточно, чтобы любой проект поставил на него путь. Найти такие проекты можно перебором метаданных (сценарий условный):

```sh
osc api /source | grep -o 'name="[^"]*"' | cut -d'"' -f2 | while read -r p; do
  osc api "/source/$p/_meta" | grep -q -E '<remoteurl|<download' && echo "$p"
done
```

- После импорта в пакетах остались файлы `_link`, а в `_meta` проектов – элементы `<link project=…>` на проекты, которых в доверенном контуре нет. Перед загрузкой их ищут в импортируемых файлах и в метаданных.
- DoD оставлен включённым. Даже если репозиториев с `<download>` пока нет, администратор может добавить такой репозиторий одной правкой `_meta`. Надёжнее задать `$enable_download_on_demand = 0` в `BSConfig.pm`.
- В SRC-RPM лежат готовые бинарные файлы, и они проходят в доверенный контур вместе с исходным кодом. Как их искать, разобрано в следующем вопросе.

### Можно ли брать в OBS только исходный код и не допускать готовых бинарных файлов?

Да, но с оговоркой. Сборочная среда OBS сама состоит из уже собранных пакетов: для сборки RPM в неё входят, например, компилятор, `rpm` и библиотеки. Требование «только исходный код» выполнено, когда все пакеты этой среды тоже собраны в своём OBS из своего исходного кода. Для этого проводят раскрутку (bootstrap, следующий вопрос), а проверяют результат по файлу `_buildenv` каждого пакета – списку пакетов, из которых собрана его сборочная среда, и по тому, кто и что загружал в обход сборки.

По опыту автора, так это требование понимают испытательные лаборатории и органы по сертификации в системе сертификации ФСТЭК России: никаких готовых бинарных файлов, никакой декомпиляции и обратной разработки (реверс-инжиниринга). Всё собирается из исходных текстов, копия которых хранится у разработчика, откуда бы они ни были получены.

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 440" width="100%" role="img" aria-label="Схема: откуда берутся пакеты сборочной среды. Слева семь источников: Свой репозиторий: собрано из своего кода; Репозитории path, собранные так же; Загрузка администратором: :full, результат пакета; Удалённый проект: interconnect, remoteurl; Репозиторий с &lt;download&gt;: DoD; _aggregate: готовые RPM другого проекта; preinstallimage: архив среды из репозитория пути. Справа сборочная среда задания: Preinstall, VMinstall, Required, Support, BuildRequires и их зависимости. Порядок: свой репозиторий, затем path; пакет с одним именем берётся из первого репозитория. Зелёным отмечено собранное из своего исходного кода, красным готовые RPM извне, жёлтым образ, который зависит от того, где он собран." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q3a-good" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--good)"/></marker><marker id="faq-q3a-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker><marker id="faq-q3a-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
<rect x="0" y="0" width="720" height="440" rx="14" fill="var(--sub)"/>
<rect x="20" y="20" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="20" y="30" width="5" height="24" rx="2" fill="var(--good)"/>
<text x="36" y="46.68" font-size="13" fill="var(--main)" font-weight="600">Свой репозиторий: собрано из своего кода</text>
<path d="M430 42 L486 42" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-good)"/>
<rect x="20" y="74" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="20" y="84" width="5" height="24" rx="2" fill="var(--good)"/>
<text x="36" y="100.68" font-size="13" fill="var(--main)" font-weight="600">Репозитории path, собранные так же</text>
<path d="M430 96 L486 96" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-good)"/>
<rect x="20" y="128" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="138" width="5" height="24" rx="2" fill="var(--red)"/>
<text x="36" y="154.68" font-size="13" fill="var(--main)" font-weight="600">Загрузка администратором: :full, результат пакета</text>
<path d="M430 150 L486 150" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-red)"/>
<rect x="20" y="182" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="192" width="5" height="24" rx="2" fill="var(--red)"/>
<text x="36" y="208.68" font-size="13" fill="var(--main)" font-weight="600">Удалённый проект: interconnect, remoteurl</text>
<path d="M430 204 L486 204" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-red)"/>
<rect x="20" y="236" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="246" width="5" height="24" rx="2" fill="var(--red)"/>
<text x="36" y="262.68" font-size="13" fill="var(--main)" font-weight="600">Репозиторий с &lt;download&gt;: DoD</text>
<path d="M430 258 L486 258" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-red)"/>
<rect x="20" y="290" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="300" width="5" height="24" rx="2" fill="var(--red)"/>
<text x="36" y="316.68" font-size="13" fill="var(--main)" font-weight="600">_aggregate: готовые RPM другого проекта</text>
<path d="M430 312 L486 312" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-red)"/>
<rect x="20" y="344" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="20" y="354" width="5" height="24" rx="2" fill="var(--wait)"/>
<text x="36" y="370.68" font-size="13" fill="var(--main)" font-weight="600">preinstallimage: архив среды из репозитория пути</text>
<path d="M430 366 L486 366" fill="none" stroke="var(--wait)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-wait)"/>
<rect x="490" y="20" width="210" height="368" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="490" y="30" width="5" height="348" rx="2" fill="var(--b)"/>
<text x="506" y="42" font-size="14" fill="var(--main)" font-weight="600">Сборочная среда</text>
<text x="506" y="64" font-size="13" fill="var(--dim)">Preinstall</text>
<text x="506" y="83" font-size="13" fill="var(--dim)">VMinstall</text>
<text x="506" y="102" font-size="13" fill="var(--dim)">Required</text>
<text x="506" y="121" font-size="13" fill="var(--dim)">Support</text>
<text x="506" y="140" font-size="13" fill="var(--dim)">BuildRequires</text>
<text x="506" y="159" font-size="13" fill="var(--dim)">и их зависимости</text>
<text x="506" y="185.8" font-size="13" fill="var(--dim)">порядок: свой</text>
<text x="506" y="204.8" font-size="13" fill="var(--dim)">репозиторий, затем</text>
<text x="506" y="223.8" font-size="13" fill="var(--dim)">path; одно имя</text>
<text x="506" y="242.8" font-size="13" fill="var(--dim)">берётся из первого</text>
<text x="506" y="261.8" font-size="13" fill="var(--dim)">репозитория</text>
<rect x="20" y="409" width="14" height="14" rx="3" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<text x="40" y="420" font-size="13" fill="var(--dim)">собрано из своего исходного кода</text>
<rect x="268.7600000000001" y="409" width="14" height="14" rx="3" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<text x="288.7600000000001" y="420" font-size="13" fill="var(--dim)">готовые RPM извне</text>
<rect x="426.1300000000001" y="409" width="14" height="14" rx="3" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<text x="446.1300000000001" y="420" font-size="13" fill="var(--dim)">зависит от места сборки образа</text>
</svg>
<figcaption>Источники, из которых пакеты попадают в сборочную среду. Требование «только из своего исходного кода» выполнено, когда работают только зелёные источники, а образ собран в своих проектах.</figcaption>
</figure>

#### Откуда берутся пакеты сборочной среды

Состав среды считает планировщик при создании задания. К зависимостям из spec-файла (`BuildRequires`) добавляются пакеты `Preinstall`, `Required` и `Support` из prjconf, а если в `_service` есть сервисы с `mode="buildtime"`, то и их программы: пакет `obs-service-<имя>` или замена из строки `Substitute: obs-service:<имя> …`. Их тоже учитывают, когда подбирают затравку – начальный набор готовых RPM для первой сборки (о ней в следующем вопросе). Отрицательные зависимости (`-имя`) убираются, и всё раскрывается по зависимостям пакетов до полного набора. Затем добавляются `VMinstall`. В задании записи `bdep` получают пометки `preinstall`, `vminstall` и `runscripts` в зависимости от роли пакета. В ответе `_buildinfo` к ним добавляются проект и репозиторий, откуда будет взят пакет, а также его версия. [Состав среды и записи bdep](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L933-L1045) [Сервисы buildtime из _service передаются планировщику](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1656-L1663) [Пакеты сервисов buildtime в среде сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L903-L915) [obs-build: состав среды get_build · Build.pm · 517–565](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L517-L565) [obs-build: Preinstall, VMinstall и preinstallexpand · Build.pm · 491–514](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L491-L514)

Из какого репозитория взять пакет с данным именем, зависит от порядка поиска. Первым в пути стоит сам собираемый репозиторий, за ним идут его элементы `path`. Дальше раскрывается только последний элемент списка: добавляется его `path`, затем путь нового последнего элемента и так далее. Планировщик добавляет репозитории в пул в этом порядке, а библиотека perl-BSSolv учитывает пакет с данным именем только из первого репозитория, где оно встретилось (в коде – комментарий «first repo wins»). Код perl-BSSolv в репозиторий OBS не входит, пакет сервера 2.10.34 требует `perl-BSSolv >= 0.36`; ссылка ведёт на текущую версию библиотеки, на сервере может стоять другая. [Раскрытие пути: свой репозиторий первым](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L739-L768) [Пул пакетов по раскрытому пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L388-L448) [perl-BSSolv, текущая версия: create_considered, «first repo wins»](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L3139-L3250) [Пакет сервера требует build и perl-BSSolv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L105-L106)

Собранное в своём OBS из своего исходного кода попадает в пул как результаты пакетов собираемого репозитория и репозиториев пути. Готовые RPM, собранные в другом месте, приходят такими путями:

- загрузка администратором прямо в `:full` репозитория запросом `PUT /build/<проект>/<репозиторий>/<арх>/_repository/<файл>`. Через frontend это разрешено только администратору, а после записи сервер репозиториев ставит событие `scanrepo`; [Загрузка RPM в :full и событие scanrepo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1529-L1587) [Маршруты файлов результата и _repository](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4303-L4305) [API: загрузка двоичных файлов только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L15-L29)
- загрузка готового результата пакета запросом `POST /build/<проект>/<репозиторий>/<арх>/<пакет>`, тоже только для администратора; [API: загрузка результата пакета только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L2-L23) [Маршрут загрузки результата пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4294-L4294) [Приём готовой копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L65)
- удалённый проект через interconnect (предыдущий вопрос);
- репозиторий с `<download>` (там же);
- пакет с `_aggregate`, который копирует готовые результаты другого проекта, в том числе удалённого. [Схема _aggregate](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L219-L232) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [_aggregate из удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L317-L324)

Отдельно стоит образ `preinstallimage` – архив уже установленной среды. OBS выбирает его из одного из репозиториев пути, но где собран архив и какие пакеты в него вошли, подтверждают отдельно.

#### Как добиться «всё собрано из своего исходного кода»

Правило одно: в пул доверенного репозитория не должен попадать ни один пакет, собранный вне своих проектов. На практике это сводится к следующим настройкам (вывод автора):

- В доверенной установке OBS нет проектов с `remoteurl`, а значит, нет и путей на удалённые проекты.
- Репозиториев с `<download>` нет, настройка `download_on_demand` выключена, а в `BSConfig.pm` задано `$enable_download_on_demand = 0`. Значение из `BSConfig.pm` имеет приоритет, поэтому настройка из базы frontend на backend не действует. [Источник настройки download_on_demand](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfiguration.pm#L31-L58)
- Элементы `path` и `<link project=…>` ведут только на свои проекты. Проверять нужно раскрытый путь, а не только свой `_meta`: путь последнего элемента добавляется автоматически. Раскрытый путь виден в `_buildinfo` как список элементов `<path>`.
- В доверенных проектах нет пакетов с `_aggregate`, кроме агрегации собственных проектов.
- Загрузка в `_repository` и загрузка готовых результатов пакета используются только для затравки на время раскрутки. Права администратора выдаются ограниченно, а их использование записывается в журнал.
- Образ `preinstallimage` OBS выбирает только из репозиториев пути, но содержимое самого архива не сверяет, поэтому его происхождение подтверждают отдельно или образ собирают в своих проектах. Образ подходит, только если для каждого его пакета среди зависимостей сборки есть пакет с тем же `hdrmd5`. Для пакетов из образа в `_buildenv` записывается проект, где лежит пакет с тем же `hdrmd5`. [Выбор образа preinstallimage](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L138-L168) [Образ подходит, только если совпали все hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2005-L2022) [Происхождение пакетов образа по пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1940-L1962)

Сама раскрутка разобрана в следующем вопросе.

#### Чем подтвердить: `_buildinfo` и `_buildenv`

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 310" width="100%" role="img" aria-label="Схема проверки: _buildinfo – прогноз, что OBS выбрал бы сейчас; сборка: узел скачивает пакеты по пути; _buildenv – факт: имя, проект и репозиторий каждой скачанной зависимости и её hdrmd5, если он известен; проверка в CI: разрешены ли проекты и есть ли hdrmd5 каждой зависимости среди результатов пакетов того же репозитория. Да – пакет принимают, нет – стоп до разбора. При итоге unchanged файлы прежней сборки остаются, _buildenv тоже прежний." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q3b-dim" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--dim)"/></marker><marker id="faq-q3b-good" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--good)"/></marker><marker id="faq-q3b-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker><marker id="faq-q3b-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
<rect x="0" y="0" width="720" height="310" rx="14" fill="var(--sub)"/>
<rect x="20" y="40" width="150" height="100" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="20" y="50" width="5" height="80" rx="2" fill="var(--b)"/>
<text x="36" y="62" font-size="14" fill="var(--main)" font-weight="600">_buildinfo</text>
<text x="36" y="84" font-size="13" fill="var(--dim)">прогноз: что OBS</text>
<text x="36" y="103" font-size="13" fill="var(--dim)">выбрал бы сейчас</text>
<rect x="198" y="40" width="142" height="100" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="198" y="50" width="5" height="80" rx="2" fill="var(--b)"/>
<text x="214" y="62" font-size="14" fill="var(--main)" font-weight="600">Сборка</text>
<text x="214" y="84" font-size="13" fill="var(--dim)">узел скачивает</text>
<text x="214" y="103" font-size="13" fill="var(--dim)">пакеты по пути</text>
<rect x="368" y="40" width="162" height="100" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="368" y="50" width="5" height="80" rx="2" fill="var(--good)"/>
<text x="384" y="62" font-size="14" fill="var(--main)" font-weight="600">_buildenv</text>
<text x="384" y="84" font-size="13" fill="var(--dim)">факт: имя, проект,</text>
<text x="384" y="103" font-size="13" fill="var(--dim)">репозиторий,</text>
<text x="384" y="122" font-size="13" fill="var(--dim)">hdrmd5, если есть</text>
<rect x="558" y="40" width="142" height="124" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="558" y="50" width="5" height="104" rx="2" fill="var(--b)"/>
<text x="574" y="62" font-size="14" fill="var(--main)" font-weight="600">Проверка CI</text>
<text x="574" y="84" font-size="13" fill="var(--dim)">проекты</text>
<text x="574" y="103" font-size="13" fill="var(--dim)">разрешены?</text>
<text x="574" y="122" font-size="13" fill="var(--dim)">hdrmd5 среди</text>
<text x="574" y="141" font-size="13" fill="var(--dim)">результатов?</text>
<path d="M170 90 L194 90" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3b-dim)"/>
<path d="M340 90 L364 90" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3b-dim)"/>
<path d="M530 90 L554 90" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3b-dim)"/>
<rect x="558" y="196" width="142" height="42" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="558" y="206" width="5" height="22" rx="2" fill="var(--good)"/>
<text x="574" y="221.68" font-size="13" fill="var(--main)" font-weight="600">да: всё пройдено</text>
<rect x="558" y="250" width="142" height="42" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="558" y="260" width="5" height="22" rx="2" fill="var(--red)"/>
<text x="574" y="275.68" font-size="13" fill="var(--main)" font-weight="600">нет: стоп</text>
<path d="M629 164 L629 192" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3b-good)"/>
<path d="M700 116 L712 116 L712 271 L704 271" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3b-red)"/>
<rect x="198" y="176" width="332" height="70" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="198" y="186" width="5" height="50" rx="2" fill="var(--wait)"/>
<text x="214" y="198" font-size="14" fill="var(--main)" font-weight="600">Итог unchanged</text>
<text x="214" y="220" font-size="13" fill="var(--dim)">файлы и _buildenv остаются от прежней</text>
<text x="214" y="239" font-size="13" fill="var(--dim)">сборки</text>
<path d="M449 172 L449 144" fill="none" stroke="var(--wait)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#faq-q3b-wait)"/>
</svg>
<figcaption>Прогноз и факт: _buildinfo показывает, что OBS выбрал бы сейчас, а _buildenv – из чего пакет собран; подтверждением он служит вместе с правами и журналом администратора. Пакеты с итогом unchanged проверяют отдельно.</figcaption>
</figure>

`_buildinfo` – прогноз. Сервер репозиториев считает его в момент запроса: заново строит контекст планировщика, раскрывает путь и зависимости и отвечает тем, что OBS выбрал бы сейчас. В ответе есть раскрытый путь (`<path>`), образ среды (`<preinstallimage>`), если он подошёл, и записи `bdep` с проектом, репозиторием и версией. Запрос доступен через API и `osc api`, параметр `debug=1` добавляет трассировку раскрытия зависимостей. [Маршруты API /build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L487-L499) [API: _buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L101-L115) [_buildinfo считается при запросе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L44-L126) [Дополнение ответа _buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L181-L203) [Схема buildinfo, bdep, path, preinstallimage](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L514-L611)

```sh
osc api /build/MyOS:Factory/standard/x86_64/hello/_buildinfo
osc api '/build/MyOS:Factory/standard/x86_64/hello/_buildinfo?debug=1'
```

Фрагмент ответа (значения условные, состав атрибутов взят из схемы BSXML):

```xml
<buildinfo project="MyOS:Factory" repository="standard" package="hello">
  <arch>x86_64</arch>
  <srcmd5>…</srcmd5>
  <file>hello.spec</file>
  <bdep name="rpm" preinstall="1" version="…" release="…" arch="x86_64"
        project="MyOS:Factory" repository="standard"/>
  <bdep name="gcc" version="…" release="…" arch="x86_64"
        project="MyOS:Factory" repository="standard"/>
  <path project="MyOS:Factory" repository="standard"/>
</buildinfo>
```

`_buildenv` – факт. При обычной сборке сборочный узел записывает для каждой скачанной сборочной зависимости проект и репозиторий, откуда она реально получена, и её `hdrmd5`, если он известен. Это не относится к образам KIWI, сборкам по `Dockerfile` или `fissile.yml`, дельта-сборкам и последующим шагам. Этот список сохраняется в `OTHER/_buildenv` и отправляется на сервер вместе с остальными результатами. Сервер репозиториев отдаёт его как любой файл результата, и так же его читает сам сервер исходных файлов в команде `collectbuildenv`. [Заголовок _buildenv со сведениями о сборочной среде](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2930-L2944) [Режимы без _buildenv: KIWI, Dockerfile, fissile.yml](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2290-L2300) [Скачивание зависимостей и запись в _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2302-L2408) [Запись OTHER/_buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3249-L3251) [Файлы результата, включая OTHER](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3855-L3893) [Чтение файла результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1478-L1508) [collectbuildenv читает _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3720-L3741)

```sh
osc api /build/MyOS:Factory/standard/x86_64/hello/_buildenv
```

```xml
<buildinfo project="MyOS:Factory" repository="standard" package="hello">
  <arch>x86_64</arch>
  <srcmd5>…</srcmd5>
  <verifymd5>…</verifymd5>
  <bdep name="rpm" hdrmd5="…" project="MyOS:Factory" repository="standard"/>
  <bdep name="gcc" hdrmd5="…" project="MyOS:Factory" repository="standard"/>
</buildinfo>
```

Подтверждением служит `_buildenv`, но у него есть четыре ограничения. Итог `unchanged` означает, что сценарий сравнения признал новый результат совпадающим с прежним (о сценарии – в следующем вопросе). Тогда сборочный узел отправляет только журнал и метаданные, а планировщик сохраняет прежние файлы результата, в том числе `_buildenv` от предыдущей сборки. Если в исходных файлах пакета лежит собственный `_buildenv`, сборка идёт по нему, а список зависимостей в `_buildenv` из результатов сборки остаётся пустым. Для образов KIWI и сборок по `Dockerfile` и `fissile.yml` `_buildenv` не записывается вовсе, их проверяют отдельно. [Итог unchanged у сборочного узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3914-L3920) [Признак одинакового результата даёт итог unchanged](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3852-L3854) [Файлы результата, включая OTHER](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3855-L3893) [В результат сборки добавляются журнал и, если есть файл .build.meta, метаданные](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3948-L3949) [Итог unchanged: прежние файлы остаются](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L471-L493) [Скачивание зависимостей и запись в _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2302-L2408) [Режимы без _buildenv: KIWI, Dockerfile, fissile.yml](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2290-L2300)

Четвёртое ограничение важнее остальных. `_buildenv` называет проект и репозиторий, откуда пакет скачан, но не то, как он туда попал. RPM, который администратор загрузил прямо в `:full` проекта Factory, в `_buildenv` тоже записан как пакет из Factory. Такие файлы выявляет сверка. Для каждой зависимости проверяют, есть ли её `hdrmd5` среди текущих результатов пакетов своего репозитория (запрос `view=binaryversions`); файл, загруженный прямо в `:full`, в список результатов пакетов не попадает, но виден в списке самого `:full` (`_repository?view=binaryversions`). Скрипт ниже смотрит оба списка и сообщит о возможной прямой загрузке, если `hdrmd5` есть в `:full`, но не среди результатов. Совпадение `hdrmd5` означает совпадение значения MD5, записанного в сигнатурном заголовке RPM (тег 1004, OBS читает его, а не пересчитывает); целостность файла и то, как он попал в репозиторий, такая сверка сама по себе не подтверждает. Результаты пакетов с `_aggregate` и пакеты образа среды проверяют отдельно. Если администратор загрузил готовый результат пакета запросом `POST`, скрипт не отличит его от собранного: планировщик помещает его в репозиторий тем же способом, но записи в истории заданий не создаёт. Поэтому права администратора и журнал его действий нужны для проверки наравне с `_buildenv` (вывод автора). [Загрузка RPM в :full и событие scanrepo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1529-L1587) [Загруженный результат пакета: без записи в историю заданий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L38-L103) [view=binaryversions: hdrmd5 результатов пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L311-L349) [Сводка результатов пакетов репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer.pm#L61-L85) [_repository?view=binaryversions: состав :full с hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L221-L308) [obs-build: hdrmd5 из сигнатурного заголовка RPM · Build/Rpm.pm · 1023–1074](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L1023-L1074) [Скачивание зависимостей и запись в _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2302-L2408)

#### Автоматическая проверка в CI

Скрипт ниже проходит по всем пакетам репозитория. Сначала он проверяет сам репозиторий: сборка должна быть завершена (состояние `finished`, `publishing`, `published` или `unpublished`), а пересчёт закончен (нет признака `dirty`). Иначе это нарушение, и проверку повторяют позже. Пакеты в состоянии `excluded` и `disabled` скрипт пропускает, любое другое состояние, кроме `succeeded`, считает нарушением. Для каждого собранного пакета он проверяет:

- прогноз `_buildinfo` посчитан без ошибки, раскрытый путь не пуст, путь, образ среды и все зависимости прогноза не выходят за список разрешённых (дополнительные исходные файлы с `repoarch="src"` сверяются только по проекту);
- в `_buildenv` нет ошибки и список зависимостей не пуст, каждая зависимость пришла из разрешённого проекта (или пары «проект/репозиторий», если они заданы так), имеет `hdrmd5`, и этот `hdrmd5` есть среди результатов пакетов того же репозитория. Если он есть только в `:full` (`_repository`), возможна прямая загрузка, и это нарушение до проверки. Если его нет ни там, ни там, происхождение по текущему состоянию репозитория не подтверждено: зависимость могли заменить после сборки (в том числе внутри цикла) или это была прямая загрузка, позже заменённая. Это тоже нарушение. Ключ `--replaced-ok` переводит в предупреждения все такие случаи сразу, разбора он не проверяет: его применяют, только когда полный перечень разобран по журналу загрузок администратора на неизменном составе репозитория, а при новых случаях проверку повторяют без ключа;
- последнее задание в истории есть и закончилось итогом `succeeded`; его `srcmd5`, `versrel` и `bcnt` совпадают с `_buildenv`, то есть `_buildenv` относится именно к этой сборке, а идентификатор развёрнутых исходных файлов `verifymd5` (если его нет, `srcmd5`) в прогнозе совпадает с `_buildenv`, то есть исходные файлы с тех пор не менялись (у пакетов с `_link` сравнивают именно его: `srcmd5` может смениться и без смены файлов). С ключом `--since` (время начала прохода в секундах Unix) нарушением считается и задание, созданное раньше: оно могло собираться по прежней конфигурации.

Если последняя сборка дала `unchanged`, пакет помечается: его `_buildenv` старый. С ключом `--unchanged-ok` такие пакеты выводятся предупреждением, а не нарушением. Скрипт рассчитан на сборки пакетов: у образов KIWI и контейнеров файла `_buildenv` нет, скрипт сообщит, что запрос вернул 404, и их проверяют отдельно. Сверка `hdrmd5` идёт с текущим составом репозитория. Если зависимость после сборки пакета заменили новой версией, а сам пакет не пересобрали (при `rebuild="local"`, если зависимость пришла только через `Support`, и у пакетов циклов), скрипт сообщит о неподтверждённом происхождении. В цикле пакет может остаться собранным на прежней сборке другого пакета цикла: для локальной зависимости с доступной `.meta` планировщик при сравнении с предыдущей сборкой использует сведения из `.meta`, а не `hdrmd5`, и если рассчитанные метаданные не изменились, смена одного `hdrmd5` пересборку по зависимостям не назначает (вывод автора по коду). При итоге `unchanged` с ключом `--unchanged-ok` сверку `hdrmd5` и идентификаторов сборки не выполняют: `_buildenv` старый. Нужен только Python 3 из стандартной поставки, учётные данные берутся из переменных `OBS_USER` и `OBS_PASSWORD`, код возврата 1 останавливает конвейер. На каждый пакет уходит три запроса и ещё по два на каждый репозиторий из файлов `_buildenv`, поэтому для репозиториев с тысячами пакетов проверку запускают отдельной задачей. Скрипт проверен на синтетических ответах, собранных по схемам BSXML; на своей установке OBS его сначала запускают вручную. [Признак dirty в _result](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2771-L2775) [Состояния репозитория: finished, publishing, published, unpublished](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825) [История заданий и фильтры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3105-L3130) [Поля записи истории заданий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L942-L956) [readytime – время создания задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L299) [Заголовок _buildenv со сведениями о сборочной среде](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2930-L2944) [verifymd5 в задании и прогнозе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L766-L766) [view=binaryversions: hdrmd5 результатов пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L311-L349) [Сводка результатов пакетов репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer.pm#L61-L85) [_repository?view=binaryversions: состав :full с hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L221-L308) [Ошибка расчёта попадает в _buildinfo элементом error](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L113-L125) [Решение о пересборке по описям .meta зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L179-L260)

```python
#!/usr/bin/env python3
r"""Проверка: каждый пакет репозитория собран в среде только из разрешённых проектов OBS.

Читает через API OBS: состояние пакетов (_result), прогноз среды (_buildinfo),
фактический список пакетов среды (_buildenv), последнюю запись истории заданий (_jobhistory)
и списки результатов пакетов разрешённых репозиториев (view=binaryversions).
Рассчитан на сборки пакетов (spec и подобные); у образов KIWI и контейнеров _buildenv нет.
Учётные данные берутся из переменных OBS_USER и OBS_PASSWORD.
Код возврата 0 – нарушений нет, 1 – есть нарушения, они выведены построчно.

Разрешённые источники (--allow) через запятую: «проект» – любой его репозиторий,
«проект/репозиторий» – только этот репозиторий.

Пример:
  OBS_USER=ci-bot OBS_PASSWORD=... python3 check_buildenv.py \
      --api https://obs.example.org --project MyOS:Factory \
      --repository standard --arch x86_64 --allow MyOS:Factory/standard \
      --since "$START"
"""
import argparse
import base64
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

SKIP = {'excluded', 'disabled'}
DONE = {'finished', 'publishing', 'published', 'unpublished'}   # сборка репозитория завершена


class BadAnswer(Exception):
    pass


def md5ok(x):
    return bool(x) and len(x) == 32 and all(ch in '0123456789abcdef' for ch in x)


def q(s):
    return urllib.parse.quote(s, safe=':')


class Obs:
    def __init__(self, api):
        self.api = api.rstrip('/')
        pair = os.environ['OBS_USER'] + ':' + os.environ['OBS_PASSWORD']
        self.auth = 'Basic ' + base64.b64encode(pair.encode()).decode()

    def get(self, path, root):
        req = urllib.request.Request(self.api + path, headers={'Authorization': self.auth})
        with urllib.request.urlopen(req, timeout=300) as r:
            doc = ET.fromstring(r.read())
        if doc.tag != root:
            raise BadAnswer(f'{path}: ожидался <{root}>, получен <{doc.tag}>')
        return doc


class Allow:
    def __init__(self, spec):
        items = [x.strip() for x in spec.split(',') if x.strip()]
        self.projects = {x for x in items if '/' not in x}
        self.repos = {tuple(x.split('/', 1)) for x in items if '/' in x}

    def __call__(self, project, repository):
        return project in self.projects or (project, repository) in self.repos

    def project(self, project):
        return project in self.projects or any(p == project for p, _ in self.repos)


class Built:
    """Откуда взялся пакет с данным hdrmd5 в репозитории разрешённого проекта.

    'built' – среди результатов пакетов; 'full' – только в :full, возможна прямая загрузка;
    None – ни в одном списке соответствия нет, происхождение не подтверждено."""

    def __init__(self, obs, arch):
        self.obs, self.arch, self.cache = obs, arch, {}

    def where(self, project, repository, hdrmd5):
        key = (project, repository)
        if key not in self.cache:
            base = f'/build/{q(project)}/{q(repository)}/{q(self.arch)}'
            res = self.obs.get(base + '?view=binaryversions', 'packagebinaryversionlist')
            full = self.obs.get(base + '/_repository?view=binaryversions', 'binaryversionlist')
            self.cache[key] = ({b.get('hdrmd5') for b in res.iter('binary') if b.get('hdrmd5')},
                               {b.get('hdrmd5') for b in full.iter('binary') if b.get('hdrmd5')})
        built, full = self.cache[key]
        return 'built' if hdrmd5 in built else 'full' if hdrmd5 in full else None


def check_package(obs, base, pkg, allow, built, since=None, unchanged_ok=False, replaced_ok=False):
    """Возвращает список нарушений для одного пакета."""
    bad = []
    hist = obs.get(f'{base}/_jobhistory?package={q(pkg)}&limit=1', 'jobhistlist')
    last = hist.find('jobhist')
    if last is None:
        return [f'{pkg}: в истории заданий нет записей, свежесть сборки не подтверждена']
    code = last.get('code')
    old = False                       # _buildenv остался от прежней сборки
    if since is not None and int(last.get('readytime') or 0) < since:
        bad.append(f'{pkg}: последнее задание создано до начала проверяемого прохода')
    if code == 'unchanged':
        old = True
        msg = f'{pkg}: последняя сборка дала unchanged, _buildenv остался от прежней сборки'
        if unchanged_ok:
            print('предупреждение: ' + msg, file=sys.stderr)
        else:
            bad.append(msg)
    elif code != 'succeeded':
        bad.append(f'{pkg}: последнее задание завершилось с итогом {code}')

    info = obs.get(f'{base}/{q(pkg)}/_buildinfo', 'buildinfo')
    if info.find('error') is not None:
        bad.append(f'{pkg}: прогноз _buildinfo с ошибкой: {info.findtext("error")}')
    paths = info.findall('path')
    if not paths:
        bad.append(f'{pkg}: в прогнозе нет пути поиска')
    for p in paths:
        if not allow(p.get('project'), p.get('repository')):
            bad.append(f'{pkg}: путь поиска содержит {p.get("project")}/{p.get("repository")}')
    img = info.find('preinstallimage')
    if img is not None and not allow(img.get('project'), img.get('repository')):
        bad.append(f'{pkg}: образ среды из {img.get("project")}/{img.get("repository")}')
    for d in info.findall('bdep'):
        if not d.get('project'):
            bad.append(f'{pkg}: в прогнозе у {d.get("name")} не указан проект')
        elif d.get('repoarch') == 'src':          # дополнительные исходные файлы, репозитория у них нет
            if not allow.project(d.get('project')):
                bad.append(f'{pkg}: прогноз берёт дополнительный исходный файл {d.get("name")} из {d.get("project")}')
        elif not allow(d.get('project'), d.get('repository')):
            bad.append(f'{pkg}: прогноз берёт {d.get("name")} из {d.get("project")}/{d.get("repository")}')

    env = obs.get(f'{base}/{q(pkg)}/_buildenv', 'buildinfo')
    if env.find('error') is not None:
        bad.append(f'{pkg}: в _buildenv ошибка: {env.findtext("error")}')
    deps = env.findall('bdep')
    if not deps:
        bad.append(f'{pkg}: в _buildenv нет зависимостей')
    for d in deps:
        prj, repo, md5 = d.get('project'), d.get('repository'), d.get('hdrmd5')
        if not allow(prj, repo):
            bad.append(f'{pkg}: {d.get("name")} получен из {prj}/{repo}')
        elif not md5ok(md5):
            bad.append(f'{pkg}: у {d.get("name")} нет корректного hdrmd5')
        elif not old:
            src = built.where(prj, repo, md5)
            if src == 'full':
                bad.append(f'{pkg}: {d.get("name")} из {prj}/{repo} есть только в :full, среди результатов '
                           'пакетов его нет: возможна прямая загрузка, нужна проверка')
            elif src is None:
                msg = (f'{pkg}: для {d.get("name")} из {prj}/{repo} hdrmd5={md5} не найден ни среди результатов '
                       'пакетов, ни в :full: происхождение по текущему состоянию не подтверждено (замена после '
                       'сборки, в том числе в цикле, или заменённая прямая загрузка)')
                if replaced_ok:
                    print('предупреждение: ' + msg, file=sys.stderr)
                else:
                    bad.append(msg)
    if not old:
        # _buildenv должен относиться к последнему заданию, а задание – к текущим исходным файлам
        for f in ('srcmd5', 'versrel', 'bcnt'):
            a, b = last.get(f), env.findtext(f)
            if not a or a != b:
                bad.append(f'{pkg}: не удалось подтвердить, что _buildenv относится к последнему заданию ({f}: {b} и {a})')
        # развёрнутые исходные файлы: verifymd5 (у пакетов с _link srcmd5 может смениться без смены файлов)
        if info.find('error') is None:
            now = info.findtext('verifymd5') or info.findtext('srcmd5')
            then = env.findtext('verifymd5') or env.findtext('srcmd5')
            if not (md5ok(now) and md5ok(then)):
                bad.append(f'{pkg}: нет корректного идентификатора исходных файлов в прогнозе или _buildenv, '
                           'сравнение невозможно')
            elif now != then:
                bad.append(f'{pkg}: исходные файлы изменились после сборки (различаются verifymd5, '
                           'а если его нет, srcmd5 прогноза и _buildenv)')
    return bad


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--api', required=True)
    ap.add_argument('--project', required=True)
    ap.add_argument('--repository', default='standard')
    ap.add_argument('--arch', default='x86_64')
    ap.add_argument('--allow', required=True,
                    help='разрешённые проекты или проект/репозиторий через запятую')
    ap.add_argument('--since', type=int,
                    help='время начала прохода (секунды Unix): задание, созданное раньше, – нарушение')
    ap.add_argument('--replaced-ok', action='store_true',
                    help='все случаи, когда hdrmd5 зависимости не найден ни в одном списке, выводить '
                         'предупреждением; только после разбора полного перечня на неизменном репозитории')
    ap.add_argument('--unchanged-ok', action='store_true',
                    help='итог unchanged выводить предупреждением, а не нарушением')
    a = ap.parse_args(argv)
    allow = Allow(a.allow)
    obs = Obs(a.api)
    built = Built(obs, a.arch)
    base = f'/build/{q(a.project)}/{q(a.repository)}/{q(a.arch)}'
    bad, seen = [], 0
    try:
        res = obs.get(f'/build/{q(a.project)}/_result?repository={q(a.repository)}&arch={q(a.arch)}',
                      'resultlist')
    except (urllib.error.URLError, ET.ParseError, BadAnswer) as e:
        print(f'состояние пакетов не получено: {e}')
        return 1
    results = res.findall('result')
    if not results:
        bad.append('в ответе _result нет репозитория')
    for r in results:
        where = f'{r.get("project")}/{r.get("repository")}/{r.get("arch")}'
        if r.get('dirty') == 'true':
            bad.append(f'{where}: планировщик ещё пересчитывает репозиторий, проверку повторить позже')
        if r.get('code') not in DONE:
            bad.append(f'{where}: сборка репозитория не завершена, состояние {r.get("code")}')
    for st in res.iter('status'):
        pkg, code = st.get('package'), st.get('code')
        if code in SKIP:
            continue
        seen += 1
        if code != 'succeeded':
            bad.append(f'{pkg}: состояние {code}')
            continue
        try:
            bad.extend(check_package(obs, base, pkg, allow, built, a.since, a.unchanged_ok, a.replaced_ok))
        except urllib.error.HTTPError as e:
            bad.append(f'{pkg}: запрос {e.url} вернул {e.code}')
        except (urllib.error.URLError, ET.ParseError, BadAnswer, ValueError) as e:
            bad.append(f'{pkg}: ответ не получен или не разобран: {e}')
    if not seen:
        bad.append('в репозитории нет пакетов для проверки')
    for line in bad:
        print(line)
    print(f'проверено пакетов: {seen}, нарушений: {len(bad)}', file=sys.stderr)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
```

Запуск в CI:

```sh
export OBS_USER=ci-bot OBS_PASSWORD="$CI_OBS_PASSWORD"
python3 check_buildenv.py --api https://obs.example.org \
  --project MyOS:Factory --repository standard --arch x86_64 \
  --allow MyOS:Factory/standard
```

#### Бинарные файлы внутри исходных архивов

Даже если среда сборки своя, в архиве с исходным кодом могут лежать готовые файлы: разделяемые и статические библиотеки (`.so`, `.a`), объектные файлы (`.o`), архивы и классы Java (`.jar`, `.class`), байт-код Python (`.pyc`), программы для Windows (`.exe`, `.dll`), образы прошивок. Если spec-файл их не пересобирает, они попадают в пакет без компиляции. Искать их можно по содержимому и по именам (сценарий условный, пути заменяются своими):

```sh
SRC=./hello-src     # каталог с архивами исходного кода пакета (условный)
mkdir -p scan && cd scan
for a in "../$SRC"/*.tar.*; do
  mkdir -p "x/${a##*/}" && tar -xf "$a" -C "x/${a##*/}"
done
# 1. По содержимому: исполняемые файлы, библиотеки, архивы и байт-код
find x -type f -print0 | xargs -0 file -N | \
  grep -E 'ELF|PE32|Mach-O|current ar archive|Java archive|compiled Java class|byte-compiled|Zip archive'
# 2. По именам
find x -type f \( -name '*.so' -o -name '*.so.*' -o -name '*.a' -o -name '*.o' \
  -o -name '*.jar' -o -name '*.class' -o -name '*.pyc' -o -name '*.exe' -o -name '*.dll' \
  -o -name '*.bin' -o -name '*.fw' \)
```

Вложенные архивы распаковывают тем же способом. Если у файла нет расширения, размер у него заметный, а `file` определяет его как `data`, такой файл разбирают вручную: так часто выглядят прошивки.

Что делать с найденным (вывод автора). Если архив получен от внешнего разработчика, найденное возвращают ему замечанием, и исправление приходит новым комплектом; дальнейшие приёмы относятся к импорту из внешних репозиториев и выполняются над отдельной копией архива. Если файл для сборки не нужен (готовая библиотека для другой платформы, кэш), его удаляют в `%prep` и проверяют, что пакет собирается без него. Если файл нужен и его можно собрать, его собирают из исходного кода в том же пакете или отдельным пакетом, а готовый удаляют. Если исходного кода у файла нет (прошивка, тестовый образ), архив перепаковывают без него и записывают в перечне файлов импорта, что и почему удалено. Если без такого файла обойтись нельзя, исключение утверждает ответственный, и его обоснование хранится вместе с этим перечнем. Ту же проверку ставят в CI до загрузки в OBS, а в самом OBS её можно оформить сервисом проекта, см. главу [«Что ещё есть в OBS для контроля»](mechanisms.md).

#### Типичные ошибки

- Проверяют только свой `_meta`, а затравка приходит через `path` последнего элемента. Это видно по списку `<path>` в `_buildinfo`.
- Считают подтверждением `_buildinfo`. Он показывает, что OBS выбрал бы сейчас, а не то, из чего собран лежащий в репозитории RPM.
- Не замечают итог `unchanged`, и в результатах остаётся старый `_buildenv`. Скрипт выше помечает такие пакеты.
- Пустой список зависимостей в `_buildenv` (так бывает, если в исходных файлах пакета лежит собственный `_buildenv`) принимают за «нарушений нет».
- Образы KIWI и контейнеры пытаются проверить по `_buildenv`, а для них он не пишется.
- Считают собранным у себя любой пакет, у которого в `_buildenv` указан свой проект. RPM, загруженный прямо в `:full`, в `_buildenv` выглядит так же; если его `hdrmd5` нет среди результатов пакетов, сверка сообщит о возможной прямой загрузке или о неподтверждённом происхождении.

### Как настроить раскрутку (bootstrap) в OBS?

Отдельного режима раскрутки в OBS нет (в коде backend 2.10.34 слово bootstrap встречается только в тестовых данных), её собирают из штатных механизмов. Минимальный набор готовых RPM кладут в проект-затравку, поверх него собирают все свои пакеты из исходного кода, затем убирают затравку из пути и проверяют, что дистрибутив пересобирается сам из себя. Ниже порядок по шагам с файлами, командами и проверками. Имена проектов (`MyOS:…`), пакетов и адреса в примерах условные.

#### Структура проектов

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 390" width="100%" role="img" aria-label="Схема проектов до и после переключения. До: MyOS:Factory/standard ссылается через path на MyOS:Bootstrap/standard, тот через path на MyOS:Seed/seed с готовыми RPM, загруженными администратором; Bootstrap берёт исходные файлы пакетов из Factory через link и собирает только базовый набор. После: у MyOS:Factory/standard path нет, он собирается своими пакетами; MyOS:Verify/standard ссылается на Factory через link и path для проверочной пересборки; Seed и Bootstrap в путях не участвуют." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q4a-dim" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--dim)"/></marker></defs>
<rect x="0" y="0" width="720" height="390" rx="14" fill="var(--sub)"/>
<rect x="10" y="10" width="345" height="370" rx="12" fill="none" stroke="var(--line)" stroke-width="2"/>
<text x="182" y="36" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">До переключения</text>
<rect x="365" y="10" width="345" height="370" rx="12" fill="none" stroke="var(--line)" stroke-width="2"/>
<text x="537" y="36" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">После переключения</text>
<rect x="30" y="54" width="305" height="66" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="30" y="64" width="5" height="46" rx="2" fill="var(--good)"/>
<text x="46" y="76" font-size="14" fill="var(--main)" font-weight="600">MyOS:Factory / standard</text>
<text x="46" y="98" font-size="13" fill="var(--dim)">весь исходный код, итоговый проект</text>
<path d="M182 120 L182 150" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4a-dim)"/>
<text x="214" y="140" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">path</text>
<rect x="30" y="154" width="305" height="86" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="30" y="164" width="5" height="66" rx="2" fill="var(--b)"/>
<text x="46" y="176" font-size="14" fill="var(--main)" font-weight="600">MyOS:Bootstrap / standard</text>
<text x="46" y="198" font-size="13" fill="var(--dim)">link на Factory, собирает только</text>
<text x="46" y="217" font-size="13" fill="var(--dim)">базовый набор (onlybuild)</text>
<path d="M182 240 L182 270" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4a-dim)"/>
<text x="214" y="260" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">path</text>
<rect x="30" y="274" width="305" height="86" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="30" y="284" width="5" height="66" rx="2" fill="var(--red)"/>
<text x="46" y="296" font-size="14" fill="var(--main)" font-weight="600">MyOS:Seed / seed</text>
<text x="46" y="318" font-size="13" fill="var(--dim)">готовые RPM, загружены</text>
<text x="46" y="337" font-size="13" fill="var(--dim)">администратором</text>
<rect x="385" y="54" width="305" height="86" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="385" y="64" width="5" height="66" rx="2" fill="var(--good)"/>
<text x="401" y="76" font-size="14" fill="var(--main)" font-weight="600">MyOS:Factory / standard</text>
<text x="401" y="98" font-size="13" fill="var(--dim)">path нет: собирается</text>
<text x="401" y="117" font-size="13" fill="var(--dim)">своими пакетами</text>
<rect x="385" y="176" width="305" height="86" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="385" y="186" width="5" height="66" rx="2" fill="var(--b)"/>
<text x="401" y="198" font-size="14" fill="var(--main)" font-weight="600">MyOS:Verify / standard</text>
<text x="401" y="220" font-size="13" fill="var(--dim)">link и path на Factory,</text>
<text x="401" y="239" font-size="13" fill="var(--dim)">проверочная пересборка</text>
<path d="M537 176 L537 144" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4a-dim)"/>
<text x="569" y="166" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">path</text>
<rect x="385" y="290" width="305" height="70" rx="10" fill="var(--paper)" stroke="var(--dim)" stroke-width="2" stroke-dasharray="6 4"/>
<rect x="385" y="300" width="5" height="50" rx="2" fill="var(--dim)"/>
<text x="401" y="312" font-size="14" fill="var(--main)" font-weight="600">MyOS:Seed, MyOS:Bootstrap</text>
<text x="401" y="334" font-size="13" fill="var(--dim)">в путях не участвуют</text>
</svg>
<figcaption>Проекты и пути до и после переключения. Пока Bootstrap стоит в пути Factory, затравка видна Factory через путь Bootstrap; после переключения итоговый проект собирается только из своих пакетов.</figcaption>
</figure>

Схема из четырёх проектов:

- `MyOS:Seed`, репозиторий `seed` – затравка. Пакетов с исходным кодом в нём нет, только готовые RPM, загруженные администратором в `:full`. Это единственное место, где чужие готовые пакеты допускаются, и только на время раскрутки. Для каждого файла записывают SHA-256 и источник.
- `MyOS:Bootstrap`, репозиторий `standard` с путём на `MyOS:Seed/seed` – пересборка базового набора (компилятор, binutils, glibc, rpm и их зависимости) из своего исходного кода, но ещё готовыми инструментами затравки. Исходные файлы пакетов он берёт из `MyOS:Factory` по ссылке на проект и собирает только перечисленные пакеты (`BuildFlags: onlybuild`). Здесь же собирают упрощённые варианты пакетов, если они нужны для разрыва циклов.
- `MyOS:Factory`, репозиторий `standard` – итоговый проект со всеми исходными файлами пакетов. На время раскрутки у него путь на `MyOS:Bootstrap/standard`, после переключения путей нет совсем.
- `MyOS:Verify`, репозиторий `standard` – проверочная пересборка. По ссылке на проект он получает исходные файлы пакетов `MyOS:Factory`, через путь – пакеты этого проекта и собирает всё заново.

Затравка не противоречит требованию из предыдущего вопроса, пока остаётся инструментом раскрутки: в итоговом состоянии путь на неё снят, а в описях `_buildenv` её нет (вывод автора).

Из устройства OBS следуют четыре вещи, которые определяют порядок работы (вывод автора по коду). [Раскрытие пути: свой репозиторий первым](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L739-L768) [Склейка prjconf и секций Macros](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2195-L2262) [Конфигурация планировщика без Macros](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L1363-L1402) [obs-build: сравнение строк в %if · Build/Rpm.pm · 105–114](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L105-L114) [Итог unchanged: прежние файлы остаются](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L471-L493)

Первая: путь раскрывается по последнему элементу, поэтому пока у Factory путь на Bootstrap, Factory видит и затравку через путь Bootstrap. Своё перекрывает чужое, потому что первым в пути стоит собственный репозиторий, но пакет, который никто не пересобрал, тихо придёт из затравки.

Вторая: prjconf склеиваются только по раскрытому пути собираемого репозитория, от дальнего проекта к ближнему. Ссылка на проект конфигурацию не переносит, и Bootstrap, у которого в пути одна затравка, prjconf Factory не видит. Поэтому базовую конфигурацию (тип описания сборки, `Preinstall`, `Required` и остальное) загружают одним и тем же файлом и в Bootstrap, и в Factory, а prjconf затравки оставляют пустым. Повторы в списках при склейке не мешают: obs-build убирает их.

Третья: пока Bootstrap стоит в пути Factory, его prjconf попадает и в конфигурацию Factory. Особые строки Bootstrap поэтому ставят под условие `%if "%_project" == "MyOS:Bootstrap"`. Макрос `%_project` в начале склеенной конфигурации – это имя собираемого проекта и на сервере исходных файлов, и в планировщике.

Четвёртая: при итоге `unchanged` в репозитории остаются прежние RPM и прежний `_buildenv`. Если сравнение build-compare включено в Factory во время раскрутки, пересборка после снятия пути может дать `unchanged`, и итоговыми останутся пакеты, собранные ещё поверх затравки. Поэтому build-compare в Factory до конца раскрутки не включают.

#### Метаданные проектов

Затравка:

```xml
<project name="MyOS:Seed">
  <title>Затравка: готовые RPM для первой сборки</title>
  <description>Имена и SHA-256 файлов записаны в SEED-MANIFEST.sha256, источник каждого файла – в отдельном перечне.</description>
  <publish>
    <disable/>
  </publish>
  <repository name="seed">
    <arch>x86_64</arch>
  </repository>
</project>
```

Пересборка базового набора. Атрибут `linkedbuild="all"` разрешает собирать пакеты, видимые через ссылку на проект, как свои (по умолчанию они получают `excluded`). [Режимы linkedbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L99-L105) [Пакеты из ссылки на проект и linkedbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L871-L880)

```xml
<project name="MyOS:Bootstrap">
  <title>Базовый набор из своего исходного кода поверх затравки</title>
  <description/>
  <link project="MyOS:Factory"/>
  <publish>
    <disable/>
  </publish>
  <repository name="standard" linkedbuild="all">
    <path project="MyOS:Seed" repository="seed"/>
    <arch>x86_64</arch>
  </repository>
</project>
```

Итоговый проект на время раскрутки. Значения `rebuild` и `block` по умолчанию и так `transitive` и `all`, здесь они записаны явно, потому что раскрутке нужна пересборка при любом изменении зависимостей. [Режимы rebuild и block, значения по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L71-L85)

```xml
<project name="MyOS:Factory">
  <title>Итоговый проект</title>
  <description/>
  <repository name="standard" rebuild="transitive" block="all">
    <path project="MyOS:Bootstrap" repository="standard"/>
    <arch>x86_64</arch>
  </repository>
</project>
```

После переключения из `MyOS:Factory` удаляют элемент `<path>`, остальное не меняется.

В примерах для краткости нет элементов `person` и `group`. Создателя нового проекта OBS сам назначает сопровождающим, но при каждой следующей загрузке `_meta` назначения, которых нет в файле, удаляются. Поэтому в рабочих файлах роли записывают явно, а существующий проект правят так: выгружают текущий `_meta` командой `osc meta prj <проект>`, меняют в нём только нужный элемент и загружают обратно. [Создатель проекта становится сопровождающим](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L66-L78) [Роли, которых нет в _meta, удаляются](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/mixins/has_relationships.rb#L169-L207) [Удаление ролей, которых нет в загруженном _meta](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/mixins/has_relationships.rb#L96-L103)

Проверочная пересборка:

```xml
<project name="MyOS:Verify">
  <title>Проверочная пересборка</title>
  <description/>
  <link project="MyOS:Factory"/>
  <publish>
    <disable/>
  </publish>
  <repository name="standard" linkedbuild="all">
    <path project="MyOS:Factory" repository="standard"/>
    <arch>x86_64</arch>
  </repository>
</project>
```

Порядок создания важен. Проверка `_meta` ищет по имени проекты из `path` и `<link>`, а Bootstrap ссылается на Factory, Factory же ставит путь на Bootstrap. Поэтому сначала создают `MyOS:Seed`, затем `MyOS:Factory` без `<path>`, потом `MyOS:Bootstrap` и только после этого добавляют путь в `MyOS:Factory`. [Проверка элемента path](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1442-L1463) [Проверка ссылки на проект в _meta](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1422-L1440)

```sh
set -euo pipefail
osc meta prj MyOS:Seed -F seed.xml
osc meta prj MyOS:Factory -F factory-nopath.xml
osc meta prj MyOS:Bootstrap -F bootstrap.xml
osc meta prj MyOS:Factory -F factory.xml
osc meta prjconf MyOS:Factory -F base.prjconf
cat bootstrap-extra.prjconf base.prjconf > bootstrap.prjconf
osc meta prjconf MyOS:Bootstrap -F bootstrap.prjconf

# Затравка: файл контрольных сумм и загрузка в :full (нужны права администратора)
sha256sum seed/*.rpm > SEED-MANIFEST.sha256
for f in seed/*.rpm; do
  curl -fsS -u "$OBS_ADMIN:$OBS_ADMIN_PASSWORD" -T "$f" \
    "$OBS/build/MyOS:Seed/seed/x86_64/_repository/${f##*/}"
done
```

Загрузка в `_repository` принимает файлы `.rpm`, `.deb` и подобные. Архив `.cpio` она тоже принимает. Однако в 2.10.34 фильтр имён внутри архива записан в одинарных кавычках Perl, переменная со списком расширений в нём не подставляется, и RPM и DEB из архива отклоняются с ошибкой «illegal file in cpio archive». Поэтому RPM загружают по одному, как в примере. Ключ `ignoreolder` не даёт заменить одноимённый RPM более старой версией. [Загрузка RPM в :full и событие scanrepo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1529-L1587) [Список расширений двоичных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L114-L115) [Загрузка в :full и фильтр имён в архиве cpio](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1529-L1542) [Отказ: illegal file in cpio archive](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSHTTP.pm#L430-L436) [Маршруты файлов результата и _repository](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4303-L4305) [API: загрузка двоичных файлов только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L15-L29)

#### prjconf

Базовая конфигурация `base.prjconf` для Factory и Bootstrap (пример условный, имена пакетов зависят от базового дистрибутива; строки `Preinstall`, `VMinstall` и `Required` взяты по мотивам prjconf `openSUSE:Factory`):

```text
Type: spec
Repotype: rpm-md

# Preinstall: пакеты, которые разворачиваются в среде первыми
ExpandFlags: preinstallexpand
Preinstall: rpm
# дополнительно для сборки в виртуальной машине
VMinstall: perl-base util-linux grep
# в каждой среде, изменение запускает пересборку
Required: rpm-build
# в каждой среде, обычно пересборку не запускает
Support: gcc make

# выбор при нескольких поставщиках одной зависимости
Prefer: libfoo1
# не тянуть зависимость doc-tools у пакета hello-doc
Ignore: hello-doc:doc-tools
# заменить зависимость набором пакетов
Substitute: java-devel java-21-openjdk-devel
```

Что делает каждая строка, по коду obs-build и OBS:

- `Type` и `Repotype` задают тип описания сборки и формат метаданных репозитория. [obs-build: ключевые слова prjconf · Build.pm · 192–420](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L192-L420)
- `Preinstall` – пакеты, которые разворачиваются первыми и получают пометку `preinstall`. Без `ExpandFlags: preinstallexpand` список пометок `preinstall` берётся как есть: зависимости перечисленных пакетов в него не добавляются (в среду они попадают обычным раскрытием, но без этой пометки), а если какого-то пакета из списка нет в пуле, пакет получает `unresolvable`: обычно уже при раскрытии зависимостей (например, «nothing provides …»), иначе при следующей проверке с сообщением «missing pre/vminstalls». С этим флагом OBS сам раскрывает зависимости перечисленных пакетов, но если раскрыть их не удалось, состояние `broken` получает весь репозиторий, ещё до проверки отдельных пакетов; в prjconf `openSUSE:Factory` стоит именно `ExpandFlags: preinstallexpand` и `Preinstall: rpm -rpm-config-SUSE`. [obs-build: Preinstall, VMinstall и preinstallexpand · Build.pm · 491–514](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L491-L514) [ExpandFlags: preinstallexpand](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L492-L496) [Ошибка missing pre/vminstalls](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L979-L985) [build.opensuse.org: prjconf проекта openSUSE:Factory, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory/_config)
- `VMinstall` добавляет пакеты с пометкой `vminstall`. Комментарий в prjconf `openSUSE:Factory` объясняет выбор `perl-base`, `util-linux` и `grep`: «build (obs_build) is written in perl, relies on grep and util-linux tools. Thus install them early».
- `Required` и `Support` попадают в каждую среду. Разница в пересборке: `Required` входит в зависимости, по которым планировщик решает о пересборке, `Support` обычно нет: исключение – пакет, который указан и в spec-файле или в `Required`. Для образа `preinstallimage` учитывается весь набор. Если список `Keep` пуст, подпакеты самого собираемого пакета из `Required` и `Support` исключаются. [obs-build: состав среды get_build · Build.pm · 517–565](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L517-L565) [obs-build: зависимости для решения о пересборке · Build.pm · 619–652](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L619-L652) [Планировщик: состав образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L72-L121)
- `Prefer` задаёт предпочтительный пакет, когда одну зависимость предоставляют несколько пакетов (ошибка «have choice for …»). `Prefer: -имя` понижает пакет в выборе, но если других пакетов, которые удовлетворяют этой зависимости, нет, выбран будет он. `Ignore: имя` отбрасывает эту зависимость у всех пакетов среды, `Ignore: пакет:зависимость` – только у указанного пакета среды. На прямые `BuildRequires` собираемого пакета `Ignore` не действует: сервер раскрывает зависимости библиотекой perl-BSSolv, и проверка `Ignore` в ней стоит только при раскрытии зависимостей уже выбранных пакетов. `Substitute` заменяет имя зависимости набором пакетов. [obs-build: разбор Prefer, Ignore, Conflict · Build.pm · 100–128](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L100-L128) [obs-build: раскрытие зависимостей expand · Build.pm · 990–1176](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L990-L1176) [Планировщик раскрывает зависимости через perl-BSSolv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L1042-L1050) [_buildinfo раскрывает зависимости через perl-BSSolv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/Checker.pm#L140-L157) [perl-BSSolv, текущая версия: проверка Ignore у зависимостей выбранных пакетов](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L1190-L1206) [perl-BSSolv, текущая версия: Ignore при раскрытии зависимостей выбранного пакета](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L1675-L1682) [perl-BSSolv, текущая версия: прямые зависимости без проверки Ignore](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L2343-L2388) [perl-BSSolv, текущая версия: Prefer: -имя не исключает единственного поставщика](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L1915-L1936) [perl-BSSolv, текущая версия: применение Prefer к нерешённым зависимостям](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L2644-L2655)
- Секция `Macros:` … `:Macros` попадает в `/root/.rpmmacros` внутри среды сборки, а obs-build добавляет её и к макросам, по которым разбираются spec-файлы. [obs-build: секция Macros в /root/.rpmmacros · build-recipe-spec · 67–70](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-spec#L67-L70) [obs-build: ключевые слова prjconf · Build.pm · 192–420](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L192-L420)
- `BuildFlags`. В коде 2.10.34 обрабатываются `onlybuild:<пакет>` (собирать только перечисленные пакеты), `genmetaalgo:<число>` и `logidlelimit:<секунды>`, в obs-build по gitlink – `vmfstype` и `kiwiprofile`. Флаг `excludebuild`, который встречается в prjconf проектов openSUSE, появился в текущей ветке master, в 2.10.34 его нет. [BuildFlags: genmetaalgo и onlybuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L300-L316) [onlybuild: прочие пакеты получают excluded](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L832-L840) [BuildFlags: logidlelimit](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L1060-L1062) [obs-build: BuildFlags vmfstype · build-vm · 590](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-vm#L590) [obs-build: BuildFlags kiwiprofile · build-recipe-kiwi · 510–513](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-kiwi#L510-L513) [Текущая ветка master, не 2.10.34: BuildFlags excludebuild](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L456-L461)
- `ExpandFlags`: кроме `preinstallexpand`, в коде есть `ignoreconflicts` и `unorderedimagerepos` для образов. [obs-build: раскрытие зависимостей expand · Build.pm · 990–1176](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L990-L1176) [ExpandFlags: unorderedimagerepos](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L136-L141)

В списках `!имя` убирает значение, унаследованное из prjconf дальше по пути, `!*` очищает весь список. [obs-build: ключевые слова prjconf · Build.pm · 192–420](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L192-L420)

Добавку для Bootstrap (`bootstrap-extra.prjconf`) соединяют с базовой частью в один файл. Её строки стоят под условием по имени собираемого проекта, потому что склейка передаёт их и в Factory, пока Bootstrap в пути. Условие такого вида использует prjconf `openSUSE:Factory:Rings:0-Bootstrap`, а сравнение строк в `%if` obs-build поддерживает. Склейка на сервере исходных файлов рассчитана на несколько секций `Macros` внутри условий (комментарий в коде: «probably some multiple macro sections with %if statements»). Работу условия на своём стенде проверяют по `_buildinfo` пакетов Factory и Bootstrap. [build.opensuse.org: prjconf проекта openSUSE:Factory:Rings:0-Bootstrap, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Rings:0-Bootstrap/_config) [obs-build: сравнение строк в %if · Build/Rpm.pm · 105–114](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L105-L114) [Склейка prjconf и секций Macros](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2195-L2262)

```text
%if "%_project" == "MyOS:Bootstrap"
BuildFlags: onlybuild:gcc onlybuild:binutils onlybuild:glibc onlybuild:rpm
Macros:
%_with_bootstrap 1
:Macros
%endif
```

Конфигурация `MyOS:Verify` – одна строка `Support: !build-compare`. Если после раскрутки в Factory включат build-compare, в Verify он отключится: там каждая сборка должна дать свежий `_buildenv`.

#### Как OBS выбирает пакеты для сборочной среды

Цепочка такая. Сервер исходных файлов разбирает spec-файл по склеенной конфигурации (с секциями `Macros`) и получает список `BuildRequires`. Планировщик строит пул по раскрытому пути, где пакет с данным именем берётся из первого репозитория. Функция `get_build` из obs-build добавляет `Preinstall`, `Required` и `Support`, убирает отрицательные зависимости и применяет `Substitute`, а функция `expand` раскрывает зависимости с учётом `Prefer`, `Ignore` и `Conflict`. Если пакета, который удовлетворяет зависимости, нет, пакет получает `unresolvable` с сообщением «nothing provides …», если таких пакетов несколько и `Prefer` не помог – «have choice for …». Затем добавляются `Preinstall` и `VMinstall`, при включённом DoD проверяется, всё ли скачано, и заполняются записи `bdep`. [Разбор spec-файла с вариантом _multibuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1620-L1632) [Пул пакетов по раскрытому пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L388-L448) [obs-build: состав среды get_build · Build.pm · 517–565](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L517-L565) [obs-build: раскрытие зависимостей expand · Build.pm · 990–1176](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L990-L1176) [Состав среды и записи bdep](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L933-L1045)

Посмотреть, как это сработало для конкретного пакета, можно запросом `_buildinfo?debug=1`. Состояния и сообщения `unresolvable` всех пакетов отдаёт `osc api '/build/MyOS:Factory/_result'`, внутри рабочей копии проекта то же показывает `osc r -v`.

#### Циклические зависимости

Планировщик сортирует пакеты репозитория по зависимостям и находит циклы. Пакеты цикла планировщик обрабатывает за несколько проходов. Сначала собираются пакеты с изменёнными исходными файлами, остальные ждут, пока идут сборки первого прохода. Порядок и найденные циклы показывает `_builddepinfo` с параметром `view=order`: [Сортировка пакетов и поиск циклов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L591-L601) [Проходы по пакетам цикла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L765-L809) [_builddepinfo и view=order](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3268-L3300) [Схема builddepinfo с cycle](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L670-L682)

```sh
osc api '/build/MyOS:Factory/standard/x86_64/_builddepinfo?view=order'
# в ответе: <cycle><package>…</package><package>…</package></cycle>
```

Чтобы собрать пакет цикла, его зависимости уже должны существовать в пуле в каком-то виде. При первой сборке их даёт затравка, поэтому циклы базового набора разрываются сами, если нужные пакеты есть в `MyOS:Seed` (вывод автора). Если затравку хочется сделать меньше или цикл проходит через пакеты, которых в ней нет, есть три приёма.

Первый – строка `Ignore: пакет:зависимость` в добавке Bootstrap под тем же условием `%if`. Она действует только в Bootstrap, в Factory пакет собирается с полным набором зависимостей. Так убирают зависимость, которую тянет пакет среды; прямой `BuildRequires` собираемого пакета так не убрать, для него нужен второй приём.

Второй – упрощённый вариант пакета через `%bcond`. Разбор spec-файлов в obs-build понимает `%bcond_with`, `%{with …}` и `%{without …}`, а макрос `%_with_bootstrap` задаётся секцией `Macros` в добавке Bootstrap (пример выше). В этом случае spec-файл выглядит так (пример условный): [obs-build: %bcond_with и %{with} · Build/Rpm.pm · 330–349](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L330-L349)

```text
%bcond_with bootstrap
Name:           hello
Version:        1.2
Release:        0
BuildRequires:  gcc make
%if %{without bootstrap}
BuildRequires:  doc-tools
%endif
```

Чтобы пример сработал, в добавку Bootstrap добавляют `onlybuild:hello`. Тогда в Bootstrap пакет соберётся без `doc-tools`, в Factory – полностью.

Третий – отдельный вариант через `_multibuild` (`<multibuild><flavor>bootstrap</flavor></multibuild>`). Сервер исходных файлов передаёт имя варианта в разбор spec-файла, сборочный узел передаёт его сборке ключом `--buildflavor`, а obs-build по gitlink подставляет его в spec-файл вместо `@BUILD_FLAVOR@`. Учитывается ли вариант пакета при разборе зависимостей, определяет версия пакета `build` на сервере. Пакет сервера 2.10.34 требует `build >= 20200110`, а gitlink указывает на код 2017 года, поэтому этот приём проверяют на стенде. [Схема _multibuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L1876-L1880) [Разбор spec-файла с вариантом _multibuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1620-L1632) [Узел передаёт --buildflavor](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3148-L3151) [obs-build: подстановка @BUILD_FLAVOR@ · substitutedeps · 76–119](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/substitutedeps#L76-L119) [Пакет сервера требует build и perl-BSSolv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L105-L106)

Строка `#!BuildIgnore:` в spec-файле тоже убирает зависимость, но действует во всех проектах, где пакет собирают по этому spec-файлу, поэтому для раскрутки подходит хуже.

#### Шаги раскрутки

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 524" width="100%" role="img" aria-label="Схема раскрутки по шагам: 1. Затравка: Минимальный набор готовых RPM загружен в MyOS:Seed, для каждого файла записаны SHA-256 и источник.; 2. Сборка поверх затравки: Исходные файлы пакетов в MyOS:Factory, build-compare выключен. Bootstrap собирает базовый набор поверх Seed, Factory – всё поверх Bootstrap.; 3. Снять путь и пересобрать: У Factory удаляется path, cmd=rebuild пересобирает всё из пакетов Factory. unresolvable показывает, каких пакетов не хватает.; 4. Проверка _buildenv в Factory: У каждого пакета свежий итог succeeded, в _buildenv только MyOS:Factory.; 5. Проверочная пересборка: MyOS:Verify собирает всё заново поверх Factory, RPM сравниваются с Factory.; 6. Решение: Нет необъяснённых расхождений: раскрутка закончена, путь без Seed и Bootstrap, в _buildenv только свои проекты. Если не хватает пакетов, возврат к шагу 2; если при сравнении остались необъяснённые расхождения, решение – ещё один проход с шага 3." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q4b-dim" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--dim)"/></marker><marker id="faq-q4b-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker><marker id="faq-q4b-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
<rect x="0" y="0" width="720" height="524" rx="14" fill="var(--sub)"/>
<circle cx="38" cy="56.0" r="16" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<text x="38" y="61.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">1</text>
<rect x="66" y="20" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="66" y="30" width="5" height="52" rx="2" fill="var(--red)"/>
<text x="82" y="42" font-size="14" fill="var(--main)" font-weight="600">Затравка</text>
<text x="82" y="64" font-size="13" fill="var(--dim)">Минимальный набор готовых RPM загружен в MyOS:Seed, для каждого файла</text>
<text x="82" y="83" font-size="13" fill="var(--dim)">записаны SHA-256 и источник.</text>
<circle cx="38" cy="140.0" r="16" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<text x="38" y="145.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">2</text>
<rect x="66" y="104" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="66" y="114" width="5" height="52" rx="2" fill="var(--b)"/>
<text x="82" y="126" font-size="14" fill="var(--main)" font-weight="600">Сборка поверх затравки</text>
<text x="82" y="148" font-size="13" fill="var(--dim)">Исходные файлы пакетов в MyOS:Factory, build-compare выключен. Bootstrap</text>
<text x="82" y="167" font-size="13" fill="var(--dim)">собирает базовый набор поверх Seed, Factory – всё поверх Bootstrap.</text>
<path d="M38 72.0 L38 120.0" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4b-dim)"/>
<circle cx="38" cy="224.0" r="16" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<text x="38" y="229.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">3</text>
<rect x="66" y="188" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="66" y="198" width="5" height="52" rx="2" fill="var(--wait)"/>
<text x="82" y="210" font-size="14" fill="var(--main)" font-weight="600">Снять путь и пересобрать</text>
<text x="82" y="232" font-size="13" fill="var(--dim)">У Factory удаляется path, cmd=rebuild пересобирает всё из пакетов Factory.</text>
<text x="82" y="251" font-size="13" fill="var(--dim)">unresolvable показывает, каких пакетов не хватает.</text>
<path d="M38 156.0 L38 204.0" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4b-dim)"/>
<circle cx="38" cy="308.0" r="16" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<text x="38" y="313.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">4</text>
<rect x="66" y="272" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="66" y="282" width="5" height="52" rx="2" fill="var(--b)"/>
<text x="82" y="294" font-size="14" fill="var(--main)" font-weight="600">Проверка _buildenv в Factory</text>
<text x="82" y="316" font-size="13" fill="var(--dim)">У каждого пакета свежий итог succeeded, в _buildenv только MyOS:Factory.</text>
<path d="M38 240.0 L38 288.0" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4b-dim)"/>
<circle cx="38" cy="392.0" r="16" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<text x="38" y="397.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">5</text>
<rect x="66" y="356" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="66" y="366" width="5" height="52" rx="2" fill="var(--b)"/>
<text x="82" y="378" font-size="14" fill="var(--main)" font-weight="600">Проверочная пересборка</text>
<text x="82" y="400" font-size="13" fill="var(--dim)">MyOS:Verify собирает всё заново поверх Factory, RPM сравниваются с</text>
<text x="82" y="419" font-size="13" fill="var(--dim)">Factory.</text>
<path d="M38 324.0 L38 372.0" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4b-dim)"/>
<circle cx="38" cy="476.0" r="16" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<text x="38" y="481.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">6</text>
<rect x="66" y="440" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="66" y="450" width="5" height="52" rx="2" fill="var(--good)"/>
<text x="82" y="462" font-size="14" fill="var(--main)" font-weight="600">Решение</text>
<text x="82" y="484" font-size="13" fill="var(--dim)">Нет необъяснённых расхождений: раскрутка закончена, путь без Seed и</text>
<text x="82" y="503" font-size="13" fill="var(--dim)">Bootstrap, в _buildenv только свои проекты.</text>
<path d="M38 408.0 L38 456.0" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4b-dim)"/>
<path d="M606 234.0 L676 234.0 L676 140.0 L610 140.0" fill="none" stroke="var(--red)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#faq-q4b-red)"/>
<text x="690" y="182.0" font-size="13" fill="var(--main)" text-anchor="middle" transform="rotate(-90 690 182.0)">к шагу 2</text>
<path d="M606 476.0 L636 476.0 L636 214.0 L610 214.0" fill="none" stroke="var(--wait)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#faq-q4b-wait)"/>
<text x="650" y="350.0" font-size="13" fill="var(--main)" text-anchor="middle" transform="rotate(-90 650 350.0)">к шагу 3</text>
</svg>
<figcaption>Раскрутка по шагам. Нехватка пакетов возвращает к шагу 2, необъяснённые расхождения после сравнения – к новому проходу с шага 3.</figcaption>
</figure>

1. Затравка. Минимальный набор RPM, на котором собирается базовый набор, загружают в `MyOS:Seed`. Для каждого файла записывают SHA-256 и источник получения. Состав затравки удобно определить по `_buildinfo` пакетов базового набора на уже существующем дистрибутиве (вывод автора).
2. Сборка поверх затравки. Все исходные файлы пакетов загружают в `MyOS:Factory`, создают `MyOS:Bootstrap` и ставят путь Factory на Bootstrap; build-compare в Factory не включён. Bootstrap собирает базовый набор поверх затравки, Factory – всё поверх Bootstrap. Собранные пакеты Factory перекрывают одноимённые пакеты Bootstrap и затравки, и при `rebuild="transitive"` зависимые пакеты пересобираются сами. Ошибки «nothing provides» означают, что в Factory не хватает пакета или в затравке не хватает готового RPM, «have choice» снимается строкой `Prefer`. Шаг закончен, когда в обоих проектах нет состояний `unresolvable`, `broken` и `failed`.
3. Снять путь и пересобрать. Дожидаются, пока в Factory не останется заданий в очереди и в работе, запоминают время начала прохода, удаляют `<path>` из `_meta` Factory, проверяют, что путь снят, и запускают полный проход командой `rebuild`. Пока идёт переключение, в Factory ничего не фиксируют, а часы сервера CI и сервера OBS синхронизированы: время начала сравнивается со временем создания заданий, которое ставит планировщик. Теперь каждый пакет собирается только из пакетов Factory, которые сами собраны из своего исходного кода на шаге 2. Сначала смотрят состояние самого репозитория: если `Preinstall` или `VMinstall` не раскрываются, весь репозиторий получит `broken`. Пакет, которому чего-то не хватает, получит `unresolvable` (например, «nothing provides …»). В обоих случаях в Factory добавляют исходные файлы недостающего пакета, возвращают путь и повторяют шаг 2.
4. Проверка `_buildenv` в Factory. После прохода у каждого пакета Factory свежий итог `succeeded`, а в его `_buildenv` встречается только `MyOS:Factory`. Это проверяет скрипт из предыдущего вопроса с ключом `--since`: задание каждого пакета должно быть создано после начала прохода. Сообщения о неподтверждённом происхождении у пакетов циклов обычно значат, что пакет собран на сборке другого пакета цикла из предыдущего прохода, после первого прохода – возможно, ещё на сборке с путём. Их разбирают по журналу загрузок администратора; если прямых загрузок не было, проводят ещё один полный проход так же, как в шаге 6, а оставшиеся у пакетов циклов случаи после разбора полного перечня принимают ключом `--replaced-ok` (вывод автора).
5. Проверочная пересборка. Запоминают время начала (`VERIFY_START=$(date +%s)`), создают `MyOS:Verify` и ждут окончания сборки. В новом Verify ещё нет результатов прежних сборок, поэтому каждый пакет собирается заново. Первые пакеты собираются поверх пакетов Factory, следующие – и поверх уже собранных в Verify, поскольку собственный репозиторий стоит в пути первым. Затем RPM из Verify сравнивают с RPM из Factory. Если проверку повторяют в уже существующем Verify, новое задание для каждого пакета само не появится: проход запускают командой `rebuild` и проверяют скриптом с `--since`, взяв `VERIFY_START` заново непосредственно перед этой командой. [Раскрытие пути: свой репозиторий первым](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L739-L768) [API: команды rebuild и wipe](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L25-L85)
6. Решение. Если необъяснённых расхождений нет, раскрутка закончена. Если есть, проводят ещё один полный проход Factory: путь уже снят, поэтому `_meta` не меняют, а заново берут `FACTORY_START` и запускают `rebuild`, затем повторяют проверку и сравнение.

Команды к шагам 3 и 4 (адрес и учётные данные условные): [API: команды rebuild и wipe](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L25-L85) [Маршрут POST /build/<проект> cmd](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6705-L6705) [История заданий и фильтры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3105-L3130)

```sh
set -euo pipefail
: "${OBS:?адрес API}" "${AUTH:?учётные данные}"
# шаг 3: заданий в Factory нет; время начала берут до снятия пути
FACTORY_START=$(date +%s)
osc meta prj MyOS:Factory > factory.xml
# у репозитория standard должен быть ровно один путь – на Bootstrap; снять только его
python3 - factory.xml <<'PY'
import sys, xml.etree.ElementTree as ET
tree = ET.parse(sys.argv[1])
root = tree.getroot()
repos = root.findall("repository[@name='standard']")
if root.tag != 'project' or root.get('name') != 'MyOS:Factory' or len(repos) != 1:
    sys.exit('ожидался проект MyOS:Factory с одним репозиторием standard')
repo = repos[0]
paths = repo.findall('path')
if [(p.get('project'), p.get('repository')) for p in paths] != [('MyOS:Bootstrap', 'standard')]:
    sys.exit('путь репозитория standard не такой, как ожидался: переключение прервано')
repo.remove(paths[0])
tree.write(sys.argv[1], encoding='unicode')
PY
osc meta prj MyOS:Factory -F factory.xml
# контрольное чтение: путь действительно снят
osc meta prj MyOS:Factory > factory-after.xml
python3 - factory-after.xml <<'PY'
import sys, xml.etree.ElementTree as ET
root = ET.parse(sys.argv[1]).getroot()
repos = root.findall("repository[@name='standard']")
if root.tag != 'project' or root.get('name') != 'MyOS:Factory' or len(repos) != 1:
    sys.exit('ожидался проект MyOS:Factory с одним репозиторием standard')
if repos[0].findall('path'):
    sys.exit('путь не снят')
PY
curl -fsS -u "$AUTH" -X POST \
  "$OBS/build/MyOS:Factory?cmd=rebuild&repository=standard&arch=x86_64"
# состояние пакетов: повторять, пока идёт проход
osc api '/build/MyOS:Factory/_result?repository=standard&arch=x86_64'
# итоги прохода по истории заданий
osc api "/build/MyOS:Factory/standard/x86_64/_jobhistory?endtime_start=$FACTORY_START&limit=100000" \
  | grep -o 'code="[a-z]*"' | sort | uniq -c
# шаг 4: _buildenv каждого пакета, задания не раньше начала прохода
python3 check_buildenv.py --api "$OBS" --project MyOS:Factory --allow MyOS:Factory/standard --since "$FACTORY_START"
```

Для сравнения RPM подходит тот же сценарий, который OBS вызывает при сборке. Когда в среде есть пакет `build-compare` (строка `Support: build-compare`), obs-build после сборки запускает `/usr/lib/build/same-build-result.sh` с каталогом прежних пакетов и каталогами новых RPM и SRPM. Если сценарий признал их одинаковыми, задание получает итог `unchanged`, и прежние файлы остаются в репозитории. Вручную сценарий вызывают с теми же аргументами на каталогах с RPM из Factory и Verify (вывод автора). Правила сравнения определяет пакет build-compare, его код здесь не разбирался. Совпадение по правилам build-compare не означает побайтовой воспроизводимости. Комментарий в prjconf `openSUSE:Factory` описывает механизм так: «remove build-compare support to disable "same result" package dropping». [obs-build: сравнение с прежним результатом · build-recipe-spec · 225–237](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-spec#L225-L237) [Итог unchanged у сборочного узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3914-L3920) [Итог unchanged: прежние файлы остаются](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L471-L493) [build.opensuse.org: prjconf проекта openSUSE:Factory, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory/_config)

RPM из разных проектов различаются и по построению. В них может различаться номер сборки в Release (по умолчанию `<CI_CNT>.<B_CNT>`, счётчики у каждого проекта свои, но могут и совпасть), адрес DISTURL вида `obs://<имя установки>/<проект>/<репозиторий>/<srcmd5>-<пакет>` и значение `%vendor` вида `obs://<имя установки>/<проект>`. В нём стоит сам собираемый проект или ближайший родительский по имени, у которого есть собственный ключ подписи, а если такого нет, сам собираемый проект. У Factory и Verify оно совпадёт, только если ключ есть у общего родителя (например, `MyOS`), а своих ключей у них нет. При сравнении эти поля разбирают отдельно (вывод автора). [obs-build: ключевые слова prjconf · Build.pm · 192–420](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L192-L420) [Формат DISTURL с именем проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L774-L774) [Склейка prjconf и секций Macros](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2195-L2262)

После раскрутки в Factory можно включить `Support: build-compare`. Итог `unchanged` тогда сохраняет пакеты и файлы `_buildenv`, уже проверенные на шагах 4 и 5.

#### Критерий готовности

Раскрутка закончена, когда одновременно выполнено следующее:

- в `_meta` проекта `MyOS:Factory` нет `<path>`, и в `_buildinfo` любого пакета Factory список `<path>` состоит из одного `MyOS:Factory/standard`;
- после полного прохода, сделанного уже без пути, все пакеты Factory в состоянии `succeeded` (или `excluded`/`disabled` по решению), без `unresolvable`, `broken` и `failed`;
- в `_buildenv` каждого успешно собранного пакета Factory (исключённые и отключённые пакеты учитываются отдельно) встречается только `MyOS:Factory`, итогов `unchanged` в этом проходе нет;
- все пакеты `MyOS:Verify` собраны, и в их `_buildenv` встречаются только `MyOS:Verify` и `MyOS:Factory`;
- RPM из Verify и Factory совпадают по набору пакетов и версиям, а различия содержимого, кроме полей из предыдущего раздела, объяснены и записаны.

Заранее неизвестно, сколько проходов потребуется, в проверенных источниках их число не указано. Раскрутку заканчивают, когда выполнены все условия выше.

#### Автоматическая проверка

Тот же скрипт `check_buildenv.py` из предыдущего вопроса проверяет оба проекта:

```sh
set -euo pipefail
# FACTORY_START – время начала прохода Factory из шага 3;
# VERIFY_START – время перед созданием Verify (шаг 5), для повторного прохода – перед его rebuild
: "${FACTORY_START:?время начала прохода Factory}" "${VERIFY_START:?время начала прохода Verify}"
# Factory после прохода без пути: только свои пакеты, итог unchanged недопустим
python3 check_buildenv.py --api "$OBS" --project MyOS:Factory --allow MyOS:Factory/standard --since "$FACTORY_START"
# Verify: разрешены только Verify и Factory
python3 check_buildenv.py --api "$OBS" --project MyOS:Verify --allow MyOS:Verify/standard,MyOS:Factory/standard --since "$VERIFY_START"
```

Ключ `--unchanged-ok` нужен позже, в обычной работе с включённым build-compare: итог `unchanged` тогда ожидаем, а `_buildenv` остаётся от уже проверенной сборки.

#### Как это устроено в openSUSE

Публичный API build.opensuse.org отдаёт метаданные и prjconf проектов openSUSE без входа. На 14.12.2026 картина такая:

- у репозитория `standard` проекта `openSUSE:Factory` нет элементов `path`, он собирается из собственных пакетов, атрибут `rebuild="local"`. У репозитория `ports` того же проекта путей тоже нет; [build.opensuse.org: _meta проекта openSUSE:Factory, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory/_meta)
- проект `openSUSE:Factory:Rings:0-Bootstrap` назван «The bootstrap cycle of factory», его репозиторий `standard` (`rebuild="direct"`) ссылается на `openSUSE:Factory/ports`; [build.opensuse.org: _meta проекта openSUSE:Factory:Rings:0-Bootstrap, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Rings:0-Bootstrap/_meta)
- `openSUSE:Factory:Rings:1-MinimalX` («2nd ring based on Bootstrap and building the product DVD») ссылается на `openSUSE:Factory:Rings:0-Bootstrap/standard`; [build.opensuse.org: _meta проекта openSUSE:Factory:Rings:1-MinimalX, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Rings:1-MinimalX/_meta)
- проект `openSUSE:Factory:Staging:A` ссылается на оба кольца элементами `<link project=…>`, его репозиторий `standard` с `linkedbuild="all"` собирается поверх репозитория `bootstrap_copy`, а тот – поверх `openSUSE:Factory:Staging/standard`, который ссылается на `openSUSE:Factory/ports`; [build.opensuse.org: _meta проекта openSUSE:Factory:Staging:A, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Staging:A/_meta) [build.opensuse.org: _meta проекта openSUSE:Factory:Staging, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Staging/_meta)
- prjconf кольца `0-Bootstrap` ограничивает сборку строками `BuildFlags: excludebuild:…` под условием `%if "%_project" == "openSUSE:Factory:Rings:0-Bootstrap" || …`. [build.opensuse.org: prjconf проекта openSUSE:Factory:Rings:0-Bootstrap, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Rings:0-Bootstrap/_config)

Названия колец знает и сам OBS 2.10.34: модуль `obs_factory` использует префикс `:Rings`, а задача наполнения тестовой базы создаёт проекты `openSUSE:Factory:Rings:0-Bootstrap`, `openSUSE:Factory:Rings:1-MinimalX` и `openSUSE:Factory:Staging:A`. [Модуль obs_factory: префикс :Rings](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/obs_factory/distribution.rb#L1-L25) [Тестовые проекты Rings и Staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/tasks/dev.rake#L281-L283)

Из этих данных видно, что репозитории `standard` и `ports` проекта openSUSE:Factory самодостаточны, а кольца и staging-проекты собирают подмножества пакетов поверх `ports` для проверки изменений (вывод автора). Как был раскручен сам `openSUSE:Factory` в начале своей истории, по этим данным установить нельзя. Сведений о раскрутке SUSE Linux Enterprise в просмотренных открытых данных нет.

#### Свой образ сборочной среды (preinstallimage)

Образ ускоряет подготовку среды: вместо установки десятков пакетов сборочный узел распаковывает готовый архив. Для раскрутки он не обязателен.

Чтобы собрать свой образ, в `MyOS:Factory` создают пакет, например `preinstallimage-base`, с единственным файлом `_preinstallimage`. По имени файла obs-build определяет тип сборки `preinstallimage` и разбирает файл как spec (пример условный): [obs-build: описание сборки _preinstallimage · Build.pm · 1300–1327](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L1300-L1327)

```text
Name:           preinstallimage-base
BuildRequires:  gcc make
```

Планировщик считает состав образа так же, как среду обычной сборки: `BuildRequires` из файла плюс `Preinstall`, `VMinstall`, `Required` и `Support`. Сборка упаковывает установленную среду в `preinstallimage.tar.gz` и пишет рядом `preinstallimage.info` со списком `hdrmd5` пакетов. После сборки планировщик регистрирует образ в репозитории. [Планировщик: состав образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L72-L121) [obs-build: сборка образа · build-recipe-preinstallimage · 33–74](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-preinstallimage#L33-L74) [Регистрация собранного образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L130-L189)

Сервер репозиториев рассматривает образы не меньше чем из двух пакетов, с известными размером и `hdrmd5` самого образа. Все пакеты образа должны входить по `hdrmd5` в набор, который нужен сборке, а собственный образ собираемого пакета исключается. Из оставшихся выбирается образ, в котором больше всего пакетов. Сборочный узел повторяет эту проверку перед распаковкой, а при сборке нового `_preinstallimage` берёт только образ, в котором не хватает хотя бы одного нужного пакета. [Выбор образа preinstallimage](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L138-L168) [Образ подходит, только если совпали все hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2005-L2022)

Отсюда два следствия (вывод автора). Чем больше `BuildRequires` в `_preinstallimage`, тем меньше сборок смогут им воспользоваться, поэтому в образ кладут общий для всех минимум. Образ, собранный во время раскрутки поверх затравки, после замены её пакетов своими перестаёт подходить по `hdrmd5`, и при `rebuild="transitive"` пакет образа пересобирается вместе с остальными.

#### Типичные ошибки

- Снимают путь у Factory, но оставляют его через другой проект. Раскрытый путь проверяют по `<path>` в `_buildinfo`, а не по своему `_meta`.
- Пакет с данным именем есть только в затравке, и пока она в пути, он тихо попадает в среду. Его видно по `_buildenv` (проект `MyOS:Seed`) или после снятия пути по «nothing provides».
- В prjconf затравки или в добавке Bootstrap лежат строки без условия `%if "%_project" == …`. Они действуют и в Factory: например, `BuildFlags: onlybuild:…` из Bootstrap оставит Factory собирать только базовый набор.
- Во время раскрутки у Factory стоит `rebuild="local"` или `direct`. Тогда при замене пакетов затравки своими в режиме `local` зависимые пакеты не пересобираются, а в режиме `direct` пересобираются только прямо зависящие. Остальные остаются собранными старыми инструментами. [Режимы rebuild и block, значения по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L71-L85)
- Атрибут `block="never"` у репозиториев раскрутки: пакеты собираются, не дождавшись зависимостей, из неполного набора. [Режимы rebuild и block, значения по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L71-L85)
- В Factory во время раскрутки включён build-compare. Проход после снятия пути даёт `unchanged`, и в репозитории остаются RPM, собранные ещё поверх затравки, вместе со старым `_buildenv`. Скрипт без `--unchanged-ok` это ловит.
- `unchanged` принимают за побайтовую воспроизводимость. Это совпадение по правилам build-compare.
- В Bootstrap загружена только добавка с условием `%if`, без базовой конфигурации. Ссылка на проект prjconf Factory не переносит, тип описания сборки не задан, и репозиторий Bootstrap получает состояние `broken` с сообщением «no build type (…)». [Без типа описания сборки в prjconf репозиторий получает broken](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L274-L284)
- Затравку собирают «на глаз», без списка файлов с SHA-256 и источником каждого. Через год не удастся объяснить, какие именно готовые файлы участвовали в первой сборке.
