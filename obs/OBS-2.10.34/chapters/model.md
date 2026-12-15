<a id="model"></a>

## Проект задаёт правила сборки, пакет хранит исходные файлы

Адрес сборки в OBS состоит из четырёх имён: проект, репозиторий, архитектура и пакет. Проект OBS – это пакеты, права, репозитории и настройки сборки. Пакет OBS – исходные файлы одного пакета: архив с исходным кодом, spec-файл и патчи. Чтобы повторить сборку, четырёх имён мало. Нужны ещё ревизия исходных файлов пакета, конфигурация проекта на момент сборки и точный список сборочных зависимостей. Пакет с одним и тем же именем в двух проектах может собираться по разным spec-файлам. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32)

### Объекты проекта OBS и их связи

Оригинальный OBS. Схема показывает связи объектов в модели данных OBS. Одна строка в таблице состава выпуска может относиться к нескольким объектам.

[Исходная схема Mermaid](../diagrams/model.mmd)

```mermaid
flowchart LR
  role["Пользователь<br/>Группа и роль"]
  prj["Project<br/>Проект OBS"]
  pkg["Package<br/>spec-файл и версия"]
  flags["Флаги<br/>build и publish"]
  repo["Repository<br/>Репозиторий и path"]
  arch["Архитектура<br/>RepositoryArchitecture"]
  target["ReleaseTarget<br/>Целевой проект выпуска"]
  pub["Published<br/>Статус репозитория"]
  ar["Built<br/>Статус архитектуры"]
  role -->|"права"| prj
  prj -->|"содержит"| pkg
  prj -->|"репозитории"| repo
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

| Элемент | Назначение и основание |
|---|---|
| Пользователь · Группа и роль | Роль пользователя или группы задаётся для проекта или отдельного пакета. При аудите учитывают и права через группу, и права администратора. [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) |
| Project · Проект OBS | Проект объединяет пакеты, права и репозитории сборки. Его метаданные могут изменить, из каких исходных файлов и зависимостей собирают пакеты. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) |
| Package · spec-файл и версия | Из одного пакета OBS с исходными файлами можно собрать несколько RPM. Имя пакета OBS и имена собранных RPM нужно различать. [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) |
| Флаги · build и publish | У каждого флага своя область действия. Проверяют итоговое значение флага для каждого репозитория сборки и каждого пакета. [Область действия флагов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/flag.rb#L1-L46) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) |
| Repository · Репозиторий и path | Порядок путей path влияет на то, какой пакет удовлетворит зависимость. Ошибка в пути может изменить весь продукт. [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) |
| Архитектура · RepositoryArchitecture | Для каждой архитектуры у репозитория может быть своя запись о результате сборки и свой список обязательных проверок. [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) |
| ReleaseTarget · Целевой проект выпуска | Связывает исходный репозиторий с целевым, куда переносят пакеты при выпуске. Права на сопровождение проверяют отдельно. [Отношение ReleaseTarget](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/release_target.rb#L1-L5) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) |
| Published · Статус репозитория | Отчёт о проверке опубликованного репозитория привязывают к метке публикации. [buildid опубликованного репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/published.rb#L15-L22) |
| Built · Статус архитектуры | Отчёт о проверке собранного репозитория для архитектуры привязывают к buildid. buildid не заменяет контрольную сумму файла. [buildid результата архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/build/repository.rb#L8-L15) |

### Объекты OBS

| Объект | Что хранит или задаёт | Что проверить, если объект изменился |
|---|---|---|
| Project | Пакеты, роли пользователей, флаги, репозитории сборки и настройки проекта | Владельцев, права доступа, целевые репозитории и наследование от других проектов |
| Package | Исходные файлы пакета и его метаданные. Из одного spec-файла может собираться несколько RPM: основной пакет, библиотеки, языковые файлы и пакеты для разработки | Какие RPM получаются при сборке, ревизию исходных файлов, содержимое архива и патчи |
| Repository | Репозиторий сборки: для какого дистрибутива собирают и в каком порядке искать пакеты в других репозиториях | Из какого репозитория на самом деле взят RPM, который удовлетворил зависимость |
| RepositoryArchitecture | Привязку репозитория к архитектуре, например x86_64 | Что отчёт о проверках и `buildid` относятся именно к этой архитектуре. `buildid` – метка, которую OBS меняет при каждой пересборке репозитория |
| ReleaseTarget | Связь репозитория, где собрали пакеты, с целевым репозиторием выпуска | Кто может сменить целевой репозиторий и какая команда или событие запускает перенос |
| Relationship | Роль пользователя или группы в проекте или пакете | Итоговые права пользователя: через группы, через явно назначенные роли и через права администратора |
| BsRequest | Номер запроса, его действия с целевыми проектами и пакетами, состояние и историю рассмотрения | Какую ревизию приняли и проверены ли все целевые проекты и пакеты |
| Status::Report | Отчёт с именованными проверками для запроса, репозитория или репозитория в одной архитектуре. Отчёт привязан к номеру запроса или к `buildid` | Что отчёт относится к этому запросу (по номеру) или к текущему `buildid` репозитория, что в нём есть все обязательные проверки, кто поставил итог и к какому файлу он относится |

Связи между объектами описаны в моделях Rails, по ним их и проверяют. Репозиторий в OBS – это репозиторий сборки: он задаёт, для какого дистрибутива и с какими зависимостями собирают пакет. Это не Git-репозиторий разработчика и не опубликованный каталог файлов, который пользователи скачивают по HTTP. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Отношение ReleaseTarget](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/release_target.rb#L1-L5) [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54)

### Какие файлы что меняют

| Файл или ресурс | Что в нём | Как он может изменить результат |
|---|---|---|
| `/source/P/_meta` | XML проекта: репозитории, архитектуры, пути поиска пакетов, роли и флаги | Новый путь может изменить, откуда берутся сборочные зависимости |
| `/source/P/_config` | Конфигурация сборки проекта (prjconf): макросы, выбор пакета, если зависимость удовлетворяют несколько пакетов, и правила, которые добавляют зависимости | С тем же spec-файлом пакет может собраться с другими сборочными зависимостями |
| `/source/P/K/_meta` | Метаданные пакета: флаги и ответственные | Флаг, заданный для одного пакета, может отменить общее правило проекта |
| `.spec`, архивы, патчи | Состав пакета, подготовка исходного кода, компиляция, тесты и установка файлов в RPM | Команды из spec-файла выполняются в сборочной среде |
| `_link`, `_service` | `_link` – ссылка на другой пакет того же или другого проекта со своими изменениями. `_service` – автоматическая обработка исходных файлов, обычно на сервере | Файлы, из которых в итоге собирают пакет, могут отличаться от файлов, которые прислал разработчик |
| `_aggregate`, `_multibuild` | `_aggregate` копирует готовые пакеты из другого проекта, репозитория или пакета. `_multibuild` задаёт несколько вариантов сборки одного пакета | Для скопированных пакетов нужно знать, откуда они взяты. Каждый вариант сборки проверяют отдельно |
| `.kiwi`, `config.sh` и файлы, которые накладываются на образ | Описание образа ОС: состав программ, настройки и дополнительные файлы | Часть файлов образа может не принадлежать ни одному RPM |

Здесь и далее P – проект, K – пакет, R – репозиторий, A – архитектура. Точный URL зависит от имени объекта: особые символы в пути кодируются. [Метаданные, исходные файлы и команды для проектов и пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Чтение и запись проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L15-L45) [OBS User Guide · Concepts](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-concepts) [Варианты одного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Multibuild.pm#L81-L123) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130)

### Четыре флага и что они меняют

1. **build** решает, собирать ли пакет для этого репозитория и архитектуры. Состояние `disabled` не удаляет пакеты, которые собрали и опубликовали раньше.
2. **useforbuild** влияет на то, попадут ли собранные пакеты в `:full` – хранилище, из которого другие пакеты берут сборочные зависимости. Ошибка в этом флаге может повлиять на следующие сборки ещё до выпуска.
3. **publish** решает, попадут ли собранные пакеты в опубликованный репозиторий. Если публикацию отключить для пакета, OBS может оставить в репозитории его прежние файлы.
4. **access** скрывает проект от пользователей без прав. Помимо флага отдельно проверяют, кто может читать исходные файлы, собранные пакеты, журналы сборки и зеркала. Если проект закрытый, правила доступа должны закрывать все места, откуда можно прочитать его файлы.

Флаг можно задать для всего проекта или пакета, для одного репозитория, для одной архитектуры или для их сочетания. Не каждый флаг поддерживает все эти уровни, поэтому это проверяют для каждого флага отдельно. При рецензировании изменения сравнивают итоговые значения флагов до и после него. [Область действия флагов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/flag.rb#L1-L46) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

**Практический пример.** В первом репозитории из пути поиска появился новый пакет `libfoo`. Код приложения в Git не меняли. Если OBS при сборке выберет новую библиотеку как зависимость, прежний отчёт композиционного анализа уже не описывает собираемую ОС. Композиционный анализ (SCA) – проверка заимствованных компонентов на известные уязвимости. Поэтому сравнивают зависимости, которые OBS выбрала на самом деле, и их хеши, даже если коммит приложения прежний.
