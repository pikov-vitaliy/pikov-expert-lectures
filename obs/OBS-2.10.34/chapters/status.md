<a id="status"></a>

## Что умеют проверки OBS без доработок

В OBS есть рецензирование запросов на изменение и отдельный API отчётов о проверках. Чтобы автоматически принимать группу запросов целиком, используют staging – промежуточный проект, где запросы собирают и проверяют вместе. Такой проект настраивают специально: проект, который просто назван `Staging`, так себя не ведёт. [OBS User Guide · Requests and reviews](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-request-and-review-system) [Маршрут приёмки staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L795) [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57)

### Кто принимает группу запросов в staging

Оригинальный OBS. Слева внешний сервис передаёт результат проверки. Справа проект читает отчёты и вычисляет состояние. Принятие запускает отдельная команда.

[Исходная схема Mermaid](../diagrams/staging.mmd)

```mermaid
flowchart TB
  post["Маршруты Rails<br/>POST отчёта"]
  save["ChecksController<br/>Запись статуса"]
  role["ReportPolicy<br/>Право изменения"]
  store["Status::Report<br/>Проверки по именам"]
  project["Project<br/>Сборка и архитектура"]
  state["StagingProject<br/>Расчёт состояния"]
  accept["Принятие staging<br/>POST accept"]
  job["Фоновая задача<br/>Очередь staging"]
  requests["BsRequest<br/>Принятие запросов"]
  post -->|"вызов"| save
  save -->|"авторизация"| role
  save -->|"если разрешено"| store
  project -->|"запрос по build_id"| store
  project -->|"проверки"| state
  state -->|"overall_state"| accept
  accept -.->|"только acceptable"| job
  job -->|"принятие"| requests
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

| Элемент | Назначение и основание |
|---|---|
| Маршруты Rails · POST отчёта | Маршруты Rails принимают POST с отчётами для built, published и requests. Подробно показана ветвь для репозиториев и архитектур. [routes.rb · 872–894](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L872-L894) |
| ChecksController · Запись статуса | Отчёт относится к submit request, к репозиторию или к репозиторию с архитектурой. Для двух последних отчёт выбирается по UUID. Повторный результат с тем же именем обновляет запись. [set_checkable.rb · 12–34](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/concerns/set_checkable.rb#L12-L34) [checks_controller.rb · 11–27](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L27) [checks_controller.rb · 39–49](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L39-L49) |
| ReportPolicy · Право изменения | Для update? используется create?. Нужен пользователь с can_modify? для каждого проекта, к которому относится отчёт. [report_policy.rb · 6–13](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L6-L13) [report.rb · 40–50](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L40-L50) |
| Status::Report · Проверки по именам | Состояния pending, error, failure и success. Каких проверок не хватает, вычисляется отдельно. [report.rb · 11–37](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L11-L37) [check.rb · 9–30](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/check.rb#L9-L30) |
| Project · Сборка и архитектура | В расчёт входят объекты с непустым required_checks. OBS выбирает отчёты по набору build_id. Для отсутствующего отчёта создаёт объект, чтобы найти недостающие проверки. [Проверки внутри выбранных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) |
| StagingProject · Расчёт состояния | Сначала проверяются accepting, empty и unacceptable. Незавершённая или отключённая сборка даёт building, ошибка сборки – failed. Пропущенная проверка или pending дают testing, error или failure – failed. Затем учитываются review и acceptable. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [staging_project.rb · 109–111](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L109-L111) |
| Принятие staging · POST accept | Отдельное действие пользователя с правом update?. Контроллер ставит задачу в очередь только в состоянии acceptable. В остальных состояниях запрос отклоняется. [routes.rb · 785–791](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L791) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) |
| Фоновая задача · Очередь staging | Задача продолжает работу в состоянии accepting или acceptable. Она принимает запросы и убирает принятые пакеты из staging. При этом меняются запросы на изменение исходного кода. [staging_project_accept_job.rb · 1–22](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L22) |
| BsRequest · Принятие запросов | Задача подтверждает рецензию своего staging, если она есть, затем переводит запрос в accepted без force. Незакрытая рецензия может помешать принятию. Успешный HTTP-ответ на постановку в очередь не означает, что запросы приняты: каждый проверяют отдельно. [bs_request.rb · 579–606](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L606) [bs_request_permission_check.rb · 299–322](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L299-L322) |

### Обычный запрос на изменение

Запрос на изменение (`BsRequest`) содержит одно или несколько действий, у каждого действия есть целевой проект или пакет. Пока запрос ждёт рецензий, он находится в состоянии `review`. Когда рецензенты согласовали изменение, запрос переходит в `new` и ждёт решения. Принятый запрос получает состояние `accepted`. Другие итоги: отказ `declined`, отзыв `revoked` и замена новым запросом `superseded`. При принятии OBS проверяет права принимающего по каждому действию: право менять целевой пакет, а если пакета ещё нет – право создать его в целевом проекте. В коде есть флаг `force`: он позволяет принять запрос с незакрытой рецензией. Остальные проверки прав он не отменяет. В защищённом процессе выпуска использование `force` нужно отдельно ограничить. [Команды запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/request_controller.rb#L83-L103) [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [Проверка прав в целях](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L342-L402)

**Что именно принимают.** Когда принимают действие `submit`, в целевой проект копируется ревизия исходных файлов пакета. Сам факт принятия не доказывает, что артефакты сборки из staging совпадают с файлом, который получит пользователь. [Принятие запроса (submit request) и копирование исходных файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89)

### Три вида объектов для отчётов

Отчёт о проверке привязывают к одному из трёх объектов. Для каждого задают список обязательных проверок и адрес, по которому отчёты читают и записывают.

| Объект | Где задают обязательные проверки | Адрес для GET и POST |
|---|---|---|
| Запрос submit с номером N | `/status_reports/projects/P/required_checks` | `/status_reports/requests/N/reports` |
| Репозиторий сборки для одной архитектуры | `/status_reports/built_repositories/P/R/A/required_checks` | `/status_reports/built/P/R/A/reports/B` |
| Опубликованный репозиторий | `/status_reports/repositories/P/R/required_checks` | `/status_reports/published/P/R/reports/U` |

Для `required_checks` есть маршруты GET, POST и DELETE. Удаление проверки по имени перед автоматизацией нужно испытать на копии установки. Маршрут передаёт имя в параметре `name`, а контроллер перед удалением ищет запись по `params[:id]`. Как это работает, нужно проверить на выбранной версии. Для запроса OBS берёт обязательные проверки из его целевых проектов, а контроллер выбирает запрос с действием submit. В этой версии отчёт записывают методом **POST**. Комментарии в файле контроллера упоминают PUT, но фактическим маршрутам Rails они не соответствуют. [Маршруты status_reports](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L849-L894) [Комментарий и обработка update](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L8-L26) [Выбор получателя отчёта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/concerns/set_checkable.rb#L12-L43) [Настройка обязательных имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L17-L44) [Объекты и имена обязательных проверок](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L56-L87) [Чтение отчёта и недостающих имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/reports_controller.rb#L1-L21) [Поиск перед удалением и чтение имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L89-L108) [Предварительный поиск при удалении имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L6-L16) [Массив required_checks](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/checkable.rb#L1-L8) [Требования к запросу по целевым проектам](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L1120-L1122)

Значение B – это `buildid` из ответа `GET /build/P/R/A?view=status`. `buildid` – метка, которую OBS меняет при каждой пересборке репозитория. Значение U берут из `GET /published/P/R?view=status`. Модели API получают эти значения разными вызовами backend, и ответы кэшируются. В адресах отчётов место этих значений называется `report_uuid`. Номер сборки Jenkins, `jobid` задания сборки или SHA-256 файла туда подставлять нельзя. [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) [buildid результата архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/build/repository.rb#L8-L15) [Идентификатор опубликованного набора](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L256-L259) [buildid опубликованного репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/published.rb#L15-L22)

**Пример формата.** Имя обязательной проверки и результат проверки – два разных XML-документа. Адрес в примере взят из зарезервированного домена. Страница сама никаких запросов не отправляет.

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

У проверки четыре состояния: `pending` – проверка ещё идёт, `error` – сбой самой проверки, `failure` – проверка не пройдена, `success` – проверка пройдена. Если результата нет вовсе, OBS учитывает это отдельно. Новый отчёт с тем же именем в той же записи отчётов (для запроса – по его номеру, для репозитория – по тому же `report_uuid`) заменяет прежний результат. Поэтому историю отчётов и подписей, которую нельзя изменить задним числом, хранят отдельно. [Пример XML отчёта из теста](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/controllers/status/checks_controller_spec.rb#L15-L26) [Пример XML обязательной проверки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/fixtures/files/required_check.xml#L1-L3) [Состояния проверок](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/check.rb#L10-L41) [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54)

### Как staging определяет своё состояние

OBS проверяет условия по порядку и останавливается на первом выполненном.

| Порядок | Условие | Состояние |
|---|---|---|
| 1 | В очереди есть задание на принятие запросов этого проекта | `accepting` |
| 2 | В проекте нет запросов | `empty` |
| 3 | Среди запросов есть неучтённые или устаревшие | `unacceptable` |
| 4 | Репозитории ещё собираются или изменились, либо для репозитория отключена сборка | `building` |
| 5 | Есть пакеты с ошибкой сборки, в том числе с неразрешимыми зависимостями после окончания сборки | `failed` |
| 6 | Не хватает отчётов по обязательным проверкам или есть проверки в `pending` | `testing` |
| 7 | Есть проверка с `error` или `failure` | `failed` |
| 8 | Остались незакрытые обязательные рецензии | `review` |
| 9 | Ни одно условие выше не выполнено | `acceptable` |

Порядок важен. Например, проверка в `pending` может на время скрыть уже полученный отказ, и общее состояние будет `testing`. Сборку репозитория код считает законченной, если репозиторий в состоянии `published` или `unpublished` и у него нет признака `dirty`. Отключённая публикация и отключённая сборка ведут к разным итогам: при отключённой сборке staging остаётся в `building`. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Какие репозитории ещё строятся](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L185-L206) [Ожидание рецензий и overall_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L79-L111) [Ожидания штатных тестов staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/models/project/staging_project_spec.rb#L107-L148)

### Почему одновременно видны ожидание и отказ

Пример: в staging есть хотя бы один запрос. Отчёт по одному объекту уже пришёл с отказом, а другая обязательная проверка ещё идёт. Общее состояние – `testing`. Когда проверка в `pending` завершится и отчёты по всем обязательным проверкам будут получены, при сохранившемся отказе состояние станет `failed`. Так работает порядок условий в методе `build_or_check_state`. Поэтому проверяющему нужно смотреть отдельные отчёты, а не только общее состояние, даже пока проверки ещё идут. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613)

Варианты для сверки с реализацией.

| Условия модели | Штатное состояние |
|---|---|
| Остались и отказ, и ожидающая проверка | testing |
| Остался только отказ | failed |
| Идёт приёмка, не хватает проверки | accepting |
| Сборка идёт, у пакета уже есть ошибка | building |
| Проверки пройдены, рецензий не хватает | review |
| Все препятствия сняты, запрос присутствует | acceptable |


**Границы испытания.** Два метода версии 2.10.34, `state` и `build_or_check_state`, запустили отдельно от OBS в JRuby на всех 2 048 сочетаниях 11 логических признаков. Ответы базы данных и признаки коллекций заменили тестовыми значениями, в том числе сочетаниями, которые в обычной установке могут не встречаться. Интерактивный пример показывает сохранённые результаты этих вызовов. Сценарий испытания и среда JRuby здесь не публикуются. Работу самой базы, кэширование и права доступа к API пример не проверяет. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Ожидание рецензий и overall_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L79-L111)

### Ограничение, важное для интеграции

`Project#combined_status_reports` собирает отчёты только по тем репозиториям и парам «репозиторий и архитектура», для которых заданы обязательные проверки. Проверки самого запроса submit в этот расчёт автоматически не попадают. Отчёты отбираются по общему множеству `build_id` объектов одного вида, а не по паре «объект и его `build_id`». Внутри выбранных отчётов учитываются все проверки, поэтому лишний `pending` или `failure` тоже может изменить итог. Модуль интеграции CI с OBS – задание CI, которое передаёт изменение в OBS и забирает результат. Если он работает с несколькими репозиториями или архитектурами, он должен проверять каждую пару «объект и его текущий `buildid`» и не полагаться на один общий цвет. [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Проверки внутри выбранных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54)

`POST /staging/W/staging_projects/S/accept`, где W – рабочий процесс staging, а S – staging-проект, проверяет право изменять проект и состояние `acceptable`. Если состояние другое, API возвращает HTTP 400. Если всё в порядке, OBS ставит в очередь фоновое задание. Оно продолжает работу при состоянии `accepting` или `acceptable` и принимает запросы без флага `force`. Задание в очереди ещё не означает, что все действия выполнены. Состояние каждого запроса и итоговую ревизию нужно проверить отдельно. [Маршрут приёмки staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L795) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323)

**Кто может записать отчёт.** `Status::ReportPolicy` проверяет `can_modify?` для всех затронутых проектов. Это право изменять проект, а не узкое право записать результат одной проверки. В пилоте отчёты записывает модуль интеграции CI с OBS в отдельный проект, выделенный для этого. Давать анализатору право изменять проект, из которого идёт выпуск, ради цветного индикатора не следует. [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)
