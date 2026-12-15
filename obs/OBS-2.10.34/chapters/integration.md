<a id="integration"></a>

## Контракт между CI и OBS

CI отвечает за конкретное изменение и комплект проверок. OBS ведёт граф пересборок и создаёт файлы. У CI может быть один запуск на коммит, а у OBS несколько работ по одному пакету. Универсального тождества «один номер CI равен одной сборке OBS» нет. Связь фиксирует адаптер, который получает и сверяет данные обеих систем.

### Как связать запуск CI с нужной попыткой OBS

Предлагаемое решение. До приёмки фиксируются ожидаемые входы. После сборки файла повторно проверяются история и идентификатор результата. Совпадение позволяет сохранить снимок кандидата.

[Исходная схема Mermaid](../diagrams/integration.mmd)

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

| Элемент | Назначение и основание |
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

**Где ждать.** Состояние лучше запрашивать с растущим интервалом и заранее заданным пределом ожидания либо дождаться события и затем сверить состояние. При большом числе образов ожидание лучше вынести из дорогих сборочных исполнителей. Сетевой сбой означает неизвестный результат, поэтому перед повтором запроса на изменение нужно найти предыдущую операцию по идентификатору кандидата. [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) [Уведомление REPO_PUBLISHED](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2748-L2760) [Jenkins · Basic Steps](https://www.jenkins.io/doc/pipeline/steps/workflow-basic-steps/) [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/)

### Пример гонки

В 10:00 проект уже содержит успешный ISO A. В 10:01 запущен процесс для B. В 10:02 API всё ещё возвращает `succeeded` предыдущей работы. Если адаптер скачает первый ISO, он может записать отчёт на A как отчёт на B. Предлагаемое правило удерживает B в ожидании до появления доказанной связи между новым заданием, ревизией, входами и хешем файла. Время условное.
