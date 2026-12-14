<a id="status"></a>

## Что штатно умеют проверки OBS

У OBS есть механизм рассмотрения изменений и отдельный API отчётов. Для автоматической приёмки набора запросов можно использовать staging. Это специально организованный проект, где изменения рассматриваются совместно. Произвольный проект с названием `Staging` сам по себе такого поведения не приобретает. [OBS User Guide · Requests and reviews](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-request-and-review-system) [Маршрут приёмки staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L795) [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57)

### Кто принимает набор изменений

Оригинальный OBS. Слева сервис передаёт проверку. Справа проект читает отчёты и вычисляет состояние. Отдельная команда запускает приёмку.

[Исходная схема Mermaid](../diagrams/staging.mmd)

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

| Элемент | Назначение и основание |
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


**Границы опыта.** В изолированной проверке два исходных метода `state` и `build_or_check_state` версии 2.10.34 выполнены в JRuby на всех 2 048 комбинациях 11 логических признаков. Ответы запросов к базе и признаки коллекций заменены тестовыми значениями, включая сочетания, которые могут не встречаться в обычной установке. Интерактивный пример использует сохранённые результаты этих вызовов. Сценарий испытания и среда JRuby в комплект не входят. Пример не проверяет работу самой базы, кэширование и права доступа к API. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Ожидание рецензий и overall_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L79-L111)

### Ограничение, критичное для интеграции

`Project#combined_status_reports` берёт репозитории и их архитектуры, для которых настроены обязательные имена. В этот расчёт не входит автоматически каждая проверка самого submit request. Отбор использует множество `build_id` по объектам соответствующего вида. Внутри выбранных отчётов анализируются все проверки, поэтому дополнительный `pending` или `failure` тоже может повлиять на результат. Для интеграции с несколькими целями нужно проверять соответствие каждой пары «объект и текущий идентификатор» и не доверять одному общему цвету. [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Проверки внутри выбранных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54)

`POST /staging/W/staging_projects/S/accept` для рабочего процесса W и проекта S проверяет право изменения и `acceptable`. При недопустимом состоянии возвращается HTTP 400. При успехе ставится фоновая задача. Она продолжает при `accepting` или `acceptable` и обрабатывает запросы без передачи `force`. Успешная постановка в очередь не гарантирует завершения всех действий. Проверяйте состояния отдельных запросов и результирующую ревизию. [Маршрут приёмки staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L795) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323)

**У кого есть право записать результат.** `Status::ReportPolicy` проверяет `can_modify?` для всех затронутых проектов. Нельзя считать это узким правом только на одно имя проверки. В пилоте отчёты пишет доверенный посредник в специально выделенный проект. Выдавать анализатору доступ на изменение проекта выпуска ради цветного индикатора не следует. [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)
