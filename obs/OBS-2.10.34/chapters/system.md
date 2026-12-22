<a id="system"></a>

## Как устроен Open Build Service

Open Build Service (OBS) автоматически собирает пакеты, целые репозитории и образы ОС для заданных дистрибутивов и процессорных архитектур и распространяет их. Для сборки OBS нужны исходные файлы пакета, описание сборки (например, spec-файл или описание образа KIWI) и настройки проекта. В результате получаются артефакты сборки: собранные пакеты и образы, метаданные и журналы. Кроме того, OBS ведёт статус сборки каждого пакета. **Порядок сборки задают зависимости между пакетами.** Поэтому одно изменение в пакете может вызвать несколько пересборок. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) [OBS User Guide · Concepts](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-concepts) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Сравнение входов сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L226-L284)

### Службы OBS и движение данных

Оригинальный OBS. Сборочный узел внизу слева возвращает собранные файлы серверу репозиториев. Если нужна подпись, сервер передаёт их службе подписи. Публикацию запускает планировщик.

[Исходная схема Mermaid](../diagrams/system.mmd)

```mermaid
flowchart LR
  users["Разработчик<br/>osc и веб-интерфейс"]
  api["Rails API<br/>Права и операции"]
  sql["База данных<br/>Участники и статусы"]
  src["bs_srcserver<br/>Ревизии и маршруты"]
  service["bs_service<br/>Работа _service"]
  repo["bs_repserver<br/>Сервер репозиториев"]
  sched["bs_sched<br/>Граф зависимостей"]
  dispatcher["bs_dispatch<br/>Выбор сборочного узла"]
  worker["bs_worker<br/>Сборочный узел"]
  publish["bs_publish<br/>Публикатор"]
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
  publish -->|"загрузка"| client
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

| Элемент | Назначение и основание |
|---|---|
| Разработчик · osc и веб-интерфейс | Разработчик через osc или веб-интерфейс читает проект, загружает изменения или создаёт запрос на их принятие (submit request). Каждую операцию OBS выполняет в пределах прав пользователя. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) |
| Rails API · Права и операции | Контроллеры и модели Rails обрабатывают запросы, проверяют права и обращаются к серверной части OBS (backend). [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [Команды пакета и полномочия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L143-L231) |
| База данных · Участники и статусы | Хранит роли участников и объекты приложения, в том числе запросы и проверки. Большие файлы пакетов хранит серверная часть (backend). [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) |
| bs_srcserver · Ревизии и маршруты | Сервер исходных файлов хранит исходные файлы пакетов и конфигурации проектов. Запросы о сборке он передаёт серверу репозиториев нужной секции. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) |
| bs_service · Работа _service | Если у пакета есть _service, задание передаётся службе обработки через bs_servicedispatch. Результат меняет состав исходных файлов пакета. [Передача задания сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L96-L163) [Обработка исходных файлов в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) |
| bs_repserver · Сервер репозиториев | Сервер отдаёт данные для сборки и принимает артефакты сборки. В его секции работают планировщики, по одному на архитектуру. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) |
| bs_sched · Граф зависимостей | Планировщик обрабатывает события, проверяет готовность зависимостей, создаёт задания сборки и учитывает завершённые сборки. [Чтение событий каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L884) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) |
| bs_dispatch · Выбор сборочного узла | Диспетчер просматривает очередь заданий, возможности сборочных узлов и ограничения. Описание задания в XML он отправляет выбранному узлу. [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) |
| bs_worker · Сборочный узел | Сборочный узел (worker) получает исходные файлы пакета и сборочные зависимости, запускает сборку и передаёт результат серверу репозиториев. Подробно обмен показан на схеме «Планировщик и сборочный узел». [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [Получение двоичных зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1387-L1416) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) |
| bs_publish · Публикатор | По событию публикатор готовит к публикации подходящие файлы и метаданные. Будет ли репозиторий доступен пользователям, зависит ещё и от настроек доступа. [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) |
| Клиент обновлений · Метаданные и файлы | Получает пакеты с сервера загрузки или с зеркала. До публикации отдельные артефакты сборки могут скачать через API пользователи с нужными правами. [Передача на сервер загрузки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) |
| Подпись пакетов · bs_signer | Если подпись нужна, служба подписи получает событие от сервера репозиториев и подписывает пакет до того, как его учтёт планировщик. Метаданные подписывает отдельная цепочка. [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [Результат подписи и событие](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L579-L594) |

### Путь одного изменения через службы OBS

Пример: разработчик меняет оформление экрана входа. Через клиент `osc` он отправляет новый файл и правку `.spec`. Сначала Rails проверяет, есть ли у него права на изменение. Сервер исходных файлов записывает новую ревизию пакета. Планировщик решает, нужно ли пересобирать пакет, и определяет, какие сборочные зависимости для этого понадобятся. Диспетчер находит свободный сборочный узел (worker) – машину, на которой OBS запускает сборку. Сборочный узел получает исходные файлы и зависимости, собирает пакет и возвращает результат. Когда OBS учтёт новый пакет, следующая сборка образа KIWI может включить его в образ. KIWI – инструмент, который собирает образ ОС по описанию. [Команды пакета и полномочия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L143-L231) [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130)

| Часть системы | За что отвечает | Что выяснять при разборе инцидента |
|---|---|---|
| Web UI, API и клиент | Доступ и права, описание проекта, запросы на изменение | Кто разрешил изменение и что именно разрешено изменить |
| Сервер исходных файлов | Исходные файлы пакетов и их ревизии, обработка исходных файлов на сервере, передача конфигурации проекта | Какие исходные файлы на самом деле получил сборочный узел |
| Сервер репозиториев и планировщики | Статус сборки по каждой архитектуре, сборочные зависимости (уже собранные пакеты), постановка заданий сборки и учёт их результатов | Какие пакеты повлияли на результат сборки |
| Сборочный узел | Готовит сборочную среду и запускает внешний инструмент `build` по spec-файлу или описанию образа KIWI | Какие исходные файлы и зависимости использовались и что узел вернул |
| Подпись и публикация | Подписывает выбранные пакеты и файлы, строит метаданные репозитория и публикует его | Какие файлы стали доступны и кому |

### Где заканчивается OBS

Исходный код OBS состоит из веб-приложения и API на Ruby on Rails в `src/api`, серверной части (backend) на Perl в `src/backend`, схем данных, средств развёртывания и тестов. Каталог `src/backend/build` – подмодуль Git: он ссылается на отдельный репозиторий инструмента сборки `build`. Версию установленного пакета `build` нужно проверять отдельно. Одинаковая версия OBS не гарантирует, что совпадают и все внешние инструменты. [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132)

`osc` – отдельная клиентская программа. RPM, компиляторы и KIWI работают внутри сборочной среды. Служба хранения ключей подписи, сервер загрузки и зеркала зависят от конкретной установки. К OBS можно подключить конвейер CI на Jenkins или GitLab CI/CD, который управляет порядком заданий, а также инструменты статического анализа кода (SAST) и композиционного анализа (SCA) – проверки заимствованных компонентов на известные уязвимости. Архитектура OBS не определяет, какие именно программы для этого выбрать. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin) [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163)

### Функциональная архитектура подробно

Состав служб, изоляция сборочной ВМ, путь пакета и образа, внешние связи и точки подключения вынесены в отдельный раздел [«Функциональная архитектура»](https://obs.pikov.expert/arch/): семь глав, семь схем, ссылки на строки кода 2.10.34 и отличия ветки 2.11.

### Как читать схемы

Каждая стрелка показывает связь указанного на схеме вида, например вызов, зависимость или переход состояния. Основной путь на схеме – не одна транзакция. Служба отвечает на HTTP-запрос, а остальная работа продолжается в фоне. Нажмите на узел схемы, чтобы увидеть его роль и данные. Если у узла указан источник, откроется ссылка на код, руководство или стандарт. Для обсуждения на экране карту можно развернуть. В текстовой версии рядом с каждой схемой есть таблица связей или пояснения к узлам.

Атлас описывает службы OBS, их хранилища, интерфейсы с внешними программами и места, где принимаются решения. [Каталог](catalog.md) перечисляет все файлы `bs_*` верхнего уровня в `src/backend` для этого тега, обработчики типов сборки и основные части Rails. Место для изменения проще искать по задаче модуля, чем по языку, на котором он написан.
