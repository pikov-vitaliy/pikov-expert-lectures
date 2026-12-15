# Обзор и общая архитектура Open Build Service

> Разбор по текущей ветке master (коммит 82caec9, 14.12.2026). Основной атлас сайта описывает выпуск 2.10.34; отличия отмечены в тексте.

Open Build Service (OBS) – система, которая собирает двоичные пакеты из исходного кода и раздаёт их «автоматически, согласованно и воспроизводимо» для многих операционных систем и аппаратных архитектур ([README.md, стр. 10](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/README.md#L10)). Из исходного кода OBS собирает не только отдельные пакеты, но и обновления, дополнения, образы (appliance) и целые дистрибутивы. В главе описано, из каких частей состоит OBS, как части обмениваются данными, где хранят состояние и как их разворачивают. Описание сделано по коду репозитория openSUSE/open-build-service, ветка master, коммит `82caec9` от 14.12.2026; ссылки ведут на строки этого коммита.

Термины OBS в тексте:

- project (проект) – пространство имён с настройками, правами и списком репозиториев сборки;
- package (пакет) – каталог с исходными файлами пакета внутри проекта: обычно один spec-файл (описание сборки RPM), архивы с исходным кодом и патчи;
- repository (репозиторий сборки) – цель сборки внутри проекта: путь к зависимостям и набор архитектур;
- meta (метаданные) – XML-описание проекта или пакета;
- prjconf (конфигурация проекта) – макросы и правила сборки проекта;
- link и aggregate (ссылка и агрегат) – пакет, который берёт исходные файлы или готовые двоичные файлы из другого пакета;
- request и review (запрос и рецензия) – заявка на изменение чужого проекта и её проверка;
- source service (служба обработки исходного кода) – программа, которая на сервере скачивает или преобразует исходные файлы пакета;
- scheduler (планировщик), dispatcher (диспетчер), worker (сборочный узел), repserver (сервер репозиториев), publisher (публикатор), signer (служба подписи, демон `bs_signer`) – компоненты backend, описанные ниже;
- signd (демон подписи) – отдельная программа, которая хранит ключи и выполняет саму подпись по запросу службы подписи; в репозиторий OBS она не входит, служба `obssigner` запускается после `signd.service`.

## Две части: frontend и backend

По README репозитория, OBS состоит из backend и frontend: backend реализует основную работу, в том числе сборку, а frontend даёт веб-интерфейс и XML API; клиент командной строки osc развивается в отдельном репозитории ([README.md, стр. 12](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/README.md#L12)). Раскладка кода: `src/api` – приложение Ruby on Rails, `src/backend` – Perl, `dist` – файлы для пакетов дистрибутива, `docs` – документация и схемы ([README.md, стр. 28–31](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/README.md#L28)).

Масштаб частей по подсчёту файлов в дереве коммита `82caec9`: в `src/backend` 425 файлов и 104 864 строки, из них 95 550 строк Perl; программ `bs_*` 29 (37 840 строк), модулей `BS*` 126 (50 450 строк). Самые крупные программы – `bs_srcserver` (8257 строк), `bs_worker` (5284), `bs_repserver` (4850), `bs_publish` (4065). В `src/api/app` 83 422 строки, из них Ruby 59 505 и шаблоны HAML 15 646; файлов моделей 355, контроллеров 166, фоновых заданий 40. (в 2.10.34: по тому же подсчёту в `src/backend` 359 файлов, программ `bs_*` 27 (30 771 строка), самые крупные – `bs_srcserver` (6820 строк), `bs_repserver` (4408), `bs_worker` (4009), `bs_publish` (3039); в `src/api/app` шаблонов HAML 12 969 строк, файлов моделей 231, контроллеров 115, фоновых заданий 27.)

### Frontend: одно Rails-приложение для API и веб-интерфейса

Frontend – одно приложение Rails ([src/api/Gemfile, стр. 10–16](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/Gemfile#L10): Rails 8.1, в [Gemfile.lock](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/Gemfile.lock#L397) – 8.1.4; для перехода на 8.2 есть отдельный файл `Gemfile.next`) (в 2.10.34: Rails 5.2, в `Gemfile.lock` – 5.2.8.1, файла `Gemfile.next` нет). API и веб-интерфейс (webui) – два набора маршрутов внутри него. Файл маршрутов подключает `webui` и `api` по условию ([src/api/config/routes.rb, стр. 1–8](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/routes.rb#L1)): запрос в формате XML или JSON, а также пути `/public`, `/about`, `/build` уходят в API ([api_matcher.rb, стр. 3–12](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/routes_helper/api_matcher.rb#L3)), остальное – в веб-интерфейс ([webui_matcher.rb, стр. 2–12](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/routes_helper/webui_matcher.rb#L2)) (в 2.10.34: классы `APIMatcher` и `WebuiMatcher` описаны прямо в `config/routes.rb`, и в API без учёта формата уходят только пути `/public` и `/about`, без `/build`).

Frontend хранит собственную модель данных в MySQL или MariaDB: в образце настроек указан адаптер `mysql2` ([database.yml.example, стр. 9–11](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/database.yml.example#L9), [Gemfile, стр. 18](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/Gemfile#L18)). Там же хранятся пользователи, группы, роли, запросы, рецензии, события и уведомления. Проекты и пакеты хранятся в обеих частях: при сохранении проекта frontend, если включена настройка `global_write_through`, пишет его meta в backend вызовом `Backend::Api::Sources::Project.write_meta` ([project.rb, стр. 680–695](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/project.rb#L680)).

В штатной установке frontend работает под Apache с Passenger – модулем Apache для запуска приложений Ruby ([obs-apache24.conf, стр. 6–8](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-apache24.conf#L6)). В том же файле описаны три виртуальных хоста: порт 80 – статическая страница-обзор установки, порт 82 – каталог опубликованных репозиториев `/srv/obs/repos`, порт 443 – веб-интерфейс и API ([obs-apache24.conf, стр. 18–42](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-apache24.conf#L18)). Пути `/v2` и `/sigstore` хоста 443 Apache передаёт напрямую в source server на порт 5352 – это реестр контейнеров и подписи sigstore ([obs-apache24.conf, стр. 138–141](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-apache24.conf#L138)) (в 2.10.34: на порт 5352 передаётся только `/v2`, на адрес `/registry`; пути `/sigstore` в файле нет).

### Backend: набор Perl-демонов

Файл `DESIGN` описывает backend как четыре вида процессов ([src/backend/DESIGN, стр. 2–36](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/DESIGN#L2)):

1. Один source server (сервер исходного кода). Хранит исходный код, конфигурации проектов и пакетов. По тексту DESIGN, это единственный интерфейс для API, и он может пересылать запросы серверам репозиториев.
2. N серверов репозиториев (repserver). Дают доступ к репозиториям части проектов, ведут пул сборочных узлов, передают им задания и сообщают планировщикам о завершённых.
3. N×A планировщиков: по одному на архитектуру для каждого repserver. Планировщик решает, что и в каком порядке собирать, собирает результаты и формирует внешний репозиторий, когда репозиторий проекта собран полностью. Планировщики работают на одной машине с repserver.
4. M сборочных узлов (worker). Получают задания от repserver, собирают и возвращают результат.

Простейшая установка – один source server, один repserver и по планировщику на каждую архитектуру (там же). В нынешнем коде к этим четырём видам добавились диспетчер, публикатор, служба подписи, службы обработки исходного кода и вспомогательные демоны; полный список – в разделе «Все программы bs_*».

Сама сборка пакета выполняется сценарием `build` из отдельного репозитория obs-build. В OBS он подключён подмодулем git `src/backend/build` с адресом https://github.com/openSUSE/obs-build.git (файл `.gitmodules` в корне репозитория), а пакет obs-server требует пакет `build` (при одной из веток условной сборки spec-файла он называется `obs-build`) версии не ниже 20201211 (в 2.10.34: не ниже 20200110) ([obs-server.spec, стр. 48, 76](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L48), [стр. 154](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L154)).

## Как части обмениваются данными

### Frontend и backend: HTTP и XML

Frontend обращается к backend по HTTP через класс `Backend::Connection`; адрес и порт берутся из настроек `source_host` и `source_port`, протокол HTTPS включается настройкой `source_protocol` ([connection.rb, стр. 3–23](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/backend/connection.rb#L3)). В образце настроек это `localhost:5352`, то есть source server ([options.yml.example, стр. 22–23](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/options.yml.example#L22)). Многие маршруты API совпадают с маршрутами source server, и frontend пересылает запрос дальше методом `pass_to_backend` ([backend_proxy.rb, стр. 1–40](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/controllers/concerns/backend_proxy.rb#L1)). Формат обмена – XML; схемы документов лежат в `docs/api/api` (файлы `*.rng` и `*.xsd`). (в 2.10.34: класс `Backend::Connection` лежит в `src/api/lib/backend/connection.rb`, настройки `source_protocol` в нём нет; `pass_to_backend` – метод `ApplicationController` в `app/controllers/application_controller.rb`.)

Сам backend уведомления во frontend не отправляет: frontend опрашивает backend. Адрес API backend знает (настройка `api_url`) и передаёт его службам обработки исходного кода в переменной `OBS_SERVICE_APIURL` ([bs_service, стр. 162](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L162)); других обращений backend к frontend в этой главе не исследовано. Процесс Clockwork (служба периодических задач frontend, о ней ниже) каждые 17 секунд запускает задачу «fetch notifications» ([clock.rb, стр. 18–22](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/clock.rb#L18)). Она читает с source server ленту `/lastnotifications` с номера последнего прочитанного уведомления в режиме ожидания (`block=1`) и превращает каждое уведомление в запись `Event` в базе frontend ([update_notification_events.rb, стр. 8–55](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/update_notification_events.rb#L8), [backend/api/server.rb, стр. 29–31](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/backend/api/server.rb#L29)). На стороне backend это правило записано в комментарии модуля уведомлений: все уведомления backend идут через source server, а API забирает их по маршруту `/lastnotifications` ([BSNotify.pm, стр. 37–40](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSNotify.pm#L37)). Source server складывает уведомления в файл `events/lastnotifications`, а объёмные данные – отдельно в JSON ([bs_srcserver, стр. 165–180](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L165)).

Тот же комментарий говорит, что после обработки API передаёт события модулям-уведомителям backend по маршруту `/notify_plugins`. Маршрут есть в source server ([bs_srcserver, стр. 8159](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L8159)), обёртка для него есть во frontend ([backend/api/server.rb, стр. 36–39](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/backend/api/server.rb#L36)), но вызова этой обёртки в `src/api/app` и `src/api/lib` в данном коммите не найдено. Работает ли сейчас эта цепочка, по коду не установлено. (в 2.10.34: обёртка `notify_plugin` лежит в `src/api/lib/backend/api/server.rb`, её вызовов там тоже нет.)

### Внутри backend: BSRPC и события в каталогах

Серверы backend (source server, repserver, сервер служб обработки исходного кода `bs_service`, `bs_getbinariesproxy`) построены на общей основе `BSServer`/`BSStdServer`; каждый описывает свои маршруты таблицей `$dispatches` (например, [bs_srcserver, стр. 7972](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L7972), [bs_repserver, стр. 4700](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4700)). Публикатор, служба подписи, `bs_servicedispatch`, `bs_deltastore` и `bs_sourcepublish` – не HTTP-серверы, а обработчики очередей событий на основе `BSStdRunner`; планировщик, диспетчер, `bs_warden`, `bs_dodup`, `bs_notifyforward` и `bs_redis` не используют ни `BSStdServer`, ни `BSStdRunner` (по вызовам `BSStdServer::server` и `BSStdRunner::run` в файлах `bs_*`) (в 2.10.34: программы `bs_sourcepublish` нет, зато есть HTTP-сервер `bs_clouduploadserver` на `BSStdServer` и обработчик очереди `bs_clouduploadworker` на `BSStdRunner` – выгрузка образов в облако). Друг к другу демоны обращаются через модуль `BSRPC` – синхронный HTTP-клиент ([BSRPC.pm, стр. 373](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRPC.pm#L373)); для долгих запросов source server и repserver держат отдельный процесс с асинхронным клиентом `BSWatcher` и своей таблицей маршрутов `$dispatches_ajax` ([BSWatcher.pm, стр. 1096](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSWatcher.pm#L1096), [bs_srcserver, стр. 8190](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L8190)).

Адреса по умолчанию: source server – порт 5352, repserver – 5252, сервер служб обработки исходного кода – 5152 ([BSConfig.pm.template, стр. 52–54](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L52)).

Второй канал – события в виде файлов. Демон, который должен что-то сделать, имеет свой каталог в `/srv/obs/events/<имя>`; отправитель пишет туда XML-файл события и подаёт демону сигнал через файл `.ping` в том же каталоге. Так устроена цепочка, которая запускается после изменения исходного кода:

1. Source server после изменения пакета или проекта отправляет на repserver `POST /event`; если repserver недоступен, событие сохраняется в `events/undelivered`, чтобы не потеряться ([bs_srcserver, стр. 308–332](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L308)) (в 2.10.34: такого сохранения нет, при ошибке source server только выводит предупреждение `warning: <repserver>`).
2. Repserver принимает событие ([bs_repserver, стр. 4733](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4733)) и раскладывает его по каталогам `events/<архитектура>`, а события публикации – в `events/publish` ([bs_repserver, стр. 2924–2975](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2924)).
3. Планировщик своей архитектуры читает каталог событий, за данными проектов обращается к source server (`/getprojpack`, [BSSched/ProjPacks.pm, стр. 123](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/ProjPacks.pm#L123)), а задания на сборку кладёт прямо в каталог `/srv/obs/jobs/<архитектура>` ([bs_sched, стр. 92](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sched#L92), [BSSched/BuildJob.pm, стр. 133](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob.pm#L133)). Поэтому планировщик и repserver должны видеть одну файловую систему. События другим планировщикам, публикатору и службе подписи планировщик отправляет тем же способом ([BSSched/EventSource/Directory.pm, стр. 87–99](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/EventSource/Directory.pm#L87)).
4. Диспетчер выбирает свободный worker и передаёт ему задание запросом `PUT /build` на HTTP-порт самого worker ([bs_dispatch, стр. 237](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L237), [стр. 292](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L292)); у worker собственный небольшой HTTP-сервер ([bs_worker, стр. 4905–4915](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4905)).
5. Worker регистрируется на repserver, при необходимости обновляет с него код сборки и код самого worker, скачивает зависимости и сдаёт результат запросом `POST /putjob` ([bs_repserver, стр. 4740–4751](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4740)).
6. Repserver после `putjob` пишет событие `finished` либо планировщику, либо службе подписи, если среди результатов есть RPM, DEB, ISO, контрольные суммы и подобные файлы, а подпись включена ([bs_repserver, стр. 2583–2617](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2583)).
7. Публикатор читает `events/publish`, строит репозиторий в `/srv/obs/repos` и подписывает его метаданные внешней программой `$BSConfig::sign` ([bs_publish, стр. 75–84](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L75), [стр. 878–883](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L878)).

Подробно каждый шаг разобран в главах о backend. Общая схема такая: синхронные HTTP-запросы между серверами и асинхронные события-файлы для демонов, которые работают по очереди.

## Хранилища

### Backend: файловое хранилище /srv/obs

Корень хранилища backend задаёт `$bsdir`, по умолчанию `/srv/obs`; демоны работают от пользователя и группы `obsrun`, службы обработки исходного кода – от отдельного пользователя `obsservicerun` ([BSConfig.pm.template, стр. 80–88](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L80)). Основные каталоги:

| Каталог | Что хранит | Где в коде |
|---|---|---|
| `sources` | исходные файлы пакетов; имя файла – `<md5>-<имя>` внутри каталога пакета, поэтому одинаковое содержимое хранится один раз | [BSSrcrep.pm, стр. 133–151](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L133) |
| `projects` | meta проектов (`<проект>.xml`), prjconf (`<проект>.conf`), журналы ревизий пакетов (`<проект>.pkg/<пакет>.rev`) | [BSRevision.pm, стр. 82–92](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRevision.pm#L82) |
| `trees` | списки файлов ревизий (деревья); отдельный каталог используется при настройке `$nosharedtrees`, которая в образце включена ([BSConfig.pm.template, стр. 128](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L128)), иначе деревья лежат в `sources` | [BSSrcrep.pm, стр. 36](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L36) |
| `build` | результаты сборки по проектам, репозиториям и архитектурам | [bs_repserver, стр. 106](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L106) |
| `jobs`, `workers` | задания на сборку и состояние сборочных узлов | [bs_repserver, стр. 107–108](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L107) |
| `events` | очереди событий демонов и лента уведомлений | [bs_srcserver, стр. 136](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L136) |
| `repos` | опубликованные репозитории | [bs_publish, стр. 77](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L77) |
| `db` | индексы, по умолчанию в SQLite (`source_db_sqlite`, `published_db_sqlite`) (в 2.10.34: этих параметров нет, индексы, например `db/source`, ведёт собственный модуль `BSDB` на основе `BSDBIndex`) | [BSConfig.pm.template, стр. 134–135](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L134) |
| `remotecache` | кэш данных удалённых OBS (interconnect) | [BSSrcServer/Remote.pm, стр. 34](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Remote.pm#L34) |
| `run`, `log` | блокировки и состояние демонов, журналы | [BSConfig.pm.template, стр. 120–121](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L120) |

При установке пакет создаёт в `/srv/obs` каталоги `MySQL certs db diffcache remotecache repos sources trees upload workers` ([obs-server.spec, стр. 507–510](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L507)) (в 2.10.34: такого списка нет; spec объявляет сам `/srv/obs` и каталоги `build`, `events`, `gnupg`, `info`, `jobs`, `log`, `projects`, `run`, `service` (с `service/log`), а в конце установки (`%posttrans`) создаёт `/srv/obs`, если его ещё нет).

Каталог `requests` в source server остался от прежней схемы: маршруты чтения запросов помечены как нужные «только для миграции в api» ([bs_srcserver, стр. 8150–8151](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L8150)). Запросы и рецензии сейчас хранит frontend.

### Frontend: MySQL, memcached, Sphinx

| Компонент | Назначение | Где в коде |
|---|---|---|
| MySQL или MariaDB | основная база frontend; в ней же очередь фоновых заданий (gem `delayed_job_active_record`) | [database.yml.example, стр. 9–11](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/database.yml.example#L9), [Gemfile, стр. 22](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/Gemfile#L22) |
| memcached | кэш Rails и сессии пользователей | [production.rb, стр. 66–73](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/environments/production.rb#L66) |
| Sphinx (Thinking Sphinx) | полнотекстовый поиск | [Gemfile, стр. 29](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/Gemfile#L29), [obs-sphinx.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obs-sphinx.service#L1) |
| RabbitMQ (необязательно) | шина событий для внешних потребителей; включается настройкой `amqp_options` (в 2.10.34: модуль лежит в `src/api/lib/rabbitmq_bus.rb`) | [rabbitmq_bus.rb, стр. 4–8](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/rabbitmq_bus.rb#L4), [options.yml.example, стр. 77–98](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/options.yml.example#L77) |

Административное руководство тоже называет для frontend SQL-базу (MySQL или MariaDB) для постоянных данных и memcached для временных (Administrator Guide, глава 1 «High-level Overview», раздел 1.1.5 «Requirements»).

### Redis: где используется, а где нет

Во frontend Redis не используется. В `config/cable.yml` для production указан адаптер Redis ([cable.yml, стр. 7–10](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/cable.yml#L7)), но ActionCable отключён: строка `require "action_cable/engine"` закомментирована ([application.rb, стр. 14](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/application.rb#L14)), каталога `app/channels` нет, gem для Redis в `Gemfile.lock` не встречается. (в 2.10.34: иначе, `application.rb` подключает `rails/all`, поэтому ActionCable загружается; каталога `app/channels` и gem для Redis нет и там.)

В backend Redis необязателен. Если задан `$BSConfig::redisserver` (или явно включён `$BSConfig::notifyforward`) (в 2.10.34: параметра `notifyforward` нет, условие одно – `redisserver`), планировщики и repserver кладут сведения о состоянии сборки и задании в очередь `events/notifyforward` ([BSRedisnotify.pm, стр. 26–49](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRedisnotify.pm#L26), [BSSched/Checker.pm, стр. 123](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L123)). Демон `bs_notifyforward` пересылает очередь на source server ([bs_notifyforward, стр. 95–103](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_notifyforward#L95)), тот кладёт данные в `events/redis` ([bs_srcserver, стр. 7402–7405](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L7402)), а демон `bs_redis` записывает их в Redis ([bs_redis, стр. 267–268](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_redis#L267)). В образце `BSConfig.pm.template` параметра `redisserver` нет. Кто читает эти данные из Redis, в репозитории не установлено.

## Очереди и фоновые задания frontend

Фоновые задания frontend – ActiveJob с адаптером Delayed Job, который хранит очередь заданий в основной базе MySQL или MariaDB ([production.rb, стр. 82](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/environments/production.rb#L82)). Задания разложены по девяти очередям: `quick` (15 классов), `default`, `consistency_check`, `issuetracking`, `project_log_rotate` (по два), `mailers`, `releasetracking`, `scm`, `staging` (по одному); подсчёт по объявлениям `queue_as` в `src/api/app/jobs` и `src/api/app/models` (в 2.10.34: очередей восемь, без `scm`; в `quick` 8 классов, в `default` и `consistency_check` – по одному). Каждую очередь обслуживает своя служба systemd, у очереди `quick` три экземпляра (`quick@0`, `quick@1`, `quick@2`). Все они, а также Clockwork и Sphinx, собраны в цель `obs-api-support.target` ([obs-api-support.target, стр. 3](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obs-api-support.target#L3)); пример службы очереди – [obs-delayedjob-queue-default.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obs-delayedjob-queue-default.service#L1).

Периодические задачи запускает Clockwork ([obs-clockwork.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obs-clockwork.service#L1), расписание – [clock.rb](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/clock.rb#L18)): получение уведомлений backend каждые 17 секунд, состояние worker каждые 30 секунд, рассылка писем каждые 30 секунд, обновление удалённых дистрибутивов (в 2.10.34: этой задачи в расписании нет) и автопринятие запросов раз в час, еженедельная проверка согласованности frontend и backend и другие.

События frontend (`Event::Base`) после записи в базу отправляются в RabbitMQ, если шина настроена ([event/base.rb, стр. 71](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/event/base.rb#L71), [стр. 282–287](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/event/base.rb#L282)); события скрытых проектов в шину не попадают: проверяется проект из поля `project`, а для событий запросов – исходные проекты действий, целевые не проверяются (в 2.10.34: проверки на скрытые проекты в `send_to_bus` нет).

Расхождение с документацией: административное руководство описывает управление фоновыми заданиями через службу `obsapidelayed` и говорит, что службу Sphinx запускает демон фоновых заданий (Administrator Guide, глава 1, разделы 1.4.1 «Delayed Jobs» и 1.4.2 «Full Text Search»). В коде `obsapidelayed` упоминается только в сценарии обновления как прежняя служба SysV, которую заменила `obs-api-support.target` ([obs-server.spec, стр. 777–790](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L777)), а у Sphinx своя служба `obs-sphinx.service` (в 2.10.34: есть ещё пакет `system-user-obsapidelayed` с системным пользователем `obsapidelayed`, которого требует `obs-api`). Верным здесь следует считать код.

## Все программы bs_*

В `src/backend` 29 файлов `bs_*`. Шестнадцать из них работают как демоны и имеют службу systemd, тринадцать – утилиты администратора и вспомогательные программы, которые вызываются вручную или другими демонами. Назначение взято из заголовочного комментария файла, а где его нет – из кода и описания службы. (в 2.10.34: файлов `bs_*` 27, из них 17 демонов со службой systemd и 10 утилит; отличия отмечены в таблицах.)

### Демоны со службой systemd

| Программа | Служба | Назначение |
|---|---|---|
| [bs_srcserver](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L22) | obssrcserver | сервер исходного кода: исходные файлы пакетов, meta, prjconf, ревизии, лента уведомлений; единственная точка входа для API |
| [bs_repserver](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L21) | obsrepserver | сервер репозиториев: результаты сборки, задания, регистрация и обслуживание worker |
| [bs_sched](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sched#L22) | obsscheduler | планировщик одной архитектуры: что пересобрать и в каком порядке |
| [bs_dispatch](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L21) | obsdispatcher | диспетчер заданий: назначает задания свободным worker |
| [bs_worker](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L21) | obsworker | сборочный узел: получает задание от repserver, собирает, возвращает результат |
| [bs_publish](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L21) | obspublisher | публикатор: создаёт репозитории и публикует их на зеркалах |
| [bs_signer](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L21) | obssigner | подписывает собранные пакеты, образы и описания происхождения сборки (provenance – запись о том, из какого кода, какими инструментами и на каком сборочном узле получен файл) в формате SLSA через внешнюю программу подписи (в 2.10.34: без SLSA) |
| [bs_service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L22) | obsservice | сервер служб обработки исходного кода: выполняет файлы `_service` пакетов и проектов |
| [bs_servicedispatch](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_servicedispatch#L40) | obsservicedispatch | очередь запусков служб обработки исходного кода: берёт события из `events/servicedispatch`, вызывает bs_service и записывает результат в source server |
| [bs_sourcepublish](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sourcepublish#L21) | obssourcepublish | необязательная публикация исходного кода опубликованных пакетов (rsync) (в 2.10.34: программы и службы нет) |
| [bs_deltastore](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_deltastore#L21) | obsdeltastore | строит дельты для экономии места в хранилище исходного кода |
| [bs_dodup](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dodup#L47) | obsdodup | обновляет метаданные внешних репозиториев «download on demand» (загрузка по требованию) |
| [bs_getbinariesproxy](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_getbinariesproxy#L21) | obsgetbinariesproxy | кэширующий посредник для выдачи двоичных файлов worker, снижает нагрузку на repserver |
| [bs_warden](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_warden#L21) | obswarden | проверяет, что задания в состоянии «собирается» действительно собираются на worker |
| [bs_notifyforward](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_notifyforward#L21) | obsnotifyforward | пересылает накопленные уведомления (в том числе данные для Redis) на source server |
| [bs_redis](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_redis#L267) | obsredis | на стороне source server записывает пересланные данные о сборке в Redis |

Описания служб: [obssrcserver.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obssrcserver.service#L1), [obsrepserver.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsrepserver.service#L1), [obsscheduler.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsscheduler.service#L1), [obsdispatcher.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsdispatcher.service#L1), [obsworker.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsworker.service#L1), [obspublisher.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obspublisher.service#L1), [obssigner.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obssigner.service#L1), [obsservice.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsservice.service#L1), [obsservicedispatch.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsservicedispatch.service#L1), [obssourcepublish.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obssourcepublish.service#L1), [obsdeltastore.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsdeltastore.service#L1), [obsdodup.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsdodup.service#L1), [obsgetbinariesproxy.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsgetbinariesproxy.service#L1), [obswarden.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obswarden.service#L1), [obsnotifyforward.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsnotifyforward.service#L1), [obsredis.service](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsredis.service#L1).

Служба `obsscheduler` запускает не `bs_sched` напрямую, а сценарий `/usr/sbin/obsscheduler`, который стартует по экземпляру `bs_sched` на каждую архитектуру из переменной `OBS_SCHEDULER_ARCHITECTURES` ([dist/obsscheduler, стр. 52–57](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obsscheduler#L52)). Служба `obsworker` так же вызывает сценарий `/usr/sbin/obsworker`.

(в 2.10.34: `bs_sourcepublish` нет, зато есть ещё два демона – `bs_clouduploadserver` (служба `obsclouduploadserver`, «Cloud upload server. Creates jobs and returns their status.») и `bs_clouduploadworker` (служба `obsclouduploadworker`) из пакета `obs-cloud-uploader` для выгрузки образов в облако.)

### Утилиты и вспомогательные программы

| Программа | Назначение |
|---|---|
| [bs_admin](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_admin#L21) | инструмент администратора backend (в системе – команда `obs_admin`) |
| [bs_archivereq](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_archivereq#L25) | переносит закрытые запросы старше года из `requests` в `requests.old` (прежнее хранение запросов в backend) |
| [bs_check_consistency](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_check_consistency#L21) | проверка целостности файлового хранилища backend |
| [bs_cleanup](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_cleanup#L21) | поиск и удаление старых исходных файлов пакетов |
| [bs_dbtool](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dbtool#L61) | работа с индексами backend (`binary`, `pattern`, `repoinfo`, `linkinfo`, `scmsync`) (в 2.10.34: программы нет) |
| [bs_mergechanges](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_mergechanges#L37) | слияние файлов журнала изменений `.changes` по датам записей |
| [bs_mkapkrepo](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_mkapkrepo#L33) | индекс репозитория пакетов APK (Alpine); вызывается публикатором ([bs_publish, стр. 1287](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L1287)) (в 2.10.34: программы нет) |
| [bs_mkarchrepo](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_mkarchrepo#L50) | база репозитория пакетов Arch Linux; вызывается публикатором ([bs_publish, стр. 1243](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L1243)) |
| [bs_notar](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_notar#L21) | работа с сервисом Notary для подписи контейнеров; вызывается из публикации контейнеров ([BSPublisher/Container.pm, стр. 889](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSPublisher/Container.pm#L889)) |
| [bs_regpush](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_regpush#L21) | выгрузка контейнеров в реестр; вызывается оттуда же ([BSPublisher/Container.pm, стр. 474](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSPublisher/Container.pm#L474)) |
| [bs_productconvert](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_productconvert#L22) | преобразует описание продукта в файлы Kiwi и spec |
| [bs_serverstatus](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_serverstatus#L58) | показывает состояние процессов сервера по файлу состояния (команда `obs_serverstatus`) |
| [bs_setup](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_setup#L40) | настройка контейнеров для служб обработки исходного кода, Gitea и моста obs-gitea-bridge; реализована только для семейства SUSE (в 2.10.34: программы нет) |

## Развёртывание: пакеты и службы

Файл `dist/obs-server.spec` собирает несколько двоичных пакетов. Основные:

- `obs-server` – backend: «хранит весь исходный код и двоичные файлы, вычисляет потребность в новых заданиях сборки и распределяет их» ([obs-server.spec, стр. 234–236](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L234)). Ставит службы obsscheduler, obssrcserver, obsrepserver, obspublisher, obssigner, obsservicedispatch, obssourcepublish, obsdeltastore, obsdispatcher, obsdodup, obsgetbinariesproxy, obswarden, obsnotifyforward, obsredis (в 2.10.34: без obssourcepublish) ([стр. 805–818](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L805)) и obsservice вместе с `bs_service` и обёртками запуска служб в контейнерах ([стр. 910–922](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L910)).
- `obs-worker` – сборочный узел, ставится на каждую машину сборки ([стр. 238](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L238), [стр. 268–271](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L268)); служба obsworker ([стр. 933–935](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L933)).
- `obs-api` – API и веб-интерфейс ([стр. 287](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L287), [стр. 318–320](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L318)); службы obsapisetup, obs-api-support.target, obs-clockwork, девять служб очередей Delayed Job (в 2.10.34: восемь) и obs-sphinx ([стр. 971–983](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L971)).
- `obs-common` – общие файлы настройки и служба obsstoragesetup ([стр. 1060–1072](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L1060)).
- `obs-utils` (утилита `obs_project_update` для копирования пакетов между установками OBS), `perl-OBS-XML`, `system-user-obsrun`, `system-user-obsservicerun`, `obs-tests-appliance`, `obs-backend-testsuite` – вспомогательные пакеты ([стр. 322–418](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L322)) (в 2.10.34: пакета `perl-OBS-XML` нет, зато есть `obs-cloud-uploader` и `system-user-obsapidelayed`).

Список устанавливаемых служб совпадает со списком в `dist/Makefile` ([стр. 7–9](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/Makefile#L7)). В каталоге `dist/systemd` лежат ещё шаблоны `obsscheduler@.service` и `obsworker@.service` (по экземпляру на архитектуру или номер узла), но ни Makefile, ни spec их не устанавливают, и в репозитории они нигде не упоминаются; где они применяются, не установлено.

Порядок запуска задан зависимостями служб: obsstoragesetup готовит хранилище, obsapisetup выполняет первичную настройку frontend после MariaDB ([obsapisetup.service, стр. 2–8](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsapisetup.service#L2)), диспетчер и планировщик требуют repserver ([obsdispatcher.service, стр. 3–4](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsdispatcher.service#L3)), служба подписи стартует после `signd.service` ([obssigner.service, стр. 3](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obssigner.service#L3)). Службы frontend работают от пользователя веб-сервера (`User = @@APACHE_USER@@` в описаниях служб очередей) (в 2.10.34: там прямо указано `User = wwwrun`).

Параметры worker задаются в `/etc/sysconfig/obs-server`: адреса repserver (`OBS_REPO_SERVERS`), число экземпляров (`OBS_WORKER_INSTANCES`, [стр. 97](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L97)), тип изоляции сборки `OBS_VM_TYPE` (`auto`, `xen`, `kvm`, `lxc`, `zvm`, `emulator:<архитектура>`, `qemu:<архитектура>`, `none`, `openstack`) и метка уровня безопасности узла `OBS_WORKER_SECURITY_LEVEL` ([sysconfig.obs-server, стр. 76](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L76), [стр. 161–170](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L161), [стр. 216–223](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L216)). Сам worker при запуске задания скачивает с repserver актуальный код сборки и код worker (маршруты `/getbuildcode`, `/getworkercode`, [bs_repserver, стр. 3815–3820](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L3815)); установленный на узле пакет `build` при этом не используется ([obs-server.spec, стр. 264–265](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L264)).

Рекомендуемый способ установки для работы – готовый образ (appliance); набор пакетов и мастер `setup-appliance.sh` – для особых случаев; docker compose предназначен только для разработки ([README.md, стр. 36–38](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/README.md#L36)) (в 2.10.34: в README названы образ и установка пакетов с мастером `setup-appliance.sh`, о docker compose там не сказано).

## Распределённая установка: разделы и interconnect

OBS масштабируется двумя независимыми способами.

### Разделы (partitions)

Source server в установке всегда один, а серверов с repserver, планировщиками, диспетчером, warden и публикатором может быть несколько; проекты делятся между ними по префиксу имени. Пример из образца настроек: проекты `home:` идут на отдельный сервер, остальные – на основной ([BSConfig.pm.template, стр. 236–252](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L236)). Source server выбирает repserver для проекта функцией `projid2reposerver` ([BSSrcServer/Partition.pm, стр. 26–44](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Partition.pm#L26)) и по ней же отправляет события ([bs_srcserver, стр. 318](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L318)). Административное руководство описывает то же: диспетчер, публикатор, warden и dodup – по одному на раздел, один из диспетчеров главный; служба подписи обычно одна на раздел и ещё одна при source server (Administrator Guide, глава 1, раздел 1.1 «OBS Components», подразделы 1.1.2.4–1.1.2.10).

### Interconnect: связь с другими установками OBS

Проект может быть ссылкой на проект удалённой OBS: у такого проекта задан `remoteurl` ([project.rb, стр. 106–107](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/project.rb#L106)). Администратор создаёт его в веб-интерфейсе, после чего frontend ставит в очередь обновление списка удалённых дистрибутивов ([interconnects_controller.rb, стр. 1–12](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/controllers/webui/interconnects_controller.rb#L1)) (в 2.10.34: контроллер только создаёт удалённый проект, обновление в очередь не ставит). Удалённые установки читают данные через анонимные маршруты `/public/...`, для запросов meta frontend добавляет к адресу `interconnect=1` (в 2.10.34: этого параметра нет) ([public_controller.rb, стр. 5–49](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/controllers/public_controller.rb#L5)). Ленту изменений удалённой стороны планировщик получает с маршрута `/lastevents` ([BSSched/EventSource/RemoteWatcher.pm, стр. 69](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/EventSource/RemoteWatcher.pm#L69), [routes/api.rb, стр. 163–167](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/routes/api.rb#L163)). Source server кэширует удалённые данные в `remotecache`. В ленту `lastevents` не попадают события проектов с отключённым доступом (`access`) ([bs_srcserver, стр. 6747–6760](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L6747)).

Близкий по смыслу механизм – download on demand: репозиторий сборки берёт зависимости прямо из внешнего репозитория RPM или DEB, а демон `bs_dodup` следит за его метаданными и, если для репозитория задан открытый ключ, проверяет их подпись (функции `signaturecheck` и `gpgverify`) ([bs_dodup, стр. 240–248](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dodup#L240)).

Третий канал – связь с внешней системой управления версиями (scmsync). В meta проекта и пакета есть элемент `scmsync` с адресом репозитория ([BSXML.pm, стр. 145](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSXML.pm#L145), [стр. 171](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSXML.pm#L171)); для него source server запускает службу обработки исходного кода `obs_scm_bridge`, которая забирает исходный код по этому адресу ([BSSrcServer/Service.pm, стр. 274–285](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L274), [стр. 294–317](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L294)). Подробно этот путь в главе не разобран. (в 2.10.34: элемент `scmsync` в схеме meta (`BSXML.pm`) уже есть, но запуска `obs_scm_bridge` в коде нет: по поиску в дереве коммита `scmsync` упоминается только в `BSXML.pm` и в заметках к выпуску `ReleaseNotes-2.10.24`.)

Для безопасности все три механизма важны одинаково: через них в сборку попадает то, что хранится вне своей установки (в 2.10.34: запуска `obs_scm_bridge` нет, см. выше).

## Где можно встроить проверки безопасности

Ниже перечислены места в общей архитектуре, где OBS уже даёт механизм расширения, и что они позволяют. Сведения о механизмах взяты из кода; оценки и предложения – вывод автора. Подробный разбор каждого места – в главах о соответствующих компонентах.

| Этап | Механизм OBS | Останавливает ли сборку или публикацию | Где в коде |
|---|---|---|---|
| Приём изменения | запрос (request) с рецензией (review) группы или служебного пользователя | да, пока рецензия не принята, но принять запрос в состоянии рецензии можно с параметром `force`; кто вправе его применять, здесь не исследовано | [review.rb](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/review.rb#L1), [bs_request_permission_check.rb, стр. 99–102](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/bs_request_permission_check.rb#L99) |
| Обработка исходного кода | служба обработки исходного кода (`_service`), запуск через `bs_service` | да: при ошибке службы пакет получает ошибку «source service failed» и не собирается | [bs_srcserver, стр. 1627–1630](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L1627) |
| Перед сборкой и после неё на узле | `workerhostcheck` (`--hostcheck` у worker) | как правило, нет: при отказе задание уходит на другой узел; но если неудачных попыток на разных узлах набралось много, диспетчер передаёт флаг `nobadhost`, и отказ проверки после сборки помечает сборку неудачной | [bs_worker, стр. 4705–4712](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4705), [стр. 5059–5065](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5059), [стр. 5185–5191](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5185), [bs_dispatch, стр. 224–235](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L224), [стр. 282–287](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L282) |
| Между сборкой и использованием результата | состояние задания `signing` и очередь службы подписи | результат не передаётся планировщику, пока его не обработает bs_signer | [bs_repserver, стр. 2583–2617](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2583) |
| Подпись и происхождение | `$BSConfig::sign`, описание происхождения SLSA (`$slsaprovenance`) (в 2.10.34: только `$BSConfig::sign`) | подпись – часть конвейера | [BSConfig.pm.template, стр. 142](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L142), [bs_signer, стр. 609](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L609) |
| Публикация | `$BSConfig::publishprogram` – своя программа публикации для репозитория | частично: двоичные файлы к этому моменту уже разложены в каталог репозитория в `/srv/obs/repos`; программа заменяет построение метаданных репозитория (после неё публикатор выполняет синхронизацию, `publishedhook` и уведомление), а при её ошибке не выполняются синхронизация на stage-серверы и `publishedhook` | [bs_publish, стр. 2990–3006](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L2990), [стр. 3494–3505](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3494), [стр. 3624–3639](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3624) |
| После публикации | `$BSConfig::publishedhook` | нет: вызывается после публикации и синхронизации на stage-сервер | [bs_publish, стр. 3638–3673](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3638) |
| События | RabbitMQ из frontend, модули-уведомители backend (`notification_plugin`) | нет, асинхронно | [event/base.rb, стр. 282](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/event/base.rb#L282), [BSSrcServer/Notify.pm, стр. 36](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Notify.pm#L36) |
| Внешние источники | interconnect, download on demand, scmsync, проверка подписи в bs_dodup | ограничивает, откуда берутся исходный код и зависимости | [bs_dodup, стр. 240–248](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dodup#L240) |
| Сеть backend | `$BSConfig::ipaccess` | ограничивает запись в backend по адресу клиента | [BSConfig.pm.template, стр. 35–46](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L35), [BSStdServer.pm, стр. 96–99](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSStdServer.pm#L96) |

### Рецензия в запросе

Проверку можно оформить как обязательную рецензию от группы безопасности или служебной учётной записи (бота), которая запускает анализаторы и принимает или отклоняет рецензию через API. Плюс: решение остаётся в штатной модели прав OBS, история хранится в запросе. Минус: защищает только изменения, пришедшие через запрос, и обходится параметром `force` при принятии (таблица выше); прямой коммит участника с правами сопровождающего (maintainer) в проект рецензию не проходит. Устройство запросов разобрано в отдельной главе.

### Служба обработки исходного кода

Это первое место в backend, где с исходным кодом работает программа администратора. Службы выполняются на отдельном сервере от пользователя `obsservicerun` ([bs_service, стр. 46](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L46)), запуск можно обернуть своей программой, в том числе контейнером (`service_wrapper`, [bs_service, стр. 200–204](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L200)). Ошибка службы останавливает сборку пакета (таблица выше). Плюсы: подходит для статического анализа исходного кода, проверки лицензий и состава архивов, сверки контрольных сумм с данными о происхождении. Минусы: служба запускается, только если у пакета есть файл `_service` или у проекта задана служба уровня проекта ([BSSrcServer/Service.pm, стр. 523–531](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L523)); службу пакета можно убрать вместе с файлом, поэтому для обязательной проверки нужна служба уровня проекта и запрет на её удаление (вывод автора).

### Сборочный узел

Сборка идёт в отдельной виртуальной машине или контейнере (`OBS_VM_TYPE`). Административное руководство описывает изоляцию сборки на уровне виртуальных машин KVM или Xen без доступа к сети (Administrator Guide, глава 4 «Security Concepts», раздел 4.1 «General Paradigm»). Проверку `workerhostcheck` стоит использовать для контроля состояния самого узла, но не как условие приёма пакета: её отказ обычно ведёт к повторной сборке на другом узле, и только после многих неудачных попыток сборка помечается неудачной (см. таблицу выше). Проверки внутри самой сборки (например, rpmlint, журнал которого worker пересылает отдельно, [bs_worker, стр. 5005](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5005)) подключаются через окружение сборки проекта; это тема главы 2 (раздел «bs_worker и сценарий build – сборка») и главы 5 (раздел 7).

### Состояние `signing`

После `putjob` результат с подписываемыми файлами получает состояние `signing` и уходит в очередь службы подписи, а планировщик узнаёт о нём только после её работы ([bs_repserver, стр. 2583–2617](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2583)). Вывод автора: это естественное место для проверки готовых двоичных файлов (композиционный анализ, поиск известных уязвимостей, сверка с файлом контрольных сумм) до того, как они станут зависимостями других пакетов и попадут в публикацию. Варианты – доработка `bs_signer` или обёртка над программой подписи `$BSConfig::sign`. Минус: что делает OBS, если обработка в этом месте отказывает, в этой главе не исследовано, а доработка демона расходится с основной веткой и требует сопровождения при обновлениях.

### Подпись и происхождение

Для репозиториев, имя которых (`проект/репозиторий`) подходит под шаблон из списка `$slsaprovenance` ([BSConfig.pm.template, стр. 142](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L142)), планировщик помечает задание ([BSSched/BuildJob.pm, стр. 1302](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob.pm#L1302)), worker собирает список исходных материалов и формирует описание происхождения SLSA ([bs_worker, стр. 1145](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L1145), [стр. 3790](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L3790)), а служба подписи подписывает его ([bs_signer, стр. 609](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L609), [стр. 1010–1012](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1010)). В backend есть также модули `BSRekor.pm`, `BSTUF.pm`, `BSConSign.pm` и `BSRepServer/SLSA.pm`; их поведение разобрано в главе 2 (раздел «bs_signer и obs-signd – подпись») и в главе 6 (раздел 6.5). По административному руководству ключи проектов создаёт signd и хранит в backend в зашифрованном виде, а сервер подписи должен быть самым изолированным компонентом (Administrator Guide, глава 4, разделы 4.1 и 4.2 «Trust Zones»). (в 2.10.34: описаний происхождения SLSA нет: по поиску в дереве коммита SLSA и `$slsaprovenance` в коде не встречаются, модулей `BSRekor.pm`, `BSConSign.pm` и `BSRepServer/SLSA.pm` нет; `BSTUF.pm` есть.)

### Публикация

`publishprogram` заменяет штатное построение репозитория после того, как публикатор уже разложил двоичные файлы в `/srv/obs/repos` (таблица выше). Поэтому остановить он может только следующие шаги: при ошибке программы репозиторий не уходит на stage-серверы и `publishedhook` не вызывается, но файлы в `/srv/obs/repos`, который Apache раздаёт на порту 82, уже лежат (вывод автора по коду; поведение на работающей установке не проверялось). `publishedhook` вызывается уже после публикации и подходит для уведомлений и запуска сканирования опубликованного репозитория, но не для запрета. Плюс обоих: настраиваются в `BSConfig.pm` без правки кода. Минус: работают на уровне всего репозитория, а не отдельного пакета (вывод автора).

### События

RabbitMQ и модули-уведомители удобны для внешних систем, которые реагируют на сборку и публикацию (запуск сканеров, учёт в системе управления уязвимостями). Блокировать что-либо они не могут: события асинхронны.

### Внешние источники и сеть

Interconnect, download on demand и scmsync – каналы, по которым в сборку приходят чужой исходный код и пакеты. Для защищённой сборки их можно не включать вовсе или ограничить проверенными зеркалами с проверкой подписи метаданных. `ipaccess` в образце настроек разрешает запись только с локального адреса, адреса самого сервера и, если он задан, адреса frontend, а остальным клиентам сети даёт права `worker` ([BSConfig.pm.template, стр. 35–46](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L35)); эти права стоит сузить до подсети сборочных узлов (вывод автора). Административное руководство рекомендует держать worker в изолированной сети, которая видит только source server и серверы репозиториев (Administrator Guide, глава 4, раздел 4.1).

### Проверка до OBS

Часть проверок разумно выполнять до того, как изменение попадёт в OBS. В учебной ОС автора, которая собирается в собственной установке OBS, перед отправкой пакета или образа в OBS точная ревизия из Git ещё раз передаётся в Jenkins на статический анализ (SAST), и без успешного результата публикация в OBS не выполняется; внешние пакеты сначала проходят согласованный импорт подписанных RPM и исходного кода в собственную установку OBS. Вывод автора: такая внешняя проверка не требует доработки OBS, но не защищает от изменений, внесённых в OBS в обход Git, поэтому её стоит дополнять проверками внутри OBS из таблицы выше.

## Источники главы

Исходный код OBS (репозиторий https://github.com/openSUSE/open-build-service, коммит 82caec902bd24208d9b61519952f7777a5a2cdde):

- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/README.md#L10
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/README.md#L12
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/README.md#L28
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/README.md#L36
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/DESIGN#L2
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L35
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L52
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L80
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L120
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L128
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L134
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L142
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSConfig.pm.template#L236
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSNotify.pm#L37
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRPC.pm#L373
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSWatcher.pm#L1096
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSStdServer.pm#L96
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L36
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcrep.pm#L133
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRevision.pm#L82
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSRedisnotify.pm#L26
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Remote.pm#L34
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Partition.pm#L26
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Notify.pm#L36
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L523
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/ProjPacks.pm#L123
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob.pm#L133
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/BuildJob.pm#L1302
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L123
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/EventSource/Directory.pm#L87
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/EventSource/RemoteWatcher.pm#L69
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSPublisher/Container.pm#L474
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSPublisher/Container.pm#L889
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L162
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/bs_request_permission_check.rb#L99
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L2990
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3624
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L3790
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSXML.pm#L145
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSXML.pm#L171
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L274
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Service.pm#L294
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L22
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L136
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L165
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L308
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L318
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L1627
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L6747
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L7402
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L7972
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L8150
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L8159
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L8190
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L106
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L107
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2583
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L2924
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L3815
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4700
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4733
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_repserver#L4740
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sched#L22
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sched#L92
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L224
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L282
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L237
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dispatch#L292
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L1145
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4705
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L4905
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5005
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5059
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_worker#L5185
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L75
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L77
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L878
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L1243
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L1287
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3494
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_publish#L3638
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L609
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_signer#L1010
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L22
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L46
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_service#L200
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_servicedispatch#L40
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_sourcepublish#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_deltastore#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dodup#L47
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dodup#L240
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_getbinariesproxy#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_warden#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_notifyforward#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_notifyforward#L95
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_redis#L267
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_admin#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_archivereq#L25
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_check_consistency#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_cleanup#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_dbtool#L61
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_mergechanges#L37
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_mkapkrepo#L33
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_mkarchrepo#L50
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_notar#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_regpush#L21
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_productconvert#L22
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_serverstatus#L58
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_setup#L40
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/Gemfile#L10
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/Gemfile#L18
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/Gemfile#L22
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/Gemfile#L29
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/Gemfile.lock#L397
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/routes.rb#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/routes/api.rb#L163
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/clock.rb#L18
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/application.rb#L14
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/cable.yml#L7
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/database.yml.example#L9
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/options.yml.example#L22
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/options.yml.example#L77
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/environments/production.rb#L66
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/config/environments/production.rb#L82
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/routes_helper/api_matcher.rb#L3
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/routes_helper/webui_matcher.rb#L2
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/backend/connection.rb#L3
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/backend/api/server.rb#L29
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/backend/api/server.rb#L36
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/lib/rabbitmq_bus.rb#L4
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/controllers/concerns/backend_proxy.rb#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/controllers/public_controller.rb#L5
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/controllers/webui/interconnects_controller.rb#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/update_notification_events.rb#L8
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/project.rb#L106
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/project.rb#L680
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/event/base.rb#L71
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/event/base.rb#L282
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/review.rb#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L48
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L154
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L234
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L238
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L264
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L268
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L287
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L318
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L322
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L507
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L777
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L805
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L910
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L933
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L971
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-server.spec#L1060
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/Makefile#L7
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obsscheduler#L52
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L76
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L97
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L161
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/sysconfig.obs-server#L216
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-apache24.conf#L6
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-apache24.conf#L18
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/obs-apache24.conf#L138
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obs-api-support.target#L3
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obs-delayedjob-queue-default.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obs-clockwork.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obs-sphinx.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsapisetup.service#L2
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obssrcserver.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsrepserver.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsscheduler.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsdispatcher.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsdispatcher.service#L3
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsworker.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obspublisher.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obssigner.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obssigner.service#L3
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsservice.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsservicedispatch.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obssourcepublish.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsdeltastore.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsdodup.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsgetbinariesproxy.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obswarden.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsnotifyforward.service#L1
- https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/systemd/obsredis.service#L1

Связанный репозиторий:

- https://github.com/openSUSE/obs-build.git – сценарий сборки, подмодуль `src/backend/build`.

Официальная документация OBS:

- Administrator Guide, глава 1 «High-level Overview», разделы 1.1 «OBS Components» и 1.4 «Front-end Administration»: https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin
- Administrator Guide, глава 4 «Security Concepts», разделы 4.1 «General Paradigm» и 4.2 «Trust Zones»: https://openbuildservice.org/help/manuals/obs-admin-guide/obs-cha-security-concepts

Материалы без открытых ссылок:

- Описание учебной ОС автора: порядок проверки SAST перед отправкой в OBS и импорта внешних пакетов.
- Количественные данные о размере кода получены подсчётом файлов и строк в дереве коммита 82caec902bd24208d9b61519952f7777a5a2cdde.
