<a id="ci"></a>

## Два варианта организации CI

Подходит и Jenkins, и GitLab CI/CD. Выбор зависит от того, где находятся доверенные сценарии, кто сопровождает инфраструктуру и как ограничена запись в канал выпуска. Переносимость даёт общий [контракт адаптера](integration.md). Сохраняются одни и те же идентификаторы кандидата, входов, сборки и проверок.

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

[Исходная схема Mermaid](../diagrams/jenkins.mmd)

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

[Исходная схема Mermaid](../diagrams/gitlab.mmd)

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

К комплекту приложены [Jenkinsfile](../ci/Jenkinsfile), [gitlab-ci.yml](../ci/gitlab-ci.yml), [модель на Python](../ci/model.py), [условия](../ci/examples.json) и [инструкция](../ci/README.md). Они моделируют пять этапов и создают квитанции. В примерах меткой кандидата служит идентификатор тестового запуска. Проверка реальных хешей исходного дерева и ISO остаётся задачей интеграции. Каждый последующий шаг сверяет цепочку всех предыдущих квитанций. Сетевых вызовов, ключей, реальных анализаторов, создания ISO и выпуска в этих примерах нет. Успех означает только успешное прохождение синтетического сценария.

```text
python -B -X utf8 model.py all --example incomplete --candidate run-01
```

Во второй чистой папке с копией `model.py` и `examples.json` выполните другую команду.

```text
python -B -X utf8 model.py all --example clean --candidate run-02
```

В первом примере этап проверки состава возвращает код 2 и состояние ожидания. Код 4 обозначает блокировку, код 5 повторную сверку, код 3 ошибку параметров, чтения или несогласованность квитанций. Во втором проходят все пять этапов с `released=false`. Успешная промежуточная квитанция означает «Этап пройден». Только последнее решение может иметь значение «Допуск», причём лишь внутри модели. Для промышленной реализации нужны адаптер OBS, доверенные анализаторы и служба допуска. Синтаксис и локальная логика проверяются отдельно от исполнения в установленных версиях CI. Перед подключением использовать Declarative Linter Jenkins и CI Lint GitLab на соответствующих системах. [Jenkins · Pipeline Development Tools](https://www.jenkins.io/doc/book/pipeline/development/) [GitLab · CI Lint](https://docs.gitlab.com/ci/yaml/lint/)
