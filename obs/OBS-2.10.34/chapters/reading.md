<a id="reading"></a>

## Основания и границы анализа

### Что проверено

Разбор относится к тегу **2.10.34** проекта openSUSE/open-build-service. Для ссылок на код зафиксирован коммит `fa51210541b4710b6d48bd3d44b298aa49726652`. Объект аннотированного тега `7360c7498cc5fdf2f598877bffcc95df9380d0ac` указывает на этот коммит. В локальной копии оригинального репозитория проверить соответствие можно командами `git rev-parse refs/tags/2.10.34` и `git rev-parse "2.10.34^{commit}"`. Методы HTTP сверялись с маршрутами Rails, логика приёмки с моделями, контроллерами и задачами, движение файлов с реализацией backend. Документация описывает назначение механизмов, а ссылки на строки показывают поведение этой версии. В других выпусках названия, форматы и проверки могут отличаться. [OBS · тег 2.10.34](https://github.com/openSUSE/open-build-service/releases/tag/2.10.34) [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS · Выпуск 2.10.34](https://openbuildservice.org/2026/08/07/tiny-wins/) [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32)

Рассмотрены служебные программы backend, модели и обработчики Rails, очереди, источники данных, подпись, публикация, типы заданий, интерфейсы приёмки и выпуска. Сборочный инструмент `build` сопровождается отдельно. В дереве указанного коммита указатель `src/backend/build` имеет значение `83be5905c8a3daf49f1ae8849ae6fceb56242cd3`. Для промышленной установки следует получить версии реально установленных пакетов и их патчи. [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin)

Не исследовались параметры конкретной организации. Неизвестны версия OBS с локальными изменениями, выбранный тип ISO, состав каналов и зеркал, сценарии CI, политика ключей, исключения и полномочия администраторов. Оценка затрат качественная. Воспроизведение демонстрационных решений не заменяет проверку установленной системы. [Матрица пилота](tests.md) содержит условия для такой проверки.

### Нормативные ориентиры

Сопоставление показывает, где собирать свидетельства. Указаны официальная карточка Росстандарта и открытая копия текста ГОСТ Р 56939-2024 с номерами пунктов. Обязательность требований и достаточность доказательств определяются отдельно для продукта, договора и процесса оценки. **Заключение о соответствии не выдаётся.** [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

| Предмет | ГОСТ Р 56939-2024 | NIST SSDF 1.1 | Что запросить у команды |
|---|---|---|---|
| Модель системы и изменения | 5.4, 5.5, 5.6 | PO.4, PW.1, PW.2 | Версии архитектуры, границы доверия, история изменений и критерии приёмки |
| Код и допуск исходников | 5.10, 5.14 | PS.1, PW.7 | Роли, принятая ревизия, протокол рецензии, охват и результат SAST |
| Сборочная среда | 5.12, 5.14 | PO.5, PW.6 | Настройки изоляции, перечень входов, параметры компиляции, состояние исполнителя |
| Заимствованные компоненты | 5.16 | PW.4, RV.1, RV.2 | SBOM, база на дату проверки, применимость, устранение и повторная оценка |
| Работа исполняемого кода | 5.11, 5.18, 5.19 | PW.8 | Профиль установленной ОС, цели испытаний, результаты, ограничения и повторяемость |
| Выпуск, защита и хранение | 5.4, 5.12, 5.14 | PS.2, PS.3 | Опись, подписи, свидетельства происхождения, журнал решения и восстановление |

Подразделы 5.11.2.7 и 5.11.2.8 следует учитывать при планировании фаззинг-тестирования. Проверка веб-интерфейса по OWASP WSTG охватывает веб-приложение. Она не доказывает проверку всего кода ОС. Для происхождения сборки полезна схема SLSA Provenance, для обоснования применимости уязвимости подходит VEX, для анализа устаревших и смешанных обновлений используется модель угроз TUF. Это разные задачи. [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/)

### Что дают исследования

| Работа | Что можно использовать | Чего из неё не следует |
|---|---|---|
| [［1］ S. Anttila · TUT, 2011](https://trepo.tuni.fi/bitstream/123456789/20821/7/anttila.pdf). Sami Anttila. *Resource Sharing for Open Build Service*. Магистерская работа, Tampere University of Technology, 2011 | Исторический контекст распределения работы между сборочными узлами OBS | Производительность текущей редакции и безопасный размер пула исполнителей |
| [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias). S. Torres-Arias, H. Afzali, T. K. Kuppusamy, R. Curtmola, J. Cappos. *in-toto. Providing farm-to-table guarantees for bits and bytes*. USENIX Security, 2019 | Подписанные свидетельства об участниках, входах и результатах шагов | Наличие встроенной реализации такого полного протокола в OBS |
| [［16］ G. Klees и др. · CCS, 2018](https://arxiv.org/abs/1808.09700). G. Klees, A. Ruef, B. Cooper, S. Wei, M. Hicks. *Evaluating Fuzz Testing*. CCS, 2018. [DOI 10.1145/3243734.3243804](https://doi.org/10.1145/3243734.3243804) | Контроль начального корпуса, бюджета, повторных запусков и сравнимости экспериментов | Универсальный порог времени, после которого можно считать программу проверенной |
| [［20］ S. Yu и др. · DSN, 2024](https://www.cs.ucr.edu/~heng/pubs/sbom-dsn24.pdf). S. Yu, W. Song, X. Hu, H. Yin. *On the Correctness of Metadata-Based SBOM Generation. A Differential Analysis Approach*. DSN, 2024. [DOI 10.1109/DSN58291.2024.00018](https://doi.org/10.1109/DSN58291.2024.00018) | Обнаруженные расхождения между генераторами дают основание сверять состав с файлами и пакетными данными | Доля ошибок для конкретного генератора на RPM или ISO этого проекта |
| [［21］ W. Charoenwet и др. · ISSTA, 2024](https://arxiv.org/abs/2407.12241). W. Charoenwet, P. Thongtanunam, V.-T. Pham, C. Treude. *An Empirical Study of Static Analysis Tools for Secure Code Review*. ISSTA, 2024. [DOI 10.1145/3650212.3680313](https://doi.org/10.1145/3650212.3680313) | Исследование на изменениях C и C++ показывает ограничения автоматических предупреждений при рецензировании | Измеренное покрытие выбранного локального анализатора и отсутствие ошибок при пустом отчёте |

Для работ с DOI указаны постоянные идентификаторы. Ссылки на доступные полные тексты или препринты могут вести в авторские архивы. Публикации дают основание выбрать метод проверки. Состояние конкретного модуля OBS устанавливают по исходному коду и результатам испытаний.

### Что уточнить до оценки трудозатрат

1. Какой выпуск OBS используется и какие локальные изменения затрагивают права, задания и публикацию?
2. Выходом будет установочный носитель с выбором пакетов, готовая система на диске или оба варианта? Какие архитектуры и профили обязательны?
3. Какие репозитории SUSE и собственные источники входят в снимок? Кто принимает исправления и следит за поддержкой версий?
4. Кто может получить двоичные файлы до выпуска, в том числе через другую сборку, зеркало или доступ к хранилищу?
5. Кто контролирует конфигурацию CI, политики, подписи и переключение канала? Как действуют при недоступности анализатора или отзыве версии?

### Термины для обсуждения

| Термин | Что означает в разборе |
|---|---|
| OBS, Open Build Service | Система управления исходниками, сборкой и распространением пакетов и образов |
| Upstream | Оригинальный открытый проект. Патчи конкретной установки рассматриваются отдельно |
| `osc` | Клиент командной строки для работы с API OBS |
| RPM, SRPM, spec | Формат пакетов, пакет исходных материалов и текстовое описание сборки |
| KIWI | Инструмент создания образов по описанию, в том числе с профилями и списком репозиториев |
| ISO | Файл образа носителя. Установленная система может получить другой набор пакетов |
| CI | Непрерывная интеграция. В рассматриваемой схеме служба CI связывает версию исходников с запуском проверок и выполнением работ в OBS |
| Submit request, review | Запрос на приёмку изменения и рецензирование этого запроса |
| Staging | Совместная проверка отобранного набора изменений перед приёмкой |
| SAST | Статический анализ кода. Результат имеет смысл для конкретных файлов, правил и конфигурации |
| SCA | Анализ состава программ, версий, происхождения, известных уязвимостей и лицензионных условий |
| SBOM | Машиночитаемая опись программных компонентов с заданной областью охвата |
| VEX | Сведения о применимости конкретной уязвимости к определённому продукту, включая обоснование |
| DAST | Динамический анализ работающего приложения через доступные ему интерфейсы |
| Фаззинг | Повторные испытания изменяемыми входными данными с наблюдением за поведением программы |
| Кандидат | Зафиксированная версия файлов, подготовленная для проверки и возможного выпуска |
| Поколение канала | Номер конкретного состояния выдачи. Защищает от потери более нового решения при конкурентной смене версии |
| Свидетельство | Запись о том, кто, что, когда и по каким правилам проверил и с каким результатом |
| Допуск | Разрешение применить конкретный набор к определённому каналу при сохранении проверенных условий |

В словаре приведены рабочие значения для предлагаемой схемы. Последние четыре термина не обозначают имена полей API OBS. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) [SUSE · KIWI Image Description](https://documentation.suse.com/appliance/kiwi-9/html/kiwi/image-description.html) [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)


### Указатель источников

Ссылки на код ведут к фиксированной версии. Страницы руководств и спецификаций могут обновляться. Для работы без подключения доступны объяснения, схемы и перечень путей. Чтобы открыть оригинальные документы и исходные строки по ссылкам, потребуется подключение к соответствующему сайту.

#### Код OBS

- [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) · src/backend/DESIGN · 1–32
- [Адреса серверов и доступ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L34-L66) · src/backend/BSConfig.pm.template · 34–66
- [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) · src/api/config/routes.rb · 805–846
- [Маршруты сборки и файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L484-L500) · src/api/config/routes.rb · 484–500
- [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) · src/api/app/controllers/application_controller.rb · 6–51
- [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) · src/api/app/models/project.rb · 20–55
- [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) · src/api/app/models/package.rb · 24–73
- [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) · src/api/app/models/relationship.rb · 1–19
- [Область действия флагов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/flag.rb#L1-L46) · src/api/app/models/flag.rb · 1–46
- [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) · src/api/app/models/repository.rb · 1–21
- [Чтение и запись проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L15-L45) · src/api/app/controllers/source_project_meta_controller.rb · 15–45
- [Команды пакета и полномочия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L143-L231) · src/api/app/controllers/source_controller.rb · 143–231
- [Права на исходные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L318-L367) · src/api/app/controllers/source_controller.rb · 318–367
- [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) · src/api/config/database.yml.example · 9–13
- [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) · src/api/lib/backend/connection.rb · 1–45
- [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) · src/api/config/clock.rb · 5–38
- [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) · src/api/app/models/update_notification_events.rb · 8–64
- [Интерфейс уведомлений](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Notify.pm#L33-L46) · src/backend/BSSrcServer/Notify.pm · 33–46
- [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66) · src/api/app/controllers/trigger_controller.rb · 1–66
- [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) · src/backend/bs_srcserver · 3025–3097
- [Изменение пакета и запуск сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L680-L740) · src/backend/bs_srcserver · 680–740
- [Хранение файлов исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169) · src/backend/BSSrcrep.pm · 129–169
- [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) · src/backend/BSSrcrep.pm · 314–356
- [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) · src/backend/BSSrcServer/Link.pm · 209–241
- [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) · src/backend/BSSrcServer/Service.pm · 184–221
- [Возврат сервиса и фиксация результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L99-L155) · src/backend/BSSrcServer/Service.pm · 99–155
- [Передача задания сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L96-L163) · src/backend/bs_servicedispatch · 96–163
- [Обработка исходников в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) · src/backend/bs_service · 116–174
- [Сжатие исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_deltastore#L49-L77) · src/backend/bs_deltastore · 49–77
- [Варианты одного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Multibuild.pm#L81-L123) · src/backend/BSSrcServer/Multibuild.pm · 81–123
- [Удалённые проекты и конфигурация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L139-L196) · src/backend/BSSrcServer/Remote.pm · 139–196
- [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) · src/backend/BSSrcServer/Partition.pm · 26–76
- [Проверка данных внешнего источника](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L103-L138) · src/backend/bs_dodup · 103–138
- [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) · src/backend/bs_srcserver · 4383–4415
- [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) · src/backend/BSSched/EventHandler.pm · 139–192
- [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) · src/backend/bs_sched · 983–1015
- [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) · src/backend/BSSched/BuildJob/Package.pm · 73–168
- [Сравнение входов сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L226-L284) · src/backend/BSSched/BuildJob/Package.pm · 226–284
- [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) · src/backend/BSSched/BuildJob/Aggregate.pm · 83–133
- [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) · src/backend/BSSched/BuildJob/KiwiImage.pm · 76–130
- [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310) · src/backend/BSSched/BuildJob/KiwiImage.pm · 288–310
- [Обработка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137) · src/backend/BSSched/BuildJob/Patchinfo.pm · 97–137
- [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) · src/backend/BSSched/BuildJob.pm · 293–318
- [Регистрация и состояние worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1626-L1673) · src/backend/bs_repserver · 1626–1673
- [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) · src/backend/bs_dispatch · 1316–1359
- [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) · src/backend/bs_dispatch · 284–302
- [Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037) · src/backend/bs_worker · 998–1037
- [Получение двоичных зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1387-L1416) · src/backend/bs_worker · 1387–1416
- [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) · src/backend/bs_worker · 3085–3132
- [Проверка узла до сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3513-L3523) · src/backend/bs_worker · 3513–3523
- [Проверка узла после сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3841-L3854) · src/backend/bs_worker · 3841–3854
- [Отправка результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3981) · src/backend/bs_worker · 3962–3981
- [Проверка состояния исполнителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_warden#L110-L182) · src/backend/bs_warden · 110–182
- [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) · src/backend/bs_repserver · 2137–2158
- [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) · src/backend/bs_repserver · 2384–2414
- [Результат подписи и событие](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L579-L594) · src/backend/bs_signer · 579–594
- [Вызов инструмента подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L373-L407) · src/backend/bs_signer · 373–407
- [Обработка события built](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L127) · src/backend/BSSched/EventHandler.pm · 94–127
- [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) · src/backend/BSSched/BuildJob.pm · 484–525
- [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) · src/backend/BSSched/BuildRepo.pm · 153–199
- [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) · src/backend/BSSched/Checker.pm · 1095–1149
- [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) · src/backend/BSSched/PublishRepo.pm · 176–204
- [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) · src/backend/BSSched/PublishRepo.pm · 309–326
- [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) · src/backend/bs_publish · 2878–2926
- [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) · src/backend/bs_publish · 1715–1786
- [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) · src/backend/bs_publish · 710–751
- [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) · src/backend/bs_publish · 1463–1498
- [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) · src/api/app/controllers/build/file_controller.rb · 1–40
- [Команды запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/request_controller.rb#L83-L103) · src/api/app/controllers/request_controller.rb · 83–103
- [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) · src/api/app/models/bs_request.rb · 579–609
- [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) · src/api/app/models/bs_request_permission_check.rb · 265–323
- [Проверка прав в целях](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L342-L402) · src/api/app/models/bs_request_permission_check.rb · 342–402
- [Принятие submit и копирование исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89) · src/api/app/models/bs_request_action_submit.rb · 68–89
- [Команда выпуска проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L548-L592) · src/api/app/controllers/source_controller.rb · 548–592
- [Выпуск пакета в указанную цель](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L997-L1045) · src/api/app/controllers/source_controller.rb · 997–1045
- [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) · src/api/app/helpers/maintenance_helper.rb · 43–87
- [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) · src/api/app/helpers/maintenance_helper.rb · 216–236
- [Условная подпись копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2566-L2583) · src/backend/bs_repserver · 2566–2583
- [Маршруты status_reports](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L849-L894) · src/api/config/routes.rb · 849–894
- [Выбор получателя отчёта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/concerns/set_checkable.rb#L12-L43) · src/api/app/controllers/status/concerns/set_checkable.rb · 12–43
- [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) · src/api/app/controllers/status/checks_controller.rb · 11–62
- [Настройка обязательных имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L17-L44) · src/api/app/controllers/status/required_checks_controller.rb · 17–44
- [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) · src/api/app/policies/status/report_policy.rb · 1–24
- [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54) · src/api/app/models/status/report.rb · 10–54
- [Состояния проверок](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/check.rb#L10-L41) · src/api/app/models/status/check.rb · 10–41
- [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) · src/api/app/models/project.rb · 1591–1613
- [Требования к запросу по целевым проектам](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L1120-L1122) · src/api/app/models/bs_request.rb · 1120–1122
- [buildid результата архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/build/repository.rb#L8-L15) · src/api/lib/backend/api/build/repository.rb · 8–15
- [buildid опубликованного репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/published.rb#L15-L22) · src/api/lib/backend/api/published.rb · 15–22
- [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) · src/api/app/models/concerns/staging_project.rb · 165–183
- [Маршрут приёмки staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L795) · src/api/config/routes.rb · 785–795
- [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) · src/api/app/controllers/staging/staging_projects_controller.rb · 43–57
- [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) · src/api/app/jobs/staging_project_accept_job.rb · 1–23
- [Ожидания штатных тестов staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/models/project/staging_project_spec.rb#L107-L148) · src/api/spec/models/project/staging_project_spec.rb · 107–148
- [Пример XML отчёта из теста](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/controllers/status/checks_controller_spec.rb#L15-L26) · src/api/spec/controllers/status/checks_controller_spec.rb · 15–26
- [Пример XML обязательной проверки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/fixtures/files/required_check.xml#L1-L3) · src/api/spec/fixtures/files/required_check.xml · 1–3
- [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) · src/api/app/models/repository_architecture.rb · 8–15
- [Идентификатор опубликованного набора](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L256-L259) · src/api/app/models/repository.rb · 256–259
- [Ожидание рецензий и overall_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L79-L111) · src/api/app/models/concerns/staging_project.rb · 79–111
- [Какие репозитории ещё строятся](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L185-L206) · src/api/app/models/concerns/staging_project.rb · 185–206
- [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) · src/backend/bs_sched · 391–410
- [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163) · src/backend/BSConfig.pm.template · 157–163
- [События built и uploadbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L568-L594) · src/backend/bs_signer · 568–594
- [Объекты и имена обязательных проверок](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L56-L87) · src/api/app/controllers/status/required_checks_controller.rb · 56–87
- [Как определяется состояние публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825) · src/backend/bs_repserver · 1813–1825
- [Проверки внутри выбранных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570) · src/api/app/models/project.rb · 1563–1570
- [Приём готовой копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L65) · src/backend/BSSched/BuildJob/Upload.pm · 37–65
- [Отношение ReleaseTarget](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/release_target.rb#L1-L5) · src/api/app/models/release_target.rb · 1–5
- [Расположение исходников и деревьев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L31-L43) · src/backend/BSSrcrep.pm · 31–43
- [Комментарий и обработка update](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L8-L26) · src/api/app/controllers/status/checks_controller.rb · 8–26
- [Чтение отчёта и недостающих имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/reports_controller.rb#L1-L21) · src/api/app/controllers/status/reports_controller.rb · 1–21
- [Поиск перед удалением и чтение имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L89-L108) · src/api/app/controllers/status/required_checks_controller.rb · 89–108
- [Чтение событий каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L884) · src/backend/bs_sched · 864–884
- [Параметры создания метаданных RPM](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L586-L655) · src/backend/bs_publish · 586–655
- [Массив required_checks](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/checkable.rb#L1-L8) · src/api/app/models/status/checkable.rb · 1–8
- [Предварительный поиск при удалении имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L6-L16) · src/api/app/controllers/status/required_checks_controller.rb · 6–16
- [Фильтры запроса состояния проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6704-L6710) · src/backend/bs_srcserver · 6704–6710
- [Обработка _result в Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L144-L158) · src/api/app/controllers/build_controller.rb · 144–158
- [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) · src/backend/bs_repserver · 1157–1184
- [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) · src/backend/bs_repserver · 389–402
- [Идентификатор публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3751-L3764) · src/backend/bs_repserver · 3751–3764
- [Счётчик публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2311-L2326) · src/backend/bs_publish · 2311–2326
- [Уведомление REPO_PUBLISHED](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2748-L2760) · src/backend/bs_publish · 2748–2760
- [Расчёт идентификатора состояния](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L96-L116) · src/backend/BSSched/Checker.pm · 96–116
- [Ожидание зависимостей образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L260-L282) · src/backend/BSSched/BuildJob/KiwiImage.pm · 260–282
- [Архитектуры выпуска продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L77-L120) · src/backend/BSSched/BuildJob/KiwiProduct.pm · 77–120
- [Параметры задания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L473-L536) · src/backend/BSSched/BuildJob/KiwiProduct.pm · 473–536
- [Преобразование описания продукта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L64-L82) · src/backend/bs_productconvert · 64–82
- [Приёмка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65) · src/api/app/models/bs_request_action_maintenance_release.rb · 30–65
- [Проверки целей и архитектур обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L68-L104) · src/api/app/models/bs_request_action_maintenance_release.rb · 68–104
- [bs_sched · 864–880](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L880) · src/backend/bs_sched · 864–880
- [BuildJob.pm · 301–318](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L301-L318) · src/backend/BSSched/BuildJob.pm · 301–318
- [bs_dispatch · 1321–1355](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1321-L1355) · src/backend/bs_dispatch · 1321–1355
- [bs_dispatch · 292–302](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L292-L302) · src/backend/bs_dispatch · 292–302
- [bs_worker · 998–1030](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1030) · src/backend/bs_worker · 998–1030
- [bs_worker · 1396–1416](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1396-L1416) · src/backend/bs_worker · 1396–1416
- [bs_worker · 3962–3978](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3978) · src/backend/bs_worker · 3962–3978
- [bs_srcserver · 2352–2372](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2352-L2372) · src/backend/bs_srcserver · 2352–2372
- [bs_worker · 1001–1029](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1001-L1029) · src/backend/bs_worker · 1001–1029
- [bs_repserver · 433–457](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L433-L457) · src/backend/bs_repserver · 433–457
- [bs_signer · 468–478](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L478) · src/backend/bs_signer · 468–478
- [bs_signer · 608–611](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L608-L611) · src/backend/bs_signer · 608–611
- [EventHandler.pm · 94–122](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L122) · src/backend/BSSched/EventHandler.pm · 94–122
- [BuildJob.pm · 484–521](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L521) · src/backend/BSSched/BuildJob.pm · 484–521
- [PublishRepo.pm · 176–195](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L195) · src/backend/BSSched/PublishRepo.pm · 176–195
- [PublishRepo.pm · 314–325](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L314-L325) · src/backend/BSSched/PublishRepo.pm · 314–325
- [Checker.pm · 1105–1148](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1105-L1148) · src/backend/BSSched/Checker.pm · 1105–1148
- [bs_publish · 2878–2917](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2917) · src/backend/bs_publish · 2878–2917
- [bs_publish · 1739–1778](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1739-L1778) · src/backend/bs_publish · 1739–1778
- [bs_publish · 713–734](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L713-L734) · src/backend/bs_publish · 713–734
- [bs_repserver · 2472–2487](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2472-L2487) · src/backend/bs_repserver · 2472–2487
- [bs_publish · 728–734](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L728-L734) · src/backend/bs_publish · 728–734
- [EventHandler.pm · 108–125](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L108-L125) · src/backend/BSSched/EventHandler.pm · 108–125
- [Upload.pm · 37–64](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L64) · src/backend/BSSched/BuildJob/Upload.pm · 37–64
- [routes.rb · 872–894](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L872-L894) · src/api/config/routes.rb · 872–894
- [set_checkable.rb · 12–34](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/concerns/set_checkable.rb#L12-L34) · src/api/app/controllers/status/concerns/set_checkable.rb · 12–34
- [checks_controller.rb · 11–27](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L27) · src/api/app/controllers/status/checks_controller.rb · 11–27
- [checks_controller.rb · 39–49](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L39-L49) · src/api/app/controllers/status/checks_controller.rb · 39–49
- [report_policy.rb · 6–13](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L6-L13) · src/api/app/policies/status/report_policy.rb · 6–13
- [report.rb · 40–50](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L40-L50) · src/api/app/models/status/report.rb · 40–50
- [report.rb · 11–37](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L11-L37) · src/api/app/models/status/report.rb · 11–37
- [check.rb · 9–30](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/check.rb#L9-L30) · src/api/app/models/status/check.rb · 9–30
- [staging_project.rb · 109–111](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L109-L111) · src/api/app/models/concerns/staging_project.rb · 109–111
- [routes.rb · 785–791](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L791) · src/api/config/routes.rb · 785–791
- [staging_project_accept_job.rb · 1–22](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L22) · src/api/app/jobs/staging_project_accept_job.rb · 1–22
- [bs_request.rb · 579–606](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L606) · src/api/app/models/bs_request.rb · 579–606
- [bs_request_permission_check.rb · 299–322](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L299-L322) · src/api/app/models/bs_request_permission_check.rb · 299–322
- [Контроллер пакета в Web UI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/webui/package_controller.rb#L1-L70) · src/api/app/controllers/webui/package_controller.rb · 1–70
- [Вид состояния сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/views/webui/package/_buildstatus.html.haml#L1-L41) · src/api/app/views/webui/package/_buildstatus.html.haml · 1–41
- [Проверка staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/services/staging/staging_project_validator.rb#L1-L45) · src/api/app/services/staging/staging_project_validator.rb · 1–45
- [Поля индекса пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/indices/package_index.rb#L1-L14) · src/api/app/indices/package_index.rb · 1–14
- [Отправка уведомлений приложения](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/mailers/event_mailer.rb#L1-L57) · src/api/app/mailers/event_mailer.rb · 1–57
- [Подключаемый модуль RabbitMQ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/plugins/notify_rabbitmq.pm#L18-L67) · src/backend/plugins/notify_rabbitmq.pm · 18–67
- [События повторной попытки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventSource/Retry.pm#L17-L79) · src/backend/BSSched/EventSource/Retry.pm · 17–79
- [Удалённые события](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventSource/RemoteWatcher.pm#L17-L84) · src/backend/BSSched/EventSource/RemoteWatcher.pm · 17–84
- [bs_srcserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L21-L121) · src/backend/bs_srcserver · 21–121
- [bs_servicedispatch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L16-L116) · src/backend/bs_servicedispatch · 16–116
- [bs_service](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L26-L126) · src/backend/bs_service · 26–126
- [bs_deltastore](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_deltastore#L20-L105) · src/backend/bs_deltastore · 20–105
- [bs_productconvert](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L49-L149) · src/backend/bs_productconvert · 49–149
- [bs_sched](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L24-L124) · src/backend/bs_sched · 24–124
- [bs_dispatch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L24-L124) · src/backend/bs_dispatch · 24–124
- [bs_warden](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_warden#L20-L120) · src/backend/bs_warden · 20–120
- [bs_repserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L22-L122) · src/backend/bs_repserver · 22–122
- [bs_worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L24-L124) · src/backend/bs_worker · 24–124
- [bs_getbinariesproxy](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_getbinariesproxy#L21-L121) · src/backend/bs_getbinariesproxy · 21–121
- [bs_dodup](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L560-L650) · src/backend/bs_dodup · 560–650
- [bs_signer](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L20-L120) · src/backend/bs_signer · 20–120
- [bs_publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L24-L124) · src/backend/bs_publish · 24–124
- [bs_mkarchrepo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_mkarchrepo#L15-L115) · src/backend/bs_mkarchrepo · 15–115
- [bs_regpush](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_regpush#L18-L118) · src/backend/bs_regpush · 18–118
- [bs_notar](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_notar#L18-L118) · src/backend/bs_notar · 18–118
- [bs_clouduploadserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_clouduploadserver#L20-L120) · src/backend/bs_clouduploadserver · 20–120
- [bs_clouduploadworker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_clouduploadworker#L12-L112) · src/backend/bs_clouduploadworker · 12–112
- [bs_notifyforward](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_notifyforward#L18-L118) · src/backend/bs_notifyforward · 18–118
- [bs_redis](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_redis#L217-L300) · src/backend/bs_redis · 217–300
- [bs_serverstatus](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_serverstatus#L13-L113) · src/backend/bs_serverstatus · 13–113
- [bs_admin](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_admin#L18-L118) · src/backend/bs_admin · 18–118
- [bs_check_consistency](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_check_consistency#L18-L118) · src/backend/bs_check_consistency · 18–118
- [bs_cleanup](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_cleanup#L18-L118) · src/backend/bs_cleanup · 18–118
- [bs_archivereq](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_archivereq#L18-L56) · src/backend/bs_archivereq · 18–56
- [bs_mergechanges](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_mergechanges#L18-L118) · src/backend/bs_mergechanges · 18–118
- [Package.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L18-L329) · src/backend/BSSched/BuildJob/Package.pm · 18–329
- [BuildEnv.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/BuildEnv.pm#L18-L166) · src/backend/BSSched/BuildJob/BuildEnv.pm · 18–166
- [Aggregate.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L18-L552) · src/backend/BSSched/BuildJob/Aggregate.pm · 18–552
- [Import.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Import.pm#L18-L160) · src/backend/BSSched/BuildJob/Import.pm · 18–160
- [Upload.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L18-L103) · src/backend/BSSched/BuildJob/Upload.pm · 18–103
- [PreInstallImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L18-L191) · src/backend/BSSched/BuildJob/PreInstallImage.pm · 18–191
- [SimpleImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/SimpleImage.pm#L18-L83) · src/backend/BSSched/BuildJob/SimpleImage.pm · 18–83
- [KiwiImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L18-L355) · src/backend/BSSched/BuildJob/KiwiImage.pm · 18–355
- [KiwiProduct.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L18-L578) · src/backend/BSSched/BuildJob/KiwiProduct.pm · 18–578
- [Docker.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Docker.pm#L18-L394) · src/backend/BSSched/BuildJob/Docker.pm · 18–394
- [Patchinfo.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L18-L667) · src/backend/BSSched/BuildJob/Patchinfo.pm · 18–667
- [Channel.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Channel.pm#L18-L356) · src/backend/BSSched/BuildJob/Channel.pm · 18–356
- [DeltaRpm.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/DeltaRpm.pm#L18-L206) · src/backend/BSSched/BuildJob/DeltaRpm.pm · 18–206
- [Unknown.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Unknown.pm#L18-L77) · src/backend/BSSched/BuildJob/Unknown.pm · 18–77

#### Практики и стандарты

- [ГОСТ Р 56939-2024 · раздел 5, копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) · meganorm.ru
- [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) · csrc.nist.gov
- [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) · slsa.dev
- [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) · cyclonedx.org
- [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) · theupdateframework.io
- [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) · protect.gost.ru

#### Руководства и проекты

- [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) · openbuildservice.org
- [OBS User Guide · Concepts](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-concepts) · openbuildservice.org
- [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services) · openbuildservice.org
- [OBS User Guide · Requests and reviews](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-request-and-review-system) · openbuildservice.org
- [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin) · openbuildservice.org
- [OBS Admin Guide · Filesystem](https://openbuildservice.org/help/manuals/obs-admin-guide/obs-cha-overview-filesystem) · openbuildservice.org
- [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) · github.com
- [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) · github.com
- [SUSE · Update advisories](https://www.suse.com/support/update/announcement/) · www.suse.com
- [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) · owasp.org
- [SUSE · KIWI Image Description](https://documentation.suse.com/appliance/kiwi-9/html/kiwi/image-description.html) · documentation.suse.com
- [OBS · Supported formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-supported-formats) · openbuildservice.org
- [OBS · Package formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-package-formats) · openbuildservice.org
- [SUSE · Repository Mirroring Tool, SLES 15 SP7](https://documentation.suse.com/en-us/sles/15-SP7/single-html/SLES-rmt/index.html) · documentation.suse.com
- [SUSE · OVAL](https://www.suse.com/support/security/oval/) · www.suse.com
- [SUSE · Flaw remediation](https://www.suse.com/support/security/flaw-remediation/) · www.suse.com
- [OBS · Выпуск 2.10.34](https://openbuildservice.org/2026/08/07/tiny-wins/) · openbuildservice.org
- [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) · www.jenkins.io
- [Jenkins · Basic Steps](https://www.jenkins.io/doc/pipeline/steps/workflow-basic-steps/) · www.jenkins.io
- [Jenkins · Credentials](https://www.jenkins.io/doc/book/security/credentials/) · www.jenkins.io
- [Jenkins · Controller Isolation](https://www.jenkins.io/doc/book/security/controller-isolation/) · www.jenkins.io
- [Jenkins · Pipeline Development Tools](https://www.jenkins.io/doc/book/pipeline/development/) · www.jenkins.io
- [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/) · docs.gitlab.com
- [GitLab · Resource groups](https://docs.gitlab.com/ci/resource_groups/) · docs.gitlab.com
- [GitLab · Protected environments](https://docs.gitlab.com/ci/environments/protected_environments/) · docs.gitlab.com
- [GitLab · Deployment approvals](https://docs.gitlab.com/ci/environments/deployment_approvals/) · docs.gitlab.com
- [GitLab · Runner security](https://docs.gitlab.com/runner/security/) · docs.gitlab.com
- [GitLab · CI Lint](https://docs.gitlab.com/ci/yaml/lint/) · docs.gitlab.com
- [Jenkins · Archive artifacts](https://www.jenkins.io/doc/pipeline/steps/core/) · www.jenkins.io
- [Jenkins · Using a Jenkinsfile](https://www.jenkins.io/doc/book/pipeline/jenkinsfile/) · www.jenkins.io
- [OBS · тег 2.10.34](https://github.com/openSUSE/open-build-service/releases/tag/2.10.34) · github.com

#### Исследования

- [［1］ S. Anttila · TUT, 2011](https://trepo.tuni.fi/bitstream/123456789/20821/7/anttila.pdf) · trepo.tuni.fi
- [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias) · www.usenix.org
- [［16］ G. Klees и др. · CCS, 2018](https://arxiv.org/abs/1808.09700) · arxiv.org
- [［20］ S. Yu и др. · DSN, 2024](https://www.cs.ucr.edu/~heng/pubs/sbom-dsn24.pdf) · www.cs.ucr.edu
- [［21］ W. Charoenwet и др. · ISSTA, 2024](https://arxiv.org/abs/2407.12241) · arxiv.org
