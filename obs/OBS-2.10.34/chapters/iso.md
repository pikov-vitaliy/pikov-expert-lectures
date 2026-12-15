<a id="iso"></a>

## Как из пакетов RPM собирают установочный ISO

Для дистрибутива на базе SUSE Linux стоит различать три вида поставки: пакеты и обновления, загрузочный установочный носитель и систему на диске после установки. Даже в одной версии их состав может различаться. Например, установщик может выбирать профиль, читать дополнительные репозитории и выполнять свои скрипты. [SUSE · KIWI Image Description](https://documentation.suse.com/appliance/kiwi-9/html/kiwi/image-description.html) [OBS · Package formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-package-formats) [OBS · Supported formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-supported-formats)

### Три состава одной версии

Предлагаемое решение. Нажмите на образ, установленную систему и репозиторий обновлений. Их состав сравнивают для каждого поддерживаемого профиля.

[Исходная схема Mermaid](../diagrams/iso.mmd)

```mermaid
flowchart LR
  base["Срез SUSE<br/>База и обновления"]
  rpm["Собственные RPM<br/>Патчи и spec-файлы"]
  set["Готовые пакеты<br/>Срез репозитория"]
  profile["Описание образа<br/>KIWI и профиль"]
  iso["Образ ISO<br/>Носитель и подпись"]
  os["Установленная ОС<br/>Выбранный профиль"]
  updated["Обновлённая ОС<br/>После обновления"]
  updates["Обновления<br/>Репозиторий обновлений"]
  serv["Сопровождение<br/>Выпуск исправления"]
  base -->|"основа"| rpm
  rpm -->|"сборка"| set
  set -->|"репозитории"| profile
  profile -->|"сборка"| iso
  iso -->|"установка"| os
  os -->|"обновление"| updated
  serv -->|"решение"| updates
  updates -->|"пакеты"| updated
  click rpm "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168"
  click set "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199"
  click profile "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130"
  click iso "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310"
  click updated "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65"
  click updates "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137"
  click serv "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L68-L104"
```

| Элемент | Назначение и основание |
|---|---|
| Срез SUSE · База и обновления | Срез репозиториев SUSE – их состояние на заданную дату, которое больше не меняется. Заранее согласуют источник, архитектуру, набор модулей, дату и список всего, из чего разрешено собирать. [SUSE · Repository Mirroring Tool, SLES 15 SP7](https://documentation.suse.com/en-us/sles/15-SP7/single-html/SLES-rmt/index.html) [SUSE · Flaw remediation](https://www.suse.com/support/security/flaw-remediation/) |
| Собственные RPM · Патчи и spec-файлы | Сохраняют версии SRC-RPM и все отличия от поставщика дистрибутива. Проверяют, что исправления не потеряны. [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) |
| Готовые пакеты · Срез репозитория | Для пилота выбирают срез репозитория с хешами всех зависимостей. На его основе можно собрать разные профили поставки. [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) |
| Описание образа · KIWI и профиль | Описание образа KIWI задаёт установщик, пакеты, дополнительные файлы и скрипты. Что выбрать, зависит от варианта установки. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Преобразование описания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L64-L82) |
| Образ ISO · Носитель и подпись | В состав выпуска записывают хеш итогового образа, контрольную сумму и подпись. Список загрузочных файлов связывают с образом диска. [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310) [Архитектуры выпуска продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L77-L120) |
| Установленная ОС · Выбранный профиль | После установки систему загружают с диска. Сверяют ядро, пакеты, службы и файлы, которые изменил установщик. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Обновлённая ОС · После обновления | Отдельно проверяют обновление с версии, которую ранее разрешили выпустить, до новой, включая обновление метаданных. [Приёмка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65) |
| Обновления · Репозиторий обновлений | Обновления выпускают по тем же правилам, что и новый образ. Состав обновлений может меняться после выпуска ISO. [Обработка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) |
| Сопровождение · Выпуск исправления | Новый пакет с исправлением и перечень исправлений выпускают по отдельному решению. [Проверки целей и архитектур обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L68-L104) |

### 1. Зафиксировать базу дистрибутива

Сначала определяют редакцию, версию, архитектуру, модули или расширения и дату среза репозитория. Срез репозитория – состояние репозитория на заданную дату, которое больше не меняется. В перечень базы записывают базовые пакеты RPM, выбранные обновления, соответствующие им SRC-RPM, патчи и сведения о поставщике. SRC-RPM – пакет, в котором лежат архив с исходным кодом, патчи и spec-файл. Для собственного пакета указывают исходный код, на основе которого он создан, и версию внесённых изменений. Отдельно выясняют, что можно получать и распространять в этой поставке.

Если в основе дистрибутива поддерживаемая редакция SUSE Linux Enterprise, для локального зеркала разрешённых репозиториев можно рассмотреть Repository Mirroring Tool (RMT). Что умеет RMT, проверяют по документации нужной версии. Задача RMT – зеркалирование репозиториев. Сделать срез, загрузить его в доверенный контур OBS, записать происхождение каждого пакета и защитить исходные файлы и сборочные зависимости от подмены – отдельные задачи. Доверенный контур – серверы и хранилища, где находятся только проверенные компоненты. Исходный код в нём прошёл статический анализ с полным покрытием, а заимствованные компоненты и зависимости проверены на известные уязвимости по открытым источникам (композиционный анализ, SCA). Пакеты, которые пришли из внешних репозиториев и ещё не прошли эти проверки, относятся к внешнему (непроверенному) контуру. Для каждого пакета записывают, откуда и в какой версии он получен. OBS не требует RMT. [SUSE · Repository Mirroring Tool, SLES 15 SP7](https://documentation.suse.com/en-us/sles/15-SP7/single-html/SLES-rmt/index.html) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Удалённые проекты и конфигурация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L139-L196)

Для анализа исправлений берут данные именно для этого продукта и версии. Поставщик может перенести исправление в пакет более старой или более новой версии и при этом не переходить на последнюю версию upstream (исходного проекта). Поэтому полную версию пакета вместе с номером сборки (Release) сверяют с бюллетенем безопасности поставщика. Если пакет изменили в собственном дистрибутиве, отдельно проверяют и подтверждают, что исправление в нём осталось. [SUSE · Flaw remediation](https://www.suse.com/support/security/flaw-remediation/) [SUSE · OVAL](https://www.suse.com/support/security/oval/) [SUSE · Update advisories](https://www.suse.com/support/update/announcement/)

### 2. Выбрать тип носителя

| Вариант | Что описывают в OBS | Что проверяют на деле |
|---|---|---|
| Образ готовой системы | Описание образа KIWI, профиль, репозитории, пакеты, дополнительные файлы и скрипты | Файловую систему образа и то, что оказалось на диске после развёртывания |
| Установочный носитель продукта | Описание продукта, список архитектур и пакетов, установщик, метаданные установки, содержимое носителя | Загрузку, выбор профиля, зависимости установщика, установку без сети и то, что в итоге установилось |
| Загрузочный ISO с установкой по сети | Минимальная среда установки, закреплённый источник пакетов, контроль версий и доверия к источнику | И сам загрузочный ISO, и срез разрешённых репозиториев. Если срез изменился, меняется и то, что проверяют и выпускают |

В OBS 2.10.34 образы и носители обрабатывают разные модули планировщика. `KiwiImage.pm` раскрывает пути к репозиториям, получает конфигурацию сборки, проверяет, доступны ли репозитории, разрешаются ли зависимости образа и не нужно ли подождать. `KiwiProduct.pm` учитывает архитектуры продукта и архитектуру, на которой собирают носитель. Кроме того, в коде есть `bs_productconvert`: он преобразует описание продукта в файлы для KIWI и spec-файл. То, что эти модули есть в коде, ещё не говорит, какой из них использует конкретный дистрибутив. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Ожидание зависимостей образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L260-L282) [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310) [Архитектуры выпуска продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L77-L120) [Параметры задания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L473-L536) [Преобразование описания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L64-L82)

### 3. Дождаться нужной версии пакетов

Проект OBS – это пакеты, права, репозитории и настройки сборки. Для пилота проекты можно назвать `Base:Snapshot`, `Product:Packages` и `Product:Images`. Имена условные. В первом проекте лежит утверждённая база, во втором собирают собственные изменения, в третьем собирают носитель. В третий проект должны попасть именно те версии пакетов, которые разрешены к выпуску. Если зависимости берутся из одной изменяемой ветки `latest`, повторить анализ на тех же версиях пакетов будет трудно.

Проверять нужно не только `path` в метаданных проекта. У описания KIWI свой список путей к репозиториям. Функция `KiwiImage::check` раскрывает его, при получении конфигурации ставит первым собственный репозиторий сборки и может вернуть состояние `broken` или `blocked`, если репозитории недоступны или зависимости не готовы. Если у репозитория OBS нет обычного `path`, репозитории из описания KIWI используются в том числе для подготовки сборочной среды. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Ожидание зависимостей образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L260-L282) [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310)

### 4. Определить состав выпуска

Состав выпуска – всё, что выпускают и проверяют в одной версии. Что в него входит, показано в таблице.

| Что входит в состав выпуска | Зачем |
|---|---|
| Точное имя, назначение, архитектура, размер и SHA-256 каждого ISO | Отличить два файла одной версии, в том числе после повторной подписи |
| Загрузчик, ядро, initrd, установщик и профиль Secure Boot, если он применяется | Проверить загрузку на поддерживаемой платформе. Подписанная контрольная сумма ISO не доказывает, что проходит вся цепочка загрузки |
| Перечень RPM на носителе и в установленной системе, их хеши, SRC-RPM и отклонения | Найти лишний пакет, пропущенную зависимость и различия между профилями |
| SBOM для пакетов и обновлений, установочного образа и установленной системы; сгенерированные файлы и библиотеки языков программирования | Найти компоненты, которых не видно в списке пакетов RPM верхнего уровня |
| Идентификаторы среза репозитория и подписанных метаданных обновлений | Связать установку и последующие обновления именно с той версией, которую проверили |
| Результаты контрольной установки и обновления с предыдущей версии | Найти проблемы эксплуатации, которые нельзя увидеть, читая исходный код |

Если выпускают только один ISO, пилот можно провести на одной архитектуре и одном поддерживаемом профиле. Прежде чем переносить выводы на другие профили, проверяют их собственный перечень пакетов, настройки и способ загрузки. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64)

### 5. Выпустить обновление и сохранить связь с ISO

Для сопровождения в OBS есть отдельные действия. Например, `maintenance_release` переносит пакет, проверяет целевые проекты выпуска и совместимость архитектур и участвует в фиксации обновления. `Patchinfo.pm` работает с описанием исправления. Обновления нужно выпускать по тем же правилам, что и ISO. Даже если версия на носителе не меняется, для нового репозитория обновлений отдельно определяют состав выпуска, принимают решение о выпуске и проверяют обновление с прежней версии. [Приёмка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65) [Проверки целей и архитектур обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L68-L104) [Обработка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87)
