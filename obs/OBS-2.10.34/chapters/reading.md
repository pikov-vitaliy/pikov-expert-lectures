<a id="reading"></a>

## Основания и границы анализа

### Что проверено

Разбор относится к тегу **2.10.34** проекта openSUSE/open-build-service. Для ссылок на код зафиксирован коммит `fa51210541b4710b6d48bd3d44b298aa49726652`. Объект аннотированного тега `7360c7498cc5fdf2f598877bffcc95df9380d0ac` указывает на этот коммит. В локальной копии оригинального репозитория проверить соответствие можно командами `git rev-parse refs/tags/2.10.34` и `git rev-parse "2.10.34^{commit}"`. Методы HTTP сверялись с маршрутами Rails, логика приёмки с моделями, контроллерами и задачами, движение файлов с реализацией backend. Документация описывает назначение механизмов, а ссылки на строки показывают поведение этой версии. В других выпусках названия, форматы и проверки могут отличаться. [OBS · тег 2.10.34](https://github.com/openSUSE/open-build-service/releases/tag/2.10.34) [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS · Выпуск 2.10.34](https://openbuildservice.org/2026/08/07/tiny-wins/) [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32)

Рассмотрены служебные программы backend, модели и обработчики Rails, очереди, источники данных, подпись, публикация, типы заданий, интерфейсы приёмки и выпуска. Сборочный инструмент `build` сопровождается отдельно. В дереве указанного коммита указатель `src/backend/build` имеет значение `83be5905c8a3daf49f1ae8849ae6fceb56242cd3`. Для промышленной установки следует получить версии реально установленных пакетов и их патчи. [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin)

Не исследовались параметры конкретной организации. Неизвестны версия OBS с локальными изменениями, выбранный тип ISO, состав каналов и зеркал, сценарии CI, политика ключей, исключения и полномочия администраторов. Оценка затрат качественная. Воспроизведение демонстрационных решений не заменяет проверку установленной системы. [Матрица пилота](tests.md) содержит условия для такой проверки.

### Нормативные ориентиры

Таблица помогает подготовить вопросы для пилота. В карточке Росстандарта подтверждены обозначение и статус ГОСТ Р 56939-2024. Номера пунктов взяты из открытой копии текста. С официальным полным текстом нумерация не сверена. До включения в регламент её нужно проверить по контрольному экземпляру стандарта. Предложенные свидетельства следует оценить с учётом продукта, договора и процедуры оценки. **Заключение о соответствии не выдаётся.** [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [ГОСТ Р 56939-2024 · раздел 5, открытая копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

| Предмет | Ориентир в открытой копии ГОСТ Р 56939-2024 | NIST SSDF 1.1 | Что запросить у команды |
|---|---|---|---|
| Модель системы и изменения | 5.4, 5.5, 5.6 | PO.4, PW.1, PW.2 | Версии архитектуры, границы доверия, история изменений и критерии приёмки |
| Код и допуск исходников | 5.9, 5.10, 5.14 | PS.1, PW.7 | Роли, принятая ревизия, протокол рецензии, охват и результат SAST |
| Система сборки, среда и секреты | 5.12, 5.13, 5.15 | PO.5, PW.6 | Настройки изоляции, перечень входов, параметры компиляции, состояние исполнителя, порядок доступа к секретам |
| Заимствованные компоненты | 5.16 | PW.4, RV.1, RV.2 | SBOM, база на дату проверки, применимость, устранение и повторная оценка |
| Работа исполняемого кода | 5.11, 5.18, 5.19 | PW.8 | Профиль установленной ОС, цели испытаний, результаты, ограничения и повторяемость |
| Приёмка выпуска | 5.20 | PS.2, RV.2 | Правила приёмки, оценка оставшихся ошибок, средства проверки целостности поставки |
| Передача и хранение | 5.21 | PS.2, PS.3 | Версии ISO и документации, сохранённый комплект, способ проверки у получателя |

Подразделы 5.11.2.7 и 5.11.2.8 следует учитывать при планировании фаззинг-тестирования. Проверка веб-интерфейса по OWASP WSTG охватывает веб-приложение. Она не доказывает проверку всего кода ОС. Для происхождения сборки полезна схема SLSA Provenance, для обоснования применимости уязвимости подходит VEX, для анализа устаревших и смешанных обновлений используется модель угроз TUF. Это разные задачи. [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/)

### Что дают исследования

| Работа | Что можно использовать | Чего из неё не следует |
|---|---|---|
| [［1］ S. Anttila · TUT, 2011](https://trepo.tuni.fi/bitstream/123456789/20821/7/anttila.pdf). Sami Anttila. *Resource Sharing for Open Build Service*. Магистерская работа, Tampere University of Technology, 2011 | Исторический контекст распределения работы между сборочными узлами OBS | Производительность текущей редакции и безопасный размер пула исполнителей |
| [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias). S. Torres-Arias, H. Afzali, T. K. Kuppusamy, R. Curtmola, J. Cappos. *in-toto. Providing farm-to-table guarantees for bits and bytes*. USENIX Security, 2019 | Подписанные свидетельства об участниках, входах и результатах шагов | Наличие встроенной реализации такого полного протокола в OBS |
| [［16］ G. Klees и др. · CCS, 2018](https://doi.org/10.1145/3243734.3243804). G. Klees, A. Ruef, B. Cooper, S. Wei, M. Hicks. *Evaluating Fuzz Testing*. CCS, 2018. [DOI 10.1145/3243734.3243804](https://doi.org/10.1145/3243734.3243804) | Контроль начального корпуса, бюджета, повторных запусков и сравнимости экспериментов | Универсальный порог времени, после которого можно считать программу проверенной |
| [［20］ S. Yu и др. · DSN, 2024](https://doi.org/10.1109/DSN58291.2024.00018). S. Yu, W. Song, X. Hu, H. Yin. *On the Correctness of Metadata-Based SBOM Generation. A Differential Analysis Approach*. DSN, 2024. [DOI 10.1109/DSN58291.2024.00018](https://doi.org/10.1109/DSN58291.2024.00018) | Обнаруженные расхождения между генераторами дают основание сверять состав с файлами и пакетными данными | Доля ошибок для конкретного генератора на RPM или ISO этого проекта |
| [［21］ W. Charoenwet и др. · ISSTA, 2024](https://doi.org/10.1145/3650212.3680313). W. Charoenwet, P. Thongtanunam, V.-T. Pham, C. Treude. *An Empirical Study of Static Analysis Tools for Secure Code Review*. ISSTA, 2024. [DOI 10.1145/3650212.3680313](https://doi.org/10.1145/3650212.3680313) | Исследование на изменениях C и C++ показывает ограничения автоматических предупреждений при рецензировании | Измеренное покрытие выбранного локального анализатора и отсутствие ошибок при пустом отчёте |

Для работ с DOI приведены постоянные идентификаторы. Для магистерской работы и доклада USENIX указаны адреса университета и организатора конференции. Публикации дают основание выбрать метод проверки. Состояние конкретного модуля OBS устанавливают по исходному коду и результатам испытаний.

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

В словаре приведены рабочие значения для предлагаемой схемы. Последние четыре термина не обозначают имена полей API OBS. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) [SUSE · KIWI Image Description](https://documentation.suse.com/appliance/kiwi-9/html/kiwi/image-description.html) [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)


### Источники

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
- [Пропуск режимов и аргументы вызова сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L153-L181) · src/backend/bs_service · 153–181
- [Имена результатов и файл ошибки сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L213-L231) · src/backend/bs_service · 213–231
- [Структуры _service и описания сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L1418-L1447) · src/backend/BSXML.pm · 1418–1447
- [Каталог программ-сервисов в шаблоне конфигурации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L58-L60) · src/backend/BSConfig.pm.template · 58–60
- [Программа проверки узла из конфигурации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L128-L128) · src/backend/bs_worker · 128–128
- [Код результата при сбое проверки узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3914-L3943) · src/backend/bs_worker · 3914–3943
- [Параметр запуска --hostcheck](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L553-L557) · src/backend/bs_worker · 553–557
- [bs_srcserver целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1-L6820) · src/backend/bs_srcserver · 1–6820
- [bs_repserver целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1-L4408) · src/backend/bs_repserver · 1–4408
- [bs_worker целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1-L4009) · src/backend/bs_worker · 1–4009
- [bs_publish целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1-L3039) · src/backend/bs_publish · 1–3039
- [BSXML.pm целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L1-L1983) · src/backend/BSXML.pm · 1–1983
- [bs_productconvert целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L1-L1671) · src/backend/bs_productconvert · 1–1671
- [project.rb целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1-L1639) · src/api/app/models/project.rb · 1–1639
- [ProjPacks.pm целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L1-L1567) · src/backend/BSSched/ProjPacks.pm · 1–1567
- [package.rb целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L1-L1524) · src/api/app/models/package.rb · 1–1524
- [bs_dispatch целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1-L1469) · src/backend/bs_dispatch · 1–1469
- [BSSrcdiff.pm целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcdiff.pm#L1-L1319) · src/backend/BSSrcdiff.pm · 1–1319
- [BuildJob.pm целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L1-L1298) · src/backend/BSSched/BuildJob.pm · 1–1298
- [Заметки к выпуску 2.10](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/ReleaseNotes-2.10#L1-L147) · ReleaseNotes-2.10 · 1–147
- [Заметки к выпуску 2.10.8](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/ReleaseNotes-2.10.8#L1-L18) · ReleaseNotes-2.10.8 · 1–18
- [Заметки к выпуску 2.10.34](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/ReleaseNotes-2.10.34#L1-L23) · ReleaseNotes-2.10.34 · 1–23
- [Настройка VCR для тестов Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/support/vcr.rb#L1-L31) · src/api/spec/support/vcr.rb · 1–31
- [Выбор способа входа во frontend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/authenticator.rb#L39-L56) · src/api/lib/authenticator.rb · 39–56
- [Вход по заголовку X-Username](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/authenticator.rb#L168-L194) · src/api/lib/authenticator.rb · 168–194
- [Вход через Kerberos](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/authenticator.rb#L126-L159) · src/api/lib/authenticator.rb · 126–159
- [Проверка учётной записи и пользователь _nobody_](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/authenticator.rb#L213-L251) · src/api/lib/authenticator.rb · 213–251
- [Отказ /public без анонимного доступа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/authenticator.rb#L58-L65) · src/api/lib/authenticator.rb · 58–65
- [Режимы входа в options.yml](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/options.yml.example#L40-L77) · src/api/config/options.yml.example · 40–77
- [Настройки экземпляра по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/structure.sql#L421-L424) · src/api/db/structure.sql · 421–424
- [Регистрация и начальное состояние учётной записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/unregistered_user.rb#L44-L56) · src/api/app/models/unregistered_user.rb · 44–56
- [Регистрация без входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/person_controller.rb#L10-L11) · src/api/app/controllers/person_controller.rb · 10–11
- [Начальные роли и пользователь Admin](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/seeds.rb#L44-L64) · src/api/db/seeds.rb · 44–64
- [Статические разрешения ролей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/seeds.rb#L66-L94) · src/api/db/seeds.rb · 66–94
- [Локальное право с подъёмом к родительскому проекту](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/user.rb#L590-L625) · src/api/app/models/user.rb · 590–625
- [Родительский проект по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L659-L672) · src/api/app/models/project.rb · 659–672
- [Право на свой домашний проект](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/user.rb#L892-L901) · src/api/app/models/user.rb · 892–901
- [Маршруты /public от имени _nobody_](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/public_controller.rb#L1-L44) · src/api/app/controllers/public_controller.rb · 1–44
- [Маршруты lastevents](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L728-L732) · src/api/config/routes.rb · 728–732
- [Команды исходников без входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L14-L19) · src/api/app/controllers/source_controller.rb · 14–19
- [Маршруты /trigger](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L583-L587) · src/api/config/routes.rb · 583–587
- [Выпуск по токену: права на пакет и цели с trigger manual](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L28-L69) · src/api/app/controllers/trigger_controller.rb · 28–69
- [Извлечение токена из заголовка](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/services/trigger_controller_service/token_extractor.rb#L12-L27) · src/api/app/services/trigger_controller_service/token_extractor.rb · 12–27
- [Модель токена и тип по действию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/token.rb#L1-L35) · src/api/app/models/token.rb · 1–35
- [Webhook и проверка подписи тела](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/services/webhooks_controller.rb#L1-L48) · src/api/app/controllers/services/webhooks_controller.rb · 1–48
- [HMAC-SHA1 подписи webhook](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/token/service.rb#L6-L15) · src/api/app/models/token/service.rb · 6–15
- [Адрес сервера исходников и переадресация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/options.yml.example#L8-L25) · src/api/config/options.yml.example · 8–25
- [Передача чтения веб-серверу](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L417-L450) · src/api/app/controllers/application_controller.rb · 417–450
- [Команды copy и branch с параметром user](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/sources/package.rb#L91-L102) · src/api/lib/backend/api/sources/package.rb · 91–102
- [Автор ревизии из параметра user](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L279-L282) · src/backend/BSRevision.pm · 279–282
- [Проверка адреса клиента по $ipaccess](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSStdServer.pm#L73-L85) · src/backend/BSStdServer.pm · 73–85
- [Пометка прав в описании маршрута](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatch.pm#L102-L107) · src/backend/BSDispatch.pm · 102–107
- [Пометка «-» снимает требование прав](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatch.pm#L186-L189) · src/backend/BSDispatch.pm · 186–189
- [Выбор требования прав при разборе запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatch.pm#L213-L229) · src/backend/BSDispatch.pm · 213–229
- [Права по умолчанию в маршрутах сервера исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6568-L6573) · src/backend/bs_srcserver · 6568–6573
- [Маршруты /getsources и /getsignkey](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6657-L6664) · src/backend/bs_srcserver · 6657–6664
- [Права по умолчанию в маршрутах сервера репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4280-L4284) · src/backend/bs_repserver · 4280–4284
- [Маршруты с ролью worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4318-L4326) · src/backend/bs_repserver · 4318–4326
- [Порт 82 с каталогом repos](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-apache24.conf#L29-L38) · dist/obs-apache24.conf · 29–38
- [Путь /v2 к серверу исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-apache24.conf#L116-L117) · dist/obs-apache24.conf · 116–117
- [Маршруты реестра контейнеров](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6753-L6759) · src/backend/bs_srcserver · 6753–6759
- [HTTP-маршруты сборщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3703-L3720) · src/backend/bs_worker · 3703–3720
- [Открытие порта на всех интерфейсах](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSServer.pm#L58-L91) · src/backend/BSServer.pm · 58–91
- [Обновление кода сборщика с адреса отправителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3476-L3486) · src/backend/bs_worker · 3476–3486
- [Обновление сценария build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3506-L3512) · src/backend/bs_worker · 3506–3512
- [Ключи --hostcheck и запрета обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L553-L573) · src/backend/bs_worker · 553–573
- [Суммы кода в задании для сборщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L265-L283) · src/backend/bs_dispatch · 265–283
- [Выдача кода архивом cpio](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3434-L3462) · src/backend/bs_repserver · 3434–3462
- [Первая загрузка кода сборщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L380-L397) · dist/obsworker · 380–397
- [Зависимость сервера от пакета build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L105) · dist/obs-server.spec · 105–105
- [Каталог build как ссылка](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L649-L655) · dist/obs-server.spec · 649–655
- [Ссылка на /usr/lib/build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/Makefile#L23) · src/backend/Makefile · 23–23
- [Метка запуска сервисов при фиксации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L65-L97) · src/backend/BSSrcServer/Service.pm · 65–97
- [Сервисы проекта и связанных проектов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L462-L524) · src/backend/BSSrcServer/Service.pm · 462–524
- [Ошибка и ожидание сервиса при чтении](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L416-L459) · src/backend/BSSrcServer/Service.pm · 416–459
- [Окружение сервиса и прокси](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L141-L149) · src/backend/bs_service · 141–149
- [Порядок запуска, пропуск режимов и обёртка](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L151-L172) · src/backend/bs_service · 151–172
- [Только объявленные параметры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L173-L179) · src/backend/bs_service · 173–179
- [Ограничение времени сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L200-L203) · src/backend/bs_service · 200–203
- [Отказ сервиса и файл _service_error](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L213-L238) · src/backend/bs_service · 213–238
- [Пользователь bs_service](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L52-L53) · src/backend/bs_service · 52–53
- [Пользователь obsservicerun](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L77-L82) · src/backend/BSConfig.pm.template · 77–82
- [Время сервиса по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfiguration.pm#L91) · src/backend/BSConfiguration.pm · 91–91
- [Установка обёртки Docker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/setup_source_service_docker.sh#L105-L109) · dist/setup_source_service_docker.sh · 105–109
- [Сервисы, которым обёртка даёт сеть](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/call-service-in-docker.sh#L42-L57) · src/backend/call-service-in-docker.sh · 42–57
- [Запуск без сети](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/call-service-in-docker.sh#L132-L138) · src/backend/call-service-in-docker.sh · 132–138
- [Ошибки сервиса в сводке для планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1364-L1390) · src/backend/bs_srcserver · 1364–1390
- [Состояния blocked и broken по ошибке пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L842-L868) · src/backend/BSSched/Checker.pm · 842–868
- [Событие package.service_fail](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/service_fail.rb#L1-L4) · src/api/app/models/event/service_fail.rb · 1–4
- [Фиксация с параметром noservice](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L561-L572) · src/backend/bs_srcserver · 561–572
- [Запуск сервиса после фиксации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L714-L718) · src/backend/bs_srcserver · 714–718
- [Имитация прогона сервиса при noservice](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L384-L411) · src/backend/BSSrcServer/Service.pm · 384–411
- [Ветвление пакета с noservice](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L1083-L1097) · src/api/app/models/package.rb · 1083–1097
- [Пересоздание пакета разработки с noservice](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L88-L94) · src/api/app/models/bs_request_action_submit.rb · 88–94
- [Проверка файла при записи через API](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L1299-L1339) · src/api/app/models/package.rb · 1299–1339
- [Проверка имён сервисов и параметров](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/service.rb#L18-L34) · src/api/app/models/service.rb · 18–34
- [Удалённые источники только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1389-L1407) · src/api/app/models/project.rb · 1389–1407
- [Проверка maintains](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1409-L1420) · src/api/app/models/project.rb · 1409–1420
- [Проверка ссылки на проект](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1422-L1440) · src/api/app/models/project.rb · 1422–1440
- [Проверка path в репозитории](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1442-L1463) · src/api/app/models/project.rb · 1442–1463
- [Запись _config через API](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_config_controller.rb#L21-L38) · src/api/app/controllers/source_project_config_controller.rb · 21–38
- [Запись _config на сервере исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2326-L2340) · src/backend/bs_srcserver · 2326–2340
- [Сверка SHA-256 при совпадении MD5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L154-L163) · src/backend/BSSrcrep.pm · 154–163
- [Побайтовая сверка при копировании](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L169-L192) · src/backend/BSSrcrep.pm · 169–192
- [Выбор файла рецепта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L827-L875) · src/backend/bs_srcserver · 827–875
- [Тип сборки, excluded и kiwiprojects](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1597-L1619) · src/backend/bs_srcserver · 1597–1619
- [Склейка prjconf по пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2195-L2293) · src/backend/bs_srcserver · 2195–2293
- [Макрос %vendor по ближайшему ключу](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2203-L2212) · src/backend/bs_srcserver · 2203–2212
- [Серверные extramacros и extraconfig](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2279-L2290) · src/backend/bs_srcserver · 2279–2290
- [Конфигурация в планировщике](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L1363-L1402) · src/backend/BSSched/ProjPacks.pm · 1363–1402
- [Сумма входов и режим rebuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L179-L196) · src/backend/BSSched/BuildJob/Package.pm · 179–196
- [Раскрытие пути на сервере исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2154-L2193) · src/backend/bs_srcserver · 2154–2193
- [Раскрытие пути в планировщике](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L739-L768) · src/backend/BSSched/ProjPacks.pm · 739–768
- [Расчёт значения флага](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSUtil.pm#L511-L558) · src/backend/BSUtil.pm · 511–558
- [Флаги проекта build, lock, useforbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L711-L716) · src/backend/BSSched/Checker.pm · 711–716
- [Флаг build пакета с проектным значением](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L882-L892) · src/backend/BSSched/Checker.pm · 882–892
- [Флаг useforbuild пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L938-L940) · src/backend/BSSched/Checker.pm · 938–940
- [Режимы rebuild и block](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L71-L85) · docs/api/api/obs.rng · 71–85
- [Ожидание зависимостей и режим block never](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L100-L123) · src/backend/BSSched/BuildJob/Package.pm · 100–123
- [Режим direct](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L268-L271) · src/backend/BSSched/BuildJob/Package.pm · 268–271
- [Режим block local](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L416-L417) · src/backend/BSSched/Checker.pm · 416–417
- [Условие neverblock для образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L88) · src/backend/BSSched/BuildJob/KiwiImage.pm · 88–88
- [Условие neverblock для контейнера](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Docker.pm#L96) · src/backend/BSSched/BuildJob/Docker.pm · 96–96
- [Режимы linkedbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L99-L105) · docs/api/api/obs.rng · 99–105
- [Пакеты из ссылки на проект](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Projlink.pm#L62-L111) · src/backend/BSSrcServer/Projlink.pm · 62–111
- [Исключение пакетов ссылки без linkedbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L871-L880) · src/backend/BSSched/Checker.pm · 871–880
- [Режим localdep](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L91-L98) · src/backend/BSSched/BuildJob/Package.pm · 91–98
- [Проверка доступа к проекту-источнику](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L116-L119) · src/backend/BSSched/BuildJob/Aggregate.pm · 116–119
- [Загрузка из удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L317-L322) · src/backend/BSSched/BuildJob/Aggregate.pm · 317–322
- [Пометка агрегата для подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L464-L467) · src/backend/BSSched/BuildJob/Aggregate.pm · 464–467
- [Тип изоляции OBS_VM_TYPE](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/sysconfig.obs-server#L205-L212) · dist/sysconfig.obs-server · 205–212
- [Выбор изоляции при auto](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L123-L146) · dist/obsworker · 123–146
- [Сообщение о типе сборщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L355-L367) · dist/obsworker · 355–367
- [Песочница, о которой сообщает сборщик](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L733-L734) · src/backend/bs_worker · 733–734
- [Список безопасных песочниц](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatcher/Constraints.pm#L34-L41) · src/backend/BSDispatcher/Constraints.pm · 34–41
- [Проверка sandbox secure](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatcher/Constraints.pm#L86-L96) · src/backend/BSDispatcher/Constraints.pm · 86–96
- [Образец $dispatch_constraint](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L215-L223) · src/backend/BSConfig.pm.template · 215–223
- [Вызов $dispatch_constraint для узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L739-L740) · src/backend/bs_dispatch · 739–740
- [Проверка всех узлов: ожидание или отказ задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L748-L789) · src/backend/bs_dispatch · 748–789
- [Переменная OBS_WORKER_SECURITY_LEVEL](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/sysconfig.obs-server#L150-L159) · dist/sysconfig.obs-server · 150–159
- [Метка уровня безопасности](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L75-L77) · dist/obsworker · 75–77
- [Передача меток узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L399-L401) · dist/obsworker · 399–401
- [Ключ --norootforbuild и исключения](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3134) · src/backend/bs_worker · 3134–3134
- [rootforbuild для образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2976) · src/backend/bs_worker · 2976–2976
- [Образец $norootexceptions](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L180-L182) · src/backend/BSConfig.pm.template · 180–182
- [Настройка workerhostcheck](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L177-L178) · src/backend/BSConfig.pm.template · 177–178
- [Итог сборки и код badhost](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3914-L3943) · src/backend/bs_worker · 3914–3943
- [Предел попыток 5 + 20 / число узлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L226-L237) · src/backend/bs_dispatch · 226–237
- [Передача nobadhost](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L285-L292) · src/backend/bs_dispatch · 285–292
- [Отказ precheck и пометка узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L302-L320) · src/backend/bs_dispatch · 302–320
- [Снятие пометок через сутки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1415-L1422) · src/backend/bs_dispatch · 1415–1422
- [Приём badhost и журнал .logfile.badhost](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2173-L2195) · src/backend/bs_repserver · 2173–2195
- [Опись среды сборки outbuildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2930-L2944) · src/backend/bs_worker · 2930–2944
- [Запись зависимости с hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2403-L2408) · src/backend/bs_worker · 2403–2408
- [Файл OTHER/_buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3249-L3251) · src/backend/bs_worker · 3249–3251
- [Сборка по _buildenv из исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2562-L2571) · src/backend/bs_worker · 2562–2571
- [Сборка по _buildenv: hdrmd5 и поиск пакетов в пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2111-L2159) · src/backend/bs_worker · 2111–2159
- [Команда collectbuildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6612) · src/backend/bs_srcserver · 6612–6612
- [Создание ключа проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1795-L1812) · src/backend/bs_srcserver · 1795–1812
- [Удаление ключа проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1830-L1847) · src/backend/bs_srcserver · 1830–1847
- [Автоматический ключ при записи _meta](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1888-L1892) · src/backend/bs_srcserver · 1888–1892
- [Поиск ключа вверх по проектам и /getsignkey](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L5224-L5254) · src/backend/bs_srcserver · 5224–5254
- [Алгоритм и срок ключа проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Signkey.pm#L31-L55) · src/backend/BSSrcServer/Signkey.pm · 31–55
- [enforce_project_keys](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfiguration.pm#L59-L61) · src/backend/BSConfiguration.pm · 59–61
- [Запрос ключа проекта перед подписью](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L361-L376) · src/backend/bs_signer · 361–376
- [Ключ по умолчанию при установке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/setup-appliance.sh#L541-L593) · dist/setup-appliance.sh · 541–593
- [Ошибка программы подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L477) · src/backend/bs_signer · 468–477
- [Обработка ошибки подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L490-L522) · src/backend/bs_signer · 490–522
- [Подпись файлов в архиве .cpio.rsasign](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L255-L288) · src/backend/bs_signer · 255–288
- [Возврат события в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSStdRunner.pm#L105-L129) · src/backend/BSStdRunner.pm · 105–129
- [Рецензенты по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L283-L345) · src/api/app/models/bs_request_action.rb · 283–345
- [Поиск роли reviewer](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L350-L365) · src/api/app/models/bs_request_action.rb · 350–365
- [Подготовка нового запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L901-L925) · src/api/app/models/bs_request.rb · 901–925
- [Добавление рецензий и состояние review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L935-L956) · src/api/app/models/bs_request.rb · 935–956
- [Атрибут OBS:RejectRequests](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L758-L789) · src/api/app/models/bs_request_action.rb · 758–789
- [Тип атрибута ApprovedRequestSource](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/seeds.rb#L103-L104) · src/api/db/seeds.rb · 103–104
- [Тип атрибута RejectRequests](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/seeds.rb#L143-L144) · src/api/db/seeds.rb · 143–144
- [Проверка смены состояния запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L299-L369) · src/api/app/models/bs_request_permission_check.rb · 299–369
- [Параметры addrevision и ignore_build_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/request_controller.rb#L143-L152) · src/api/app/controllers/request_controller.rb · 143–152
- [Закрепление srcmd5 источника](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L864-L884) · src/api/app/models/bs_request_action.rb · 864–884
- [Запросы с наступившим accept_at](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L40) · src/api/app/models/bs_request.rb · 40–40
- [Постановка заданий автопринятия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L117-L121) · src/api/app/models/bs_request.rb · 117–121
- [Команда approve](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L660-L686) · src/api/app/models/bs_request.rb · 660–686
- [Последняя рецензия и автопринятие](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L732-L744) · src/api/app/models/bs_request.rb · 732–744
- [Автопринятие и его исходы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L864-L894) · src/api/app/models/bs_request.rb · 864–894
- [Ежечасный запуск автопринятия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L43-L46) · src/api/config/clock.rb · 43–46
- [Команды setacceptat и approve](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/request_controller.rb#L216-L245) · src/api/app/controllers/request_controller.rb · 216–245
- [Значения trigger цели выпуска](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L107-L114) · docs/api/api/obs.rng · 107–114
- [Проверка целей выпуска проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L573-L594) · src/api/app/controllers/source_controller.rb · 573–594
- [Выпуск проекта по целям](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1124-L1144) · src/api/app/models/project.rb · 1124–1144
- [Копирование в цели при maintenance_release и снятие trigger](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L178-L196) · src/api/app/helpers/maintenance_helper.rb · 178–196
- [Создание проекта-инцидента](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/maintenance_incident.rb#L12-L47) · src/api/app/models/maintenance_incident.rb · 12–47
- [Номер инцидента](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/maintenance_incident.rb#L49-L68) · src/api/app/models/maintenance_incident.rb · 49–68
- [Проверка сборки перед maintenance_release](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L495-L545) · src/api/app/models/bs_request_action.rb · 495–545
- [Блокировка источника при создании запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L142-L160) · src/api/app/models/bs_request_action_maintenance_release.rb · 142–160
- [Каталог публикации repos](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L71) · src/backend/bs_publish · 71–71
- [Обновление внешнего каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2144-L2177) · src/backend/bs_publish · 2144–2177
- [publishprogram в отдельном процессе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2600-L2612) · src/backend/bs_publish · 2600–2612
- [Метка publishprog_done](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2706-L2707) · src/backend/bs_publish · 2706–2707
- [Синхронизация, хуки и REPO_PUBLISHED](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2720-L2762) · src/backend/bs_publish · 2720–2762
- [Передача на stage-серверы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1427-L1485) · src/backend/bs_publish · 1427–1485
- [publisher_compile_content_hook](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1756-L1768) · src/backend/bs_publish · 1756–1768
- [Повтор публикации и внешняя программа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2894-L2918) · src/backend/bs_publish · 2894–2918
- [$publishredirect и stage-серверы в составном значении](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSUrlmapper.pm#L64-L98) · src/backend/BSUrlmapper.pm · 64–98
- [Образец $stageserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L151-L153) · src/backend/BSConfig.pm.template · 151–153
- [Условие учёта выпущенных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1685-L1687) · src/backend/bs_publish · 1685–1687
- [Публикация в RabbitMQ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/rabbitmq_bus.rb#L1-L24) · src/api/lib/rabbitmq_bus.rb · 1–24
- [Отправка события после фиксации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/base.rb#L76-L85) · src/api/app/models/event/base.rb · 76–85
- [send_to_bus](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/base.rb#L271-L274) · src/api/app/models/event/base.rb · 271–274
- [Параметры шины в options.yml](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/options.yml.example#L164-L184) · src/api/config/options.yml.example · 164–184
- [Префикс ключей шины](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/configuration.rb#L86-L88) · src/api/app/models/configuration.rb · 86–88
- [Событие package.commit](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/commit.rb#L1-L4) · src/api/app/models/event/commit.rb · 1–4
- [Событие request.review_wanted](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/review_wanted.rb#L1-L4) · src/api/app/models/event/review_wanted.rb · 1–4
- [Событие repo.build_finished](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/repo_build_finished.rb#L1-L4) · src/api/app/models/event/repo_build_finished.rb · 1–4
- [Событие repo.published](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/repo_published.rb#L1-L4) · src/api/app/models/event/repo_published.rb · 1–4
- [Событие repo.packtrack](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/packtrack.rb#L1-L9) · src/api/app/models/event/packtrack.rb · 1–9
- [Задание учёта выпущенных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/update_released_binaries_job.rb#L1-L11) · src/api/app/jobs/update_released_binaries_job.rb · 1–11
- [Обновление таблицы binary_releases](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/binary_release.rb#L20-L30) · src/api/app/models/binary_release.rb · 20–30
- [Таблица binary_releases в схеме базы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/structure.sql#L174-L207) · src/api/db/structure.sql · 174–207
- [Поиск выпущенных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L701-L702) · src/api/config/routes.rb · 701–702
- [Элемент download](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L46-L58) · src/backend/BSXML.pm · 46–58
- [Сверка с мастером и проверка подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L172-L192) · src/backend/bs_dodup · 172–192
- [Загрузка метаданных rpm-md](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L228-L251) · src/backend/bs_dodup · 228–251
- [Сверка скачанного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L161-L176) · src/backend/bs_repserver · 161–176
- [Лента lastevents без закрытых проектов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L5555-L5570) · src/backend/bs_srcserver · 5555–5570
- [Учёт выпуска по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L112-L113) · src/backend/BSConfig.pm.template · 112–113
- [Пакет obs-signd в рекомендациях](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L133) · dist/obs-server.spec · 133–133
- [Состояние автоматически созданной учётной записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/user.rb#L159-L165) · src/api/app/models/user.rb · 159–165
- [Расчёт зависимостей пакета через get_deps](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L62-L64) · src/backend/BSSched/BuildJob/Package.pm · 62–64
- [source_controller_test.rb целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/test/functional/source_controller_test.rb#L1-L4253) · src/api/test/functional/source_controller_test.rb · 1–4253
- [/about без входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/about_controller.rb#L3-L4) · src/api/app/controllers/about_controller.rb · 3–4
- [Статистика сопровождения без входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/statistics/maintenance_statistics_controller.rb#L3) · src/api/app/controllers/statistics/maintenance_statistics_controller.rb · 3–3
- [Чтение отчёта о проверках без требования входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/reports_controller.rb#L4) · src/api/app/controllers/status/reports_controller.rb · 4–4
- [Список обязательных проверок без требования входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L12) · src/api/app/controllers/status/required_checks_controller.rb · 12–12
- [Проверка блокировки внешней программы публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2816-L2828) · src/backend/bs_publish · 2816–2828
- [Периодическая проверка узлов для неназначенного задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1374-L1386) · src/backend/bs_dispatch · 1374–1386
- [Отказ задания диспетчером: проверка задания, finished и failed](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3978-L4007) · src/backend/bs_repserver · 3978–4007
- [Пометки badhost по заданию и узлу](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L645-L656) · src/backend/bs_dispatch · 645–656
- [Число отказавших узлов для задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L285-L292) · src/backend/bs_dispatch · 285–292
- [Отказ при недостающем пакете из _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2193-L2195) · src/backend/bs_worker · 2193–2195
- [collectbuildenv: исходные репозитории, цели выпуска и _buildenv по архитектурам](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3696-L3751) · src/backend/bs_srcserver · 3696–3751
- [enforce_project_keys по умолчанию выключен](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/structure.sql#L429) · src/api/db/structure.sql · 429–429
- [Ревизия источника в XML запроса: source/@rev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L185-L188) · src/api/app/models/bs_request_action.rb · 185–188
- [Ревизия источника в событиях: sourcerevision](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L222-L227) · src/api/app/models/bs_request_action.rb · 222–227
- [Выпуск пакета в явно указанную цель](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L1007-L1044) · src/api/app/controllers/source_controller.rb · 1007–1044
- [Копирование при выпуске с resign](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L235) · src/api/app/helpers/maintenance_helper.rb · 216–235
- [Замена идентификатора в updateinfo.xml и переименование файлов при setrelease](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2475-L2499) · src/backend/bs_repserver · 2475–2499
- [Повторная подпись скопированного результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2561-L2576) · src/backend/bs_repserver · 2561–2576
- [Снятие прежней подписи RPM перед новой](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L425-L442) · src/backend/bs_signer · 425–442
- [Раскрытие целей и пропуск при заданном target_package](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L795-L830) · src/api/app/models/bs_request_action.rb · 795–830
- [sync_to_stage без синхронизации вне $extrepodir](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1447-L1459) · src/backend/bs_publish · 1447–1459
- [Проверка сборки _patchinfo по последней ревизии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L413-L426) · src/api/app/models/bs_request_action.rb · 413–426
- [binaryid: hdrmd5 или imageid, если известны](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2397-L2426) · src/backend/bs_publish · 2397–2426
- [Раскрытие целей maintenance_release по trigger maintenance](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L654-L656) · src/api/app/models/bs_request_action.rb · 654–656
- [Обработчики arch и mdk без сверки с мастером и подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L342-L375) · src/backend/bs_dodup · 342–375
- [Сверка SHA-256 у .obscpio при копировании](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L206-L233) · src/backend/BSSrcrep.pm · 206–233
- [Отбор узлов по архитектуре и nativeonly при полной проверке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L720-L740) · src/backend/bs_dispatch · 720–740
- [Команда cmd=fail и перехват ошибки запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1458-L1469) · src/backend/bs_dispatch · 1458–1469
- [Сверка закреплённой ревизии при принятии maintenance_release](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L101-L110) · src/api/app/models/bs_request_permission_check.rb · 101–110
- [Подпись ISO: замена заготовок .asc и .key, пересчёт суммы образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L159-L250) · src/backend/bs_signer · 159–250
- [Пересчёт суммы ISO в файле .sha256](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L291-L311) · src/backend/bs_signer · 291–311
- [Пересчёт суммы только для файлов *.iso.sha256](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L457-L458) · src/backend/bs_signer · 457–458
- [Отказ MissingPatchinfo без проверенного _patchinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L630-L632) · src/api/app/models/bs_request_action.rb · 630–632
- [Фиксация ревизии: addrev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L545-L616) · src/backend/bs_srcserver · 545–616
- [Поля строки истории пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L40-L40) · src/backend/BSRevision.pm · 40–40
- [Запись ревизии в файл .rev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L356-L386) · src/backend/BSRevision.pm · 356–386
- [Запись файла: временная ревизия upload](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2747-L2759) · src/backend/bs_srcserver · 2747–2759
- [Маршруты commit, commitfilelist, copy, branch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6609-L6614) · src/backend/bs_srcserver · 6609–6614
- [Маршруты истории и файлов пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6629-L6635) · src/backend/bs_srcserver · 6629–6635
- [Маршруты API для файлов и команд пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L840-L846) · src/api/config/routes.rb · 840–846
- [API: запись файла с параметром rev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L348-L367) · src/api/app/controllers/source_controller.rb · 348–367
- [API: команда commit](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L908-L915) · src/api/app/controllers/source_controller.rb · 908–915
- [Схема файла _link](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L859-L871) · src/backend/BSXML.pm · 859–871
- [Создание ветки: sourcebranch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3613-L3664) · src/backend/bs_srcserver · 3613–3664
- [Тест OBS: создание пакета через osc и osc r -v](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/0030_create_and_build_package.ts#L47-L108) · dist/t/osc/0030_create_and_build_package.ts · 47–108
- [Тестовый _service с obs_scm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/fixtures/obs-testpackage._service#L1-L14) · dist/t/osc/fixtures/obs-testpackage._service · 1–14
- [Веб-интерфейс: сервисы для адреса Git](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/service.rb#L125-L132) · src/api/app/models/service.rb · 125–132
- [Пропуск режимов buildtime, manual и других](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L153-L163) · src/backend/bs_service · 153–163
- [Сервисы, которым обёртка Docker даёт сеть](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/call-service-in-docker.sh#L42-L57) · src/backend/call-service-in-docker.sh · 42–57
- [Маршруты /trigger](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L583-L587) · src/api/config/routes.rb · 583–587
- [Элемент scmsync в схеме проекта и пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L136-L180) · src/backend/BSXML.pm · 136–180
- [Заметки к выпуску 2.10.24: scmsync удалённых экземпляров](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/ReleaseNotes-2.10.24#L16-L19) · ReleaseNotes-2.10.24 · 16–19
- [remoteurl и remoteproject в _meta проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L150-L151) · src/backend/BSXML.pm · 150–151
- [Имя под префиксом и удалённый проект](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L47-L90) · src/backend/BSSrcServer/Remote.pm · 47–90
- [Исходники удалённого пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L352-L488) · src/backend/BSSrcServer/Remote.pm · 352–488
- [Двоичные пакеты удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L741-L808) · src/backend/BSSrcServer/Remote.pm · 741–808
- [Планировщик: удалённый репозиторий в пуле](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1176-L1188) · src/backend/BSSched/Checker.pm · 1176–1188
- [Веб-интерфейс interconnect, только администратор](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/webui/interconnects_controller.rb#L1-L53) · src/api/app/controllers/webui/interconnects_controller.rb · 1–53
- [Тест OBS: создание interconnect](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/0010_create_interconnect.ts#L8-L10) · dist/t/osc/0010_create_interconnect.ts · 8–10
- [Тестовый проект openSUSE.org](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/fixtures/openSUSE.org.xml#L1-L5) · dist/t/osc/fixtures/openSUSE.org.xml · 1–5
- [Тестовый проект поверх Leap](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/fixtures/home:Admin.xml#L1-L13) · dist/t/osc/fixtures/home:Admin.xml · 1–13
- [remoteurl и download только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1389-L1407) · src/api/app/models/project.rb · 1389–1407
- [Проверка элемента path](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1442-L1463) · src/api/app/models/project.rb · 1442–1463
- [get_by_name: строка для удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L395-L403) · src/api/app/models/project.rb · 395–403
- [Тест OBS: ветка удалённого пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/0200-check_docker_registry.ts#L42-L51) · dist/t/osc/0200-check_docker_registry.ts · 42–51
- [Элемент download в схеме репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L46-L94) · src/backend/BSXML.pm · 46–94
- [Тестовый проект с DoD](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/test/fixtures/backend/download_on_demand/project_with_dod.xml#L1-L14) · src/api/test/fixtures/backend/download_on_demand/project_with_dod.xml · 1–14
- [DoD: метка hdrmd5 для нескачанных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/DoD.pm#L42-L57) · src/backend/BSSched/DoD.pm · 42–57
- [DoD: проверка нужных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/DoD.pm#L146-L172) · src/backend/BSSched/DoD.pm · 146–172
- [DoD: запрос на скачивание](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/DoD.pm#L200-L237) · src/backend/BSSched/DoD.pm · 200–237
- [Задание ждёт пакеты DoD](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L964-L977) · src/backend/BSSched/BuildJob.pm · 964–977
- [Источник настройки download_on_demand](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfiguration.pm#L31-L58) · src/backend/BSConfiguration.pm · 31–58
- [download_on_demand по умолчанию в схеме базы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/structure.sql#L430-L430) · src/api/db/structure.sql · 430–430
- [Схема _aggregate](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L219-L232) · src/backend/BSXML.pm · 219–232
- [Состав среды и записи bdep](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L933-L1045) · src/backend/BSSched/BuildJob.pm · 933–1045
- [Раскрытие пути: свой репозиторий первым](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L739-L768) · src/backend/BSSched/ProjPacks.pm · 739–768
- [Пул пакетов по раскрытому пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L388-L448) · src/backend/BSSched/Checker.pm · 388–448
- [Загрузка RPM в :full и событие scanrepo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1529-L1587) · src/backend/bs_repserver · 1529–1587
- [Маршруты файлов результата и _repository](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4303-L4305) · src/backend/bs_repserver · 4303–4305
- [API: загрузка двоичных файлов только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L15-L29) · src/api/app/controllers/build/file_controller.rb · 15–29
- [Схема buildinfo, bdep, path, preinstallimage](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L514-L611) · src/backend/BSXML.pm · 514–611
- [Маршруты API /build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L487-L499) · src/api/config/routes.rb · 487–499
- [API: _buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L101-L115) · src/api/app/controllers/build_controller.rb · 101–115
- [_buildinfo считается при запросе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L44-L126) · src/backend/BSRepServer/BuildInfo.pm · 44–126
- [Выбор образа preinstallimage](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L138-L168) · src/backend/BSRepServer/BuildInfo.pm · 138–168
- [Дополнение ответа _buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L181-L203) · src/backend/BSRepServer/BuildInfo.pm · 181–203
- [Опись среды: заголовок _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2930-L2944) · src/backend/bs_worker · 2930–2944
- [Скачивание зависимостей и запись в опись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2302-L2408) · src/backend/bs_worker · 2302–2408
- [Происхождение пакетов образа по пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1940-L1962) · src/backend/bs_worker · 1940–1962
- [Образ подходит, только если совпали все hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2005-L2022) · src/backend/bs_worker · 2005–2022
- [Запись OTHER/_buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3249-L3251) · src/backend/bs_worker · 3249–3251
- [Файлы результата, включая OTHER](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3855-L3893) · src/backend/bs_worker · 3855–3893
- [Итог unchanged у сборочного узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3914-L3920) · src/backend/bs_worker · 3914–3920
- [Итог unchanged: прежние файлы остаются](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L471-L493) · src/backend/BSSched/BuildJob.pm · 471–493
- [Выдача файла результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1478-L1508) · src/backend/bs_repserver · 1478–1508
- [collectbuildenv читает _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3720-L3741) · src/backend/bs_srcserver · 3720–3741
- [История заданий и фильтры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3105-L3130) · src/backend/bs_repserver · 3105–3130
- [Разбор рецепта с вариантом _multibuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1620-L1632) · src/backend/bs_srcserver · 1620–1632
- [Склейка prjconf и секций Macros](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2195-L2262) · src/backend/bs_srcserver · 2195–2262
- [Конфигурация планировщика без Macros](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L1363-L1402) · src/backend/BSSched/ProjPacks.pm · 1363–1402
- [BuildFlags: genmetaalgo и onlybuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L300-L316) · src/backend/BSSched/Checker.pm · 300–316
- [onlybuild: прочие пакеты получают excluded](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L832-L840) · src/backend/BSSched/Checker.pm · 832–840
- [Пакеты из ссылки на проект и linkedbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L871-L880) · src/backend/BSSched/Checker.pm · 871–880
- [ExpandFlags: preinstallexpand](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L492-L496) · src/backend/BSSched/Checker.pm · 492–496
- [BuildFlags: logidlelimit](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L1060-L1062) · src/backend/BSSched/BuildJob.pm · 1060–1062
- [Сортировка пакетов и поиск циклов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L591-L601) · src/backend/BSSched/Checker.pm · 591–601
- [Проходы по пакетам цикла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L765-L809) · src/backend/BSSched/Checker.pm · 765–809
- [_builddepinfo и view=order](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3268-L3300) · src/backend/bs_repserver · 3268–3300
- [Схема builddepinfo с cycle](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L670-L682) · src/backend/BSXML.pm · 670–682
- [API: команды rebuild и wipe](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L25-L85) · src/api/app/controllers/build_controller.rb · 25–85
- [Маршрут POST /build/<проект> cmd](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6705-L6705) · src/backend/bs_srcserver · 6705–6705
- [Планировщик: состав образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L72-L121) · src/backend/BSSched/BuildJob/PreInstallImage.pm · 72–121
- [Регистрация собранного образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L130-L189) · src/backend/BSSched/BuildJob/PreInstallImage.pm · 130–189
- [Схема _multibuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L1876-L1880) · src/backend/BSXML.pm · 1876–1880
- [Узел передаёт --buildflavor](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3148-L3151) · src/backend/bs_worker · 3148–3151
- [Ошибка missing pre/vminstalls](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L979-L985) · src/backend/BSSched/BuildJob.pm · 979–985
- [Режимы rebuild и block, значения по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L71-L85) · docs/api/api/obs.rng · 71–85
- [Режимы сервисов, buildtime – в сборочной среде](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L87-L97) · docs/api/api/obs.rng · 87–97
- [Режимы linkedbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L99-L105) · docs/api/api/obs.rng · 99–105
- [Проверка ссылки на проект в _meta](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1422-L1440) · src/api/app/models/project.rb · 1422–1440
- [_aggregate из удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L317-L324) · src/backend/BSSched/BuildJob/Aggregate.pm · 317–324
- [ExpandFlags: unorderedimagerepos](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L136-L141) · src/backend/BSSched/BuildJob/KiwiImage.pm · 136–141
- [Модуль obs_factory: префикс :Rings](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/obs_factory/distribution.rb#L1-L25) · src/api/app/models/obs_factory/distribution.rb · 1–25
- [Тестовые проекты Rings и Staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/tasks/dev.rake#L281-L283) · src/api/lib/tasks/dev.rake · 281–283
- [Пакет сервера требует build и perl-BSSolv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L105-L106) · dist/obs-server.spec · 105–106
- [Удаление файла: тоже через ревизию upload](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3783-L3793) · src/backend/bs_srcserver · 3783–3793
- [API: загрузка результата пакета только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L2-L23) · src/api/app/controllers/build_controller.rb · 2–23
- [Маршрут загрузки результата пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4294-L4294) · src/backend/bs_repserver · 4294–4294
- [Формат DISTURL с именем проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L774-L774) · src/backend/BSSched/BuildJob.pm · 774–774
- [Без типа рецептов в prjconf репозиторий получает broken](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L274-L284) · src/backend/BSSched/Checker.pm · 274–284
- [Ревизия upload: один файл upload-MD5SUMS на пакет](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L82-L95) · src/backend/BSRevision.pm · 82–95
- [Веб-интерфейс: какой адрес считается адресом Git](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/service.rb#L37-L40) · src/api/app/models/service.rb · 37–40
- [Обёртка Docker: --net=none для сервисов без сети](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/call-service-in-docker.sh#L132-L138) · src/backend/call-service-in-docker.sh · 132–138
- [Сохранение path: репозиторий и запрет пути на себя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project/update_from_xml_command.rb#L207-L226) · src/api/app/models/project/update_from_xml_command.rb · 207–226
- [Репозиторий удалённого проекта заводится при записи пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L48-L60) · src/api/app/models/repository.rb · 48–60
- [_link без rev раскрывается в текущую ревизию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L573-L590) · src/backend/BSSrcServer/Link.pm · 573–590
- [Сервисы buildtime из _service передаются планировщику](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1656-L1663) · src/backend/bs_srcserver · 1656–1663
- [Пакеты сервисов buildtime в среде сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L903-L915) · src/backend/BSSched/BuildJob.pm · 903–915
- [Режимы без описи: KIWI, Dockerfile, fissile.yml](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2290-L2300) · src/backend/bs_worker · 2290–2300
- [Загруженный результат пакета: без записи в историю заданий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L38-L103) · src/backend/BSSched/BuildJob/Upload.pm · 38–103
- [view=binaryversions: hdrmd5 результатов пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L311-L349) · src/backend/bs_repserver · 311–349
- [Признак dirty в _result](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2771-L2775) · src/backend/bs_repserver · 2771–2775
- [Поля записи истории заданий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L942-L956) · src/backend/BSXML.pm · 942–956
- [Ошибка расчёта попадает в _buildinfo элементом error](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L113-L125) · src/backend/BSRepServer/BuildInfo.pm · 113–125
- [Создатель проекта становится сопровождающим](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L66-L78) · src/api/app/controllers/source_project_meta_controller.rb · 66–78
- [Роли, которых нет в _meta, удаляются](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/mixins/has_relationships.rb#L169-L207) · src/api/app/mixins/has_relationships.rb · 169–207
- [Список расширений двоичных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L114-L115) · src/backend/bs_repserver · 114–115
- [Загрузка в :full и фильтр имён в архиве cpio](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1529-L1542) · src/backend/bs_repserver · 1529–1542
- [Отказ: illegal file in cpio archive](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSHTTP.pm#L430-L436) · src/backend/BSHTTP.pm · 430–436
- [addrev: запись ревизии через addrev_local](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L680-L681) · src/backend/bs_srcserver · 680–681
- [Опись ревизии upload: файл <пакет>.upload-MD5SUMS](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L494-L504) · src/backend/bs_srcserver · 494–504
- [Веб-интерфейс: download_src_package и download_url](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/service.rb#L43-L67) · src/api/app/models/service.rb · 43–67
- [Без rev берётся последняя ревизия пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L84-L90) · src/backend/BSRevision.pm · 84–90
- [Состояния репозитория: finished, publishing, published, unpublished](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825) · src/backend/bs_repserver · 1813–1825
- [readytime – время создания задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L299) · src/backend/BSSched/BuildJob.pm · 293–299
- [Сводка результатов пакетов репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer.pm#L61-L85) · src/backend/BSRepServer.pm · 61–85
- [Планировщик раскрывает зависимости через perl-BSSolv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L1042-L1050) · src/backend/bs_sched · 1042–1050
- [_buildinfo раскрывает зависимости через perl-BSSolv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/Checker.pm#L140-L157) · src/backend/BSRepServer/Checker.pm · 140–157
- [Удаление ролей, которых нет в загруженном _meta](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/mixins/has_relationships.rb#L96-L103) · src/api/app/mixins/has_relationships.rb · 96–103
- [verifymd5 в задании и прогнозе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L766-L766) · src/backend/BSSched/BuildJob.pm · 766–766
- [Признак одинакового результата даёт итог unchanged](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3852-L3854) · src/backend/bs_worker · 3852–3854
- [В результат сборки добавляются журнал и, если есть файл .build.meta, метаданные](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3948-L3949) · src/backend/bs_worker · 3948–3949
- [_repository?view=binaryversions: состав :full с hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L221-L308) · src/backend/bs_repserver · 221–308
- [Решение о пересборке по описям .meta зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L179-L260) · src/backend/BSSched/BuildJob/Package.pm · 179–260

#### Практики и стандарты

- [ГОСТ Р 56939-2024 · раздел 5, открытая копия текста](https://meganorm.ru/mega_doc/norm_update_01022025/gost-r_gosudarstvennyj-standart/0/gost_r_56939-2024_natsionalnyy_standart_rossiyskoy.html) · meganorm.ru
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
- [obs-build · запуск скриптов /usr/lib/build/checks после сборки](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build#L1421-L1435) · github.com
- [Каталог src/backend в 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend) · github.com
- [Каталог BSSched/BuildJob в 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob) · github.com
- [Каталог src/api/app в 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app) · github.com
- [Записанные обмены с backend для тестов Rails](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/cassettes) · github.com
- [HTML-документация Backend::Api](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/doc) · github.com
- [История коммитов выпуска 2.10.34](https://github.com/openSUSE/open-build-service/commits/fa51210541b4710b6d48bd3d44b298aa49726652) · github.com
- [Точка ответвления ветки 2.10, 14.06.2019](https://github.com/openSUSE/open-build-service/commit/f11509d6b2c418c59d72a56f2e082550c24f5888) · github.com
- [Коммиты ветки 2.10 до выпуска 2.10.34](https://github.com/openSUSE/open-build-service/compare/f11509d6b2c418c59d72a56f2e082550c24f5888...fa51210541b4710b6d48bd3d44b298aa49726652) · github.com
- [Теги выпусков OBS](https://github.com/openSUSE/open-build-service/tags) · github.com
- [obs-build: накопление списков prjconf, !имя и !* · Build.pm · 266–276](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L266-L276) · github.com
- [obs-build: состав среды с Required и Support · Build.pm · 528–557](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L528-L557) · github.com
- [obs-build: зависимости для пересборки без Support · Build.pm · 619–652](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L619-L652) · github.com
- [obs-build: #!BuildIgnore в spec · Build/Rpm.pm · 491–538](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L491-L538) · github.com
- [obs-build: /usr/lib/build/checks и rpmlint · build · 1421–1446](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build#L1421-L1446) · github.com
- [obs-build: ключ --no-checks · build · 777–779](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build#L777-L779) · github.com
- [obs-build: запуск rpmlint · build-recipe-spec · 200–223](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-spec#L200-L223) · github.com
- [obs-build: выбор пользователя сборки · build · 1243–1262](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build#L1243-L1262) · github.com
- [Каталог миграций src/api/db/migrate в 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/migrate) · github.com
- [Коммит 9671fb5: совместимость с удалёнными экземплярами scmsync](https://github.com/openSUSE/open-build-service/commit/9671fb5ac6c7f8a14a597090ecf8ba7af0a80381) · github.com
- [Текущая ветка master, не 2.10.34: BSSrcServer/Scmsync.pm](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Scmsync.pm) · github.com
- [Текущая ветка master, не 2.10.34: triggerscmsync в bs_srcserver](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L400-L451) · github.com
- [Текущая ветка master, не 2.10.34: запрет фиксации в пакет под scmsync](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L747) · github.com
- [Текущая ветка master, не 2.10.34: токен рабочих процессов SCM](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/token/workflow.rb#L1-L77) · github.com
- [Текущая ветка master, не 2.10.34: тестовый _service с закреплённой revision](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/t/services/data/250-tar_scm-unicode/_service) · github.com
- [Текущая ветка master, не 2.10.34: пакеты сервисов в сценарии установки](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/install_rh.sh#L28) · github.com
- [obs-build: сервисы buildtime во время сборки · build · 1352–1355](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build#L1352-L1355) · github.com
- [perl-BSSolv, текущая версия: create_considered, «first repo wins»](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L3139-L3250) · github.com
- [obs-build: ключевые слова prjconf · Build.pm · 192–420](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L192-L420) · github.com
- [obs-build: состав среды get_build · Build.pm · 517–565](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L517-L565) · github.com
- [obs-build: Preinstall, VMinstall и preinstallexpand · Build.pm · 491–514](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L491-L514) · github.com
- [obs-build: раскрытие зависимостей expand · Build.pm · 990–1176](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L990-L1176) · github.com
- [obs-build: разбор Prefer, Ignore, Conflict · Build.pm · 100–128](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L100-L128) · github.com
- [obs-build: %bcond_with и %{with} · Build/Rpm.pm · 330–349](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L330-L349) · github.com
- [obs-build: сравнение строк в %if · Build/Rpm.pm · 105–114](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L105-L114) · github.com
- [obs-build: секция Macros в /root/.rpmmacros · build-recipe-spec · 67–70](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-spec#L67-L70) · github.com
- [obs-build: подстановка @BUILD_FLAVOR@ · substitutedeps · 76–119](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/substitutedeps#L76-L119) · github.com
- [obs-build: рецепт _preinstallimage · Build.pm · 1300–1327](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L1300-L1327) · github.com
- [obs-build: сборка образа · build-recipe-preinstallimage · 33–74](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-preinstallimage#L33-L74) · github.com
- [obs-build: сравнение с прежним результатом · build-recipe-spec · 225–237](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-spec#L225-L237) · github.com
- [obs-build: BuildFlags vmfstype · build-vm · 590](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-vm#L590) · github.com
- [obs-build: зависимости для решения о пересборке · Build.pm · 619–652](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L619-L652) · github.com
- [obs-build: BuildFlags kiwiprofile · build-recipe-kiwi · 510–513](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-kiwi#L510-L513) · github.com
- [Текущая ветка master, не 2.10.34: BuildFlags excludebuild](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L456-L461) · github.com
- [build.opensuse.org: _meta проекта openSUSE:Factory, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory/_meta) · api.opensuse.org
- [build.opensuse.org: prjconf проекта openSUSE:Factory, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory/_config) · api.opensuse.org
- [build.opensuse.org: _meta проекта openSUSE:Factory:Rings:0-Bootstrap, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Rings:0-Bootstrap/_meta) · api.opensuse.org
- [build.opensuse.org: prjconf проекта openSUSE:Factory:Rings:0-Bootstrap, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Rings:0-Bootstrap/_config) · api.opensuse.org
- [build.opensuse.org: _meta проекта openSUSE:Factory:Rings:1-MinimalX, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Rings:1-MinimalX/_meta) · api.opensuse.org
- [build.opensuse.org: _meta проекта openSUSE:Factory:Staging:A, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Staging:A/_meta) · api.opensuse.org
- [build.opensuse.org: _meta проекта openSUSE:Factory:Staging, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Staging/_meta) · api.opensuse.org
- [perl-BSSolv, текущая версия: проверка Ignore у зависимостей выбранных пакетов](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L1190-L1206) · github.com
- [perl-BSSolv, текущая версия: прямые зависимости без проверки Ignore](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L2343-L2388) · github.com
- [perl-BSSolv, текущая версия: Prefer: -имя не исключает единственного поставщика](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L1915-L1936) · github.com
- [perl-BSSolv, текущая версия: Ignore при раскрытии зависимостей выбранного пакета](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L1675-L1682) · github.com
- [perl-BSSolv, текущая версия: применение Prefer к нерешённым зависимостям](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L2644-L2655) · github.com
- [obs-build: hdrmd5 из сигнатурного заголовка RPM · Build/Rpm.pm · 1023–1074](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L1023-L1074) · github.com

#### Исследования

- [［1］ S. Anttila · TUT, 2011](https://trepo.tuni.fi/bitstream/123456789/20821/7/anttila.pdf) · trepo.tuni.fi
- [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias) · www.usenix.org
- [［16］ G. Klees и др. · CCS, 2018](https://doi.org/10.1145/3243734.3243804) · doi.org
- [［20］ S. Yu и др. · DSN, 2024](https://doi.org/10.1109/DSN58291.2024.00018) · doi.org
- [［21］ W. Charoenwet и др. · ISSTA, 2024](https://doi.org/10.1145/3650212.3680313) · doi.org
