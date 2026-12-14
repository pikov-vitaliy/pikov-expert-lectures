<a id="model"></a>

## Проект задаёт правила, пакет хранит рецепт

Рабочая координата сборки состоит из проекта, репозитория, архитектуры и пакета. Для воспроизведения к ней потребуются ревизия исходников, действующая конфигурация и точный набор зависимостей. Одно и то же имя пакета в двух проектах может описывать разные рецепты. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32)

### Что связывает проект

Оригинальный OBS. Это связи предметной модели. Одна строка в таблице состава поставки может относиться к нескольким объектам.

[Исходная схема Mermaid](../diagrams/model.mmd)

```mermaid
flowchart LR
  role["Пользователь<br/>Группа и роль"]
  prj["Project<br/>Пространство сборки"]
  pkg["Package<br/>Рецепт и версия"]
  flags["Флаги<br/>build и publish"]
  repo["Repository<br/>Цель и путь поиска"]
  arch["Архитектура<br/>RepositoryArchitecture"]
  target["ReleaseTarget<br/>Цель переноса"]
  pub["Published<br/>Статус репозитория"]
  ar["Built<br/>Статус архитектуры"]
  role -->|"права"| prj
  prj -->|"содержит"| pkg
  prj -->|"цели"| repo
  repo -->|"для CPU"| arch
  flags -->|"область"| repo
  repo -->|"отчёт"| pub
  arch -->|"отчёт"| ar
  repo -.->|"перенос"| target
  click role "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19"
  click prj "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55"
  click pkg "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73"
  click flags "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/flag.rb#L1-L46"
  click repo "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21"
  click arch "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15"
  click target "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/release_target.rb#L1-L5"
  click pub "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/published.rb#L15-L22"
  click ar "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/build/repository.rb#L8-L15"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Пользователь · Группа и роль | Отношения задают участие в проекте или отдельном пакете. При аудите учитывают также группу и административные возможности. [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) |
| Project · Пространство сборки | Проект связывает пакеты, права и цели сборки. Его метаданные могут менять состав входов. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) |
| Package · Рецепт и версия | Один пакет исходников может создавать несколько двоичных пакетов. Различайте имена исходных и бинарных объектов. [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) |
| Флаги · build и publish | Правила имеют область действия. Проверяют их эффективное значение для каждой цели и каждого пакета. [Область действия флагов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/flag.rb#L1-L46) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) |
| Repository · Цель и путь поиска | Порядок путей участвует в выборе поставщиков зависимостей. Ошибка в пути способна изменить весь продукт. [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) |
| Архитектура · RepositoryArchitecture | Для каждой архитектуры у репозитория может быть собственная запись результата и список обязательных проверок. [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) |
| ReleaseTarget · Цель переноса | Связывает исходный и целевой репозитории. Полномочия сопровождения проверяют отдельно. [Отношение ReleaseTarget](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/release_target.rb#L1-L5) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) |
| Published · Статус репозитория | Отчёт на опубликованный набор привязывается к идентификатору публикации. [buildid опубликованного репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/published.rb#L15-L22) |
| Built · Статус архитектуры | Отчёт на построенную цель использует buildid архитектуры. Он не заменяет контрольную сумму файла. [buildid результата архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/build/repository.rb#L8-L15) |

### Словарь объектов

| Объект | Что хранит или определяет | Что проверить при изменении |
|---|---|---|
| Project | Пространство пакетов, отношения с пользователями, флаги, репозитории и настройки проекта | Владельцев, правила доступа, целевые репозитории и наследование |
| Package | Исходники и метаданные единицы сборки. Из одного рецепта могут получиться основной пакет, библиотеки, языковые файлы и пакеты разработки | Список выходов, ревизию, содержание архива и патчи |
| Repository | Именованную цель сборки и упорядоченные пути поиска других репозиториев | Какому поставщику принадлежит фактически выбранный RPM |
| RepositoryArchitecture | Привязку репозитория к архитектуре, например x86_64 | Отчёт и идентификатор именно этой архитектуры |
| ReleaseTarget | Связь между исходным и целевым репозиторием для выпуска | Кто может изменить цель, с какой командой или событием связана передача |
| Relationship | Роль пользователя или группы в проекте либо пакете | Совокупные права через группы, явные роли и административные полномочия |
| BsRequest | Номер, набор действий с целями, состояния и история рассмотрения | Какую ревизию принимали и все ли цели проверены |
| Status::Report | Набор именованных проверок по одному объекту и идентификатору | Текущую версию, полноту имён, автора решения и связь с файлом |

Связи можно проверить в моделях Rails. Репозиторий в OBS обозначает цель сборки. Git-репозиторий разработчика и дерево файлов, доступное клиенту через HTTP, представляют разные объекты. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Отношение ReleaseTarget](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/release_target.rb#L1-L5) [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54)

### Что меняют файлы

| Файл или ресурс | Назначение | Риск для результата |
|---|---|---|
| `/source/P/_meta` | XML проекта. Репозитории, архитектуры, пути, роли и флаги | Новый путь способен изменить происхождение зависимостей |
| `/source/P/_config` | Конфигурация сборки проекта, известная как prjconf. Макросы, выбор поставщиков и правила дополнения зависимостей | Та же спецификация может дать другой набор входов |
| `/source/P/K/_meta` | Метаданные пакета, флаги и ответственные | Исключение на уровне пакета может изменить результат общего правила |
| `.spec`, архивы, патчи | Состав, подготовка, компиляция, тесты и установка файлов для RPM | Команды рецепта выполняются в сборочной среде |
| `_link`, `_service` | Связь с другим набором исходников и их подготовка | Итоговое дерево может отличаться от файлов, присланных разработчиком |
| `_aggregate`, `_multibuild` | Повторное использование готовых файлов или варианты сборки | Нужны происхождение копий и проверка каждого варианта |
| `.kiwi`, `config.sh` и наложение файлов образа | Описание ОС, набор программ, настройки и дополнительные файлы | Часть данных образа может не принадлежать ни одному RPM |

Здесь и далее P означает проект, K пакет, R репозиторий, A архитектуру. Конкретный URL зависит от имени объекта и кодирования пути. [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Чтение и запись проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L15-L45) [OBS User Guide · Concepts](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-concepts) [Варианты одного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Multibuild.pm#L81-L123) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130)

### Четыре переключателя с разными последствиями

1. **build** задаёт, собирать ли объект для цели. Состояние `disabled` не означает удаление прежней выдачи.
2. **useforbuild** участвует в отборе результатов в набор, из которого собираются другие пакеты. Ошибка здесь может повлиять на следующие сборки ещё до выпуска.
3. **publish** управляет отбором файлов для составления репозитория. При отключении для пакета код может сохранить прежние файлы.
4. **access** ограничивает видимость проекта. Отдельно проверяют доступ к исходникам, двоичным файлам, журналам и зеркалам. Для приватного проекта политика должна охватывать все точки чтения.

Флаг может иметь область действия по объекту, репозиторию и архитектуре. Учитывайте поддерживаемую область каждого конкретного флага. В обзоре изменения сравнивайте эффективные значения до и после. [Область действия флагов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/flag.rb#L1-L46) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

**Практический пример.** Появился новый пакет `libfoo` в первом репозитории пути. В Git приложения ничего не меняли. Если разрешение зависимостей выберет новую библиотеку, прежняя проверка состава уже не описывает собираемую ОС. Сравнить нужно фактически выбранные зависимости и хеши, даже если коммит приложения прежний.
