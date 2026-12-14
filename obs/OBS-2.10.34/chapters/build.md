<a id="build"></a>

## Кто решает, что и где собирать

Планировщик отвечает на вопрос «можно ли уже начать эту сборку». Диспетчер выясняет, где есть подходящая свободная машина. Рабочий узел исполняет рецепт. Это объясняет, почему добавление исполнителей не помогает при неразрешимой зависимости. [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132)

### Работа планировщика и исполнителя

Оригинальный OBS. Две точки входа. Планировщик создаёт обычное задание. При переносе готового результата независимая последовательность начинается с copybuild и завершается учётом копии в целевом проекте.

[Исходная схема Mermaid](../diagrams/build.mmd)

```mermaid
flowchart TB
  sched["bs_sched<br/>Планирование"]
  queue["jobs / arch<br/>Задание XML"]
  dispatch["bs_dispatch<br/>Подбор исполнителя"]
  worker["bs_worker<br/>Сборка пакета"]
  source["bs_srcserver<br/>Ревизия пакета"]
  rep["bs_repserver<br/>Приём результата"]
  sign["bs_signer<br/>Подпись пакетов"]
  result["bs_sched<br/>Учёт результата"]
  stage[":repo<br/>Набор к публикации"]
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

| Элемент | Назначение и опора в коде |
|---|---|
| bs_sched · Планирование | Планировщик ведёт раздельные очереди по архитектурам. Когда зависимости доступны, он пишет причину сборки, buildinfo и состояние scheduled. [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [bs_sched · 864–880](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L880) |
| jobs / arch · Задание XML | Описание задания пишется в jobs/<arch>. Когда передана причина запуска, состояние и причина сохраняются в каталоге пакета. [BuildJob.pm · 301–318](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L301-L318) |
| bs_dispatch · Подбор исполнителя | Диспетчер учитывает ограничения и посылает описание работы. Содержимое исходников рабочий узел получает отдельно. [bs_dispatch · 1321–1355](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1321-L1355) [bs_dispatch · 292–302](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L292-L302) |
| bs_worker · Сборка пакета | Рабочий узел получает исходники и двоичные зависимости. После запуска build он передаёт результат на сервер репозитория. [bs_worker · 998–1030](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1030) [bs_worker · 1396–1416](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1396-L1416) [bs_worker · 3962–3978](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3978) |
| bs_srcserver · Ревизия пакета | Сервер исходников отдаёт файлы по srcmd5. Рабочий узел сравнивает MD5 отсортированного списка файлов с verifymd5 из buildinfo. Несовпадение прерывает обработку. [bs_srcserver · 2352–2372](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2352-L2372) [bs_worker · 1001–1029](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1001-L1029) |
| bs_repserver · Приём результата | Проверяет состояние и jobid, при наличии с обеих сторон сравнивает workerid. Сверка адреса узла зависит от настройки. Сервер выбирает ветвь подписи по конфигурации и набору файлов. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [bs_repserver · 433–457](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L433-L457) |
| bs_signer · Подпись пакетов | В успешной ветви обработки пакетов записывает finished и передаёт событие архитектуре. У копирования свой тип события uploadbuild. Состояние finished говорит о завершении обработки, а исход сборки проверяется отдельно. [bs_signer · 468–478](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L478) [События built и uploadbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L568-L594) [bs_signer · 608–611](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L608-L611) |
| bs_sched · Учёт результата | Это следующий цикл того же планировщика. После проверки finished он учитывает исход задания. Ошибка и неизменившийся результат имеют отдельные ветви. Для новых пакетов учитывается useforbuild. [EventHandler.pm · 94–122](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L122) [BuildJob.pm · 484–521](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L521) |
| :repo · Набор к публикации | После отбора по правилам публикации планировщик готовит набор данной архитектуры. При его изменении посылает событие публикатору. [PublishRepo.pm · 176–195](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L195) [PublishRepo.pm · 314–325](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L314-L325) [Checker.pm · 1105–1148](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1105-L1148) |
| bs_publish · Публикация RPM | Публикатор читает подготовленные наборы архитектур и при включённой подписи вызывает программу sign для repomd.xml. [bs_publish · 2878–2917](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2917) [bs_publish · 1739–1778](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1739-L1778) [bs_publish · 713–734](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L713-L734) |
| bs_repserver · Копия при выпуске | Команда copybuild создаёт событие uploadbuild. При включённой подписи, запросе resign и необходимости подписать файлы событие идёт службе подписи. Иначе его сразу получает планировщик архитектуры. [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) [bs_repserver · 2472–2487](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2472-L2487) [Условная подпись копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2566-L2583) |
| Программа sign · Внешняя команда | Путь к программе задаёт BSConfig. В шаблоне настройка закомментирована. Показаны обе ветви обработки пакетов. Подписание метаданных выполняется отдельно, когда оно настроено. [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163) [bs_publish · 728–734](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L728-L734) [bs_signer · 468–478](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L478) |
| bs_sched · Учёт копии | Обработчик uploadbuild вызывает Upload::jobfinished. Это иная ветвь планировщика, чем обработка built. Здесь показана граница приёма копии. Дальше состав целевого репозитория рассчитывается отдельно. [EventHandler.pm · 108–125](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L108-L125) [Upload.pm · 37–64](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L64) |

### 1. Как возникает задание

`bs_sched` обслуживает заданную архитектуру в своей секции репозиториев. При обработке событий он обновляет сведения о проектах и сравнивает входы пакетов. Для обычного пакета `BSSched::BuildJob::Package` разрешает зависимости и работает с метаданными предыдущей сборки. Изменение исходников, конфигурации или набора входов может потребовать пересборки. При неизменных условиях часть работы можно пропустить. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [Чтение событий каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L884) [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Сравнение входов сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L226-L284)

Например, в `app.spec` есть `BuildRequires: libdemo-devel`. Если ни один допустимый репозиторий не даёт подходящего поставщика, планировщик фиксирует проблему разрешения. Если поставщик известен, но подходящая сборка зависит от его ещё незавершённой работы, приложение может ждать. И только готовое задание участвует в подборе исполнителя.

Для работы формируются XML `buildinfo` с исходной версией, целями, зависимостями и путями, а также причина назначения. В секции используются каталоги `jobs/<arch>`, `events/<arch>` и данные рабочих узлов. Файловые сигналы связывают процессы на одном хранилище. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [OBS Admin Guide · Filesystem](https://openbuildservice.org/help/manuals/obs-admin-guide/obs-cha-overview-filesystem) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410)

### 2. Как выбирается исполнитель

`bs_repserver` принимает сообщения о доступности рабочих узлов. `bs_dispatch` рассматривает очереди, подходящие архитектуры и ограничения задания, в том числе `_constraints`. Подходящий узел получает `PUT /build` с описанием работы. `bs_warden` проверяет доступность и состояние исполнителей. Состояние очереди и состояние самого рабочего узла следует диагностировать раздельно. [Регистрация и состояние worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1626-L1673) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) [Проверка состояния исполнителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_warden#L110-L182)

### 3. Что делает рабочий узел

| Этап | Контракт | Что сохранить для повторной проверки |
|---|---|---|
| Источники | `/getsources` и сверка списка входных файлов | Ревизия, `srcmd5`, `verifymd5`, внешняя опись SHA-256 |
| Зависимости | Получение фактических бинарных пакетов через серверы репозиториев, в том числе `/getbinaries` | Поставщик, версия с архитектурой, хеш каждого файла |
| Исполнение | Подготовка среды и запуск инструмента `build` с параметрами задания | Версия инструмента, тип изоляции, ограничения, журнал и набор тестов |
| Возврат | `POST /putjob` с данными результата в cpio | Идентификатор задания, исполнитель, статус, журнал, хеши результатов |

[Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037) [Получение двоичных зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1387-L1416) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [Отправка результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3981)

В `bs_worker` есть настраиваемые проверки узла до и после сборки. Их можно использовать для контроля исправности и условий работы исполнителя. Хранить там полномочие на выпуск рискованно, потому что на этом же уровне обрабатываются присланные рецепты. Можно предусмотреть изоляцию сборок в виртуальных машинах. Допустимый режим исполнения и границы сети утверждают отдельно. [Проверка узла до сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3513-L3523) [Проверка узла после сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3841-L3854) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### 4. Что принимает сервер

`bs_repserver::putjob` проверяет, что задание существует, находится в состоянии `building` и соответствует `jobid`. Он также сравнивает идентификаторы рабочих узлов, когда оба переданы, а проверку адреса отправителя включает отдельный параметр. На этом участке производится сверка MD5 XML задания. Несогласованный ответ нельзя считать новым успешным результатом. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158)

Если включена подпись и для неё есть подходящие файлы, работа переходит в `signing`. В остальных подходящих случаях она может перейти прямо к завершению. Планировщик затем обрабатывает событие и исход работы. Для `built`, `uploadbuild` и `import` предусмотрены разные обработчики. Статус `finished` относится к завершению обработки задания. Принимать успешность пакета следует по отдельному результату. [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [События built и uploadbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L568-L594) [Обработка события built](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L127) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525)

### 5. Почему сборка образа отличается от сборки пакета

Для образа KIWI планировщик читает описание и получает набор зависимостей образа. Рабочий узел выполняет соответствующий тип сборки. В набор входят уже созданные RPM. Кроме того, в образ могут добавиться файлы оформления и конфигурации, загрузчик, initrd, скрипты установки. Для контроля состава нужны и сведения о пакетах, и сверка конечной файловой системы. Проверка одного `.spec` не отвечает на вопрос, что загрузится с ISO. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310) [Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037)
