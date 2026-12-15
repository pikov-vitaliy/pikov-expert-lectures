<a id="sources"></a>

## От коммита до файлов на сборочном узле

Git и OBS ведут версии отдельно. Коммит Git фиксирует исходный код в том виде, в каком его сохранил разработчик. Сервер исходных файлов OBS ведёт собственные ревизии пакета. Он хранит исходные файлы пакета – архив с исходным кодом, spec-файл и патчи. Чтобы связать Git с OBS, сохраняют идентификатор коммита, ревизию пакета OBS и файл контрольных сумм – список файлов с их контрольными суммами. Префикс коммита в названии проекта помогает найти проект, но не гарантирует, что содержимое проекта не меняли. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Изменение пакета и запуск сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L680-L740) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356)

### Как меняются исходные файлы пакета

Оригинальный OBS. Показан один из возможных путей, переход к заданию сборки упрощён. Сначала результат работы _service возвращается на сервер исходных файлов, затем планировщик проверяет обновлённые файлы.

[Исходная схема Mermaid](../diagrams/sources.mmd)

```mermaid
flowchart LR
  input["spec-файл и архив<br/>Файлы пакета"]
  commit["Фиксация ревизии<br/>bs_srcserver"]
  rev["Ревизия пакета<br/>Файлы и srcmd5"]
  link["Раскрытие _link<br/>Базовый пакет и патч"]
  service["Режим _service<br/>Сервис или команда"]
  output["Работа сервиса<br/>bs_service"]
  job["Описание задания<br/>Ревизия и зависимости"]
  worker["Сборочный узел<br/>Проверка verifymd5"]
  prep["Развёрнутый код<br/>Распаковка и патчи"]
  input -->|"фиксация"| commit
  commit -->|"запись"| rev
  rev -.->|"если задано"| link
  link -.->|"обработка"| service
  service -.->|"на сервере"| output
  output -->|"через ревизию"| job
  job -->|"назначение"| worker
  worker -->|"spec-файл"| prep
  click input "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846"
  click commit "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097"
  click rev "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356"
  click link "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241"
  click service "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221"
  click output "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174"
  click job "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318"
  click worker "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037"
  click prep "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132"
```

