<a id="delivery"></a>

## Как собранный пакет попадает к пользователям

У собранного пакета (RPM) в OBS два пути. Первый ведёт в `:full` – каталог, из которого следующие сборки берут сборочные зависимости. Второй ведёт в `:repo` – каталог, из которого публикатор формирует репозиторий для пользователей. Для каждого пути OBS отбирает пакеты по своим правилам. Для защиты цепочки поставки это различие главное. [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326)

### Куда попадает собранный пакет

Оригинальный OBS. Сборка другого пакета и клиент обновлений берут файлы из разных наборов: :full и :repo. Стрелки показывают, откуда может прийти один и тот же файл.

[Исходная схема Mermaid](../diagrams/delivery.mmd)

```mermaid
flowchart LR
  pkg["Собранный пакет<br/>Учтён планировщиком"]
  full["Пакеты :full<br/>Зависимости для сборок"]
  next["Следующая сборка<br/>Пакет или образ"]
  repo["Пакеты :repo<br/>Файлы к публикации"]
  publisher["bs_publish<br/>Объединение архитектур"]
  mirror["Репозиторий<br/>Сервер или зеркало"]
  direct["Прямое чтение<br/>API сборки"]
  client["Пользователь<br/>Скачивание файла"]
  pkg -->|"useforbuild"| full
  full -->|"зависимость"| next
  pkg -->|"publish"| repo
  repo -->|"событие"| publisher
  publisher -->|"синхронизация"| mirror
  mirror -->|"скачивание"| client
  pkg -.->|"GET /build"| direct
  direct -.->|"свои права"| client
  click pkg "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525"
  click full "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199"
  click next "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168"
  click repo "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149"
  click publisher "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786"
  click mirror "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498"
  click direct "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40"
```

| Элемент | Назначение и основание |
|---|---|
| Собранный пакет · Учтён планировщиком | Хранятся статус и файлы конкретного пакета. В обычном случае подпись к этому моменту уже поставлена или не требовалась. [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) |
| Пакеты :full · Зависимости для сборок | Репозиторий сборки берёт сборочные зависимости из :full по своим настройкам. Учитывается флаг useforbuild. [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) |
| Следующая сборка · Пакет или образ | Новая библиотека из :full может изменить другие пакеты и образы, даже если пользователям она ещё не опубликована. [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) |
| Пакеты :repo · Файлы к публикации | Планировщик учитывает флаги, блокировки и то, что ранее опубликованные файлы могут сохраняться. [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) |
| bs_publish · Объединение архитектур | Публикатор формирует репозиторий для пользователей. Метаданные RPM-репозитория подписываются отдельно. [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) [Параметры создания метаданных RPM](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L586-L655) |
| Репозиторий · Сервер или зеркало | Новые версии появляются на зеркале после синхронизации. Когда это произойдёт, зависит от настроек зеркалирования. [Передача на сервер загрузки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) |
| Прямое чтение · API сборки | Пользователь с правами может скачать файл через API, минуя публикацию. Его права могут отличаться от прав клиента зеркала. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) |
| Пользователь · Скачивание файла | Пользователь скачивает файлы из репозитория, а при наличии прав – артефакты сборки через API. Проверка по файлу контрольных сумм описана в предлагаемом порядке выпуска. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |

### Три места, где может лежать один RPM

| Где лежит файл | Кто его получает | Что проверить |
|---|---|---|
| Каталог результатов сборки `build/P/R/A/K` (проект, репозиторий, архитектура, пакет) | Разработчик или инженер с доступом к API | Кто может скачать файл через API, даже если публикация выключена |
| `:full` того же проекта, репозитория и архитектуры | Другие сборки, которым нужны сборочные зависимости | Разрешено ли доверенному проекту брать этот пакет как сборочную зависимость |
| `:repo`, затем опубликованный репозиторий `repos` | Публикатор, сервер загрузки, зеркала и пользователи | Какие файлы попали в опубликованный репозиторий и кто видит старую и новую версию |

У `:full` и `:repo` разное назначение. Если флаги `useforbuild` и `publish` заданы по-разному, файл может лежать в одном каталоге и отсутствовать в другом. Поэтому проверка одного опубликованного веб-каталога не покажет, что непроверенная библиотека уже влияет на следующие сборки. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326)

