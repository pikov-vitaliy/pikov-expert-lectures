# Глава 2. Backend OBS: демоны, данные и проверки

Разбор по текущей ветке master (коммит 82caec9, 14.12.2026). Основной атлас сайта описывает выпуск 2.10.34; отличия отмечены в тексте.

Backend (серверная часть) Open Build Service состоит из демонов на Perl в каталоге `src/backend`. Веб-интерфейс и API на Ruby on Rails (глава об API) хранят пользователей, права и запросы. Исходный код пакетов, задания сборки, собранные пакеты и опубликованные репозитории хранит только backend, и API обращается к нему по HTTP. Описание сделано по коду коммита `82caec90` ветки master, номера строк относятся к этому коммиту.

Файл `src/backend/DESIGN` описывает исходную схему так: один сервер исходного кода (source server), N серверов репозиториев (repository server), N×A планировщиков, по одному на каждую архитектуру, и M сборочных узлов (worker) ([DESIGN#L5-L34](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/DESIGN#L5-L34)). Позже к этой четвёрке добавились диспетчер, публикатор, служба подписи, сторож и вспомогательные демоны. Все они перечислены в этой главе.

## Общее устройство

### Демоны и их службы

| Демон | Служба systemd | Как работает | Роль |
|---|---|---|---|
| `bs_srcserver` | `obssrcserver` | HTTP, порт 5352 | хранит исходный код и метаданные проектов; единственный демон, к которому обращается API |
| `bs_repserver` | `obsrepserver` | HTTP, порт 5252 | хранит собранные пакеты, ведёт очередь заданий, регистрирует сборочные узлы |
| `bs_sched` | `obsscheduler` (по процессу на архитектуру) | очередь событий | решает, что собирать |
| `bs_dispatch` | `obsdispatcher` | цикл опроса | раздаёт задания свободным сборочным узлам |
| `bs_worker` | `obsworker` | HTTP на сборочном узле | собирает пакет в chroot или виртуальной машине |
| `bs_signer` | `obssigner` | очередь событий | подписывает результаты сборки |
| `bs_publish` | `obspublisher` | очередь событий | публикует репозитории |
| `bs_service` | `obsservice` | HTTP, порт 5152 | запускает службы обработки исходного кода (source services) |
| `bs_servicedispatch` | `obsservicedispatch` | очередь событий | разбирает очередь заданий на запуск служб и передаёт исходные файлы в `bs_service` |
| `bs_warden` | `obswarden` | цикл опроса | проверяет, отвечают ли сборочные узлы, занятые сборкой |
| `bs_dodup` | `obsdodup` | цикл опроса | обновляет метаданные внешних репозиториев (download on demand) |
| `bs_deltastore` | `obsdeltastore` | очередь событий | сжимает архивы исходного кода в дельты |
| `bs_getbinariesproxy` | `obsgetbinariesproxy` | HTTP, порт 5254 | кэширует пакеты, которые скачивают сборочные узлы |
| `bs_notifyforward` | `obsnotifyforward` | очередь файлов | пересылает уведомления на сервер исходного кода |
| `bs_sourcepublish` | `obssourcepublish` | очередь событий | если включён настройкой, копирует опубликованный исходный код на rsync-сервер (в 2.10.34: демона и службы нет) |
| `bs_redis` | `obsredis` | файловая очередь | передаёт состояние сборок в Redis |
| `bs_regpush` | не служба | вызывается публикатором | отправляет контейнеры во внешний реестр |

Порты 5352, 5252 и 5152 заданы в шаблоне конфигурации ([BSConfig.pm.template#L52-L54](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L52-L54)), порт 5254 – в самом демоне ([bs_getbinariesproxy#L55](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_getbinariesproxy#L55)). Командные строки служб лежат в `dist/systemd`, например [obssrcserver.service#L8](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obssrcserver.service#L8). Сценарий `dist/obsscheduler` запускает планировщик: поднимает отдельный `bs_sched` на каждую архитектуру ([obsscheduler#L57](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obsscheduler#L57)). Для одной архитектуры есть шаблон службы `obsscheduler@.service` ([obsscheduler@.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsscheduler@.service)).

`bs_sourcepublish` работает, только если `$sourcepublish_sync` задан адресом `rsync://` или `rsync-ssl://`. В шаблоне конфигурации эта настройка закомментирована ([bs_sourcepublish#L45-L50](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sourcepublish#L45-L50), [#L176](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sourcepublish#L176), [BSConfig.pm.template#L192-L196](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L192-L196)) (в 2.10.34: ни демона, ни настройки `$sourcepublish_sync` нет). `bs_redis` читает очередь `events/redis` и без настройки `$redisserver` не запускается ([bs_redis#L47](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_redis#L47), [#L267](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_redis#L267)).

Демоны построены на двух каркасах. HTTP-серверы вызывают `BSStdServer::server` с таблицей маршрутов `$dispatches`. Обработчики очередей вызывают `BSStdRunner::run`: он читает XML-файлы событий из своего каталога `events/<имя>`. Отправитель события будит обработчик записью в именованный канал `.ping` в этом каталоге (пример – [bs_signer#L1290-L1314](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1290-L1314)).

### Где лежат данные

Backend хранит всё в обычных файлах под `$bsdir`, по умолчанию `/srv/obs` ([BSConfig.pm.template#L80](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L80)). Каждый демон объявляет свои каталоги в начале файла ([bs_srcserver#L135-L141](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L135-L141), [BSSrcrep.pm#L35-L40](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L35-L40), [bs_repserver#L107-L114](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L107-L114), [bs_publish#L75-L82](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L75-L82)):

- `projects/` – метаданные проектов и пакетов (`<проект>.xml`, `<проект>.pkg/<пакет>.xml`) и журналы ревизий `*.rev`;
- `sources/<пакет>/` – исходные файлы пакета с именами вида `<md5>-<имя файла>`;
- `trees/` – списки файлов ревизий (`<srcmd5>-MD5SUMS`), если включён `$nosharedtrees`; без этой настройки списки лежат рядом с файлами в `sources/<пакет>/` ([BSSrcrep.pm#L36](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L36), [#L325](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L325));
- `build/<проект>/<репозиторий>/<архитектура>/` – результаты сборки, состояние планировщика (`:packstatus`, `:schedulerstate`), пакеты, доступные следующим сборкам как зависимости, `:full` и пакеты, подготовленные к публикации, `:repo`;
- `jobs/<архитектура>/` – задания сборки и их состояние (`<задание>:status`);
- `workers/idle|building|down` – учёт сборочных узлов;
- `events/<получатель>/` – очереди событий;
- `repos/` – опубликованные репозитории.

### Кто кого пускает

Доступ к HTTP-маршрутам backend проверяет функция `BSStdServer::authorize`: по IP-адресу клиента (`$ipaccess`) или, при работе по HTTPS, по полю subject сертификата (`$subjectdnaccess`) ([BSStdServer.pm#L76-L105](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSStdServer.pm#L76-L105)). Если ни одна из настроек не задана, функция пропускает всех (строка 80) (в 2.10.34: `authorize` проверяет только `$ipaccess`, настройки `$subjectdnaccess` нет). В шаблоне конфигурации право записи `rw` получают локальные адреса и адрес самого сервера, а если задан `$frontend`, то и адрес сервера API. Правило `.*` даёт уровень `worker` всем адресам; права по всем совпавшим правилам складываются ([BSStdServer.pm#L91-L99](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSStdServer.pm#L91-L99), [BSConfig.pm.template#L35-L40](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L35-L40)). Маршруты с пометкой `!worker` в таблице `bs_repserver` доступны с уровнем `worker`: регистрация сборочного узла, получение кода, сдача результата (`/putjob`), отдача пакетов (`/getbinaries`) ([bs_repserver#L4717-L4750](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4717-L4750)). Пользователей и пароли backend не знает, их проверяет API.

Проверка касается не всех запросов. В начале таблиц маршрутов обоих серверов стоят строки `'!rw :'`, `'!- GET:'` и `'!- HEAD:'`. Первая требует права `rw` для любого запроса по умолчанию, две другие снимают проверку с запросов GET и HEAD, у которых нет собственной пометки ([bs_srcserver#L7975-L7977](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L7975-L7977), [bs_repserver#L4703-L4705](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4703-L4705), [BSDispatch.pm#L265-L278](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSDispatch.pm#L265-L278)). Значит, читать данные backend может любой, кто подключится к порту, независимо от `$ipaccess`. Среди таких маршрутов – `/getsignkey`: он отдаёт содержимое `_signkey` проекта или ближайшего родительского проекта ([bs_srcserver#L8078](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L8078), [#L6290-L6329](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L6290-L6329)). Насколько это опасно, зависит от того, в каком виде программа `sign` хранит закрытый ключ; это не установлено, см. раздел о подписи. Вывод автора: порты backend нужно закрывать сетевым фильтром, одной настройки `$ipaccess` для этого мало.

### Путь одной сборки

1. Пользователь фиксирует изменение через API. `bs_srcserver` записывает файлы и новую ревизию и отправляет событие `package` на сервер репозиториев ([bs_srcserver#L683](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L683), [bs_srcserver#L308-L332](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L308-L332)).
2. `bs_repserver` раскладывает событие по каталогам `events/<архитектура>` ([bs_repserver#L2924](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2924)).
3. `bs_sched` нужной архитектуры перечитывает проект, проверяет зависимости и пишет задание в `jobs/<архитектура>/` ([BSSched/BuildJob.pm#L319-L345](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob.pm#L319-L345)).
4. `bs_dispatch` выбирает свободный сборочный узел и отправляет ему задание запросом `PUT /build` ([bs_dispatch#L237-L300](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L237-L300)).
5. `bs_worker` скачивает исходный код с `bs_srcserver` и зависимости с `bs_repserver`, запускает сценарий `build` и отправляет результат на `/putjob` ([bs_worker#L5238](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5238)).
6. `bs_repserver` проверяет присланное и ставит задание в очередь подписи или сразу сообщает планировщику ([bs_repserver#L2583-L2619](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2583-L2619)).
7. `bs_signer` подписывает пакеты и возвращает событие планировщику ([bs_signer#L1254-L1276](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1254-L1276)).
8. Планировщик переносит пакеты в репозиторий сборки. Когда в репозитории не остаётся незавершённых сборок, он обновляет `:repo` и посылает событие `publish` ([BSSched/PublishRepo.pm#L114](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/PublishRepo.pm#L114)).
9. `bs_publish` строит метаданные репозитория, подписывает их и кладёт репозиторий в `repos/`.

## bs_srcserver – сервер исходного кода

**Назначение.** Сервер исходного кода хранит исходные файлы и метаданные: проекты (project), пакеты (package), конфигурацию проекта (prjconf), ключи подписи и историю ревизий. API обращается только к этому демону (DESIGN, строки 5-9).

**Что принимает и что отдаёт.** Таблица маршрутов ([bs_srcserver#L7972-L8186](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L7972-L8186)) делится на группы:

- `/source/...` – чтение и запись исходных файлов и метаданных, команды `commit`, `copy`, `branch`, `diff`, `runservice`, `createkey`;
- `/getprojpack` – сводка по проектам, пакетам и зависимостям для планировщиков и публикатора ([bs_srcserver#L1108](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L1108));
- `/getsources`, `/getconfig`, `/getbinaries` – маршруты для сборочных узлов ([bs_srcserver#L2877](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L2877), [bs_srcserver#L2814](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L2814));
- `/getsignkey`, `/getpubkey`, `/getsslcert` – ключи для службы подписи и публикатора (в 2.10.34: отдельного маршрута `/getpubkey` нет);
- `/build/...` – переадресация запросов о сборке на нужный сервер репозиториев;
- `/lastevents`, `/lastnotifications`, `/notify` – события и уведомления;
- `/registry/...` – чтение реестра контейнеров через сервер исходного кода;
- `/search/...` – поиск по проектам и опубликованным пакетам.

**Ревизии.** Каждый файл хранится один раз под именем `<md5>-<имя>` в `sources/<пакет>/` ([BSSrcrep.pm#L133](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L133)). Ревизия – это список пар «имя файла и его md5», по которому считается общий `srcmd5` ([BSSrcrep.pm#L311-L333](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L311-L333)). Запись о ревизии добавляется в журнал `<пакет>.rev` с номером, автором, комментарием и номером запроса ([BSRevision.pm#L350-L381](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRevision.pm#L350-L381)). Функция `addrev` сначала определяет, нужна ли метка source service (берёт переданную или вычисляет новую), затем проверяет имена проекта, пакета и файлов, блокировку пакета и привязку к внешнему репозиторию (scmsync), после этого считает версию и счётчик сборок и рассылает уведомление `SRCSRV_COMMIT` и событие планировщикам ([bs_srcserver#L683-L864](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L683-L864)) (в 2.10.34: `addrev` не проверяет ни блокировку пакета, ни привязку scmsync).

Сервер защищён от подмены файла через совпадение md5. Если в каталоге пакета уже есть файл с тем же именем и md5, сервер сравнивает SHA-256 старого и загруженного файлов и при расхождении останавливает операцию с критической ошибкой «Different content with same md5sum» ([BSSrcrep.pm#L158-L166](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L158-L166)). Комментарий в коде прямо называет угрозу: кто-то пытается «протащить» код.

**Ссылки и агрегаты.** Пакет-ссылка (link, файл `_link`) берёт исходные файлы другого пакета и накладывает на них патчи. Ссылку раскрывает `BSSrcServer::Link::handlelinks` ([BSSrcServer/Link.pm#L535](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Link.pm#L535)). Ссылка проекта (project link) подставляет пакеты из другого проекта ([BSSrcServer/Projlink.pm](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Projlink.pm)). Агрегат (aggregate) собирается не из исходного кода, а из готовых пакетов другого проекта; этим занимается планировщик ([BSSched/BuildJob/Aggregate.pm](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob/Aggregate.pm)).

**Ключи.** Команда `createkey` создаёт ключ проекта программой `$BSConfig::sign` с флагом `-g` и сохраняет `_pubkey` и `_signkey` в метаданных проекта ([bs_srcserver#L2151-L2168](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L2151-L2168), [BSSrcServer/Signkey.pm#L34-L57](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Signkey.pm#L34-L57)). В каком виде лежит закрытый ключ в `_signkey`, определяет программа `sign` из пакета obs-signd; её кода в репозитории нет.

**Настройка.** `$srcserver` (адрес), `$workersrcserver` (отдельный порт для сборочных узлов), `$srcserver_maxchild`, `$source_db_sqlite`, `$nosharedtrees` (не делить списки файлов между проектами; комментарий шаблона связывает это с разграничением доступа), `$partitioning` и `$partitionservers` (разнос проектов по нескольким серверам репозиториев) ([BSConfig.pm.template#L52-L69](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L52-L69), [#L123-L135](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L123-L135), [#L234-L252](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L234-L252)) (в 2.10.34: настроек `$srcserver_maxchild` и `$source_db_sqlite` нет).

## bs_service и bs_servicedispatch – source services

Source service (служба обработки исходных файлов) – программа, которая автоматически меняет исходные файлы пакета: скачивает архив из git, обновляет версию, проверяет подпись архива. Список служб задаёт файл `_service` в пакете или в специальном пакете `_project`, общем для всего проекта.

**Как запускается.** При обычной фиксации `addrev` использует готовую метку `servicemark`, если её передали, иначе вызывает `genservicemark`. Для служебного пакета `_project` и при старой схеме служб (`$old_style_services`) метка не вычисляется, фиксация с параметром `noservice` идёт отдельной веткой, а сама `genservicemark` не ставит метку для `_pattern`, `_product`, промежуточных загрузок и внутренних ревизий ([bs_srcserver#L700-L709](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L700-L709)). Если у пакета или проекта есть хотя бы одна служба, которая работает на сервере, функция вычисляет метку (servicemark) и помечает ревизию как требующую обработки ([BSSrcServer/Service.pm#L76-L116](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L76-L116)). Серверными считаются службы без атрибута `mode` и с режимами, отличными от `localonly`, `disabled`, `manual` и `buildtime` (строки 92 и 98) (в 2.10.34: `genservicemark` режимы не проверяет, метка ставится, если в пакете есть `_service` или у проекта есть службы). Службы проекта собирает `getprojectservices`: она читает `_service` из `_project` и проходит по ссылкам проекта и пакета ([BSSrcServer/Service.pm#L684](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L684)).

При `$servicedispatch = 1` (так в шаблоне, [BSConfig.pm.template#L277-L280](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L277-L280)) сервер исходного кода кладёт событие в `events/servicedispatch` ([BSSrcServer/Service.pm#L326-L351](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L326-L351)). Демон `bs_servicedispatch` разбирает очередь, по умолчанию не больше четырёх запусков одновременно ([bs_servicedispatch#L37-L38](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_servicedispatch#L37-L38)), и вызывает `doservicerpc`. Эта функция упаковывает исходные файлы в cpio и отправляет их на `bs_service` по адресу `/sourceupdate/<проект>/<пакет>` ([BSSrcServer/Service.pm#L383-L397](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L383-L397)) (в 2.10.34: отдельной функции `doservicerpc` нет, упаковку и отправку выполняет функция `runservice` в самом `bs_servicedispatch`).

**Что делает bs_service.** Демон работает от отдельного пользователя `obsservicerun` ([bs_service#L46-L50](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L46-L50), [BSConfig.pm.template#L83-L88](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L83-L88)). Функция `run_source_update` распаковывает присланное во временный каталог и выставляет переменные окружения `OBS_SERVICE_PROJECT` и `OBS_SERVICE_PACKAGE`. Потом она по очереди запускает программы служб из `$servicedir` (`/usr/lib/obs/service/`) с параметрами из `_service` и ограничением времени `$service_timeout` (3600 секунд по умолчанию, [BSConfiguration.pm#L91](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfiguration.pm#L91)) ([bs_service#L131-L294](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L131-L294)). Параметры сверяются с описанием службы `<имя>.service`. Файлы, которые создала служба, получают префикс `_service:<имя службы>:`. Если служба завершилась с ошибкой, создаётся файл `_service_error`, и следующие службы не запускаются. Код возврата 3 обрабатывается отдельно: демон сообщает об ошибке удалённого выполнения (HTTP 500) без `_service_error`, и `bs_servicedispatch` повторяет запуск через десять минут ([bs_service#L256-L271](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L256-L271), [bs_servicedispatch#L180-L193](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_servicedispatch#L180-L193)). Настройка `$service_wrapper` запускает каждую службу внутри обёртки, например в контейнере сценарием `call-service-in-container` ([bs_service#L200-L205](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L200-L205), [BSConfig.pm.template#L341-L359](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L341-L359)) (в 2.10.34: в шаблоне конфигурации примера нет, обёртку `call-service-in-docker.sh` прописывает сценарий `dist/setup_source_service_docker.sh`).

**Чем кончается ошибка.** В обычном режиме результат службы не становится новой ревизией пакета. Сервер исходного кода сохраняет его отдельным деревом файлов под меткой servicemark, а ошибку записывает в файл `<метка>-_serviceerror` ([BSSrcServer/Service.pm#L202-L234](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L202-L234), [BSSrcrep.pm#L514-L528](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L514-L528)). Когда планировщик запрашивает `/getprojpack`, функция `handleservice` подставляет это дерево. Если служба завершилась с ошибкой, функция возвращает «service error: …», а пока служба не закончила – «service in progress» ([bs_srcserver#L1604-L1621](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L1604-L1621), [BSSrcServer/Service.pm#L637-L680](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L637-L680)). Ошибки «source service failed» и «source update running» относятся к старому режиму `$old_style_services`, в котором результат службы фиксируется обычной ревизией с файлом `_service_error` ([bs_srcserver#L1623-L1630](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L1623-L1630), [BSSrcServer/Service.pm#L185-L196](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L185-L196)). Планировщик переводит пакет с ошибкой службы в состояние `broken`, а с незавершённой службой – в `blocked` ([BSSched/Checker.pm#L1275-L1300](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L1275-L1300)). Сборка такого пакета не начнётся.

Режим `buildtime` означает, что служба запускается внутри сборочной среды на сборочном узле. Это делает сценарий `build` из отдельного репозитория obs-build; в этой главе он не проверялся.

## bs_repserver – сервер репозиториев

**Назначение.** Сервер репозиториев хранит собранные пакеты, ведёт очередь заданий и учёт сборочных узлов, отдаёт результаты сборки и состояние пакетов. По DESIGN серверов репозиториев может быть несколько, у каждого свои планировщики (строки 11-26).

**Маршруты** ([bs_repserver#L4700-L4802](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4700-L4802)):

- от сервера исходного кода – `POST /event` (функция `forwardevent`): событие записывается в `events/<архитектура>`, события типов `publish` и `badhost` – в очереди публикатора и диспетчера ([bs_repserver#L2924-L2985](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2924-L2985));
- от сборочных узлов – `/worker` (регистрация и состояние, [bs_repserver#L1752](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L1752)), `/getworkercode` и `/getbuildcode` (код `bs_worker` и сценария сборки), `/getbinaries` и `/getbinaryversions` (зависимости, [bs_repserver#L441](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L441)), `/getjobdata`, `/putjob` (сдача результата), `/workerdispatched`;
- для API и пользователей – `/build/<проект>/<репозиторий>/<архитектура>/<пакет>` (список и загрузка пакетов, журнал сборки `_log`, причина сборки `_reason`, `_buildinfo`), `/_result` (сводка состояний), `/_command` (перезапуск и остановка сборок);
- `/jobs/...` – очередь заданий для диспетчера и главного диспетчера;
- `/published/...` – опубликованные файлы;
- `/registry/...` – встроенный реестр контейнеров (только чтение, протокол Docker Registry v2);
- `/slsa/...` – данные о происхождении сборки (в 2.10.34: маршрутов `/slsa` нет).

**Приём результата.** Функция `putjob` ([bs_repserver#L2333-L2619](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2333-L2619)) – место, где результат сборки впервые попадает на сервер. Она проверяет:

- что задание существует и находится в состоянии `building`;
- что `jobid` совпадает с md5 описания задания (строка 2355);
- что результат сдаёт тот же сборочный узел, которому выдано задание (если `workerid` есть и в запросе, и в сохранённом состоянии задания);
- при `$putjob_verify_peerip` – что запрос пришёл с того же IP-адреса (строки 2343-2351); в шаблоне конфигурации этой настройки нет, по умолчанию проверка выключена;
- если узел передал ненулевое значение `now`, что его часы расходятся с часами сервера не больше чем на час (строки 2396-2401);
- что файл `meta` правильно оформлен;
- что среди файлов нет служебных `.obsbinlnk`, `.obsbininfo`, `_blob.*` (строки 2444-2446) (в 2.10.34: запрещены только `.obsbinlnk` и `_blob.*`).

Затем `putjob` нормализует образы контейнеров и проверяет, что JSON-файлы разбираются и каждый меньше 256 МиБ: `_slsa_provenance.json` (данные о происхождении сборки, provenance, по формату SLSA: из какого кода, какими инструментами и на каком узле получен файл) для любой сборки, а SBOM (`.spdx.json`, `.cdx.json`; SBOM – перечень компонентов, из которых собран файл) только для контейнеров, у которых есть файл `.containerinfo` и архив `.tar` ([bs_repserver#L2460-L2506](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2460-L2506)). Для файлов in-toto (формат аттестаций – утверждений о том, как получен файл) проверка тоже предусмотрена, но условие в `grep` сравнивает с шаблоном имя файла `.containerinfo`, а не очередного файла из списка, поэтому файлы in-toto в проверку не попадают (вывод по коду, [bs_repserver#L2470-L2472](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2470-L2472)) (в 2.10.34: отдельной проверки JSON-файлов, SLSA, SBOM и in-toto в `putjob` нет; файл `.containerinfo` читается при нормализации контейнера, но ошибка разбора или нормализации задание не проваливает, а только пишется предупреждением в журнал сервера). В master при ошибке нормализации контейнера или разбора этих JSON-файлов задание получает результат `failed`, и от результата остаются только журнал и файл `meta`.

Последний шаг – выбор следующего получателя (строки 2583-2619). Если задан `$BSConfig::sign` и в результате есть файлы из перечня `putjob` (RPM, DEB, ISO, контрольные суммы, образы и другие), задание получает состояние `signing`, и событие уходит в `events/signer`. Этот перечень шире, чем список файлов, которые потом подписывает `bs_signer`: например, DEB отправляет задание в очередь подписи, но сам файл `.deb` в список `signjob` не входит. Задания `_reproduciblecheck` (сравнение двух сборок) подпись пропускают ([bs_repserver#L2583-L2599](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2583-L2599)). Иначе задание получает состояние `finished`, и событие уходит планировщику.

**Состояния для пользователя.** Сервер репозиториев объединяет состояние, которое записал планировщик (`:packstatus`), с состоянием задания. Пакет в состоянии `scheduled` показывается как `dispatching`, `building`, `signing` или `finished` в зависимости от файла `<задание>:status` ([bs_repserver#L2990-L3040](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2990-L3040)).

**Настройка.** `$reposerver`, `$workerreposerver`, `$reposerver_extraconf`, `$partition` ([BSConfig.pm.template#L53](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L53), [#L235-L252](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L235-L252)), `$ipaccess` (в 2.10.34: настройки `$reposerver_extraconf` нет).

## bs_sched – планировщик

**Назначение.** Планировщик для одной архитектуры решает, какие пакеты собирать, в каком порядке и какие уже готовы, и запускает публикацию. Запускается командой `bs_sched <архитектура>`.

**Что принимает.** События в `events/<архитектура>`. Типы событий и их обработчики перечислены в [BSSched/EventHandler.pm#L41-L76](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/EventHandler.pm#L41-L76): `package` и `project` (изменились исходные файлы или метаданные), `built` (задание завершено, [BSSched/EventHandler.pm#L98-L136](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/EventHandler.pm#L98-L136)), `rebuild`, `recheck`, `unblocked` (готова зависимость), `wipe`, `suspendproject` и другие. Данные о проектах планировщик получает от сервера исходного кода через `/getprojpack`.

**Что выдаёт.** Файлы заданий в `jobs/<архитектура>/`, состояние пакетов `:packstatus`, состояние репозитория `:schedulerstate`, событие `publish` для публикатора, события `unblocked` для других планировщиков, уведомления `REPO_BUILD_STARTED` и `REPO_BUILD_FINISHED`.

**Как проходит проверка репозитория.** Основной цикл ([bs_sched#L1041-L1160](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sched#L1041-L1160)) для каждой изменившейся пары «проект/репозиторий» по порядку вызывает:

1. `setup` – проверяет, что репозиторий существует и не отключён, а конфигурация проекта разобрана без ошибок ([BSSched/Checker.pm#L346](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L346));
2. `preparepool` – собирает пул доступных пакетов из пути репозитория;
3. `expandandsort` – разворачивает сборочные зависимости (BuildRequires) и сортирует пакеты, разрывая циклы;
4. `checkpkgs` – принимает решение по каждому пакету ([BSSched/Checker.pm#L1139-L1536](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L1139-L1536));
5. `publish` – публикует репозиторий, если всё собрано ([BSSched/Checker.pm#L1552](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L1552)).

**Состояния пакета.** `checkpkgs` проверяет условия сборки по очереди. Таблица группирует причины по состояниям; в коде проверки идут в другом порядке, и одно состояние может назначаться в нескольких местах:

| Состояние | Когда ставится | Где в коде |
|---|---|---|
| `locked` | пакет или проект заморожен (lock) | Checker.pm, строки 1228-1240 |
| `excluded` | пакет в списке `BuildFlags: excludebuild:` или вне списка `onlybuild:` в prjconf (Checker.pm, строки 455-470), пришёл по ссылке проекта без разрешения, это `_product`, сервер исходного кода пометил его как исключённый (в 2.10.34: списка `excludebuild:` нет, есть только `onlybuild:`) | строки 1222-1270, 1276-1278, 1344-1351 |
| `broken` | ошибка в исходных файлах: ссылка не раскрывается, source service завершилась сбоем, нет файла описания сборки (spec-файла или другого) | строки 1275-1300, 1320-1342 |
| `blocked` | идёт source service или загрузка, удалённый сервер недоступен, пакет ждёт пакетов DoD; не собраны зависимости | строки 1280-1296, 1386-1392; Package.pm, строки 108-128 |
| `disabled` | сборка выключена флагом `build` в метаданных | строки 1302-1313 |
| `unresolvable` | зависимости не разрешаются | строки 1374-1382 |
| `scheduled` | задание создано или уже ждёт в очереди | строки 1356-1371, 1396-1405 |
| `succeeded`, `failed` | состояние `done`; выбор по наличию журнала в `:logfiles.fail` | строки 1424-1428 |

Номера строк даны для [BSSched/Checker.pm](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm) и [BSSched/BuildJob/Package.pm](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob/Package.pm). Состояния `dispatching`, `building`, `signing`, `finished` планировщик не записывает: их выводит сервер репозиториев из состояния задания (см. выше). Описания всех состояний для пользователя заданы в API ([src/api/app/models/buildresult.rb#L4-L42](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/buildresult.rb#L4-L42)).

**Когда пересобирать.** Для обычного пакета решение принимает `BSSched::BuildJob::Package::check` ([BSSched/BuildJob/Package.pm#L75-L358](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob/Package.pm#L75-L358)). Причины сборки:

- `new build` – пакет ещё не собирался;
- `source change` – `srcmd5` (для ссылок `verifymd5`) отличается от записанного в `:meta/<пакет>` (строка 197);
- `meta change` – изменились пакеты, от которых зависит сборка: планировщик строит новый файл meta из хешей зависимостей и сравнивает его со старым (строки 219-348);
- `rebuild counter sync` – синхронизация счётчиков выпуска между архитектурами;
- `retrying bad build`.

Режим пересборки задаёт атрибут `rebuild` у репозитория: `transitive` по умолчанию, `local` (изменение зависимостей само по себе пересборку не вызывает; изменение исходных файлов, повтор неудачной подготовки сборки и синхронизация счётчиков выпуска учитываются, [BuildJob/Package.pm#L186-L216](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob/Package.pm#L186-L216)) и другие (строка 106). Атрибут `block` со значением `never` отключает ожидание зависимостей (строка 111).

**Запуск публикации.** Если в репозитории нет пакетов в работе (состояние `finished`), вызывается `Checker::publish` ([bs_sched#L1147-L1159](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sched#L1147-L1159)). Для образов kiwi и productcompose публикация запускается сразу, не дожидаясь окончания всех сборок, если в prjconf нет `publishflags:noearlypublish`, `publishflags:noearlykiwipublish` или `publishflags:archsync` ([bs_sched#L1148-L1151](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sched#L1148-L1151)) (в 2.10.34: для репозиториев kiwi планировщик вызывает `publish()`, не дожидаясь окончания всех сборок, без каких-либо флагов; типа productcompose и этих трёх флагов нет). `publish` учитывает флаги `publish` и `lock` проекта и пакетов. При флаге `publishflags:nofailedpackages` репозиторий не публикуется, если хотя бы один публикуемый пакет находится в состоянии `broken`, `failed` или `unresolvable` ([BSSched/Checker.pm#L1635-L1643](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L1635-L1643)) (в 2.10.34: флага `nofailedpackages` нет). Затем `PublishRepo::prpfinished` обновляет каталог `:repo` и отправляет событие `publish` ([BSSched/PublishRepo.pm#L114-L157](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/PublishRepo.pm#L114-L157), [BSSched/EventSource/Directory.pm#L151-L161](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/EventSource/Directory.pm#L151-L161)).

**Настройка.** `$sched_asyncmode`, `$sched_startupmode` ([BSConfig.pm.template#L91-L98](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L91-L98)), `$limit_projects`, `$relsync_pool`, `$slsaprovenance` (список проектов, для которых сохраняются данные о происхождении сборки, [#L137-L142](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L137-L142)) (в 2.10.34: настройки `$slsaprovenance` нет). Основную часть поведения задают не в BSConfig, а в метаданных проекта и prjconf.

## bs_dispatch – диспетчер

**Назначение.** Диспетчер подбирает к заданиям из `jobs/<архитектура>` свободные сборочные узлы из `workers/idle` и отправляет задание узлу.

**Как работает.** `assignjob` ставит заданию состояние `dispatching`, считает `jobid` как md5 описания и отправляет XML-описание сборочному узлу запросом `PUT <адрес узла>/build`. Вместе с ним передаются md5 текущего кода `bs_worker` и сценария сборки ([bs_dispatch#L237-L300](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L237-L300)). Если узел отвечает «cannot build this package» или «cannot build this repository», диспетчер запоминает пару как плохую (badhost). При успехе задание переходит в `building`.

**Ограничения.** Требования к сборочному узлу собираются из файла `_constraints` в пакете, из `Constraint:` в prjconf и из описания сборки ([bs_dispatch#L404-L445](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L404-L445), [#L1290-L1332](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L1290-L1332)). Их проверяет `BSDispatcher::Constraints::oracle`: метки узла (hostlabel), тип песочницы (sandbox), версию ядра, процессоры, память, диск, флаги процессора ([BSDispatcher/Constraints.pm#L77-L130](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSDispatcher/Constraints.pm#L77-L130)). Значение `sandbox` = `secure` пропускает только песочницы из `$secure_sandboxes`. По умолчанию это xen, kvm и zvm, а chroot, emulator и lxc, по комментарию в коде, безопасными не считаются ([BSDispatcher/Constraints.pm#L34-L41](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSDispatcher/Constraints.pm#L34-L41), [bs_dispatch#L107-L114](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L107-L114)). Администратор может задать свою функцию `$dispatch_constraint`, которая вызывается для каждой пары «задание, сборочный узел» ([bs_dispatch#L1359-L1361](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L1359-L1361)). В шаблоне есть пример: собирать только на узлах с меткой `OBS_WORKER_SECURITY_LEVEL_1` ([BSConfig.pm.template#L262-L270](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L262-L270)). Метка берётся из `OBS_WORKER_SECURITY_LEVEL` в настройках сборочного узла. По описанию настройки, она нужна, чтобы собирать только на узлах со всеми исправлениями безопасности ([dist/sysconfig.obs-server#L161-L170](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L161-L170)).

**Прочее.** Приоритеты (`$dispatch_adjust`, `/build/_dispatchprios`), выделенные мощные узлы (`$powerpkgs`, `$powerhosts`), главный диспетчер для разнесённого backend (`$masterdispatcher`). Диспетчер также пересылает на сервер исходного кода события из очередей `events/repository` и `events/dispatch`, а события `badhost` из второй очереди учитывает сам ([bs_dispatch#L613-L660](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L613-L660)).

## bs_worker и сценарий build – сборка

**Назначение.** `bs_worker` принимает задание, готовит сборочную среду, собирает пакет и возвращает результат. Он работает на отдельном сборочном узле и сам регистрируется на сервере репозиториев.

**Приём задания.** Маршрут `PUT /build` обрабатывает `startbuild` ([bs_worker#L4656-L4727](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4656-L4727)). Если md5 кода `bs_worker`, присланный диспетчером, отличается от собственного, узел скачивает новый код с `/getworkercode` сервера и перезапускается (строка 4667). Так же обновляется сценарий сборки с `/getbuildcode` (строки 4697-4703). Код скачивается с адреса `registerserver` или с адреса, откуда пришёл запрос. Обновление отключают ключи `--noworkerupdate` и `--nobuildupdate` ([bs_worker#L616-L624](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L616-L624)). Скачанный код `bs_worker` проверяется только самотестом `bs_worker --selftest`, сценарий сборки не проверяется никак ([bs_worker#L1013-L1074](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L1013-L1074)); подписи нет ни у того, ни у другого.

Перед сборкой может выполняться внешняя проверка узла `--hostcheck` (`$workerhostcheck` в конфигурации). Код возврата 3 означает «не могу собирать ничего», 2 – «не могу собирать этот репозиторий», любой другой ненулевой – «не могу собирать этот пакет» ([bs_worker#L4705-L4714](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4705-L4714)).

**Исходный код и зависимости.** Исходные файлы скачиваются с сервера исходного кода (`/getsources`). Сборочный узел пересчитывает md5 по полученному списку файлов и сверяет его с `verifymd5` из задания. Если они расходятся, сборка прекращается с ошибкой «source verification fails» ([bs_worker#L1111-L1142](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L1111-L1142)). Зависимости скачиваются с сервера репозиториев или через `bs_getbinariesproxy`. Для RPM узел вычисляет хеш заголовка (`hdrmd5`) и сверяет его с ожидаемым значением, когда берёт пакет из кэша и в отдельных режимах загрузки ([bs_worker#L1469-L1479](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L1469-L1479)). Скачанные файлы складываются в локальный кэш (`--cachedir`).

**Сборка.** `dobuild` составляет командную строку сценария `$statedir/build/build` ([bs_worker#L3910](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L3910), [#L4200-L4305](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4200-L4305)). Тип изоляции задаёт `--vm-type`. Для xen, kvm, qemu, zvm, emulator и pvm сборка идёт в виртуальной машине с отдельным диском и сторожевым таймером (`--vm-watchdog`), для lxc и docker – в контейнере, для openstack – в облачной ВМ, без указания типа – в chroot. Сеть для kvm включается только флагом `--vm-network` (в 2.10.34: у `bs_worker` ключа `--vm-network` нет). Флаг `--norootforbuild` (сборка не от root) добавляется, если задана настройка `$norootexceptions`, пакет не входит в исключения, в prjconf нет `buildflags:allowrootforbuild` и в задании нет признака `rootforbuild` ([bs_worker#L4253](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4253), [BSConfig.pm.template#L227-L229](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L227-L229)) (в 2.10.34: `--norootforbuild` добавляется по умолчанию, даже без `$norootexceptions`, кроме пакетов из исключений и заданий с `rootforbuild`; флага `buildflags:allowrootforbuild` нет). На узле тип выбирается переменной `OBS_VM_TYPE` (по умолчанию `auto`) в `/etc/sysconfig/obs-server` ([dist/sysconfig.obs-server#L216-L223](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L216-L223)).

Сам сценарий `build` находится в отдельном репозитории openSUSE/obs-build и подключён как подмодуль `src/backend/build` (коммит 1fe25db5) (в 2.10.34: подмодуль указывает на коммит 83be5905). Код obs-build в эту главу не входит, поэтому устройство изоляции внутри chroot и ВМ не установлено.

**Сдача результата.** После сборки `bs_worker` ещё раз вызывает `--hostcheck` и передаёт итог и журнал. Если проверка не прошла, код результата становится 3: обычно задание получает `badhost` и уходит на пересборку на другом сборочном узле. Если диспетчер передал `nobadhost` или в конце журнала найдены ошибки загрузки библиотек или формата исполняемого файла, результат сразу становится `failed` ([bs_worker#L5185-L5206](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5185-L5206), [bs_worker#L5059-L5066](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5059-L5066)). После успешной сборки результаты из `RPMS`, `SRPMS`, `DEBS`, `KIWI`, `DOCKER`, `OTHER` и других каталогов упаковываются в cpio и отправляются на `/putjob` сервера репозиториев ([bs_worker#L5084-L5110](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5084-L5110), [#L5237-L5252](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5237-L5252)).

**Настройка.** Ключи командной строки (`--root`, `--statedir`, `--reposerver`, `--hostlabel`, `--vm-type`, `--jobs`, `--cachedir`, `--getbinariesproxy`, [bs_worker#L282-L392](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L282-L392)) задаёт сценарий `obsworker` из переменных `OBS_WORKER_*` и `OBS_VM_*` в `/etc/sysconfig/obs-server`. Из BSConfig к сборочному узлу относятся `buildlog_maxsize`, `gettimeout`, `workerhostcheck`, `norootexceptions` ([BSConfig.pm.template#L217-L229](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L217-L229)).

## bs_warden – сторож

Сторож периодически опрашивает занятые сборочные узлы из `workers/building` запросом `/worker?jobid=…`: на каждом проходе он прибавляет ко времени последней проверки узла случайную величину от нуля до часа и опрашивает узел, если это время уже наступило. Если узел не отвечает, задание снимается и возвращается в очередь, а узел помечается как `down`. Раз в минуту сторож проходит по очередям и ищет потерянные задания: файл состояния есть, а сборочного узла нет. Каждое такое задание проверяется примерно раз в 30 минут ([bs_warden#L125-L240](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_warden#L125-L240)). Своих настроек, кроме общих, у демона нет.

## bs_signer и obs-signd – подпись

**Назначение.** `bs_signer` подписывает результаты сборки после того, как сервер репозиториев их принял, и до того, как их получит планировщик.

**Что принимает и что делает.** События `built` и `uploadbuild` в `events/signer` ([bs_signer#L1290-L1294](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1290-L1294)). Функция `signjob` ([bs_signer#L882](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L882)) выбирает файлы для подписи (RPM, DRPM, контрольные суммы, ISO, Arch-пакеты, AppImage, appx, APK, Helm, `_slsa_provenance.json`, а также файлы `.rsasign`, если у задания есть следующий шаг сборки, followup), получает ключ проекта с сервера исходного кода (`/getsignkey`) и вызывает внешнюю программу `$BSConfig::sign` (в 2.10.34: подписываются RPM, DRPM, контрольные суммы `.sha256`, ISO, Arch-пакеты, AppImage и при том же условии файлы `.rsasign`, без appx, APK, Helm и `_slsa_provenance.json`). Режим зависит от типа файла: `-r` для RPM, `-d` для отдельной подписи контрольной суммы, `--cmssign` для подписи CMS, `-a` для AppImage ([bs_signer#L1072-L1108](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1072-L1108)) (в 2.10.34: `bs_signer` режим `--cmssign` не использует). В ISO подписываются вложенные файлы с маркером `sIGnMe!` ([bs_signer#L193-L268](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L193-L268)). Данные о происхождении SLSA упаковываются в конверт DSSE (стандартную обёртку для подписи JSON-утверждений) и подписываются ([bs_signer#L543](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L543), [#L609](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L609)) (в 2.10.34: ни SLSA, ни DSSE нет).

Если после подписи нужен следующий шаг сборки (followup), `bs_signer` записывает его в описание задания и удаляет файл состояния, и задание снова доступно для сборки ([bs_signer#L1188-L1229](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1188-L1229)). Иначе обновляется существующий `.bininfo`, задание получает состояние `finished`, и событие уходит планировщику с прежним типом `built` (в файле с именем `finished:<задание>`) ([bs_signer#L1232-L1276](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1232-L1276)). Ошибки обрабатываются так ([bs_signer#L1147-L1181](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1147-L1181)). Если подпись RPM не удалась и `rpm --checksig` нашёл повреждение, задание пересобирается. В master пересборка назначается и тогда, когда при регистрации материалов SLSA provenance сервер ответил 404, например из-за отсутствующего двоичного пакета ([bs_signer#L662-L663](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L662-L663)). Задание завершается как `failed`, и в журнал сборки добавляется «signing failed», в трёх случаях: для подписи через openssl нужен ключ RSA, а у проекта другой; текст ошибки начинается с `fatal: `; `bs_signer` сам разбирает архив `.cpio.rsasign` (программа подписи не поддерживает режим `--bulk-cpio`) и не смог открыть или прочитать входной архив; ошибки вызова программы подписи и записи выходного архива ведут к повтору ([bs_signer#L1152-L1156](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1152-L1156), [#L430-L457](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L430-L457)). В остальных случаях событие повторяется через три минуты ([bs_signer#L1254-L1265](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1254-L1265)) (в 2.10.34: правила `fatal: ` и задержки в три минуты нет; `failed` ставится, если ключ не RSA («Need RSA key for openssl sign») и при тех же ошибках чтения `.cpio.rsasign`, который в этой версии демон всегда разбирает сам, пересборка повреждённого RPM устроена так же, а остальные ошибки возвращают событие в очередь без заданного срока повтора).

**obs-signd.** Программа `sign` и демон `signd` входят в отдельный пакет obs-signd; спецификация obs-server его только рекомендует ([dist/obs-server.spec#L187](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L187)). Сценарий настройки образа appliance прописывает `$sign = "/usr/bin/sign"`, ставит на `/usr/bin/sign` бит setuid и, если ключа нет, создаёт ключ RSA 4096 «key without passphrase» сроком на 30 лет. В `/etc/sign.conf` записываются сервер 127.0.0.1 и разрешённый пользователь `obsrun` ([dist/functions.setup-appliance.sh#L552-L606](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/functions.setup-appliance.sh#L552-L606)) (в 2.10.34: сценарий называется `dist/setup-appliance.sh` и создаёт ключ RSA 2048 с подключом ELG-E 2048 без срока действия, `Expire-Date: 0`). Кода obs-signd в этом репозитории нет, поэтому способ хранения ключей и протокол между `sign` и `signd` здесь не проверялись.

**Настройка.** `$sign`, `$sign_project` (передавать имя проекта, чтобы подписывать ключом проекта), `$keyfile`, `$gpg_standard_key`, `$certfile` ([BSConfig.pm.template#L205-L212](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L205-L212)); `$sign_type`, `$signer_getflavor` (в 2.10.34: настройки `$certfile` нет). Обязательные ключи для всех проектов включает параметр `enforce_project_keys` в конфигурации OBS; backend читает его как `$forceprojectkeys` ([BSConfiguration.pm#L59-L61](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfiguration.pm#L59-L61)).

## bs_publish – публикатор

**Назначение.** Публикатор превращает собранный репозиторий в репозиторий для установки и строит метаданные rpm-md, susetags, Debian, Arch, APK, Helm, образов и контейнеров (в 2.10.34: форматов APK и Helm нет).

**Что принимает.** События `publish <проект> <репозиторий>` в `events/publish` ([bs_publish#L4044-L4064](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L4044-L4064)). Данные о репозитории функция `publish` берёт с сервера исходного кода (`/getprojpack`, `/getconfig`), пакеты – из `build/<проект>/<репозиторий>/<архитектура>/:repo` ([bs_publish#L2264-L2300](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L2264-L2300)).

**Что выдаёт.** Каталог `repos/<проект>/<репозиторий>`, база опубликованных файлов `db/published`, копия на промежуточный сервер (`$stageserver`, `sync_to_stage`, [bs_publish#L1830](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L1830)), уведомление `REPO_PUBLISHED`. Метаданные подписываются той же программой `sign`. Открытый ключ проекта и сертификат публикатор берёт с сервера исходного кода или получает командами `sign -p` и `sign -C`, отдельные подписи CMS создаёт с `--cmssign` ([bs_publish#L350-L452](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L350-L452)) (в 2.10.34: публикатор берёт только открытый ключ: с сервера, командой `sign -p` или из файла `$keyfile`; сертификат и подписи CMS не используются).

**Хуки.**

- `$createrepo_rpmmd_hook` – код на Perl. Вызывается, когда метаданные rpm-md уже построены в каталоге публикации, а `repomd.xml` ещё не подписан ([bs_publish#L864-L885](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L864-L885), [bs_publish#L95-L98](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L95-L98), [#L864-L866](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L864-L866)).
- `$publisher_compile_content_hook` – команда для заданного `проект/репозиторий`; может добавить файлы в публикуемый репозиторий ([bs_publish#L2464-L2475](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L2464-L2475)).
- `$unpublishedhook` – команда, которой передаётся список удалённых файлов; её ошибка только выводит предупреждение ([bs_publish#L3641-L3656](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3641-L3656)).
- `$publishedhook` – команда, которой передаётся список изменённых файлов. Вызывается после записи в `repos/` и отправки на промежуточный сервер. Если она завершилась ошибкой, публикация завершается с ошибкой и уведомление `REPO_PUBLISHED` не отправляется, но файлы к этому моменту уже опубликованы ([bs_publish#L3675](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3675), [bs_publish#L3658-L3673](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3658-L3673)).
- `$publishedhook_use_regex` и `$unpublishedhook_use_regex` позволяют задавать проекты регулярными выражениями.

**Настройка.** Кроме хуков: `$publishredirect` (публикация в другой каталог и на rsync, [BSConfig.pm.template#L108-L117](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L108-L117)), `$stageserver`, `$rsync_extra_options`, `$createrepo`, `$modifyrepo`, `$packtrack` (учёт выпущенных пакетов), `$publish_maxchild`. На уровне проекта – флаги `publish` в метаданных и `publishflags:` в prjconf (в 2.10.34: в коде backend флагов `publishflags:` нет).

## bs_regpush и реестр контейнеров

Контейнеры публикует `bs_publish` через модуль `BSPublisher::Container`. Список реестров задают `$container_registries` и `$publish_containers` (какие проекты в какие реестры); по умолчанию всё публикуется в локальный реестр `local` ([BSConfig.pm.template#L285-L330](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L285-L330), [BSPublisher/Container.pm#L52-L76](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSPublisher/Container.pm#L52-L76)). Для внешнего реестра публикатор запускает `bs_regpush` и передаёт учётные данные через стандартный ввод (`--dest-creds -`) ([BSPublisher/Container.pm#L474](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSPublisher/Container.pm#L474)). `bs_regpush` загружает слои и манифесты по протоколу Registry v2 и может выгружать подписи и аттестации cosign и записи прозрачного журнала Rekor ([bs_regpush#L407-L560](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_regpush#L407-L560)) (в 2.10.34: поддержки cosign и Rekor в `bs_regpush` нет). Подписи контейнеров создаются ключом проекта; если алгоритм ключа не подходит, подпись и загрузка в Notary пропускаются ([BSPublisher/Container.pm#L84-L120](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSPublisher/Container.pm#L84-L120)). Чтение из локального реестра обслуживают `bs_repserver` и `bs_srcserver` (маршруты `/registry/...`).

## bs_dodup – обновление внешних репозиториев

Download on demand (DoD, загрузка по требованию) позволяет собирать с пакетами из внешнего репозитория, не копируя его заранее. `bs_dodup` периодически скачивает метаданные внешних репозиториев (rpm-md, susetags, Debian, Arch, APK) (в 2.10.34: формата APK нет). Подпись метаданных (`repomd.xml.asc`, `content.asc`, `Release.gpg`) проверяется, только если в описании DoD указан открытый ключ: без ключа функция `signaturecheck` сразу возвращается ([bs_dodup#L240-L249](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dodup#L240-L249), [#L159-L170](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dodup#L159-L170)). Если ключ указан, обязательна и контрольная сумма вложенных файлов метаданных (строки 309, 316, 360). Сами пакеты скачиваются по запросу планировщика; если в метаданных есть контрольная сумма пакета, она сверяется ([BSRepServer/DoD.pm#L162-L166](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRepServer/DoD.pm#L162-L166)) (в 2.10.34: модуля `BSRepServer/DoD.pm` нет, ту же сверку делает `bs_repserver`). Настройки: `$dodup_pubkeydir` (каталог доверенных ключей), `$dodupblacklist`, `$dodcreds`, `$proxy` (в 2.10.34: `$dodup_pubkeydir` и `$dodcreds` нет). DoD для всей установки OBS включает параметр `download_on_demand` конфигурации ([BSConfiguration.pm#L56-L58](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfiguration.pm#L56-L58)).

## bs_deltastore – дельты исходного кода

Демон получает событие, когда сохраняется файл `.obscpio` (архив, который создают службы obs_scm) ([BSSrcrep.pm#L155](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L155)), и переписывает его в дельта-формат относительно хранилища `sources/<пакет>/deltastore`. После записи он распаковывает архив обратно и сверяет md5; если суммы расходятся, файл не заменяется ([bs_deltastore#L49-L92](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_deltastore#L49-L92)). Настроек, кроме `$bsdir`, нет.

## bs_getbinariesproxy – кэш для сборочных узлов

HTTP-посредник между сборочными узлами и сервером репозиториев, маршруты `/getbinaries`, `/getbinaries_kiwiproduct`, `/getpreinstallimage` ([bs_getbinariesproxy#L620-L640](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_getbinariesproxy#L620-L640)) (в 2.10.34: маршрута `/getbinaries_kiwiproduct` нет). Адрес исходного сервера передаёт сам сборочный узел параметром `server`. Пакеты кладутся в кэш по хешу заголовка, и при отдаче из кэша хеш проверяется ([bs_getbinariesproxy#L189-L300](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_getbinariesproxy#L189-L300)). Сборочный узел подключается к посреднику ключом `--getbinariesproxy` или переменной `OBS_WORKER_BINARIES_PROXY`. Настройки: `$getbinariesproxyserver`, `$getbinariesproxyserver_cachesize`, `$getbinariesproxyserver_maxchild` (в 2.10.34: `$getbinariesproxyserver_maxchild` нет).

## bs_notifyforward и уведомления

Все уведомления backend идут через сервер исходного кода: `BSNotify::notify` отправляет `POST /notify/<тип>` ([BSNotify.pm#L36-L72](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSNotify.pm#L36-L72)). API забирает их через `/lastnotifications` и создаёт по ним события. Сервер исходного кода также принимает уведомления на маршруте `/notify_plugins` и передаёт их модулям из `$notification_plugin`, например `notify_hermes` и `notify_rabbitmq` ([bs_srcserver#L8159](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L8159), [BSSrcServer/Notify.pm#L36-L47](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Notify.pm#L36-L47), [BSConfig.pm.template#L71-L77](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L71-L77)). Обёртка для этого маршрута в API есть ([backend/api/server.rb#L36-L37](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/backend/api/server.rb#L36-L37)), но её вызовов в `src/api/app` и `src/api/lib` не найдено (в 2.10.34 так же). Если задан `$notifyforward` (а без него – если настроен Redis), планировщик не ждёт ответа, а кладёт уведомление в файловую очередь `events/notifyforward`. Её разбирает `bs_notifyforward` и пересылает уведомления на сервер исходного кода ([BSSched/Checker.pm#L119-L130](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L119-L130), [BSRedisnotify.pm#L26-L32](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRedisnotify.pm#L26-L32), [bs_notifyforward#L116-L165](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_notifyforward#L116-L165)) (в 2.10.34: настройки `$notifyforward` нет, очередь используется только при заданном `$redisserver`).

В коде backend встречаются типы `SRCSRV_COMMIT`, `SRCSRV_UPLOAD`, `SRCSRV_VERSION_CHANGE`, `SRCSRV_UPDATE_PROJECT_CONFIG`, `SRCSRV_DELETE_PACKAGE` и другие `SRCSRV_*`, `BUILD_SUCCESS`, `BUILD_FAIL`, `BUILD_UNCHANGED` (из `notify_jobresult`, [bs_repserver#L2302](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2302)), `REPO_BUILD_STARTED`, `REPO_BUILD_FINISHED`, `REPO_PUBLISHED`, `REPO_PUBLISH_STATE`, `CONTAINER_PUBLISHED` (в 2.10.34: типа `CONTAINER_PUBLISHED` нет).

## Где можно встроить проверки безопасности

Ниже – варианты по ходу сборки, от исходного кода к публикации. Механизмы описаны по коду; плюсы, минусы и рекомендации – вывод автора.

**1. Исходный код: проектная source service.** Служба в `_service` пакета `_project` применяется ко всем пакетам проекта ([BSSrcServer/Service.pm#L684-L700](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L684-L700)). Программа службы получает исходные файлы во временном каталоге и может выполнить статический анализ, проверить подписи архивов, сверить источник с белым списком, поискать секреты. Ненулевой код возврата, кроме кода 3, даёт `_service_error`: пакет переходит в `broken`, и сборка не начинается (раздел о source services). Обёртка `$service_wrapper` позволяет запускать каждую службу в контейнере.
Плюсы: штатный механизм, проверка до сборки, причина видна пользователю. Минусы: правила задаются в данных проекта, и сопровождающий проекта (maintainer) может их изменить, поэтому права нужно контролировать в API; ограничение времени общее для всех служб (`$service_timeout`); анализ, которому нужна собранная программа, на этом этапе невозможен.

**2. Выбор сборочного узла: ограничения и метки.** `$dispatch_constraint`, `_constraints` с `sandbox` = `secure` и метка `OBS_WORKER_SECURITY_LEVEL` позволяют собирать проекты ОС только на доверенных узлах в KVM ([BSDispatcher/Constraints.pm#L86-L95](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSDispatcher/Constraints.pm#L86-L95), [BSConfig.pm.template#L262-L270](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L262-L270)).
Плюсы: код менять не нужно, правило действует на всю установку OBS. Минусы: так контролируется среда, а не результат сборки.

**3. Сборочный узел: hostcheck.** Внешний сценарий вызывается до и после сборки ([bs_worker#L4705-L4714](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4705-L4714), [#L5059-L5066](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5059-L5066)). Он подходит для проверки состояния узла: установлены ли исправления, цел ли образ ВМ, нет ли лишних процессов.
Минус: отказ после сборки обычно считается сбоем узла, и задание уходит на другой сборочный узел. Запретить выпуск пакета этим механизмом нельзя.

**4. Внутри сборки.** Проверки в секции `%check` spec-файла, макросы prjconf и проверки rpmlint выполняет сценарий `build` в изолированной среде. Это область obs-build и конфигурации проекта; в этой главе она не проверялась.

**5. Приём результата: putjob.** В `putjob` уже есть проверки результата: формат `meta`, запрещённые имена файлов, разбор provenance и SBOM контейнеров ([bs_repserver#L2417-L2530](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2417-L2530)) (в 2.10.34: разбора provenance и SBOM нет). Сюда можно добавить проверку пакетов (композиционный анализ, поиск известных уязвимостей, проверку наличия SBOM) с переводом задания в `failed`.
Плюсы: одна точка для всех сборочных узлов, решение принимается до того, как пакет попадёт в репозиторий и станет зависимостью для других. Минусы: нужна правка основного кода сервера; долгий анализ задерживает HTTP-ответ сборочному узлу, поэтому его лучше вынести в отдельную очередь.

**6. Очередь между приёмом и планировщиком.** Состояние `signing` и демон `bs_signer` показывают готовый образец. `putjob` отправляет задание в отдельную очередь, демон работает с файлами в `jobs/<архитектура>/<задание>:dir` и может отклонить результат через `fatal: ` (состояние `failed`, причина в журнале сборки) или вернуть его планировщику ([bs_repserver#L2583-L2619](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2583-L2619), [bs_signer#L1147-L1181](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1147-L1181)) (в 2.10.34: отклонения через `fatal: ` нет, см. раздел о подписи). Демон проверок на `BSStdRunner`, устроенный так же и включённый перед подписью, дал бы асинхронные проверки собранных пакетов.
Плюсы: архитектура OBS это уже поддерживает, результат проверки виден пользователю как состояние пакета. Минусы: нужны правки `putjob` и новый демон, их придётся поддерживать при обновлениях OBS. Обёртка вокруг программы `$sign` проще, но при её отказе на исправном RPM задание не получает `failed`: `bs_signer` повторяет попытку каждые три минуты, и пакет остаётся в `signing` без объяснения для пользователя. Для других типов файлов исход зависит от способа вызова программы (см. раздел о подписи).

**7. Подпись и происхождение.** Подпись RPM, ISO, контрольных сумм и контейнеров ключом проекта (`$sign_project`, обязательные ключи проектов через `enforce_project_keys`), данные SLSA для выбранных проектов (`$slsaprovenance`, [BSSched/BuildJob.pm#L1302-L1303](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob.pm#L1302-L1303)) с подписью DSSE, cosign и Rekor для контейнеров (в 2.10.34: SLSA, DSSE, cosign и Rekor нет). Слабое место штатной установки – ключ образа appliance без пароля ([dist/functions.setup-appliance.sh#L563-L583](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/functions.setup-appliance.sh#L563-L583)) (в 2.10.34: ключ RSA 2048 без срока действия, сценарий `dist/setup-appliance.sh`). Организации, которая собирает свою ОС в OBS, ключ лучше держать в отдельном signd или в аппаратном модуле.

**8. Решение о публикации.** Флаг `publishflags:nofailedpackages` в prjconf запрещает публиковать репозиторий, пока среди пакетов с включённой публикацией есть пакеты в состоянии `failed`, `broken` или `unresolvable` ([BSSched/Checker.pm#L1635-L1643](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L1635-L1643)) (в 2.10.34: флага нет). Вместе с пунктами 1, 5 или 6 это даёт правило: если пакет не прошёл проверку, репозиторий не публикуется.
Плюс: включается одной строкой prjconf. Минус: блокирует весь репозиторий, а не отдельный пакет.

**9. Публикация: хуки.** `$createrepo_rpmmd_hook` вызывается, когда пакеты и метаданные уже лежат в каталоге публикации, но `repomd.xml` ещё не подписан и не отправлен на промежуточный сервер. Хук подходит для итоговой проверки состава репозитория (подписи всех пакетов, соответствие описи). Хук может прервать публикацию исключением до подписи `repomd.xml` и отправки на промежуточный сервер; возвращаемое значение хука публикатор не проверяет. В локальном `repos/` двоичные файлы к этому моменту уже обновлены. `$publishedhook` вызывается после публикации ([bs_publish#L3658-L3673](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3658-L3673)). Он подходит для внешних проверок готового репозитория, регистрации выпуска и отправки данных в хранилище доказательств проверки, но не для запрета: файлы уже в `repos/`. Чтобы пользователи получали только проверенные файлы, лучше публиковать во внутренний каталог (`$publishredirect`) и переносить репозиторий на сервер загрузки только после успешной проверки.

**10. Асинхронные проверки по уведомлениям.** `SRCSRV_COMMIT`, `BUILD_SUCCESS`, `REPO_PUBLISHED` можно через модуль уведомлений или API отправлять во внешний конвейер: Jenkins, сканеры SCA, систему учёта. Код OBS при этом не меняется, но и сборка не останавливается: результат надо возвращать в OBS отдельным действием, например через review в запросе (глава об API).

**11. Защита самого backend.** Эти настройки нужны при любой схеме проверок:
- сузить `$ipaccess`: дать право `worker` только сети сборочных узлов, а не `.*` из шаблона, и включить `$putjob_verify_peerip`;
- перевести обмен на HTTPS с `$subjectdnaccess` и закрыть порты backend сетевым фильтром, потому что запросы GET и HEAD без собственной пометки доступа `$ipaccess` не проверяет (раздел «Кто кого пускает») (в 2.10.34: `$subjectdnaccess` нет, остаётся только сетевой фильтр);
- запускать `bs_worker` с `--noworkerupdate` и `--nobuildupdate` и ставить его код пакетами, иначе сборочный узел исполняет код, полученный по сети без подписи ([bs_worker#L4667-L4697](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4667-L4697));
- для DoD всегда указывать открытый ключ ([bs_dodup#L240-L249](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dodup#L240-L249)).

Часть этих мер применена в учебной ОС автора, которая собирается в собственной установке OBS. Сборочный узел собирает пакеты в ВМ QEMU (`OBS_VM_TYPE="qemu:x86_64"`), учебный проект публикует репозиторий со своим ключом. Внешнего источника пакетов у этой установки OBS нет: подписанные RPM и исходный код импортируются в собственные проекты после проверки подписи, прежний прокси к api.opensuse.org закрыт. Перед отправкой ревизии в OBS инструмент разработчика запрашивает у Jenkins разрешение по итогам статического анализа. По документации стенда, учётная запись с ролью maintainer может изменить пакет через `osc` или веб-интерфейс в обход этой проверки. Пример показывает, что такие меры реализуемы на штатном OBS без переписывания backend. Проверки внутри backend (пункты 5 и 6) на этом стенде не встраивались.

**Рекомендуемая связка (вывод автора).** Проектная source service для проверок исходного кода (пункт 1), отдельный демон проверки собранных пакетов перед подписью (пункт 6), флаг `nofailedpackages` (пункт 8), обязательные ключи проектов (пункт 7) и закрытый backend (пункт 11). Пункты 1, 2, 7, 8 и 11 не требуют изменения кода OBS, их можно включить сразу (в 2.10.34: пункт 8 без правки кода не включить, флага `nofailedpackages` нет).

## Что не установлено

- Устройство сценария `build` (obs-build): изоляция chroot, KVM и контейнеров, выполнение служб `buildtime`, генерация SBOM и provenance на сборочном узле. Код obs-build находится в отдельном репозитории и здесь не разбирался.
- Устройство obs-signd: хранение закрытых ключей проектов, протокол между `sign` и `signd`.
- Проверка воспроизводимости сборок: задания `_reproduciblecheck` (для них `putjob` пропускает подпись, [bs_repserver#L2596-L2600](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2596-L2600)) и репозитории с признаком `isreprorepo` ([BSSched/Checker.pm#L1345-L1348](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L1345-L1348)) в главе не разобраны (в 2.10.34: ни `_reproduciblecheck`, ни `isreprorepo` нет).
- Поведение веб-интерфейса и API в связке с описанными маршрутами backend (отдельная глава).
- Официальная документация OBS в главе не привлекалась: все утверждения основаны на коде указанного коммита.

## Источники главы

Исходный код Open Build Service, репозиторий https://github.com/openSUSE/open-build-service, коммит 82caec902bd24208d9b61519952f7777a5a2cdde (ветка master, 14.12.2026). Ссылки сгруппированы по файлам.

**dist/functions.setup-appliance.sh**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/functions.setup-appliance.sh#L552-L606
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/functions.setup-appliance.sh#L563-L583

**dist/obs-server.spec**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L187

**dist/obsscheduler**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obsscheduler#L57

**dist/sysconfig.obs-server**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L161-L170
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L216-L223

**dist/systemd/obsscheduler@.service**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsscheduler@.service

**dist/systemd/obssrcserver.service**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obssrcserver.service#L8

**src/api/app/lib/backend/api/server.rb**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/backend/api/server.rb#L36-L37

**src/api/app/models/buildresult.rb**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/buildresult.rb#L4-L42

**src/backend/BSConfig.pm.template**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L52-L54
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L192-L196
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L80
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L35-L40
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L52-L69
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L123-L135
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L234-L252
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L277-L280
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L83-L88
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L341-L359
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L53
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L235-L252
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L91-L98
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L137-L142
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L262-L270
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L227-L229
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L217-L229
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L205-L212
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L108-L117
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L285-L330
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L71-L77

**src/backend/BSConfiguration.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfiguration.pm#L91
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfiguration.pm#L59-L61
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfiguration.pm#L56-L58

**src/backend/BSDispatch.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSDispatch.pm#L265-L278

**src/backend/BSDispatcher/Constraints.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSDispatcher/Constraints.pm#L77-L130
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSDispatcher/Constraints.pm#L34-L41
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSDispatcher/Constraints.pm#L86-L95

**src/backend/BSNotify.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSNotify.pm#L36-L72

**src/backend/BSPublisher/Container.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSPublisher/Container.pm#L52-L76
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSPublisher/Container.pm#L474
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSPublisher/Container.pm#L84-L120

**src/backend/BSRedisnotify.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRedisnotify.pm#L26-L32

**src/backend/BSRepServer/DoD.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRepServer/DoD.pm#L162-L166

**src/backend/BSRevision.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRevision.pm#L350-L381

**src/backend/BSSched/BuildJob.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob.pm#L319-L345
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob.pm#L1302-L1303

**src/backend/BSSched/BuildJob/Aggregate.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob/Aggregate.pm

**src/backend/BSSched/BuildJob/Package.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob/Package.pm
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob/Package.pm#L75-L358
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob/Package.pm#L186-L216

**src/backend/BSSched/Checker.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L1275-L1300
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L346
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L1139-L1536
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L1552
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L1635-L1643
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L119-L130
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L1345-L1348

**src/backend/BSSched/EventHandler.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/EventHandler.pm#L41-L76
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/EventHandler.pm#L98-L136

**src/backend/BSSched/EventSource/Directory.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/EventSource/Directory.pm#L151-L161

**src/backend/BSSched/PublishRepo.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/PublishRepo.pm#L114
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/PublishRepo.pm#L114-L157

**src/backend/BSSrcServer/Link.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Link.pm#L535

**src/backend/BSSrcServer/Notify.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Notify.pm#L36-L47

**src/backend/BSSrcServer/Projlink.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Projlink.pm

**src/backend/BSSrcServer/Service.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L76-L116
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L684
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L326-L351
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L383-L397
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L202-L234
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L637-L680
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L185-L196
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L684-L700

**src/backend/BSSrcServer/Signkey.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Signkey.pm#L34-L57

**src/backend/BSSrcrep.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L35-L40
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L36
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L325
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L133
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L311-L333
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L158-L166
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L514-L528
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L155

**src/backend/BSStdServer.pm**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSStdServer.pm#L76-L105
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSStdServer.pm#L91-L99

**src/backend/DESIGN**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/DESIGN#L5-L34

**src/backend/bs_deltastore**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_deltastore#L49-L92

**src/backend/bs_dispatch**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L237-L300
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L404-L445
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L1290-L1332
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L107-L114
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L1359-L1361
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L613-L660

**src/backend/bs_dodup**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dodup#L240-L249
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dodup#L159-L170

**src/backend/bs_getbinariesproxy**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_getbinariesproxy#L55
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_getbinariesproxy#L620-L640
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_getbinariesproxy#L189-L300

**src/backend/bs_notifyforward**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_notifyforward#L116-L165

**src/backend/bs_publish**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L75-L82
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L4044-L4064
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L2264-L2300
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L1830
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L350-L452
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L864-L885
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L95-L98
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L864-L866
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L2464-L2475
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3641-L3656
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3675
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3658-L3673

**src/backend/bs_redis**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_redis#L47
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_redis#L267

**src/backend/bs_regpush**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_regpush#L407-L560

**src/backend/bs_repserver**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L107-L114
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4717-L4750
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4703-L4705
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2924
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2583-L2619
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4700-L4802
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2924-L2985
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L1752
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L441
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2333-L2619
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2460-L2506
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2990-L3040
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2302
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2417-L2530
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2596-L2600
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2470-L2472
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2583-L2599

**src/backend/bs_sched**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sched#L1041-L1160
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sched#L1147-L1159
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sched#L1148-L1151

**src/backend/bs_service**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L46-L50
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L131-L294
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L200-L205
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L256-L271

**src/backend/bs_servicedispatch**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_servicedispatch#L37-L38
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_servicedispatch#L180-L193

**src/backend/bs_signer**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1290-L1314
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1254-L1276
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1290-L1294
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L882
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1072-L1108
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L193-L268
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L543
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L609
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1232-L1276
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1147-L1181
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1254-L1265
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1152-L1156
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L430-L457
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1188-L1229
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L662-L663

**src/backend/bs_sourcepublish**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sourcepublish#L45-L50
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sourcepublish#L176

**src/backend/bs_srcserver**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L135-L141
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L7975-L7977
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L8078
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L6290-L6329
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L683
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L308-L332
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L7972-L8186
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L1108
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L2877
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L2814
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L683-L864
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L2151-L2168
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L1604-L1621
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L1623-L1630
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L8159
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L700-L709

**src/backend/bs_warden**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_warden#L125-L240

**src/backend/bs_worker**

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5238
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4656-L4727
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L616-L624
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L1013-L1074
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4705-L4714
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L1111-L1142
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L1469-L1479
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L3910
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4200-L4305
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4253
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5059-L5066
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5084-L5110
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5237-L5252
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L282-L392
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4667-L4697
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5185-L5206

Подмодуль сценария сборки: https://github.com/openSUSE/obs-build (в репозитории OBS подключён коммит 1fe25db5f64c31878f8fc9094c009d3f8e085251; содержимое в главе не анализировалось).

Материалы без открытых ссылок: документация учебной ОС автора (описание её установки OBS и сборочного узла).
