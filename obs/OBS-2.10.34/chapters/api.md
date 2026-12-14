<a id="api"></a>

## Где принимают команды и хранят состояние

При работе через штатный API первым запрос получает приложение Rails. В нём сосредоточены учётные записи, роли, согласования и операции с проектами. Веб-интерфейс использует модели этого приложения. Для обращений к серверной части у Rails есть HTTP-клиент. В базовой схеме точкой входа в backend служит `bs_srcserver`. Он обслуживает исходники сам и перенаправляет запросы о сборке соответствующему серверу репозиториев. [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76)

### Состояние и фоновые процессы

Оригинальный OBS. SQL, операции с исходниками и сборочные каталоги требуют согласования. Связи на схеме не образуют одну транзакцию.

[Исходная схема Mermaid](../diagrams/api.mmd)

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
