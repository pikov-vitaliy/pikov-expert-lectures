<a id="iso"></a>

## Как из RPM получается установочный ISO

Для дистрибутива на базе SUSE Linux предлагается различать три поставки. Первая содержит пакеты и обновления. Вторая представляет собой загружаемый установочный носитель. Третья охватывает систему на диске после установки. Даже если они относятся к одной версии, их состав может различаться. В частности, установщик может выбирать профиль, читать дополнительные репозитории и выполнять собственные скрипты. [SUSE · KIWI Image Description](https://documentation.suse.com/appliance/kiwi-9/html/kiwi/image-description.html) [OBS · Package formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-package-formats) [OBS · Supported formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-supported-formats)

### Три состава одной версии

Проект решения. Нажмите на образ, установку и канал обновлений. Их описи следует сравнить для каждого поддерживаемого профиля.

[Исходная схема Mermaid](../diagrams/iso.mmd)

```mermaid
flowchart LR
  base["Снимок SUSE<br/>База и обновления"]
  rpm["Собственные RPM<br/>Патчи и рецепты"]
  set["Готовые пакеты<br/>Зафиксированный набор"]
  profile["Описание продукта<br/>KIWI и профиль"]
  iso["Установочный ISO<br/>Носитель и подпись"]
  os["Установленная ОС<br/>Выбранный профиль"]
  updated["Обновлённая ОС<br/>После перехода"]
  updates["Обновления<br/>Канал репозитория"]
  serv["Сопровождение<br/>Выпуск исправления"]
  base -->|"входы"| rpm
  rpm -->|"готово"| set
  set -->|"репозитории"| profile
  profile -->|"сборка"| iso
  iso -->|"установка"| os
  os -->|"обновить"| updated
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

| Элемент | Назначение и опора в коде |
|---|---|
| Снимок SUSE · База и обновления | Заранее согласованный источник, архитектура, набор модулей, дата и описание всех разрешённых входов. [SUSE · Repository Mirroring Tool, SLES 15 SP7](https://documentation.suse.com/en-us/sles/15-SP7/single-html/SLES-rmt/index.html) [SUSE · Flaw remediation](https://www.suse.com/support/security/flaw-remediation/) |
| Собственные RPM · Патчи и рецепты | Сохранить версии исходных пакетов и все отличия от поставщика. Убедиться, что исправления не потеряны. [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) |
| Готовые пакеты · Зафиксированный набор | Для пилота выбирается неизменяемая версия набора с хешами зависимостей. Она может стать основой разных профилей поставки. [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) |
| Описание продукта · KIWI и профиль | Целевой установщик, пакеты, дополнительные файлы и скрипты. Выбор зависит от варианта установки. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Преобразование описания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L64-L82) |
| Установочный ISO · Носитель и подпись | В накладной фиксируют хеш конечного носителя, контрольную сумму и подпись. Связать список файлов загрузки и образ диска. [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310) [Архитектуры выпуска продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L77-L120) |
| Установленная ОС · Выбранный профиль | Загрузить с диска после установки. Сверить ядро, пакеты, службы и изменённые установщиком файлы. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Обновлённая ОС · После перехода | Отдельная проверка от ранее разрешённой версии до целевой с учётом обновления метаданных. [Приёмка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65) |
| Обновления · Канал репозитория | Требуют такого же контроля выдачи, как и новый образ. Набор обновлений может меняться после выпуска ISO. [Обработка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) |
| Сопровождение · Выпуск исправления | Новый утверждённый пакет и перечень исправлений получают самостоятельное решение о выпуске. [Проверки целей и архитектур обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L68-L104) |

### 1. Зафиксировать базу дистрибутива

Определить редакцию, версию, архитектуру, набор модулей или расширений и дату среза. Включить в опись базовые RPM, выбранные обновления, связанные исходные RPM, патчи и сведения о поставщике. Для собственного пакета указать родительский исходник и версию внесённых изменений. Отдельно установить, что разрешено получать и распространять для выбранной поставки.

Если выбрана поддерживаемая редакция SUSE Linux Enterprise, для локального зеркала разрешённых репозиториев можно рассмотреть Repository Mirroring Tool (RMT). Конкретные возможности проверяют по документации соответствующей версии. RMT отвечает за зеркалирование. Фиксация снимка, импорт в доверенную область OBS, учёт происхождения и запрет подмены входов остаются самостоятельными задачами. Выбор RMT не является требованием OBS. [SUSE · Repository Mirroring Tool, SLES 15 SP7](https://documentation.suse.com/en-us/sles/15-SP7/single-html/SLES-rmt/index.html) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Удалённые проекты и конфигурация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L139-L196)

Для анализа исправлений использовать данные, соответствующие продукту и версии. Поставщик может перенести исправление в поддерживаемую версию пакета без перехода на последнюю версию upstream. Сверяйте полную редакцию пакета и бюллетень. После изменения пакета внутри собственного дистрибутива отдельно докажите, что исправление сохранилось. [SUSE · Flaw remediation](https://www.suse.com/support/security/flaw-remediation/) [SUSE · OVAL](https://www.suse.com/support/security/oval/) [SUSE · Update advisories](https://www.suse.com/support/update/announcement/)

### 2. Выбрать тип носителя

| Вариант | Что описать в OBS | Что на самом деле проверять |
|---|---|---|
| Образ готовой системы | Описание KIWI, профиль, репозитории, пакеты, дополнительные файлы и скрипты | Файловую систему образа и то, что оказалось на диске после развёртывания |
| Установочный носитель продукта | Описание продукта, наборы архитектур и пакетов, установщик, метаданные установки, контент носителя | Загрузку, выбор профиля, зависимости установщика, офлайн-установку и фактически установленный набор |
| Загрузочный ISO с сетевой установкой | Минимальная среда установки, закреплённый источник содержимого, контроль версий и доверия | Одновременно загрузочный ISO и снимок разрешённых репозиториев. При его изменении меняется предмет допуска |

В OBS 2.10.34 есть отдельные обработчики. `KiwiImage.pm` расширяет пути, получает конфигурацию, проверяет доступность репозиториев, зависимости образа и необходимость ожидания. `KiwiProduct.pm` учитывает архитектуры продукта и архитектуру, на которой создаётся носитель. В дереве есть и `bs_productconvert` для преобразования описания продукта в материалы KIWI и spec. Наличие этих ветвей в коде не определяет, какая используется у конкретного дистрибутива. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Ожидание зависимостей образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L260-L282) [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310) [Архитектуры выпуска продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L77-L120) [Параметры задания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L473-L536) [Преобразование описания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L64-L82)

### 3. Дождаться нужной версии пакетов

Проекты OBS для пилота можно назвать `Base:Snapshot`, `Product:Packages` и `Product:Images`. Это условные имена. В первой области фиксируется утверждённая база, во второй собираются собственные изменения, в третьей формируется носитель. Включать в последнюю область нужно именно разрешённое поколение пакетов. Единая изменяемая ветка `latest` у зависимостей мешает повторить анализ.

Проверяйте не только `path` в метаданных проекта. У описания KIWI есть свой набор путей. Код `KiwiImage::check` расширяет их, добавляет контекст собственной цели при расчёте конфигурации и может вернуть `broken` или `blocked` при проблемах с репозиториями или зависимостями. При отсутствии обычного пути у репозитория используются в том числе репозитории KIWI для подготовки окружения. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Ожидание зависимостей образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L260-L282) [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310)

### 4. Сформировать предмет допуска

| Что входит в опись | Зачем |
|---|---|
| Точное имя, назначение, архитектура, размер и SHA-256 каждого ISO | Отличить два файла одной версии, в том числе после переподписи |
| Загрузчик, ядро, initrd, установщик и применимый профиль Secure Boot | Проверить загрузку на поддерживаемой платформе. Подписанная сумма ISO не подтверждает прохождение всей цепочки загрузки |
| Перечень RPM носителя и конечной установки, хеши, исходные пакеты и отклонения | Найти лишний пакет, пропущенную зависимость и различия профилей |
| SBOM для каждого предмета, сгенерированные файлы и языковые библиотеки | Обнаружить компоненты, которые не видны в списке верхнеуровневых RPM |
| Идентификаторы снимка репозитория и подписанных метаданных обновления | Связать установку и дальнейшее обслуживание с той версией, которую проверили |
| Результаты контрольной установки и перехода с прежней версии | Выявить проблемы эксплуатации, которые невозможно обнаружить чтением исходников |

Если выпускается только один ISO, первый опыт можно провести на одной архитектуре и одном поддерживаемом профиле. До распространения выводов на другие профили необходимо проверить их собственный набор пакетов, настройки и способ загрузки. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html)

### 5. Выпустить обновление, не потеряв связь с ISO

В OBS существуют отдельные действия сопровождения. Например, `maintenance_release` вызывает перенос пакета, проверяет цели и совместимость архитектур, участвует в фиксации обновления. `Patchinfo.pm` работает с описанием исправления. Маршрут обновления нужно включить в те же правила, что и выпуск ISO. Если версия на носителе остаётся прежней, новый репозиторий обновлений всё равно получает собственную опись, решение и проверку перехода. [Приёмка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65) [Проверки целей и архитектур обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L68-L104) [Обработка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87)