| Элемент | Назначение и основание |
|---|---|
| spec-файл и архив · Файлы пакета | Имена файлов, контрольные суммы и изменения сервер принимает через штатный API. [Метаданные, исходные файлы и команды для проектов и пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) |
| Фиксация ревизии · bs_srcserver | При фиксации сервер исходных файлов связывает новую ревизию со списком файлов. Сведения о коммите Git хранятся отдельно. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) |
| Ревизия пакета · Файлы и srcmd5 | По srcmd5 сервер находит нужную ревизию. Для решения о выпуске дополнительно считают SHA-256 тех файлов, из которых действительно собран пакет. [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) |
| Раскрытие _link · Базовый пакет и патч | Ссылка _link берёт файлы другого, базового пакета и добавляет или изменяет их. Нужно учитывать ревизию базового пакета, на который указывает ссылка. [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) |
| Режим _service · Сервис или команда | Когда выполняется сервис, зависит от выбранного режима. Всё, что сервис получает извне, нужно записывать. [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services) |
| Работа сервиса · bs_service | Если сервис выполняется на сервере, после его работы сервер исходных файлов сохраняет результат через addrev_service. Задание сборки сам сервис не создаёт. [Обработка исходных файлов в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) [Возврат сервиса и фиксация результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L99-L155) |
| Описание задания · Ревизия и зависимости | В описание задания сборки входят выбранный вариант сборки и сборочные зависимости. Это описание получает сборочный узел. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) |
| Сборочный узел · Проверка verifymd5 | Сборочный узел сверяет отсортированный список файлов с данными задания. Это проверка согласованности, а не цифровая подпись. [Загрузка и сверка исходных файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037) |
| Развёрнутый код · Распаковка и патчи | Статическому анализатору может понадобиться исходный код после распаковки архивов, генерации файлов и наложения патчей из spec-файла. [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |

### Что происходит по шагам

1. Передача. Клиент отправляет файлы или их список в API OBS (приложение на Rails), чтобы зафиксировать новую ревизию. API определяет пользователя и проверяет, разрешена ли ему эта операция. Изменение, которое нужно согласовать, можно передать запросом на передачу изменения (submit request). [Метаданные, исходные файлы и команды для проектов и пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Права на исходные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L318-L367) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323)
2. Ревизия. Сервер исходных файлов `bs_srcserver` с библиотекой `BSSrcrep` сохраняет файлы, их контрольные суммы и список файлов ревизии. Несколько ревизий пакета могут ссылаться на одну копию файла, а иногда одну копию используют и разные пакеты. Старые исходные файлы служба `bs_deltastore` может перевести в хранение в виде разностей (дельт). [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Хранение исходных файлов пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) [Сжатие исходных файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_deltastore#L49-L77)
3. Раскрытие ссылки. Файл `_link` связывает пакет с другим, базовым пакетом. При раскрытии ссылки OBS берёт файлы базового пакета и применяет к ним изменения из `_link`. Если ссылка не закреплена на определённой ревизии базового пакета, новая ревизия базы может изменить результат. [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241)
4. Сервисы. Файл `_service` задаёт обработку исходных файлов на сервере: например, загрузку архива, распаковку, подстановку версии. Если режим сервиса требует запуска на сервере, `bs_servicedispatch` передаёт задание службе `bs_service`. Служба получает исходные файлы архивом cpio, готовит рабочий каталог и выполняет заданные преобразования. В серверном режиме результат возвращается на сервер исходных файлов. Дальше метод `addrev_service` делает одно из двух. В старом режиме он фиксирует новую ревизию пакета. В новом режиме он привязывает результат к ревизии через отдельные метаданные сервиса. Если сервис завершился с ошибкой, сервер сохраняет текст ошибки. Кроме серверного, есть ручной, локальный и сборочный режимы. Не каждый сервис заканчивает работу до того, как появится задание сборки (job) – поручение собрать один пакет для одной архитектуры. [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) [Передача задания сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L96-L163) [Обработка исходных файлов в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) [Возврат сервиса и фиксация результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L99-L155) [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services)
5. Планирование. Когда меняется проект или пакет, планировщик (scheduler) получает событие и заново читает данные. Затем он определяет, какие пакеты, в каких репозиториях и для каких архитектур это изменение затронуло. Один пакет с файлом `_multibuild` может дать несколько вариантов сборки. [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) [Варианты одного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Multibuild.pm#L81-L123)
6. Получение исходных файлов. Сборочный узел (worker) – машина, на которой OBS запускает сборку. В функции `getsources` узел запрашивает ревизию по `srcmd5` – контрольной сумме ревизии исходных файлов пакета. Затем он сортирует полученные файлы по имени, составляет список «MD5 и имя файла», считает MD5 этого списка и сравнивает его с `verifymd5` из задания. Если суммы не совпали, узел прерывает обработку задания. Для образов KIWI (инструмент сборки образов ОС) узел загружает ещё и дополнительные исходные зависимости. [Загрузка и сверка исходных файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037)

### Статический анализ: что проверяют и когда

Статический анализ исходного кода (SAST) проводят на двух этапах и проверяют при этом разное. Оба места связаны с доверенным контуром – серверами и хранилищами, где находятся только проверенные компоненты. Исходный код в нём прошёл статический анализ с полным покрытием (100 %), а заимствованные компоненты и зависимости проверены композиционным анализом (SCA) на известные уязвимости по открытым источникам.

**До того как изменение примут в доверенный контур**, анализатор проверяет само изменение и весь исходный код пакета, каким он станет после изменения. **Перед сборкой в доверенном контуре** сохраняют файл контрольных сумм того исходного кода, который реально попадёт в сборку. Это код после раскрытия `_link`, работы сервисов, наложения патчей и генерации файлов. Если исходный код меняется во время `%prep` (этап spec-файла, на котором распаковывают архив и накладывают патчи) или при компиляции, нужен ещё один анализ: подготовленный исходный код проверяют в изолированной среде. Отчёт, полученный заранее по коммиту Git, не распространяется сам собой на файлы, которые появились позже.

Пример: в spec-файле (`.spec`) изменили только версию архива с исходным кодом. Проверка текста spec-файла может пройти успешно. Но код из нового архива анализатор ещё не видел. Достаточного отчёта о проверке этого кода нет, пока не записан хеш нового архива, не наложены патчи и не проанализирован подготовленный исходный код. Для каждого этапа анализа сохраняют, какой код проверяли, каким инструментом, с какими настройками и какое получилось покрытие – доля файлов, которые анализатор действительно обработал. [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

### Что попадает в сборку из-за пределов пакета

| Механизм | Что приходит извне | Как убедиться, что всё берётся локально |
|---|---|---|
| Элемент `path` (откуда репозиторий сборки берёт зависимости) и удалённый проект (проект другой установки OBS) | Конфигурация сборки и сборочные зависимости из другого источника | Пройти все пути `path` до конца, включая косвенные ссылки |
| Download on Demand | OBS может скачать недостающий пакет из внешнего репозитория во время сборки | До запуска сборки сверить настройки и проверить, что нужные файлы уже есть в локальном хранилище |
| `_service` | Загрузка исходного кода или его преобразование | Записать режим, версию сервиса и все файлы, которые он использует; убедиться, что сервис не обращается к внешним адресам |
| `_aggregate` | В репозиторий попадает пакет, уже собранный в другом проекте, репозитории или пакете | Потребовать хеш файла и происхождение сборки (provenance) – запись о том, из какого кода, какими инструментами и где получен файл. Это нужно, даже если пакет не компилировали локально |
| spec-файл и генераторы | Дополнительные зависимости для языков программирования и код, созданный во время сборки | Изолировать сборку от сети, заранее разместить нужные файлы в локальном хранилище и записывать попытки выйти за пределы стенда |

Все эти механизмы реализованы в исходной версии OBS. Если модуль есть в поставке, это ещё не значит, что он включён в конкретном проекте. [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Удалённые проекты и конфигурация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L139-L196) [Проверка данных внешнего источника](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L103-L138) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services)
