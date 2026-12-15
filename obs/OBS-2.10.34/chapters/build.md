<a id="build"></a>

## Кто решает, что и где собирать

В сборке пакета в OBS участвуют три компонента. Планировщик (scheduler) решает, можно ли уже начинать сборку пакета. Диспетчер (dispatcher) ищет свободный сборочный узел, который подходит для задания. Сборочный узел (worker) – машина, на которой идёт сборка по spec-файлу, то есть по описанию сборки пакета RPM. Поэтому, если зависимость пакета не разрешается, новые сборочные узлы не помогают: диспетчер такое задание не получает. [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132)

### Планировщик и сборочный узел

Оригинальный OBS. Сборка начинается в двух местах. Обычно задание сборки создаёт планировщик. Когда готовый пакет переносят в другой проект, отдельная цепочка начинается с copybuild и заканчивается тем, что планировщик целевого проекта учитывает копию.

[Исходная схема Mermaid](../diagrams/build.mmd)

```mermaid
flowchart TB
  sched["bs_sched<br/>Планирование"]
  queue["jobs / arch<br/>Задание XML"]
  dispatch["bs_dispatch<br/>Выбор узла"]
  worker["bs_worker<br/>Сборка пакета"]
  source["bs_srcserver<br/>Ревизия пакета"]
  rep["bs_repserver<br/>Приём результата"]
  sign["bs_signer<br/>Подпись пакетов"]
  result["bs_sched<br/>Учёт результата"]
  stage[":repo<br/>К публикации"]
  publish["bs_publish<br/>Публикация RPM"]
  copy["bs_repserver<br/>Копия при выпуске"]
  tool["Программа sign<br/>Внешняя команда"]
  upload["bs_sched<br/>Учёт копии"]
  sched -->|"запись"| queue
  queue -->|"задание"| dispatch
  dispatch -->|"PUT /build"| worker
  worker -->|"/getsources"| source
  worker -->|"зависимости и /putjob"| rep
  rep -->|"нужна подпись"| sign
  rep -.->|"без подписи"| result
  sign -.->|"built"| result
  result -->|"отбор publish"| stage
  stage -->|"при изменении"| publish
  copy -->|"если нужна переподпись"| sign
  sign -->|"RPM"| tool
  publish -->|"если включено, repomd.xml"| tool
  copy -.->|"без подписи"| upload
  sign -.->|"uploadbuild"| upload
  click sched "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410"
  click queue "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L301-L318"
  click dispatch "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1321-L1355"
  click worker "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1030"
  click source "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2352-L2372"
  click rep "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158"
  click sign "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L478"
  click result "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L122"
  click stage "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L195"
  click publish "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2917"
  click copy "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236"
  click tool "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163"
  click upload "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L108-L125"
```

