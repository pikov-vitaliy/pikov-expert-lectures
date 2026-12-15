<a id="system"></a>

## Как устроен Open Build Service

OBS автоматизирует сборку и распространение пакетов, целых репозиториев и образов для заданных дистрибутивов и процессорных архитектур. Входом служат исходники, описание сборки и правила проекта. Результаты включают двоичные файлы, метаданные, журналы и состояние сборки. **Порядок работ определяется зависимостями пакетов.** Поступление одной правки может привести к нескольким пересборкам. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) [OBS User Guide · Concepts](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-concepts) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Сравнение входов сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L226-L284)

### Службы OBS и движение данных

Оригинальный OBS. Исполнитель внизу слева возвращает файлы серверу репозиториев. При необходимости сервер передаёт их на подпись. Публикацию запускает планировщик.

[Исходная схема Mermaid](../diagrams/system.mmd)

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

| Элемент | Назначение и основание |
|---|---|
| Разработчик · osc и Web UI | Клиент читает проект, передаёт изменения или создаёт запрос на их приёмку. Все пользовательские операции должны учитывать его полномочия. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) |
| Rails API · Права и операции | Контроллеры и модели обрабатывают действия, проверяют права и обращаются к backend. [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [Команды пакета и полномочия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L143-L231) |
| База данных · Участники и статусы | Хранит ролевую модель и объекты приложения, включая запросы и проверки. Большие файлы пакетов находятся в backend. [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) |
| bs_srcserver · Версии и маршруты | Общие исходники и конфигурации. Часть запросов относится к сборочным данным и передаётся в выбранную секцию. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) |
| bs_service · Подготовка исходников | При необходимости задание передаётся службе обработки через bs_servicedispatch. Результат меняет фактический состав дерева. [Передача задания сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L96-L163) [Обработка исходников в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) |
| bs_repserver · Секция репозиториев | Сервер получает и выдаёт данные сборки, принимает результаты. В секции с ним работают планировщики по архитектурам. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) |
| bs_sched · Граф зависимостей | Обрабатывает события, определяет готовность, создаёт задания и учитывает завершённые результаты. [Чтение событий каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L884) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) |
| bs_dispatch · Назначение работ | Рассматривает очередь, возможности исполнителей и ограничения. Отправляет XML выбранному узлу. [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) |
| bs_worker · Исполнение build | Получает исходники и зависимости, запускает сборку и передаёт результат серверу репозиториев. Подробный обмен показан на схеме 06 «Работа планировщика и исполнителя». [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [Получение двоичных зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1387-L1416) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) |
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

Каждая стрелка показывает указанную связь, например вызов, зависимость или переход состояния. Операции на одном пути схемы могут выполняться в разных транзакциях. Фоновая работа продолжается после HTTP-ответа. Выберите узел, чтобы увидеть его роль и данные. Если указан источник, откроется ссылка на код, руководство или стандарт. Чтобы рассмотреть схему подробнее, нажмите «Крупный план». В версии Markdown рядом с каждой схемой есть таблица связей или пояснения к узлам.

Архитектура описана на уровне служб, хранилищ, внешних контрактов и путей принятия решений. [Каталог](catalog.md) содержит все файлы `bs_*` верхнего уровня backend в этом теге, обработчики типов сборки и основные узлы Rails. Удобнее искать точку изменения по обязанности модуля, чем по языку реализации.
