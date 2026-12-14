<a id="delivery"></a>

## Как пакет попадает к потребителю

После сборки расходятся два пути. Один готовит зависимости для будущих заданий. Другой готовит дерево файлов для выдачи клиентам. У каждого собственный отбор. Это центральное различие для защиты цепочки поставки. [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326)

### Два назначения готового пакета

Оригинальный OBS. Клиент сборки и клиент обновления используют разные наборы. Стрелки показывают, откуда может прийти один и тот же файл.

[Исходная схема Mermaid](../diagrams/delivery.mmd)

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