| Элемент | Назначение и основание |
|---|---|
| bs_sched · Планирование | Планировщик ведёт отдельные очереди для каждой архитектуры. Когда зависимости доступны, он записывает причину сборки, buildinfo и состояние scheduled. [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [bs_sched · 864–880](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L880) |
| jobs / arch · Задание XML | Описание задания записывается в jobs/<arch>. Если передана причина запуска, состояние и причина сохраняются в каталоге пакета. [BuildJob.pm · 301–318](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L301-L318) |
| bs_dispatch · Выбор узла | Диспетчер учитывает ограничения и отправляет описание задания сборочному узлу. Исходные файлы узел получает отдельно. [bs_dispatch · 1321–1355](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1321-L1355) [bs_dispatch · 292–302](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L292-L302) |
| bs_worker · Сборка пакета | Сборочный узел получает исходные файлы и сборочные зависимости, запускает build и передаёт результат на сервер репозиториев. [bs_worker · 998–1030](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1030) [bs_worker · 1396–1416](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1396-L1416) [bs_worker · 3962–3978](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3978) |
| bs_srcserver · Ревизия пакета | Сервер исходных файлов отдаёт файлы по srcmd5. Сборочный узел сравнивает MD5 отсортированного списка файлов с verifymd5 из buildinfo. При несовпадении обработка прерывается. [bs_srcserver · 2352–2372](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2352-L2372) [bs_worker · 1001–1029](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1001-L1029) |
| bs_repserver · Приём результата | Проверяет состояние и jobid, а если workerid есть с обеих сторон, сравнивает и его. Проверка адреса узла зависит от настройки. По конфигурации и набору файлов сервер решает, нужна ли подпись. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [bs_repserver · 433–457](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L433-L457) |
| bs_signer · Подпись пакетов | В успешной ветви обработки пакетов записывает finished и передаёт событие планировщику архитектуры. Для копирования есть своё событие uploadbuild. Состояние finished означает, что обработка закончена; успешна ли сборка, проверяют отдельно. [bs_signer · 468–478](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L478) [События built и uploadbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L568-L594) [bs_signer · 608–611](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L608-L611) |
| bs_sched · Учёт результата | Это следующий цикл того же планировщика. Увидев finished, он учитывает итог задания. Для ошибки и для неизменившегося результата есть отдельные ветви. Для новых пакетов учитывается useforbuild. [EventHandler.pm · 94–122](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L122) [BuildJob.pm · 484–521](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L521) |
| :repo · К публикации | Отобрав пакеты по правилам публикации, планировщик готовит файлы этой архитектуры. Если они изменились, он отправляет событие публикатору. [PublishRepo.pm · 176–195](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L195) [PublishRepo.pm · 314–325](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L314-L325) [Checker.pm · 1105–1148](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1105-L1148) |
| bs_publish · Публикация RPM | Публикатор читает подготовленные файлы всех архитектур и, если подпись включена, вызывает программу sign для repomd.xml. [bs_publish · 2878–2917](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2917) [bs_publish · 1739–1778](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1739-L1778) [bs_publish · 713–734](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L713-L734) |
| bs_repserver · Копия при выпуске | Команда copybuild создаёт событие uploadbuild. Если подпись включена, запрошена переподпись (resign) и файлы нужно подписать, событие идёт службе подписи. Иначе его сразу получает планировщик архитектуры. [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) [bs_repserver · 2472–2487](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2472-L2487) [Условная подпись копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2566-L2583) |
| Программа sign · Внешняя команда | Путь к программе задаёт BSConfig. В шаблоне эта настройка закомментирована. Показаны обе ветви подписи пакетов. Метаданные подписываются отдельно, если это настроено. [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163) [bs_publish · 728–734](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L728-L734) [bs_signer · 468–478](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L478) |
| bs_sched · Учёт копии | Обработчик uploadbuild вызывает Upload::jobfinished. Это другая ветвь планировщика, не та, что обрабатывает built. Схема заканчивается на приёме копии. Состав целевого репозитория затем рассчитывается отдельно. [EventHandler.pm · 108–125](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L108-L125) [Upload.pm · 37–64](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L64) |

### 1. Как появляется задание сборки

Задание сборки – поручение сборочному узлу собрать один пакет для одной архитектуры. Для каждой архитектуры работает свой планировщик `bs_sched`, он обслуживает репозитории своей секции. Получив событие, планировщик обновляет сведения о проектах и проверяет, что изменилось у пакетов. Для обычного пакета это делает `BSSched::BuildJob::Package`. Он разрешает сборочные зависимости, то есть находит пакеты из `BuildRequires`, и сравнивает текущее состояние с метаданными предыдущей сборки. Если изменились исходные файлы пакета, конфигурация проекта или сборочные зависимости, пакет может потребоваться пересобрать. Учитывать ли изменения сборочных зависимостей, зависит от режима пересборки репозитория (`rebuild`) и от того, есть ли у пакета собственный `_buildenv`. Если ничего не изменилось, часть работы планировщик пропускает. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [Чтение событий каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L884) [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Сравнение входов сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L226-L284)

Например, в `app.spec` указано `BuildRequires: libdemo-devel`. Если ни в одном репозитории, откуда разрешено брать зависимости, нет подходящего пакета, планировщик отмечает, что зависимость не разрешается. Если такой пакет есть, но он сам ещё собирается, сборка `app` может ждать. Сборочный узел подбирают только для задания, которое готово к запуску.

Для каждого задания планировщик записывает XML-файл `buildinfo`. В нём указаны версия исходных файлов, проект, репозиторий, архитектура и пакет, зависимости и пути (`path`) к репозиториям, а также причина, по которой пакет поставлен в сборку. В секции задания лежат в каталоге `jobs/<arch>`, события – в `events/<arch>`, рядом хранятся данные о сборочных узлах. Службы, которые работают с одним хранилищем, сообщают друг другу о новых событиях через файлы-сигналы. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [OBS Admin Guide · Filesystem](https://openbuildservice.org/help/manuals/obs-admin-guide/obs-cha-overview-filesystem) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410)

### 2. Как выбирается сборочный узел

Сервер репозиториев `bs_repserver` принимает от сборочных узлов сообщения о регистрации и текущем состоянии. Диспетчер `bs_dispatch` просматривает очереди заданий и подбирает узел по архитектуре и по ограничениям задания, в том числе из файла `_constraints`. Выбранный узел получает запрос `PUT /build` с описанием задания. Служба `bs_warden` следит, доступны ли сборочные узлы и в каком они состоянии. При диагностике очередь заданий и состояние самого узла проверяют по отдельности. [Регистрация и состояние worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1626-L1673) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) [Проверка состояния исполнителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_warden#L110-L182)

### 3. Что делает сборочный узел

| Этап | Что вызывается | Что сохранить для повторной проверки |
|---|---|---|
| Исходные файлы | `/getsources`; узел прерывает сборку, если в каталоге есть файл, которого нет в ответе сервера исходных файлов, и сверяет общую контрольную сумму с `verifymd5` из задания | Ревизия, `srcmd5`, `verifymd5`, внешний файл контрольных сумм SHA-256 |
| Сборочные зависимости | Узел скачивает с серверов репозиториев собранные пакеты, указанные в задании, в том числе через `/getbinaries` | Какой пакет удовлетворил зависимость, его версия и архитектура, хеш каждого файла |
| Сборка | Узел готовит сборочную среду (окружение, в котором выполняется сборка) и запускает инструмент `build` с параметрами задания | Версия инструмента, тип изоляции, ограничения, журнал сборки, перечень тестов |
| Возврат результата | `POST /putjob`: узел отправляет результат одним архивом cpio | Идентификатор задания, сборочный узел, статус, журнал, хеши собранных файлов |

[Загрузка и сверка исходных файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037) [Получение двоичных зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1387-L1416) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [Отправка результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3981)

В `bs_worker` можно настроить проверку исправности узла и соблюдения условий сборки – до сборки и после неё. Хранить на сборочном узле права на выпуск рискованно: на нём же выполняются spec-файлы, которые прислали в OBS. Сборки можно изолировать в виртуальных машинах. Какой режим изоляции допустим и куда узлу разрешено обращаться по сети, утверждают отдельно. [Проверка узла до сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3513-L3523) [Проверка узла после сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3841-L3854) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### 4. Что проверяет сервер, когда принимает результат

`bs_repserver::putjob` принимает результат сборки, только если сходится всё следующее:

- задание существует и находится в состоянии `building`;
- переданный `jobid` совпадает с записанным в файле состояния задания и с MD5 XML-файла задания, который сервер пересчитывает;
- идентификатор сборочного узла совпадает с тем, которому выдали задание, если переданы оба идентификатора;
- адрес отправителя совпадает с адресом узла, если эту проверку включили отдельным параметром.

Если ответ не сходится с заданием, сервер его отклоняет, и он не считается новым успешным результатом. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158)

Если в OBS включена подпись и среди присланных файлов есть подходящие для подписи, задание переходит в состояние `signing` и уходит службе подписи. В остальных подходящих случаях оно может сразу перейти к завершению. Затем планировщик обрабатывает событие и итог задания. Для событий `built`, `uploadbuild` и `import` у него разные обработчики. Состояние `finished` означает только, что обработка задания завершена. Собрался ли пакет, показывает отдельный результат сборки (например, `succeeded` или `failed`). [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [События built и uploadbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L568-L594) [Обработка события built](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L127) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525)

### 5. Чем сборка образа отличается от сборки пакета

KIWI – инструмент, который собирает образ ОС по описанию. Для образа KIWI планировщик читает это описание и определяет зависимости образа. Сборочный узел запускает сборку образа. В образ входят уже собранные пакеты RPM. Кроме них, в образ могут попасть файлы оформления и конфигурации, загрузчик, initrd и скрипты установки. Поэтому для проверки состава образа нужны и сведения о пакетах, и сверка файловой системы готового образа. Проверка одного spec-файла (`.spec`) не показывает, что загрузится с образа ISO. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310) [Загрузка и сверка исходных файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037)
