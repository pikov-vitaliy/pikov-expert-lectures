<a id="topology"></a>

## Как разнести OBS по серверам

Минимальная логическая схема допускает размещение основных ролей на одном узле. При увеличении нагрузки сервер исходников остаётся общей логической точкой доступа. Нагрузка репозиториев делится между секциями. У каждой секции собственные данные сборки и планировщики по поддерживаемым архитектурам. Рабочие узлы можно наращивать отдельно. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture)

### Логическое разделение по секциям

Оригинальный OBS. Показан пример с двумя секциями. Привязка рабочего узла здесь условная. Реальное назначение зависит от диспетчера и доступного пула.

[Исходная схема Mermaid](../diagrams/topology.mmd)

```mermaid
flowchart LR
  source["Сервер исходников<br/>Маршрутизация"]
  one["Секция A<br/>bs_repserver"]
  two["Секция B<br/>bs_repserver"]
  local["Планировщики A<br/>Состояние секции A"]
  other["Планировщики B<br/>Состояние секции B"]
  work["Распределение<br/>Очереди и ресурсы"]
  x86["Рабочий узел<br/>Пример x86_64"]
  pool["Доступный пул<br/>Возможности узлов"]
  arm["Рабочий узел<br/>Пример aarch64"]
  source -->|"проекты A"| one
  source -->|"проекты B"| two
  one -->|"данные A"| local
  two -->|"данные B"| other
  local -->|"задания"| work
  other -->|"задания"| work
  work -->|"подбор"| pool
  pool -.->|"работа"| x86
  pool -.->|"работа"| arm
  click source "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32"
  click one "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76"
  click two "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76"
  click local "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32"
  click other "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32"
  click work "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359"
  click x86 "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302"
  click pool "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1626-L1673"
  click arm "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359"
```

| Элемент | Назначение и опора в коде |
|---|---|
| Сервер исходников · Маршрутизация | Единая логическая точка для API. Размещение и отказоустойчивость проектируются отдельно. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) |
| Секция A · bs_repserver | Секция хранит состояние своих проектов и обслуживает запросы к их репозиториям. [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) |
| Секция B · bs_repserver | Другая секция отделяет хранение и расчёты другого набора проектов. Совместное использование входов учитывают при переносе. [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) |
| Планировщики A · Состояние секции A | Один процесс планировщика на поддерживаемую архитектуру в данной секции. Обмен с сервером через общее состояние. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) |
| Планировщики B · Состояние секции B | Состав архитектур может отличаться. Нельзя разносить рабочие файлы на несогласованные копии. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) |
| Распределение · Очереди и ресурсы | Логическая роль диспетчеризации. Реальная конфигурация служб и назначения определяется установленными секциями. [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) |
| Рабочий узел · Пример x86_64 | Получает задание для поддерживаемой цели при наличии ресурсов. [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) |
| Доступный пул · Возможности узлов | Сопоставляются архитектуры, ограничения и свободные исполнители. [Регистрация и состояние worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1626-L1673) |
| Рабочий узел · Пример aarch64 | Вторая архитектура показана как вариант развёртывания. Для неё требуется соответствующая проверка выходов. [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) |

### Почему нельзя произвольно разделить службы

`bs_sched`, `bs_repserver` и обслуживающие их процессы работают с общими файлами заданий, состояниями, блокировками и событиями. Например, `bs_sched` открывает именованный канал `.ping`, а запись нового задания делается через XML-файл в каталоге архитектуры. Базовое описание backend прямо предусматривает совместную работу сервера репозиториев и его планировщиков на одной системе. Разносить их на независимые узлы с разными копиями диска без изменения протокола нельзя. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158)

Для двух секций с двумя архитектурами в каждой потребуется четыре роли планировщика. Такой пример описывает структуру. Мощность оценивают отдельно. Если архитектуры распределены неравномерно, нужно сложить их число по секциям. Число исполнителей определяется очередью, требованиями к памяти, поддержкой архитектур, доступностью хранилища и длительностью задач. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [［1］ S. Anttila · TUT, 2011](https://trepo.tuni.fi/bitstream/123456789/20821/7/anttila.pdf)

### Что измерять до масштабирования

| Наблюдение | Первый кандидат на проверку | Что измерить |
|---|---|---|
| Много `blocked` при свободных узлах | Критический путь по зависимостям | Какой пакет удерживает очередь и сколько целей его ждёт |
| Много `scheduled`, машины заняты | Подходящий пул исполнителей | Время от `readytime` до фактического старта по архитектуре и классу ресурсов |
| Загрузка исходников или зависимостей преобладает | Хранилище, сеть, кэш и `bs_getbinariesproxy` | Время передачи, объём, доля попаданий и ошибки чтения |
| Один и тот же проект постоянно перестраивается | Изменяющийся вход, порядок путей или правило пересборки | История, причины, версии зависимостей и конфигурация |
| Пакеты готовы, а выдача задерживается | Очередь подписи, публикация или зеркало | Задержка между готовностью пакета, метаданными и доступностью файла |
| Интерфейс показывает старую проверку | Фоновая очередь, уведомления, кэш или неверный buildid | Последняя позиция событий, текущие идентификаторы и время отчётов |

Эти метрики предлагаются для пилота. Источники данных есть в состояниях заданий и интерфейсах служб. Для оценки нужны серии наблюдений при сопоставимой нагрузке. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Проверка состояния исполнителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_warden#L110-L182) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) [buildid результата архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/build/repository.rb#L8-L15) [buildid опубликованного репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/published.rb#L15-L22) [Как определяется состояние публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825)

### Где проходят границы доверия

- **Внешний доступ.** Открывать пользователям штатную точку входа. Ограничить прямой доступ к внутренним HTTP-службам, базам и каталогам сборки.
- **Выполнение кода.** Разделить недоверенные задания, кандидаты выпуска и работу с ключами. Выдавать заданиям только необходимые входы. Изоляцию и сетевые ограничения проверять отдельно.
- **Эксплуатация.** Согласованно сохранять SQL, исходники, метаданные и необходимые опубликованные наборы. Для секретов и ключей нужен отдельный порядок восстановления. После восстановления сверять ревизии, права, фактическую выдачу и возможность повторной сборки контрольного пакета.
- **Поставка.** Ограничить запись на зеркала и в канал обновлений. Независимым клиентом сверять, что активная версия соответствует разрешённой описи.

Основания для разделения полномочий, защиты результатов и сохранения выпусков приведены в практиках SSDF PS.1–PS.3 и в разделах 5.4, 5.12 и 5.14 ГОСТ Р 56939-2024. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html)