### Подпись пакета и подпись репозитория

В OBS подписывают два разных объекта. Собранные пакеты подписывает служба `bs_signer`: если подпись включена, сервер репозиториев (`bs_repserver`) отбирает файлы и передаёт их ей. Саму программу подписи `sign` настраивают отдельно. Метаданные репозитория в формате RPM-MD подписывает публикатор `bs_publish`: если подпись включена и файл `repodata/repomd.xml` создан, он сам вызывает для него программу подписи. Поэтому проверять нужно и подписи пакетов, и подпись метаданных репозитория. [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [Вызов инструмента подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L373-L407) [События built и uploadbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L568-L594) [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163) [Параметры создания метаданных RPM](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L586-L655) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751)

Подпись файла с контрольной суммой образа ISO подтверждает только одно: файл подписан ключом, которому доверяют. Чтобы проверить сам скачанный образ, нужно вычислить его контрольную сумму и сравнить с подписанной. Такая проверка ничего не говорит о том, безопасен ли исходный код и полностью ли выполнен композиционный анализ (SCA). SCA – проверка заимствованных компонентов на известные уязвимости. Если SBOM (перечень компонентов, из которых собран образ) лежит отдельным файлом, его тоже нужно явно включить в подписанное описание поставки. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

### Как работает публикатор

Публикатор (`bs_publish`) – служба OBS, которая формирует репозиторий для пользователей и его метаданные. Работа идёт в три шага.

1. Планировщик (scheduler) определяет для каждого пакета итоговое значение флага `publish` с учётом настроек проекта и пакета. Он также учитывает блокировки проекта и пакетов и уже подготовленные файлы. Если публикация пакета выключена, в репозиторий для пользователей могут попасть его файлы, сохранённые раньше. Поэтому выключение `publish` само по себе не убирает из репозитория файлы, опубликованные раньше. [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204)
2. Если состав репозитория изменился, планировщик записывает событие `publish`. Публикатор `bs_publish` объединяет файлы всех архитектур, собирает из них репозиторий для пользователей и создаёт метаданные. Формат репозитория и способ передачи на сервер загрузки и зеркала задаются настройками установки. [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) [Передача на сервер загрузки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498)
3. Состояние публикации `bs_repserver` вычисляет при каждом запросе. Если планировщик вернул состояние `finished` без дополнительных сведений (`details`), сервер по порядку проверяет три признака: событие публикации ждёт в очереди – `finished`, публикация идёт – `publishing`, публикация выключена – `unpublished`. Если ни один признак не найден, ответ – `published`. Это расчёт по внутренним признакам OBS, а не проверка сервера загрузки. Чтобы убедиться, что файл действительно доступен, его скачивают с сервера загрузки и сверяют контрольную сумму. [Как определяется состояние публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825)

### Когда меняется содержимое файла

Когда принимают запрос `submit` (передачу изменения в другой проект), OBS переносит в целевой проект исходные файлы пакета, а собранные пакеты не копирует. В целевом проекте может начаться новая сборка, и её результат может отличаться. Операция `release` (выпуск пакета в целевой проект) может перенести и исходные файлы, и собранные пакеты. Копируя собранные пакеты, веб-приложение OBS на Rails передаёт серверу репозиториев параметр `resign` – подписать заново. Сервер репозиториев отправляет копии на подпись службе `bs_signer`, если в установке включена подпись, передан `resign` и среди копий есть файлы, которые нужно подписать. Для копий создаётся событие `uploadbuild`, и дальше они обрабатываются как загруженный результат сборки. [Принятие запроса (submit request) и копирование исходных файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89) [Выпуск пакета в указанную цель](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L997-L1045) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) [Условная подпись копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2566-L2583) [Приём готовой копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L65)

**Контроль.** Если пересборка или подпись изменили файл, у него новый SHA-256. Поэтому в схеме безопасного пилота окончательную подпись ставят в закрытом проекте, где собирают кандидатов в выпуск, до последнего анализа. Если файл после этого меняется ещё раз, всё, что затронуто изменением, проверяют заново. Публиковать нужно ровно те файлы, которые вошли в решение о выпуске.
