<a id="api"></a>

## Где OBS принимает команды и хранит данные

Запрос к штатному API первым получает приложение Rails. Это приложение ведёт учётные записи, роли, запросы на изменение и их согласование, операции с проектами. Веб-интерфейс работает с теми же моделями Rails. К серверной части OBS (backend) Rails обращается по HTTP через собственный клиент. В базовой схеме такие обращения принимает `bs_srcserver` – сервер исходных файлов пакетов. Запросы об исходных файлах он обрабатывает сам, а запросы о сборке передаёт серверу репозиториев нужной секции. Секция (partition) – группа проектов со своим сервером репозиториев. [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76)

### Состояние и фоновые процессы

Оригинальный OBS. Данные OBS лежат в базе SQL, на сервере исходных файлов и в сборочных каталогах, и их нужно держать согласованными. Связи на схеме не образуют одну транзакцию.

[Исходная схема Mermaid](../diagrams/api.mmd)

```mermaid
flowchart LR
  user["osc или Web UI<br/>Запрос операции"]
  rails["Rails<br/>Контроллер и политика"]
  db["SQL<br/>Модели и события"]
  files["Исходные файлы<br/>sources и trees"]
  src["bs_srcserver<br/>Сервер исходных файлов"]
  clock["Clockwork<br/>Получение событий"]
  jobs["Состояние секции<br/>jobs, events, build"]
  rep["Сервер репозиториев<br/>Артефакты и статусы"]
  bg["Delayed Job<br/>Фоновые задачи Rails"]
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

| Элемент | Назначение и основание |
|---|---|
| osc или Web UI · Запрос операции | Пользователь работает с проектами, пакетами, ревизиями исходных файлов и запросами на изменение. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) |
| Rails · Контроллер и политика | Проверяет, разрешена ли пользователю операция, проверяет параметры и при необходимости обращается к серверной части (backend). [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) |
| SQL · Модели и события | Хранит данные приложения, которые нельзя восстановить по одному каталогу с RPM. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) |
| Исходные файлы · sources и trees | Сервер исходных файлов хранит ревизии пакетов и конфигурации проектов. Где они лежат, задают настройки backend. [Расположение исходных файлов и каталогов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L31-L43) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) |
| bs_srcserver · Сервер исходных файлов | Принимает внутренние HTTP-запросы приложения с данными в XML. Запросы о данных сборки может передать дальше, серверу репозиториев. [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) |
| Clockwork · Получение событий | По расписанию забирает уведомления backend и запоминает, до какого места их прочитал. Повторные и запоздавшие события должен учитывать модуль интеграции. [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) |
| Состояние секции · jobs, events, build | Общие каталоги процессов секции. У заданий сборки есть файлы состояния и события, привязанные к архитектуре. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) |
| Сервер репозиториев · Артефакты и статусы | Работает с артефактами сборки и их статусами. Его внутренний интерфейс пользователям открывать нельзя. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) |
| Delayed Job · Фоновые задачи Rails | Уведомления, принятие staging и другие задачи выполняются отдельно от запроса. Задача, поставленная в очередь, ещё может завершиться ошибкой. [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) |

### Четыре канала связи

| Кто с кем связан | Что передаётся | Какие ошибки нужно различать |
|---|---|---|
| Пользователь или `osc` и Rails | HTTPS-запросы к API в формате XML, содержимое файлов, веб-интерфейс | Пользователь не прошёл аутентификацию; у него нет прав; неверные параметры запроса; объект не существует |
| Rails и backend | Внутренние HTTP-запросы к серверу исходных файлов, который передаёт их в нужную секцию | Проект или пакет есть в базе SQL Rails, но backend недоступен или не нашёл нужную ревизию |
| Планировщик, диспетчер и сборочный узел (worker) | Внутри секции – задания сборки и события в виде файлов. Между службами – HTTP, XML и архивы cpio | Пакет ждёт зависимости; нет свободного сборочного узла; статус `succeeded` остался от предыдущей сборки |
| Backend и получатели событий | Уведомления, опрос с запоминанием номера, с которого читать в следующий раз, фоновые задачи Rails | Уведомление пришло дважды, с задержкой или потерялось; в этих случаях получатель сверяется с текущим состоянием объекта |

Внутренние интерфейсы сборочного узла (worker) и сервера репозиториев (repserver) не следует открывать пользователям как API. Они рассчитаны на то, что службы одной установки доверяют друг другу. Обращения к ним извне должны проходить через контролируемую границу сети. [Адреса серверов и доступ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L34-L66) [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) [Отправка результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3981) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Где искать данные

| Хранилище | Что в нём лежит | Что будет, если его потерять |
|---|---|---|
| База SQL приложения Rails | Пользователи, роли, проекты и пакеты в модели приложения, запросы, рецензии, отчёты, фоновые задачи | Права и историю не восстановить по одним собранным RPM |
| `projects`, `sources` и индексы к ним | Конфигурации проектов и ревизии исходных файлов пакетов в backend | Трудно восстановить исходные файлы, из которых шла сборка |
| `jobs`, `events`, `workers` | Задания сборки по архитектурам, события и состояния сборочных узлов | Незавершённые задания сборки придётся сверять с планировщиком |
| `build/P/R/A` | Результаты сборки пакетов, служебные данные, журнал сборки, `:full` и `:repo` | В опубликованном репозитории нет всего, что нужно для пересборки, поэтому он этот каталог не заменяет |
| `repos` и зеркала | Репозитории, которые OBS публикует для пользователей | Нужно проверить, кому на самом деле доступны файлы прежней и новой версий репозитория |
| Ключи и правила подписи | Отдельная цепочка доверия к подписям | Если восстановить только файлы, доверия к ним это не вернёт |

Имена каталогов указаны от корня данных backend. В руководстве администратора пример такого корня – `/srv/obs`. Состав каталогов и их расположение зависят от конфигурации. Общие сведения о проектах и пакетах есть и в базе Rails, и в метаданных backend. Поэтому при восстановлении сверяют обе стороны. [OBS Admin Guide · Filesystem](https://openbuildservice.org/help/manuals/obs-admin-guide/obs-cha-overview-filesystem) [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) [Расположение исходных файлов и каталогов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L31-L43) [Чтение и запись проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L15-L45) [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) [Хранение исходных файлов пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326)

### Фоновые задачи и внешние обработчики

`Clockwork` запускает периодические задачи по расписанию, а очередь `Delayed::Job` выполняет фоновые задачи Rails. Например, задача `UpdateNotificationEvents` забирает очередную порцию уведомлений, создаёт по ним события приложения и записывает в `lastnotification_nr` номер, с которого начнёт следующее чтение. Служебные события планировщика, которые хранятся в файлах на диске, – отдельный механизм. Поиск и кэш ускоряют показ данных. В расписании есть обновление кэша статусов и переиндексация Sphinx. [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin)

Внешний обработчик может узнавать об изменениях из уведомлений или опрашивать API. Токены для пересборки, обработки исходных файлов (`_service`) и выпуска (release) дают другие права: ими запускают действия в OBS. **Уведомление говорит только о том, что объект нужно перечитать.** Решение обработчик принимает по ревизии и файлам, которые он заново получил и проверил. Если то же событие придёт повторно с теми же данными, второй публикации быть не должно. [Интерфейс уведомлений](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Notify.pm#L33-L46) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66) [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)
