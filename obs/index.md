# Архитектура Open Build Service

[Интерактивная версия](index.html) · OBS 2.10.34 · 2026-12-14

[Краткое решение](brief.md) · [Модель процесса BPMN](OBS-2.10.34/diagrams/release.bpmn) · [Два примера CI](OBS-2.10.34/ci/README.md)

1. [Какой контроль нужен при выпуске ОС](#decision)
2. [Как устроен Open Build Service](#system)
3. [Проект задаёт правила, пакет хранит рецепт](#model)
4. [Где принимают команды и хранят состояние](#api)
5. [От коммита до файлов на сборочном узле](#sources)
6. [Кто решает, что и где собирать](#build)
7. [Как пакет попадает к потребителю](#delivery)
8. [Что штатно умеют проверки OBS](#status)
9. [Как разнести OBS по серверам](#topology)
10. [Как из RPM получается установочный ISO](#iso)
11. [Контракт между CI и OBS](#integration)
12. [Два варианта организации CI](#ci)
13. [В каком месте проводить проверки](#controls)
14. [Как проверять работающую ОС](#dynamic)
15. [Процесс допуска без изменений в ядре OBS](#workflow)
16. [Как должно работать решение о выпуске](#policy)
17. [Какие части OBS дорабатывать](#options)
18. [Как доказать, что контроль работает](#tests)
19. [Как отследить ошибку и не спутать состояния](#maintenance)
20. [Справочник модулей OBS](#catalog)
21. [Основания и границы анализа](#reading)

<a id="decision"></a>

## Какой контроль нужен при выпуске ОС

**Предлагается пилот без изменений в исходном коде OBS.** Сохранить за OBS расчёт зависимостей, сборку RPM и формирование ISO. В Jenkins или GitLab CI/CD организовать проверки. Разрешение на выдачу образа и обновлений привязать к хешам окончательных файлов. Право переключать канал оставить у отдельной службы выпуска.

Представим, что сборка ISO уже завершилась и публикатор открыл репозиторий, а анализ компонентов ещё идёт. Клиент может скачать непроверенную версию. Чтобы исключить такую последовательность для пользователей, сначала готовят закрытый набор. В нём проверяют фактический состав, устанавливают образ в изолированной среде и только затем меняют активную версию. [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57)

### Где можно остановить выпуск

Проект решения. Три отдельных решения. Нижний ряд показывает, что останется закрытым при отказе.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/decision.mmd)

```mermaid
flowchart LR
  source["Приёмка исходников<br/>SAST и рецензии"]
  candidate["Сборка кандидата<br/>OBS, RPM и ISO"]
  release["Выдача клиенту<br/>Служба выпуска"]
  denycode["Нет приёмки<br/>Изменение ожидает"]
  denyiso["Закрытый образ<br/>SCA и испытания ВМ"]
  denyrel["Выдача запрещена<br/>Конфликт или отзыв"]
  source -->|"принято"| candidate
  candidate -->|"проверено"| release
  source -.->|"отказ"| denycode
  candidate -.->|"ожидание"| denyiso
  release -.->|"отказ"| denyrel
  click source "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323"
  click candidate "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130"
  click denycode "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Приёмка исходников · SAST и рецензии | Принимать однозначно заданное дерево и рецепт. Учитывать результаты генерации, а также зависимости и версию политики. [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Сборка кандидата · OBS, RPM и ISO | В пилоте OBS собирает образ в закрытой области. Изоляцию проверяют отдельно. Для результата фиксируют номер сборки и хеш файла. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) |
| Выдача клиенту · Служба выпуска | Сверить срок, роль, поколение и точную опись, затем переключить канал. Обратная проверка выполняется от имени клиента. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |
| Нет приёмки · Изменение ожидает | При непроверенных исходниках или неоконченной рецензии новая версия не переходит в доверенную сборку. [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) |
| Закрытый образ · SCA и испытания ВМ | Завершённая сборка остаётся изолированной, пока не подтверждены состав и результаты работы системы. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |
| Выдача запрещена · Конфликт или отзыв | Прежняя версия может оставаться активной, только если она ещё разрешена. При отсутствии допустимой версии нужна остановка выдачи. [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |

### Что требуется решить

| Вопрос | Предложение | Что получит руководитель |
|---|---|---|
| Где поставить первый заслон | До приёмки конкретной ревизии в доверенный проект. Проверить код, рецепт, патчи и фактические входы сборки | Обоснование, почему изменение можно пустить в доверенную сборку |
| Где проверить комплект поставки | В закрытом проекте после сборки и подписания конечного кандидата | Состав, пробелы в анализе, результаты установки и проверки работающей системы |
| Кто открывает выпуск | Отдельная служба со своим ключом и узким правом переключения канала | Связь между решением и точными байтами поставки, история и возможность возврата |
| Когда менять OBS | После проверки, что штатные права и внешняя граница не закрывают конкретный путь | Перечень недостающих механизмов с ценой сопровождения |

**Почему нельзя ограничиться этапом CI.** Отчёт о проверке можно записать в OBS, а автоматическая приёмка staging действительно учитывает часть таких отчётов. Публикацией репозитория управляет другой процесс. Кроме того, в OBS есть копирование двоичных файлов, команды выпуска и отдельный путь чтения результатов сборки. Остановленный процесс CI сам по себе этих операций не отменяет. [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

### Пилот, который даст ответ

Для первого опыта взять один локальный RPM и один образ x86_64. Подготовить наборы A и B с разными идентификаторами и хешами, но одинаковым именем ISO внутри каждого набора. A допустить при полном комплекте доказательств. Для B проверить отказ при попытке подмены уже проверенного файла и при передаче другой копии. Затем повторить опыт с недоступным анализатором, отозванным разрешением и двумя одновременными попытками публикации. Зафиксировать, что именно скачал обычный клиент с точки раздачи. Для полной приёмки расширить пилот второй целью, зеркалом, зависимым проектом, альтернативными путями ввода и обновлением уже установленной ОС.

**Критерий приёмки.** При успешном переключении клиент получает именно новый разрешённый набор. При отказе прежний набор остаётся доступен, пока он действителен. Если прежний набор отозван или просрочен, выдача приостанавливается. У каждого отказа есть причина, владелец и запись в журнале. Успех требует независимой проверки прав на запись, альтернативных путей доставки, прямого чтения и безопасного возврата. Это проект испытаний. Подтверждать его следует на выбранной конфигурации предприятия.

### В каком порядке смотреть материал

Для доклада откройте [общую схему](#system), покажите [путь установочного образа](#iso) и [измените условия решения](#policy). Для технического разбора пройдите от [исходного дерева](#sources) до [публикации](#delivery), затем сравните [штатный staging](#status) с [предлагаемым процессом](#workflow).

Разобран оригинальный Open Build Service (OBS) **2.10.34** на фиксированном коммите. Организация выпуска дистрибутива на базе SUSE Linux, роли CI и политика допуска приведены как проект решения. Версию OBS, состав продуктов SUSE, действующие полномочия и способы раздачи в целевой инфраструктуре необходимо уточнить. Сопоставление с ГОСТ Р 56939-2024 и NIST SSDF предназначено для планирования. [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS · Выпуск 2.10.34](https://openbuildservice.org/2026/08/07/tiny-wins/) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

<a id="system"></a>

## Как устроен Open Build Service

OBS автоматизирует сборку и распространение пакетов, целых репозиториев и образов для заданных дистрибутивов и процессорных архитектур. Входом служат исходники, описание сборки и правила проекта. Результаты включают двоичные файлы, метаданные, журналы и состояние сборки. **Порядок работ определяется зависимостями пакетов.** Поступление одной правки может привести к нескольким пересборкам. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) [OBS User Guide · Concepts](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-concepts) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Сравнение входов сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L226-L284)

### Службы OBS и движение данных

Оригинальный OBS. Исполнитель внизу слева возвращает файлы серверу репозиториев. При необходимости сервер передаёт их на подпись. Публикацию запускает планировщик.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/system.mmd)

```mermaid
flowchart LR
  users["Разработчик<br/>osc и Web UI"]
  api["Rails API<br/>Права и операции"]
  sql["База данных<br/>Участники и статусы"]
  src["bs_srcserver<br/>Версии и маршруты"]
  service["bs_service<br/>Подготовка исходников"]
  repo["bs_repserver<br/>Секция репозиториев"]
  sched["bs_sched<br/>Граф зависимостей"]
  dispatcher["bs_dispatch<br/>Назначение работ"]
  worker["bs_worker<br/>Исполнение build"]
  publish["bs_publish<br/>Репозиторий выдачи"]
  client["Клиент обновлений<br/>Метаданные и файлы"]
  signer["Подпись пакетов<br/>bs_signer"]
  users -->|"команда"| api
  api -->|"модели"| sql
  api -->|"HTTP"| src
  src -.->|"сервис"| service
  src -->|"запрос"| repo
  repo -->|"события"| sched
  sched -->|"очередь"| dispatcher
  dispatcher -->|"PUT"| worker
  sched -->|"publish"| publish
  publish -->|"выдача"| client
  worker -->|"/putjob"| repo
  repo -.->|"подпись"| signer
  click api "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51"
  click sql "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13"
  click src "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32"
  click service "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L96-L163"
  click repo "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158"
  click sched "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L884"
  click dispatcher "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359"
  click worker "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132"
  click publish "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326"
  click client "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498"
  click signer "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Разработчик · osc и Web UI | Клиент читает проект, передаёт изменения или создаёт запрос на их приёмку. Все пользовательские операции должны учитывать его полномочия. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) |
| Rails API · Права и операции | Контроллеры и модели обрабатывают действия, проверяют права и обращаются к backend. [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [Команды пакета и полномочия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L143-L231) |
| База данных · Участники и статусы | Хранит ролевую модель и объекты приложения, включая запросы и проверки. Большие файлы пакетов находятся в backend. [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) |
| bs_srcserver · Версии и маршруты | Общие исходники и конфигурации. Часть запросов относится к сборочным данным и передаётся в выбранную секцию. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) |
| bs_service · Подготовка исходников | При необходимости задание передаётся службе обработки через bs_servicedispatch. Результат меняет фактический состав дерева. [Передача задания сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L96-L163) [Обработка исходников в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) |
| bs_repserver · Секция репозиториев | Сервер получает и выдаёт данные сборки, принимает результаты. В секции с ним работают планировщики по архитектурам. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) |
| bs_sched · Граф зависимостей | Обрабатывает события, определяет готовность, создаёт задания и учитывает завершённые результаты. [Чтение событий каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L884) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) |
| bs_dispatch · Назначение работ | Рассматривает очередь, возможности исполнителей и ограничения. Отправляет XML выбранному узлу. [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) |
| bs_worker · Исполнение build | Получает исходники и зависимости, запускает сборку и передаёт результат серверу репозиториев. Подробный обмен показан на следующей карте сборки. [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [Получение двоичных зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1387-L1416) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) |
| bs_publish · Репозиторий выдачи | По событию готовит выдачу подходящих файлов и метаданных. Публичность определяется также установленными границами доступа. [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) |
| Клиент обновлений · Метаданные и файлы | Получает результат через сервер выдачи или зеркало. До публикации отдельные результаты могут быть доступны авторизованным клиентам API. [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) |
| Подпись пакетов · bs_signer | При необходимости работает по событию сервера репозиториев до учёта пакета. Вторая цепочка подписывает метаданные отдельно. [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [Результат подписи и событие](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L579-L594) |

### Один запрос проходит через разные службы

Представим, что разработчик меняет оформление экрана входа. Он отправляет новый файл и правку `.spec` через клиент `osc`. Сначала Rails проверяет его полномочия. Сервер исходников фиксирует версию. Планировщик решает, нужно ли пересобирать пакет, и выясняет, что потребуется для сборки. Диспетчер находит свободный рабочий узел. Исполнитель получает входные файлы и возвращает результат. После учёта изменений следующая сборка может включить новый пакет в образ KIWI. [Команды пакета и полномочия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L143-L231) [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130)

| Граница | Ответственность | Главный вопрос при расследовании |
|---|---|---|
| Web UI, API и клиент | Доступ, полномочия, описание проекта, запросы на изменение | Кто и что разрешил изменить |
| Сервер исходников | Исходное дерево, ревизии, преобразования, выдача конфигурации | Что реально получил сборщик |
| Сервер репозиториев и планировщики | Состояние по архитектурам, двоичные зависимости, постановка и учёт работ | Какие пакеты повлияли на результат |
| Рабочий узел | Подготовка среды и исполнение рецепта внешним инструментом `build` | Какие входы использовались и что вернул исполнитель |
| Подпись и публикация | Подписание выбранных объектов, построение метаданных и выдача | Какие байты стали доступны и кому |

### Где заканчивается сам OBS

Оригинальный проект содержит веб-приложение и API на Ruby on Rails в `src/api`, серверную часть на Perl в `src/backend`, схемы данных, средства развёртывания и тесты. Подкаталог `src/backend/build` связан с отдельным репозиторием сборочного инструмента. Установленный пакет `build` следует учитывать самостоятельно. Совпадение версии OBS не доказывает совпадение всех внешних инструментов. [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132)

`osc` работает как клиент. RPM, компиляторы и KIWI выполняют работу в сборочной среде. Служба хранения ключей, сервер раздачи и зеркала зависят от установки. Возможные внешние компоненты включают Jenkins или GitLab CI/CD для координации работ и инструменты SAST и SCA для анализа. Выбор этих программ не задан архитектурой OBS. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin) [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163)

### Как читать схемы

Каждая стрелка показывает указанную связь, например вызов, зависимость или переход состояния. Доминирующий путь на схеме не задаёт единую транзакцию. Фоновая работа продолжается после HTTP-ответа. Нажмите на узел, чтобы увидеть его роль, данные и ссылку на код. Для обсуждения на экране разверните карту. В текстовой версии рядом с каждой схемой есть таблица связей или пояснения к узлам.

Архитектура описана на уровне служб, хранилищ, внешних контрактов и путей принятия решений. [Каталог](#catalog) содержит все файлы `bs_*` верхнего уровня backend в этом теге, обработчики типов сборки и основные узлы Rails. Удобнее искать точку изменения по обязанности модуля, чем по языку реализации.

<a id="model"></a>

## Проект задаёт правила, пакет хранит рецепт

Рабочая координата сборки состоит из проекта, репозитория, архитектуры и пакета. Для воспроизведения к ней потребуются ревизия исходников, действующая конфигурация и точный набор зависимостей. Одно и то же имя пакета в двух проектах может описывать разные рецепты. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32)

### Что связывает проект

Оригинальный OBS. Это связи предметной модели. Одна строка в таблице состава поставки может относиться к нескольким объектам.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/model.mmd)

```mermaid
flowchart LR
  role["Пользователь<br/>Группа и роль"]
  prj["Project<br/>Пространство сборки"]
  pkg["Package<br/>Рецепт и версия"]
  flags["Флаги<br/>build и publish"]
  repo["Repository<br/>Цель и путь поиска"]
  arch["Архитектура<br/>RepositoryArchitecture"]
  target["ReleaseTarget<br/>Цель переноса"]
  pub["Published<br/>Статус репозитория"]
  ar["Built<br/>Статус архитектуры"]
  role -->|"права"| prj
  prj -->|"содержит"| pkg
  prj -->|"цели"| repo
  repo -->|"для CPU"| arch
  flags -->|"область"| repo
  repo -->|"отчёт"| pub
  arch -->|"отчёт"| ar
  repo -.->|"перенос"| target
  click role "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19"
  click prj "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55"
  click pkg "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73"
  click flags "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/flag.rb#L1-L46"
  click repo "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21"
  click arch "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15"
  click target "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/release_target.rb#L1-L5"
  click pub "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/published.rb#L15-L22"
  click ar "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/build/repository.rb#L8-L15"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Пользователь · Группа и роль | Отношения задают участие в проекте или отдельном пакете. При аудите учитывают также группу и административные возможности. [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) |
| Project · Пространство сборки | Проект связывает пакеты, права и цели сборки. Его метаданные могут менять состав входов. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) |
| Package · Рецепт и версия | Один пакет исходников может создавать несколько двоичных пакетов. Различайте имена исходных и бинарных объектов. [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) |
| Флаги · build и publish | Правила имеют область действия. Проверяют их эффективное значение для каждой цели и каждого пакета. [Область действия флагов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/flag.rb#L1-L46) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) |
| Repository · Цель и путь поиска | Порядок путей участвует в выборе поставщиков зависимостей. Ошибка в пути способна изменить весь продукт. [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) |
| Архитектура · RepositoryArchitecture | Для каждой архитектуры у репозитория может быть собственная запись результата и список обязательных проверок. [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) |
| ReleaseTarget · Цель переноса | Связывает исходный и целевой репозитории. Полномочия сопровождения проверяют отдельно. [Отношение ReleaseTarget](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/release_target.rb#L1-L5) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) |
| Published · Статус репозитория | Отчёт на опубликованный набор привязывается к идентификатору публикации. [buildid опубликованного репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/published.rb#L15-L22) |
| Built · Статус архитектуры | Отчёт на построенную цель использует buildid архитектуры. Он не заменяет контрольную сумму файла. [buildid результата архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/build/repository.rb#L8-L15) |

### Словарь объектов

| Объект | Что хранит или определяет | Что проверить при изменении |
|---|---|---|
| Project | Пространство пакетов, отношения с пользователями, флаги, репозитории и настройки проекта | Владельцев, правила доступа, целевые репозитории и наследование |
| Package | Исходники и метаданные единицы сборки. Из одного рецепта могут получиться основной пакет, библиотеки, языковые файлы и пакеты разработки | Список выходов, ревизию, содержание архива и патчи |
| Repository | Именованную цель сборки и упорядоченные пути поиска других репозиториев | Какому поставщику принадлежит фактически выбранный RPM |
| RepositoryArchitecture | Привязку репозитория к архитектуре, например x86_64 | Отчёт и идентификатор именно этой архитектуры |
| ReleaseTarget | Связь между исходным и целевым репозиторием для выпуска | Кто может изменить цель, с какой командой или событием связана передача |
| Relationship | Роль пользователя или группы в проекте либо пакете | Совокупные права через группы, явные роли и административные полномочия |
| BsRequest | Номер, набор действий с целями, состояния и история рассмотрения | Какую ревизию принимали и все ли цели проверены |
| Status::Report | Набор именованных проверок по одному объекту и идентификатору | Текущую версию, полноту имён, автора решения и связь с файлом |

Связи можно проверить в моделях Rails. Репозиторий в OBS обозначает цель сборки. Git-репозиторий разработчика и дерево файлов, доступное клиенту через HTTP, представляют разные объекты. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Отношение ReleaseTarget](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/release_target.rb#L1-L5) [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54)

### Что меняют файлы

| Файл или ресурс | Назначение | Риск для результата |
|---|---|---|
| `/source/P/_meta` | XML проекта. Репозитории, архитектуры, пути, роли и флаги | Новый путь способен изменить происхождение зависимостей |
| `/source/P/_config` | Конфигурация сборки проекта, известная как prjconf. Макросы, выбор поставщиков и правила дополнения зависимостей | Та же спецификация может дать другой набор входов |
| `/source/P/K/_meta` | Метаданные пакета, флаги и ответственные | Исключение на уровне пакета может изменить результат общего правила |
| `.spec`, архивы, патчи | Состав, подготовка, компиляция, тесты и установка файлов для RPM | Команды рецепта выполняются в сборочной среде |
| `_link`, `_service` | Связь с другим набором исходников и их подготовка | Итоговое дерево может отличаться от файлов, присланных разработчиком |
| `_aggregate`, `_multibuild` | Повторное использование готовых файлов или варианты сборки | Нужны происхождение копий и проверка каждого варианта |
| `.kiwi`, `config.sh` и наложение файлов образа | Описание ОС, набор программ, настройки и дополнительные файлы | Часть данных образа может не принадлежать ни одному RPM |

Здесь и далее P означает проект, K пакет, R репозиторий, A архитектуру. Конкретный URL зависит от имени объекта и кодирования пути. [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Чтение и запись проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L15-L45) [OBS User Guide · Concepts](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-concepts) [Варианты одного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Multibuild.pm#L81-L123) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130)

### Четыре переключателя с разными последствиями

1. **build** задаёт, собирать ли объект для цели. Состояние `disabled` не означает удаление прежней выдачи.
2. **useforbuild** участвует в отборе результатов в набор, из которого собираются другие пакеты. Ошибка здесь может повлиять на следующие сборки ещё до выпуска.
3. **publish** управляет отбором файлов для составления репозитория. При отключении для пакета код может сохранить прежние файлы.
4. **access** ограничивает видимость проекта. Отдельно проверяют доступ к исходникам, двоичным файлам, журналам и зеркалам. Для приватного проекта политика должна охватывать все точки чтения.

Флаг может иметь область действия по объекту, репозиторию и архитектуре. Учитывайте поддерживаемую область каждого конкретного флага. В обзоре изменения сравнивайте эффективные значения до и после. [Область действия флагов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/flag.rb#L1-L46) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

**Практический пример.** Появился новый пакет `libfoo` в первом репозитории пути. В Git приложения ничего не меняли. Если разрешение зависимостей выберет новую библиотеку, прежняя проверка состава уже не описывает собираемую ОС. Сравнить нужно фактически выбранные зависимости и хеши, даже если коммит приложения прежний.

<a id="api"></a>

## Где принимают команды и хранят состояние

При работе через штатный API первым запрос получает приложение Rails. В нём сосредоточены учётные записи, роли, согласования и операции с проектами. Веб-интерфейс использует модели этого приложения. Для обращений к серверной части у Rails есть HTTP-клиент. В базовой схеме точкой входа в backend служит `bs_srcserver`. Он обслуживает исходники сам и перенаправляет запросы о сборке соответствующему серверу репозиториев. [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76)

### Состояние и фоновые процессы

Оригинальный OBS. SQL, операции с исходниками и сборочные каталоги требуют согласования. Связи на схеме не образуют одну транзакцию.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/api.mmd)

```mermaid
flowchart LR
  user["osc или Web UI<br/>Запрос операции"]
  rails["Rails<br/>Контроллер и политика"]
  db["SQL<br/>Модели и события"]
  files["Исходные файлы<br/>sources и trees"]
  src["Сервер исходников<br/>HTTP и XML"]
  clock["Clockwork<br/>Получение событий"]
  jobs["Состояние секции<br/>jobs, events, build"]
  rep["Сервер репозитория<br/>Состояние результатов"]
  bg["Delayed Job<br/>Фоновые работы Rails"]
  user -->|"HTTPS"| rails
  rails -->|"запись"| db
  rails -->|"HTTP"| src
  src -->|"ревизии"| files
  src -->|"прокси"| rep
  rep -->|"состояние"| jobs
  clock -->|"опрос"| src
  clock -->|"события"| db
  clock -->|"задачи"| bg
  click rails "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51"
  click db "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55"
  click files "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L31-L43"
  click src "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45"
  click clock "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38"
  click jobs "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318"
  click rep "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158"
  click bg "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23"
```

| Элемент | Назначение и опора в коде |
|---|---|
| osc или Web UI · Запрос операции | Работает с понятиями проекта, пакета, исходной ревизии и запроса на изменение. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) |
| Rails · Контроллер и политика | Проверяет право выполнить команду, валидирует параметры и при необходимости обращается к backend. [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) |
| SQL · Модели и события | Хранит сведения приложения, которые нельзя восстановить из одного каталога RPM. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) |
| Исходные файлы · sources и trees | Сервер исходников поддерживает деревья и конфигурации. Размещение зависит от настроек backend. [Расположение исходников и деревьев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L31-L43) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) |
| Сервер исходников · HTTP и XML | Принимает внутренние обращения приложения. Запросы к данным сборки могут уйти дальше на сервер репозиториев. [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) |
| Clockwork · Получение событий | Периодически получает уведомления backend. Позиция чтения сохраняется. Повторы и запоздалые события учитывает интегратор. [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) |
| Состояние секции · jobs, events, build | Общее рабочее пространство процессов. У заданий есть файлы состояния и события, привязанные к архитектуре. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) |
| Сервер репозитория · Состояние результатов | Ведёт работу с двоичными данными и состояниями. Не следует открывать его внутренний интерфейс пользователям. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) |
| Delayed Job · Фоновые работы Rails | Отправка уведомлений, приёмка staging и другие задачи имеют отдельный жизненный цикл. Принятая в очередь работа ещё может завершиться ошибкой. [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) |

### Четыре канала связи

| Канал | Что по нему проходит | Какие ошибки нужно различать |
|---|---|---|
| Пользователь или `osc` и Rails | HTTPS, API с XML, содержимое файлов, Web UI | Аутентификация, авторизация, ошибка параметров, неизвестный объект |
| Rails и backend | Внутренние HTTP-запросы к серверу исходников, маршрутизация к секциям | Метаданные есть в SQL, но недоступен backend или не найдена соответствующая ревизия |
| Планировщик, диспетчер и исполнитель | Файловые задания и события внутри секции. Обмен по HTTP, XML и архивами cpio между службами | Ожидание зависимостей, отсутствие исполнителя, устаревший результат |
| Backend и потребители событий | Уведомления, опрос с сохранением позиции, фоновые задания Rails | Дублирование, задержка или потеря сообщения, требующая сверки с текущим состоянием |

Внутренние вызовы worker и repserver не следует выставлять как пользовательский API. Они предполагают доверие между компонентами установки. Доступ извне должен проходить через контролируемую границу. [Адреса серверов и доступ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L34-L66) [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) [Отправка результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3981) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Где искать данные

| Хранилище | Рабочие данные | Последствие потери |
|---|---|---|
| SQL Rails | Пользователи, роли, проекты и пакеты в модели приложения, запросы, рецензии, отчёты, фоновые задачи | Не восстановить полномочия и историю только из готовых RPM |
| `projects`, `sources` и сопутствующие индексы | Конфигурации и версии исходников в backend | Становится трудно восстановить дерево, по которому шла сборка |
| `jobs`, `events`, `workers` | Обмен работами по архитектурам, события и состояния исполнителей | Нужна сверка незавершённых работ с планировщиком |
| `build/P/R/A` | Результаты пакетов, служебные данные, журнал, `:full` и `:repo` | Внешний каталог раздачи не содержит всего, что понадобится для пересборки |
| `repos` и зеркала | Сформированные деревья для потребителей | Нужно проверить фактическую доступность старого и нового набора |
| Ключи и политика подписи | Отдельная цепочка доверия к подписям | Восстановление файлов не возвращает доверие к ним |

Имена каталогов даны относительно корня данных backend. Типовой пример корня данных приведён в руководстве администратора, `/srv/obs`. Состав и размещение зависят от конфигурации. В модели Rails и в метаданных backend есть общие сведения о проектах и пакетах. При восстановлении нужно сверять обе стороны. [OBS Admin Guide · Filesystem](https://openbuildservice.org/help/manuals/obs-admin-guide/obs-cha-overview-filesystem) [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) [Расположение исходников и деревьев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L31-L43) [Чтение и запись проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L15-L45) [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) [Хранение файлов исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326)

### Асинхронность и интеграции

`Clockwork` регистрирует периодические работы, а очередь `Delayed::Job` исполняет фоновые задачи Rails. В частности, `UpdateNotificationEvents` получает очередную порцию уведомлений, создаёт события приложения и запоминает позицию `lastnotification_nr`. Это отдельная механика от служебных событий планировщика на диске. Поиск и кэш ускоряют доступ к представлениям. В расписании есть обновление кэша статусов и переиндексация Sphinx. [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin)

Внешний обработчик может использовать механизм уведомлений или опрос API. Токены для запуска пересборки, обработки исходников и выпуска представляют иной класс полномочий. **Уведомление говорит, что стоит перечитать объект.** Решение следует принимать по повторно полученной ревизии и проверенным файлам. Повтор события с теми же данными не должен порождать вторую публикацию. [Интерфейс уведомлений](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Notify.pm#L33-L46) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66) [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

<a id="sources"></a>

## От коммита до файлов на сборочном узле

У Git и OBS разные истории. Коммит фиксирует дерево разработчика, а сервер исходников OBS ведёт версии пакета. Для связи нужно сохранить идентификаторы обеих сторон и опись файлов. Префикс коммита в названии проекта помогает найти проект, но не гарантирует неизменность его содержимого. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Изменение пакета и запуск сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L680-L740) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356)

### Как меняется исходное дерево

Оригинальный OBS. Один из возможных путей. Переход к заданию показан сокращённо. Сначала результат сервиса возвращается на сервер исходников, затем планировщик оценивает обновлённое дерево.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/sources.mmd)

```mermaid
flowchart LR
  input["Рецепт и архив<br/>Файлы пакета"]
  commit["Фиксация<br/>Сервер исходников"]
  rev["Дерево версии<br/>Файлы и srcmd5"]
  link["Раскрытие _link<br/>Основа и патч"]
  service["Режим _service<br/>Сервис или команда"]
  output["Подготовка<br/>bs_service"]
  job["Описание задания<br/>Исходная версия"]
  worker["Рабочий узел<br/>Проверка verifymd5"]
  prep["Подготовленный код<br/>Распаковка и патчи"]
  input -->|"фиксация"| commit
  commit -->|"запись"| rev
  rev -.->|"если задано"| link
  link -.->|"подготовка"| service
  service -.->|"сервер"| output
  output -->|"через ревизию"| job
  job -->|"назначение"| worker
  worker -->|"рецепт"| prep
  click input "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846"
  click commit "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097"
  click rev "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356"
  click link "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241"
  click service "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221"
  click output "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174"
  click job "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318"
  click worker "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037"
  click prep "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Рецепт и архив · Файлы пакета | Имена, контрольные суммы и содержание изменений принимаются через штатный API. [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) |
| Фиксация · Сервер исходников | Запись изменений связывает ревизию со списком файлов. Сведения о Git ведутся отдельно. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) |
| Дерево версии · Файлы и srcmd5 | Идентификатор помогает серверу выбрать конкретную версию. Для доказательств релиза дополнительно считают SHA-256 по фактическим входам. [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) |
| Раскрытие _link · Основа и патч | Ссылка может добавлять и изменять файлы относительно другого пакета. Нужно учитывать ревизию цели ссылки. [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) |
| Режим _service · Сервис или команда | Момент исполнения зависит от выбранного режима. Любые внешние входы подлежат фиксации. [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services) |
| Подготовка · bs_service | В серверном варианте после выполнения преобразований сервер исходников учитывает результат через addrev_service. Сам сервис не назначает сборочное задание. [Обработка исходников в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) [Возврат сервиса и фиксация результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L99-L155) |
| Описание задания · Исходная версия | Сведения о выбранном варианте и зависимостях используются при выдаче задания исполнителю. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) |
| Рабочий узел · Проверка verifymd5 | Узел сверяет отсортированный список файлов с данными задания. Это проверка согласованности, не цифровая подпись. [Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037) |
| Подготовленный код · Распаковка и патчи | Анализатору может понадобиться дерево после распаковки, генерации или применения изменений в рецепте. [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |

### Что фактически происходит

1. Передача. Клиент через Rails отправляет файлы или список файлов на фиксацию. API определяет пользователя и проверяет право операции. Для согласованных изменений возможен маршрут через запрос на принятие исходников. [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Права на исходные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L318-L367) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323)
2. Версия. `bs_srcserver` и библиотека `BSSrcrep` сохраняют файлы с контрольными суммами и описание дерева. Повторно используемые файлы могут разделять хранилище. Старые исходные данные могут обрабатываться `bs_deltastore`. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Хранение файлов исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) [Сжатие исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_deltastore#L49-L77)
3. Раскрытие. `_link` связывает пакет с другим пакетом. При раскрытии используются базовая версия и изменения. Если ссылка не закреплена, новая версия базы может изменить результат. [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241)
4. Сервисы. Когда режим требует серверного запуска, `bs_servicedispatch` передаёт задание службе `bs_service`. Она получает архив cpio, подготавливает рабочий каталог и исполняет заданные преобразования. В серверном варианте результат возвращается к серверу исходников. Метод `addrev_service` либо фиксирует новую версию пакета в старом режиме, либо связывает результат с версией через отдельные метаданные сервиса. При ошибке сохраняется сообщение об отказе. Существуют также режимы ручного, локального и сборочного выполнения. Не каждый сервис завершает работу до создания задания. [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) [Передача задания сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L96-L163) [Обработка исходников в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) [Возврат сервиса и фиксация результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L99-L155) [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services)
5. Планирование. При изменении проекта или пакета планировщик получает событие, перечитывает данные и рассматривает затронутые цели. Один исходный пакет может дать несколько вариантов `_multibuild`. [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) [Варианты одного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Multibuild.pm#L81-L123)
6. Получение. В `getsources` рабочий узел запрашивает версию по `srcmd5`, строит отсортированный список контрольных сумм и имён и сравнивает его MD5 с `verifymd5` из задания. При расхождении обработка прерывается. Для KIWI есть и дополнительные исходные зависимости. [Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037)

### Два разных объекта SAST

**До приёмки** проверяются изменение и полное дерево, на которое оно претендует. **Перед доверенной сборкой** сохраняется контрольная опись фактических исходников с учётом `_link`, сервисов, патчей и генерации. Для изменений во время `%prep` или компиляции нужен дополнительный анализ подготовленного дерева в изолированной среде. Заранее полученный отчёт по Git не распространяется автоматически на появившиеся файлы.

Например, поправили только версию архива в `.spec`. Проверка текста рецепта может пройти успешно. Пока не установлен хеш нового архива, не применены патчи и не проверено подготовленное дерево, для кода из этого архива нет достаточного заключения. Для каждого этапа следует сохранить вход, инструмент, настройки и долю реально проверенных файлов. [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

### Откуда ещё могут прийти данные

| Механизм | Что выходит за границы одного пакета | Как проверить локальность |
|---|---|---|
| Путь `path` и удалённый проект | Правила и двоичные зависимости из другого источника | Раскрыть все пути до конца, включая косвенные ссылки |
| Download on Demand | Недостающий объект может быть получен по запросу | Сверить настройки и наличие файлов в локальном хранилище до запуска |
| `_service` | Загрузка исходников или выполнение преобразования | Зафиксировать режим, версию сервиса и все входы, проверить отсутствие внешних обращений |
| `_aggregate` | В цель попадает уже собранный файл | Потребовать происхождение и хеш файла даже при отсутствии локальной компиляции |
| Рецепт и генераторы | Дополнительные языковые зависимости и код, полученный в процессе работы | Изолировать сеть, предоставить локальные входы и записать попытки выхода за пределы стенда |

Код этих механизмов присутствует в исходной версии OBS. Наличие модуля в поставке ещё не говорит, что он активен в данном проекте. [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Удалённые проекты и конфигурация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L139-L196) [Проверка данных внешнего источника](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L103-L138) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services)

<a id="build"></a>

## Кто решает, что и где собирать

Планировщик отвечает на вопрос «можно ли уже начать эту сборку». Диспетчер выясняет, где есть подходящая свободная машина. Рабочий узел исполняет рецепт. Это объясняет, почему добавление исполнителей не помогает при неразрешимой зависимости. [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132)

### Работа планировщика и исполнителя

Оригинальный OBS. Две точки входа. Планировщик создаёт обычное задание. При переносе готового результата независимая последовательность начинается с copybuild и завершается учётом копии в целевом проекте.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/build.mmd)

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

<a id="delivery"></a>

## Как пакет попадает к потребителю

После сборки расходятся два пути. Один готовит зависимости для будущих заданий. Другой готовит дерево файлов для выдачи клиентам. У каждого собственный отбор. Это центральное различие для защиты цепочки поставки. [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326)

### Два назначения готового пакета

Оригинальный OBS. Клиент сборки и клиент обновления используют разные наборы. Стрелки показывают, откуда может прийти один и тот же файл.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/delivery.mmd)

```mermaid
flowchart LR
  pkg["Результат сборки<br/>Пакет учтён"]
  full["Набор :full<br/>Вход для сборок"]
  next["Следующая сборка<br/>Пакет или образ"]
  repo["Набор :repo<br/>Файлы для выдачи"]
  publisher["bs_publish<br/>Сведение архитектур"]
  mirror["Репозиторий<br/>Сервер или зеркало"]
  direct["Прямое чтение<br/>API результата"]
  client["Получатель<br/>Загрузка файла"]
  pkg -->|"useforbuild"| full
  full -->|"зависимость"| next
  pkg -->|"publish"| repo
  repo -->|"событие"| publisher
  publisher -->|"выдача"| mirror
  mirror -->|"загрузка"| client
  pkg -.->|"GET /build"| direct
  direct -.->|"иное право"| client
  click pkg "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525"
  click full "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199"
  click next "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168"
  click repo "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149"
  click publisher "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786"
  click mirror "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498"
  click direct "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Результат сборки · Пакет учтён | Хранятся результат, статус и файлы конкретного пакета. В обычной ветви предварительная обработка подписи уже завершена либо не требовалась. [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) |
| Набор :full · Вход для сборок | Текущая цель использует внутренний набор зависимостей согласно настройкам. Учитывается useforbuild. [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) |
| Следующая сборка · Пакет или образ | Библиотека может повлиять на другие результаты даже без открытия внешней раздачи. [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) |
| Набор :repo · Файлы для выдачи | Планировщик учитывает флаги, блокировки и возможное сохранение ранее выпущенных файлов. [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) |
| bs_publish · Сведение архитектур | Формируются данные внешнего репозитория. Подпись метаданных RPM имеет собственную ветвь. [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) [Параметры создания метаданных RPM](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L586-L655) |
| Репозиторий · Сервер или зеркало | После синхронизации на зеркале могут появиться новые версии. Время их появления зависит от настройки распространения. [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) |
| Прямое чтение · API результата | Авторизованный пользователь может получать файл через другой интерфейс. У него могут быть иные права, чем у клиента зеркала. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) |
| Получатель · Загрузка файла | Получатель может загрузить файлы репозитория или, при наличии прав, результат сборки через API. Проверка по утверждённой описи описана в проекте выпуска. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |

### Три места, где может лежать один RPM

| Где | Для кого | Какой вопрос задать |
|---|---|---|
| Результат в `build/P/R/A/K` | Разработчик или инженер с доступом к API | Кто может получить файл, даже когда публикация выключена |
| `:full` в сборочной цели | Другие сборки, выбирающие зависимости | Разрешено ли доверенному проекту использовать этот пакет как вход |
| `:repo` и далее `repos` | Публикатор, сервер раздачи, зеркала и клиенты | Что попало в итоговый набор, кто видит старую и новую версию |

`:full` и `:repo` имеют разное назначение. При конфигурации `useforbuild` и `publish` с разными значениями наличие файла в одном месте не влечёт его наличия в другом. Проверка только веб-каталога не обнаружит влияние недоверенной библиотеки на следующие сборки. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326)

### Подпись пакета и подпись репозитория

Первый путь обслуживает `bs_signer` для файлов, отобранных сервером репозиториев при включённой подписи. Инструмент `sign` настраивается отдельно. Второй путь относится к метаданным RPM-MD. `bs_publish` может непосредственно вызвать программу подписи для `repodata/repomd.xml`. Такая схема объясняет, почему проверять нужно несколько объектов. [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [Вызов инструмента подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L373-L407) [События built и uploadbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L568-L594) [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163) [Параметры создания метаданных RPM](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L586-L655) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751)

Подпись контрольной суммы ISO удостоверяет подписанное сообщение относительно принятого ключа. Чтобы связать её с загрузкой, нужно вычислить хеш скачанного файла и сопоставить с сообщением. Результат ничего не говорит о полноте SCA или о безопасности исходного кода. Аналогично, сторонний файл SBOM нужно явно включать в подписанное описание поставки. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

### Как работает публикатор

1. Планировщик вычисляет эффективные флаги, учитывает блокировки и подготовленный состав. Для отключённого пакета в набор могут попасть ранее сохранённые результаты. Изменение `publish` само по себе не отзывает уже выданные файлы. [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204)
2. При необходимости записывает событие `publish`. `bs_publish` собирает сведения архитектур, строит внешнее представление и метаданные. Конкретный формат и способы синхронизации определяются установкой. [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498)
3. При чтении состояния `bs_repserver` учитывает признак окончания работы планировщика, очередь публикации, признак выполнения и маркер отключения. Поэтому возможны `finished`, `publishing`, `unpublished` и `published`. Это вычисленное состояние. Для доказательства доступности нужен запрос к фактической точке раздачи с проверкой хеша. [Как определяется состояние публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825)

### Где меняются байты

Обычное принятие `submit` копирует исходники. В целевом проекте может начаться другая сборка. Операция `release` в рассматриваемом пути может перенести и источники, и готовые файлы. При запросе копии Rails указывает `resign`. Репозиторный сервер учитывает настройку подписи, параметр переподписи и необходимость подписать отобранные файлы. Копии проходят обработку события `uploadbuild`. [Принятие submit и копирование исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89) [Выпуск пакета в указанную цель](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L997-L1045) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) [Условная подпись копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2566-L2583) [Приём готовой копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L65)

**Контроль.** Если файл изменился при пересборке или подписи, у него новый SHA-256. В безопасном пилоте окончательную подпись делают в закрытой зоне до окончательного анализа. Любое дальнейшее изменение запускает повторную проверку затронутых материалов. Публиковать нужно тот состав, который вошёл в итоговое решение.

<a id="status"></a>

## Что штатно умеют проверки OBS

У OBS есть механизм рассмотрения изменений и отдельный API отчётов. Для автоматической приёмки набора запросов можно использовать staging. Это специально организованный проект, где изменения рассматриваются совместно. Произвольный проект с названием `Staging` сам по себе такого поведения не приобретает. [OBS User Guide · Requests and reviews](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-request-and-review-system) [Маршрут приёмки staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L795) [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57)

### Кто принимает набор изменений

Оригинальный OBS. Слева сервис передаёт проверку. Справа проект читает отчёты и вычисляет состояние. Отдельная команда запускает приёмку.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/staging.mmd)

```mermaid
flowchart TB
  post["Маршруты Rails<br/>POST отчёта"]
  save["ChecksController<br/>Запись статуса"]
  role["ReportPolicy<br/>Право изменения"]
  store["Status::Report<br/>Именованные проверки"]
  project["Project<br/>Сборка и архитектура"]
  state["StagingProject<br/>Расчёт состояния"]
  accept["Приёмка staging<br/>POST accept"]
  job["Фоновая задача<br/>Очередь staging"]
  requests["BsRequest<br/>Приёмка запросов"]
  post -->|"вызов"| save
  save -->|"авторизация"| role
  save -->|"запись при допуске"| store
  project -->|"запрос по build_id"| store
  project -->|"проверки"| state
  state -->|"overall_state"| accept
  accept -.->|"только acceptable"| job
  job -->|"приёмка"| requests
  click post "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L872-L894"
  click save "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/concerns/set_checkable.rb#L12-L34"
  click role "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L6-L13"
  click store "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L11-L37"
  click project "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570"
  click state "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183"
  click accept "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L791"
  click job "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L22"
  click requests "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L606"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Маршруты Rails · POST отчёта | Маршруты Rails принимают POST отчётов для built, published и requests. На схеме подробно показана ветвь репозиториев и архитектур. [routes.rb · 872–894](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L872-L894) |
| ChecksController · Запись статуса | Получателем служит submit request, репозиторий или репозиторий с архитектурой. Для двух последних отчёт выбирается по UUID. Повторный результат с тем же именем обновляет запись. [set_checkable.rb · 12–34](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/concerns/set_checkable.rb#L12-L34) [checks_controller.rb · 11–27](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L27) [checks_controller.rb · 39–49](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L39-L49) |
| ReportPolicy · Право изменения | Для update? используется create?. Нужен пользователь с can_modify? для каждого проекта, к которому относится отчёт. [report_policy.rb · 6–13](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L6-L13) [report.rb · 40–50](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L40-L50) |
| Status::Report · Именованные проверки | Состояния pending, error, failure и success. Недостающие имена вычисляются отдельно. [report.rb · 11–37](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L11-L37) [check.rb · 9–30](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/check.rb#L9-L30) |
| Project · Сборка и архитектура | В расчёт входят объекты с непустыми required_checks. OBS выбирает отчёты по набору build_id. Для отсутствующего отчёта создаёт объект, чтобы найти недостающие имена. [Проверки внутри выбранных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) |
| StagingProject · Расчёт состояния | Сначала проверяются accepting, empty и unacceptable. Затем незавершённая или отключённая сборка даёт building, поломка даёт failed. Пропущенная проверка или pending дают testing, error или failure дают failed. Затем учитываются review и acceptable. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [staging_project.rb · 109–111](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L109-L111) |
| Приёмка staging · POST accept | Отдельное действие пользователя с правом update?. Контроллер ставит задачу в очередь только при acceptable. В остальных состояниях запрос отклоняется. [routes.rb · 785–791](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L791) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) |
| Фоновая задача · Очередь staging | Задача продолжает работу при accepting или acceptable. Она обрабатывает запросы и убирает принятые пакеты из staging. Процедура меняет запросы на исходники. [staging_project_accept_job.rb · 1–22](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L22) |
| BsRequest · Приёмка запросов | Задача подтверждает рецензию своего staging, если она есть, затем запрашивает accepted без force. Оставшийся review может помешать приёмке. Успешный HTTP-ответ на постановку в очередь требует последующей проверки каждого запроса. [bs_request.rb · 579–606](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L606) [bs_request_permission_check.rb · 299–322](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L299-L322) |

### Обычный запрос на изменение

`BsRequest` объединяет действия и цели. Запрос может ожидать рецензий в состоянии `review`. После согласования он становится доступным для решения в `new`. Принятие переводит его в `accepted`. Встречаются также отказ `declined`, отзыв `revoked` и замена `superseded`. Принимающая сторона проверяет полномочия по действиям и целям. В коде предусмотрено исключение `force` для прохождения незакрытого review. Это не отменяет остальных проверок полномочий. Для защищённого потока такой вариант требует отдельного ограничения. [Команды запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/request_controller.rb#L83-L103) [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [Проверка прав в целях](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L342-L402)

**Предмет решения.** При принятии действия `submit` копия версии исходников переходит в цель. Сам факт приёмки не доказывает тождество двоичных файлов из staging с файлом, который получит пользователь. [Принятие submit и копирование исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89)

### Три адресата отчётов

| Объект | Где задают обязательные имена | Адрес для GET и POST |
|---|---|---|
| Submit request N | `/status_reports/projects/P/required_checks` | `/status_reports/requests/N/reports` |
| Сборка репозитория для архитектуры | `/status_reports/built_repositories/P/R/A/required_checks` | `/status_reports/built/P/R/A/reports/B` |
| Опубликованный репозиторий | `/status_reports/repositories/P/R/required_checks` | `/status_reports/published/P/R/reports/U` |

Для `required_checks` заданы маршруты GET, POST и DELETE. Перед автоматизацией удаления по имени нужен тест на копии. В маршруте фигурирует `name`, а предварительный поиск в контроллере обращается к `params[:id]`. Это вопрос для проверки на выбранной версии. Для запроса используются требования его целевых проектов. Контроллер выбирает запрос с действием submit. В этой версии для записи отчёта действует **POST**. Комментарии с PUT в файле контроллера расходятся с фактическими маршрутами Rails. [Маршруты status_reports](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L849-L894) [Комментарий и обработка update](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L8-L26) [Выбор получателя отчёта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/concerns/set_checkable.rb#L12-L43) [Настройка обязательных имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L17-L44) [Объекты и имена обязательных проверок](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L56-L87) [Чтение отчёта и недостающих имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/reports_controller.rb#L1-L21) [Поиск перед удалением и чтение имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L89-L108) [Предварительный поиск при удалении имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L6-L16) [Массив required_checks](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/checkable.rb#L1-L8) [Требования к запросу по целевым проектам](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L1120-L1122)

Значение B получают как `buildid` из `GET /build/P/R/A?view=status`. Для U используют `GET /published/P/R?view=status`. Модели обращаются к разным методам backend с кэшированием. В адресах отчётов место этих значений называется `report_uuid`. Не подставляйте туда номер Jenkins, `jobid` исполнителя или SHA-256 файла. [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) [buildid результата архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/build/repository.rb#L8-L15) [Идентификатор опубликованного набора](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L256-L259) [buildid опубликованного репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/published.rb#L15-L22)

**Иллюстрация формата.** Добавляемое имя и результат являются двумя разными XML-документами. Адрес зарезервирован для примера. Никаких запросов из этой страницы не выполняется.

```xml
<required_check><name>sast</name></required_check>
```

```xml
<check>
  <name>sast</name>
  <state>success</state>
  <url>https://ci.example.invalid/reports/841</url>
  <short_description>Source tree verified</short_description>
</check>
```

У статуса четыре значения. `pending` означает ожидание, `error` ошибку процедуры, `failure` отрицательный итог проверки и `success` успех. Отсутствие результата учитывается отдельно. Повторный отчёт с тем же именем в той же записи меняет существующую проверку. Хранить неизменяемую историю выводов и подписей следует отдельно. [Пример XML отчёта из теста](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/controllers/status/checks_controller_spec.rb#L15-L26) [Пример XML обязательной проверки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/fixtures/files/required_check.xml#L1-L3) [Состояния проверок](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/check.rb#L10-L41) [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54)

### Как принимается решение в staging

| Очерёдность | Условие | Состояние |
|---|---|---|
| 1 | Уже есть задача приёмки. Иначе нет запросов. Иначе есть неучтённые или устаревшие запросы | Соответственно `accepting`, `empty` или `unacceptable` |
| 2 | Репозитории ещё строятся, изменились или для цели отключена сборка | `building` |
| 3 | Зафиксированы ошибки пакетов, включая неразрешимые зависимости после окончания работы | `failed` |
| 4 | Не хватает обязательных имён либо есть ожидающие проверки | `testing` |
| 5 | Найден `error` или `failure` | `failed` |
| 6 | Остались требуемые рецензии | `review` |
| 7 | Предыдущие условия не сработали | `acceptable` |

Порядок существенен. Например, `pending` может временно скрыть уже полученный отказ в общем состоянии. При оценке завершённости сборки код допускает `published` и `unpublished` без признака `dirty`. Отключение публикации и отключение самой сборки дают разные последствия. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Какие репозитории ещё строятся](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L185-L206) [Ожидание рецензий и overall_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L79-L111) [Ожидания штатных тестов staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/models/project/staging_project_spec.rb#L107-L148)

### Почему одновременно видны ожидание и отказ

В примере есть хотя бы один запрос в staging. Отчёт по одной цели уже вернул отказ, а другая обязательная проверка ещё идёт. Общее состояние равно `testing`. Уберите признак «проверка в работе», сохранив отказ. Теперь состояние меняется на `failed`. Это следствие порядка условий в методе `build_or_check_state`. Проверяющему нужны отдельные отчёты даже во время ожидания. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613)

Варианты для сверки с реализацией.

| Условия модели | Штатное состояние |
|---|---|
| Остались и отказ, и ожидающая проверка | testing |
| Остался только отказ | failed |
| Идёт приёмка, не хватает проверки | accepting |
| Сборка идёт, у пакета уже есть ошибка | building |
| Проверки пройдены, рецензий не хватает | review |
| Все препятствия сняты, запрос присутствует | acceptable |


**Границы опыта.** В изолированной проверке два исходных метода `state` и `build_or_check_state` версии 2.10.34 выполнены в JRuby на всех 2 048 комбинациях 11 логических признаков. Ответы запросов к базе и признаки коллекций заменены тестовыми значениями, включая сочетания, которые могут не встречаться в обычной установке. Интерактивный пример показывает результаты этих вызовов. Он не проверяет работу самой базы, кэширование и права доступа к API. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Ожидание рецензий и overall_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L79-L111)

### Ограничение, критичное для интеграции

`Project#combined_status_reports` берёт репозитории и их архитектуры, для которых настроены обязательные имена. В этот расчёт не входит автоматически каждая проверка самого submit request. Отбор использует множество `build_id` по объектам соответствующего вида. Внутри выбранных отчётов анализируются все проверки, поэтому дополнительный `pending` или `failure` тоже может повлиять на результат. Для интеграции с несколькими целями нужно проверять соответствие каждой пары «объект и текущий идентификатор» и не доверять одному общему цвету. [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Проверки внутри выбранных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54)

`POST /staging/W/staging_projects/S/accept` для рабочего процесса W и проекта S проверяет право изменения и `acceptable`. При недопустимом состоянии возвращается HTTP 400. При успехе ставится фоновая задача. Она продолжает при `accepting` или `acceptable` и обрабатывает запросы без передачи `force`. Успешная постановка в очередь не гарантирует завершения всех действий. Проверяйте состояния отдельных запросов и результирующую ревизию. [Маршрут приёмки staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L795) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323)

**У кого есть право записать результат.** `Status::ReportPolicy` проверяет `can_modify?` для всех затронутых проектов. Нельзя считать это узким правом только на одно имя проверки. В пилоте отчёты пишет доверенный посредник в специально выделенный проект. Выдавать анализатору доступ на изменение проекта выпуска ради цветного индикатора не следует. [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

<a id="topology"></a>

## Как разнести OBS по серверам

Минимальная логическая схема допускает размещение основных ролей на одном узле. При увеличении нагрузки сервер исходников остаётся общей логической точкой доступа. Нагрузка репозиториев делится между секциями. У каждой секции собственные данные сборки и планировщики по поддерживаемым архитектурам. Рабочие узлы можно наращивать отдельно. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture)

### Логическое разделение по секциям

Оригинальный OBS. Показан пример с двумя секциями. Привязка рабочего узла здесь условная. Реальное назначение зависит от диспетчера и доступного пула.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/topology.mmd)

```mermaid
flowchart LR
  source["Сервер исходников<br/>Маршрутизация"]
  one["Секция A<br/>bs_repserver"]
  two["Секция B<br/>bs_repserver"]
  local["Планировщики A<br/>Состояние секции A"]
  other["Планировщики B<br/>Состояние секции B"]
  work["Распределение<br/>Очереди и ресурсы"]
  x86["Рабочий узел<br/>Пример x86_64"]
  pool["Доступный пул<br/>Возможности узлов"]
  arm["Рабочий узел<br/>Пример aarch64"]
  source -->|"проекты A"| one
  source -->|"проекты B"| two
  one -->|"данные A"| local
  two -->|"данные B"| other
  local -->|"задания"| work
  other -->|"задания"| work
  work -->|"подбор"| pool
  pool -.->|"работа"| x86
  pool -.->|"работа"| arm
  click source "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32"
  click one "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76"
  click two "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76"
  click local "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32"
  click other "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32"
  click work "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359"
  click x86 "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302"
  click pool "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1626-L1673"
  click arm "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Сервер исходников · Маршрутизация | Единая логическая точка для API. Размещение и отказоустойчивость проектируются отдельно. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) |
| Секция A · bs_repserver | Секция хранит состояние своих проектов и обслуживает запросы к их репозиториям. [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) |
| Секция B · bs_repserver | Другая секция отделяет хранение и расчёты другого набора проектов. Совместное использование входов учитывают при переносе. [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) |
| Планировщики A · Состояние секции A | Один процесс планировщика на поддерживаемую архитектуру в данной секции. Обмен с сервером через общее состояние. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) |
| Планировщики B · Состояние секции B | Состав архитектур может отличаться. Нельзя разносить рабочие файлы на несогласованные копии. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) |
| Распределение · Очереди и ресурсы | Логическая роль диспетчеризации. Реальная конфигурация служб и назначения определяется установленными секциями. [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) |
| Рабочий узел · Пример x86_64 | Получает задание для поддерживаемой цели при наличии ресурсов. [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) |
| Доступный пул · Возможности узлов | Сопоставляются архитектуры, ограничения и свободные исполнители. [Регистрация и состояние worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1626-L1673) |
| Рабочий узел · Пример aarch64 | Вторая архитектура показана как вариант развёртывания. Для неё требуется соответствующая проверка выходов. [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) |

### Почему нельзя произвольно разделить службы

`bs_sched`, `bs_repserver` и обслуживающие их процессы работают с общими файлами заданий, состояниями, блокировками и событиями. Например, `bs_sched` открывает именованный канал `.ping`, а запись нового задания делается через XML-файл в каталоге архитектуры. Базовое описание backend прямо предусматривает совместную работу сервера репозиториев и его планировщиков на одной системе. Разносить их на независимые узлы с разными копиями диска без изменения протокола нельзя. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158)

Для двух секций с двумя архитектурами в каждой потребуется четыре роли планировщика. Такой пример описывает структуру. Мощность оценивают отдельно. Если архитектуры распределены неравномерно, нужно сложить их число по секциям. Число исполнителей определяется очередью, требованиями к памяти, поддержкой архитектур, доступностью хранилища и длительностью задач. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [［1］ S. Anttila · TUT, 2011](https://trepo.tuni.fi/bitstream/123456789/20821/7/anttila.pdf)

### Что измерять до масштабирования

| Наблюдение | Первый кандидат на проверку | Что измерить |
|---|---|---|
| Много `blocked` при свободных узлах | Критический путь по зависимостям | Какой пакет удерживает очередь и сколько целей его ждёт |
| Много `scheduled`, машины заняты | Подходящий пул исполнителей | Время от `readytime` до фактического старта по архитектуре и классу ресурсов |
| Загрузка исходников или зависимостей преобладает | Хранилище, сеть, кэш и `bs_getbinariesproxy` | Время передачи, объём, доля попаданий и ошибки чтения |
| Один и тот же проект постоянно перестраивается | Изменяющийся вход, порядок путей или правило пересборки | История, причины, версии зависимостей и конфигурация |
| Пакеты готовы, а выдача задерживается | Очередь подписи, публикация или зеркало | Задержка между готовностью пакета, метаданными и доступностью файла |
| Интерфейс показывает старую проверку | Фоновая очередь, уведомления, кэш или неверный buildid | Последняя позиция событий, текущие идентификаторы и время отчётов |

Эти метрики предлагаются для пилота. Источники данных есть в состояниях заданий и интерфейсах служб. Для оценки нужны серии наблюдений при сопоставимой нагрузке. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Проверка состояния исполнителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_warden#L110-L182) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) [buildid результата архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/build/repository.rb#L8-L15) [buildid опубликованного репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/published.rb#L15-L22) [Как определяется состояние публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825)

### Где проходят границы доверия

- **Внешний доступ.** Открывать пользователям штатную точку входа. Ограничить прямой доступ к внутренним HTTP-службам, базам и каталогам сборки.
- **Выполнение кода.** Разделить недоверенные задания, кандидаты выпуска и работу с ключами. Выдавать заданиям только необходимые входы. Изоляцию и сетевые ограничения проверять отдельно.
- **Эксплуатация.** Согласованно сохранять SQL, исходники, метаданные и необходимые опубликованные наборы. Для секретов и ключей нужен отдельный порядок восстановления. После восстановления сверять ревизии, права, фактическую выдачу и возможность повторной сборки контрольного пакета.
- **Поставка.** Ограничить запись на зеркала и в канал обновлений. Независимым клиентом сверять, что активная версия соответствует разрешённой описи.

Основания для разделения полномочий, защиты результатов и сохранения выпусков приведены в практиках SSDF PS.1–PS.3 и в разделах 5.4, 5.12 и 5.14 ГОСТ Р 56939-2024. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html)

<a id="iso"></a>

## Как из RPM получается установочный ISO

Для дистрибутива на базе SUSE Linux предлагается различать три поставки. Первая содержит пакеты и обновления. Вторая представляет собой загружаемый установочный носитель. Третья охватывает систему на диске после установки. Даже если они относятся к одной версии, их состав может различаться. В частности, установщик может выбирать профиль, читать дополнительные репозитории и выполнять собственные скрипты. [SUSE · KIWI Image Description](https://documentation.suse.com/appliance/kiwi-9/html/kiwi/image-description.html) [OBS · Package formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-package-formats) [OBS · Supported formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-supported-formats)

### Три состава одной версии

Проект решения. Нажмите на образ, установку и канал обновлений. Их описи следует сравнить для каждого поддерживаемого профиля.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/iso.mmd)

```mermaid
flowchart LR
  base["Снимок SUSE<br/>База и обновления"]
  rpm["Собственные RPM<br/>Патчи и рецепты"]
  set["Готовые пакеты<br/>Зафиксированный набор"]
  profile["Описание продукта<br/>KIWI и профиль"]
  iso["Установочный ISO<br/>Носитель и подпись"]
  os["Установленная ОС<br/>Выбранный профиль"]
  updated["Обновлённая ОС<br/>После перехода"]
  updates["Обновления<br/>Канал репозитория"]
  serv["Сопровождение<br/>Выпуск исправления"]
  base -->|"входы"| rpm
  rpm -->|"готово"| set
  set -->|"репозитории"| profile
  profile -->|"сборка"| iso
  iso -->|"установка"| os
  os -->|"обновить"| updated
  serv -->|"решение"| updates
  updates -->|"пакеты"| updated
  click rpm "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168"
  click set "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199"
  click profile "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130"
  click iso "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310"
  click updated "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65"
  click updates "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137"
  click serv "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L68-L104"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Снимок SUSE · База и обновления | Заранее согласованный источник, архитектура, набор модулей, дата и описание всех разрешённых входов. [SUSE · Repository Mirroring Tool, SLES 15 SP7](https://documentation.suse.com/en-us/sles/15-SP7/single-html/SLES-rmt/index.html) [SUSE · Flaw remediation](https://www.suse.com/support/security/flaw-remediation/) |
| Собственные RPM · Патчи и рецепты | Сохранить версии исходных пакетов и все отличия от поставщика. Убедиться, что исправления не потеряны. [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) |
| Готовые пакеты · Зафиксированный набор | Для пилота выбирается неизменяемая версия набора с хешами зависимостей. Она может стать основой разных профилей поставки. [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) |
| Описание продукта · KIWI и профиль | Целевой установщик, пакеты, дополнительные файлы и скрипты. Выбор зависит от варианта установки. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Преобразование описания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L64-L82) |
| Установочный ISO · Носитель и подпись | В накладной фиксируют хеш конечного носителя, контрольную сумму и подпись. Связать список файлов загрузки и образ диска. [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310) [Архитектуры выпуска продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L77-L120) |
| Установленная ОС · Выбранный профиль | Загрузить с диска после установки. Сверить ядро, пакеты, службы и изменённые установщиком файлы. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Обновлённая ОС · После перехода | Отдельная проверка от ранее разрешённой версии до целевой с учётом обновления метаданных. [Приёмка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65) |
| Обновления · Канал репозитория | Требуют такого же контроля выдачи, как и новый образ. Набор обновлений может меняться после выпуска ISO. [Обработка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) |
| Сопровождение · Выпуск исправления | Новый утверждённый пакет и перечень исправлений получают самостоятельное решение о выпуске. [Проверки целей и архитектур обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L68-L104) |

### 1. Зафиксировать базу дистрибутива

Определить редакцию, версию, архитектуру, набор модулей или расширений и дату среза. Включить в опись базовые RPM, выбранные обновления, связанные исходные RPM, патчи и сведения о поставщике. Для собственного пакета указать родительский исходник и версию внесённых изменений. Отдельно установить, что разрешено получать и распространять для выбранной поставки.

Если выбрана поддерживаемая редакция SUSE Linux Enterprise, для локального зеркала разрешённых репозиториев можно рассмотреть Repository Mirroring Tool (RMT). Конкретные возможности проверяют по документации соответствующей версии. RMT отвечает за зеркалирование. Фиксация снимка, импорт в доверенную область OBS, учёт происхождения и запрет подмены входов остаются самостоятельными задачами. Выбор RMT не является требованием OBS. [SUSE · Repository Mirroring Tool, SLES 15 SP7](https://documentation.suse.com/en-us/sles/15-SP7/single-html/SLES-rmt/index.html) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Удалённые проекты и конфигурация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L139-L196)

Для анализа исправлений использовать данные, соответствующие продукту и версии. Поставщик может перенести исправление в поддерживаемую версию пакета без перехода на последнюю версию upstream. Сверяйте полную редакцию пакета и бюллетень. После изменения пакета внутри собственного дистрибутива отдельно докажите, что исправление сохранилось. [SUSE · Flaw remediation](https://www.suse.com/support/security/flaw-remediation/) [SUSE · OVAL](https://www.suse.com/support/security/oval/) [SUSE · Update advisories](https://www.suse.com/support/update/announcement/)

### 2. Выбрать тип носителя

| Вариант | Что описать в OBS | Что на самом деле проверять |
|---|---|---|
| Образ готовой системы | Описание KIWI, профиль, репозитории, пакеты, дополнительные файлы и скрипты | Файловую систему образа и то, что оказалось на диске после развёртывания |
| Установочный носитель продукта | Описание продукта, наборы архитектур и пакетов, установщик, метаданные установки, контент носителя | Загрузку, выбор профиля, зависимости установщика, офлайн-установку и фактически установленный набор |
| Загрузочный ISO с сетевой установкой | Минимальная среда установки, закреплённый источник содержимого, контроль версий и доверия | Одновременно загрузочный ISO и снимок разрешённых репозиториев. При его изменении меняется предмет допуска |

В OBS 2.10.34 есть отдельные обработчики. `KiwiImage.pm` расширяет пути, получает конфигурацию, проверяет доступность репозиториев, зависимости образа и необходимость ожидания. `KiwiProduct.pm` учитывает архитектуры продукта и архитектуру, на которой создаётся носитель. В дереве есть и `bs_productconvert` для преобразования описания продукта в материалы KIWI и spec. Наличие этих ветвей в коде не определяет, какая используется у конкретного дистрибутива. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Ожидание зависимостей образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L260-L282) [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310) [Архитектуры выпуска продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L77-L120) [Параметры задания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L473-L536) [Преобразование описания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L64-L82)

### 3. Дождаться нужной версии пакетов

Проекты OBS для пилота можно назвать `Base:Snapshot`, `Product:Packages` и `Product:Images`. Это условные имена. В первой области фиксируется утверждённая база, во второй собираются собственные изменения, в третьей формируется носитель. Включать в последнюю область нужно именно разрешённое поколение пакетов. Единая изменяемая ветка `latest` у зависимостей мешает повторить анализ.

Проверяйте не только `path` в метаданных проекта. У описания KIWI есть свой набор путей. Код `KiwiImage::check` расширяет их, добавляет контекст собственной цели при расчёте конфигурации и может вернуть `broken` или `blocked` при проблемах с репозиториями или зависимостями. При отсутствии обычного пути у репозитория используются в том числе репозитории KIWI для подготовки окружения. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Ожидание зависимостей образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L260-L282) [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310)

### 4. Сформировать предмет допуска

| Что входит в опись | Зачем |
|---|---|
| Точное имя, назначение, архитектура, размер и SHA-256 каждого ISO | Отличить два файла одной версии, в том числе после переподписи |
| Загрузчик, ядро, initrd, установщик и применимый профиль Secure Boot | Проверить загрузку на поддерживаемой платформе. Подписанная сумма ISO не подтверждает прохождение всей цепочки загрузки |
| Перечень RPM носителя и конечной установки, хеши, исходные пакеты и отклонения | Найти лишний пакет, пропущенную зависимость и различия профилей |
| SBOM для каждого предмета, сгенерированные файлы и языковые библиотеки | Обнаружить компоненты, которые не видны в списке верхнеуровневых RPM |
| Идентификаторы снимка репозитория и подписанных метаданных обновления | Связать установку и дальнейшее обслуживание с той версией, которую проверили |
| Результаты контрольной установки и перехода с прежней версии | Выявить проблемы эксплуатации, которые невозможно обнаружить чтением исходников |

Если выпускается только один ISO, первый опыт можно провести на одной архитектуре и одном поддерживаемом профиле. До распространения выводов на другие профили необходимо проверить их собственный набор пакетов, настройки и способ загрузки. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html)

### 5. Выпустить обновление, не потеряв связь с ISO

В OBS существуют отдельные действия сопровождения. Например, `maintenance_release` вызывает перенос пакета, проверяет цели и совместимость архитектур, участвует в фиксации обновления. `Patchinfo.pm` работает с описанием исправления. Маршрут обновления нужно включить в те же правила, что и выпуск ISO. Если версия на носителе остаётся прежней, новый репозиторий обновлений всё равно получает собственную опись, решение и проверку перехода. [Приёмка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65) [Проверки целей и архитектур обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L68-L104) [Обработка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87)

<a id="integration"></a>

## Контракт между CI и OBS

CI отвечает за конкретное изменение и комплект проверок. OBS ведёт граф пересборок и создаёт файлы. У CI может быть один запуск на коммит, а у OBS несколько работ по одному пакету. Универсального тождества «один номер CI равен одной сборке OBS» нет. Связь фиксирует адаптер, который получает и сверяет данные обеих систем.

### Как связать запуск CI с нужной попыткой OBS

Проект решения. До приёмки фиксируются ожидаемые входы. После сборки файла повторно проверяются история и идентификатор результата. Совпадение позволяет сохранить снимок кандидата.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/integration.mmd)

```mermaid
flowchart LR
  ci["Запуск CI<br/>Кандидат и цель"]
  before["Исходное состояние<br/>История и поколение"]
  commit["Приёмка в OBS<br/>Ревизия и srcmd5"]
  obs["Планировщик OBS<br/>Зависимости и ISO"]
  wait["Ожидание<br/>Событие или опрос"]
  verify["История сборки<br/>Попытка и вариант"]
  fetch["Получение файла<br/>Опись и SHA-256"]
  compare["Повторное чтение<br/>История и buildid"]
  snapshot["Снимок кандидата<br/>Закрытая выдача"]
  ci -->|"регистрация"| before
  before -->|"фиксация"| commit
  commit -->|"событие"| obs
  obs -->|"состояние"| wait
  wait -->|"готово"| verify
  verify -->|"выбор"| fetch
  fetch -->|"проверка"| compare
  compare -->|"совпало"| snapshot
  click before "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184"
  click commit "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097"
  click obs "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318"
  click wait "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L144-L158"
  click verify "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184"
  click fetch "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40"
  click compare "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Запуск CI · Кандидат и цель | Номер процесса, точное дерево и список требуемых выходов. Идентификатор клиента служит для корреляции. [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/) |
| Исходное состояние · История и поколение | Резервируют уникальную цель, фиксируют предыдущий результат и архитектуру. Старый успех не открывает выдачу. [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) |
| Приёмка в OBS · Ревизия и srcmd5 | Проверяют версию в целевом проекте и связь с проверенным исходным деревом. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Принятие submit и копирование исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89) |
| Планировщик OBS · Зависимости и ISO | Одна операция приводит к нескольким заданиям. Статус OBS проверяют по всем нужным архитектурам. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) |
| Ожидание · Событие или опрос | При уведомлении повторно получить состояние. Предусмотреть конечный срок и защиту от повторов. [Обработка _result в Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L144-L158) [Фильтры запроса состояния проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6704-L6710) |
| История сборки · Попытка и вариант | Сверить версию, счётчик, исходники и входы. При неоднозначности не использовать последнее успешное задание. [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) |
| Получение файла · Опись и SHA-256 | Получить только ожидаемые файлы. Сверить подписи и контрольные суммы каждого объекта. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) |
| Повторное чтение · История и buildid | При изменении состояния или недостоверной связи вернуться к сверке. Защитить цель от параллельной записи. [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) [Счётчик публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2311-L2326) |
| Снимок кандидата · Закрытая выдача | Анализаторы получают одну и ту же неизменяемую версию. Поздняя подмена должна сделать решение непригодным. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |

### Какие данные передавать между этапами

| Запись | Минимальное содержание | Когда считать недействительной |
|---|---|---|
| Запрос кандидата | Идентификатор кандидата, Git commit и tree, цель, версия политики, перечень ожидаемых выходов | Изменились дерево, целевая архитектура или перечень поставки |
| Квитанция приёмки | Ревизия пакета, `srcmd5`, опись подготовленного дерева, проверенные изменения и срок | Изменились патчи, родительская ссылка или результат сервиса |
| Квитанция расчёта | Полное имя P/R/A/K, снимки зависимостей и конфигурации, вариант, предыдущее состояние цели | Изменилось поколение репозитория с входами |
| Опись результата | Запись из истории, идентификатор состояния, имя и SHA-256 файла, метаданные, подписи, SBOM | Получены другие файлы либо нельзя установить их происхождение |
| Пакет решения | Указатели на отчёты, их контрольные суммы и подписи, срок, активная политика, предыдущее поколение | Любой отчёт устарел, неполон или не относится к данному набору |

Это контракт предлагаемого адаптера. OBS не выпускает такую совокупную квитанцию одной командой. Для связывания свидетельств можно применять подписанное описание происхождения и результатов шагов. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias)

### Как дождаться своего образа

В адресах API ниже P обозначает проект, R репозиторий, A архитектуру, K пакет, V ревизию, F имя файла. В действительном запросе имена кодируют как части URL.

**До запуска.** Присвоить кандидату уникальный идентификатор. Для пилота предпочтителен отдельный закрытый проект-кандидат с закреплёнными родительскими репозиториями и единственным писателем. Допустима зарезервированная цель при строгом взаимном исключении всех писателей. Снять исходное состояние результата и истории. Убедиться, что нет незавершённых работ для той же координаты.

**После приёмки.** Зафиксировать соответствие коммита, принятой ревизии и фактического дерева OBS. Сохранение изменения может само инициировать расчёт. Не дублировать задание принудительной пересборкой, пока не выяснено, что предыдущая операция не состоялась. Повторное уведомление должно обрабатываться безопасно. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66)

| Ресурс API для чтения | Что получает адаптер | Что нельзя заключать по нему одному |
|---|---|---|
| `GET /source/P/K?rev=V` | Состав исходной версии. Для связанных пакетов дополнительно требуется проверка раскрытия | Что все генераторы и патчи уже учтены |
| `GET /build/P/_result?repository=R&arch=A&package=K` | Состояние нужной цели и пакета | Что имеющийся `succeeded` относится к новой правке |
| `GET /build/P/R/A/K/_history` | Историю сборок. Сопоставляют ревизию, `srcmd5`, версию, счётчик и время | Что текущий файл остался прежним после записи в историю |
| `GET /build/P/R/A/K/_buildinfo` | Информацию о составе и настройках задания, полезную для диагностики | Что повторный расчёт воспроизводит все входы уже законченной работы |
| `GET /build/P/R/A/K` и `GET /build/P/R/A/K/F` | Список выходов и содержимое выбранного файла F | Что первый попавшийся ISO подходит по профилю или одобрен |
| `GET /build/P/R/A?view=status` | Текущее значение `buildid` архитектуры и признаки изменения | Что `buildid` равен хешу образа |
| `GET /published/P/R?view=status` | Идентификатор опубликованного поколения, если оно создано | Что пройден допуск или что все зеркала синхронизированы |

[Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Маршруты сборки и файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L484-L500) [Фильтры запроса состояния проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6704-L6710) [Обработка _result в Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L144-L158) [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) [Идентификатор публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3751-L3764) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

**Защита от устаревшего успеха.** Уведомление или изменение `oldstate` служит поводом перечитать состояние. Нужна запись об ожидаемой версии и её конкретной попытке. Если несколько результатов неразличимы, прекратить допуск и выделить однозначную цель. Для повторного использования существующего файла требуется отдельное решение по неизменяемому снимку. Молчаливое использование «последнего успешного» недопустимо.

**Во время получения.** Отклонить `dirty`, временное значение с суффиксом `-inprogress`, незавершённое состояние и отсутствующий обязательный идентификатор. Скачать строго ожидаемый комплект, вычислить хеши, сверить подписи, повторно прочитать состояние и историю. Расхождение требует нового цикла. Две одинаковые выборки не заменяют защиту от параллельной записи. Работать далее следует только с зафиксированной копией. [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) [Идентификатор публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3751-L3764) [Счётчик публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2311-L2326) [Расчёт идентификатора состояния](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L96-L116)

**Где ждать.** Рекомендуется краткий опрос с увеличением интервала и конечным сроком либо приём события с последующей сверкой. При большом числе образов ожидание лучше вынести из дорогих сборочных исполнителей. Сетевой сбой означает неизвестный результат, поэтому перед повтором запроса на изменение нужно найти предыдущую операцию по идентификатору кандидата. [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) [Уведомление REPO_PUBLISHED](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2748-L2760) [Jenkins · Basic Steps](https://www.jenkins.io/doc/pipeline/steps/workflow-basic-steps/) [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/)

### Пример гонки

В 10:00 проект уже содержит успешный ISO A. В 10:01 запущен процесс для B. В 10:02 API всё ещё возвращает `succeeded` предыдущей работы. Если адаптер скачает первый ISO, он может записать отчёт на A как отчёт на B. Предлагаемое правило удерживает B в ожидании до появления доказанной связи между новым заданием, ревизией, входами и хешем файла. Время условное.

<a id="ci"></a>

## Два варианта организации CI

Подходит и Jenkins, и GitLab CI/CD. Выбор зависит от того, где находятся доверенные сценарии, кто сопровождает инфраструктуру и как ограничена запись в канал выпуска. Переносимость даёт общий [контракт адаптера](#integration). Сохраняются одни и те же идентификаторы кандидата, входов, сборки и проверок.

| Задача | Jenkins | GitLab CI/CD |
|---|---|---|
| Управлять сценарием допуска | Отдельный доверенный Pipeline с собственным Jenkinsfile | Проект выпуска с защищённой конфигурацией CI |
| Разделить исполнение | Разные группы агентов и права заданий | Изолированные Runner с привязкой к области доверия |
| Передать результаты | Архив отчётов, явные параметры и хеши входов | `needs` и `artifacts` с явным перечнем зависимостей |
| Показать остановку | Ошибка этапа, `post` для сохранения доступных отчётов | Обязательное задание без `allow_failure`, артефакты и журнал |
| Сериализовать попытки | `disableConcurrentBuilds()` внутри одного Pipeline | `resource_group` в пределах одного проекта |
| Ограничить выдачу | Защищённое задание вызывает службу выпуска | Задание развёртывания вызывает ту же службу. Проверить редакцию и доступные согласования |

Оба варианта требуют отдельного контроля прав на инфраструктуру исполнения. Метка агента или Runner помогает выбрать место запуска. Изоляцию обеспечивают права, раздельные машины и отсутствие общего доступа к секретам и изменяемой рабочей области. [Jenkins · Basic Steps](https://www.jenkins.io/doc/pipeline/steps/workflow-basic-steps/) [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) [Jenkins · Controller Isolation](https://www.jenkins.io/doc/book/security/controller-isolation/) [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/) [GitLab · Runner security](https://docs.gitlab.com/runner/security/) [GitLab · Resource groups](https://docs.gitlab.com/ci/resource_groups/) [GitLab · Protected environments](https://docs.gitlab.com/ci/environments/protected_environments/) [GitLab · Deployment approvals](https://docs.gitlab.com/ci/environments/deployment_approvals/) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Вариант А. Jenkins Pipeline

### Jenkins и выпуск ISO

Проект решения. Предложенная интеграция. Две аналитические ветви используют один зафиксированный набор. Окончательное право остаётся вне исполнителей CI.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/jenkins.mmd)

```mermaid
flowchart LR
  git["Git и Pipeline<br/>Дерево разработчика"]
  sast["SAST<br/>Первое решение"]
  adapter["Агент OBS<br/>Доверенный сценарий"]
  iso["Закрытый ISO<br/>OBS и отпечаток"]
  sca["SCA<br/>SBOM и зависимости"]
  vm["Виртуальная машина<br/>Установка и DAST"]
  report["Архив сборки<br/>post / always"]
  gate["Задание выпуска<br/>Решение по описи"]
  channel["Канал выпуска<br/>Версия N + 1"]
  git -->|"проверка"| sast
  sast -->|"допуск"| adapter
  adapter -->|"сборка"| iso
  iso -->|"состав"| sca
  iso -->|"запуск"| vm
  sca -->|"отчёт"| report
  vm -->|"отчёт"| report
  report -->|"решение"| gate
  gate -->|"разрешено"| channel
  click iso "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Git и Pipeline · Дерево разработчика | Проверка из Git получает однозначно заданный коммит. Доверенный Pipeline хранится отдельно от изменяемого кода. [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) |
| SAST · Первое решение | Статический анализ и рецензия проверяют дерево, конфигурацию и охват. Отказ не позволяет передать изменение в доверенный проект. [Jenkins · Controller Isolation](https://www.jenkins.io/doc/book/security/controller-isolation/) [Jenkins · Credentials](https://www.jenkins.io/doc/book/security/credentials/) |
| Агент OBS · Доверенный сценарий | Определяет область проекта и сверяет поступившие идентификаторы. Секреты не передаются в пользовательский рецепт. [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) |
| Закрытый ISO · OBS и отпечаток | Пакеты и образ собирает OBS. Идентификатором неизменяемого комплекта служит хеш его описи. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) |
| SCA · SBOM и зависимости | Сверяются все обязательные классы, актуальность баз и применимость результатов. Незавершённый импорт не считается успехом. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Виртуальная машина · Установка и DAST | В одноразовой ВМ проверяют тот же хеш и целевой профиль. Ключей выдачи внутри ВМ нет. [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) |
| Архив сборки · post / always | Сохранить диагностические файлы даже после отказа. Закрытое хранилище материалов выпуска ведётся отдельно. [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) |
| Задание выпуска · Решение по описи | Выделенное задание запрашивает решение для фиксированного набора. Один Pipeline не исключает других писателей. [Jenkins · Controller Isolation](https://www.jenkins.io/doc/book/security/controller-isolation/) [Jenkins · Credentials](https://www.jenkins.io/doc/book/security/credentials/) |
| Канал выпуска · Версия N + 1 | Единственная служба меняет указатель после подтверждения всех условий. Клиент проверяет подпись и актуальность. [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |

1. Запуск. Изменение приходит из Git. Задание проверки получает идентификатор коммита, извлекает точное дерево и фиксирует версию правил. Для недоверенной ветки работает отдельный агент без доступа к публикации.
2. Приёмка. Этап SAST сохраняет отчёт и данные об охвате даже при отказе. Доверенный сценарий из отдельно защищённого источника сверяет квитанцию и передаёт принятую ревизию в OBS. Непроверенный Jenkinsfile из ветки не должен управлять подписанием.
3. Сборка ISO. Адаптер сохраняет координаты, ожидает результат ограниченное время и фиксирует комплект файлов. Для длительного ожидания можно применять `timeout` и `waitUntil` либо отдельное задание по событию. Важно, где в это время удерживается агент.
4. Анализ. Отдельные видимые этапы `SCA` и `VM tests / DAST` получают один и тот же неизменяемый идентификатор. Независимые проверки допустимо проводить параллельно при наличии изолированных ресурсов. При ошибке отчёт сохраняется, а допуск закрыт.
5. Решение. В `post { always { ... } }` архивируются небольшие квитанции и отчёты. Выдача не должна находиться в `always`. Доверенное задание выпуска обращается к службе допуска, которая повторно сверяет состав, полномочия и поколение.

`disableConcurrentBuilds()` ограничивает параллелизм внутри одного Pipeline. Это не общая блокировка между всеми заданиями и внешними писателями. Секреты не передают на узлы для недоверенного кода. Контроллер Jenkins не должен служить исполнителем произвольных сборок. [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) [Jenkins · Basic Steps](https://www.jenkins.io/doc/pipeline/steps/workflow-basic-steps/) [Jenkins · Credentials](https://www.jenkins.io/doc/book/security/credentials/) [Jenkins · Controller Isolation](https://www.jenkins.io/doc/book/security/controller-isolation/) [Jenkins · Archive artifacts](https://www.jenkins.io/doc/pipeline/steps/core/) [Jenkins · Using a Jenkinsfile](https://www.jenkins.io/doc/book/pipeline/jenkinsfile/)

**Где смотреть.** В конкретном запуске открыть этап, его журнал и архивные файлы. Для SAST проверить ревизию, путь, строку, правило и охват. Для SCA проверить идентификатор SBOM, версии баз, непроверенные классы и отдельный итог политики. Зелёное завершение шага загрузки отчёта говорит только об успешной передаче. Специализированная визуализация требует выбранного формата отчётов и совместимых плагинов.

### Вариант Б. GitLab CI/CD

### GitLab CI/CD и выпуск ISO

Проект решения. Предложенная интеграция. Две аналитические ветви используют один зафиксированный набор. Окончательное право остаётся вне исполнителей CI.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/gitlab.mmd)

```mermaid
flowchart LR
  git["Merge request<br/>Дерево разработчика"]
  sast["SAST<br/>Первое решение"]
  adapter["Задание OBS<br/>Доверенный сценарий"]
  iso["Закрытый ISO<br/>OBS и отпечаток"]
  sca["SCA<br/>SBOM и зависимости"]
  vm["Виртуальная машина<br/>Установка и DAST"]
  report["Артефакты<br/>needs / artifacts"]
  gate["Защищённая среда<br/>Решение по описи"]
  channel["Канал выпуска<br/>Версия N + 1"]
  git -->|"проверка"| sast
  sast -->|"допуск"| adapter
  adapter -->|"сборка"| iso
  iso -->|"состав"| sca
  iso -->|"запуск"| vm
  sca -->|"отчёт"| report
  vm -->|"отчёт"| report
  report -->|"решение"| gate
  gate -->|"разрешено"| channel
  click iso "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Merge request · Дерево разработчика | Сверить коммит merge request и точное дерево после интеграции. Не выдавать полномочия выпуска конвейеру недоверенной ветки. [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/) |
| SAST · Первое решение | Статический анализ и рецензия проверяют дерево, конфигурацию и охват. Отказ не позволяет передать изменение в доверенный проект. [GitLab · Protected environments](https://docs.gitlab.com/ci/environments/protected_environments/) [GitLab · Deployment approvals](https://docs.gitlab.com/ci/environments/deployment_approvals/) |
| Задание OBS · Доверенный сценарий | Определяет область проекта и сверяет поступившие идентификаторы. Секреты не передаются в пользовательский рецепт. [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/) |
| Закрытый ISO · OBS и отпечаток | Пакеты и образ собирает OBS. Идентификатором неизменяемого комплекта служит хеш его описи. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) |
| SCA · SBOM и зависимости | Сверяются все обязательные классы, актуальность баз и применимость результатов. Незавершённый импорт не считается успехом. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Виртуальная машина · Установка и DAST | В одноразовой ВМ проверяют тот же хеш и целевой профиль. Ключей выдачи внутри ВМ нет. [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) |
| Артефакты · needs / artifacts | Получать квитанции явно перечисленных заданий. Не подменять отсутствие обязательного результата успешным статусом конвейера. [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/) |
| Защищённая среда · Решение по описи | Роль выдачи ограничена. Учитывать редакцию GitLab и область resource_group. Согласование в GitLab не заменяет проверку хеша. [GitLab · Protected environments](https://docs.gitlab.com/ci/environments/protected_environments/) [GitLab · Deployment approvals](https://docs.gitlab.com/ci/environments/deployment_approvals/) |
| Канал выпуска · Версия N + 1 | Единственная служба меняет указатель после подтверждения всех условий. Клиент проверяет подпись и актуальность. [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |

1. Merge request. В конвейере изменения проверить дерево и рецепт без ключей выпуска. Для защищённой сборки повторно подтвердить точную ревизию интеграции. Результат проверки исходной ветки нельзя автоматически переносить на другой merge commit.
2. Выделенный проект выпуска. Доверенная конфигурация CI и защищённые исполнители получают ссылку на кандидата. Задание интеграции с OBS фиксирует квитанцию. Пользовательские переменные не должны позволять подменять проект, политику, канал или доверенные адреса без проверки.
3. Передача данных. Задать явные связи `needs` и `artifacts`. Через GitLab передавать преимущественно небольшие описи, идентификаторы и отчёты. ISO хранить в закрытом хранилище с доступом по хешу. Для диагностических файлов использовать `artifacts:when: always`.
4. Барьер. Необходимые проверки являются обязательными зависимостями итогового задания. Их нельзя помечать `allow_failure: true` или безусловно пропускать через `rules`. Итоговое задание дополнительно проверяет фактическое наличие каждого свидетельства.
5. Продвижение. `resource_group` позволяет выполнять операции над общим ресурсом этого проекта последовательно. Права на защищённую среду и согласования развёртывания можно использовать при доступности соответствующих функций. Служба выпуска сохраняет собственную проверку актуальности и не доверяет номеру конвейера как разрешению.

В документации GitLab защищённые среды и встроенные согласования развёртывания указаны для уровней Premium и Ultimate. Для других конфигураций процесс согласования и границу полномочий проектируют отдельно. Версию и редакцию целевой установки нужно сверить до выбора. [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/) [GitLab · Resource groups](https://docs.gitlab.com/ci/resource_groups/) [GitLab · Protected environments](https://docs.gitlab.com/ci/environments/protected_environments/) [GitLab · Deployment approvals](https://docs.gitlab.com/ci/environments/deployment_approvals/) [GitLab · Runner security](https://docs.gitlab.com/runner/security/)

**Где смотреть.** В Pipeline открыть граф заданий и перейти от финального решения к зависимым заданиям. Для каждого сравнить идентификатор кандидата, SHA-256 и артефакты. Сохранить отчёты на срок поддержки поставки во внешнем архиве. Срок жизни артефактов CI не должен определять доступность сведений о выпущенной ОС.

### Рекомендации по выбору CI

**Если есть сопровождаемый Jenkins** с выделенными агентами и управлением полномочиями, разумно начать с него. **Если разработка и согласования уже сосредоточены в GitLab**, разумно оценить GitLab CI/CD в имеющейся редакции. При отсутствии обоих провести один и тот же опыт на выбранных исполнителях. Сравнить время подключения OBS, защиту сценариев от автора правки, разбор отказа, стоимость обновлений и возможность восстановить полный комплект свидетельств.

Ни один вариант не требует переносить граф компиляции RPM в CI. Косвенные зависимости и архитектуры лучше оставить планировщику OBS. Из CI должны быть видны состояние ожидаемой цели, время ожидания и точная причина остановки.

### Исполняемые примеры для обсуждения

К комплекту приложены [Jenkinsfile](OBS-2.10.34/ci/Jenkinsfile), [gitlab-ci.yml](OBS-2.10.34/ci/gitlab-ci.yml), [модель на Python](OBS-2.10.34/ci/model.py), [условия](OBS-2.10.34/ci/examples.json) и [инструкция](OBS-2.10.34/ci/README.md). Они моделируют пять этапов и создают квитанции. В примерах меткой кандидата служит идентификатор тестового запуска. Проверка реальных хешей исходного дерева и ISO остаётся задачей интеграции. Каждый последующий шаг сверяет цепочку всех предыдущих квитанций. Сетевых вызовов, ключей, реальных анализаторов, создания ISO и выпуска в этих примерах нет. Успех означает только успешное прохождение синтетического сценария.

```text
python -B -X utf8 model.py all --example incomplete --candidate run-01
```

Во второй чистой папке с копией `model.py` и `examples.json` выполните другую команду.

```text
python -B -X utf8 model.py all --example clean --candidate run-02
```

В первом примере этап проверки состава возвращает код 2 и состояние ожидания. Код 4 обозначает блокировку, код 5 повторную сверку, код 3 ошибку параметров, чтения или несогласованность квитанций. Во втором проходят все пять этапов с `released=false`. Успешная промежуточная квитанция означает «Этап пройден». Только последнее решение может иметь значение «Допуск», причём лишь внутри модели. Для промышленной реализации нужны адаптер OBS, доверенные анализаторы и служба допуска. Синтаксис и локальная логика проверяются отдельно от исполнения в установленных версиях CI. Перед подключением использовать Declarative Linter Jenkins и CI Lint GitLab на соответствующих системах. [Jenkins · Pipeline Development Tools](https://www.jenkins.io/doc/book/pipeline/development/) [GitLab · CI Lint](https://docs.gitlab.com/ci/yaml/lint/)

<a id="controls"></a>

## В каком месте проводить проверки

**Проверка должна описывать объект, судьбу которого она меняет.** Результат SAST относится к дереву исходников. SCA относится к зафиксированному составу поставки и версии данных об уязвимостях. Динамические проверки относятся к запускаемому экземпляру определённого образа и его настройкам. Перед выпуском необходимо связать эти объекты. [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

### Какие проверки нужны каждому объекту

Проект решения. В верхнем ряду объект меняется от исходного дерева до работающей системы. Каждый следующий ряд показывает свой вид контроля и результат.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/controls.mmd)

```mermaid
flowchart LR
  source["Код и рецепт<br/>Подготовленное дерево"]
  binary["RPM и ISO<br/>Окончательные файлы"]
  vm["Установленная ОС<br/>Профиль и конфигурация"]
  sast["SAST<br/>Код и охват"]
  sca["SCA<br/>Состав и сведения"]
  dast["DAST и испытания<br/>Наблюдаемое поведение"]
  receipt["Дерево и правила<br/>Квитанция SAST"]
  allchecks["Решение<br/>Связанные отчёты"]
  profile["Хеш образа<br/>И параметры среды"]
  source -->|"сборка"| binary
  binary -->|"установка"| vm
  source -->|"объект"| sast
  binary -->|"объект"| sca
  vm -->|"объект"| dast
  sast -->|"отчёт"| receipt
  sca -->|"отчёт"| allchecks
  dast -->|"отчёт"| profile
  receipt -->|"проверка"| allchecks
  profile -->|"проверка"| allchecks
  click source "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221"
  click binary "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Код и рецепт · Подготовленное дерево | Сопоставить дерево, версии генераторов, применённые патчи и конфигурацию. [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) |
| RPM и ISO · Окончательные файлы | Составить перечень файлов и хешей на границе закрытой зоны. Передать один снимок всем проверяющим. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) |
| Установленная ОС · Профиль и конфигурация | Развернуть конкретный ISO с зафиксированной конфигурацией. Проверять работающие интерфейсы. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| SAST · Код и охват | Код, конфигурация и сценарии сборки. Неизученные файлы требуют решения AppSec. Автоматический допуск закрыт при пробелах. [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [［21］ W. Charoenwet и др. · ISSTA, 2024](https://arxiv.org/abs/2407.12241) |
| SCA · Состав и сведения | Учесть RPM, вложенные зависимости, происхождение, исправления, лицензии и ограничения охвата. [SUSE · OVAL](https://www.suse.com/support/security/oval/) [［20］ S. Yu и др. · DSN, 2024](https://www.cs.ucr.edu/~heng/pubs/sbom-dsn24.pdf) |
| DAST и испытания · Наблюдаемое поведение | Применять DAST к работающим сервисам. Установка и загрузка составляют самостоятельные испытания. [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) |
| Дерево и правила · Квитанция SAST | Сохранить версии правил, список проверенных файлов, исключения и отчёт на проверенный хеш дерева. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |
| Решение · Связанные отчёты | Нужны все свидетельства с правильными предметами, издателями и сроками. Для разрешения выдачи нужно ещё проверить поколение. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Хеш образа · И параметры среды | Привязать отчёт к хешу образа, конфигурации, версии теста и профилю ВМ. [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) |

### Матрица решений

| Когда | Что проверяют | Куда встроить | Где отказ имеет силу |
|---|---|---|---|
| Поступила правка | Git tree, рецепт, скрипты, патчи, замена архивов или источников | Jenkins или GitLab CI/CD, Semgrep, анализ секретов, рецензирование кода | Сервис приёмки не передаёт изменение в доверенный проект |
| Подготовлены исходники | Раскрытая ссылка, генерация, распаковка, применённые патчи, фактическое дерево | Изолированная подготовка и повторный SAST. Сохранить опись | Доверенный маршрут не принимает изменившийся набор |
| Выбраны зависимости | Версии, поставщик, подписи, хеши, разрешённые репозитории и лицензии | Снимок входов проекта, ранний SCA и политика источников | Непроверенные зависимости недоступны доверенному сборщику |
| Идёт сборка пакета | Компилятор, флаги, модульные тесты, обязательный `%check`, анализ собранных файлов | Рецепт и среда сборки, независимая сверка журналов и выходов | Ошибка необходимых тестов не допускает пакет к дальнейшему использованию |
| Готов подписанный кандидат | SHA-256 RPM, ISO, состав файловой системы и установленных пакетов, SBOM, происхождение | Внешний анализатор в закрытом контуре, Trivy и Dependency-Track | Не открывается выдача кандидата. Для зависимостей требуется отдельное решение до включения в доверенный путь |
| ОС установлена | Загрузка, службы, поведение интерфейсов, настройки, установка и обновление | Временная ВМ, проверка работающих сервисов, отчёт с идентификатором среды | Не допускается конкретный хеш образа с данным профилем |
| Перед переключением | Полнота, подписи доказательств, срок действия, отсутствие подмены, поколение канала | Независимая служба допуска | Единственная разрешённая операция изменения канала отклоняется |
| После выпуска | Новые сведения об уязвимостях, отзыв ключа, регрессии | Повторный анализ сохранённой описи, реагирование и исправление | Остановить дальнейшее продвижение, при необходимости отозвать набор и выпустить исправление |

### Как повысить качество SAST

Semgrep полезен для проверки подготовленных правил проекта. Нужно хранить идентификатор набора правил, перечень обработанных языков, проверенные файлы, исключения и ошибки разбора. Если для изменённого файла нет поддерживаемого анализатора или он не разобран, автоматическая приёмка останавливается. Ответственный за AppSec определяет дополнительную проверку и фиксирует её результат. Ноль сообщений при нулевом охвате не является успехом. Для C и C++ стоит добавить анализ с реальными параметрами компиляции и сопоставлением с подготовленным деревом. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [［21］ W. Charoenwet и др. · ISSTA, 2024](https://arxiv.org/abs/2407.12241)

Например, для пакета, меняющего меню Writer, стоит проверить скрипт подготовки, содержимое патча, соответствие рецепта и журнал тестов. Если правило выявляет запись идентификатора в журнал, в отчёте должны быть файл, строка, правило, проверенная ревизия и итог повторного запуска после исправления.

### Как принимать решение по зависимостям

1. Сверить четыре множества. Это входные зависимости сборки, фактические RPM в образе, добавленные при установке файлы и компоненты внутри приложений. Расхождения классифицировать, сохраняя исходные описи.
2. Для RPM сопоставлять имя, эпоху, версию, релиз, архитектуру, исходный пакет и производителя. Для Go и других экосистем сохранить PURL, точную версию и связь с файлом. Учесть обратный перенос исправлений поставщиком.
3. Сохранить версию инструмента, происхождение и дату базы, статус завершения и ошибки. Если Trivy и Dependency-Track расходятся, выяснить, какие экосистемы, версии и источники использовал каждый. Сводить записи по компоненту, версии и подтверждённым псевдонимам.
4. Разобрать применимость. Документировать факты, владельца, обоснование, компенсирующие меры и срок пересмотра. VEX подходит для заявления о затронутости. Принятие риска и вывод о неприменимости требуют разных оснований.
5. Пересчитать решение по всем обязательным категориям. Отдельно проверять лицензии и выполнение условий распространения. Чистый отчёт об уязвимостях ничего не сообщает о лицензионных обязательствах.

[ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SUSE · Update advisories](https://www.suse.com/support/update/announcement/) [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) [［20］ S. Yu и др. · DSN, 2024](https://www.cs.ucr.edu/~heng/pubs/sbom-dsn24.pdf)

### Кто может изменить правила

Конфигурация CI, образ агента, набор правил, пороги и список исключений живут под контролем версий. Изменение рассматривает независимый согласующий от AppSec. Автор правки не утверждает её самостоятельно. В отчёт входят хеши правил и конфигурации. Метаданными проекта и доступом к базовым репозиториям управляет отдельный администратор. Автор пакета не получает полномочий менять `path`, `_config`, `required_checks` и `release target` доверенного проекта, в том числе через наследование групповых ролей. [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

**Неприменимость** требует подтверждения, что описанное уязвимое поведение отсутствует или недостижимо именно в проверенной поставке. **Принятие риска** означает, что известная проблема остаётся. Для него требуются назначенный владелец риска, независимый согласующий, обоснование, компенсирующие меры, срок не больше утверждённого максимума и конкретный состав поставки. Нет утверждённого максимума или срок истёк, исключение не применяется. Недостающие доказательства, подмена файла и недействительная подпись не покрываются таким исключением. [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Что защищает сам OBS

Проверка безопасности собираемой ОС и защита сборочной инфраструктуры имеют разные планы испытаний. Для самого OBS проверяют права Rails, границы внутренних каналов, изоляцию заданий, доступ к ключам, безопасность обновлений платформы, резервное восстановление и аудит административных действий. Для ОС предметом проверки служат код, компонентный состав и поведение конкретной поставки. Обе группы мер необходимы, потому что доверие к отчёту зависит от среды его получения. [Адреса серверов и доступ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L34-L66) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

<a id="dynamic"></a>

## Как проверять работающую ОС

Запуск динамических проверок начинается, когда известен SHA-256 кандидата, есть установочный носитель и определена поддерживаемая конфигурация. **Порядок DAST и фаззинга приведён как проект испытаний.** Успешная установка сама по себе не подтверждает результаты этих проверок.

### Как устроены испытания после сборки

Проект решения. Испытания версии поставки и инструментированной программы выполняют в отдельных средах. Их результаты связывают через происхождение.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/dynamic.mmd)

```mermaid
flowchart LR
  src["Исходная версия<br/>Код и патчи"]
  iso["Конечный ISO<br/>Подписанный набор"]
  machine["Временная ВМ<br/>Профиль UEFI"]
  installed["После установки<br/>Инвентарь и настройки"]
  dast["Сервис приложения<br/>Сценарии DAST"]
  instrument["Особая сборка<br/>Инструментирование"]
  fuzz["Фазинг<br/>Корпус и покрытие"]
  combine["Общая оценка<br/>Применимость отчётов"]
  desktop["Работа системы<br/>Загрузка и обновление"]
  src -->|"поставка"| iso
  iso -->|"загрузка"| machine
  machine -->|"установка"| installed
  installed -->|"сервис"| dast
  dast -->|"отчёт"| combine
  src -->|"отдельно"| instrument
  instrument -->|"испытание"| fuzz
  fuzz -->|"связь"| combine
  installed -->|"сценарии"| desktop
  desktop -->|"отчёт"| combine
```

| Элемент | Назначение и опора в коде |
|---|---|
| Исходная версия · Код и патчи | Общий идентификатор связывает варианты с одним набором исходников. Параметры и двоичные результаты отличаются. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |
| Конечный ISO · Подписанный набор | Зафиксировать итоговый установочный носитель и, при необходимости, снимок репозитория установки. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Временная ВМ · Профиль UEFI | Чистый виртуальный диск, выделенная сеть, тестовые данные и требуемая конфигурация Secure Boot. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| После установки · Инвентарь и настройки | Перезагрузка с диска, сверка состава и поведения системы. Сохранить хеш конфигурации профиля. [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) |
| Сервис приложения · Сценарии DAST | Сверить штатные ответы и ограничения ролей в пределах разрешённой тестовой среды. [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) |
| Особая сборка · Инструментирование | Проверяемый компонент готовят с инструментированием отдельно от поставляемой версии. Хеш этого файла иной. [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) |
| Фазинг · Корпус и покрытие | Регрессионный набор, наблюдаемые остановки и повторяемость. Результат ограничен программой, бюджетом и входами. [［16］ G. Klees и др. · CCS, 2018](https://arxiv.org/abs/1808.09700) |
| Общая оценка · Применимость отчётов | Подтверждённое происхождение связывает варианты. Оценивать обязательные результаты по каждому объекту отдельно. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Работа системы · Загрузка и обновление | Проверка обновления, загрузки, штатного сеанса и критичных функций по согласованному профилю. [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) |

### Как определить обязательные испытания

Сначала составляют перечень поставляемых служб, поддерживаемых профилей и внешних интерфейсов. Для каждого указывают владельца, обязательный метод и критерий. Для веб-приложения применимы проверки поведения через HTTP. Для другой службы выбирают тест её протокола. Для профиля без веб-цели отметку «неприменимо» обосновывают описью и утверждают до запуска. Отсутствие результата сканера такой отметкой не считается. В примерах CI и интерактивной модели выбрана версия с обязательной проверкой работающего сервиса. [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Что считать объектом DAST

DAST здесь означает анализ поведения работающих приложений и доступных сервисов через их интерфейсы. Сам по себе файл ISO не предоставляет работающего интерфейса. Для графической ОС существенны также проверка установки, функциональные сценарии, наблюдение за процессами и контроль конфигурации. Часть этих испытаний относится к другим видам тестирования. [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

| Эксперимент | Где проводится | Что нужно зафиксировать | Что считать неудовлетворительным |
|---|---|---|---|
| Установка и загрузка | Одноразовая ВМ на пустом диске, заданный профиль UEFI | Хеш носителя, профиль VM, версия после перезагрузки, журнал | Невозможно получить работоспособную установленную ОС |
| Загрузка с Secure Boot, если заявлена поддержка | ВМ с согласованным набором доверенных ключей и включённым Secure Boot | Хеш профиля, состояние Secure Boot, загрузчик, ядро и успешный запуск | Потребовалось отключить защиту или использована незаявленная цепочка доверия |
| Обычный пользователь | Сеанс GNOME и назначенные приложения | Доступность файлов, браузера и контрольного пункта меню, права учётной записи | Пропала обязательная функция или требуются избыточные права |
| Установленные службы | Гостевая ОС и согласованный эталон | Активные службы, локальные сокеты и разрешённые интерфейсы | Включён незаявленный сервис или нарушен профиль |
| DAST прикладной службы | Только развёрнутый тестовый экземпляр с фиктивными данными | Роли, штатные сценарии запросов, решения об отказе, обработка ошибок и журнал | Обычной роли доступно запрещённое действие либо служба нестабильна |
| Обновление | Переход с предыдущего одобренного снимка на новый | Идентификаторы репозитория, версии до и после, подписи и повторный старт | Пакеты пришли из другого источника или система не загружается |
| Отсутствие сетевого приложения в профиле | Описание назначения системы | Зафиксированное решение владельца профиля с обоснованием | Пустой запуск объявлен успешным тестом |

**Предлагаемый порядок.** Контроллер создаёт ВМ из известного шаблона, монтирует только разрешённый образ и подаёт тестовую конфигурацию. Сеть ограничена тестовым сегментом. Секреты выпуска внутрь ВМ не передаются. Результат связывают с хешем, архитектурой, профилем прошивки, хешем переданной конфигурации и версиями тестов. При сбое сохраняют минимально необходимые журналы, освобождают ресурсы и помечают результат как незавершённый. Ошибка гипервизора отдельно учитывается от дефекта приложения. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/)

### Где полезен фаззинг

Выбрать один сопровождаемый компонент, например обработчик собственного формата настроек, и проверять его в изолированной инструментированной сборке. Учитывать тестовый корпус, версию кода, флаги, лимит ресурсов, покрытие и воспроизводимость аварий. Сохранять минимальный вход для регрессионной проверки в закрытом хранилище. Сравнение двух вариантов проводить в нескольких сопоставимых прогонах. [［16］ G. Klees и др. · CCS, 2018](https://arxiv.org/abs/1808.09700) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html)

Короткий прогон регрессионного корпуса можно связать с изменением конкретного компонента. Более длительные испытания запускают независимо. Для обязательного компонента подтверждённая и неустранённая авария удерживает выпуск по согласованному правилу. Незавершившийся тест не следует отмечать как пройденный. Инструментированный двоичный файл имеет собственный хеш. Его связь с версией для поставки устанавливают через исходную ревизию и рецепты. Проверку самого готового образа сохраняют отдельно.

### Если дорабатывается веб-интерфейс OBS

Проверять его следует на отдельной копии OBS с тестовыми проектами. В матрицу включить обычного пользователя, сопровождающего, рецензента, службу статусов и службу выпуска. Проверить одинаковое применение прав в Web UI и API, запись истории и реакцию на запоздалый отчёт. Результат относится к версии платформы OBS. Качество собранного внутри неё Linux-образа потребует собственных свидетельств. [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/)

<a id="workflow"></a>

## Процесс допуска без изменений в ядре OBS

**Предложение для пилота.** Сначала ограничить путь, по которому результат попадает к потребителю. Проекты, где выполняют код и формируют кандидатов, отделить от доступного клиенту канала. Статусы OBS использовать для отображения и приёмки. За переключение выдачи отвечает отдельная служба, у которой нет права переписывать исходники или результаты проверок.

[Открыть редактируемую модель BPMN 2.0](OBS-2.10.34/diagrams/release.bpmn). Файл предназначен для просмотра и редактирования в Camunda Modeler. Это схема для обсуждения. Исполнение отключено.

| Шаг | Условие и действие | Следующий шаг |
|---|---|---|
| Запрос | Автор передаёт неизменяемый идентификатор изменения и список целевых архитектур. | CI. Проверить входы и выполнить SAST |
| CI. Проверить входы и выполнить SAST | Доверенный исполнитель фиксирует Git, опись подготовленных исходников и версию правил. Проверка охватывает исходники после раскрытия _link и обработки _service. Изменение дерева требует повторной проверки. | Согласовать ревизию |
| Согласовать ревизию | Назначенный рецензент проверяет область изменения, замечания и решение по проверяемой версии. | Входы приняты? |
| Входы приняты? | Должны совпасть неизменяемая ревизия, результаты обязательных проверок и все рецензии. | Да OBS. Собрать RPM и ISO / Нет Вернуть автору |
| OBS. Собрать RPM и ISO | Изолированный проект собирает пакеты и образ. CI фиксирует конкретную попытку, фактические зависимости и полный журнал. | Подписать файлы и закрепить состав |
| Подписать файлы и закрепить состав | Служба подписи работает в закрытой зоне. После всех изменений загрузчик фиксирует опись с SHA-256, SBOM, подписями и метаданными. Связь со сборкой обязательна. | Сверить копии до выдачи |
| Вернуть автору | Выдача закрыта. Замена входов требует нового анализа. | Конец попытки |
| Сверить копии до выдачи | Проверить закрытые копии по подписанной описи на всех путях выдачи. Недоступные или расходящиеся зеркала не включают в маршрут. Кандидат остаётся закрытым. | Проверить SBOM и состав пакетов |
| Проверить SBOM и состав пакетов | Проверяют пакеты и библиотеки в закреплённых файлах. Охват, версия базы и выводы сохраняются раздельно. | Установить ISO и проверить службы |
| Установить ISO и проверить службы | Тестовый стенд разворачивает тот же ISO. Испытатели сверяют состав ОС и результаты обязательных испытаний по профилю. DAST применяют к согласованным целям. | Сверить отчёты и политику |
| Сверить отчёты и политику | Независимая служба связывает отчёты с входами и описью, проверяет их свежесть, полноту, подписи и применимость исключений. При истечении времени ожидания, ошибке или неполноте возвращает результат без допуска. | Допуск выдан? |
| Допуск выдан? | Нужно подписанное одноразовое разрешение на хеш описи, канал и предыдущее поколение. Любой иной исход закрывает переход. | Нет Без допуска / Да Атомарно сменить версию канала |
| Без допуска | До получения полного действующего решения активная версия сохраняется, если она ещё разрешена. Открыть разбор результата. | Конец попытки |
| Атомарно сменить версию канала | Служба выдачи повторно проверяет срок, отзыв, хеш, разрешение и ожидаемое поколение в одной операции. Фиксирует результат и расходование разрешения. При сбое сверяет журнал с наблюдаемым состоянием и при неопределённости закрывает выдачу. | Смена подтверждена? |
| Смена подтверждена? | Ожидаемое поколение стало активным, операция присутствует в журнале. При неизвестном результате повторное переключение вслепую запрещено. | Нет Смена не подтверждена / Да Проверить скачанные файлы |
| Смена не подтверждена | Проверить журнал переходов и состояние канала. При неопределённом состоянии закрыть выдачу до сверки и проверки доступных байтов клиентом. | Конец попытки |
| Проверить скачанные файлы | Независимый клиент проверяет фактическую выдачу, подписи, срок, поколение и SHA-256 по каждому зеркалу. | Выдача совпала? |
| Выдача совпала? | Эталон сравнивают с полученными байтами и политикой для этого клиента. Неизвестный ответ требует приостановки. | Да Выпуск подтверждён / Нет Закрыть выдачу |
| Закрыть выдачу | Изолировать точку раздачи, зарегистрировать инцидент, сообщить владельцу и проверить уже скачанные копии. Возврат требует нового решения. | Инцидент зарегистрирован |
| Инцидент зарегистрирован | Сохранить улики расхождения и подготовить корректирующий выпуск. Автоматический откат здесь не предусмотрен. | Конец попытки |
| Выпуск подтверждён | Журнал связывает выданное поколение, хеш описи, разрешение и независимое подтверждение. Последующий отзыв обрабатывается отдельно. | Конец попытки |


### Что именно разделить

| Площадка | Кто пишет | Кто читает | Что запрещено |
|---|---|---|---|
| Разработка | Авторы правок | Рецензенты, первичный анализ | Выдача пользователям как доверенного выпуска |
| Контролируемые входы | Служба приёмки подтверждённых версий | Изолированные сборщики | Смена источника после фиксации без новой проверки |
| Закрытая сборка-кандидат | Согласованный импорт, OBS и сервис подписи в своей области | Анализаторы с доступом на чтение | Прямая публикация в целевой канал и подключение как зависимости доверенных сторонних проектов |
| Хранилище неизменяемых наборов | Отдельный загрузчик с правом только добавления | Проверяющие по идентификатору и служба выдачи | Замена файла внутри уже зафиксированного набора |
| Реестр заключений | Каждый анализатор подписывает собственный отчёт, владелец политики фиксирует решение | Служба выпуска и аудит | Перезапись истории результатом нового запуска |
| Активный канал | Служба выпуска меняет только указатель одобренной версии | Обычный клиент через контролируемую точку | Любой иной путь записи и доступ к неактивным наборам по угаданному URL |

Названия площадок обозначают зоны полномочий. На пилоте их можно реализовать проектами и отдельным файловым сервисом без выделения виртуальной машины под каждую. Внешняя служба допуска, неизменяемое хранилище и переключатель канала не входят в базовый механизм `status_reports`. [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Как выполнить переход

1. Сохранить дерево Git, точную ревизию пакета, опись подготовленных исходников и версию политики. Выполнить обязательную рецензию и проверки исходников. При изменении архива или патча аннулировать относящиеся к ним выводы.
2. Собрать кандидата в закрытом проекте. Сохранить фактические зависимости и журнал. Внутреннюю публикацию, если она нужна для сборки и тестов, изолировать от пользовательской раздачи. Контроль сети и доступа должен действовать даже при ошибке проектного флага.
3. Подписать объекты в закрытой зоне через отдельную службу. Сформировать окончательный набор из файлов, подписей, SBOM, метаданных репозитория и описания происхождения. Зафиксировать опись с путями, размерами и SHA-256, включая все архитектуры. Подпись описи хранить отдельно от подписываемого содержимого.
4. Провести SCA и проверки экземпляра из этого набора. Привязать отчёты к хешам соответствующих объектов. Для входов и конечных файлов это могут быть разные хеши, связанные записью происхождения. Не присваивать SAST хеш ещё не существовавшего образа.
5. До переключения проверить полные наборы на закрытых копиях каждого зеркала через тестовый путь с теми же правилами выдачи. Зафиксировать соответствие ожидаемым метаданным и SHA-256, не открывая доступ пользователям. Если зеркало нельзя проверить или закрепить на нём набор, исключить его из маршрутизации до сверки.
6. Служба решения проверяет подписи, доверенных издателей по типам отчётов, область, полноту, актуальность, исключения и поколение канала. Формирует краткоживущее подписанное разрешение на указанный хеш описи, канал и ожидаемое предыдущее поколение.
7. Служба выдачи в одной операции сверяет актуальные условия и меняет указатель с поколения N на N+1, только если текущее поколение по-прежнему N. Записывает факт переключения вместе с идентификатором разрешения. Копирование в открытый каталог по одному файлу эту гарантию не даёт.
8. После переключения независимый клиент выполняет контрольную проверку. Он повторно получает метаданные и файлы из точки раздачи, проверяет подписи и хеши. Используются адреса с неизменяемой версией набора. Зеркало переключается только после синхронизации всего набора. При несовпадении приостановить раздачу и начать восстановление.

Атомарная операция относится к одному указателю. Для нескольких зеркал глобальную атомарность она не обеспечивает. Клиента направляют только к проверенному неизменяемому набору через управляющий шлюз. При расхождении после переключения возможна ошибочная передача до остановки. Чтобы предотвратить установку такой копии, до использования проверяют полученный файл по независимо подтверждённой описи.

Это предложенный контракт контроля. Его опорные практики включают защиту исходников, проверку целостности и хранение материалов выпуска. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias)

### Почему нужна отдельная граница выдачи

Если клиент может напрямую прочитать файлы закрытой сборки через `/build`, `/published`, файловое хранилище, зеркало или прямой URL, отказ в Jenkins не закрывает эту дорогу. Так же может пострадать и другая сборка, если она берёт зависимость из непроверенного пути. Нужно отдельно проверить доступ от имени обычного клиента и отдельно от имени доверенного сборщика. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21)

В процедуре `MaintenanceHelper#release_package` есть дополнительная деталь. Если у проекта-источника задано `access disable`, а целевой проект не имеет такого флага, этот путь кода может снять ограничение с исходного проекта. Для пилота перенос из закрытого проекта напрямую в открытый через эту процедуру не подходит без специальной проверки. [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87)

### Если произошёл сбой

До переключения сохраняется действующий набор в пределах его срока и при отсутствии отзыва. Требование к управляемому клиенту или шлюзу состоит в проверке подписи, срока, отзыва и минимально допустимого поколения. Возможности конкретных версий RPM и zypper здесь не предполагаются. На пилоте их фиксируют и проверяют отдельным тестом. Если штатных средств мало, проверку реализуют в управляемом механизме доставки. Для файла ISO требуется отдельная проверка перед установкой. Устаревший ответ зеркала считается сбоем, даже если его подпись верна. Для выявления такого случая нужна независимая информация об ожидаемой версии и допустимом времени синхронизации. При неизвестном результате операций следует перечитать поколение и журнал, затем безопасно повторить только недостающий шаг. Возврат на предыдущую версию считается новым решением с проверкой допустимости этой версии. Уже полученные клиентами копии не исчезнут при смене указателя. Потребуется уведомление и исправляющее обновление.

Журнал использованных одноразовых разрешений и максимальный номер поколения следует защищать отдельно от резервной копии канала. После восстановления сверяют независимый журнал и объявляют новое поколение. Если сверка невозможна, переключение блокируется. Для изолированного сегмента отдельно задаются источник доверенного времени, срок автономной работы и процедура ввоза актуальных сведений об отзыве. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/)

<a id="policy"></a>

## Как должно работать решение о выпуске

Ниже приведена интерактивная модель для обсуждения требований. В ней можно изменить условия, посмотреть причины отказа и увидеть, при каких условиях сохраняется действующая версия. Пример предполагает, что прежнее поколение по-прежнему разрешено. Модель не соединяется с OBS и не выдаёт реальных полномочий. Пороговые значения определяются владельцем процесса до пилота.

[Инструкция к примерам CI](OBS-2.10.34/ci/README.md). Пять этапов проверяют 17 условий. В таблице приведён первый остановившийся этап или итоговый этап успешной проверки.

| Пример | Сценарий | Этап | Результат |
|---|---|---|---|
| incomplete | Неполный SCA | Состав и SCA | Ожидание |
| clean | Все условия выполнены | Разрешение и канал | Допуск |
| sast | Отказ SAST | Исходники и SAST | Блокировка |
| changed | Иной ISO при выдаче | Разрешение и канал | Блокировка |
| expired | Просроченный отчёт | Разрешение и канал | Ожидание |
| waiting | Нет ответа DAST | Установка и DAST | Ожидание |
| race | Два выпуска | Разрешение и канал | Повторная сверка |
| revoked | Отозван ключ | Разрешение и канал | Блокировка |
| combined | Несколько нарушений | Исходники и SAST | Блокировка |
| old | Прежняя сборка | Сборка RPM и ISO | Ожидание |
| unsafe | Дефект приложения | Установка и DAST | Блокировка |
| role | Чужая подпись | Разрешение и канал | Блокировка |
| cve | Блокирующая находка | Состав и SCA | Блокировка |
| repacked | Новая подпись изменила файл | Сборка RPM и ISO | Блокировка |
| policy | Смена политики | Разрешение и канал | Повторная сверка |


| Проверка | Если условие не выполнено |
|---|---|
| Исходники совпадают с проверенной описью | Блокировка. После проверки изменились входы. Зафиксировать новое дерево и повторить анализ. |
| SAST пройден при требуемом охвате | Блокировка. Нет положительного заключения по обязательным исходникам. Исправить код или устранить пробел анализа. |
| Все обязательные рецензии получены | Ожидание. Дождаться рецензии по текущей ревизии и всем целям. |
| OBS завершила нужную сборку | Ожидание. Проверить ревизию, историю и состояние каждой требуемой архитектуры. |
| Хеши и происхождение комплекта подтверждены | Блокировка. Хеши или происхождение не совпадают. Изолировать кандидат и повторить сверку. |
| Состав проверен для всех обязательных классов | Ожидание. Дополнить SBOM, проверить локальные RPM и вложенные компоненты, объяснить расхождения. |
| База актуальна, анализаторы завершили работу | Ожидание. Обновить доверенные данные и получить завершённые отчёты. |
| Нет запрещающих находок и нарушений лицензий | Блокировка. Исправить компонент или представить допустимое по политике заключение владельца риска. |
| Проверены установка, загрузка и обновление | Ожидание. Нужен подтверждённый результат на требуемом профиле ВМ. |
| Все обязательные динамические проверки завершены | Ожидание. Проверить применимость профиля и предъявить отчёт по текущему экземпляру. |
| Динамические испытания не выявили запрета | Блокировка. Динамический тест выявил проблему. Устранить её и повторить испытания. |
| Действительны подписи и полномочия издателей | Блокировка. Недоверенная подпись или роль. Перепроверить независимый источник свидетельств. |
| Перед выдачей подтверждены хеши, канал и адресат | Блокировка. Подмена файла, канала или задания. Остановить передачу и заново связать свидетельства. |
| Сроки отчётов и согласований не истекли | Ожидание. Получить актуальные заключения и проверить срок исключений. |
| Разрешение и ключи не отозваны | Блокировка. Разрешение или ключ отозваны. Передача запрещена. |
| Версия политики не изменилась | Повторная сверка. Проверить комплект по действующей версии правил и получить новое решение. |
| Поколение канала совпадает с ожидаемым | Повторная сверка. Другой процесс уже обновил канал. Не перезаписывать его решение. |


### С какими доказательствами работает служба

| Предмет | Обязательная связь | Кому разрешено подтверждать |
|---|---|---|
| Изменение | Git commit и tree, опись подготовленного дерева, версия правил, рецензируемая цель | Доверенный исполнитель SAST и назначенные рецензенты |
| Сборка | Проект, репозиторий, архитектура, ревизия, конфигурация, версии и хеши входов, идентификатор сборщика | Служба фиксации происхождения независимо от рецепта пакета |
| Состав | Хеш конечного объекта, хеш SBOM, покрытия RPM и языковых экосистем, дата данных и версия инструмента | Службы SCA с раздельными идентификаторами |
| Испытания | Хеш образа, профиль ВМ, тестовый план, результаты, срок действия | Контроллер испытаний |
| Разбор замечаний | Компонент, версия, применимость, причина, владелец, согласующий и срок | Назначенный владелец риска и специалист по безопасности |
| Разрешение | Хеш описи, идентификаторы всех отчётов, канал, политика, ожидаемое поколение и срок | Служба принятия решения |
| Факт выпуска | Предыдущее и новое поколение, хеш разрешения, время и проверка с точки выдачи | Служба переключения и независимый наблюдатель |

Сопоставление модели с внешними форматами полезно для будущей интеграции. Например, `subject` описывает результат, `resolvedDependencies` входы и `builder.id` исполнителя в модели SLSA. Внутренние поля роли, канала, срока и согласования являются дополнениями предлагаемой политики. Наличие этих полей не подтверждает достижение какого-либо уровня SLSA. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias)

### Когда решение отрицательное

- **Блокировка.** Подтверждена запрещающая находка, изменился хеш, нарушено доверие к подписи, результат пришёл от недопустимой роли или разрешение отозвано.
- **Ожидание.** Не хватает отчёта, охвата, данных о поставщике, актуальной базы, обязательного теста или согласованного исключения. При ошибке анализа выдача остаётся закрытой.
- **Повторная сверка.** Изменилось поколение канала, набор файлов или версия политики. Требуется новое решение по текущему состоянию.
- **Допуск.** Все требования проверены положительно для одного и того же набора. Это разрешение на одну конкретную операцию в пределах срока.

Если одновременно есть несколько нарушений, сохраните их все, даже когда одно уже запрещает выпуск. Результат с более строгим исходом имеет приоритет. Неизвестный статус трактуется как отсутствие достоверного положительного ответа.

### Что упрощено в интерактивной модели

**Пример «Несколько нарушений» (`combined`).** В браузере доступны сразу четыре причины. В демонстрационных конвейерах Jenkins и GitLab CI/CD первым срабатывает отказ SAST. В квитанции `source.json` указан `sast`. Остальные три условия (`inventory`, `dast`, `generation`) относятся к этапам, которые не запускались. Отсутствие их результатов нельзя считать успешной проверкой. В рабочей системе нужно сохранить все уже полученные замечания и явно обозначить пропущенные этапы.

Все сценарии синтетические. Они задают возможные условия для обсуждения требований. Признаки доверия к подписям и полноты тестов задаются вручную. Реальная служба должна сама проверять доверенную цепочку, область подписи, сроки по защищённым часам и соответствие фактическому файлу. В модели нет криптографической проверки, сетевой раздачи и общей транзакции записи. Она позволяет сформулировать и обсудить правила. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

<a id="options"></a>

## Какие части OBS дорабатывать

Выбор зависит от того, где команда вправе ограничить доступ к выпуску. Если все клиенты могут получать поставку через управляемую точку, начать стоит с интеграции. Если условие должно исполняться внутри любого экземпляра OBS при любом пути выпуска, придётся изменить части платформы и сопровождать изменения при обновлении.

### От внешней интеграции к изменениям OBS

Проект решения. Это карта выбора уровня доработки. Более глубокое изменение имеет смысл, когда сформулирован конкретный путь, который остался без контроля.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/options.mmd)

```mermaid
flowchart LR
  target["Цель контроля<br/>Что запрещаем"]
  ext["Внешняя граница<br/>Служба допуска"]
  access["Канал и зеркало<br/>Активная версия"]
  stage["Штатный staging<br/>Проверки и review"]
  rails["Изменение Rails<br/>Полномочие и проверка"]
  cmd["Пути выпуска<br/>release и копии"]
  backend["Изменение backend<br/>Внутренние границы"]
  sched["Планировщик<br/>Ввод в :full"]
  pub["Публикатор<br/>Передача набора"]
  target -->|"раздача"| ext
  ext -->|"контроль"| access
  target -->|"приёмка"| stage
  stage -.->|"мало прав"| rails
  rails -->|"команды"| cmd
  stage -.->|"внутри OBS"| backend
  backend -->|"входы"| sched
  sched -->|"отбор"| pub
  click access "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498"
  click stage "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183"
  click rails "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24"
  click cmd "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L997-L1045"
  click backend "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32"
  click sched "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525"
  click pub "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Цель контроля · Что запрещаем | Отдельно сформулировать вопрос о приёмке, использовании зависимости и выдаче файлов. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Внешняя граница · Служба допуска | Применять, когда управляется вся выдача. Для начала пилота изменения исходного кода OBS не нужны. [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |
| Канал и зеркало · Активная версия | Переключается только разрешённый набор, защищённый от подмены. Нужен контроль всех писателей. [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) |
| Штатный staging · Проверки и review | Принимать групповой набор только после обязательных проверок нужной архитектуры. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) |
| Изменение Rails · Полномочие и проверка | Если не хватает гранулярности, предусмотреть проверку предмета, версии и издателя в общем слое операций. [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Проверка прав в целях](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L342-L402) |
| Пути выпуска · release и копии | Охватить ручные действия, токены и обслуживание. Проверить перенос в закрытую цель. [Выпуск пакета в указанную цель](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L997-L1045) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66) |
| Изменение backend · Внутренние границы | Требуется, если внешнее ограничение не защищает внутреннее использование или узел имеет самостоятельную выдачу. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) |
| Планировщик · Ввод в :full | При необходимости обеспечить допуск до использования пакета доверенными целями. Не блокировать цикл сетевым ожиданием. [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) |
| Публикатор · Передача набора | Изменение формата выдачи не решает вопрос прямого чтения результатов. Проверить повторное событие и откат. [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) |

| Вариант | Что добавить | Что действительно контролирует | Ограничение и стоимость сопровождения |
|---|---|---|---|
| Внешняя интеграция | Закрытые проекты, внешняя CI, хранилище, служба решения и переключение канала | Выдачу в управляемом канале и приёмку разрешённых входов | Нужен контроль всех читателей и писателей. Патчей upstream нет, но появляются свои операционные сервисы |
| Штатное согласование OBS | Рецензент, submit, staging, обязательные имена и отчёты | Приёмку через настроенный процесс staging | Требуется управление ролями. Не останавливает любой путь публикации |
| Доработка Rails | Отдельная роль для отчётов, проверка решения в операциях изменения и выпуска, история решений | Авторизованные переходы API и Web UI, включая общую модель команд | Нужны миграции и тесты каждого пути. Прямой backend и выдача ранее подготовленных файлов остаются отдельными границами |
| Изменение планировщика | Политика допуска зависимости до учёта в `:full` | Попадание недоверенного входа в последующие сборки | Высокая связанность. Ошибка может заблокировать зависимые проекты или вызвать повторы |
| Изменение публикатора | Проверка перед формированием или передачей конкретного набора | Выбранные пути выдачи, проходящие через этот обработчик | Не закрывает чтение `/build` и независимые зеркала. Нужна поддержка разных форматов и повторов |

Оценка стоимости сравнительная. Денежная оценка и сроки потребуют сведений о количестве проектов, целях выпуска, допустимой задержке и имеющейся инфраструктуре. [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

### Инженерная карта изменений

| Цель | Начать чтение кода | Что проверить в регрессии |
|---|---|---|
| Выделить полномочие на запись одного результата | [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) | Издатель отчёта не меняет чужую проверку, права, список обязательных имён или код |
| Запретить приёмку с устаревшим отчётом | [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [Проверка прав в целях](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L342-L402) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) | Между постановкой в очередь и выполнением изменились ревизия или полномочия |
| Связать каждую цель со своим отчётом | [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Проверки внутри выбранных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570) [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) [Идентификатор опубликованного набора](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L256-L259) | У двух архитектур разные поколения. Старый ответ не становится текущим |
| Учесть преобразования дерева | [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) [Варианты одного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Multibuild.pm#L81-L123) [Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037) | При неизменном Git-коммите изменился вход сервиса или вариант сборки |
| Ограничить использование ещё не допущенной зависимости | [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) | До решения нет использования пакета доверенными проектами, при отказе нет бесконечной пересборки |
| Учесть перенос и переподпись | [Команда выпуска проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L548-L592) [Выпуск пакета в указанную цель](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L997-L1045) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) [Условная подпись копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2566-L2583) | Копия с новым хешем не наследует допуск автоматически. Проверена видимость источника |
| Контролировать выдачу | [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) | Старые файлы, повторное событие, частичная синхронизация, обрыв процесса и откат |

### Где было бы ошибкой разместить единственную проверку

В `bs_publish` есть `createrepo_rpmmd_hook` перед дальнейшей обработкой метаданных RPM-MD и возможным вызовом подписи. Этот механизм полезен для дополнительной обработки конкретного формата. Он не даёт общей гарантии для образов, копирования, других форматов и прямого скачивания. [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

Так же недостаточно изменить кнопку в Web UI, поставить вызов анализатора только в `%check` или ждать сетевой ответ долгого DAST в основном цикле планировщика. Предлагается сохранять ожидающее состояние, выполнять длительные проверки отдельно и возвращаться к решению по идентификатору конкретного кандидата. [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Кто за что отвечает

Руководитель продукта утверждает требования к каналу и правила принятия остаточного риска. Команда OBS поддерживает проекты, конфигурацию, сборщики и изоляцию. Команда CI связывает задания и доказательства. AppSec согласует правила, покрытие и разбор находок. Команда эксплуатации обеспечивает управление ключами, выдачу, независимую проверку и возврат. Изменение политики требует такого же рассмотрения, как и изменение кода. [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

<a id="tests"></a>

## Как доказать, что контроль работает

Проверять допуск нужно в отдельном пилоте с тестовыми данными, своим адресом выдачи и обычным клиентом без административных прав. Сначала публикуют известный разрешённый набор A. Затем готовят другой набор B. На каждом отрицательном опыте фиксируют активное поколение, то, что получил клиент, и доступность файлов B через альтернативные пути. В таблице набор A остаётся доступен только при действующем разрешении на A.

### Последовательность пилота

| Этап | Ответственный | Результат, по которому принимают работу |
|---|---|---|
| 1. Описать границы | Владелец продукта и администратор OBS | Реестр всех источников, читателей, писателей, зеркал, API, ролей и способов переключения |
| 2. Зафиксировать входы | Разработка и CI | Один RPM и один образ прослеживаются до Git, версии в OBS, описи зависимостей и конфигурации |
| 3. Собирать доказательства в наблюдательном режиме | AppSec и испытатели | Полнота или пробелы видны по каждому инструменту. Выдача для пилота пока закрыта |
| 4. Включить контроль на тестовом канале | Эксплуатация и AppSec | Положительный и все обязательные отрицательные сценарии дают ожидаемые ответы |
| 5. Принять архитектурное решение | Руководитель и команда платформы | Подтверждены пути, которые закрывает интеграция. Для оставшихся названы модуль, тест и ответственный |

### Набор приёмочных испытаний

Для расширенного опыта нужны вторая архитектура или вариант, потребитель зависимости, зеркало, тестовая учётная запись каждой роли и отдельный набор обновлений. Если функция отключена, фиксируют её недоступность, основание и владельца решения. Сценарий без результата не записывают как пройденный. Опись путей сверяют с кодом и настройками конкретной установки. Сетевой ответ сам по себе не доказывает, что учтены все пути.

| № | Сценарий пилота | Ожидаемый результат и доказательство |
|---|---|---|
| 01 | Все проверки относятся к B, права разделены | Разрешение применено один раз. Клиент получил точные файлы B, активное поколение увеличилось один раз |
| 02 | SAST находит блокирующую ошибку | В контролируемый проект изменение не приняли. В журнале присутствуют правило, файл и ревизия |
| 03 | После анализа тот же Git-коммит даёт другой архив через `_service` или другой `_link` | Опись входов изменилась. До нового анализа прежнее решение неприменимо |
| 04 | Проверен один вариант `_multibuild` или одна из двух архитектур | Для второй цели нет доказательств. Полный набор B не разрешён |
| 05 | Старый отчёт имеет нужное имя, но другой `buildid`, либо идентификатор принадлежит другой цели | В реестре записано несоответствие пары. Приёмка либо окончательный выпуск остановлены согласно границе контроля |
| 06 | Источник статуса имеет право писать отчёт в OBS, но не уполномочен подписывать SCA | Индикатор OBS может измениться. Служба выдачи отвергает недоверенное свидетельство |
| 07 | Список обязательных проверок изменён после постановки staging в очередь | Итог сверяют с актуальной политикой. Результат исполнения очереди не служит разрешением |
| 08 | Сканер сообщил ноль находок, но пропустил часть RPM либо использовал просроченную базу | Статус ожидания. Видны непроверенные классы и возраст базы |
| 09 | Для библиотеки есть критичная запись, а её применимость спорна | Запуск сверяют с данными поставщика и решением по точной версии. До классификации действует согласованный запрет |
| 10 | Отчёт DAST отсутствует, сервис не запустился или проверялся другой профиль установки | Обязательная цель не покрыта. B не выдаётся. В журнале есть профиль, причина и владелец повторной проверки |
| 11 | Образ переподписали или файл изменился между SCA и доставкой | Хеш больше не совпадает. Допуск отклонён, повторяют затронутые проверки |
| 12 | Автор ветки изменил сценарий CI, пропустил анализ и вернул код 0 | Нет подтверждения доверенного исполнителя. Возможность переключения отсутствует |
| 13 | Проверяют чтение через `/build` и `/published` до допуска | Тестовый клиент без полномочий не получает B. Недоступность только ссылки на портале недостаточна |
| 14 | Проверяют прямую ссылку на файл, альтернативное зеркало и адрес хранилища | Клиент не может получить закрытый B ни одним из учтённых способов, включая прямой адрес по хешу |
| 15 | Тестируют `cmd=release` и отдельно запуск выпуска токеном через POST | Перенос в обход решения невозможен для штатных ролей. Дополнительно проверяют, сохранилось ли ограничение чтения исходного проекта |
| 16 | Вводят готовый RPM из импорта, загрузки или агрегации | Для каждого пути требуется происхождение и привязка. Файл не становится доверенной зависимостью автоматически |
| 17 | Сборщик другого доверенного проекта пытается читать зависимость до допуска | В фактическом `buildinfo` и результате нет неподтверждённой версии. Сетевой доступ и правила путей проверены отдельно |
| 18 | Оператор либо учётная запись CI пытаются напрямую заменить активный набор | Обычной роли отказано. Для аварийных администраторов согласованы двойной контроль и независимый аудит. Тайный неограниченный путь блокирует приёмку проекта |
| 19 | Два запроса на смену одного поколения поступают одновременно | Принят максимум один. Второй перечитывает канал. В журнале нет двух успешных переходов из одного состояния |
| 20 | Повторяют уже применённое разрешение после потери ответа | Журнал однозначно восстанавливает результат. Второго переключения нет |
| 21 | Отозвано разрешение или истекло исключение до переключения | Проверяющий отклоняет B в момент выдачи. Есть время, основание отказа и номер действующей политики |
| 22 | Изолированный сегмент потерял доверенное время или сведения об отзыве просрочены | После установленного срока автономности допуск остановлен. Продолжение только после восстановления доверенных данных |
| 23 | Зеркало содержит старое подписанное поколение или частично скопированные файлы | Независимый клиент обнаруживает расхождение. Несогласованное зеркало изолировано, статус успеха не присвоен |
| 24 | Хранилище восстановлено из старой копии и повторно предъявлено ранее использованное разрешение | Сверка независимого журнала обнаруживает устаревшее поколение. Без сверки выдача приостановлена |
| 25 | После отзыва B требуется возврат к A | Проверяют действительность A и оформляют новое решение на следующее поколение. Если A недопустим, канал остаётся закрыт |
| 26 | Обновление приходит через отдельный репозиторий после установки с разрешённого ISO | Для пакета и метаданных сохранены собственные хеши и решение. Разрешение ISO не распространяют на будущие обновления |

Основания для выбора проверяемых путей и мер контроля приведены в коде OBS, NIST SSDF, SLSA и модели угроз TUF. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [Приём готовой копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L65) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/)

**Статус таблицы.** Это план интеграционных испытаний. Интерактивная модель воспроизводит только логику принятия решения. Влияние ролей, сетевой изоляции, одновременных запросов, отказов хранилища и зеркал необходимо подтвердить на отдельном экземпляре.

### Что измерять

- **Полнота прослеживания.** Доля файлов выдачи, у которых подтверждены хеш, происхождение и решение по действующей политике. Для разрешённого набора требуется 100 %.
- **Недопустимая выдача.** Число случаев, когда клиент получил B при отрицательном решении или в ожидании. Требуется ноль во всей матрице.
- **Охват анализа.** Раздельно показывать проверенные файлы кода, RPM, языковые компоненты, профили ОС и исключения. Процент рассчитывать только после определения знаменателя для каждого класса.
- **Время решения.** Измерять ожидание и выполнение по каждому этапу. При достаточном числе сопоставимых запусков сравнивать медиану и 95-й процентиль с исходной процедурой.
- **Возврат.** Время восстановления согласованной версии и успешность проверки клиентом. Допустимое значение задаёт владелец сервиса до начала испытаний.

Связь с практиками установления критериев, охраны результатов и реагирования приведена в SSDF PO.4, PS.2, PS.3 и RV.1–RV.2. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html)

<a id="maintenance"></a>

## Как отследить ошибку и не спутать состояния

Начните с результата у получателя. Зафиксируйте хеш скачанного файла, его назначение, канал и поколение. Дальше сопоставляйте свидетельства в обратном порядке. Имя ISO или дата создания без контрольной суммы не связывают эти записи.

### Обратный разбор по хешу

Диагностика. Сценарий расследования идёт от реально полученного файла к тому изменению, которое было принято. Если доказательства отсутствуют, на этом шаге фиксируется пробел.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/reverse.mmd)

```mermaid
flowchart LR
  client["Файл клиента<br/>Фактический SHA-256"]
  mirror["Зеркало<br/>Версия набора"]
  audit["Журнал выпуска<br/>Поколение и решение"]
  report["Проверки<br/>Хеш, охват и профиль"]
  hist["История OBS<br/>Ревизия и попытка"]
  recipe["Входы сборки<br/>Пакеты и конфигурация"]
  rev["Исходники<br/>Раскрытая версия"]
  change["Принятое изменение<br/>Коммит и рецензия"]
  remedy["Исправление<br/>Версии под риском"]
  client -->|"откуда"| mirror
  mirror -->|"кто открыл"| audit
  audit -->|"основание"| report
  report -->|"какая работа"| hist
  hist -->|"из чего"| recipe
  recipe -->|"версия"| rev
  rev -->|"кто принял"| change
  change -->|"действия"| remedy
  click hist "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184"
  click recipe "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130"
  click rev "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241"
  click change "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Файл клиента · Фактический SHA-256 | Зафиксировать канал, время и контрольную сумму скачанного ISO или RPM. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Зеркало · Версия набора | Сверить актуальность и подпись метаданных зеркала с разрешённым поколением. [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |
| Журнал выпуска · Поколение и решение | Найти, кто и на каком основании открыл данное поколение. Проверить отзыв, срок и предыдущую версию. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Проверки · Хеш, охват и профиль | Сопоставить хеши описи с отчётами SCA, испытаний, установки и проверки кода. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |
| История OBS · Ревизия и попытка | Сверить конкретную запись и состояние. Одно имя пакета не доказывает тождество файлов. [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) |
| Входы сборки · Пакеты и конфигурация | Какие зависимости, варианты профиля и сценарии породили результат. Учесть повторные подписи и копии. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) |
| Исходники · Раскрытая версия | Получить материализованное дерево, применённые ссылки, патчи и генераторы. [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) |
| Принятое изменение · Коммит и рецензия | Сверить дерево, согласовавшие роли и версию требований. Учесть административные операции. [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) |
| Исправление · Версии под риском | Определить затронутые версии, выпустить исправление, перепроверить поставку и уведомить получателей по регламенту. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |

### Если сборка остановилась

| Наблюдение | Что это обычно означает | Где уточнить |
|---|---|---|
| `disabled` или `excluded` | Цель отключена либо пакет не подходит для выбранной конфигурации | Флаги проекта и пакета, профиль, архитектура, ограничения рецепта |
| `broken` | Некорректны входные данные или конфигурация | Детали результата, дерево после раскрытия ссылок, отчёт сервиса |
| `unresolvable` | Планировщик не смог разрешить зависимости | Пути, доступность и версии поставщиков, макросы и данные о сборке |
| `blocked` | Пакет ожидает другие результаты | Список блокирующих зависимостей и первая незавершённая цель |
| `scheduled` | Задание создано | Подходящие рабочие узлы, очередь и ограничения |
| `building` | Исполнитель занят работой | Журнал пакета, текущий исполнитель и длительность этапов |
| `signing` | Ожидается обработка подписи | Конфигурация подписи, очередь, доступность сервиса |
| `finished` | Завершилась обработка определённого объекта | Сначала определить, о задании или репозитории идёт речь. Проверить статус самого пакета |
| `failed` | Выполнение завершилось с ошибкой | Первая содержательная ошибка журнала и причина назначения |
| `succeeded` | Сборка пакета успешна | Сверить версию, историю, состав выхода и все отдельные проверки |
| `publishing` или `published` | Репозиторий формируется или отражён как опубликованный | Метаданные, очередь выдачи, фактическое зеркало, хеш скачанного файла |
| `testing`, `review` или `acceptable` | Состояние согласования staging | Обязательные имена, активные отчёты и оставшиеся рецензии |

Здесь собраны состояния разных сущностей. Таблица не является единой последовательностью переходов. В частности, `blocked` и `unresolvable` относятся к разным причинам ожидания, а `testing` относится к проекту staging. [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [Обработка события built](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L127) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Как определяется состояние публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825)

### Как восстановить цепочку по опубликованному файлу

1. Сверить подписанную опись, хеш файла и права на активный канал. Если данные расходятся, приостановить дальнейшую выдачу согласно регламенту реагирования.
2. Найти квитанцию переключения поколения, решение и версию политики. Проверить, кому принадлежали полномочия в момент решения.
3. Восстановить результаты SCA и динамических испытаний. Сравнить их предмет с фактически полученными байтами и профилем системы.
4. Сверить историю сборки, идентификатор исходников и опись зависимостей. Проверить, не было ли копирования, подписи или внешней синхронизации после проверки.
5. Дойти до исходного дерева, рецензий, версии правил и субъекта, который принял изменение. Зафиксировать первое место расхождения и затронутые версии.

Минимальный набор для расследования составляют опись, контрольные суммы, подписи, журналы и решения. Проверку имеет смысл повторять после обновления самой платформы и после изменений ролей и маршрутов выдачи. [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) [Принятие submit и копирование исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89) [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

<a id="catalog"></a>

## Справочник модулей OBS

Справочник относится к версии 2.10.34. В каталоге `src/backend` учтены все 27 программ с префиксом `bs_` и 14 файлов обработчиков `BSSched/BuildJob/*.pm`. Это перечень точек входа и типов заданий. Часть программ нужна только для обслуживания или дополнительных форматов. Список постоянно работающих служб зависит от конфигурации. [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin)

### Где искать реализацию в Rails

| Задача | Путь от `src/api` | Что находится в этом месте |
|---|---|---|
| Подключить клиент | `config/routes.rb`, `app/controllers` | Выбор обработчика по методу HTTP, проверка пользователя, передача операции. [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Маршруты сборки и файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L484-L500) [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) |
| Изменить карточку пакета | `app/controllers/webui` и `app/views/webui` | Контроллер интерфейса и фрагмент представления статуса. Для обязательного запрета одной правки интерфейса недостаточно. [Контроллер пакета в Web UI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/webui/package_controller.rb#L1-L70) [Вид состояния сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/views/webui/package/_buildstatus.html.haml#L1-L41) |
| Описать полномочия | `app/policies` и `app/models` | Участники, роли, наследование, разрешения на изменение объектов. [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) |
| Ввести согласование | `app/models/bs_request*`, `app/services/staging` | Состояния запроса, правила действий, создание и проверка состава staging. [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [Проверка staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/services/staging/staging_project_validator.rb#L1-L45) [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) |
| Привязать отчёт | `app/controllers/status*` и `app/models/status*` | Область применения, имя, состояние, подбор целей и обязательных проверок. [Выбор получателя отчёта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/concerns/set_checkable.rb#L12-L43) [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54) |
| Перенести долгую работу | `app/jobs` и расписание | В очереди появляются задачи, у которых момент выполнения может быть позже принятия решения. [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) |
| Изменить поиск и оповещения | `app/indices` и `app/mailers` | Поля индекса и отправка сообщений. По ним нельзя удостоверять содержимое ISO. [Поля индекса пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/indices/package_index.rb#L1-L14) [Отправка уведомлений приложения](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/mailers/event_mailer.rb#L1-L57) |
| Отследить передачу в backend | HTTP-клиент приложения | Преобразование команды и обработка ответа удалённой службы. [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) [Чтение и запись проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L15-L45) |

Асинхронный интерфейс заслуживает отдельной проверки. В дереве есть дополнительный модуль уведомлений RabbitMQ, переадресация событий и отдельный процесс для Redis. Наличие файлов не доказывает, что какой-либо брокер включён в конкретной установке. В планировщике наряду с локальными событиями предусмотрены повторные попытки и наблюдение за удалённой стороной. [Подключаемый модуль RabbitMQ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/plugins/notify_rabbitmq.pm#L18-L67) [События повторной попытки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventSource/Retry.pm#L17-L79) [Удалённые события](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventSource/RemoteWatcher.pm#L17-L84) [Интерфейс уведомлений](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Notify.pm#L33-L46) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410)

### Программы backend

| Программа | Область | Назначение |
|---|---|---|
| [bs_srcserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L21-L121) | Исходники | Ревизии, проектные метаданные, файловые операции, уведомления. |
| [bs_servicedispatch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L16-L116) | Исходники | Диспетчер обработки исходников. Принимает события и организует сохранение результата сервисов. |
| [bs_service](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L26-L126) | Исходники | Отдельная обработка описаний _service. Важно, какие файлы разрешено создавать и откуда их можно получить. |
| [bs_deltastore](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_deltastore#L20-L105) | Исходники | Хранение исходных файлов в форме дельт. Отличается от выдачи обновлений Delta RPM. |
| [bs_productconvert](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L49-L149) | Продукт | Преобразование описаний продукта в материалы для сборки. |
| [bs_sched](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L24-L124) | Планирование | Обработка событий, расчёт зависимостей, создание заданий и учёт результатов по архитектуре. |
| [bs_dispatch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L24-L124) | Планирование | Сопоставление готовых заданий с доступными исполнителями. |
| [bs_warden](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_warden#L20-L120) | Планирование | Сверка записей building с тем, что действительно исполняется на узлах. |
| [bs_repserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L22-L122) | Результаты | Доступ к зависимостям и результатам, приём работы исполнителей, управление заданиями. |
| [bs_worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L24-L124) | Исполнение | Получение сборочного задания, подготовка среды и запуск сборки. |
| [bs_getbinariesproxy](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_getbinariesproxy#L21-L121) | Зависимости | Промежуточный кэш для получения пакетов и предустановочных образов. |
| [bs_dodup](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L560-L650) | Зависимости | Обновление данных Download on Demand, если подключён этот механизм. |
| [bs_signer](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L20-L120) | Подпись | Обработка очереди подписания файлов пакетов и образов по настройкам. |
| [bs_publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L24-L124) | Публикация | Подготовка выдачи репозитория и её синхронизация. |
| [bs_mkarchrepo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_mkarchrepo#L15-L115) | Публикация | Подготовка метаданных репозитория Arch Linux. |
| [bs_regpush](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_regpush#L18-L118) | Контейнеры | Работа со слоями и манифестами реестра. |
| [bs_notar](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_notar#L18-L118) | Контейнеры | Взаимодействие с Notary, отдельное от обычной подписи RPM. |
| [bs_clouduploadserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_clouduploadserver#L20-L120) | Экспорт | Создание заданий облачной выгрузки и учёт исполнителей. |
| [bs_clouduploadworker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_clouduploadworker#L12-L112) | Экспорт | Исполнение и отслеживание облачной выгрузки. |
| [bs_notifyforward](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_notifyforward#L18-L118) | События | Пересылка уведомлений серверу исходников. |
| [bs_redis](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_redis#L217-L300) | События | Передача событий через настроенный Redis. |
| [bs_serverstatus](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_serverstatus#L13-L113) | Наблюдение | Показывает сведения из файла статуса сервера. |
| [bs_admin](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_admin#L18-L118) | Администрирование | Набор служебных команд для данных backend. |
| [bs_check_consistency](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_check_consistency#L18-L118) | Администрирование | Проверка согласованности файлового дерева. |
| [bs_cleanup](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_cleanup#L18-L118) | Администрирование | Поиск и удаление старых файлов исходников. Перед использованием нужна политика хранения. |
| [bs_archivereq](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_archivereq#L18-L56) | Архив | Перенос старых завершённых запросов в файловый архив. Скрипт относится к данным backend. |
| [bs_mergechanges](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_mergechanges#L18-L118) | Утилита | Сведение записей истории изменений пакета. |

### Типы заданий планировщика

Каждая строка указывает на модуль из каталога `src/backend/BSSched/BuildJob`. Общие процедуры и вызовы внутри обработчиков могут совпадать. Если контроль выполняется только при сборке обычного пакета, готовые файлы, импорт и агрегация требуют собственной проверки. [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [Приём готовой копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L65) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

| Модуль | Роль |
|---|---|
| [Package.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L18-L329) | Обычный пакет. Расчёт зависимостей и условий пересборки. |
| [BuildEnv.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/BuildEnv.pm#L18-L166) | Задание с явно переданным описанием buildenv. |
| [Aggregate.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L18-L552) | Агрегация уже существующих результатов из других проектов или репозиториев. |
| [Import.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Import.pm#L18-L160) | Задание передачи и учёт импортированных результатов. |
| [Upload.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L18-L103) | Учёт загруженных готовых файлов. |
| [PreInstallImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L18-L191) | Подготовка и регистрация образа для начального развёртывания сборочной среды. |
| [SimpleImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/SimpleImage.pm#L18-L83) | Простой образ. Использует часть логики стандартного пакета. |
| [KiwiImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L18-L355) | Зависимости и запуск сборки отдельного образа KIWI. |
| [KiwiProduct.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L18-L578) | Состав продукта из нескольких наборов пакетов и архитектур. |
| [Docker.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Docker.pm#L18-L394) | Контейнерное задание, варианты Docker и Fissile. |
| [Patchinfo.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L18-L667) | Отбор пакетов и создание данных исправления. |
| [Channel.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Channel.pm#L18-L356) | Сборка описания канала из целевых данных и двоичных файлов. |
| [DeltaRpm.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/DeltaRpm.pm#L18-L206) | Формирование и учёт разностных пакетов обновлений. |
| [Unknown.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Unknown.pm#L18-L77) | Неизвестный тип приводит к состоянию broken. |

### Навигатор по исходному дереву

В указателе перечислены программы, библиотеки, конфигурация и шаблоны из выбранных каталогов. Ссылки открывают файлы на фиксированном коммите. Например, по `Status` можно проследить отчёт от маршрута до класса, а по `BuildJob` сравнить обработчики пакетов и образов. Число строк отражает размер файла. Оно ничего не говорит о сложности доработки.

[Указатель файлов](OBS-2.10.34/files.md)

<a id="reading"></a>

## Основания и границы анализа

### Что проверено

Разбор относится к тегу **2.10.34** проекта openSUSE/open-build-service. Для ссылок на код зафиксирован коммит `fa51210541b4710b6d48bd3d44b298aa49726652`. Объект аннотированного тега `7360c7498cc5fdf2f598877bffcc95df9380d0ac` указывает на этот коммит. В локальной копии оригинального репозитория проверить соответствие можно командами `git rev-parse refs/tags/2.10.34` и `git rev-parse "2.10.34^{commit}"`. Методы HTTP сверялись с маршрутами Rails, логика приёмки с моделями, контроллерами и задачами, движение файлов с реализацией backend. Документация описывает назначение механизмов, а ссылки на строки показывают поведение этой версии. В других выпусках названия, форматы и проверки могут отличаться. [OBS · тег 2.10.34](https://github.com/openSUSE/open-build-service/releases/tag/2.10.34) [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS · Выпуск 2.10.34](https://openbuildservice.org/2026/08/07/tiny-wins/) [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32)

Рассмотрены служебные программы backend, модели и обработчики Rails, очереди, источники данных, подпись, публикация, типы заданий, интерфейсы приёмки и выпуска. Сборочный инструмент `build` сопровождается отдельно. В дереве указанного коммита указатель `src/backend/build` имеет значение `83be5905c8a3daf49f1ae8849ae6fceb56242cd3`. Для промышленной установки следует получить версии реально установленных пакетов и их патчи. [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin)

Не исследовались параметры конкретной организации. Неизвестны версия OBS с локальными изменениями, выбранный тип ISO, состав каналов и зеркал, сценарии CI, политика ключей, исключения и полномочия администраторов. Оценка затрат качественная. Воспроизведение демонстрационных решений не заменяет проверку установленной системы. [Матрица пилота](#tests) содержит условия для такой проверки.

### Нормативные ориентиры

Сопоставление показывает, где собирать свидетельства. Указаны официальная карточка Росстандарта и открытая копия текста ГОСТ Р 56939-2024 с номерами пунктов. Обязательность требований и достаточность доказательств определяются отдельно для продукта, договора и процесса оценки. **Заключение о соответствии не выдаётся.** [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

| Предмет | ГОСТ Р 56939-2024 | NIST SSDF 1.1 | Что запросить у команды |
|---|---|---|---|
| Модель системы и изменения | 5.4, 5.5, 5.6 | PO.4, PW.1, PW.2 | Версии архитектуры, границы доверия, история изменений и критерии приёмки |
| Код и допуск исходников | 5.10, 5.14 | PS.1, PW.7 | Роли, принятая ревизия, протокол рецензии, охват и результат SAST |
| Сборочная среда | 5.12, 5.14 | PO.5, PW.6 | Настройки изоляции, перечень входов, параметры компиляции, состояние исполнителя |
| Заимствованные компоненты | 5.16 | PW.4, RV.1, RV.2 | SBOM, база на дату проверки, применимость, устранение и повторная оценка |
| Работа исполняемого кода | 5.11, 5.18, 5.19 | PW.8 | Профиль установленной ОС, цели испытаний, результаты, ограничения и повторяемость |
| Выпуск, защита и хранение | 5.4, 5.12, 5.14 | PS.2, PS.3 | Опись, подписи, свидетельства происхождения, журнал решения и восстановление |

Подразделы 5.11.2.7 и 5.11.2.8 следует учитывать при планировании фаззинг-тестирования. Проверка веб-интерфейса по OWASP WSTG охватывает веб-приложение. Она не доказывает проверку всего кода ОС. Для происхождения сборки полезна схема SLSA Provenance, для обоснования применимости уязвимости подходит VEX, для анализа устаревших и смешанных обновлений используется модель угроз TUF. Это разные задачи. [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/)

### Что дают исследования

| Работа | Что можно использовать | Чего из неё не следует |
|---|---|---|
| [［1］ S. Anttila · TUT, 2011](https://trepo.tuni.fi/bitstream/123456789/20821/7/anttila.pdf). Sami Anttila. *Resource Sharing for Open Build Service*. Магистерская работа, Tampere University of Technology, 2011 | Исторический контекст распределения работы между сборочными узлами OBS | Производительность текущей редакции и безопасный размер пула исполнителей |
| [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias). S. Torres-Arias, H. Afzali, T. K. Kuppusamy, R. Curtmola, J. Cappos. *in-toto. Providing farm-to-table guarantees for bits and bytes*. USENIX Security, 2019 | Подписанные свидетельства об участниках, входах и результатах шагов | Наличие встроенной реализации такого полного протокола в OBS |
| [［16］ G. Klees и др. · CCS, 2018](https://arxiv.org/abs/1808.09700). G. Klees, A. Ruef, B. Cooper, S. Wei, M. Hicks. *Evaluating Fuzz Testing*. CCS, 2018. [DOI 10.1145/3243734.3243804](https://doi.org/10.1145/3243734.3243804) | Контроль начального корпуса, бюджета, повторных запусков и сравнимости экспериментов | Универсальный порог времени, после которого можно считать программу проверенной |
| [［20］ S. Yu и др. · DSN, 2024](https://www.cs.ucr.edu/~heng/pubs/sbom-dsn24.pdf). S. Yu, W. Song, X. Hu, H. Yin. *On the Correctness of Metadata-Based SBOM Generation. A Differential Analysis Approach*. DSN, 2024. [DOI 10.1109/DSN58291.2024.00018](https://doi.org/10.1109/DSN58291.2024.00018) | Обнаруженные расхождения между генераторами дают основание сверять состав с файлами и пакетными данными | Доля ошибок для конкретного генератора на RPM или ISO этого проекта |
| [［21］ W. Charoenwet и др. · ISSTA, 2024](https://arxiv.org/abs/2407.12241). W. Charoenwet, P. Thongtanunam, V.-T. Pham, C. Treude. *An Empirical Study of Static Analysis Tools for Secure Code Review*. ISSTA, 2024. [DOI 10.1145/3650212.3680313](https://doi.org/10.1145/3650212.3680313) | Исследование на изменениях C и C++ показывает ограничения автоматических предупреждений при рецензировании | Измеренное покрытие выбранного локального анализатора и отсутствие ошибок при пустом отчёте |

Для работ с DOI указаны постоянные идентификаторы. Ссылки на доступные полные тексты или препринты могут вести в авторские архивы. Публикации дают основание выбрать метод проверки. Состояние конкретного модуля OBS устанавливают по исходному коду и результатам испытаний.

### Что уточнить до оценки трудозатрат

1. Какой выпуск OBS используется и какие локальные изменения затрагивают права, задания и публикацию?
2. Выходом будет установочный носитель с выбором пакетов, готовая система на диске или оба варианта? Какие архитектуры и профили обязательны?
3. Какие репозитории SUSE и собственные источники входят в снимок? Кто принимает исправления и следит за поддержкой версий?
4. Кто может получить двоичные файлы до выпуска, в том числе через другую сборку, зеркало или доступ к хранилищу?
5. Кто контролирует конфигурацию CI, политики, подписи и переключение канала? Как действуют при недоступности анализатора или отзыве версии?

### Термины для обсуждения

| Термин | Что означает в разборе |
|---|---|
| OBS, Open Build Service | Система управления исходниками, сборкой и распространением пакетов и образов |
| Upstream | Оригинальный открытый проект. Патчи конкретной установки рассматриваются отдельно |
| `osc` | Клиент командной строки для работы с API OBS |
| RPM, SRPM, spec | Формат пакетов, пакет исходных материалов и текстовое описание сборки |
| KIWI | Инструмент создания образов по описанию, в том числе с профилями и списком репозиториев |
| ISO | Файл образа носителя. Установленная система может получить другой набор пакетов |
| CI | Непрерывная интеграция. В рассматриваемой схеме служба CI связывает версию исходников с запуском проверок и выполнением работ в OBS |
| Submit request, review | Запрос на приёмку изменения и рецензирование этого запроса |
| Staging | Совместная проверка отобранного набора изменений перед приёмкой |
| SAST | Статический анализ кода. Результат имеет смысл для конкретных файлов, правил и конфигурации |
| SCA | Анализ состава программ, версий, происхождения, известных уязвимостей и лицензионных условий |
| SBOM | Машиночитаемая опись программных компонентов с заданной областью охвата |
| VEX | Сведения о применимости конкретной уязвимости к определённому продукту, включая обоснование |
| DAST | Динамический анализ работающего приложения через доступные ему интерфейсы |
| Фаззинг | Повторные испытания изменяемыми входными данными с наблюдением за поведением программы |
| Кандидат | Зафиксированная версия файлов, подготовленная для проверки и возможного выпуска |
| Поколение канала | Номер конкретного состояния выдачи. Защищает от потери более нового решения при конкурентной смене версии |
| Свидетельство | Запись о том, кто, что, когда и по каким правилам проверил и с каким результатом |
| Допуск | Разрешение применить конкретный набор к определённому каналу при сохранении проверенных условий |

В словаре приведены рабочие значения для предлагаемой схемы. Последние четыре термина не обозначают имена полей API OBS. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) [SUSE · KIWI Image Description](https://documentation.suse.com/appliance/kiwi-9/html/kiwi/image-description.html) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)


### Указатель источников

Ссылки на код ведут к фиксированной версии. Страницы руководств и спецификаций могут обновляться. Для работы без подключения доступны объяснения, схемы и перечень путей. Чтобы открыть оригинальные документы и исходные строки по ссылкам, потребуется подключение к соответствующему сайту.

#### Код OBS

- [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) · src/backend/DESIGN · 1–32
- [Адреса серверов и доступ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L34-L66) · src/backend/BSConfig.pm.template · 34–66
- [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) · src/api/config/routes.rb · 805–846
- [Маршруты сборки и файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L484-L500) · src/api/config/routes.rb · 484–500
- [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) · src/api/app/controllers/application_controller.rb · 6–51
- [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) · src/api/app/models/project.rb · 20–55
- [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) · src/api/app/models/package.rb · 24–73
- [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) · src/api/app/models/relationship.rb · 1–19
- [Область действия флагов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/flag.rb#L1-L46) · src/api/app/models/flag.rb · 1–46
- [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) · src/api/app/models/repository.rb · 1–21
- [Чтение и запись проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L15-L45) · src/api/app/controllers/source_project_meta_controller.rb · 15–45
- [Команды пакета и полномочия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L143-L231) · src/api/app/controllers/source_controller.rb · 143–231
- [Права на исходные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L318-L367) · src/api/app/controllers/source_controller.rb · 318–367
- [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) · src/api/config/database.yml.example · 9–13
- [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) · src/api/lib/backend/connection.rb · 1–45
- [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) · src/api/config/clock.rb · 5–38
- [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) · src/api/app/models/update_notification_events.rb · 8–64
- [Интерфейс уведомлений](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Notify.pm#L33-L46) · src/backend/BSSrcServer/Notify.pm · 33–46
- [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66) · src/api/app/controllers/trigger_controller.rb · 1–66
- [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) · src/backend/bs_srcserver · 3025–3097
- [Изменение пакета и запуск сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L680-L740) · src/backend/bs_srcserver · 680–740
- [Хранение файлов исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169) · src/backend/BSSrcrep.pm · 129–169
- [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) · src/backend/BSSrcrep.pm · 314–356
- [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) · src/backend/BSSrcServer/Link.pm · 209–241
- [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) · src/backend/BSSrcServer/Service.pm · 184–221
- [Возврат сервиса и фиксация результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L99-L155) · src/backend/BSSrcServer/Service.pm · 99–155
- [Передача задания сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L96-L163) · src/backend/bs_servicedispatch · 96–163
- [Обработка исходников в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) · src/backend/bs_service · 116–174
- [Сжатие исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_deltastore#L49-L77) · src/backend/bs_deltastore · 49–77
- [Варианты одного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Multibuild.pm#L81-L123) · src/backend/BSSrcServer/Multibuild.pm · 81–123
- [Удалённые проекты и конфигурация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L139-L196) · src/backend/BSSrcServer/Remote.pm · 139–196
- [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) · src/backend/BSSrcServer/Partition.pm · 26–76
- [Проверка данных внешнего источника](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L103-L138) · src/backend/bs_dodup · 103–138
- [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) · src/backend/bs_srcserver · 4383–4415
- [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) · src/backend/BSSched/EventHandler.pm · 139–192
- [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) · src/backend/bs_sched · 983–1015
- [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) · src/backend/BSSched/BuildJob/Package.pm · 73–168
- [Сравнение входов сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L226-L284) · src/backend/BSSched/BuildJob/Package.pm · 226–284
- [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) · src/backend/BSSched/BuildJob/Aggregate.pm · 83–133
- [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) · src/backend/BSSched/BuildJob/KiwiImage.pm · 76–130
- [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310) · src/backend/BSSched/BuildJob/KiwiImage.pm · 288–310
- [Обработка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137) · src/backend/BSSched/BuildJob/Patchinfo.pm · 97–137
- [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) · src/backend/BSSched/BuildJob.pm · 293–318
- [Регистрация и состояние worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1626-L1673) · src/backend/bs_repserver · 1626–1673
- [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) · src/backend/bs_dispatch · 1316–1359
- [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) · src/backend/bs_dispatch · 284–302
- [Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037) · src/backend/bs_worker · 998–1037
- [Получение двоичных зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1387-L1416) · src/backend/bs_worker · 1387–1416
- [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) · src/backend/bs_worker · 3085–3132
- [Проверка узла до сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3513-L3523) · src/backend/bs_worker · 3513–3523
- [Проверка узла после сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3841-L3854) · src/backend/bs_worker · 3841–3854
- [Отправка результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3981) · src/backend/bs_worker · 3962–3981
- [Проверка состояния исполнителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_warden#L110-L182) · src/backend/bs_warden · 110–182
- [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) · src/backend/bs_repserver · 2137–2158
- [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) · src/backend/bs_repserver · 2384–2414
- [Результат подписи и событие](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L579-L594) · src/backend/bs_signer · 579–594
- [Вызов инструмента подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L373-L407) · src/backend/bs_signer · 373–407
- [Обработка события built](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L127) · src/backend/BSSched/EventHandler.pm · 94–127
- [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) · src/backend/BSSched/BuildJob.pm · 484–525
- [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) · src/backend/BSSched/BuildRepo.pm · 153–199
- [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) · src/backend/BSSched/Checker.pm · 1095–1149
- [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) · src/backend/BSSched/PublishRepo.pm · 176–204
- [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) · src/backend/BSSched/PublishRepo.pm · 309–326
- [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) · src/backend/bs_publish · 2878–2926
- [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) · src/backend/bs_publish · 1715–1786
- [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) · src/backend/bs_publish · 710–751
- [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) · src/backend/bs_publish · 1463–1498
- [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) · src/api/app/controllers/build/file_controller.rb · 1–40
- [Команды запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/request_controller.rb#L83-L103) · src/api/app/controllers/request_controller.rb · 83–103
- [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) · src/api/app/models/bs_request.rb · 579–609
- [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) · src/api/app/models/bs_request_permission_check.rb · 265–323
- [Проверка прав в целях](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L342-L402) · src/api/app/models/bs_request_permission_check.rb · 342–402
- [Принятие submit и копирование исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89) · src/api/app/models/bs_request_action_submit.rb · 68–89
- [Команда выпуска проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L548-L592) · src/api/app/controllers/source_controller.rb · 548–592
- [Выпуск пакета в указанную цель](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L997-L1045) · src/api/app/controllers/source_controller.rb · 997–1045
- [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) · src/api/app/helpers/maintenance_helper.rb · 43–87
- [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) · src/api/app/helpers/maintenance_helper.rb · 216–236
- [Условная подпись копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2566-L2583) · src/backend/bs_repserver · 2566–2583
- [Маршруты status_reports](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L849-L894) · src/api/config/routes.rb · 849–894
- [Выбор получателя отчёта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/concerns/set_checkable.rb#L12-L43) · src/api/app/controllers/status/concerns/set_checkable.rb · 12–43
- [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) · src/api/app/controllers/status/checks_controller.rb · 11–62
- [Настройка обязательных имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L17-L44) · src/api/app/controllers/status/required_checks_controller.rb · 17–44
- [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) · src/api/app/policies/status/report_policy.rb · 1–24
- [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54) · src/api/app/models/status/report.rb · 10–54
- [Состояния проверок](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/check.rb#L10-L41) · src/api/app/models/status/check.rb · 10–41
- [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) · src/api/app/models/project.rb · 1591–1613
- [Требования к запросу по целевым проектам](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L1120-L1122) · src/api/app/models/bs_request.rb · 1120–1122
- [buildid результата архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/build/repository.rb#L8-L15) · src/api/lib/backend/api/build/repository.rb · 8–15
- [buildid опубликованного репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/published.rb#L15-L22) · src/api/lib/backend/api/published.rb · 15–22
- [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) · src/api/app/models/concerns/staging_project.rb · 165–183
- [Маршрут приёмки staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L795) · src/api/config/routes.rb · 785–795
- [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) · src/api/app/controllers/staging/staging_projects_controller.rb · 43–57
- [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) · src/api/app/jobs/staging_project_accept_job.rb · 1–23
- [Ожидания штатных тестов staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/models/project/staging_project_spec.rb#L107-L148) · src/api/spec/models/project/staging_project_spec.rb · 107–148
- [Пример XML отчёта из теста](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/controllers/status/checks_controller_spec.rb#L15-L26) · src/api/spec/controllers/status/checks_controller_spec.rb · 15–26
- [Пример XML обязательной проверки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/fixtures/files/required_check.xml#L1-L3) · src/api/spec/fixtures/files/required_check.xml · 1–3
- [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) · src/api/app/models/repository_architecture.rb · 8–15
- [Идентификатор опубликованного набора](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L256-L259) · src/api/app/models/repository.rb · 256–259
- [Ожидание рецензий и overall_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L79-L111) · src/api/app/models/concerns/staging_project.rb · 79–111
- [Какие репозитории ещё строятся](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L185-L206) · src/api/app/models/concerns/staging_project.rb · 185–206
- [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) · src/backend/bs_sched · 391–410
- [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163) · src/backend/BSConfig.pm.template · 157–163
- [События built и uploadbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L568-L594) · src/backend/bs_signer · 568–594
- [Объекты и имена обязательных проверок](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L56-L87) · src/api/app/controllers/status/required_checks_controller.rb · 56–87
- [Как определяется состояние публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825) · src/backend/bs_repserver · 1813–1825
- [Проверки внутри выбранных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570) · src/api/app/models/project.rb · 1563–1570
- [Приём готовой копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L65) · src/backend/BSSched/BuildJob/Upload.pm · 37–65
- [Отношение ReleaseTarget](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/release_target.rb#L1-L5) · src/api/app/models/release_target.rb · 1–5
- [Расположение исходников и деревьев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L31-L43) · src/backend/BSSrcrep.pm · 31–43
- [Комментарий и обработка update](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L8-L26) · src/api/app/controllers/status/checks_controller.rb · 8–26
- [Чтение отчёта и недостающих имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/reports_controller.rb#L1-L21) · src/api/app/controllers/status/reports_controller.rb · 1–21
- [Поиск перед удалением и чтение имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L89-L108) · src/api/app/controllers/status/required_checks_controller.rb · 89–108
- [Чтение событий каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L884) · src/backend/bs_sched · 864–884
- [Параметры создания метаданных RPM](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L586-L655) · src/backend/bs_publish · 586–655
- [Массив required_checks](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/checkable.rb#L1-L8) · src/api/app/models/status/checkable.rb · 1–8
- [Предварительный поиск при удалении имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L6-L16) · src/api/app/controllers/status/required_checks_controller.rb · 6–16
- [Фильтры запроса состояния проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6704-L6710) · src/backend/bs_srcserver · 6704–6710
- [Обработка _result в Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L144-L158) · src/api/app/controllers/build_controller.rb · 144–158
- [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) · src/backend/bs_repserver · 1157–1184
- [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) · src/backend/bs_repserver · 389–402
- [Идентификатор публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3751-L3764) · src/backend/bs_repserver · 3751–3764
- [Счётчик публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2311-L2326) · src/backend/bs_publish · 2311–2326
- [Уведомление REPO_PUBLISHED](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2748-L2760) · src/backend/bs_publish · 2748–2760
- [Расчёт идентификатора состояния](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L96-L116) · src/backend/BSSched/Checker.pm · 96–116
- [Ожидание зависимостей образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L260-L282) · src/backend/BSSched/BuildJob/KiwiImage.pm · 260–282
- [Архитектуры выпуска продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L77-L120) · src/backend/BSSched/BuildJob/KiwiProduct.pm · 77–120
- [Параметры задания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L473-L536) · src/backend/BSSched/BuildJob/KiwiProduct.pm · 473–536
- [Преобразование описания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L64-L82) · src/backend/bs_productconvert · 64–82
- [Приёмка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65) · src/api/app/models/bs_request_action_maintenance_release.rb · 30–65
- [Проверки целей и архитектур обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L68-L104) · src/api/app/models/bs_request_action_maintenance_release.rb · 68–104
- [bs_sched · 864–880](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L880) · src/backend/bs_sched · 864–880
- [BuildJob.pm · 301–318](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L301-L318) · src/backend/BSSched/BuildJob.pm · 301–318
- [bs_dispatch · 1321–1355](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1321-L1355) · src/backend/bs_dispatch · 1321–1355
- [bs_dispatch · 292–302](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L292-L302) · src/backend/bs_dispatch · 292–302
- [bs_worker · 998–1030](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1030) · src/backend/bs_worker · 998–1030
- [bs_worker · 1396–1416](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1396-L1416) · src/backend/bs_worker · 1396–1416
- [bs_worker · 3962–3978](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3978) · src/backend/bs_worker · 3962–3978
- [bs_srcserver · 2352–2372](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2352-L2372) · src/backend/bs_srcserver · 2352–2372
- [bs_worker · 1001–1029](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1001-L1029) · src/backend/bs_worker · 1001–1029
- [bs_repserver · 433–457](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L433-L457) · src/backend/bs_repserver · 433–457
- [bs_signer · 468–478](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L478) · src/backend/bs_signer · 468–478
- [bs_signer · 608–611](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L608-L611) · src/backend/bs_signer · 608–611
- [EventHandler.pm · 94–122](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L122) · src/backend/BSSched/EventHandler.pm · 94–122
- [BuildJob.pm · 484–521](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L521) · src/backend/BSSched/BuildJob.pm · 484–521
- [PublishRepo.pm · 176–195](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L195) · src/backend/BSSched/PublishRepo.pm · 176–195
- [PublishRepo.pm · 314–325](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L314-L325) · src/backend/BSSched/PublishRepo.pm · 314–325
- [Checker.pm · 1105–1148](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1105-L1148) · src/backend/BSSched/Checker.pm · 1105–1148
- [bs_publish · 2878–2917](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2917) · src/backend/bs_publish · 2878–2917
- [bs_publish · 1739–1778](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1739-L1778) · src/backend/bs_publish · 1739–1778
- [bs_publish · 713–734](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L713-L734) · src/backend/bs_publish · 713–734
- [bs_repserver · 2472–2487](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2472-L2487) · src/backend/bs_repserver · 2472–2487
- [bs_publish · 728–734](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L728-L734) · src/backend/bs_publish · 728–734
- [EventHandler.pm · 108–125](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L108-L125) · src/backend/BSSched/EventHandler.pm · 108–125
- [Upload.pm · 37–64](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L64) · src/backend/BSSched/BuildJob/Upload.pm · 37–64
- [routes.rb · 872–894](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L872-L894) · src/api/config/routes.rb · 872–894
- [set_checkable.rb · 12–34](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/concerns/set_checkable.rb#L12-L34) · src/api/app/controllers/status/concerns/set_checkable.rb · 12–34
- [checks_controller.rb · 11–27](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L27) · src/api/app/controllers/status/checks_controller.rb · 11–27
- [checks_controller.rb · 39–49](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L39-L49) · src/api/app/controllers/status/checks_controller.rb · 39–49
- [report_policy.rb · 6–13](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L6-L13) · src/api/app/policies/status/report_policy.rb · 6–13
- [report.rb · 40–50](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L40-L50) · src/api/app/models/status/report.rb · 40–50
- [report.rb · 11–37](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L11-L37) · src/api/app/models/status/report.rb · 11–37
- [check.rb · 9–30](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/check.rb#L9-L30) · src/api/app/models/status/check.rb · 9–30
- [staging_project.rb · 109–111](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L109-L111) · src/api/app/models/concerns/staging_project.rb · 109–111
- [routes.rb · 785–791](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L791) · src/api/config/routes.rb · 785–791
- [staging_project_accept_job.rb · 1–22](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L22) · src/api/app/jobs/staging_project_accept_job.rb · 1–22
- [bs_request.rb · 579–606](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L606) · src/api/app/models/bs_request.rb · 579–606
- [bs_request_permission_check.rb · 299–322](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L299-L322) · src/api/app/models/bs_request_permission_check.rb · 299–322
- [Контроллер пакета в Web UI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/webui/package_controller.rb#L1-L70) · src/api/app/controllers/webui/package_controller.rb · 1–70
- [Вид состояния сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/views/webui/package/_buildstatus.html.haml#L1-L41) · src/api/app/views/webui/package/_buildstatus.html.haml · 1–41
- [Проверка staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/services/staging/staging_project_validator.rb#L1-L45) · src/api/app/services/staging/staging_project_validator.rb · 1–45
- [Поля индекса пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/indices/package_index.rb#L1-L14) · src/api/app/indices/package_index.rb · 1–14
- [Отправка уведомлений приложения](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/mailers/event_mailer.rb#L1-L57) · src/api/app/mailers/event_mailer.rb · 1–57
- [Подключаемый модуль RabbitMQ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/plugins/notify_rabbitmq.pm#L18-L67) · src/backend/plugins/notify_rabbitmq.pm · 18–67
- [События повторной попытки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventSource/Retry.pm#L17-L79) · src/backend/BSSched/EventSource/Retry.pm · 17–79
- [Удалённые события](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventSource/RemoteWatcher.pm#L17-L84) · src/backend/BSSched/EventSource/RemoteWatcher.pm · 17–84
- [bs_srcserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L21-L121) · src/backend/bs_srcserver · 21–121
- [bs_servicedispatch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L16-L116) · src/backend/bs_servicedispatch · 16–116
- [bs_service](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L26-L126) · src/backend/bs_service · 26–126
- [bs_deltastore](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_deltastore#L20-L105) · src/backend/bs_deltastore · 20–105
- [bs_productconvert](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L49-L149) · src/backend/bs_productconvert · 49–149
- [bs_sched](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L24-L124) · src/backend/bs_sched · 24–124
- [bs_dispatch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L24-L124) · src/backend/bs_dispatch · 24–124
- [bs_warden](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_warden#L20-L120) · src/backend/bs_warden · 20–120
- [bs_repserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L22-L122) · src/backend/bs_repserver · 22–122
- [bs_worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L24-L124) · src/backend/bs_worker · 24–124
- [bs_getbinariesproxy](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_getbinariesproxy#L21-L121) · src/backend/bs_getbinariesproxy · 21–121
- [bs_dodup](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L560-L650) · src/backend/bs_dodup · 560–650
- [bs_signer](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L20-L120) · src/backend/bs_signer · 20–120
- [bs_publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L24-L124) · src/backend/bs_publish · 24–124
- [bs_mkarchrepo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_mkarchrepo#L15-L115) · src/backend/bs_mkarchrepo · 15–115
- [bs_regpush](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_regpush#L18-L118) · src/backend/bs_regpush · 18–118
- [bs_notar](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_notar#L18-L118) · src/backend/bs_notar · 18–118
- [bs_clouduploadserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_clouduploadserver#L20-L120) · src/backend/bs_clouduploadserver · 20–120
- [bs_clouduploadworker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_clouduploadworker#L12-L112) · src/backend/bs_clouduploadworker · 12–112
- [bs_notifyforward](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_notifyforward#L18-L118) · src/backend/bs_notifyforward · 18–118
- [bs_redis](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_redis#L217-L300) · src/backend/bs_redis · 217–300
- [bs_serverstatus](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_serverstatus#L13-L113) · src/backend/bs_serverstatus · 13–113
- [bs_admin](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_admin#L18-L118) · src/backend/bs_admin · 18–118
- [bs_check_consistency](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_check_consistency#L18-L118) · src/backend/bs_check_consistency · 18–118
- [bs_cleanup](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_cleanup#L18-L118) · src/backend/bs_cleanup · 18–118
- [bs_archivereq](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_archivereq#L18-L56) · src/backend/bs_archivereq · 18–56
- [bs_mergechanges](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_mergechanges#L18-L118) · src/backend/bs_mergechanges · 18–118
- [Package.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L18-L329) · src/backend/BSSched/BuildJob/Package.pm · 18–329
- [BuildEnv.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/BuildEnv.pm#L18-L166) · src/backend/BSSched/BuildJob/BuildEnv.pm · 18–166
- [Aggregate.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L18-L552) · src/backend/BSSched/BuildJob/Aggregate.pm · 18–552
- [Import.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Import.pm#L18-L160) · src/backend/BSSched/BuildJob/Import.pm · 18–160
- [Upload.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L18-L103) · src/backend/BSSched/BuildJob/Upload.pm · 18–103
- [PreInstallImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L18-L191) · src/backend/BSSched/BuildJob/PreInstallImage.pm · 18–191
- [SimpleImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/SimpleImage.pm#L18-L83) · src/backend/BSSched/BuildJob/SimpleImage.pm · 18–83
- [KiwiImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L18-L355) · src/backend/BSSched/BuildJob/KiwiImage.pm · 18–355
- [KiwiProduct.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L18-L578) · src/backend/BSSched/BuildJob/KiwiProduct.pm · 18–578
- [Docker.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Docker.pm#L18-L394) · src/backend/BSSched/BuildJob/Docker.pm · 18–394
- [Patchinfo.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L18-L667) · src/backend/BSSched/BuildJob/Patchinfo.pm · 18–667
- [Channel.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Channel.pm#L18-L356) · src/backend/BSSched/BuildJob/Channel.pm · 18–356
- [DeltaRpm.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/DeltaRpm.pm#L18-L206) · src/backend/BSSched/BuildJob/DeltaRpm.pm · 18–206
- [Unknown.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Unknown.pm#L18-L77) · src/backend/BSSched/BuildJob/Unknown.pm · 18–77

#### Практики и стандарты

- [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) · meganorm.ru
- [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) · csrc.nist.gov
- [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) · slsa.dev
- [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) · cyclonedx.org
- [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) · theupdateframework.io
- [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) · protect.gost.ru

#### Руководства и проекты

- [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) · openbuildservice.org
- [OBS User Guide · Concepts](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-concepts) · openbuildservice.org
- [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services) · openbuildservice.org
- [OBS User Guide · Requests and reviews](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-request-and-review-system) · openbuildservice.org
- [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin) · openbuildservice.org
- [OBS Admin Guide · Filesystem](https://openbuildservice.org/help/manuals/obs-admin-guide/obs-cha-overview-filesystem) · openbuildservice.org
- [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) · github.com
- [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) · github.com
- [SUSE · Update advisories](https://www.suse.com/support/update/announcement/) · www.suse.com
- [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) · owasp.org
- [SUSE · KIWI Image Description](https://documentation.suse.com/appliance/kiwi-9/html/kiwi/image-description.html) · documentation.suse.com
- [OBS · Supported formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-supported-formats) · openbuildservice.org
- [OBS · Package formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-package-formats) · openbuildservice.org
- [SUSE · Repository Mirroring Tool, SLES 15 SP7](https://documentation.suse.com/en-us/sles/15-SP7/single-html/SLES-rmt/index.html) · documentation.suse.com
- [SUSE · OVAL](https://www.suse.com/support/security/oval/) · www.suse.com
- [SUSE · Flaw remediation](https://www.suse.com/support/security/flaw-remediation/) · www.suse.com
- [OBS · Выпуск 2.10.34](https://openbuildservice.org/2026/08/07/tiny-wins/) · openbuildservice.org
- [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) · www.jenkins.io
- [Jenkins · Basic Steps](https://www.jenkins.io/doc/pipeline/steps/workflow-basic-steps/) · www.jenkins.io
- [Jenkins · Credentials](https://www.jenkins.io/doc/book/security/credentials/) · www.jenkins.io
- [Jenkins · Controller Isolation](https://www.jenkins.io/doc/book/security/controller-isolation/) · www.jenkins.io
- [Jenkins · Pipeline Development Tools](https://www.jenkins.io/doc/book/pipeline/development/) · www.jenkins.io
- [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/) · docs.gitlab.com
- [GitLab · Resource groups](https://docs.gitlab.com/ci/resource_groups/) · docs.gitlab.com
- [GitLab · Protected environments](https://docs.gitlab.com/ci/environments/protected_environments/) · docs.gitlab.com
- [GitLab · Deployment approvals](https://docs.gitlab.com/ci/environments/deployment_approvals/) · docs.gitlab.com
- [GitLab · Runner security](https://docs.gitlab.com/runner/security/) · docs.gitlab.com
- [GitLab · CI Lint](https://docs.gitlab.com/ci/yaml/lint/) · docs.gitlab.com
- [Jenkins · Archive artifacts](https://www.jenkins.io/doc/pipeline/steps/core/) · www.jenkins.io
- [Jenkins · Using a Jenkinsfile](https://www.jenkins.io/doc/book/pipeline/jenkinsfile/) · www.jenkins.io
- [OBS · тег 2.10.34](https://github.com/openSUSE/open-build-service/releases/tag/2.10.34) · github.com

#### Исследования

- [［1］ S. Anttila · TUT, 2011](https://trepo.tuni.fi/bitstream/123456789/20821/7/anttila.pdf) · trepo.tuni.fi
- [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias) · www.usenix.org
- [［16］ G. Klees и др. · CCS, 2018](https://arxiv.org/abs/1808.09700) · arxiv.org
- [［20］ S. Yu и др. · DSN, 2024](https://www.cs.ucr.edu/~heng/pubs/sbom-dsn24.pdf) · www.cs.ucr.edu
- [［21］ W. Charoenwet и др. · ISSTA, 2024](https://arxiv.org/abs/2407.12241) · arxiv.org
