# Архитектура Open Build Service

[Интерактивная версия](index.html) · OBS 2.10.34 · 2026-12-15

[Краткое решение](brief.md) · [Модель процесса BPMN](OBS-2.10.34/diagrams/release.bpmn) · [Два примера CI](OBS-2.10.34/ci/README.md)

1. [Какой контроль нужен при выпуске ОС](#decision)
2. [OBS в цифрах](#numbers)
3. [Как устроен Open Build Service](#system)
4. [Проект задаёт правила, пакет хранит рецепт](#model)
5. [Где принимают команды и хранят состояние](#api)
6. [От коммита до файлов на сборочном узле](#sources)
7. [Кто решает, что и где собирать](#build)
8. [Как пакет попадает к потребителю](#delivery)
9. [Что штатно умеют проверки OBS](#status)
10. [Как разнести OBS по серверам](#topology)
11. [Как из RPM получается установочный ISO](#iso)
12. [Контракт между CI и OBS](#integration)
13. [Два варианта организации CI](#ci)
14. [В каком месте проводить проверки](#controls)
15. [Как проверять работающую ОС](#dynamic)
16. [Процесс допуска без изменений в ядре OBS](#workflow)
17. [Как должно работать решение о выпуске](#policy)
18. [Что ещё есть в OBS для контроля](#mechanisms)
19. [Какие части OBS дорабатывать](#options)
20. [Как доказать, что контроль работает](#tests)
21. [Как отследить ошибку и не спутать состояния](#maintenance)
22. [Для студентов: как изучать OBS](#students)
23. [Вопросы и ответы](#faq)
24. [Справочник модулей OBS](#catalog)
25. [Основания и границы анализа](#reading)

<a id="decision"></a>

## Какой контроль нужен при выпуске ОС

**Предлагается пилот без изменений в исходном коде OBS.** Сохранить за OBS расчёт зависимостей, сборку RPM и формирование ISO. В Jenkins или GitLab CI/CD организовать проверки. Разрешение на выдачу образа и обновлений привязать к хешам окончательных файлов. Право переключать канал оставить у отдельной службы выпуска.

Представим, что сборка ISO уже завершилась и публикатор открыл репозиторий, а анализ компонентов ещё идёт. Клиент может скачать непроверенную версию. Чтобы исключить такую последовательность для пользователей, сначала готовят закрытый набор. В нём проверяют фактический состав, устанавливают образ в изолированной среде и только затем меняют активную версию. [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57)

### Где можно остановить выпуск

Предлагаемое решение. Три отдельных решения. Нижний ряд показывает, что останется закрытым при отказе.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/decision.mmd)

```mermaid
flowchart LR
  source["Приёмка исходников<br/>SAST и рецензии"]
  candidate["Сборка кандидата<br/>OBS, RPM и ISO"]
  release["Выдача клиенту<br/>Служба выпуска"]
  denycode["Нет приёмки<br/>Изменение ожидает"]
  denyiso["Закрытый образ<br/>SCA и испытания ВМ"]
  denyrel["Выдача запрещена<br/>Конфликт или отзыв"]
  source -->|"принято"| candidate
  candidate -->|"проверено"| release
  source -.->|"отказ"| denycode
  candidate -.->|"ожидание"| denyiso
  release -.->|"отказ"| denyrel
  click source "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323"
  click candidate "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130"
  click denycode "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609"
```

| Элемент | Назначение и основание |
|---|---|
| Приёмка исходников · SAST и рецензии | Принимать однозначно заданное дерево и рецепт. Учитывать результаты генерации, а также зависимости и версию политики. [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Сборка кандидата · OBS, RPM и ISO | В пилоте OBS собирает образ в закрытой области. Изоляцию проверяют отдельно. Для результата фиксируют номер сборки и хеш файла. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) |
| Выдача клиенту · Служба выпуска | Сверить срок, роль, поколение и точную опись, затем переключить канал. Обратная проверка выполняется от имени клиента. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |
| Нет приёмки · Изменение ожидает | При непроверенных исходниках или неоконченной рецензии новая версия не переходит в доверенную сборку. [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) |
| Закрытый образ · SCA и испытания ВМ | Завершённая сборка остаётся изолированной, пока не подтверждены состав и результаты работы системы. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |
| Выдача запрещена · Конфликт или отзыв | Прежняя версия может оставаться активной, только если она ещё разрешена. Если допустимой версии нет, выдачу останавливают. [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |

### Что требуется решить

| Вопрос | Предложение | Что получит руководитель |
|---|---|---|
| Где поставить первый заслон | До приёмки конкретной ревизии в доверенный проект. Проверить код, рецепт, патчи и фактические входы сборки | Обоснование, почему изменение можно пустить в доверенную сборку |
| Где проверить комплект поставки | В закрытом проекте после сборки и подписания конечного кандидата | Состав, пробелы в анализе, результаты установки и проверки работающей системы |
| Кто открывает выпуск | Отдельная служба со своим ключом и узким правом переключения канала | Связь между решением и точными байтами поставки, история и возможность возврата |
| Когда менять OBS | После проверки, что штатные права и внешняя граница не закрывают конкретный путь | Перечень недостающих механизмов с ценой сопровождения |

**Почему нельзя ограничиться этапом CI.** Отчёт о проверке можно записать в OBS, а автоматическая приёмка staging действительно учитывает часть таких отчётов. Публикацией репозитория управляет другой процесс. Кроме того, в OBS есть копирование двоичных файлов, команды выпуска и отдельный путь чтения результатов сборки. Остановленный процесс CI сам по себе этих операций не отменяет. [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

### Пилот, который даст ответ

Для первого опыта взять один локальный RPM и один образ x86_64. Подготовить наборы A и B с разными идентификаторами и хешами, но с одинаковым именем файла ISO в обоих наборах. A допустить при полном комплекте доказательств. Для B проверить отказ при попытке подмены уже проверенного файла и при передаче другой копии. Затем повторить опыт с недоступным анализатором, отозванным разрешением и двумя одновременными попытками публикации. Зафиксировать, что именно скачал обычный клиент с точки раздачи. Для полной приёмки расширить пилот второй целью, зеркалом, зависимым проектом, альтернативными путями ввода и обновлением уже установленной ОС.

**Критерий приёмки.** При успешном переключении клиент получает именно новый разрешённый набор. При отказе прежний набор остаётся доступен, пока он действителен. Если прежний набор отозван или просрочен, выдача приостанавливается. У каждого отказа есть причина, владелец и запись в журнале. Успех требует независимой проверки прав на запись, альтернативных путей доставки, прямого чтения и безопасного возврата. Это проект испытаний. Подтверждать его следует на выбранной конфигурации предприятия.

### В каком порядке смотреть материал

Для первого знакомства откройте [общую схему](#system), затем [путь установочного образа](#iso) и [модель решения о выпуске](#policy). Для технического разбора пройдите от [исходного дерева](#sources) до [публикации](#delivery), затем сравните [штатный staging](#status) с [предлагаемым процессом](#workflow).

Разобран оригинальный Open Build Service (OBS) **2.10.34** на фиксированном коммите. Организация выпуска дистрибутива на базе SUSE Linux, роли CI и политика допуска приведены как предлагаемое решение. Версию OBS, состав продуктов SUSE, действующие полномочия и способы раздачи в целевой инфраструктуре необходимо уточнить. Сопоставление с ГОСТ Р 56939-2024 и NIST SSDF предназначено для планирования. [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS · Выпуск 2.10.34](https://openbuildservice.org/2026/08/07/tiny-wins/) [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

<a id="numbers"></a>

## OBS в цифрах

Цифры относятся к выпуску 2.10.34. Это коммит `fa51210541` от 05.08.2026, на него указывает тег 2.10.34. Подсчёт выполнен по дереву этого коммита, а не по рабочей копии. Строкой считается любая строка текстового файла, включая пустые и комментарии. Двоичные файлы в строки не входят. Подмодуль `src/backend/build` с инструментом obs-build хранится в отдельном репозитории и в подсчёт не включён. [OBS · тег 2.10.34](https://github.com/openSUSE/open-build-service/releases/tag/2.10.34) [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3)

| Показатель | Значение |
|---|---|
| Файлов в дереве | 4 591, из них двоичных 478 |
| Строк в текстовых файлах | 736 402 |
| Из них кассеты тестов Rails | 450 187 (61 %) |
| Программ `bs_*` в `src/backend` | 27, строк 30 771 |
| Модулей Perl `BS*` | 102, строк 37 843 |
| Моделей, контроллеров и фоновых заданий Rails | 231, 115 и 27 файлов Ruby |
| Миграций базы данных | 159 |
| Коммитов в истории выпуска | 27 327 с 21.02.2006 |
| Выпусков ветки 2.10 | 2.10 и 33 корректирующих |

### Из чего состоит репозиторий

Больше половины строк репозитория приходится не на код. В каталоге `src/api/spec/cassettes` лежат 1 009 файлов YAML с записанными HTTP-обменами Rails и backend. Тесты RSpec через библиотеку VCR подставляют их вместо ответов backend. Это 450 187 строк, 61 % всех строк, поэтому на графике кассеты не показаны. [Записанные обмены с backend для тестов Rails](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/cassettes) [Настройка VCR для тестов Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/support/vcr.rb#L1-L31)

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 288" width="100%" role="img" aria-label="Строки текстовых файлов по частям репозитория OBS 2.10.34 без кассет тестов: backend: код 70 998; backend: тесты 12 073; Rails: app 68 387; Rails: тесты 70 565; Rails: lib 18 979; Rails: config и db 10 120; docs 13 986; dist 9 939; остальное 11 168" style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<rect x="200" y="6" width="12" height="12" rx="2" fill="var(--b)"/><text x="217" y="16" font-size="13" fill="var(--dim)">backend</text><rect x="280.4" y="6" width="12" height="12" rx="2" fill="var(--red)"/><text x="297.4" y="16" font-size="13" fill="var(--dim)">Rails</text><rect x="346.4" y="6" width="12" height="12" rx="2" fill="var(--dim)"/><text x="363.4" y="16" font-size="13" fill="var(--dim)">тесты</text><rect x="412.4" y="6" width="12" height="12" rx="2" fill="var(--wait)"/><text x="429.4" y="16" font-size="13" fill="var(--dim)">документация, установка и прочее</text>
<line x1="200" y1="30" x2="200" y2="284" stroke="var(--line)"/>
<text x="192" y="49" text-anchor="end" font-size="13" fill="var(--main)">backend: код</text><rect x="200" y="36" width="410" height="18" rx="3" fill="var(--b)"/><text x="616" y="49" font-size="13" fill="var(--dim)">70 998</text>
<text x="192" y="77" text-anchor="end" font-size="13" fill="var(--main)">backend: тесты</text><rect x="200" y="64" width="70" height="18" rx="3" fill="var(--dim)"/><text x="276" y="77" font-size="13" fill="var(--dim)">12 073</text>
<text x="192" y="105" text-anchor="end" font-size="13" fill="var(--main)">Rails: app</text><rect x="200" y="92" width="395" height="18" rx="3" fill="var(--red)"/><text x="601" y="105" font-size="13" fill="var(--dim)">68 387</text>
<text x="192" y="133" text-anchor="end" font-size="13" fill="var(--main)">Rails: тесты</text><rect x="200" y="120" width="407" height="18" rx="3" fill="var(--dim)"/><text x="613" y="133" font-size="13" fill="var(--dim)">70 565</text>
<text x="192" y="161" text-anchor="end" font-size="13" fill="var(--main)">Rails: lib</text><rect x="200" y="148" width="110" height="18" rx="3" fill="var(--red)"/><text x="316" y="161" font-size="13" fill="var(--dim)">18 979</text>
<text x="192" y="189" text-anchor="end" font-size="13" fill="var(--main)">Rails: config и db</text><rect x="200" y="176" width="58" height="18" rx="3" fill="var(--red)"/><text x="264" y="189" font-size="13" fill="var(--dim)">10 120</text>
<text x="192" y="217" text-anchor="end" font-size="13" fill="var(--main)">docs</text><rect x="200" y="204" width="81" height="18" rx="3" fill="var(--wait)"/><text x="287" y="217" font-size="13" fill="var(--dim)">13 986</text>
<text x="192" y="245" text-anchor="end" font-size="13" fill="var(--main)">dist</text><rect x="200" y="232" width="57" height="18" rx="3" fill="var(--wait)"/><text x="263" y="245" font-size="13" fill="var(--dim)">9 939</text>
<text x="192" y="273" text-anchor="end" font-size="13" fill="var(--main)">остальное</text><rect x="200" y="260" width="64" height="18" rx="3" fill="var(--wait)"/><text x="270" y="273" font-size="13" fill="var(--dim)">11 168</text>
</svg>
<figcaption>Строки текстовых файлов по частям репозитория. Кассеты тестов Rails (450 187 строк) не показаны.</figcaption>
</figure>

Код backend на Perl и приложение Rails близки по объёму: 70 998 и 68 387 строк. Тестов Rails без кассет немного больше, чем кода приложения: 70 565 строк. В `src/api/lib` 13 188 строк из 18 979 занимает HTML-документация классов `Backend::Api`, созданная генератором YARD. [Каталог src/backend в 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend) [Каталог src/api/app в 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app) [HTML-документация Backend::Api](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/doc)

Изменение обмена Rails с backend затрагивает и кассеты, на которых построены тесты. Объём таких правок стоит закладывать в оценку доработки (вывод автора).

| Часть | Каталоги | Текстовых файлов | Строк |
|---|---|---|---|
| backend: код | `src/backend` без `t` и `testdata` | 160 | 70 998 |
| backend: тесты | `src/backend/t`, `src/backend/testdata` | 162 | 12 073 |
| Rails: app | `src/api/app` | 1 388 | 68 387 |
| Rails: тесты | `src/api/spec`, `src/api/test` без кассет | 638 | 70 565 |
| Rails: lib | `src/api/lib` | 102 | 18 979 |
| Rails: config и db | `src/api/config`, `src/api/db` | 218 | 10 120 |
| docs | `docs` | 176 | 13 986 |
| dist | `dist` | 127 | 9 939 |
| остальное | `src/api/vendor`, `src/api/public`, корень и прочее | 133 | 11 168 |
| кассеты тестов Rails | `src/api/spec/cassettes` | 1 009 | 450 187 |
| **всего** |  | 4 113 | 736 402 |

### Языки

В OBS две основные среды: Ruby в веб-части и Perl в backend. Из 119 169 строк Ruby 62 037 приходится на тесты в `src/api/spec` и `src/api/test`. Perl почти весь находится в `src/backend`: 74 129 строк из 74 799, если не считать каталог `src/api/vendor`. Страницы веб-интерфейса и письма оформлены шаблонами HAML и ERB. Разметка и данные (XML, схемы XML, YAML, HTML, JSON) на график не вынесены, это ещё 36 593 строки.

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 206" width="100%" role="img" aria-label="Строки по языкам без кассет тестов и каталога vendor: Ruby 119 169; Perl 74 799; HAML 12 971; JavaScript 6 091; Shell 4 962; ERB 4 353; SCSS 3 419" style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<line x1="128" y1="4" x2="128" y2="202" stroke="var(--line)"/>
<text x="120" y="23" text-anchor="end" font-size="13" fill="var(--main)">Ruby</text><rect x="128" y="10" width="480" height="18" rx="3" fill="var(--b)"/><text x="614" y="23" font-size="13" fill="var(--dim)">119 169</text>
<text x="120" y="51" text-anchor="end" font-size="13" fill="var(--main)">Perl</text><rect x="128" y="38" width="301" height="18" rx="3" fill="var(--b)"/><text x="435" y="51" font-size="13" fill="var(--dim)">74 799</text>
<text x="120" y="79" text-anchor="end" font-size="13" fill="var(--main)">HAML</text><rect x="128" y="66" width="52" height="18" rx="3" fill="var(--b)"/><text x="186" y="79" font-size="13" fill="var(--dim)">12 971</text>
<text x="120" y="107" text-anchor="end" font-size="13" fill="var(--main)">JavaScript</text><rect x="128" y="94" width="25" height="18" rx="3" fill="var(--b)"/><text x="159" y="107" font-size="13" fill="var(--dim)">6 091</text>
<text x="120" y="135" text-anchor="end" font-size="13" fill="var(--main)">Shell</text><rect x="128" y="122" width="20" height="18" rx="3" fill="var(--b)"/><text x="154" y="135" font-size="13" fill="var(--dim)">4 962</text>
<text x="120" y="163" text-anchor="end" font-size="13" fill="var(--main)">ERB</text><rect x="128" y="150" width="18" height="18" rx="3" fill="var(--b)"/><text x="152" y="163" font-size="13" fill="var(--dim)">4 353</text>
<text x="120" y="191" text-anchor="end" font-size="13" fill="var(--main)">SCSS</text><rect x="128" y="178" width="14" height="18" rx="3" fill="var(--b)"/><text x="148" y="191" font-size="13" fill="var(--dim)">3 419</text>
</svg>
<figcaption>Языки программирования и шаблонов, строки без кассет тестов и каталога src/api/vendor.</figcaption>
</figure>

Для сопровождения нужны разработчики обеих сред. Знания одного Ruby недостаточно, чтобы менять планировщик, исполнитель сборки или публикацию (вывод автора).

| Язык | Файлов | Строк | Непустых строк |
|---|---|---|---|
| Ruby | 1 329 | 119 169 | 101 681 |
| Perl | 212 | 74 799 | 67 473 |
| HAML | 531 | 12 971 | 12 333 |
| JavaScript | 69 | 6 091 | 5 463 |
| Shell | 44 | 4 962 | 4 235 |
| ERB | 160 | 4 353 | 3 999 |
| SCSS | 76 | 3 419 | 2 997 |

### Backend: программы и модули

В каталоге `src/backend` 27 программ с префиксом `bs_`, вместе 30 771 строка. Часть из них работает постоянно, часть нужна для обслуживания и дополнительных форматов. Назначение каждой описано в [справочнике модулей](#catalog). Четыре крупнейшие программы – сервер исходников, сервер репозиториев, исполнитель сборки и публикатор – занимают 18 276 строк, 59 % кода программ. [bs_srcserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L21-L121) [bs_repserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L22-L122) [bs_worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L24-L124) [bs_publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L24-L124)

Общий код вынесен в модули Perl с именами `BS*`: их 102, вместе 37 843 строки. Больше всего модулей у планировщика: вместе с 14 обработчиками типов заданий и 3 источниками событий их 32. [Каталог BSSched/BuildJob в 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob)

| Каталог | Чей код | Модулей | Строк |
|---|---|---|---|
| `src/backend` | общие модули в корне каталога | 44 | 16 744 |
| `src/backend/BSSched` | планировщик | 15 | 9 633 |
| `src/backend/BSSched/BuildJob` | обработчики типов заданий | 14 | 4 217 |
| `src/backend/BSSrcServer` | сервер исходников | 13 | 3 929 |
| `src/backend/BSPublisher` | публикатор | 4 | 1 280 |
| `src/backend/BSRepServer` | сервер репозиториев | 8 | 1 241 |
| `src/backend/BSSched/EventSource` | источники событий планировщика | 3 | 490 |
| `src/backend/BSDispatcher` | диспетчер | 1 | 309 |
| **всего** |  | 102 | 37 843 |

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 372" width="100%" role="img" aria-label="Двенадцать крупнейших файлов backend и src/api/app по числу строк: bs_srcserver 6 820; bs_repserver 4 408; bs_worker 4 009; bs_publish 3 039; BSXML.pm 1 983; bs_productconvert 1 671; models/project.rb 1 639; BSSched/ProjPacks.pm 1 567; models/package.rb 1 524; bs_dispatch 1 469; BSSrcdiff.pm 1 319; BSSched/BuildJob.pm 1 298" style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<rect x="208" y="6" width="12" height="12" rx="2" fill="var(--b)"/><text x="225" y="16" font-size="13" fill="var(--dim)">backend, Perl</text><rect x="331.6" y="6" width="12" height="12" rx="2" fill="var(--red)"/><text x="348.6" y="16" font-size="13" fill="var(--dim)">Rails, Ruby</text>
<line x1="208" y1="30" x2="208" y2="368" stroke="var(--line)"/>
<text x="200" y="49" text-anchor="end" font-size="13" fill="var(--main)">bs_srcserver</text><rect x="208" y="36" width="420" height="18" rx="3" fill="var(--b)"/><text x="634" y="49" font-size="13" fill="var(--dim)">6 820</text>
<text x="200" y="77" text-anchor="end" font-size="13" fill="var(--main)">bs_repserver</text><rect x="208" y="64" width="271" height="18" rx="3" fill="var(--b)"/><text x="485" y="77" font-size="13" fill="var(--dim)">4 408</text>
<text x="200" y="105" text-anchor="end" font-size="13" fill="var(--main)">bs_worker</text><rect x="208" y="92" width="247" height="18" rx="3" fill="var(--b)"/><text x="461" y="105" font-size="13" fill="var(--dim)">4 009</text>
<text x="200" y="133" text-anchor="end" font-size="13" fill="var(--main)">bs_publish</text><rect x="208" y="120" width="187" height="18" rx="3" fill="var(--b)"/><text x="401" y="133" font-size="13" fill="var(--dim)">3 039</text>
<text x="200" y="161" text-anchor="end" font-size="13" fill="var(--main)">BSXML.pm</text><rect x="208" y="148" width="122" height="18" rx="3" fill="var(--b)"/><text x="336" y="161" font-size="13" fill="var(--dim)">1 983</text>
<text x="200" y="189" text-anchor="end" font-size="13" fill="var(--main)">bs_productconvert</text><rect x="208" y="176" width="103" height="18" rx="3" fill="var(--b)"/><text x="317" y="189" font-size="13" fill="var(--dim)">1 671</text>
<text x="200" y="217" text-anchor="end" font-size="13" fill="var(--main)">models/project.rb</text><rect x="208" y="204" width="101" height="18" rx="3" fill="var(--red)"/><text x="315" y="217" font-size="13" fill="var(--dim)">1 639</text>
<text x="200" y="245" text-anchor="end" font-size="13" fill="var(--main)">BSSched/ProjPacks.pm</text><rect x="208" y="232" width="97" height="18" rx="3" fill="var(--b)"/><text x="311" y="245" font-size="13" fill="var(--dim)">1 567</text>
<text x="200" y="273" text-anchor="end" font-size="13" fill="var(--main)">models/package.rb</text><rect x="208" y="260" width="94" height="18" rx="3" fill="var(--red)"/><text x="308" y="273" font-size="13" fill="var(--dim)">1 524</text>
<text x="200" y="301" text-anchor="end" font-size="13" fill="var(--main)">bs_dispatch</text><rect x="208" y="288" width="90" height="18" rx="3" fill="var(--b)"/><text x="304" y="301" font-size="13" fill="var(--dim)">1 469</text>
<text x="200" y="329" text-anchor="end" font-size="13" fill="var(--main)">BSSrcdiff.pm</text><rect x="208" y="316" width="81" height="18" rx="3" fill="var(--b)"/><text x="295" y="329" font-size="13" fill="var(--dim)">1 319</text>
<text x="200" y="357" text-anchor="end" font-size="13" fill="var(--main)">BSSched/BuildJob.pm</text><rect x="208" y="344" width="80" height="18" rx="3" fill="var(--b)"/><text x="294" y="357" font-size="13" fill="var(--dim)">1 298</text>
</svg>
<figcaption>Крупнейшие файлы кода backend и src/api/app без тестов, тестовых данных и сгенерированной документации, строки.</figcaption>
</figure>

Из 12 крупнейших файлов кода без тестов 10 относятся к backend. В Rails крупнее всего модели проекта и пакета. Тесты бывают того же масштаба: в `src/api/test/functional/source_controller_test.rb` 4 253 строки. [source_controller_test.rb целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/test/functional/source_controller_test.rb#L1-L4253) Число строк показывает размер файла и не говорит о трудоёмкости доработки.

| Файл | Часть | Строк | Источник |
|---|---|---|---|
| `src/backend/bs_srcserver` | backend | 6 820 | [bs_srcserver целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1-L6820) |
| `src/backend/bs_repserver` | backend | 4 408 | [bs_repserver целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1-L4408) |
| `src/backend/bs_worker` | backend | 4 009 | [bs_worker целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1-L4009) |
| `src/backend/bs_publish` | backend | 3 039 | [bs_publish целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1-L3039) |
| `src/backend/BSXML.pm` | backend | 1 983 | [BSXML.pm целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L1-L1983) |
| `src/backend/bs_productconvert` | backend | 1 671 | [bs_productconvert целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L1-L1671) |
| `src/api/app/models/project.rb` | Rails | 1 639 | [project.rb целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1-L1639) |
| `src/backend/BSSched/ProjPacks.pm` | backend | 1 567 | [ProjPacks.pm целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L1-L1567) |
| `src/api/app/models/package.rb` | Rails | 1 524 | [package.rb целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L1-L1524) |
| `src/backend/bs_dispatch` | backend | 1 469 | [bs_dispatch целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1-L1469) |
| `src/backend/BSSrcdiff.pm` | backend | 1 319 | [BSSrcdiff.pm целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcdiff.pm#L1-L1319) |
| `src/backend/BSSched/BuildJob.pm` | backend | 1 298 | [BuildJob.pm целиком](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L1-L1298) |

### История до ответвления ветки 2.10

История выпуска 2.10.34 состоит из двух отрезков. До 14.06.2019 она совпадает с основной веткой разработки: 26 747 коммитов начиная с 21.02.2006. Затем идут 580 коммитов ветки сопровождения 2.10. Коммиты основной ветки, сделанные после ответвления, в историю выпуска не входят и здесь не учтены. [История коммитов выпуска 2.10.34](https://github.com/openSUSE/open-build-service/commits/fa51210541b4710b6d48bd3d44b298aa49726652) [Точка ответвления ветки 2.10, 14.06.2019](https://github.com/openSUSE/open-build-service/commit/f11509d6b2c418c59d72a56f2e082550c24f5888)

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 262" width="100%" role="img" aria-label="Коммиты по годам в истории до ответвления ветки 2.10, 2006–2019, в скобках число адресов авторов: 2006: 431 (9); 2007: 907 (18); 2008: 963 (20); 2009: 1 236 (29); 2010: 2 844 (34); 2011: 2 237 (31); 2012: 2 073 (31); 2013: 1 466 (38); 2014: 968 (36); 2015: 1 728 (46); 2016: 2 513 (52); 2017: 3 308 (40); 2018: 4 464 (57); 2019: 1 609 (31). 2019 год – до 14.06.2019." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<line x1="74" y1="212" x2="714" y2="212" stroke="var(--line)"/>
<rect x="82.7" y="194" width="28.3" height="18" rx="2" fill="var(--b)"/><text x="96.9" y="188" text-anchor="middle" font-size="13" fill="var(--main)">431</text><text x="96.9" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'06</text><text x="96.9" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">9</text>
<rect x="128.4" y="173" width="28.3" height="39" rx="2" fill="var(--b)"/><text x="142.6" y="167" text-anchor="middle" font-size="13" fill="var(--main)">907</text><text x="142.6" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'07</text><text x="142.6" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">18</text>
<rect x="174.1" y="171" width="28.3" height="41" rx="2" fill="var(--b)"/><text x="188.3" y="165" text-anchor="middle" font-size="13" fill="var(--main)">963</text><text x="188.3" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'08</text><text x="188.3" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">20</text>
<rect x="219.8" y="159" width="28.3" height="53" rx="2" fill="var(--b)"/><text x="234.0" y="153" text-anchor="middle" font-size="13" fill="var(--main)">1 236</text><text x="234.0" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'09</text><text x="234.0" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">29</text>
<rect x="265.5" y="91" width="28.3" height="121" rx="2" fill="var(--b)"/><text x="279.7" y="85" text-anchor="middle" font-size="13" fill="var(--main)">2 844</text><text x="279.7" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'10</text><text x="279.7" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">34</text>
<rect x="311.3" y="117" width="28.3" height="95" rx="2" fill="var(--b)"/><text x="325.4" y="111" text-anchor="middle" font-size="13" fill="var(--main)">2 237</text><text x="325.4" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'11</text><text x="325.4" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">31</text>
<rect x="357.0" y="124" width="28.3" height="88" rx="2" fill="var(--b)"/><text x="371.1" y="118" text-anchor="middle" font-size="13" fill="var(--main)">2 073</text><text x="371.1" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'12</text><text x="371.1" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">31</text>
<rect x="402.7" y="150" width="28.3" height="62" rx="2" fill="var(--b)"/><text x="416.9" y="144" text-anchor="middle" font-size="13" fill="var(--main)">1 466</text><text x="416.9" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'13</text><text x="416.9" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">38</text>
<rect x="448.4" y="171" width="28.3" height="41" rx="2" fill="var(--b)"/><text x="462.6" y="165" text-anchor="middle" font-size="13" fill="var(--main)">968</text><text x="462.6" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'14</text><text x="462.6" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">36</text>
<rect x="494.1" y="138" width="28.3" height="74" rx="2" fill="var(--b)"/><text x="508.3" y="132" text-anchor="middle" font-size="13" fill="var(--main)">1 728</text><text x="508.3" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'15</text><text x="508.3" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">46</text>
<rect x="539.8" y="105" width="28.3" height="107" rx="2" fill="var(--b)"/><text x="554.0" y="99" text-anchor="middle" font-size="13" fill="var(--main)">2 513</text><text x="554.0" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'16</text><text x="554.0" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">52</text>
<rect x="585.5" y="71" width="28.3" height="141" rx="2" fill="var(--b)"/><text x="599.7" y="65" text-anchor="middle" font-size="13" fill="var(--main)">3 308</text><text x="599.7" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'17</text><text x="599.7" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">40</text>
<rect x="631.3" y="22" width="28.3" height="190" rx="2" fill="var(--b)"/><text x="645.4" y="16" text-anchor="middle" font-size="13" fill="var(--main)">4 464</text><text x="645.4" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'18</text><text x="645.4" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">57</text>
<rect x="677.0" y="144" width="28.3" height="68" rx="2" fill="var(--dim)"/><text x="691.1" y="138" text-anchor="middle" font-size="13" fill="var(--main)">1 609</text><text x="691.1" y="230" text-anchor="middle" font-size="13" fill="var(--main)">'19</text><text x="691.1" y="250" text-anchor="middle" font-size="13" fill="var(--dim)">31</text>
<text x="0" y="250" font-size="13" fill="var(--dim)">авторов</text>
</svg>
<figcaption>Коммиты по годам до ответвления ветки 2.10, нижний ряд – число адресов авторов. 2019 год показан до 14.06.2019.</figcaption>
</figure>

Больше всего коммитов пришлось на 2018 год: 4 464, адресов авторов 57. С 2015 года растёт доля коммитов слияния: 16 % в 2015 году и 33 % в 2018 году. С 2017 года в истории есть коммиты бота обновления зависимостей.

| Год | Коммитов | Из них слияний | Адресов авторов |
|---|---|---|---|
| 2006 | 431 | 0 | 9 |
| 2007 | 907 | 0 | 18 |
| 2008 | 963 | 0 | 20 |
| 2009 | 1 236 | 17 | 29 |
| 2010 | 2 844 | 63 | 34 |
| 2011 | 2 237 | 21 | 31 |
| 2012 | 2 073 | 8 | 31 |
| 2013 | 1 466 | 0 | 38 |
| 2014 | 968 | 5 | 36 |
| 2015 | 1 728 | 278 | 46 |
| 2016 | 2 513 | 600 | 52 |
| 2017 | 3 308 | 1 025 | 40 |
| 2018 | 4 464 | 1 493 | 57 |
| 2019 | 1 609 | 622 | 31 |

### Ветка сопровождения 2.10

Выпуск 2.10 помечен тегом, коммит которого датирован 03.07.2019. На тот же коммит указывает и тег 2.10.0. Затем на ветке вышли 33 корректирующих выпуска с тегами от 2.10.1 до 2.10.34. Тега 2.10.8 в репозитории нет, хотя файл заметок `ReleaseNotes-2.10.8` в дереве есть. [Заметки к выпуску 2.10](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/ReleaseNotes-2.10#L1-L147) [Заметки к выпуску 2.10.8](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/ReleaseNotes-2.10.8#L1-L18) [Теги выпусков OBS](https://github.com/openSUSE/open-build-service/tags)

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 266" width="100%" role="img" aria-label="Ветка 2.10 по годам: коммиты, число адресов авторов и корректирующих выпусков: 2019: 147 коммитов, 17 авторов, 0 выпусков; 2020: 97 коммитов, 16 авторов, 7 выпусков; 2021: 61 коммит, 10 авторов, 3 выпуска; 2022: 112 коммитов, 14 авторов, 8 выпусков; 2023: 31 коммит, 8 авторов, 2 выпуска; 2024: 11 коммитов, 5 авторов, 2 выпуска; 2025: 38 коммитов, 7 авторов, 7 выпусков; 2026: 83 коммита, 11 авторов, 4 выпуска. 2019 год – коммиты после точки ответвления 14.06.2019, 2026 год – до 05.08.2026." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<line x1="74" y1="172" x2="714" y2="172" stroke="var(--line)"/>
<rect x="97.0" y="22" width="34.0" height="150" rx="2" fill="var(--b)"/><text x="114.0" y="16" text-anchor="middle" font-size="13" fill="var(--main)">147</text><text x="114.0" y="190" text-anchor="middle" font-size="13" fill="var(--main)">2019</text><text x="114.0" y="210" text-anchor="middle" font-size="13" fill="var(--dim)">17</text>
<rect x="177.0" y="73" width="34.0" height="99" rx="2" fill="var(--b)"/><text x="194.0" y="67" text-anchor="middle" font-size="13" fill="var(--main)">97</text><text x="194.0" y="190" text-anchor="middle" font-size="13" fill="var(--main)">2020</text><text x="194.0" y="210" text-anchor="middle" font-size="13" fill="var(--dim)">16</text>
<circle cx="177.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="188.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="199.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="210.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="177.5" cy="240" r="4.5" fill="var(--good)"/>
<circle cx="188.5" cy="240" r="4.5" fill="var(--good)"/>
<circle cx="199.5" cy="240" r="4.5" fill="var(--good)"/>
<rect x="257.0" y="110" width="34.0" height="62" rx="2" fill="var(--b)"/><text x="274.0" y="104" text-anchor="middle" font-size="13" fill="var(--main)">61</text><text x="274.0" y="190" text-anchor="middle" font-size="13" fill="var(--main)">2021</text><text x="274.0" y="210" text-anchor="middle" font-size="13" fill="var(--dim)">10</text>
<circle cx="257.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="268.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="279.5" cy="228" r="4.5" fill="var(--good)"/>
<rect x="337.0" y="58" width="34.0" height="114" rx="2" fill="var(--b)"/><text x="354.0" y="52" text-anchor="middle" font-size="13" fill="var(--main)">112</text><text x="354.0" y="190" text-anchor="middle" font-size="13" fill="var(--main)">2022</text><text x="354.0" y="210" text-anchor="middle" font-size="13" fill="var(--dim)">14</text>
<circle cx="337.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="348.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="359.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="370.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="337.5" cy="240" r="4.5" fill="var(--good)"/>
<circle cx="348.5" cy="240" r="4.5" fill="var(--good)"/>
<circle cx="359.5" cy="240" r="4.5" fill="var(--good)"/>
<circle cx="370.5" cy="240" r="4.5" fill="var(--good)"/>
<rect x="417.0" y="140" width="34.0" height="32" rx="2" fill="var(--b)"/><text x="434.0" y="134" text-anchor="middle" font-size="13" fill="var(--main)">31</text><text x="434.0" y="190" text-anchor="middle" font-size="13" fill="var(--main)">2023</text><text x="434.0" y="210" text-anchor="middle" font-size="13" fill="var(--dim)">8</text>
<circle cx="417.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="428.5" cy="228" r="4.5" fill="var(--good)"/>
<rect x="497.0" y="161" width="34.0" height="11" rx="2" fill="var(--b)"/><text x="514.0" y="155" text-anchor="middle" font-size="13" fill="var(--main)">11</text><text x="514.0" y="190" text-anchor="middle" font-size="13" fill="var(--main)">2024</text><text x="514.0" y="210" text-anchor="middle" font-size="13" fill="var(--dim)">5</text>
<circle cx="497.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="508.5" cy="228" r="4.5" fill="var(--good)"/>
<rect x="577.0" y="133" width="34.0" height="39" rx="2" fill="var(--b)"/><text x="594.0" y="127" text-anchor="middle" font-size="13" fill="var(--main)">38</text><text x="594.0" y="190" text-anchor="middle" font-size="13" fill="var(--main)">2025</text><text x="594.0" y="210" text-anchor="middle" font-size="13" fill="var(--dim)">7</text>
<circle cx="577.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="588.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="599.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="610.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="577.5" cy="240" r="4.5" fill="var(--good)"/>
<circle cx="588.5" cy="240" r="4.5" fill="var(--good)"/>
<circle cx="599.5" cy="240" r="4.5" fill="var(--good)"/>
<rect x="657.0" y="87" width="34.0" height="85" rx="2" fill="var(--b)"/><text x="674.0" y="81" text-anchor="middle" font-size="13" fill="var(--main)">83</text><text x="674.0" y="190" text-anchor="middle" font-size="13" fill="var(--main)">2026</text><text x="674.0" y="210" text-anchor="middle" font-size="13" fill="var(--dim)">11</text>
<circle cx="657.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="668.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="679.5" cy="228" r="4.5" fill="var(--good)"/>
<circle cx="690.5" cy="228" r="4.5" fill="var(--good)"/>
<text x="0" y="210" font-size="13" fill="var(--dim)">авторов</text>
<text x="0" y="232" font-size="13" fill="var(--dim)">выпуски</text>
</svg>
<figcaption>Коммиты ветки 2.10 по годам (по дате автора), ряд «авторов» – число адресов, точки – корректирующие выпуски 2.10.N по дате коммита тега.</figcaption>
</figure>

После точки ответвления 14.06.2019 и до коммита выпуска 05.08.2026 в истории выпуска 580 коммитов от 31 адреса авторов, 47 из них сделал бот обновления зависимостей. Активность неровная: 11 коммитов в 2024 году и 112 в 2022 году. Принадлежность к ветке определяется графом Git, а по годам коммиты разнесены по дате автора, поэтому в 2019 год попали и коммиты, написанные до ответвления и перенесённые в ветку позже. В заметках к 2.10.34 перечислены обновления библиотек Ruby с исправлениями уязвимостей. [Коммиты ветки 2.10 до выпуска 2.10.34](https://github.com/openSUSE/open-build-service/compare/f11509d6b2c418c59d72a56f2e082550c24f5888...fa51210541b4710b6d48bd3d44b298aa49726652) [Заметки к выпуску 2.10.34](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/ReleaseNotes-2.10.34#L1-L23) [OBS · Выпуск 2.10.34](https://openbuildservice.org/2026/08/07/tiny-wins/)

Корректирующие выпуски выходят неравномерно, от 2 до 8 в год. Постоянного календаря выпусков по этим данным не видно (вывод автора).

| Год | Коммитов | Адресов авторов | Корректирующих выпусков | Версии |
|---|---|---|---|---|
| 2019 | 147 | 17 | 0 | основной выпуск 2.10 |
| 2020 | 97 | 16 | 7 | 2.10.1 – 2.10.7 |
| 2021 | 61 | 10 | 3 | 2.10.9, 2.10.10, 2.10.11 |
| 2022 | 112 | 14 | 8 | 2.10.12 – 2.10.19 |
| 2023 | 31 | 8 | 2 | 2.10.20, 2.10.21 |
| 2024 | 11 | 5 | 2 | 2.10.22, 2.10.23 |
| 2025 | 38 | 7 | 7 | 2.10.24 – 2.10.30 |
| 2026 | 83 | 11 | 4 | 2.10.31 – 2.10.34 |

### Даты выпусков

В таблице – первый выпуск каждой серии по дате коммита тега. На 14.12.2026 в репозитории 148 тегов с номером версии, самый новый – 2.10.34. Тег 2.10.34 создан 10.08.2026, через 5 дней после коммита, на который он указывает. Для версий 0.9, 0.9.1, 1.0, 1.5, 1.6 и 1.8 в дереве есть файлы заметок о выпуске, а тегов нет. Теги 1.9.90, 1.9.91 и 1.9.92 указывают на коммиты с 25.05.2010 по 07.06.2010, более ранние, чем у тега 2.0.0, и в таблицу не включены. [Теги выпусков OBS](https://github.com/openSUSE/open-build-service/tags) [OBS · тег 2.10.34](https://github.com/openSUSE/open-build-service/releases/tag/2.10.34)

| Серия | Тег первого выпуска | Дата коммита тега |
|---|---|---|
| 1.7 | 1.7.0 | 08.02.2010 |
| 2.0 | 2.0.0 | 10.06.2010 |
| 2.1 | 2.1.0 | 13.10.2010 |
| 2.3 | 2.3.0 | 02.05.2012 |
| 2.4 | 2.4.0 | 30.04.2013 |
| 2.5 | 2.5.0 | 27.03.2014 |
| 2.6 | 2.6.0 | 04.02.2015 |
| 2.7 | 2.7.0 | 03.06.2016 |
| 2.8 | 2.8.0 | 28.03.2017 |
| 2.9 | 2.9.0 | 19.03.2018 |
| 2.10 | 2.10 | 03.07.2019 |

### Как получены цифры

Авторы считаются по уникальному адресу почты. Человек с несколькими адресами учтён несколько раз, боты учтены наравне с людьми. За всю историю выпуска получилось 260 адресов. Это верхняя оценка числа участников. Даты в истории по годам – даты авторов коммитов. Даты тегов – даты фиксации коммита, на который указывает тег; у 2.4.0 она на пять дней позже даты автора. 2026 год неполный: он заканчивается коммитом выпуска 05.08.2026. Модели, контроллеры и фоновые задания Rails – файлы `.rb` в `src/api/app/models`, `src/api/app/controllers` и `src/api/app/jobs` вместе с подкаталогами, миграции – все файлы `src/api/db/migrate`. [Каталог src/api/app в 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app) [Каталог миграций src/api/db/migrate в 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/migrate)

<a id="system"></a>

## Как устроен Open Build Service

OBS автоматизирует сборку и распространение пакетов, целых репозиториев и образов для заданных дистрибутивов и процессорных архитектур. Входом служат исходники, описание сборки и правила проекта. Результаты включают двоичные файлы, метаданные, журналы и состояние сборки. **Порядок работ определяется зависимостями пакетов.** Поступление одной правки может привести к нескольким пересборкам. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) [OBS User Guide · Concepts](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-concepts) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Сравнение входов сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L226-L284)

### Службы OBS и движение данных

Оригинальный OBS. Исполнитель внизу слева возвращает файлы серверу репозиториев. При необходимости сервер передаёт их на подпись. Публикацию запускает планировщик.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/system.mmd)

```mermaid
flowchart LR
  users["Разработчик<br/>osc и Web UI"]
  api["Rails API<br/>Права и операции"]
  sql["База данных<br/>Участники и статусы"]
  src["bs_srcserver<br/>Версии и маршруты"]
  service["bs_service<br/>Подготовка исходников"]
  repo["bs_repserver<br/>Секция репозиториев"]
  sched["bs_sched<br/>Граф зависимостей"]
  dispatcher["bs_dispatch<br/>Назначение работ"]
  worker["bs_worker<br/>Исполнение build"]
  publish["bs_publish<br/>Репозиторий выдачи"]
  client["Клиент обновлений<br/>Метаданные и файлы"]
  signer["Подпись пакетов<br/>bs_signer"]
  users -->|"команда"| api
  api -->|"модели"| sql
  api -->|"HTTP"| src
  src -.->|"сервис"| service
  src -->|"запрос"| repo
  repo -->|"события"| sched
  sched -->|"очередь"| dispatcher
  dispatcher -->|"PUT"| worker
  sched -->|"publish"| publish
  publish -->|"выдача"| client
  worker -->|"/putjob"| repo
  repo -.->|"подпись"| signer
  click api "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51"
  click sql "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13"
  click src "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32"
  click service "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L96-L163"
  click repo "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158"
  click sched "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L884"
  click dispatcher "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359"
  click worker "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132"
  click publish "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326"
  click client "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498"
  click signer "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414"
```

| Элемент | Назначение и основание |
|---|---|
| Разработчик · osc и Web UI | Клиент читает проект, передаёт изменения или создаёт запрос на их приёмку. Все пользовательские операции должны учитывать его полномочия. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) |
| Rails API · Права и операции | Контроллеры и модели обрабатывают действия, проверяют права и обращаются к backend. [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [Команды пакета и полномочия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L143-L231) |
| База данных · Участники и статусы | Хранит ролевую модель и объекты приложения, включая запросы и проверки. Большие файлы пакетов находятся в backend. [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) |
| bs_srcserver · Версии и маршруты | Общие исходники и конфигурации. Часть запросов относится к сборочным данным и передаётся в выбранную секцию. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) |
| bs_service · Подготовка исходников | При необходимости задание передаётся службе обработки через bs_servicedispatch. Результат меняет фактический состав дерева. [Передача задания сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L96-L163) [Обработка исходников в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) |
| bs_repserver · Секция репозиториев | Сервер получает и выдаёт данные сборки, принимает результаты. В секции с ним работают планировщики по архитектурам. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) |
| bs_sched · Граф зависимостей | Обрабатывает события, определяет готовность, создаёт задания и учитывает завершённые результаты. [Чтение событий каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L884) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) |
| bs_dispatch · Назначение работ | Рассматривает очередь, возможности исполнителей и ограничения. Отправляет XML выбранному узлу. [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) |
| bs_worker · Исполнение build | Получает исходники и зависимости, запускает сборку и передаёт результат серверу репозиториев. Подробный обмен показан на схеме 06 «Работа планировщика и исполнителя». [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [Получение двоичных зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1387-L1416) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) |
| bs_publish · Репозиторий выдачи | По событию готовит выдачу подходящих файлов и метаданных. Публичность определяется также установленными границами доступа. [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) |
| Клиент обновлений · Метаданные и файлы | Получает результат через сервер выдачи или зеркало. До публикации отдельные результаты могут быть доступны авторизованным клиентам API. [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) |
| Подпись пакетов · bs_signer | При необходимости работает по событию сервера репозиториев до учёта пакета. Вторая цепочка подписывает метаданные отдельно. [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [Результат подписи и событие](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L579-L594) |

### Один запрос проходит через разные службы

Представим, что разработчик меняет оформление экрана входа. Он отправляет новый файл и правку `.spec` через клиент `osc`. Сначала Rails проверяет его полномочия. Сервер исходников фиксирует версию. Планировщик решает, нужно ли пересобирать пакет, и выясняет, что потребуется для сборки. Диспетчер находит свободный рабочий узел. Исполнитель получает входные файлы и возвращает результат. После учёта изменений следующая сборка может включить новый пакет в образ KIWI. [Команды пакета и полномочия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L143-L231) [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130)

| Граница | Ответственность | Главный вопрос при расследовании |
|---|---|---|
| Web UI, API и клиент | Доступ, полномочия, описание проекта, запросы на изменение | Кто и что разрешил изменить |
| Сервер исходников | Исходное дерево, ревизии, преобразования, выдача конфигурации | Что реально получил сборщик |
| Сервер репозиториев и планировщики | Состояние по архитектурам, двоичные зависимости, постановка и учёт работ | Какие пакеты повлияли на результат |
| Рабочий узел | Подготовка среды и исполнение рецепта внешним инструментом `build` | Какие входы использовались и что вернул исполнитель |
| Подпись и публикация | Подписание выбранных объектов, построение метаданных и выдача | Какие байты стали доступны и кому |

### Где заканчивается сам OBS

Оригинальный проект содержит веб-приложение и API на Ruby on Rails в `src/api`, серверную часть на Perl в `src/backend`, схемы данных, средства развёртывания и тесты. Подкаталог `src/backend/build` связан с отдельным репозиторием сборочного инструмента. Установленный пакет `build` следует учитывать самостоятельно. Совпадение версии OBS не доказывает совпадение всех внешних инструментов. [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132)

`osc` работает как клиент. RPM, компиляторы и KIWI выполняют работу в сборочной среде. Служба хранения ключей, сервер раздачи и зеркала зависят от установки. Возможные внешние компоненты включают Jenkins или GitLab CI/CD для координации работ и инструменты SAST и SCA для анализа. Выбор этих программ не задан архитектурой OBS. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin) [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163)

### Как читать схемы

Каждая стрелка показывает указанную связь, например вызов, зависимость или переход состояния. Операции на одном пути схемы могут выполняться в разных транзакциях. Фоновая работа продолжается после HTTP-ответа. Выберите узел, чтобы увидеть его роль и данные. Если указан источник, откроется ссылка на код, руководство или стандарт. Чтобы рассмотреть схему подробнее, нажмите «Крупный план». В версии Markdown рядом с каждой схемой есть таблица связей или пояснения к узлам.

Архитектура описана на уровне служб, хранилищ, внешних контрактов и путей принятия решений. [Каталог](#catalog) содержит все файлы `bs_*` верхнего уровня backend в этом теге, обработчики типов сборки и основные узлы Rails. Удобнее искать точку изменения по обязанности модуля, чем по языку реализации.

<a id="model"></a>

## Проект задаёт правила, пакет хранит рецепт

Рабочая координата сборки состоит из проекта, репозитория, архитектуры и пакета. Для воспроизведения к ней потребуются ревизия исходников, действующая конфигурация и точный набор зависимостей. Одно и то же имя пакета в двух проектах может описывать разные рецепты. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32)

### Что связывает проект

Оригинальный OBS. Это связи предметной модели. Одна строка в таблице состава поставки может относиться к нескольким объектам.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/model.mmd)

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

| Элемент | Назначение и основание |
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

<a id="api"></a>

## Где принимают команды и хранят состояние

При работе через штатный API первым запрос получает приложение Rails. В нём сосредоточены учётные записи, роли, согласования и операции с проектами. Веб-интерфейс использует модели этого приложения. Для обращений к серверной части у Rails есть HTTP-клиент. В базовой схеме точкой входа в backend служит `bs_srcserver`. Он обслуживает исходники сам и перенаправляет запросы о сборке соответствующему серверу репозиториев. [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76)

### Состояние и фоновые процессы

Оригинальный OBS. SQL, операции с исходниками и сборочные каталоги требуют согласования. Связи на схеме не образуют одну транзакцию.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/api.mmd)

```mermaid
flowchart LR
  user["osc или Web UI<br/>Запрос операции"]
  rails["Rails<br/>Контроллер и политика"]
  db["SQL<br/>Модели и события"]
  files["Исходные файлы<br/>sources и trees"]
  src["Сервер исходников<br/>HTTP и XML"]
  clock["Clockwork<br/>Получение событий"]
  jobs["Состояние секции<br/>jobs, events, build"]
  rep["Сервер репозитория<br/>Состояние результатов"]
  bg["Delayed Job<br/>Фоновые работы Rails"]
  user -->|"HTTPS"| rails
  rails -->|"запись"| db
  rails -->|"HTTP"| src
  src -->|"ревизии"| files
  src -->|"прокси"| rep
  rep -->|"состояние"| jobs
  clock -->|"опрос"| src
  clock -->|"события"| db
  clock -->|"задачи"| bg
  click rails "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51"
  click db "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55"
  click files "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L31-L43"
  click src "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45"
  click clock "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38"
  click jobs "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318"
  click rep "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158"
  click bg "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23"
```

| Элемент | Назначение и основание |
|---|---|
| osc или Web UI · Запрос операции | Работает с понятиями проекта, пакета, исходной ревизии и запроса на изменение. [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) |
| Rails · Контроллер и политика | Проверяет право выполнить команду, валидирует параметры и при необходимости обращается к backend. [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) |
| SQL · Модели и события | Хранит сведения приложения, которые нельзя восстановить из одного каталога RPM. [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) |
| Исходные файлы · sources и trees | Сервер исходников поддерживает деревья и конфигурации. Размещение зависит от настроек backend. [Расположение исходников и деревьев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L31-L43) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) |
| Сервер исходников · HTTP и XML | Принимает внутренние обращения приложения. Запросы к данным сборки могут уйти дальше на сервер репозиториев. [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) [Пересылка запросов о сборке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L4383-L4415) |
| Clockwork · Получение событий | Периодически получает уведомления backend. Позиция чтения сохраняется. Повторы и запоздалые события учитывает интегратор. [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) |
| Состояние секции · jobs, events, build | Общее рабочее пространство процессов. У заданий есть файлы состояния и события, привязанные к архитектуре. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) |
| Сервер репозитория · Состояние результатов | Ведёт работу с двоичными данными и состояниями. Не следует открывать его внутренний интерфейс пользователям. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) |
| Delayed Job · Фоновые работы Rails | Отправка уведомлений, приёмка staging и другие задачи имеют отдельный жизненный цикл. Принятая в очередь работа ещё может завершиться ошибкой. [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) |

### Четыре канала связи

| Канал | Что по нему проходит | Какие ошибки нужно различать |
|---|---|---|
| Пользователь или `osc` и Rails | HTTPS, API с XML, содержимое файлов, Web UI | Аутентификация, авторизация, ошибка параметров, неизвестный объект |
| Rails и backend | Внутренние HTTP-запросы к серверу исходников, маршрутизация к секциям | Метаданные есть в SQL, но недоступен backend или не найдена соответствующая ревизия |
| Планировщик, диспетчер и исполнитель | Файловые задания и события внутри секции. Обмен по HTTP, XML и архивами cpio между службами | Ожидание зависимостей, отсутствие исполнителя, устаревший результат |
| Backend и потребители событий | Уведомления, опрос с сохранением позиции, фоновые задания Rails | Дублирование, задержка или потеря сообщения, требующая сверки с текущим состоянием |

Внутренние вызовы worker и repserver не следует выставлять как пользовательский API. Они предполагают доверие между компонентами установки. Доступ извне должен проходить через контролируемую границу. [Адреса серверов и доступ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L34-L66) [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) [Отправка результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3981) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Где искать данные

| Хранилище | Рабочие данные | Последствие потери |
|---|---|---|
| SQL Rails | Пользователи, роли, проекты и пакеты в модели приложения, запросы, рецензии, отчёты, фоновые задачи | Не восстановить полномочия и историю только из готовых RPM |
| `projects`, `sources` и сопутствующие индексы | Конфигурации и версии исходников в backend | Становится трудно восстановить дерево, по которому шла сборка |
| `jobs`, `events`, `workers` | Обмен работами по архитектурам, события и состояния исполнителей | Нужна сверка незавершённых работ с планировщиком |
| `build/P/R/A` | Результаты пакетов, служебные данные, журнал, `:full` и `:repo` | Внешний каталог раздачи не содержит всего, что понадобится для пересборки |
| `repos` и зеркала | Сформированные деревья для потребителей | Нужно проверить фактическую доступность старого и нового набора |
| Ключи и политика подписи | Отдельная цепочка доверия к подписям | Восстановление файлов не возвращает доверие к ним |

Имена каталогов даны относительно корня данных backend. Типовой пример корня данных приведён в руководстве администратора, `/srv/obs`. Состав и размещение зависят от конфигурации. В модели Rails и в метаданных backend есть общие сведения о проектах и пакетах. При восстановлении нужно сверять обе стороны. [OBS Admin Guide · Filesystem](https://openbuildservice.org/help/manuals/obs-admin-guide/obs-cha-overview-filesystem) [Профиль SQL в примере Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/database.yml.example#L9-L13) [Расположение исходников и деревьев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L31-L43) [Чтение и запись проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L15-L45) [Пакет, изменения и синхронизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L24-L73) [Хранение файлов исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326)

### Асинхронность и интеграции

`Clockwork` регистрирует периодические работы, а очередь `Delayed::Job` исполняет фоновые задачи Rails. В частности, `UpdateNotificationEvents` получает очередную порцию уведомлений, создаёт события приложения и запоминает позицию `lastnotification_nr`. Это отдельная механика от служебных событий планировщика на диске. Поиск и кэш ускоряют доступ к представлениям. В расписании есть обновление кэша статусов и переиндексация Sphinx. [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin)

Внешний обработчик может использовать механизм уведомлений или опрос API. Токены для запуска пересборки, обработки исходников и выпуска представляют иной класс полномочий. **Уведомление говорит, что стоит перечитать объект.** Решение следует принимать по повторно полученной ревизии и проверенным файлам. Повтор события с теми же данными не должен порождать вторую публикацию. [Интерфейс уведомлений](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Notify.pm#L33-L46) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66) [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

<a id="sources"></a>

## От коммита до файлов на сборочном узле

У Git и OBS разные истории. Коммит фиксирует дерево разработчика, а сервер исходников OBS ведёт версии пакета. Для связи нужно сохранить идентификаторы обеих сторон и опись файлов. Префикс коммита в названии проекта помогает найти проект, но не гарантирует неизменность его содержимого. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Изменение пакета и запуск сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L680-L740) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356)

### Как меняется исходное дерево

Оригинальный OBS. Один из возможных путей. Переход к заданию показан сокращённо. Сначала результат сервиса возвращается на сервер исходников, затем планировщик оценивает обновлённое дерево.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/sources.mmd)

```mermaid
flowchart LR
  input["Рецепт и архив<br/>Файлы пакета"]
  commit["Фиксация<br/>Сервер исходников"]
  rev["Дерево версии<br/>Файлы и srcmd5"]
  link["Раскрытие _link<br/>Основа и патч"]
  service["Режим _service<br/>Сервис или команда"]
  output["Подготовка<br/>bs_service"]
  job["Описание задания<br/>Исходная версия"]
  worker["Рабочий узел<br/>Проверка verifymd5"]
  prep["Подготовленный код<br/>Распаковка и патчи"]
  input -->|"фиксация"| commit
  commit -->|"запись"| rev
  rev -.->|"если задано"| link
  link -.->|"подготовка"| service
  service -.->|"сервер"| output
  output -->|"через ревизию"| job
  job -->|"назначение"| worker
  worker -->|"рецепт"| prep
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
| Рецепт и архив · Файлы пакета | Имена, контрольные суммы и содержание изменений принимаются через штатный API. [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) |
| Фиксация · Сервер исходников | Запись изменений связывает ревизию со списком файлов. Сведения о Git ведутся отдельно. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) |
| Дерево версии · Файлы и srcmd5 | Идентификатор помогает серверу выбрать конкретную версию. Для доказательств релиза дополнительно считают SHA-256 по фактическим входам. [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) |
| Раскрытие _link · Основа и патч | Ссылка может добавлять и изменять файлы относительно другого пакета. Нужно учитывать ревизию цели ссылки. [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) |
| Режим _service · Сервис или команда | Момент исполнения зависит от выбранного режима. Любые внешние входы подлежат фиксации. [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services) |
| Подготовка · bs_service | В серверном варианте после выполнения преобразований сервер исходников учитывает результат через addrev_service. Сам сервис не назначает сборочное задание. [Обработка исходников в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) [Возврат сервиса и фиксация результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L99-L155) |
| Описание задания · Исходная версия | Сведения о выбранном варианте и зависимостях используются при выдаче задания исполнителю. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) |
| Рабочий узел · Проверка verifymd5 | Узел сверяет отсортированный список файлов с данными задания. Это проверка согласованности, не цифровая подпись. [Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037) |
| Подготовленный код · Распаковка и патчи | Анализатору может понадобиться дерево после распаковки, генерации или применения изменений в рецепте. [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |

### Что фактически происходит

1. Передача. Клиент через Rails отправляет файлы или список файлов на фиксацию. API определяет пользователя и проверяет право операции. Для согласованных изменений возможен маршрут через запрос на принятие исходников. [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Права на исходные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L318-L367) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323)
2. Версия. `bs_srcserver` и библиотека `BSSrcrep` сохраняют файлы с контрольными суммами и описание дерева. Повторно используемые файлы могут разделять хранилище. Старые исходные данные могут обрабатываться `bs_deltastore`. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Хранение файлов исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) [Сжатие исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_deltastore#L49-L77)
3. Раскрытие. `_link` связывает пакет с другим пакетом. При раскрытии используются базовая версия и изменения. Если ссылка не закреплена, новая версия базы может изменить результат. [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241)
4. Сервисы. Когда режим требует серверного запуска, `bs_servicedispatch` передаёт задание службе `bs_service`. Она получает архив cpio, подготавливает рабочий каталог и исполняет заданные преобразования. В серверном варианте результат возвращается к серверу исходников. Метод `addrev_service` либо фиксирует новую версию пакета в старом режиме, либо связывает результат с версией через отдельные метаданные сервиса. При ошибке сохраняется сообщение об отказе. Существуют также режимы ручного, локального и сборочного выполнения. Не каждый сервис завершает работу до создания задания. [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) [Передача задания сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L96-L163) [Обработка исходников в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174) [Возврат сервиса и фиксация результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L99-L155) [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services)
5. Планирование. При изменении проекта или пакета планировщик получает событие, перечитывает данные и рассматривает затронутые цели. Один исходный пакет может дать несколько вариантов `_multibuild`. [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) [Варианты одного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Multibuild.pm#L81-L123)
6. Получение. В `getsources` рабочий узел запрашивает версию по `srcmd5`, строит отсортированный список контрольных сумм и имён и сравнивает его MD5 с `verifymd5` из задания. При расхождении обработка прерывается. Для KIWI есть и дополнительные исходные зависимости. [Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037)

### Два разных объекта SAST

**До приёмки** проверяются изменение и полное дерево, на которое оно претендует. **Перед доверенной сборкой** сохраняется контрольная опись фактических исходников с учётом `_link`, сервисов, патчей и генерации. Для изменений во время `%prep` или компиляции нужен дополнительный анализ подготовленного дерева в изолированной среде. Заранее полученный отчёт по Git не распространяется автоматически на появившиеся файлы.

Например, поправили только версию архива в `.spec`. Проверка текста рецепта может пройти успешно. Пока не установлен хеш нового архива, не применены патчи и не проверено подготовленное дерево, для кода из этого архива нет достаточного заключения. Для каждого этапа следует сохранить вход, инструмент, настройки и долю реально проверенных файлов. [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

### Откуда ещё могут прийти данные

| Механизм | Что выходит за границы одного пакета | Как проверить локальность |
|---|---|---|
| Путь `path` и удалённый проект | Правила и двоичные зависимости из другого источника | Раскрыть все пути до конца, включая косвенные ссылки |
| Download on Demand | Недостающий объект может быть получен по запросу | Сверить настройки и наличие файлов в локальном хранилище до запуска |
| `_service` | Загрузка исходников или выполнение преобразования | Зафиксировать режим, версию сервиса и все входы, проверить отсутствие внешних обращений |
| `_aggregate` | В цель попадает уже собранный файл | Потребовать происхождение и хеш файла даже при отсутствии локальной компиляции |
| Рецепт и генераторы | Дополнительные языковые зависимости и код, полученный в процессе работы | Изолировать сеть, предоставить локальные входы и записать попытки выхода за пределы стенда |

Код этих механизмов присутствует в исходной версии OBS. Наличие модуля в поставке ещё не говорит, что он активен в данном проекте. [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Удалённые проекты и конфигурация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L139-L196) [Проверка данных внешнего источника](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L103-L138) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [OBS User Guide · Source services](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-source-services)

<a id="build"></a>

## Кто решает, что и где собирать

Планировщик отвечает на вопрос «можно ли уже начать эту сборку». Диспетчер выясняет, где есть подходящая свободная машина. Рабочий узел исполняет рецепт. Это объясняет, почему добавление исполнителей не помогает при неразрешимой зависимости. [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132)

### Работа планировщика и исполнителя

Оригинальный OBS. Две точки входа. Планировщик создаёт обычное задание. При переносе готового результата независимая последовательность начинается с copybuild и завершается учётом копии в целевом проекте.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/build.mmd)

```mermaid
flowchart TB
  sched["bs_sched<br/>Планирование"]
  queue["jobs / arch<br/>Задание XML"]
  dispatch["bs_dispatch<br/>Подбор исполнителя"]
  worker["bs_worker<br/>Сборка пакета"]
  source["bs_srcserver<br/>Ревизия пакета"]
  rep["bs_repserver<br/>Приём результата"]
  sign["bs_signer<br/>Подпись пакетов"]
  result["bs_sched<br/>Учёт результата"]
  stage[":repo<br/>Набор к публикации"]
  publish["bs_publish<br/>Публикация RPM"]
  copy["bs_repserver<br/>Копия при выпуске"]
  tool["Программа sign<br/>Внешняя команда"]
  upload["bs_sched<br/>Учёт копии"]
  sched -->|"запись"| queue
  queue -->|"задание"| dispatch
  dispatch -->|"PUT /build"| worker
  worker -->|"/getsources"| source
  worker -->|"зависимости и /putjob"| rep
  rep -->|"нужна подпись"| sign
  rep -.->|"без подписи"| result
  sign -.->|"built"| result
  result -->|"отбор publish"| stage
  stage -->|"при изменении"| publish
  copy -->|"если нужна переподпись"| sign
  sign -->|"RPM"| tool
  publish -->|"если включено, repomd.xml"| tool
  copy -.->|"без подписи"| upload
  sign -.->|"uploadbuild"| upload
  click sched "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410"
  click queue "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L301-L318"
  click dispatch "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1321-L1355"
  click worker "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1030"
  click source "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2352-L2372"
  click rep "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158"
  click sign "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L478"
  click result "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L122"
  click stage "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L195"
  click publish "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2917"
  click copy "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236"
  click tool "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163"
  click upload "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L108-L125"
```

| Элемент | Назначение и основание |
|---|---|
| bs_sched · Планирование | Планировщик ведёт раздельные очереди по архитектурам. Когда зависимости доступны, он пишет причину сборки, buildinfo и состояние scheduled. [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [bs_sched · 864–880](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L880) |
| jobs / arch · Задание XML | Описание задания пишется в jobs/<arch>. Когда передана причина запуска, состояние и причина сохраняются в каталоге пакета. [BuildJob.pm · 301–318](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L301-L318) |
| bs_dispatch · Подбор исполнителя | Диспетчер учитывает ограничения и посылает описание работы. Содержимое исходников рабочий узел получает отдельно. [bs_dispatch · 1321–1355](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1321-L1355) [bs_dispatch · 292–302](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L292-L302) |
| bs_worker · Сборка пакета | Рабочий узел получает исходники и двоичные зависимости. После запуска build он передаёт результат на сервер репозитория. [bs_worker · 998–1030](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1030) [bs_worker · 1396–1416](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1396-L1416) [bs_worker · 3962–3978](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3978) |
| bs_srcserver · Ревизия пакета | Сервер исходников отдаёт файлы по srcmd5. Рабочий узел сравнивает MD5 отсортированного списка файлов с verifymd5 из buildinfo. Несовпадение прерывает обработку. [bs_srcserver · 2352–2372](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2352-L2372) [bs_worker · 1001–1029](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1001-L1029) |
| bs_repserver · Приём результата | Проверяет состояние и jobid, при наличии с обеих сторон сравнивает workerid. Сверка адреса узла зависит от настройки. Сервер выбирает ветвь подписи по конфигурации и набору файлов. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [bs_repserver · 433–457](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L433-L457) |
| bs_signer · Подпись пакетов | В успешной ветви обработки пакетов записывает finished и передаёт событие архитектуре. У копирования свой тип события uploadbuild. Состояние finished говорит о завершении обработки, а исход сборки проверяется отдельно. [bs_signer · 468–478](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L478) [События built и uploadbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L568-L594) [bs_signer · 608–611](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L608-L611) |
| bs_sched · Учёт результата | Это следующий цикл того же планировщика. После проверки finished он учитывает исход задания. Ошибка и неизменившийся результат имеют отдельные ветви. Для новых пакетов учитывается useforbuild. [EventHandler.pm · 94–122](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L122) [BuildJob.pm · 484–521](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L521) |
| :repo · Набор к публикации | После отбора по правилам публикации планировщик готовит набор данной архитектуры. При его изменении посылает событие публикатору. [PublishRepo.pm · 176–195](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L195) [PublishRepo.pm · 314–325](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L314-L325) [Checker.pm · 1105–1148](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1105-L1148) |
| bs_publish · Публикация RPM | Публикатор читает подготовленные наборы архитектур и при включённой подписи вызывает программу sign для repomd.xml. [bs_publish · 2878–2917](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2917) [bs_publish · 1739–1778](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1739-L1778) [bs_publish · 713–734](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L713-L734) |
| bs_repserver · Копия при выпуске | Команда copybuild создаёт событие uploadbuild. При включённой подписи, запросе resign и необходимости подписать файлы событие идёт службе подписи. Иначе его сразу получает планировщик архитектуры. [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) [bs_repserver · 2472–2487](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2472-L2487) [Условная подпись копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2566-L2583) |
| Программа sign · Внешняя команда | Путь к программе задаёт BSConfig. В шаблоне настройка закомментирована. Показаны обе ветви обработки пакетов. Подписание метаданных выполняется отдельно, когда оно настроено. [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163) [bs_publish · 728–734](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L728-L734) [bs_signer · 468–478](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L478) |
| bs_sched · Учёт копии | Обработчик uploadbuild вызывает Upload::jobfinished. Это иная ветвь планировщика, чем обработка built. Здесь показана граница приёма копии. Дальше состав целевого репозитория рассчитывается отдельно. [EventHandler.pm · 108–125](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L108-L125) [Upload.pm · 37–64](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L64) |

### 1. Как возникает задание

`bs_sched` обслуживает заданную архитектуру в своей секции репозиториев. При обработке событий он обновляет сведения о проектах и сравнивает входы пакетов. Для обычного пакета `BSSched::BuildJob::Package` разрешает зависимости и работает с метаданными предыдущей сборки. Изменение исходников, конфигурации или набора входов может потребовать пересборки. При неизменных условиях часть работы можно пропустить. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [Чтение событий каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L864-L884) [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Сравнение входов сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L226-L284)

Например, в `app.spec` есть `BuildRequires: libdemo-devel`. Если ни один допустимый репозиторий не даёт подходящего поставщика, планировщик фиксирует проблему разрешения. Если поставщик известен, но подходящая сборка зависит от его ещё незавершённой работы, приложение может ждать. И только готовое задание участвует в подборе исполнителя.

Для работы формируются XML `buildinfo` с исходной версией, целями, зависимостями и путями, а также причина назначения. В секции используются каталоги `jobs/<arch>`, `events/<arch>` и данные рабочих узлов. Файловые сигналы связывают процессы на одном хранилище. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [OBS Admin Guide · Filesystem](https://openbuildservice.org/help/manuals/obs-admin-guide/obs-cha-overview-filesystem) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410)

### 2. Как выбирается исполнитель

`bs_repserver` принимает сообщения о доступности рабочих узлов. `bs_dispatch` рассматривает очереди, подходящие архитектуры и ограничения задания, в том числе `_constraints`. Подходящий узел получает `PUT /build` с описанием работы. `bs_warden` проверяет доступность и состояние исполнителей. Состояние очереди и состояние самого рабочего узла следует диагностировать раздельно. [Регистрация и состояние worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1626-L1673) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Отправка задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L284-L302) [Проверка состояния исполнителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_warden#L110-L182)

### 3. Что делает рабочий узел

| Этап | Контракт | Что сохранить для повторной проверки |
|---|---|---|
| Источники | `/getsources` и сверка списка входных файлов | Ревизия, `srcmd5`, `verifymd5`, внешняя опись SHA-256 |
| Зависимости | Получение фактических бинарных пакетов через серверы репозиториев, в том числе `/getbinaries` | Поставщик, версия с архитектурой, хеш каждого файла |
| Исполнение | Подготовка среды и запуск инструмента `build` с параметрами задания | Версия инструмента, тип изоляции, ограничения, журнал и набор тестов |
| Возврат | `POST /putjob` с данными результата в cpio | Идентификатор задания, исполнитель, статус, журнал, хеши результатов |

[Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037) [Получение двоичных зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1387-L1416) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132) [Отправка результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3962-L3981)

В `bs_worker` есть настраиваемые проверки узла до и после сборки. Их можно использовать для контроля исправности и условий работы исполнителя. Хранить там полномочие на выпуск рискованно, потому что на этом же уровне обрабатываются присланные рецепты. Можно предусмотреть изоляцию сборок в виртуальных машинах. Допустимый режим исполнения и границы сети утверждают отдельно. [Проверка узла до сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3513-L3523) [Проверка узла после сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3841-L3854) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### 4. Что принимает сервер

`bs_repserver::putjob` проверяет, что задание существует, находится в состоянии `building` и соответствует `jobid`. Он также сравнивает идентификаторы рабочих узлов, когда оба переданы, а проверку адреса отправителя включает отдельный параметр. На этом участке производится сверка MD5 XML задания. Несогласованный ответ нельзя считать новым успешным результатом. [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158)

Если включена подпись и для неё есть подходящие файлы, работа переходит в `signing`. В остальных подходящих случаях она может перейти прямо к завершению. Планировщик затем обрабатывает событие и исход работы. Для `built`, `uploadbuild` и `import` предусмотрены разные обработчики. Статус `finished` относится к завершению обработки задания. Принимать успешность пакета следует по отдельному результату. [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [События built и uploadbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L568-L594) [Обработка события built](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L127) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525)

### 5. Почему сборка образа отличается от сборки пакета

Для образа KIWI планировщик читает описание и получает набор зависимостей образа. Рабочий узел выполняет соответствующий тип сборки. В набор входят уже созданные RPM. Кроме того, в образ могут добавиться файлы оформления и конфигурации, загрузчик, initrd, скрипты установки. Для контроля состава нужны и сведения о пакетах, и сверка конечной файловой системы. Проверка одного `.spec` не отвечает на вопрос, что загрузится с ISO. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Задание сборки образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L288-L310) [Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037)

<a id="delivery"></a>

## Как пакет попадает к потребителю

После сборки расходятся два пути. Один готовит зависимости для будущих заданий. Другой готовит дерево файлов для выдачи клиентам. У каждого собственный отбор. Это центральное различие для защиты цепочки поставки. [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326)

### Два назначения готового пакета

Оригинальный OBS. Клиент сборки и клиент обновления используют разные наборы. Стрелки показывают, откуда может прийти один и тот же файл.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/delivery.mmd)

```mermaid
flowchart LR
  pkg["Результат сборки<br/>Пакет учтён"]
  full["Набор :full<br/>Вход для сборок"]
  next["Следующая сборка<br/>Пакет или образ"]
  repo["Набор :repo<br/>Файлы для выдачи"]
  publisher["bs_publish<br/>Сведение архитектур"]
  mirror["Репозиторий<br/>Сервер или зеркало"]
  direct["Прямое чтение<br/>API результата"]
  client["Получатель<br/>Загрузка файла"]
  pkg -->|"useforbuild"| full
  full -->|"зависимость"| next
  pkg -->|"publish"| repo
  repo -->|"событие"| publisher
  publisher -->|"выдача"| mirror
  mirror -->|"загрузка"| client
  pkg -.->|"GET /build"| direct
  direct -.->|"иное право"| client
  click pkg "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525"
  click full "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199"
  click next "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168"
  click repo "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149"
  click publisher "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786"
  click mirror "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498"
  click direct "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40"
```

| Элемент | Назначение и основание |
|---|---|
| Результат сборки · Пакет учтён | Хранятся результат, статус и файлы конкретного пакета. В обычной ветви предварительная обработка подписи уже завершена либо не требовалась. [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) |
| Набор :full · Вход для сборок | Текущая цель использует внутренний набор зависимостей согласно настройкам. Учитывается useforbuild. [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) |
| Следующая сборка · Пакет или образ | Библиотека может повлиять на другие результаты даже без открытия внешней раздачи. [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) |
| Набор :repo · Файлы для выдачи | Планировщик учитывает флаги, блокировки и возможное сохранение ранее выпущенных файлов. [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) |
| bs_publish · Сведение архитектур | Формируются данные внешнего репозитория. Подпись метаданных RPM имеет собственную ветвь. [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) [Параметры создания метаданных RPM](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L586-L655) |
| Репозиторий · Сервер или зеркало | После синхронизации на зеркале могут появиться новые версии. Время их появления зависит от настройки распространения. [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) |
| Прямое чтение · API результата | Авторизованный пользователь может получать файл через другой интерфейс. У него могут быть иные права, чем у клиента зеркала. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) |
| Получатель · Загрузка файла | Получатель может загрузить файлы репозитория или, при наличии прав, результат сборки через API. Проверка по утверждённой описи описана в проекте выпуска. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |

### Три места, где может лежать один RPM

| Где | Для кого | Какой вопрос задать |
|---|---|---|
| Результат в `build/P/R/A/K` | Разработчик или инженер с доступом к API | Кто может получить файл, даже когда публикация выключена |
| `:full` в сборочной цели | Другие сборки, выбирающие зависимости | Разрешено ли доверенному проекту использовать этот пакет как вход |
| `:repo` и далее `repos` | Публикатор, сервер раздачи, зеркала и клиенты | Что попало в итоговый набор, кто видит старую и новую версию |

`:full` и `:repo` имеют разное назначение. При конфигурации `useforbuild` и `publish` с разными значениями наличие файла в одном месте не влечёт его наличия в другом. Проверка только веб-каталога не обнаружит влияние недоверенной библиотеки на следующие сборки. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326)

### Подпись пакета и подпись репозитория

Первый путь обслуживает `bs_signer` для файлов, отобранных сервером репозиториев при включённой подписи. Инструмент `sign` настраивается отдельно. Второй путь относится к метаданным RPM-MD. `bs_publish` может непосредственно вызвать программу подписи для `repodata/repomd.xml`. Такая схема объясняет, почему проверять нужно несколько объектов. [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [Вызов инструмента подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L373-L407) [События built и uploadbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L568-L594) [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163) [Параметры создания метаданных RPM](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L586-L655) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751)

Подпись контрольной суммы ISO удостоверяет подписанное сообщение относительно принятого ключа. Чтобы связать её с загрузкой, нужно вычислить хеш скачанного файла и сопоставить с сообщением. Результат ничего не говорит о полноте SCA или о безопасности исходного кода. Аналогично, сторонний файл SBOM нужно явно включать в подписанное описание поставки. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

### Как работает публикатор

1. Планировщик вычисляет эффективные флаги, учитывает блокировки и подготовленный состав. Для отключённого пакета в набор могут попасть ранее сохранённые результаты. Изменение `publish` само по себе не отзывает уже выданные файлы. [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204)
2. При необходимости записывает событие `publish`. `bs_publish` собирает сведения архитектур, строит внешнее представление и метаданные. Конкретный формат и способы синхронизации определяются установкой. [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498)
3. При чтении состояния `bs_repserver` учитывает признак окончания работы планировщика, очередь публикации, признак выполнения и маркер отключения. Поэтому возможны `finished`, `publishing`, `unpublished` и `published`. Это вычисленное состояние. Для доказательства доступности нужен запрос к фактической точке раздачи с проверкой хеша. [Как определяется состояние публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825)

### Где меняются байты

Обычное принятие `submit` копирует исходники. В целевом проекте может начаться другая сборка. Операция `release` в рассматриваемом пути может перенести и источники, и готовые файлы. При запросе копии Rails указывает `resign`. Репозиторный сервер учитывает настройку подписи, параметр переподписи и необходимость подписать отобранные файлы. Копии проходят обработку события `uploadbuild`. [Принятие submit и копирование исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89) [Выпуск пакета в указанную цель](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L997-L1045) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) [Условная подпись копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2566-L2583) [Приём готовой копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L65)

**Контроль.** Если файл изменился при пересборке или подписи, у него новый SHA-256. В безопасном пилоте окончательную подпись делают в закрытой зоне до окончательного анализа. Любое дальнейшее изменение запускает повторную проверку затронутых материалов. Публиковать нужно тот состав, который вошёл в итоговое решение.

<a id="status"></a>

## Что штатно умеют проверки OBS

У OBS есть механизм рассмотрения изменений и отдельный API отчётов. Для автоматической приёмки набора запросов можно использовать staging. Это специально организованный проект, где изменения рассматриваются совместно. Произвольный проект с названием `Staging` сам по себе такого поведения не приобретает. [OBS User Guide · Requests and reviews](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-request-and-review-system) [Маршрут приёмки staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L795) [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57)

### Кто принимает набор изменений

Оригинальный OBS. Слева сервис передаёт проверку. Справа проект читает отчёты и вычисляет состояние. Отдельная команда запускает приёмку.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/staging.mmd)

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


**Границы опыта.** В изолированной проверке два исходных метода `state` и `build_or_check_state` версии 2.10.34 выполнены в JRuby на всех 2 048 комбинациях 11 логических признаков. Ответы запросов к базе и признаки коллекций заменены тестовыми значениями, включая сочетания, которые могут не встречаться в обычной установке. Интерактивный пример использует сохранённые результаты этих вызовов. Сценарий испытания и среда JRuby здесь не публикуются. Пример не проверяет работу самой базы, кэширование и права доступа к API. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Ожидание рецензий и overall_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L79-L111)

### Ограничение, критичное для интеграции

`Project#combined_status_reports` берёт репозитории и их архитектуры, для которых настроены обязательные имена. В этот расчёт не входит автоматически каждая проверка самого submit request. Отбор использует множество `build_id` по объектам соответствующего вида. Внутри выбранных отчётов анализируются все проверки, поэтому дополнительный `pending` или `failure` тоже может повлиять на результат. Для интеграции с несколькими целями нужно проверять соответствие каждой пары «объект и текущий идентификатор» и не доверять одному общему цвету. [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Проверки внутри выбранных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54)

`POST /staging/W/staging_projects/S/accept` для рабочего процесса W и проекта S проверяет право изменения и `acceptable`. При недопустимом состоянии возвращается HTTP 400. При успехе ставится фоновая задача. Она продолжает при `accepting` или `acceptable` и обрабатывает запросы без передачи `force`. Успешная постановка в очередь не гарантирует завершения всех действий. Проверяйте состояния отдельных запросов и результирующую ревизию. [Маршрут приёмки staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L785-L795) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323)

**У кого есть право записать результат.** `Status::ReportPolicy` проверяет `can_modify?` для всех затронутых проектов. Нельзя считать это узким правом только на одно имя проверки. В пилоте отчёты пишет доверенный посредник в специально выделенный проект. Выдавать анализатору доступ на изменение проекта выпуска ради цветного индикатора не следует. [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

<a id="topology"></a>

## Как разнести OBS по серверам

Минимальная логическая схема допускает размещение основных ролей на одном узле. При увеличении нагрузки сервер исходников остаётся общей логической точкой доступа. Нагрузка репозиториев делится между секциями. У каждой секции собственные данные сборки и планировщики по поддерживаемым архитектурам. Рабочие узлы можно наращивать отдельно. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture)

### Логическое разделение по секциям

Оригинальный OBS. Показан пример с двумя секциями. Привязка рабочего узла здесь условная. Реальное назначение зависит от диспетчера и доступного пула.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/topology.mmd)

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

| Элемент | Назначение и основание |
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

Для разделения полномочий, защиты результатов и хранения выпусков применимы практики SSDF PS.1–PS.3. Связь с ГОСТ Р 56939-2024 и ограничения сопоставления приведены в [таблице ориентиров](#reading). [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64)

<a id="iso"></a>

## Как из RPM получается установочный ISO

Для дистрибутива на базе SUSE Linux предлагается различать три поставки. Первая содержит пакеты и обновления. Вторая представляет собой загружаемый установочный носитель. Третья охватывает систему на диске после установки. Даже если они относятся к одной версии, их состав может различаться. В частности, установщик может выбирать профиль, читать дополнительные репозитории и выполнять собственные скрипты. [SUSE · KIWI Image Description](https://documentation.suse.com/appliance/kiwi-9/html/kiwi/image-description.html) [OBS · Package formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-package-formats) [OBS · Supported formats](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-supported-formats)

### Три состава одной версии

Предлагаемое решение. Нажмите на образ, установку и канал обновлений. Их описи следует сравнить для каждого поддерживаемого профиля.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/iso.mmd)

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

| Элемент | Назначение и основание |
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

Если выпускается только один ISO, первый опыт можно провести на одной архитектуре и одном поддерживаемом профиле. До распространения выводов на другие профили необходимо проверить их собственный набор пакетов, настройки и способ загрузки. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64)

### 5. Выпустить обновление, не потеряв связь с ISO

В OBS существуют отдельные действия сопровождения. Например, `maintenance_release` вызывает перенос пакета, проверяет цели и совместимость архитектур, участвует в фиксации обновления. `Patchinfo.pm` работает с описанием исправления. Маршрут обновления нужно включить в те же правила, что и выпуск ISO. Если версия на носителе остаётся прежней, новый репозиторий обновлений всё равно получает собственную опись, решение и проверку перехода. [Приёмка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65) [Проверки целей и архитектур обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L68-L104) [Обработка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87)

<a id="integration"></a>

## Контракт между CI и OBS

CI отвечает за конкретное изменение и комплект проверок. OBS ведёт граф пересборок и создаёт файлы. У CI может быть один запуск на коммит, а у OBS несколько работ по одному пакету. Универсального тождества «один номер CI равен одной сборке OBS» нет. Связь фиксирует адаптер, который получает и сверяет данные обеих систем.

### Как связать запуск CI с нужной попыткой OBS

Предлагаемое решение. До приёмки фиксируются ожидаемые входы. После сборки файла повторно проверяются история и идентификатор результата. Совпадение позволяет сохранить снимок кандидата.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/integration.mmd)

```mermaid
flowchart LR
  ci["Запуск CI<br/>Кандидат и цель"]
  before["Исходное состояние<br/>История и поколение"]
  commit["Приёмка в OBS<br/>Ревизия и srcmd5"]
  obs["Планировщик OBS<br/>Зависимости и ISO"]
  wait["Ожидание<br/>Событие или опрос"]
  verify["История сборки<br/>Попытка и вариант"]
  fetch["Получение файла<br/>Опись и SHA-256"]
  compare["Повторное чтение<br/>История и buildid"]
  snapshot["Снимок кандидата<br/>Закрытая выдача"]
  ci -->|"регистрация"| before
  before -->|"фиксация"| commit
  commit -->|"событие"| obs
  obs -->|"состояние"| wait
  wait -->|"готово"| verify
  verify -->|"выбор"| fetch
  fetch -->|"проверка"| compare
  compare -->|"совпало"| snapshot
  click before "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184"
  click commit "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097"
  click obs "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318"
  click wait "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L144-L158"
  click verify "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184"
  click fetch "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40"
  click compare "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402"
```

| Элемент | Назначение и основание |
|---|---|
| Запуск CI · Кандидат и цель | Номер процесса, точное дерево и список требуемых выходов. Идентификатор клиента служит для корреляции. [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/) |
| Исходное состояние · История и поколение | Резервируют уникальную цель, фиксируют предыдущий результат и архитектуру. Старый успех не открывает выдачу. [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) |
| Приёмка в OBS · Ревизия и srcmd5 | Проверяют версию в целевом проекте и связь с проверенным исходным деревом. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Принятие submit и копирование исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89) |
| Планировщик OBS · Зависимости и ISO | Одна операция приводит к нескольким заданиям. Статус OBS проверяют по всем нужным архитектурам. [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) |
| Ожидание · Событие или опрос | При уведомлении повторно получить состояние. Предусмотреть конечный срок и защиту от повторов. [Обработка _result в Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L144-L158) [Фильтры запроса состояния проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6704-L6710) |
| История сборки · Попытка и вариант | Сверить версию, счётчик, исходники и входы. При неоднозначности не использовать последнее успешное задание. [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) |
| Получение файла · Опись и SHA-256 | Получить только ожидаемые файлы. Сверить подписи и контрольные суммы каждого объекта. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) |
| Повторное чтение · История и buildid | При изменении состояния или недостоверной связи вернуться к сверке. Защитить цель от параллельной записи. [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) [Счётчик публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2311-L2326) |
| Снимок кандидата · Закрытая выдача | Анализаторы получают одну и ту же неизменяемую версию. Поздняя подмена должна сделать решение непригодным. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |

### Какие данные передавать между этапами

| Запись | Минимальное содержание | Когда считать недействительной |
|---|---|---|
| Запрос кандидата | Идентификатор кандидата, Git commit и tree, цель, версия политики, перечень ожидаемых выходов | Изменились дерево, целевая архитектура или перечень поставки |
| Квитанция приёмки | Ревизия пакета, `srcmd5`, опись подготовленного дерева, проверенные изменения и срок | Изменились патчи, родительская ссылка или результат сервиса |
| Квитанция расчёта | Полное имя P/R/A/K, снимки зависимостей и конфигурации, вариант, предыдущее состояние цели | Изменилось поколение репозитория с входами |
| Опись результата | Запись из истории, идентификатор состояния, имя и SHA-256 файла, метаданные, подписи, SBOM | Получены другие файлы либо нельзя установить их происхождение |
| Пакет решения | Указатели на отчёты, их контрольные суммы и подписи, срок, активная политика, предыдущее поколение | Любой отчёт устарел, неполон или не относится к данному набору |

Это контракт предлагаемого адаптера. OBS не выпускает такую совокупную квитанцию одной командой. Для связывания свидетельств можно применять подписанное описание происхождения и результатов шагов. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias)

### Как дождаться своего образа

В адресах API ниже P обозначает проект, R репозиторий, A архитектуру, K пакет, V ревизию, F имя файла. В действительном запросе имена кодируют как части URL.

**До запуска.** Присвоить кандидату уникальный идентификатор. Для пилота предпочтителен отдельный закрытый проект-кандидат с закреплёнными родительскими репозиториями и единственным писателем. Допустима зарезервированная цель при строгом взаимном исключении всех писателей. Снять исходное состояние результата и истории. Убедиться, что нет незавершённых работ для той же координаты.

**После приёмки.** Зафиксировать соответствие коммита, принятой ревизии и фактического дерева OBS. Сохранение изменения может само инициировать расчёт. Не дублировать задание принудительной пересборкой, пока не выяснено, что предыдущая операция не состоялась. Повторное уведомление должно обрабатываться безопасно. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Изменения пакета, проекта и репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L139-L192) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66)

| Ресурс API для чтения | Что получает адаптер | Что нельзя заключать по нему одному |
|---|---|---|
| `GET /source/P/K?rev=V` | Состав исходной версии. Для связанных пакетов дополнительно требуется проверка раскрытия | Что все генераторы и патчи уже учтены |
| `GET /build/P/_result?repository=R&arch=A&package=K` | Состояние нужной цели и пакета | Что имеющийся `succeeded` относится к новой правке |
| `GET /build/P/R/A/K/_history` | Историю сборок. Сопоставляют ревизию, `srcmd5`, версию, счётчик и время | Что текущий файл остался прежним после записи в историю |
| `GET /build/P/R/A/K/_buildinfo` | Информацию о составе и настройках задания, полезную для диагностики | Что повторный расчёт воспроизводит все входы уже законченной работы |
| `GET /build/P/R/A/K` и `GET /build/P/R/A/K/F` | Список выходов и содержимое выбранного файла F | Что первый попавшийся ISO подходит по профилю или одобрен |
| `GET /build/P/R/A?view=status` | Текущее значение `buildid` архитектуры и признаки изменения | Что `buildid` равен хешу образа |
| `GET /published/P/R?view=status` | Идентификатор опубликованного поколения, если оно создано | Что пройден допуск или что все зеркала синхронизированы |

[Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Маршруты сборки и файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L484-L500) [Фильтры запроса состояния проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6704-L6710) [Обработка _result в Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L144-L158) [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) [Идентификатор публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3751-L3764) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

**Защита от устаревшего успеха.** Уведомление или изменение `oldstate` служит поводом перечитать состояние. Нужна запись об ожидаемой версии и её конкретной попытке. Если несколько результатов неразличимы, прекратить допуск и выделить однозначную цель. Для повторного использования существующего файла требуется отдельное решение по неизменяемому снимку. Молчаливое использование «последнего успешного» недопустимо.

**Во время получения.** Отклонить `dirty`, временное значение с суффиксом `-inprogress`, незавершённое состояние и отсутствующий обязательный идентификатор. Скачать строго ожидаемый комплект, вычислить хеши, сверить подписи, повторно прочитать состояние и историю. Расхождение требует нового цикла. Две одинаковые выборки не заменяют защиту от параллельной записи. Работать далее следует только с зафиксированной копией. [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) [Идентификатор публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3751-L3764) [Счётчик публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2311-L2326) [Расчёт идентификатора состояния](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L96-L116)

**Где ждать.** Состояние лучше запрашивать с растущим интервалом и заранее заданным пределом ожидания либо дождаться события и затем сверить состояние. При большом числе образов ожидание лучше вынести из дорогих сборочных исполнителей. Сетевой сбой означает неизвестный результат, поэтому перед повтором запроса на изменение нужно найти предыдущую операцию по идентификатору кандидата. [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) [Уведомление REPO_PUBLISHED](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2748-L2760) [Jenkins · Basic Steps](https://www.jenkins.io/doc/pipeline/steps/workflow-basic-steps/) [GitLab · CI/CD YAML](https://docs.gitlab.com/ci/yaml/)

### Пример гонки

В 10:00 проект уже содержит успешный ISO A. В 10:01 запущен процесс для B. В 10:02 API всё ещё возвращает `succeeded` предыдущей работы. Если адаптер скачает первый ISO, он может записать отчёт на A как отчёт на B. Предлагаемое правило удерживает B в ожидании до появления доказанной связи между новым заданием, ревизией, входами и хешем файла. Время условное.

<a id="ci"></a>

## Два варианта организации CI

Подходит и Jenkins, и GitLab CI/CD. Выбор зависит от того, где находятся доверенные сценарии, кто сопровождает инфраструктуру и как ограничена запись в канал выпуска. Переносимость даёт общий [контракт адаптера](#integration). Сохраняются одни и те же идентификаторы кандидата, входов, сборки и проверок.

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

В предлагаемой схеме до решения о выпуске нужны доступные для проверки квитанции. Архив Jenkins сохраняет результаты запуска отдельно.

#### Jenkins и выпуск ISO

Предлагаемое решение. Предложенная интеграция. Две аналитические ветви используют один зафиксированный набор. Окончательное право остаётся вне исполнителей CI.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/jenkins.mmd)

```mermaid
flowchart LR
  git["Git и Pipeline<br/>Дерево разработчика"]
  sast["SAST<br/>Первое решение"]
  adapter["Агент OBS<br/>Доверенный сценарий"]
  iso["Закрытый ISO<br/>OBS и отпечаток"]
  sca["SCA<br/>SBOM и зависимости"]
  vm["Виртуальная машина<br/>Установка и DAST"]
  report["Квитанции и отчёты<br/>Вход для решения"]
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

| Элемент | Назначение и основание |
|---|---|
| Git и Pipeline · Дерево разработчика | Проверка из Git получает однозначно заданный коммит. Доверенный Pipeline хранится отдельно от изменяемого кода. [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) |
| SAST · Первое решение | Статический анализ и рецензия проверяют дерево, конфигурацию и охват. Отказ не позволяет передать изменение в доверенный проект. [Jenkins · Controller Isolation](https://www.jenkins.io/doc/book/security/controller-isolation/) [Jenkins · Credentials](https://www.jenkins.io/doc/book/security/credentials/) |
| Агент OBS · Доверенный сценарий | Определяет область проекта и сверяет поступившие идентификаторы. Секреты не передаются в пользовательский рецепт. [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) |
| Закрытый ISO · OBS и отпечаток | Пакеты и образ собирает OBS. Идентификатором неизменяемого комплекта служит хеш его описи. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Актуальность состояния архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L389-L402) |
| SCA · SBOM и зависимости | Сверяются все обязательные классы, актуальность баз и применимость результатов. Незавершённый импорт не считается успехом. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Виртуальная машина · Установка и DAST | В одноразовой ВМ проверяют тот же хеш и целевой профиль. Ключей выдачи внутри ВМ нет. [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) |
| Квитанции и отчёты · Вход для решения | Проверить наличие, подлинность и соответствие отчётов конкретной описи. В демонстрационном Jenkinsfile этап решения читает локальные квитанции предыдущих этапов без проверки цифровых подписей. Общий post сохраняет их в архив после решения либо более раннего отказа. [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) |
| Задание выпуска · Решение по описи | Выделенное задание запрашивает решение для фиксированного набора. Один Pipeline не исключает других писателей. [Jenkins · Controller Isolation](https://www.jenkins.io/doc/book/security/controller-isolation/) [Jenkins · Credentials](https://www.jenkins.io/doc/book/security/credentials/) |
| Канал выпуска · Версия N + 1 | Единственная служба меняет указатель после подтверждения всех условий. Клиент проверяет подпись и актуальность. [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |

1. Запуск. Изменение приходит из Git. Задание проверки получает идентификатор коммита, извлекает точное дерево и фиксирует версию правил. Для недоверенной ветки работает отдельный агент без доступа к публикации.
2. Приёмка. Этап SAST сохраняет отчёт и данные об охвате даже при отказе. Доверенный сценарий из отдельно защищённого источника сверяет квитанцию и передаёт принятую ревизию в OBS. Непроверенный Jenkinsfile из ветки не должен управлять подписанием.
3. Сборка ISO. Адаптер сохраняет координаты, ожидает результат ограниченное время и фиксирует комплект файлов. Для длительного ожидания можно применять `timeout` и `waitUntil` либо отдельное задание по событию. Важно, где в это время удерживается агент.
4. Анализ. Отдельные видимые этапы `SCA` и `VM tests / DAST` получают один и тот же неизменяемый идентификатор. Независимые проверки допустимо проводить параллельно при наличии изолированных ресурсов. При ошибке отчёт сохраняется, а допуск закрыт.
5. Решение. Доверенное задание выпуска читает уже полученные квитанции и обращается к службе допуска. Она повторно сверяет состав, полномочия и поколение. Выдача возможна только при отдельном положительном решении.
6. Архив запуска. В примере Jenkinsfile после модельного решения либо более ранней остановки срабатывает общий блок `post { always { ... } }`. Он вызывает `archiveArtifacts` для имеющихся квитанций. Само архивирование не даёт разрешения. Выдачу в `always` помещать нельзя.

`disableConcurrentBuilds()` ограничивает параллелизм внутри одного Pipeline. Это не общая блокировка между всеми заданиями и внешними писателями. Секреты не передают на узлы для недоверенного кода. Контроллер Jenkins не должен служить исполнителем произвольных сборок. [Jenkins · Pipeline Syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) [Jenkins · Basic Steps](https://www.jenkins.io/doc/pipeline/steps/workflow-basic-steps/) [Jenkins · Credentials](https://www.jenkins.io/doc/book/security/credentials/) [Jenkins · Controller Isolation](https://www.jenkins.io/doc/book/security/controller-isolation/) [Jenkins · Archive artifacts](https://www.jenkins.io/doc/pipeline/steps/core/) [Jenkins · Using a Jenkinsfile](https://www.jenkins.io/doc/book/pipeline/jenkinsfile/)

**Где смотреть.** В конкретном запуске открыть этап, его журнал и архивные файлы. Для SAST проверить ревизию, путь, строку, правило и охват. Для SCA проверить идентификатор SBOM, версии баз, непроверенные классы и отдельный итог политики. Зелёное завершение шага загрузки отчёта говорит только об успешной передаче. Специализированная визуализация требует выбранного формата отчётов и совместимых плагинов.

### Вариант Б. GitLab CI/CD

В проекте выпуска GitLab каждое задание получает квитанции нужных ему предшественников. На схеме показан обмен для закрытого кандидата.

#### GitLab CI/CD и выпуск ISO

Предлагаемое решение. Предложенная интеграция. Две аналитические ветви используют один зафиксированный набор. Окончательное право остаётся вне исполнителей CI.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/gitlab.mmd)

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

| Элемент | Назначение и основание |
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

### Исполняемые примеры

Для запуска нужен Python 3.9 или новее. Если в Windows интерпретатор установлен под именем `python`, замените `python3` на `python` в двух локальных командах.

Для скачивания доступны [Jenkinsfile](OBS-2.10.34/ci/Jenkinsfile), [gitlab-ci.yml](OBS-2.10.34/ci/gitlab-ci.yml), [модель на Python](OBS-2.10.34/ci/model.py), [условия](OBS-2.10.34/ci/examples.json) и [инструкция](OBS-2.10.34/ci/README.md). Оба примера выполняют пять этапов последовательно и создают квитанции. Параллельные ветви на схемах показывают один из вариантов будущей интеграции. В примерах меткой кандидата служит идентификатор тестового запуска. Проверка реальных хешей исходного дерева и ISO остаётся задачей интеграции. Каждый последующий шаг сверяет цепочку всех предыдущих квитанций. Сетевых вызовов, ключей, реальных анализаторов, создания ISO и выпуска в этих примерах нет. Успех означает только успешное прохождение синтетического сценария.

```text
python3 -B -X utf8 model.py all --example incomplete --candidate run-01
```

Во второй чистой папке с копией `model.py` и `examples.json` выполните другую команду.

```text
python3 -B -X utf8 model.py all --example clean --candidate run-02
```

В первом примере этап проверки состава возвращает код 2 и состояние ожидания. Код 4 обозначает блокировку, код 5 повторную сверку, код 3 ошибку параметров, чтения или несогласованность квитанций. Во втором проходят все пять этапов с `released=false`. Успешная промежуточная квитанция означает «Этап пройден». Только последнее решение может иметь значение «Допуск», причём лишь внутри модели. Для промышленной реализации нужны адаптер OBS, доверенные анализаторы и служба допуска. Синтаксис и локальная логика проверяются отдельно от исполнения в установленных версиях CI. Перед подключением использовать Declarative Linter Jenkins и CI Lint GitLab на соответствующих системах. [Jenkins · Pipeline Development Tools](https://www.jenkins.io/doc/book/pipeline/development/) [GitLab · CI Lint](https://docs.gitlab.com/ci/yaml/lint/)

<a id="controls"></a>

## В каком месте проводить проверки

**Проверка должна описывать объект, судьбу которого она меняет.** Результат SAST относится к дереву исходников. SCA относится к зафиксированному составу поставки и версии данных об уязвимостях. Динамические проверки относятся к запускаемому экземпляру определённого образа и его настройкам. Перед выпуском необходимо связать эти объекты. [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

### Какие проверки нужны каждому объекту

Предлагаемое решение. В верхнем ряду объект меняется от исходного дерева до работающей системы. Каждый следующий ряд показывает свой вид контроля и результат.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/controls.mmd)

```mermaid
flowchart LR
  source["Код и рецепт<br/>Подготовленное дерево"]
  binary["RPM и ISO<br/>Окончательные файлы"]
  vm["Установленная ОС<br/>Профиль и конфигурация"]
  sast["SAST<br/>Код и охват"]
  sca["SCA<br/>Состав и сведения"]
  dast["DAST и испытания<br/>Наблюдаемое поведение"]
  receipt["Дерево и правила<br/>Квитанция SAST"]
  allchecks["Решение<br/>Связанные отчёты"]
  profile["Хеш образа<br/>И параметры среды"]
  source -->|"сборка"| binary
  binary -->|"установка"| vm
  source -->|"объект"| sast
  binary -->|"объект"| sca
  vm -->|"объект"| dast
  sast -->|"отчёт"| receipt
  sca -->|"отчёт"| allchecks
  dast -->|"отчёт"| profile
  receipt -->|"проверка"| allchecks
  profile -->|"проверка"| allchecks
  click source "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221"
  click binary "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130"
```

| Элемент | Назначение и основание |
|---|---|
| Код и рецепт · Подготовленное дерево | Сопоставить дерево, версии генераторов, применённые патчи и конфигурацию. [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) |
| RPM и ISO · Окончательные файлы | Составить перечень файлов и хешей на границе закрытой зоны. Передать один снимок всем проверяющим. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) |
| Установленная ОС · Профиль и конфигурация | Развернуть конкретный ISO с зафиксированной конфигурацией. Проверять работающие интерфейсы. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| SAST · Код и охват | Код, конфигурация и сценарии сборки. Неизученные файлы требуют решения AppSec. Автоматический допуск закрыт при пробелах. [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [［21］ W. Charoenwet и др. · ISSTA, 2024](https://doi.org/10.1145/3650212.3680313) |
| SCA · Состав и сведения | Учесть RPM, вложенные зависимости, происхождение, исправления, лицензии и ограничения охвата. [SUSE · OVAL](https://www.suse.com/support/security/oval/) [［20］ S. Yu и др. · DSN, 2024](https://doi.org/10.1109/DSN58291.2024.00018) |
| DAST и испытания · Наблюдаемое поведение | Применять DAST к работающим сервисам. Установка и загрузка составляют самостоятельные испытания. [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) |
| Дерево и правила · Квитанция SAST | Сохранить версии правил, список проверенных файлов, исключения и отчёт на проверенный хеш дерева. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |
| Решение · Связанные отчёты | Нужны все свидетельства с правильными предметами, издателями и сроками. Для разрешения выдачи нужно ещё проверить поколение. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Хеш образа · И параметры среды | Привязать отчёт к хешу образа, конфигурации, версии теста и профилю ВМ. [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) |

### Матрица решений

| Когда | Что проверяют | Куда встроить | Где отказ имеет силу |
|---|---|---|---|
| Поступила правка | Git tree, рецепт, скрипты, патчи, замена архивов или источников | Jenkins или GitLab CI/CD, Semgrep, анализ секретов, рецензирование кода | Сервис приёмки не передаёт изменение в доверенный проект |
| Подготовлены исходники | Раскрытая ссылка, генерация, распаковка, применённые патчи, фактическое дерево | Изолированная подготовка и повторный SAST. Сохранить опись | Доверенный маршрут не принимает изменившийся набор |
| Выбраны зависимости | Версии, поставщик, подписи, хеши, разрешённые репозитории и лицензии | Снимок входов проекта, ранний SCA и политика источников | Непроверенные зависимости недоступны доверенному сборщику |
| Идёт сборка пакета | Компилятор, флаги, модульные тесты, обязательный `%check`, анализ собранных файлов | Рецепт и среда сборки, независимая сверка журналов и выходов | Ошибка необходимых тестов не допускает пакет к дальнейшему использованию |
| Готов подписанный кандидат | SHA-256 RPM, ISO, состав файловой системы и установленных пакетов, SBOM, происхождение | Внешний анализатор в закрытом контуре, Trivy и Dependency-Track | Не открывается выдача кандидата. Для зависимостей требуется отдельное решение до включения в доверенный путь |
| ОС установлена | Загрузка, службы, поведение интерфейсов, настройки, установка и обновление | Временная ВМ, проверка работающих сервисов, отчёт с идентификатором среды | Не допускается конкретный хеш образа с данным профилем |
| Перед переключением | Полнота, подписи доказательств, срок действия, отсутствие подмены, поколение канала | Независимая служба допуска | Единственная разрешённая операция изменения канала отклоняется |
| После выпуска | Новые сведения об уязвимостях, отзыв ключа, регрессии | Повторный анализ сохранённой описи, реагирование и исправление | Остановить дальнейшее продвижение, при необходимости отозвать набор и выпустить исправление |

### Как повысить качество SAST

Semgrep полезен для проверки подготовленных правил проекта. Нужно хранить идентификатор набора правил, перечень обработанных языков, проверенные файлы, исключения и ошибки разбора. Если для изменённого файла нет поддерживаемого анализатора или он не разобран, автоматическая приёмка останавливается. Ответственный за AppSec определяет дополнительную проверку и фиксирует её результат. Ноль сообщений при нулевом охвате не является успехом. Для C и C++ стоит добавить анализ с реальными параметрами компиляции и сопоставлением с подготовленным деревом. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [［21］ W. Charoenwet и др. · ISSTA, 2024](https://doi.org/10.1145/3650212.3680313)

Например, для пакета, меняющего меню Writer, стоит проверить скрипт подготовки, содержимое патча, соответствие рецепта и журнал тестов. Если правило выявляет запись идентификатора в журнал, в отчёте должны быть файл, строка, правило, проверенная ревизия и итог повторного запуска после исправления.

### Как принимать решение по зависимостям

1. Сверить четыре множества. Это входные зависимости сборки, фактические RPM в образе, добавленные при установке файлы и компоненты внутри приложений. Расхождения классифицировать, сохраняя исходные описи.
2. Для RPM сопоставлять имя, эпоху, версию, релиз, архитектуру, исходный пакет и производителя. Для Go и других экосистем сохранить PURL, точную версию и связь с файлом. Учесть обратный перенос исправлений поставщиком.
3. Сохранить версию инструмента, происхождение и дату базы, статус завершения и ошибки. Если Trivy и Dependency-Track расходятся, выяснить, какие экосистемы, версии и источники использовал каждый. Сводить записи по компоненту, версии и подтверждённым псевдонимам.
4. Разобрать применимость. Документировать факты, владельца, обоснование, компенсирующие меры и срок пересмотра. VEX подходит для заявления о затронутости. Принятие риска и вывод о неприменимости требуют разных оснований.
5. Пересчитать решение по всем обязательным категориям. Отдельно проверять лицензии и выполнение условий распространения. Чистый отчёт об уязвимостях ничего не сообщает о лицензионных обязательствах.

[Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SUSE · Update advisories](https://www.suse.com/support/update/announcement/) [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) [［20］ S. Yu и др. · DSN, 2024](https://doi.org/10.1109/DSN58291.2024.00018)

### Кто может изменить правила

Конфигурация CI, образ агента, набор правил, пороги и список исключений живут под контролем версий. Изменение рассматривает независимый согласующий от AppSec. Автор правки не утверждает её самостоятельно. В отчёт входят хеши правил и конфигурации. Метаданными проекта и доступом к базовым репозиториям управляет отдельный администратор. Автор пакета не получает полномочий менять `path`, `_config`, `required_checks` и `release target` доверенного проекта, в том числе через наследование групповых ролей. [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

**Неприменимость** требует подтверждения, что описанное уязвимое поведение отсутствует или недостижимо именно в проверенной поставке. **Принятие риска** означает, что известная проблема остаётся. Для него требуются назначенный владелец риска, независимый согласующий, обоснование, компенсирующие меры, срок не больше утверждённого максимума и конкретный состав поставки. Нет утверждённого максимума или срок истёк, исключение не применяется. Недостающие доказательства, подмена файла и недействительная подпись не покрываются таким исключением. [CycloneDX · VEX](https://cyclonedx.org/capabilities/vex/) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Что защищает сам OBS

Проверка безопасности собираемой ОС и защита сборочной инфраструктуры имеют разные планы испытаний. Для самого OBS проверяют права Rails, границы внутренних каналов, изоляцию заданий, доступ к ключам, безопасность обновлений платформы, резервное восстановление и аудит административных действий. Для ОС предметом проверки служат код, компонентный состав и поведение конкретной поставки. Обе группы мер необходимы, потому что доверие к отчёту зависит от среды его получения. [Адреса серверов и доступ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L34-L66) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

<a id="dynamic"></a>

## Как проверять работающую ОС

Запуск динамических проверок начинается, когда известен SHA-256 кандидата, есть установочный носитель и определена поддерживаемая конфигурация. **Порядок DAST и фаззинга приведён как проект испытаний.** Успешная установка сама по себе не подтверждает результаты этих проверок.

### Как устроены испытания после сборки

Предлагаемое решение. Испытания версии поставки и инструментированной программы выполняют в отдельных средах. Их результаты связывают через происхождение.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/dynamic.mmd)

```mermaid
flowchart LR
  src["Исходная версия<br/>Код и патчи"]
  iso["Конечный ISO<br/>Подписанный набор"]
  machine["Временная ВМ<br/>Профиль UEFI"]
  installed["После установки<br/>Инвентарь и настройки"]
  dast["Сервис приложения<br/>Сценарии DAST"]
  instrument["Особая сборка<br/>Инструментирование"]
  fuzz["Фаззинг<br/>Корпус и покрытие"]
  combine["Общая оценка<br/>Применимость отчётов"]
  desktop["Работа системы<br/>Загрузка и обновление"]
  src -->|"поставка"| iso
  iso -->|"загрузка"| machine
  machine -->|"установка"| installed
  installed -->|"сервис"| dast
  dast -->|"отчёт"| combine
  src -->|"отдельно"| instrument
  instrument -->|"испытание"| fuzz
  fuzz -->|"связь"| combine
  installed -->|"сценарии"| desktop
  desktop -->|"отчёт"| combine
```

| Элемент | Назначение и основание |
|---|---|
| Исходная версия · Код и патчи | Общий идентификатор связывает варианты с одним набором исходников. Параметры и двоичные результаты отличаются. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |
| Конечный ISO · Подписанный набор | Зафиксировать итоговый установочный носитель и, при необходимости, снимок репозитория установки. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Временная ВМ · Профиль UEFI | Чистый виртуальный диск, выделенная сеть, тестовые данные и требуемая конфигурация Secure Boot. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| После установки · Инвентарь и настройки | Перезагрузка с диска, сверка состава и поведения системы. Сохранить хеш конфигурации профиля. [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) |
| Сервис приложения · Сценарии DAST | Сверить штатные ответы и ограничения ролей в пределах разрешённой тестовой среды. [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) |
| Особая сборка · Инструментирование | Проверяемый компонент готовят с инструментированием отдельно от поставляемой версии. Хеш этого файла иной. [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) |
| Фаззинг · Корпус и покрытие | Регрессионный набор, наблюдаемые остановки и повторяемость. Результат ограничен программой, бюджетом и входами. [［16］ G. Klees и др. · CCS, 2018](https://doi.org/10.1145/3243734.3243804) |
| Общая оценка · Применимость отчётов | Подтверждённое происхождение связывает варианты. Оценивать обязательные результаты по каждому объекту отдельно. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Работа системы · Загрузка и обновление | Проверка обновления, загрузки, штатного сеанса и критичных функций по согласованному профилю. [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) |

### Как определить обязательные испытания

Сначала составляют перечень поставляемых служб, поддерживаемых профилей и внешних интерфейсов. Для каждого указывают владельца, обязательный метод и критерий. Для веб-приложения применимы проверки поведения через HTTP. Для другой службы выбирают тест её протокола. Для профиля без веб-цели отметку «неприменимо» обосновывают описью и утверждают до запуска. Отсутствие результата сканера такой отметкой не считается. В примерах CI и интерактивной модели выбрана версия с обязательной проверкой работающего сервиса. [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Что считать объектом DAST

DAST здесь означает анализ поведения работающих приложений и доступных сервисов через их интерфейсы. Сам по себе файл ISO не предоставляет работающего интерфейса. Для графической ОС существенны также проверка установки, функциональные сценарии, наблюдение за процессами и контроль конфигурации. Часть этих испытаний относится к другим видам тестирования. [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/) [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

| Эксперимент | Где проводится | Что нужно зафиксировать | Что считать неудовлетворительным |
|---|---|---|---|
| Установка и загрузка | Одноразовая ВМ на пустом диске, заданный профиль UEFI | Хеш носителя, профиль VM, версия после перезагрузки, журнал | Невозможно получить работоспособную установленную ОС |
| Загрузка с Secure Boot, если заявлена поддержка | ВМ с согласованным набором доверенных ключей и включённым Secure Boot | Хеш профиля, состояние Secure Boot, загрузчик, ядро и успешный запуск | Потребовалось отключить защиту или использована незаявленная цепочка доверия |
| Обычный пользователь | Сеанс GNOME и назначенные приложения | Доступность файлов, браузера и контрольного пункта меню, права учётной записи | Пропала обязательная функция или требуются избыточные права |
| Установленные службы | Гостевая ОС и согласованный эталон | Активные службы, локальные сокеты и разрешённые интерфейсы | Включён незаявленный сервис или нарушен профиль |
| DAST прикладной службы | Только развёрнутый тестовый экземпляр с фиктивными данными | Роли, штатные сценарии запросов, решения об отказе, обработка ошибок и журнал | Обычной роли доступно запрещённое действие либо служба нестабильна |
| Обновление | Переход с предыдущего одобренного снимка на новый | Идентификаторы репозитория, версии до и после, подписи и повторный старт | Пакеты пришли из другого источника или система не загружается |
| Отсутствие сетевого приложения в профиле | Описание назначения системы | Зафиксированное решение владельца профиля с обоснованием | Пустой запуск объявлен успешным тестом |

**Предлагаемый порядок.** Контроллер создаёт ВМ из известного шаблона, монтирует только разрешённый образ и подаёт тестовую конфигурацию. Сеть ограничена тестовым сегментом. Секреты выпуска внутрь ВМ не передаются. Результат связывают с хешем, архитектурой, профилем прошивки, хешем переданной конфигурации и версиями тестов. При сбое сохраняют минимально необходимые журналы, освобождают ресурсы и помечают результат как незавершённый. Ошибка гипервизора отдельно учитывается от дефекта приложения. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/)

### Где полезен фаззинг

Выбрать один сопровождаемый компонент, например обработчик собственного формата настроек, и проверять его в изолированной инструментированной сборке. Учитывать тестовый корпус, версию кода, флаги, лимит ресурсов, покрытие и воспроизводимость аварий. Сохранять минимальный вход для регрессионной проверки в закрытом хранилище. Сравнение двух вариантов проводить в нескольких сопоставимых прогонах. [［16］ G. Klees и др. · CCS, 2018](https://doi.org/10.1145/3243734.3243804) [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64)

Короткий прогон регрессионного корпуса можно связать с изменением конкретного компонента. Более длительные испытания запускают независимо. Для обязательного компонента подтверждённая и неустранённая авария удерживает выпуск по согласованному правилу. Незавершившийся тест не следует отмечать как пройденный. Инструментированный двоичный файл имеет собственный хеш. Его связь с версией для поставки устанавливают через исходную ревизию и рецепты. Проверку самого готового образа сохраняют отдельно.

### Если дорабатывается веб-интерфейс OBS

Проверять его следует на отдельной копии OBS с тестовыми проектами. В матрицу включить обычного пользователя, сопровождающего, рецензента, службу статусов и службу выпуска. Проверить одинаковое применение прав в Web UI и API, запись истории и реакцию на запоздалый отчёт. Результат относится к версии платформы OBS. Качество собранного внутри неё Linux-образа потребует собственных свидетельств. [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [OWASP · WSTG](https://owasp.org/www-project-web-security-testing-guide/)

<a id="workflow"></a>

## Процесс допуска без изменений в ядре OBS

**Предложение для пилота.** Сначала ограничить путь, по которому результат попадает к потребителю. Проекты, где выполняют код и формируют кандидатов, отделить от доступного клиенту канала. Статусы OBS использовать для отображения и приёмки. За переключение выдачи отвечает отдельная служба, у которой нет права переписывать исходники или результаты проверок.

[Открыть редактируемую модель BPMN 2.0](OBS-2.10.34/diagrams/release.bpmn). Файл предназначен для просмотра и редактирования в Camunda Modeler. Это схема для обсуждения. Исполнение отключено.

| Шаг | Условие и действие | Следующий шаг |
|---|---|---|
| Запрос | Автор передаёт неизменяемый идентификатор изменения и список целевых архитектур. | CI. Проверить входы и выполнить SAST |
| CI. Проверить входы и выполнить SAST | Доверенный исполнитель фиксирует Git, опись подготовленных исходников и версию правил. Проверка охватывает исходники после раскрытия _link и обработки _service. Изменение дерева требует повторной проверки. | Согласовать ревизию |
| Согласовать ревизию | Назначенный рецензент проверяет область изменения, замечания и решение по проверяемой версии. | Входы приняты? |
| Входы приняты? | Должны совпасть неизменяемая ревизия, результаты обязательных проверок и все рецензии. | Да – собрать RPM и ISO в OBS / Нет – вернуть автору |
| OBS. Собрать RPM и ISO | Изолированный проект собирает пакеты и образ. CI фиксирует конкретную попытку, фактические зависимости и полный журнал. | Подписать файлы и закрепить состав |
| Подписать файлы и закрепить состав | Служба подписи работает в закрытой зоне. После всех изменений загрузчик фиксирует опись с SHA-256, SBOM, подписями и метаданными. Связь со сборкой обязательна. | Сверить копии до выдачи |
| Вернуть автору | Выдача закрыта. Замена входов требует нового анализа. | Конец попытки |
| Сверить копии до выдачи | Проверить закрытые копии по подписанной описи на всех путях выдачи. Недоступные или расходящиеся зеркала не включают в маршрут. Кандидат остаётся закрытым. | Проверить SBOM и состав пакетов |
| Проверить SBOM и состав пакетов | Проверяют пакеты и библиотеки в закреплённых файлах. Охват, версия базы и выводы сохраняются раздельно. | Установить ISO и проверить службы |
| Установить ISO и проверить службы | Тестовый стенд разворачивает тот же ISO. Испытатели сверяют состав ОС и результаты обязательных испытаний по профилю. DAST применяют к согласованным целям. | Сверить отчёты и политику |
| Сверить отчёты и политику | Независимая служба связывает отчёты с входами и описью, проверяет их свежесть, полноту, подписи и применимость исключений. При истечении времени ожидания, ошибке или неполноте возвращает результат без допуска. | Допуск выдан? |
| Допуск выдан? | Нужно подписанное одноразовое разрешение на хеш описи, канал и предыдущее поколение. Любой иной исход закрывает переход. | Нет – без допуска / Да – атомарно сменить версию канала |
| Без допуска | До получения полного действующего решения активная версия сохраняется, если она ещё разрешена. Открыть разбор результата. | Конец попытки |
| Атомарно сменить версию канала | Служба выдачи повторно проверяет срок, отзыв, хеш, разрешение и ожидаемое поколение в одной операции. Фиксирует результат и расходование разрешения. При сбое сверяет журнал с наблюдаемым состоянием и при неопределённости закрывает выдачу. | Смена подтверждена? |
| Смена подтверждена? | Ожидаемое поколение стало активным, операция присутствует в журнале. При неизвестном результате повторное переключение вслепую запрещено. | Нет – смена не подтверждена / Да – проверить скачанные файлы |
| Смена не подтверждена | Проверить журнал переходов и состояние канала. При неопределённом состоянии закрыть выдачу до сверки и проверки доступных байтов клиентом. | Конец попытки |
| Проверить скачанные файлы | Независимый клиент проверяет фактическую выдачу, подписи, срок, поколение и SHA-256 по каждому зеркалу. | Выдача совпала? |
| Выдача совпала? | Эталон сравнивают с полученными байтами и политикой для этого клиента. Неизвестный ответ требует приостановки. | Да – выпуск подтверждён / Нет – закрыть выдачу |
| Закрыть выдачу | Изолировать точку раздачи, зарегистрировать инцидент, сообщить владельцу и проверить уже скачанные копии. Возврат требует нового решения. | Инцидент зарегистрирован |
| Инцидент зарегистрирован | Сохранить данные о расхождении и подготовить исправленный выпуск. Автоматический откат здесь не предусмотрен. | Конец попытки |
| Выпуск подтверждён | Журнал связывает выданное поколение, хеш описи, разрешение и независимое подтверждение. Последующий отзыв обрабатывается отдельно. | Конец попытки |


### Что именно разделить

| Площадка | Кто пишет | Кто читает | Что запрещено |
|---|---|---|---|
| Разработка | Авторы правок | Рецензенты, первичный анализ | Выдача пользователям как доверенного выпуска |
| Контролируемые входы | Служба приёмки подтверждённых версий | Изолированные сборщики | Смена источника после фиксации без новой проверки |
| Закрытая сборка-кандидат | Согласованный импорт, OBS и сервис подписи в своей области | Анализаторы с доступом на чтение | Прямая публикация в целевой канал и подключение как зависимости доверенных сторонних проектов |
| Хранилище неизменяемых наборов | Отдельный загрузчик с правом только добавления | Проверяющие по идентификатору и служба выдачи | Замена файла внутри уже зафиксированного набора |
| Реестр заключений | Каждый анализатор подписывает собственный отчёт, владелец политики фиксирует решение | Служба выпуска и аудит | Перезапись истории результатом нового запуска |
| Активный канал | Служба выпуска меняет только указатель одобренной версии | Обычный клиент через контролируемую точку | Любой иной путь записи и доступ к неактивным наборам по угаданному URL |

Названия площадок обозначают зоны полномочий. На пилоте их можно реализовать проектами и отдельным файловым сервисом без выделения виртуальной машины под каждую. Внешняя служба допуска, неизменяемое хранилище и переключатель канала не входят в базовый механизм `status_reports`. [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Как выполнить переход

1. Сохранить дерево Git, точную ревизию пакета, опись подготовленных исходников и версию политики. Выполнить обязательную рецензию и проверки исходников. При изменении архива или патча аннулировать относящиеся к ним выводы.
2. Собрать кандидата в закрытом проекте. Сохранить фактические зависимости и журнал. Внутреннюю публикацию, если она нужна для сборки и тестов, изолировать от пользовательской раздачи. Контроль сети и доступа должен действовать даже при ошибке проектного флага.
3. Подписать объекты в закрытой зоне через отдельную службу. Сформировать окончательный набор из файлов, подписей, SBOM, метаданных репозитория и описания происхождения. Зафиксировать опись с путями, размерами и SHA-256, включая все архитектуры. Подпись описи хранить отдельно от подписываемого содержимого.
4. Провести SCA и проверки экземпляра из этого набора. Привязать отчёты к хешам соответствующих объектов. Для входов и конечных файлов это могут быть разные хеши, связанные записью происхождения. Не присваивать SAST хеш ещё не существовавшего образа.
5. До переключения проверить полные наборы на закрытых копиях каждого зеркала через тестовый путь с теми же правилами выдачи. Зафиксировать соответствие ожидаемым метаданным и SHA-256, не открывая доступ пользователям. Если зеркало нельзя проверить или закрепить на нём набор, исключить его из маршрутизации до сверки.
6. Служба решения проверяет подписи, доверенных издателей по типам отчётов, область, полноту, актуальность, исключения и поколение канала. Формирует краткоживущее подписанное разрешение на указанный хеш описи, канал и ожидаемое предыдущее поколение.
7. Служба выдачи в одной операции сверяет актуальные условия и меняет указатель с поколения N на N+1, только если текущее поколение по-прежнему N. Записывает факт переключения вместе с идентификатором разрешения. Копирование в открытый каталог по одному файлу эту гарантию не даёт.
8. После переключения независимый клиент выполняет контрольную проверку. Он повторно получает метаданные и файлы из точки раздачи, проверяет подписи и хеши. Используются адреса с неизменяемой версией набора. Зеркало переключается только после синхронизации всего набора. При несовпадении приостановить раздачу и начать восстановление.

Атомарная операция относится к одному указателю. Для нескольких зеркал глобальную атомарность она не обеспечивает. Клиента направляют только к проверенному неизменяемому набору через управляющий шлюз. При расхождении после переключения возможна ошибочная передача до остановки. Чтобы предотвратить установку такой копии, до использования проверяют полученный файл по независимо подтверждённой описи.

Это предложенный контракт контроля. Его опорные практики включают защиту исходников, проверку целостности и хранение материалов выпуска. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias)

### Почему нужна отдельная граница выдачи

Если клиент может напрямую прочитать файлы закрытой сборки через `/build`, `/published`, файловое хранилище, зеркало или прямой URL, отказ в Jenkins не закрывает эту дорогу. Так же может пострадать и другая сборка, если она берёт зависимость из непроверенного пути. Нужно отдельно проверить доступ от имени обычного клиента и отдельно от имени доверенного сборщика. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21)

В процедуре `MaintenanceHelper#release_package` есть дополнительная деталь. Если у проекта-источника задано `access disable`, а целевой проект не имеет такого флага, этот путь кода может снять ограничение с исходного проекта. Для пилота перенос из закрытого проекта напрямую в открытый через эту процедуру не подходит без специальной проверки. [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87)

### Если произошёл сбой

До переключения сохраняется действующий набор в пределах его срока и при отсутствии отзыва. Требование к управляемому клиенту или шлюзу состоит в проверке подписи, срока, отзыва и минимально допустимого поколения. Возможности конкретных версий RPM и zypper здесь не предполагаются. На пилоте их фиксируют и проверяют отдельным тестом. Если штатных средств мало, проверку реализуют в управляемом механизме доставки. Для файла ISO требуется отдельная проверка перед установкой. Устаревший ответ зеркала считается сбоем, даже если его подпись верна. Для выявления такого случая нужна независимая информация об ожидаемой версии и допустимом времени синхронизации. При неизвестном результате операций следует перечитать поколение и журнал, затем безопасно повторить только недостающий шаг. Возврат на предыдущую версию считается новым решением с проверкой допустимости этой версии. Уже полученные клиентами копии не исчезнут при смене указателя. Потребуется уведомление и исправляющее обновление.

Журнал использованных одноразовых разрешений и максимальный номер поколения следует защищать отдельно от резервной копии канала. После восстановления сверяют независимый журнал и объявляют новое поколение. Если сверка невозможна, переключение блокируется. Для изолированного сегмента отдельно задаются источник доверенного времени, срок автономной работы и процедура ввоза актуальных сведений об отзыве. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/)

<a id="policy"></a>

## Как должно работать решение о выпуске

Ниже приведена интерактивная модель требований. В ней можно изменить условия, посмотреть причины отказа и увидеть, при каких условиях сохраняется действующая версия. Пример предполагает, что прежнее поколение по-прежнему разрешено. Модель не соединяется с OBS и не выдаёт реальных полномочий. Пороговые значения определяются владельцем процесса до пилота.

[Инструкция к примерам CI](OBS-2.10.34/ci/README.md). Пять этапов проверяют 17 условий. В таблице приведён первый остановившийся этап или итоговый этап успешной проверки.

| Пример | Сценарий | Этап | Результат |
|---|---|---|---|
| incomplete | Неполный SCA | Состав и SCA | Ожидание |
| clean | Все условия выполнены | Разрешение и канал | Допуск |
| sast | Отказ SAST | Исходники и SAST | Блокировка |
| changed | Иной ISO при выдаче | Разрешение и канал | Блокировка |
| expired | Просроченный отчёт | Разрешение и канал | Ожидание |
| waiting | Нет ответа DAST | Установка и DAST | Ожидание |
| race | Два выпуска | Разрешение и канал | Повторная сверка |
| revoked | Отозван ключ | Разрешение и канал | Блокировка |
| combined | Несколько нарушений | Исходники и SAST | Блокировка |
| old | Прежняя сборка | Сборка RPM и ISO | Ожидание |
| unsafe | Дефект приложения | Установка и DAST | Блокировка |
| role | Чужая подпись | Разрешение и канал | Блокировка |
| cve | Блокирующая находка | Состав и SCA | Блокировка |
| repacked | Новая подпись изменила файл | Сборка RPM и ISO | Блокировка |
| policy | Смена политики | Разрешение и канал | Повторная сверка |


| Проверка | Если условие не выполнено |
|---|---|
| Исходники совпадают с проверенной описью | Блокировка. После проверки изменились входы. Зафиксировать новое дерево и повторить анализ. |
| SAST пройден при требуемом охвате | Блокировка. Нет положительного заключения по обязательным исходникам. Исправить код или устранить пробел анализа. |
| Все обязательные рецензии получены | Ожидание. Дождаться рецензии по текущей ревизии и всем целям. |
| OBS завершила нужную сборку | Ожидание. Проверить ревизию, историю и состояние каждой требуемой архитектуры. |
| Хеши и происхождение комплекта подтверждены | Блокировка. Хеши или происхождение не совпадают. Изолировать кандидат и повторить сверку. |
| Состав проверен для всех обязательных классов | Ожидание. Дополнить SBOM, проверить локальные RPM и вложенные компоненты, объяснить расхождения. |
| База актуальна, анализаторы завершили работу | Ожидание. Обновить доверенные данные и получить завершённые отчёты. |
| Нет запрещающих находок и нарушений лицензий | Блокировка. Исправить компонент или представить допустимое по политике заключение владельца риска. |
| Проверены установка, загрузка и обновление | Ожидание. Нужен подтверждённый результат на требуемом профиле ВМ. |
| Все обязательные динамические проверки завершены | Ожидание. Проверить применимость профиля и предъявить отчёт по текущему экземпляру. |
| Динамические испытания не выявили запрета | Блокировка. Динамический тест выявил проблему. Устранить её и повторить испытания. |
| Действительны подписи и полномочия издателей | Блокировка. Недоверенная подпись или роль. Перепроверить независимый источник свидетельств. |
| Перед выдачей подтверждены хеши, канал и адресат | Блокировка. Подмена файла, канала или задания. Остановить передачу и заново связать свидетельства. |
| Сроки отчётов и согласований не истекли | Ожидание. Получить актуальные заключения и проверить срок исключений. |
| Разрешение и ключи не отозваны | Блокировка. Разрешение или ключ отозваны. Передача запрещена. |
| Версия политики не изменилась | Повторная сверка. Проверить комплект по действующей версии правил и получить новое решение. |
| Поколение канала совпадает с ожидаемым | Повторная сверка. Другой процесс уже обновил канал. Не перезаписывать его решение. |


### С какими доказательствами работает служба

| Предмет | Обязательная связь | Кому разрешено подтверждать |
|---|---|---|
| Изменение | Git commit и tree, опись подготовленного дерева, версия правил, рецензируемая цель | Доверенный исполнитель SAST и назначенные рецензенты |
| Сборка | Проект, репозиторий, архитектура, ревизия, конфигурация, версии и хеши входов, идентификатор сборщика | Служба фиксации происхождения независимо от рецепта пакета |
| Состав | Хеш конечного объекта, хеш SBOM, покрытия RPM и языковых экосистем, дата данных и версия инструмента | Службы SCA с раздельными идентификаторами |
| Испытания | Хеш образа, профиль ВМ, тестовый план, результаты, срок действия | Контроллер испытаний |
| Разбор замечаний | Компонент, версия, применимость, причина, владелец, согласующий и срок | Назначенный владелец риска и специалист по безопасности |
| Разрешение | Хеш описи, идентификаторы всех отчётов, канал, политика, ожидаемое поколение и срок | Служба принятия решения |
| Факт выпуска | Предыдущее и новое поколение, хеш разрешения, время и проверка с точки выдачи | Служба переключения и независимый наблюдатель |

Сопоставление модели с внешними форматами полезно для будущей интеграции. Например, `subject` описывает результат, `resolvedDependencies` входы и `builder.id` исполнителя в модели SLSA. Внутренние поля роли, канала, срока и согласования являются дополнениями предлагаемой политики. Наличие этих полей не подтверждает достижение какого-либо уровня SLSA. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [［7］ S. Torres-Arias и др. · USENIX Security, 2019](https://www.usenix.org/conference/usenixsecurity19/presentation/torres-arias)

### Когда решение отрицательное

- **Блокировка.** Подтверждена запрещающая находка, изменился хеш, нарушено доверие к подписи, результат пришёл от недопустимой роли или разрешение отозвано.
- **Ожидание.** Не хватает отчёта, охвата, данных о поставщике, актуальной базы, обязательного теста или согласованного исключения. При ошибке анализа выдача остаётся закрытой.
- **Повторная сверка.** Изменилось поколение канала, набор файлов или версия политики. Требуется новое решение по текущему состоянию.
- **Допуск.** Один и тот же набор файлов прошёл все обязательные проверки. Это разрешение на одну конкретную операцию в пределах срока.

Если одновременно есть несколько нарушений, сохраните их все, даже когда одно уже запрещает выпуск. Результат с более строгим исходом имеет приоритет. Неизвестный статус трактуется как отсутствие достоверного положительного ответа.

### Что упрощено в интерактивной модели

**Пример «Несколько нарушений» (`combined`).** В браузере доступны сразу четыре причины. В демонстрационных конвейерах Jenkins и GitLab CI/CD первым срабатывает отказ SAST. В квитанции `source.json` указан `sast`. Остальные три условия (`inventory`, `dast`, `generation`) относятся к этапам, которые не запускались. Отсутствие их результатов нельзя считать успешной проверкой. В рабочей системе нужно сохранить все уже полученные замечания и явно обозначить пропущенные этапы.

Все сценарии синтетические. Они задают возможные условия для обсуждения требований. Признаки доверия к подписям и полноты тестов задаются вручную. Реальная служба должна сама проверять доверенную цепочку, область подписи, сроки по защищённым часам и соответствие фактическому файлу. В модели нет криптографической проверки, сетевой раздачи и общей транзакции записи. Она позволяет сформулировать и обсудить правила. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance)

<a id="mechanisms"></a>

## Что ещё есть в OBS для контроля

В этой главе собраны механизмы OBS 2.10.34, которые в предыдущих главах не разобраны или названы вскользь: вход и права, границы между службами, сервисы исходников, конфигурация сборки, поведение сборочного узла, подпись, запросы, публикация и события. Для каждого механизма указано, что делает код, как его использовать для проверок безопасности и где его предел. Ссылки на код OBS ведут на коммит выпуска 2.10.34. Сценарий `build` относится к отдельному проекту obs-build: ссылки на него ведут на коммит, закреплённый в дереве OBS, а на узлах исполняется версия установленного пакета `build` (раздел «HTTP-порт сборочного узла и обновление его кода»). Оценки, которые не следуют из кода напрямую, помечены «(вывод автора)». [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3)

### Сводная таблица

| Механизм | Где действует | Может ли остановить | Кто настраивает |
|---|---|---|---|
| Режимы входа и анонимный доступ | Frontend | Да, вход и регистрацию | Администратор экземпляра |
| Роли и наследование прав по имени проекта | Frontend | Да, запись в проект и пакет | Сопровождающие, администратор |
| Точки без входа и токены `/trigger` | Frontend | Нет, сами дают доступ без входа | Администратор, владелец токена |
| Обращение Rails к backend | Frontend, сервер исходников | Нет | Администратор сервера |
| Доступ к backend по адресу (`$ipaccess`) | Серверы исходников и репозиториев | Запись и маршруты с собственной пометкой, остальные GET не ограничены | Администратор сервера |
| Порт 82 и путь `/v2` | Веб-сервер | Нет, открывают чтение в обход Rails | Администратор сервера |
| HTTP-порт и обновление кода сборочного узла | Сборочный узел | Нет, нужна сетевая изоляция | Администратор узлов |
| Сервис проекта `_project/_service` | Сервер исходников | Да, пакет получает `broken` | Сопровождающий проекта |
| Изоляция сервисов | Служба сервисов | Ограничивает сеть и время | Администратор сервера |
| Приём submit и ветвление с `noservice` | Сервер исходников | Обходят сервисы цели | Не настраивается |
| `Package.verify_file!` | Frontend | Да, запись файла через API | Доработка кода |
| Проверки при записи `_meta` и `_config` | Frontend | Только удалённые источники и права | Не настраивается |
| Сверка при совпадении MD5 | Сервер исходников | Да, фиксацию | Не настраивается |
| Выбор файла рецепта, `$kiwiprojects` | Сервер исходников | Да, сборку образов KIWI | Администратор сервера |
| Склейка prjconf и `$extraconfig` | Сервер исходников, планировщик | Добавляет обязательные строки | Администратор сервера |
| `Required` и `Support` | obs-build, планировщик | Нет, задают состав среды | Сопровождающий проекта |
| Раскрытие пути репозитория | Сервер исходников, планировщик | Нет | Сопровождающий проекта |
| Расчёт значения флага | Планировщик | Да, сборку и использование результата | Сопровождающие проекта и пакета |
| Режимы `rebuild` и `block` | Планировщик | Ослабляют пересборку | Сопровождающий проекта |
| Ссылка на проект и `linkedbuild` | Сервер исходников, планировщик | Нет | Сопровождающий проекта |
| `_aggregate` | Планировщик | Да, при недоступном источнике или несовместимых правах доступа, содержимое не проверяет | Сопровождающий пакета |
| `OBS_VM_TYPE` | Сборочный узел | Нет, без KVM и Xen переходит к chroot | Администратор узлов |
| `sandbox`, `$dispatch_constraint`, уровень безопасности узла | Диспетчер | Да, выбор узла | Автор пакета или администратор |
| Сборка без root | Сборочный узел, obs-build | Да, права внутри среды | Администратор сервера |
| `/usr/lib/build/checks` и rpmlint | obs-build | Да, сборка получает `failed` | Сопровождающий проекта, автор рецепта |
| `workerhostcheck` | Сборочный узел, диспетчер | Обычно переносит сборку на другой узел, после предела пометок даёт `failed` | Администратор узлов |
| `_buildenv` | Сборочный узел | Опись не останавливает, входной `_buildenv` без нужного пакета даёт отказ | Автоматически, сопровождающий пакета |
| Ключи проектов | Сервер исходников, подпись | Нет | Администратор |
| Ключ установки по умолчанию | Сценарий установки | Нет | Администратор |
| Отказ программы подписи | Подпись | Обычно задание остаётся в `signing`, при части ошибок получает `failed` | Администратор сервера |
| Рецензенты по умолчанию, `OBS:RejectRequests` | Frontend | Да, принятие без `force` | Сопровождающие, администратор |
| Обязательные проверки в обычном запросе | Frontend | Нет, только в staging | Сопровождающий проекта |
| `addrevision` | Frontend | Дополняет отсутствующую ревизию в `submit`, `maintenance_incident` и `maintenance_release`, кроме `_patchinfo` в последнем | Автор запроса |
| `approve` и `accept_at` | Frontend | Не обходят рецензии | Автор и принимающий |
| Цели выпуска и `trigger` | Frontend | Да, по праву записи в цель | Сопровождающие |
| Проекты-инциденты и `maintenance_release` | Frontend | Да, проверка сборки и блокировка | Сопровождающий проекта сопровождения |
| Точки публикатора | Публикатор | `$stageserver` и `$publishedhook` прерывают выкладку | Администратор сервера |
| Шина RabbitMQ во frontend | Frontend | Нет | Администратор экземпляра |
| Учёт выпущенных пакетов | Публикатор, frontend | Нет, это опись | Администратор сервера |
| Download on Demand | Сервер DoD, сервер репозиториев | Да, при несовпадении проверяемых контрольных сумм или атрибутов пакета; подпись метаданных проверяется только при заданном ключе и формате susetags, rpm-md или deb | Администратор |
| Interconnect и лента `lastevents` | Frontend, сервер исходников | Нет | Администратор |

### Вход, права и точки без входа

#### Режимы входа

Пользователя frontend определяет класс `Authenticator`. При `proxy_auth_mode` (или `ichain_mode`) имя берётся из заголовка `X-Username`, пароль не проверяется. Без прокси работает HTTP Basic с проверкой пароля, а при `kerberos_mode` ещё и Negotiate. Затем проверяется сессия веб-интерфейса. [Выбор способа входа во frontend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/authenticator.rb#L39-L56) [Вход по заголовку X-Username](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/authenticator.rb#L168-L194) [Вход через Kerberos](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/authenticator.rb#L126-L159)

В режиме прокси и при входе через Kerberos отсутствующая учётная запись создаётся автоматически. Для прокси это не происходит только при `registration` = `deny`. Новая запись получает состояние `confirmed`, если регистрация не переведена в `confirmation`. В образце `options.yml` о режиме прокси сказано, что frontend «does no further authentication», а режим LDAP помечен как официально не поддерживаемый. [Состояние автоматически созданной учётной записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/user.rb#L159-L165) [Режимы входа в options.yml](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/options.yml.example#L40-L77)

Если пользователь не определён, запрос выполняется от служебного `_nobody_` при двух условиях: в настройках включён анонимный доступ и у запроса есть заголовок `User-Agent`. [Проверка учётной записи и пользователь _nobody_](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/authenticator.rb#L213-L251)

Порт Rails должен быть доступен только через прокси, а прокси должен удалять пришедший от клиента заголовок `X-Username`. Иначе клиент войдёт под любым именем, включая `Admin` (вывод автора). Автоматическое создание учётных записей учитывают в порядке выдачи ролей: новая запись прав в чужих проектах не имеет, но может получить домашний проект.

#### Значения по умолчанию

В схеме базы у настроек экземпляра по умолчанию `anonymous` = 1, `registration` = `allow`, `allow_user_to_create_home_project` = 1. При `allow` новая учётная запись сразу получает состояние `confirmed`, а команда `register` контроллера `person` доступна без входа. Начальное наполнение базы создаёт пользователя `Admin` с паролем `opensuse` и глобальной ролью `Admin`, а также заблокированного `_nobody_`. Действующие значения настроек отдаёт `GET /public/configuration`. [Настройки экземпляра по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/structure.sql#L421-L424) [Регистрация и начальное состояние учётной записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/unregistered_user.rb#L44-L56) [Регистрация без входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/person_controller.rb#L10-L11) [Начальные роли и пользователь Admin](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/seeds.rb#L44-L64) [Маршруты /public от имени _nobody_](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/public_controller.rb#L1-L44)

При приёмке стенда меняют пароль `Admin`, выключают анонимный доступ, переводят регистрацию в `deny` или `confirmation` и решают, нужны ли домашние проекты. Иначе любой, кто достучался до OBS, получает подтверждённую учётную запись и может собирать свой код на сборочных узлах (вывод автора).

#### Роли и наследование по имени проекта

Локальные роли – `maintainer`, `bugowner`, `reviewer`, `downloader` и `reader`. Глобальные роли по начальному наполнению – `Admin` и `Staff`. Права дают только статические разрешения ролей: у `maintainer` это `change_project`, `create_project`, `change_package` и `create_package`, у `reader` – `access` и `source_access`, у `downloader` – `download_binaries`, у `Admin` – все. У `reviewer` и `bugowner` разрешений нет. [Начальные роли и пользователь Admin](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/seeds.rb#L44-L64) [Статические разрешения ролей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/seeds.rb#L66-L94) [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19)

Проверка локального права ищет роль пользователя или его группы в пакете, затем в проекте и поднимается к родительскому проекту по имени: для `A:B:C` это `A:B`, затем `A`. Поэтому сопровождающий `A` имеет права и в `A:B`. Свой домашний проект `home:<логин>` пользователь может менять и без роли, если проект не заблокирован. [Локальное право с подъёмом к родительскому проекту](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/user.rb#L590-L625) [Родительский проект по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L659-L672) [Право на свой домашний проект](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/user.rb#L892-L901)

Права на корневой проект распространяются на все подпроекты, в том числе выпускающие, поэтому разработку и выпуск стоит разносить по разным ветвям пространства имён. Роль `reviewer` права записи не даёт и подходит для группы безопасности (вывод автора).

#### Точки без входа

Обязательный вход пропускают, в частности:

- `/public/...`: работает от имени `_nobody_` при включённом анонимном доступе, иначе отвечает ошибкой «No public access is configured». Видимость проекта проверяется, затем запрос передаётся в backend;
- `GET /lastevents` и `/public/lastevents`;
- `POST /source?cmd=orderkiwirepos`, который сразу передаётся в backend;
- команды `register` и `command` контроллера `person`;
- `/about` и статистика сопровождения;
- `/trigger/...`, описанные в следующем разделе.

[Маршруты /public от имени _nobody_](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/public_controller.rb#L1-L44) [Отказ /public без анонимного доступа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/authenticator.rb#L58-L65) [Маршруты lastevents](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L728-L732) [Команды исходников без входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L14-L19) [Регистрация без входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/person_controller.rb#L10-L11) [/about без входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/about_controller.rb#L3-L4) [Статистика сопровождения без входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/statistics/maintenance_statistics_controller.rb#L3)

Для чтения отчёта о проверках (`show`) и списка обязательных проверок (`index`) отключено только требование входа, определение пользователя при этом остаётся. [Чтение отчёта о проверках без требования входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/reports_controller.rb#L4) [Список обязательных проверок без требования входа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L12)

Перечень годится как основа для правил обратного прокси и испытаний, но полным его считать нельзя: перед испытаниями его сверяют с пропусками `skip_before_action` во всех контроллерах. При выключенном анонимном доступе `/public` отвечает ошибкой, а точки, которые не определяют пользователя, остаются доступными без входа (вывод автора).

#### Токены `/trigger`

`POST /trigger/rebuild`, `/trigger/release`, `/trigger/runservice` и `/trigger/webhook` работают без обычного входа. Первые три обрабатывает `TriggerController`: токен передаётся заголовком `Authorization: Token <строка>`, для GitLab Push Hook – заголовком `X-Gitlab-Token`. Тип токена выбирается по действию: `rebuild`, `release`, иначе сервисный. Действие выполняется от имени владельца токена и с его правами, владелец должен быть активен. Токен ищется по самой строке (`find_by_string!`), то есть строка хранится в таблице `tokens` как есть. [Маршруты /trigger](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L583-L587) [Извлечение токена из заголовка](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/services/trigger_controller_service/token_extractor.rb#L12-L27) [Модель токена и тип по действию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/token.rb#L1-L35) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66)

Выпуск по токену требует права изменять пакет-источник и копирует его в цели выпуска с `trigger="manual"`. Для каждой такой цели проверяется право изменять целевой проект, при его отсутствии весь вызов завершается отказом 403. Перебор идёт через `any?` и останавливается на первой цели первого подходящего репозитория. Запрос и рецензия при этом не создаются. `/trigger/webhook` ведёт в отдельный контроллер `Services::WebhooksController`: сервисный токен выбирается по параметру `id`, а вместо строки токена проверяется HMAC-SHA1 тела запроса из заголовка `X-OBS-Signature` или `X-Hub-Signature`. Затем, если владелец активен и может изменять пакет, запускаются сервисы исходников пакета. Подпись Pagure код ищет под ключом `HTTP_X-Pagure-Signature-256`, а Rack записывает заголовки с подчёркиваниями вместо дефисов, так что этот вариант, судя по коду, не срабатывает (вывод автора, стоит подтвердить на стенде). [Выпуск по токену: права на пакет и цели с trigger manual](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L28-L69) [Webhook и проверка подписи тела](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/services/webhooks_controller.rb#L1-L48) [HMAC-SHA1 подписи webhook](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/token/service.rb#L6-L15)

Токен выпуска переносит результат в цель мимо запросов. Владельцем токена делают служебного пользователя с минимальными правами, токены выпуска для доверенных целей не выдают, а базу frontend охраняют как хранилище секретов (вывод автора).

### Границы между frontend и backend

#### Как Rails обращается к backend

`Backend::Connection` открывает к серверу исходников (`source_host:source_port`, в образце `localhost:5352`) соединение `Net::HTTP.start(host, port)` без параметров TLS и без учётных данных. Имя пользователя передаётся параметром `user` в строке запроса, например в командах `copy` и `branch`, и сервер исходников записывает его в историю ревизий как автора. Чтение может отдавать сам веб-сервер по заголовкам `X-Forward` (Apache), `X-Rewrite-URI` (lighttpd) или `X-Accel-Redirect` (nginx). [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) [Адрес сервера исходников и переадресация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/options.yml.example#L8-L25) [Команды copy и branch с параметром user](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/sources/package.rb#L91-L102) [Автор ревизии из параметра user](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L279-L282) [Передача чтения веб-серверу](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L417-L450)

Проверка прав пользователей находится только в Rails. Кто может писать в порт 5352 (с адреса, которому `$ipaccess` даёт роль `rw`, или при незаданном `$ipaccess`), может действовать от любого имени, подставив `user`, и обойти рецензии, `verify_file!` и другие проверки frontend. История ревизий поэтому не служит защищённым журналом аудита (вывод автора).

#### Доступ к backend по адресу клиента

Серверы backend проверяют не пользователя, а адрес клиента: функция `authorize` сопоставляет его с регулярными выражениями из `$ipaccess` и выдаёт роли. Если `$ipaccess` не задан, проверки нет. В образце `BSConfig.pm` роль `rw` получают localhost и адрес самого сервера (и frontend, если он задан), а строка `'.*' => 'worker'` даёт роль `worker` любому адресу. [Проверка адреса клиента по $ipaccess](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSStdServer.pm#L73-L85) [Адреса серверов и доступ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L34-L66)

Таблицы маршрутов сервера исходников и сервера репозиториев начинаются со строк `'!rw :'`, `'!- GET:'` и `'!- HEAD:'`. Первая требует `rw` для любого запроса, две другие снимают требование для GET и HEAD. Собственная пометка есть лишь у части маршрутов, например `!worker` у `/getbuildcode`, `/getworkercode`, `/putjob` и `/getbinaries` сервера репозиториев. Поэтому GET без собственной пометки, в том числе `/getsources` и `/getsignkey` сервера исходников, `$ipaccess` не проверяет. [Пометка прав в описании маршрута](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatch.pm#L102-L107) [Пометка «-» снимает требование прав](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatch.pm#L186-L189) [Выбор требования прав при разборе запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatch.pm#L213-L229) [Права по умолчанию в маршрутах сервера исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6568-L6573) [Маршруты /getsources и /getsignkey](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6657-L6664) [Права по умолчанию в маршрутах сервера репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4280-L4284) [Маршруты с ролью worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4318-L4326)

`/getsignkey` отдаёт содержимое `_signkey` проекта или ближайшего родительского проекта. В каком виде там хранится закрытый ключ, определяет внешняя программа подписи. Пакет `obs-signd` в спецификации сервера только рекомендован. В дереве OBS 2.10.34 самой программы подписи нет, есть обёртка `BSSrcServer/Signkey.pm`, которая её вызывает. [Поиск ключа вверх по проектам и /getsignkey](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L5224-L5254) [Пакет obs-signd в рекомендациях](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L133) [Алгоритм и срок ключа проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Signkey.pm#L31-L55)

`$ipaccess` защищает запись и маршруты с собственной пометкой, а с образцовым `'.*' => 'worker'` маршруты сборочных узлов открыты любому адресу. Порты 5352, 5252 и 5152 закрывают сетевым фильтром так, чтобы их видели frontend, сборочные узлы и сами серверы backend, а роль `worker` выдают подсети сборочных узлов вместо `'.*'`. Иначе любой узел сети может читать исходники закрытых проектов и обращаться к маршрутам сборочных узлов (вывод автора). Приёмочная проверка: запросы GET `/getsources` и `/getsignkey` с адреса вне доверенной сети не проходят.

#### Порт 82 и путь `/v2`

Штатный `obs-apache24.conf` слушает порт 82 и отдаёт каталог `/srv/obs/repos` с `Options Indexes FollowSymLinks` и `Require all granted`, без обращения к Rails. Путь `/v2` в виртуальном хосте порта 443 передаётся прямо в сервер исходников, на `http://localhost:5352/registry`. Маршруты `/registry/...` – это GET и HEAD, к которым `$ipaccess` не применяется. [Порт 82 с каталогом repos](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-apache24.conf#L29-L38) [Путь /v2 к серверу исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-apache24.conf#L116-L117) [Маршруты реестра контейнеров](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6753-L6759)

Роли и скрытые проекты Rails на эти каналы не распространяются. В закрытом контуре порт 82 закрывают или ставят за отдельную авторизацию, а `/v2` включают только при необходимости. Новые файлы видны на порту 82 сразу после раскладки в `repos`, ещё до хуков публикации (вывод автора). [Каталог публикации repos](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L71) [Обновление внешнего каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2144-L2177)

#### HTTP-порт сборочного узла и обновление его кода

`bs_worker` открывает HTTP-порт на всех интерфейсах. У маршрутов `PUT /build`, `/kill`, `/discard`, `/badhost`, `/sysrq` и `/logfile` нет пометок прав, и функция `authorize` для них не задана. [HTTP-маршруты сборщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3703-L3720) [Открытие порта на всех интерфейсах](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSServer.pm#L58-L91)

При назначении задания диспетчер пересчитывает MD5 каталогов `worker` и `build` на своём сервере, если с прошлого расчёта прошло больше 20 секунд, и передаёт суммы в `PUT /build` вместе с номером порта. Если сумма отличается от своей, сборочный узел скачивает код с адреса отправителя запроса (`/getworkercode` или `/getbuildcode`, архив cpio от сервера репозиториев). Новый код `bs_worker` вступает в силу после перезапуска, новый `build` используется сразу. Подписи у кода нет. При первом запуске сценарий `obsworker` получает код командой `curl …/getworkercode | cpio`. [Суммы кода в задании для сборщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L265-L283) [Обновление кода сборщика с адреса отправителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3476-L3486) [Обновление сценария build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3506-L3512) [Выдача кода архивом cpio](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3434-L3462) [Первая загрузка кода сборщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L380-L397)

Каталог `build` на сервере при установке становится символической ссылкой на `/usr/lib/build`, то есть на установленный пакет `build`, а пакет сервера требует `build >= 20200110`. Значит, на узлах исполняется версия `build` с сервера репозиториев, а не та, на которую указывает gitlink в дереве OBS. Ключи `--nocodeupdate`, `--noworkerupdate` и `--nobuildupdate` отключают обновление. [Ссылка на /usr/lib/build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/Makefile#L23) [Каталог build как ссылка](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L649-L655) [Зависимость сервера от пакета build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L105) [Ключи --hostcheck и запрета обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L553-L573)

Кто может подключиться к порту сборочного узла, может заставить его загрузить и исполнить чужой код (вывод автора). Порт узла открывают только для диспетчера, версии `bs_worker` и `build` фиксируют и сверяют на сервере репозиториев и записывают в опись среды сборки. Для узлов с неизменяемым кодом есть `--nocodeupdate`.

### Перед сборкой: исходники и метаданные

#### Сервис проекта как шлюз

Файл `_service` в служебном пакете `_project` задаёт сервисы для всех пакетов проекта. К ним добавляются сервисы проектов, связанных ссылкой на проект (если там есть пакет с тем же именем), и сервисы проекта, на который указывает `_link` пакета. Фиксация ревизии получает метку запуска сервисов и тогда, когда в самом пакете `_service` нет, но для него найдены сервисы проекта. Метка не ставится для `_project`, `_pattern`, `_product` и при переданной ревизии: при загрузке и внутренних операциях. [Сервисы проекта и связанных проектов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L462-L524) [Метка запуска сервисов при фиксации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L65-L97)

`bs_service` выполняет сначала сервисы пакета, затем проектные, пропускает режимы `localonly`, `disabled`, `manual` и `buildtime` и принимает только параметры, объявленные в описании сервиса. Параметры с пустым значением или `0` и параметр `outdir` пропускаются без проверки, `--outdir` сервер задаёт сам. Ненулевой код возврата записывает `_service_error` с выводом сервиса и прерывает остальные сервисы. Код 3 считается сбоем исполнения («remote execution error»), файл ошибки при этом не пишется. [Порядок запуска, пропуск режимов и обёртка](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L151-L172) [Только объявленные параметры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L173-L179) [Отказ сервиса и файл _service_error](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L213-L238)

Пока сервис работает, сервер исходников отдаёт планировщику ошибку `service in progress`, и пакет получает `blocked`. При отказе приходит `service error: …` или `source service failed`, пакет получает `broken`, задание сборки не создаётся. Для отказа во frontend предусмотрено событие `package.service_fail`. [Ошибка и ожидание сервиса при чтении](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L416-L459) [Ошибки сервиса в сводке для планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1364-L1390) [Состояния blocked и broken по ошибке пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L842-L868) [Событие package.service_fail](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/service_fail.rb#L1-L4)

SAST, поиск секретов, сверку хешей архивов с описью и белый список источников можно оформить сервисом проекта без правки кода OBS, причина отказа будет видна в состоянии пакета. Ограничения (вывод автора): `_project/_service` правит сопровождающий проекта, поэтому проверка от него не независима; предел времени `$service_timeout` общий для всех сервисов установки и отдельно для одного сервиса не задаётся; программа проверки не должна завершаться кодом 3. Обход через `noservice` описан ниже.

#### Изоляция сервисов

`bs_service` работает от пользователя `$bsserviceuser`, в образце это `obsservicerun`. Время каждого сервиса ограничено `$service_timeout`, по умолчанию 3600 секунд: комментарий в `bs_service` называет 7200 секунд, но значение задаёт `BSConfiguration.pm`. Прокси для сервисов задают `$proxy` и `$noproxy`. Перед программой сервиса может стоять обёртка `$service_wrapper`, для отдельного имени или для всех сразу (`*`). [Пользователь bs_service](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L52-L53) [Пользователь obsservicerun](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L77-L82) [Время сервиса по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfiguration.pm#L91) [Ограничение времени сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L200-L203) [Окружение сервиса и прокси](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L141-L149) [Порядок запуска, пропуск режимов и обёртка](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L151-L172)

Сценарий `setup_source_service_docker.sh` прописывает обёртку `call-service-in-docker.sh`. Она запускает сервис в контейнере с `--net=none`. Сеть (`--net=bridge`) получают только `download_url`, `download_src_package`, `update_source`, `download_files`, `generator_pom`, `snapcraft`, `kiwi_import`, `appimage`, `bundle_gems`, `tar_scm` и `obs_scm`. [Установка обёртки Docker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/setup_source_service_docker.sh#L105-L109) [Сервисы, которым обёртка даёт сеть](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/call-service-in-docker.sh#L42-L57) [Запуск без сети](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/call-service-in-docker.sh#L132-L138)

Анализатор с локальной базой ставится сервисом без сети. Сетевые сервисы ограничивают прокси с доступом только к внутренним зеркалам или убирают из каталога сервисов (вывод автора).

#### Приём submit и ветвление обходят сервисы цели

При принятии submit-запроса frontend копирует исходники в цель командой `copy` с `noservice=1`. С тем же параметром создаётся ветка пакета и пересоздаётся пакет разработки после приёма. При `noservice` сервер исходников не запускает сервисы, а результат прогона имитирует по присланным файлам `_service:*`; в коде это прямо названо «we fake a service run result». Метка ставится, только если в копируемом наборе уже есть `_service` или файлы `_service:*`, и сервисы проекта-цели при этом не собираются. [Принятие submit и копирование исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89) [Пересоздание пакета разработки с noservice](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L88-L94) [Ветвление пакета с noservice](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L1083-L1097) [Фиксация с параметром noservice](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L561-L572) [Запуск сервиса после фиксации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L714-L718) [Имитация прогона сервиса при noservice](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L384-L411)

Сервис проверки, поставленный в выпускающем проекте, принятых запросов не увидит, а в цель попадут файлы, которые сгенерировали сервисы проекта-источника. Проверку исходников ставят в проектах разработки и дублируют на стороне цели рецензией запроса или проверкой в среде сборки (вывод автора).

#### Проверка файла при записи

`Package.verify_file!` запрещает имена с точкой в начале и с «/», проверяет по XML-схемам `_aggregate`, `_constraints`, `_link`, `_service`, `_patchinfo`, `_channel` и `_multibuild`, а для `_link` проверяет цель с учётом прав. Для `_service` проверяются только допустимые символы в именах сервисов и параметров. Метод вызывается при записи файла через API и в веб-интерфейсе. Какие сервисы и адреса загрузки разрешены, frontend не проверяет. Служба сервисов запускает только сервисы, описанные в её каталоге, и отклоняет необъявленные параметры, кроме `outdir` и параметров с пустым значением или `0`. [Проверка файла при записи через API](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L1299-L1339) [Проверка имён сервисов и параметров](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/service.rb#L18-L34) [Права на исходные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L318-L367) [Порядок запуска, пропуск режимов и обёртка](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L151-L172) [Только объявленные параметры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L173-L179)

Здесь удобно разместить синхронную политику загрузки (белый список сервисов и адресов в `_service`, допустимые проекты-источники в `_aggregate`) с понятным отказом разработчику. Это доработка кода, и она не закроет копирование при принятии запроса и ветвление: они идут командами backend мимо `verify_file!` (вывод автора). [Команды copy и branch с параметром user](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/api/sources/package.rb#L91-L102)

#### Что проверяется при записи `_meta` и `_config`

`_config` frontend передаёт на сервер исходников после проверки права на изменение проекта. Содержимое не проверяется ни там, ни на сервере исходников: он записывает файл и отправляет уведомление `SRCSRV_UPDATE_PROJECT_CONFIG`. [Запись _config через API](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_config_controller.rb#L21-L38) [Запись _config на сервере исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2326-L2340)

В `_meta` элементы `remoteurl`, `remoteproject` и `download` может записать только администратор. Для `path` проверяется, что проект существует и не закрыт флагом `access`, для ссылки на проект – что проект без защиты чтения не ссылается на проект с выключенным `access`, для `maintains` – право записи в сопровождаемый проект. Белого списка путей, ссылок и ключей prjconf нет. [Удалённые источники только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1389-L1407) [Проверка path в репозитории](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1442-L1463) [Проверка ссылки на проект](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1422-L1440) [Проверка maintains](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1409-L1420) [Чтение и запись проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L15-L45)

Любой сопровождающий может переключить проект на двоичные репозитории другого открытого проекта экземпляра или изменить `Prefer`, `Substitute` и `Ignore` в prjconf. Жёсткий запрет требует доработки frontend или сервера исходников либо внешнего контроля: уведомление только сообщает о записи и не блокирует её (вывод автора).

#### Защита от подмены при совпадении MD5

Сервер исходников хранит файлы под именами `<md5>-<имя>`. Если загружается файл с тем же именем и MD5, что у хранимого, сравниваются их SHA-256. При расхождении фиксация останавливается критической ошибкой «Different content with same md5sum», а комментарий кода называет угрозу прямо: попытку «sneak in code». При копировании между пакетами файл обычно связывается жёсткой ссылкой. Если в целевом пакете уже лежит другой файл с тем же именем и MD5, их содержимое сравнивается побайтно, а у архивов `.obscpio` сравниваются SHA-256; при расхождении возникает та же ошибка. [Сверка SHA-256 при совпадении MD5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L154-L163) [Побайтовая сверка при копировании](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L169-L192) [Сверка SHA-256 у .obscpio при копировании](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L206-L233) [Хранение файлов исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169)

Проверка закрывает только подмену уже хранимого файла через коллизию MD5. Для доказательства состава нужна собственная опись SHA-256, а сообщение «Different content with same md5sum» в журналах backend разбирают как инцидент (вывод автора).

#### Какой файл рецепта собирается

Рецепт выбирает сервер исходников при построении сводки для планировщика. Тип берётся из `Type` действующей конфигурации, без него пакет получает ошибку «no build type defined or detected». Особые рецепты (`Dockerfile`, `snapcraft.yaml`, `appimage.yml`, `PKGBUILD` и другие) проверяются первыми. Для обычных ищется `<пакет>-<репозиторий>.<тип>`, потом `<пакет>.<тип>`, потом другие варианты имени. Если в пакете есть файл `_service`, файл, созданный сервисом (`_service:<сервис>:<имя>`), заменяет файл с тем же именем из коммита. Если рецепт не найден, пакет в этом репозитории получает `excluded`. Сборку образов KIWI можно разрешить только проектам из `$kiwiprojects`. [Тип сборки, excluded и kiwiprojects](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1597-L1619) [Выбор файла рецепта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L827-L875)

В одном пакете разные репозитории могут собираться из разных spec-файлов, а при наличии `_service` результат сервиса подменяет файл из коммита. Анализ рецепта должен брать тот файл, который выбран для каждого репозитория (вывод автора). `$kiwiprojects` ограничивает сборку образов доверенными проектами без доработки кода.

### Конфигурация сборки

#### Склейка prjconf и серверный слой

Сервер исходников склеивает prjconf всех проектов пути от самого дальнего к ближнему и перед каждым куском вставляет `%define _repository`, поэтому prjconf самого проекта идёт последним. После всех проектов дописываются фрагменты `$extraconfig` и макросы `$extramacros` тех записей, чьё регулярное выражение совпало с именем проекта. Планировщик склеивает конфигурацию в том же порядке, и `$extraconfig` у него тоже стоит последним, но секции `Macros:` он вырезает: они нужны только самой сборке. В obs-build списочные ключи накапливаются, `!имя` убирает значение, `!*` очищает список. [Склейка prjconf по пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2195-L2293) [Серверные extramacros и extraconfig](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2279-L2290) [Конфигурация в планировщике](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L1363-L1402) [obs-build: накопление списков prjconf, !имя и !* · Build.pm · 266–276](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L266-L276)

Макрос `%vendor` получает значение `obs://<obsname>/<проект>`, где проект – ближайший вверх по иерархии имён проект с собственным `_signkey`, а если такого нет, сам проект. [Макрос %vendor по ближайшему ключу](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2203-L2212)

`$extraconfig` задаёт обязательные строки (пакеты проверок, `Prefer`, `Ignore`, макросы), которые владелец проекта не отменит строкой `Support: !пакет` в своём `_config`: серверный фрагмент применяется после всех prjconf (вывод автора). От `#!BuildIgnore` в рецепте он не защищает (раздел «Проверки внутри сборки»). В образце `BSConfig.pm` эта настройка не описана. Правка prjconf базового проекта меняет сборку всех проектов, у которых он есть в пути.

#### `Required` и `Support`

Пакеты из `Required` и `Support` попадают в среду каждой сборки: так её состав считает `get_build` в obs-build. Решение о пересборке планировщик принимает по зависимостям из `get_deps`, а эта функция добавляет только `Required` и исключает из результата пакеты `Preinstall` и `Support`. Контрольная сумма входов, по которой планировщик решает о пересборке, строится по этим зависимостям. [obs-build: состав среды с Required и Support · Build.pm · 528–557](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L528-L557) [obs-build: зависимости для пересборки без Support · Build.pm · 619–652](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L619-L652) [Расчёт зависимостей пакета через get_deps](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L62-L64) [Сумма входов и режим rebuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L179-L196)

Пакет анализатора подключается ко всем сборкам репозитория одной строкой prjconf. С `Required` при режиме пересборки по умолчанию (`transitive`) обновление анализатора запускает пересборку пакетов репозитория, у которых изменились учитываемые планировщиком входы (кроме собранных по `_buildenv`), с `Support` пересборки не будет, и прежние результаты останутся непроверенными новой версией (вывод автора).

#### Раскрытие пути репозитория

`expandsearchpath` берёт все `path` самого репозитория, а дальше раскрывает только последний элемент списка: добавляет его `path`, затем путь нового последнего элемента и так далее, повторы отбрасываются. Пути промежуточных элементов не наследуются. Если репозиторий ссылается на B и C, путь B в список не попадёт, а путь C попадёт. Реализации у сервера исходников и планировщика совпадают, и тот же список используется при склейке prjconf. Для удалённого проекта `_meta` запрашивается по сети. [Раскрытие пути на сервере исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2154-L2193) [Раскрытие пути в планировщике](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L739-L768)

Опись источников зависимостей и проверку «локальности» строят по этому правилу, а не обходом всех `path` в глубину. Иначе в отчёт попадут репозитории, которых в поиске нет, или выпадут реально используемые. Порядок списка определяет, из какого репозитория возьмётся пакет с одинаковым именем (вывод автора).

#### Как вычисляется значение флага

`BSUtil::enabled` отбирает подходящие `enable` и `disable` и считает вес: +2 за указанную архитектуру, +4 за указанный репозиторий, у `disable` ещё +1. Побеждает больший вес, поэтому при равной конкретности выигрывает запрет, а `disable` с репозиторием и архитектурой (вес 7) внутри одного `_meta` перекрыть нельзя. Для флагов `build` и `useforbuild` значение проекта служит значением по умолчанию для пакета, так что `<enable/>` в `_meta` пакета включает сборку, даже если в проекте она выключена. [Расчёт значения флага](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSUtil.pm#L511-L558) [Флаги проекта build, lock, useforbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L711-L716) [Флаг build пакета с проектным значением](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L882-L892) [Флаг useforbuild пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L938-L940) [Область действия флагов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/flag.rb#L1-L46)

Выключенные на уровне доверенного проекта `build` или `useforbuild` не гарантируют результат: тот, кто правит `_meta` пакета, включит флаг обратно. Эффективные значения при приёмке изменения считают по этому алгоритму для каждой пары «репозиторий, архитектура» (вывод автора).

#### Режимы `rebuild` и `block`

Атрибут `rebuild` репозитория задаёт глубину пересборки: `transitive` (по умолчанию) реагирует на любое изменение в дереве зависимостей, `direct` – на изменение прямых зависимостей, `local` – на изменение собственных исходников, а не зависимостей. Во всех режимах пакет пересобирается и при синхронизации счётчика сборок. Атрибут `block`: `all` (по умолчанию) ждёт сборки зависимостей, `local` не ждёт пакетов из других репозиториев, `never` не ждёт зависимостей, но пакет из цикла зависимостей ждёт, пока идут сборки этого цикла. Пакет со своим `_buildenv` на изменение зависимостей тоже не реагирует. [Режимы rebuild и block](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L71-L85) [Сумма входов и режим rebuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L179-L196) [Режим direct](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L268-L271) [Ожидание зависимостей и режим block never](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L100-L123) [Режим block local](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L416-L417)

В обработчиках образов KIWI и контейнеров версии 2.10.34 условие записано как `($repo->{'block'} || '' eq 'never')`. Из-за приоритета операторов любое заданное значение `block`, в том числе `all` или `local`, отключает ожидание (вывод автора, стоит подтвердить на стенде). [Условие neverblock для образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L88) [Условие neverblock для контейнера](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Docker.pm#L96)

При `local` исправление уязвимой библиотеки не пересоберёт пакеты, которые включают её статически, при `direct` не пересоберёт те, у которых она входит в сборку не прямой зависимостью, а при `never` пакет или образ может собраться из неполного набора. Для доверенных репозиториев эти атрибуты контролируют так же, как `path` (вывод автора).

#### Ссылка на проект и `linkedbuild`

Элемент `<link project="…"/>` в `_meta` проекта делает пакеты другого проекта видимыми без копирования. Сервер исходников ищет пакет по цепочке связанных проектов, проверяет доступ к исходникам и копирует дерево, а при `vrevmode` увеличивает счётчик ревизий. Собирать ли такие пакеты, решает атрибут репозитория `linkedbuild`: `off` (по умолчанию, пакеты получают `excluded`), `localdep` (только если пакет зависит от локального) или `all` (как свои). [Пакеты из ссылки на проект](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Projlink.pm#L62-L111) [Режимы linkedbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L99-L105) [Исключение пакетов ссылки без linkedbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L871-L880) [Режим localdep](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L91-L98) [Проверка ссылки на проект](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1422-L1440)

Через ссылку на проект в доверенный проект попадают исходники, за изменениями которых его владелец не следит, а при `linkedbuild="all"` они собираются и подписываются как свои. Вместе с ними применяются и сервисы связанного проекта. Ссылки на проект включают в опись источников и проверку `_meta` наравне с `path` (вывод автора).

#### `_aggregate`

При записи `_aggregate` frontend проверяет только XML-схему. Планировщик отказывает, если защита доступа источника и цели несовместима. Источником может быть удалённый проект: тогда файлы скачиваются по его `remoteurl`. Если на сервере включена подпись и среди файлов есть подписываемые пакеты, задание помечается для подписи ключом цели. [Проверка файла при записи через API](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/package.rb#L1299-L1339) [Проверка доступа к проекту-источнику](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L116-L119) [Загрузка из удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L317-L322) [Пометка агрегата для подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L464-L467) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133)

Это ввоз чужих двоичных пакетов без сборки, которые после подписи выглядят как собственные. Нужны учёт всех пакетов с `_aggregate`, ограничение проектов-источников и сверка хешей ввезённых файлов с источником до подписи (вывод автора).

### На сборочном узле

#### Тип изоляции по умолчанию

В `/etc/sysconfig/obs-server` по умолчанию задано `OBS_VM_TYPE="auto"`. При `auto` сценарий `obsworker` выбирает KVM, если есть `/dev/kvm` и `/usr/bin/qemu-kvm`, затем Xen. Если нет ни того, ни другого, параметр ВМ не передаётся, и сборка идёт в chroot. Об этом говорит только строка «chroot» в выводе сценария. Сборочный узел сообщает диспетчеру свою песочницу, без типа ВМ это `chroot`. [Тип изоляции OBS_VM_TYPE](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/sysconfig.obs-server#L205-L212) [Выбор изоляции при auto](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L123-L146) [Сообщение о типе сборщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L355-L367) [Песочница, о которой сообщает сборщик](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L733-L734)

На узлах явно задают утверждённый тип изоляции, например `kvm`, и проверяют фактический режим при приёмке стенда и после обновлений. Переход к chroot не должен происходить незаметно (вывод автора).

#### Выбор узла по требованиям безопасности

Ограничение `<sandbox>secure</sandbox>` в `_constraints` пропускает задание только на узлы с песочницей из `$secure_sandboxes`. По умолчанию это `xen`, `kvm` и `zvm`, а chroot, emulator и lxc комментарий кода называет небезопасными. [Список безопасных песочниц](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatcher/Constraints.pm#L34-L41) [Проверка sandbox secure](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatcher/Constraints.pm#L86-L96)

Функцию `$dispatch_constraint` диспетчер вызывает для каждой пары «задание, узел» и пропускает узлы, для которых она вернула 0. Если у задания есть ограничения и его не удалось назначить свободному узлу, диспетчер время от времени сверяет его со всеми зарегистрированными узлами. Когда подходящих узлов мало или они заняты, задание ждёт, и в его состоянии может появиться пояснение «waiting for N compliant workers». В эту проверку попадают узлы, архитектура которых позволяет собрать задание, с учётом признака `nativeonly`. Если среди них подходящих нет совсем и текущее пояснение задания отличается от нового текста вместе с подсказками, диспетчер отправляет серверу репозиториев команду завершить задание с сообщением «package build was not possible» и пояснением «no compliant workers». Сервер репозиториев записывает результат `failed`, если задание ещё есть в очереди и файл его состояния пуст; при непустом состоянии (сборка, подпись, завершение) команда отклоняется. Ошибку самого запроса диспетчер только выводит как предупреждение. Подсказка `dispatch_constraint` добавляется, если эта функция отвергла все узлы. [Периодическая проверка узлов для неназначенного задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1374-L1386) [Отбор узлов по архитектуре и nativeonly при полной проверке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L720-L740) [Команда cmd=fail и перехват ошибки запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1458-L1469) [Отказ задания диспетчером: проверка задания, finished и failed](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3978-L4007) Образец в `BSConfig.pm` проверяет метку `OBS_WORKER_SECURITY_LEVEL_1`. Сценарий `obsworker` строит её из переменной `OBS_WORKER_SECURITY_LEVEL`, которую описание предлагает задавать узлам со всеми исправлениями безопасности. [Образец $dispatch_constraint](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L215-L223) [Вызов $dispatch_constraint для узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L739-L740) [Проверка всех узлов: ожидание или отказ задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L748-L789) [Переменная OBS_WORKER_SECURITY_LEVEL](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/sysconfig.obs-server#L150-L159) [Метка уровня безопасности](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L75-L77) [Передача меток узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L399-L401)

`$dispatch_constraint` задаётся на уровне установки, а не в `_constraints` пакета, который правит автор, и позволяет закрепить доверенные проекты за узлами с ВМ и актуальными исправлениями. Песочницу и метки узел сообщает о себе сам, поэтому их сочетают с сетевой изоляцией и учётом узлов. Узлы qemu по умолчанию требованию `secure` не удовлетворяют. Явно заданный `$secure_sandboxes` заменяет список по умолчанию, поэтому в нём перечисляют все доверенные песочницы. [Список безопасных песочниц](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatcher/Constraints.pm#L34-L41) Если изоляция строится на qemu и список не задан, задания с `secure` достанутся только узлам xen, kvm или zvm, а при их отсутствии полная проверка может закончиться отказом «no compliant workers» (вывод автора).

#### Сборка без root

Сборочный узел передаёт `build` ключ `--norootforbuild` для любого задания, кроме последующих шагов образов KIWI и пакетов, у которых `проект/пакет` совпадает с выражением из `$norootexceptions` (в образце строка закомментирована). В obs-build этот ключ ставит пользователя `abuild`, поэтому строка `# needsrootforbuild` в spec под OBS не действует. Образы KIWI, кроме продуктов, obs-build собирает от root независимо от ключа. [Ключ --norootforbuild и исключения](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3134) [rootforbuild для образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2976) [Образец $norootexceptions](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L180-L182) [obs-build: выбор пользователя сборки · build · 1243–1262](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build#L1243-L1262)

Рецепт пакета не может сам получить root в среде сборки. Список `$norootexceptions` – часть конфигурации сервера, его изменения контролируют как изменение политики. Образы KIWI выполняются от root, и их изоляцию проверяют отдельно (вывод автора).

#### Проверки внутри сборки

В obs-build после сборки RPM по очереди запускаются все файлы из каталога `/usr/lib/build/checks/` среды сборки, и ненулевой код любого из них завершает сборку ошибкой. Затем, если проверки не выключены ключом `--no-checks`, запускается rpmlint, но только при наличии в среде `/opt/testing/bin/rpmlint`. Его ошибка тоже даёт отказ. Ключ `--no-checks` на файлы из `checks` не влияет, а сборочный узел OBS его не передаёт. Пакет со сценарием в этом каталоге подключается ко всем сборкам строкой `Support:` или `Required:` в prjconf. [obs-build: /usr/lib/build/checks и rpmlint · build · 1421–1446](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build#L1421-L1446) [obs-build: ключ --no-checks · build · 777–779](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build#L777-L779) [obs-build: запуск rpmlint · build-recipe-spec · 200–223](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-spec#L200-L223) [obs-build: состав среды с Required и Support · Build.pm · 528–557](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L528-L557) [Вызов инструмента build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3085-L3132)

Автор spec-файла может исключить такой пакет строкой `#!BuildIgnore: пакет`. Она превращается в зависимость `-пакет`, а `get_build` убирает отрицательные зависимости уже после добавления `Required` и `Support`. [obs-build: #!BuildIgnore в spec · Build/Rpm.pm · 491–538](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L491-L538) [obs-build: состав среды с Required и Support · Build.pm · 528–557](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L528-L557)

Строки obs-build приведены по коммиту gitlink от 15.03.2017. На узлах исполняется установленный на сервере пакет `build` не ниже 20200110, поэтому поведение нужно сверить с этой версией. [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) [Зависимость сервера от пакета build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L105)

Это готовая точка для обязательной проверки собранных RPM (флаги компиляции, setuid, RPATH, состав) без доработки OBS: отказ даёт `failed`. Сценарии проверок берутся из той же среды сборки, что и проверяемый код, а автор рецепта может её отключить, поэтому `#!BuildIgnore` для пакетов проверок запрещают при приёмке изменения (вывод автора).

#### `workerhostcheck`: отказ переносит сборку

Программа `$workerhostcheck` (или ключ `--hostcheck`) вызывается до сборки с аргументом `precheck` и после неё с `succeeded` или `failed` и журналом. До сборки код 3 означает «не могу собирать ничего», 2 – «не могу собирать этот репозиторий», иной – «не могу собирать этот пакет». Для кодов 2 и иных диспетчер запоминает пару «репозиторий или пакет, узел» и ищет другой узел. [Настройка workerhostcheck](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L177-L178) [Ключи --hostcheck и запрета обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L553-L573) [Проверка узла до сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3513-L3523) [Отказ precheck и пометка узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L302-L320)

После сборки отказ обычно даёт итог `badhost`: сервер репозиториев не принимает результат, задание возвращается в очередь, журнал сохраняется в `jobs/<arch>/.logfile.badhost`. Исключение – ошибка загрузки разделяемой библиотеки или «Exec format error» в последних 10 КБ журнала: тогда сборочный узел считает сломанной сборку и сообщает `failed`. Диспетчер помечает пару «задание, сборочный узел». Когда таких пометок у задания больше `5 + 20 / N`, где N – число разных машин среди них, диспетчер передаёт `nobadhost`, и тот же отказ становится обычным `failed`. Повторный отказ на уже помеченном узле число пометок не увеличивает. Пометки снимаются через сутки. [Проверка узла после сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3841-L3854) [Итог сборки и код badhost](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3914-L3943) [Приём badhost и журнал .logfile.badhost](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2173-L2195) [Пометки badhost по заданию и узлу](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L645-L656) [Число отказавших узлов для задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L285-L292) [Предел попыток 5 + 20 / число узлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L226-L237) [Передача nobadhost](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L285-L292) [Снятие пометок через сутки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1415-L1422)

Механизм годится для контроля исправности узла (исправления, место, целостность образа ВМ), но не для отказа пакету: отказ гоняет задание по узлам, пока не набрано нужное число пометок, а при малом числе узлов задание может ждать снятия пометок. Каталог `.logfile.badhost` включают в мониторинг (вывод автора).

#### `_buildenv`: опись среды сборки

Для обычных сборок (кроме KIWI, последующих шагов и дельта-сборок) сборочный узел записывает в `OTHER/_buildenv` каждую скачанную двоичную зависимость с проектом и репозиторием, откуда она получена, и `hdrmd5` (MD5 заголовка пакета), если он известен. [Опись среды сборки outbuildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2930-L2944) [Запись зависимости с hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2403-L2408) [Файл OTHER/_buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3249-L3251)

Если `_buildenv` или `_buildenv.<репозиторий>.<архитектура>` лежит в исходниках пакета, работает другая ветвь. У каждой зависимости в описании требуется `hdrmd5`, пакет ищется по имени и `hdrmd5` во всех репозиториях текущего пути сборки, проект и репозиторий из описания при этом не сверяются. Если хотя бы одного пакета нет, сборка завершается ошибкой. Список зависимостей в выходном `_buildenv` такой сборки остаётся пустым. Для KIWI входной `_buildenv` запрещён. Команда `collectbuildenv` для каждого репозитория пакета берёт первый элемент его раскрытого пути, который совпадает с репозиторием исходного пакета или с целью выпуска из него, и забирает `_buildenv` сборок исходного пакета по архитектурам. Репозиторий без такого совпадения пропускается. Если архитектуры или описи нет, вместо неё записывается `_buildenv` с ошибкой, прочие сбои запроса прерывают команду. Если не сформировано ни одного описания, включая описания с ошибкой, команда завершается ошибкой. Запасной `_buildenv` содержит только ошибку. [Сборка по _buildenv из исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2562-L2571) [Сборка по _buildenv: hdrmd5 и поиск пакетов в пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2111-L2159) [Отказ при недостающем пакете из _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2193-L2195) [Команда collectbuildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6612) [collectbuildenv: исходные репозитории, цели выпуска и _buildenv по архитектурам](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3696-L3751) [BuildEnv.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/BuildEnv.pm#L18-L166)

Выходной `_buildenv` – источник сведений о среде сборки и основа повторной сборки на тех же входах для проверки воспроизводимости. Перед использованием проверяют, что список зависимостей не пуст, у каждой есть `hdrmd5`, а в описи нет ошибки. `hdrmd5` не заменяет SHA-256 файла, поэтому для доказательной описи хеши файлов добавляют отдельно (вывод автора).

### Подпись

#### Ключи проектов и их наследование

Ключ подписи проекта лежит в файлах `_signkey` и `_pubkey` служебного каталога проекта. Команда `createkey` создаёт его программой подписи с параметрами `rsa@2048` и `800` (срок действия). Поиск ключа идёт от проекта вверх по пространству имён (`A:B:C`, `A:B`, `A`), и подпись ставится найденным ключом. При `enforce_project_keys` ключ создаётся при записи `_meta` проекта, только если ни у проекта, ни у его родителей ключа нет, и в этом же режиме удалить ключ нельзя, если выше по дереву ключа нет. Значит, подпроекты по умолчанию подписываются ключом родителя. [Создание ключа проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1795-L1812) [Алгоритм и срок ключа проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Signkey.pm#L31-L55) [Поиск ключа вверх по проектам и /getsignkey](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L5224-L5254) [Запрос ключа проекта перед подписью](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L361-L376) [enforce_project_keys](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfiguration.pm#L59-L61) [Автоматический ключ при записи _meta](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1888-L1892) [Удаление ключа проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1830-L1847)

Тот, кто вправе создать подпроект под проектом с ключом, получает пакеты, подписанные ключом родителя (вывод автора). Для доверенного канала нужен отдельный ключ выпускающего проекта, подпроекты под ним создаёт только администратор, а при проверке поставки сверяют не только подпись, но и проект-источник по описи.

#### Ключ установки по умолчанию

Функция `prepare_obssigner` в `setup-appliance.sh` раскомментирует `$sign = "/usr/bin/sign"` и ставит на `/usr/bin/sign` бит setuid. Если ключа нет, она создаёт ключ экземпляра RSA 2048 с подключом ELG-E 2048 без срока действия и без пароля (комментарий ключа «key without passphrase»). В `/etc/sign.conf` дописываются сервер `127.0.0.1`, `allowuser: obsrun`, `allow: 127.0.0.1` и каталог фраз с пустым файлом для этого ключа. Строку `$forceprojectkeys = 1` функция тоже пытается включить, но в шаблоне `BSConfig.pm` такой закомментированной строки нет, и замена не срабатывает. Тогда действует настройка экземпляра `enforce_project_keys`, по умолчанию выключенная. [Ключ по умолчанию при установке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/setup-appliance.sh#L541-L593) [enforce_project_keys](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfiguration.pm#L59-L61) [enforce_project_keys по умолчанию выключен](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/structure.sql#L429)

Такой ключ не годится как корень доверия канала. Его заменяют ключом с паролем и сроком действия, хранят в отдельной службе подписи или аппаратном модуле, а длину 2048 и бессрочность учитывают в политике ключей (вывод автора). Сверка этих строк конфигурации входит в аудит стенда.

#### Отказ программы подписи

В образце `BSConfig.pm` подпись выключена: строка `$sign` закомментирована. Если программа подписи завершилась с ошибкой, `bs_signer` для RPM проверяет пакет командой `rpm --checksig --nosignature` и при повреждении отправляет задание на пересборку. Итог `failed` (состояние `finished`) задание получает только при сообщении «Need RSA key for openssl sign» и при части сбоев подписи файлов внутри архива `.cpio.rsasign`. В остальных случаях событие возвращается в очередь и обрабатывается снова, а задание остаётся в `signing`. [Внешний инструмент подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L157-L163) [Ошибка программы подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L468-L477) [Обработка ошибки подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L490-L522) [Подпись файлов в архиве .cpio.rsasign](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L255-L288) [Результат подписи и событие](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L579-L594) [Возврат события в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSStdRunner.pm#L105-L129)

Обёртку вокруг программы подписи, которая подписывает только допущенное, сделать можно, но отказ будет выглядеть как зависшее `signing` с повторами, а не как понятное решение. Подпись ставится сразу после сборки или агрегации, до публикации и до проверок репозитория. Проверенная подпись подтверждает использование соответствующего ключа (его ищут по проекту и его родителям), но не то, где пакет собран и прошёл ли он проверки: готовый RPM из `_aggregate`, в том числе из удалённого проекта, и результат выпуска могут быть подписаны без пересборки. Происхождение пакета, место сборки и прохождение проверок устанавливают отдельно. Долгое `signing` отслеживают как признак сбоя, а для допуска используют отдельный ключ выпуска (вывод автора).

### Запросы, выпуск и сопровождение

#### Рецензенты по умолчанию

При создании запроса рецензентами становятся пользователи и группы с ролью `reviewer` в целевом пакете и в целевом проекте. Если автор не может изменять исходный пакет или проект, рецензию получает и источник. Это правило отключает атрибут `OBS:ApprovedRequestSource` у источника, а для `maintenance_release` оно не действует. При хотя бы одной новой рецензии запрос переходит в `review`. Для новой рецензии предусмотрено событие `request.review_wanted`. [Подготовка нового запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L901-L925) [Рецензенты по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L283-L345) [Поиск роли reviewer](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L350-L365) [Добавление рецензий и состояние review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L935-L956) [Событие request.review_wanted](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/review_wanted.rb#L1-L4)

Атрибут `OBS:RejectRequests` у целевого проекта или пакета отклоняет запросы с текстом из первого значения, а дополнительные значения ограничивают типы запросов. Оба атрибута по начальному наполнению меняет только `Admin`. [Атрибут OBS:RejectRequests](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L758-L789) [Тип атрибута ApprovedRequestSource](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/seeds.rb#L103-L104) [Тип атрибута RejectRequests](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/seeds.rb#L143-L144)

Группа безопасности с ролью `reviewer` в выпускающем проекте получает рецензию в каждом запросе, а бот анализатора закрывает её через API. Без `force` запрос не принимается, пока рецензия открыта. Прямую запись в пакет этот путь не закрывает: при загрузке файла проверяется только право изменять пакет (вывод автора). [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [Права на исходные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L318-L367)

#### Обязательные проверки и обычный запрос

Для запроса список обязательных проверок берётся из целевых проектов. Проверка смены состояния запроса к нему не обращается: в ней проверяются состояние `review`, параметр `force` и права. Значит, недостающая или проваленная обязательная проверка не мешает принять обычный запрос и блокирует только расчёт состояния staging (вывод автора). [Требования к запросу по целевым проектам](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L1120-L1122) [Проверка смены состояния запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L299-L369) [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183)

Вне staging обязательная проверка – только индикатор. Остановить приёмку могут staging, рецензия группы безопасности или доработка проверки смены состояния (вывод автора).

#### Какая ревизия принимается

Ревизия источника закрепляется в действии запроса, если её указал автор или если запрос создан с параметром `addrevision`: тогда в действие записывается текущий `srcmd5`. Для `maintenance_release` с `_patchinfo` параметр `addrevision` ревизию автоматически не закрепляет, чтобы метаданные обновления можно было менять. Явно указанная ревизия сохраняется: при принятии `maintenance_release` её сверяют с текущим `srcmd5` источника и при расхождении отказывают с ошибкой `SourceChanged`. При принятии submit ревизия передаётся в копирование как `orev`, без неё копируется состояние источника на момент принятия. [Параметры addrevision и ignore_build_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/request_controller.rb#L143-L152) [Закрепление srcmd5 источника](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L864-L884) [Сверка закреплённой ревизии при принятии maintenance_release](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L101-L110) [Принятие submit и копирование исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89)

Закреплённая ревизия видна в XML запроса как атрибут `rev` элемента `source` действия, а в событиях – как поле `sourcerevision`. [Ревизия источника в XML запроса: source/@rev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L185-L188) [Ревизия источника в событиях: sourcerevision](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L222-L227)

Рецензия ботом имеет силу только для закреплённой ревизии. Бот отклоняет запросы без `source/@rev` в действии или проверяет именно эту ревизию, иначе между проверкой и принятием источник можно изменить (вывод автора).

#### `approve` и `accept_at`

Команда `approve` разрешена для запроса в состоянии `review` тому, кто вправе его принять. Права проверяются с `force`, то есть без учёта открытых рецензий, и команда записывает `approver`. Когда принята последняя рецензия, ставится задание автопринятия, и запрос принимается от имени утвердившего, если `accept_at` не задан (иначе от имени автора, см. ниже). [Команды setacceptat и approve](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/request_controller.rb#L216-L245) [Команда approve](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L660-L686) [Последняя рецензия и автопринятие](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L732-L744)

`accept_at` задаётся при создании (автор должен иметь право принять запрос) или командой `setacceptat`. Раз в час Clockwork ставит задания для запросов в `new` и `review` с наступившим `accept_at`. Запрос принимается от имени автора обычной сменой состояния без `force`. Если к сроку рецензии не закрыты, проверка отказывает («Request is in review state»), и запрос переходит в `revoked` с комментарием «Permission problem». При исчезнувшей цели он тоже отзывается, при прочих ошибках отклоняется. Если у запроса есть `approver`, в состоянии `review` автопринятие ждёт рецензий. Если заданы и `approver`, и `accept_at`, после закрытия последней рецензии задание автопринятия ставится сразу, не дожидаясь срока, и запрос принимается от имени автора, а не утвердившего. [Подготовка нового запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L901-L925) [Запросы с наступившим accept_at](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L40) [Постановка заданий автопринятия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L117-L121) [Ежечасный запуск автопринятия](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L43-L46) [Автопринятие и его исходы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L864-L894) [Последняя рецензия и автопринятие](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L732-L744) [Проверка смены состояния запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L299-L369)

Ни `approve`, ни `accept_at` открытые рецензии не обходят. Но `accept_at` без `approve` отзывает запрос без решения рецензентов, если бот не успел к сроку (при заданном `approver` запрос в `review` ждёт), поэтому мониторинг отличает отзыв с «Permission problem» от отзыва автором (вывод автора).

#### Цели выпуска

В схеме 2.10.34 у атрибута `trigger` цели выпуска два значения. `manual` означает выпуск по команде, `maintenance` – однократный выпуск по `maintenance_release`, после которого значение снимается. `allsucceeded` закомментирован как неподдерживаемый. Команды выпуска проекта и пакета (`cmd=release`) без явной цели берут цели с `manual` и `maintenance` и проверяют право записи в целевой проект, цели без атрибута они пропускают. Выпуск по токену учитывает только `manual`. Команда выпуска пакета с явно указанными `target_project`, `target_repository` и `repository` атрибут `trigger` не смотрит: она проверяет право изменять цель и наличие репозиториев. При создании `maintenance_release` с автоматическим раскрытием целей OBS берёт только проекты, в которые ведёт цель с `trigger="maintenance"`. При принятии результаты копируются во все цели репозиториев инцидента, ведущие в целевой проект, а `trigger="maintenance"` снимается у всех целей с этим значением в репозиториях инцидента, в том числе ведущих в другие проекты. [Раскрытие целей maintenance_release по trigger maintenance](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L654-L656) На время копирования планировщик целевого проекта приостанавливается. Ограничения на то, из каких проектов можно выпускать в цель, нет. [Значения trigger цели выпуска](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L107-L114) [Проверка целей выпуска проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L573-L594) [Выпуск проекта по целям](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1124-L1144) [Выпуск пакета в явно указанную цель](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L1007-L1044) [Выпуск по токену: права на пакет и цели с trigger manual](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L28-L69) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) [Копирование в цели при maintenance_release и снятие trigger](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L178-L196) [Отношение ReleaseTarget](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/release_target.rb#L1-L5)

При выпуске результат копируется без пересборки, но с параметром `resign`. Если на сервере включена подпись и среди файлов есть RPM, ISO или `.sha256`, задание передаётся `bs_signer` для повторной подписи ключом целевого проекта, найденным по правилам раздела «Ключи проектов и их наследование». В ISO `bs_signer` меняет только встроенные заготовки: файлы `.asc` размером 2048 байт и `.key` размером 8192 байт с особой меткой в начале. После замены он пересчитывает контрольную сумму в заголовке образа, если там записан тег `md5sum`, `sha1sum` или `sha256sum`; если заготовок нет, образ не меняется. Для файла `<образ>.iso.sha256` размером не больше 64 КБ `bs_signer` перед подписью пытается пересчитать сумму образа: заменяется только строка вида «64 знака суммы, два пробела, необязательный путь и имя образа», а записанная иначе сумма остаётся прежней. Перед подписью `bs_signer` пытается снять у RPM прежнюю подпись командой `rpm --delsign`, при неудаче пишет только предупреждение. При заданном `setrelease` подходящие под шаблоны имена файлов меняются, а при выпуске обновления с `setupdateinfoid` идентификатор в имеющемся `updateinfo.xml` заменяется. [Копирование при выпуске с resign](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L235) [Замена идентификатора в updateinfo.xml и переименование файлов при setrelease](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2475-L2499) [Повторная подпись скопированного результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2561-L2576) [Снятие прежней подписи RPM перед новой](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L425-L442) [Подпись ISO: замена заготовок .asc и .key, пересчёт суммы образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L159-L250) [Пересчёт суммы ISO в файле .sha256](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L291-L311) [Пересчёт суммы только для файлов *.iso.sha256](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L457-L458)

Цель выпуска удобна для SCA и проверки происхождения: проверять можно уже собранный результат, без пересборки. Но байты опубликованного файла из-за новой подписи и переименования могут отличаться от проверенных, поэтому SHA-256 фиксируют до и после выпуска, а итоговую проверку проводят по подписанному набору в цели. Выпустить в доверенный проект может любой, у кого есть право записи в него. Список допустимых источников и обязательная проверка перед выпуском требуют внешнего контроля или доработки (вывод автора).

#### Проекты-инциденты и `maintenance_release`

Инцидент – временный проект вида `maintenance_incident` с именем `<проект сопровождения>:<номер>`, номер берётся из счётчика в базе. При создании в нём выключены сборка и публикация, по запросу выключается и `access`. Роли копируются из проекта сопровождения, недостающий `bugowner` назначается из текущего пользователя. [Создание проекта-инцидента](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/maintenance_incident.rb#L12-L47) [Номер инцидента](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/maintenance_incident.rb#L49-L68)

При создании `maintenance_release` с пакетом `_patchinfo`, если целевой пакет не указан явно и OBS раскрывает цели сам, проверяется сборка проекта-инцидента: репозитории не `dirty` и находятся в состоянии `published` или `unpublished`, указанные значения `versrel` одного пакета в пределах репозитория совпадают (записи без `versrel` пропускаются), а для первой архитектуры каждого репозитория, где `_patchinfo` не исключён из сборки, есть его двоичные результаты и последняя сборка соответствует текущим исходникам. Состояние `broken` у `_patchinfo` на этой архитектуре даёт отказ. Если обход завершился без успешной проверки хотя бы одного `_patchinfo`, например все они исключены из сборки, возникает ошибка `MissingPatchinfo`. Проверка пропускается, если запрос создан с параметром `ignore_build_state` или с явно заданным `target_package`. После проверки прав исходные пакеты (кроме `_patchinfo`) или весь проект блокируются флагом `lock`. При принятии проект-инцидент блокируется целиком (по коду уже при первом принятом действии), а его опубликованные пакеты удаляются. [Проверка сборки перед maintenance_release](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L495-L545) [Проверка сборки _patchinfo по последней ревизии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L413-L426) [Отказ MissingPatchinfo без проверенного _patchinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L630-L632) [Раскрытие целей и пропуск при заданном target_package](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action.rb#L795-L830) [Параметры addrevision и ignore_build_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/request_controller.rb#L143-L152) [Блокировка источника при создании запроса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L142-L160) [Приёмка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65)

Блокировка запрещает менять исходники инцидента после создания запроса (при поштучной блокировке – кроме `_patchinfo`), но хеши двоичных результатов в запросе не фиксируются: при принятии копируется то, что лежит в каталоге результатов в этот момент. Поэтому результаты проверяют в инциденте до выпуска, например ботом-рецензентом в целевом проекте обновлений, а затем сопоставляют опись проверенных файлов с выпущенным набором с учётом переименования и новой подписи. Запросы с `ignore_build_state` или явным `target_package` запрещают политикой или отслеживают в журнале запросов (вывод автора).

### Публикация

#### Точки публикатора и их порядок

Порядок работы `bs_publish` для репозитория такой:

1. `$publisher_compile_content_hook` вызывается при сборе списка файлов и добавляет файлы из каталога `.add`. Его ошибка только пишется в журнал.
2. Файлы раскладываются во внешний каталог `repos`.
3. Если для репозитория задана `$publishprogram`, она запускается в отдельном процессе вместо построения метаданных. Родительский процесс сразу возвращается, и репозиторий получает состояние `published`, пока программа ещё работает. Её ошибка прерывает только дочерний процесс. Перед следующей публикацией того же репозитория проверяется блокировка `.pplock`, и при срабатывании проверки публикация откладывается на 60 секунд. Функция `check_publish_prg_running` записана так, что срабатывает, когда блокировку удалось взять без ожидания; фактическое поведение стоит проверить на стенде.
4. `sync_to_stage` передаёт репозиторий на `$stageserver` (`rsync://` или `script:/путь`). Ошибка rsync или сценария прерывает публикацию.
5. `$unpublishedhook` получает список удалённых файлов, его ошибка только пишется в журнал.
6. `$publishedhook` получает список изменённых файлов. Его ошибка прерывает публикацию до уведомления, повтор назначается через 60 секунд. Уже переданные на stage-серверы файлы при этом остаются там.
7. Отправляется уведомление `REPO_PUBLISHED`.

[publisher_compile_content_hook](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1756-L1768) [Обновление внешнего каталога](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2144-L2177) [publishprogram в отдельном процессе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2600-L2612) [Метка publishprog_done](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2706-L2707) [Проверка блокировки внешней программы публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2816-L2828) [Повтор публикации и внешняя программа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2894-L2918) [Передача на stage-серверы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1427-L1485) [Синхронизация, хуки и REPO_PUBLISHED](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2720-L2762) [Уведомление REPO_PUBLISHED](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2748-L2760)

Хуки задаются для `проект/репозиторий` или по регулярному выражению. `$publishredirect` переносит каталог публикации выбранных репозиториев в другое место, в том числе через функцию на Perl. Значение может быть массивом: первый элемент задаёт каталог, четвёртый – собственные stage-серверы этого репозитория. Общий `$stageserver` применяется, если в пути каталога встречается `$extrepodir`, за ним «/» и непустой остаток пути. Регулярное выражение не привязано к началу строки, поэтому при `$extrepodir`, равном `/srv/obs/repos`, подходит и каталог `/archive/srv/obs/repos/P/R`, хотя он лежит вне `repos`. Для `rsync://` синхронизируется тогда подкаталог `P/R` внутри `repos`, а не перенесённый каталог. Сценарию `script:` передаются `проект/репозиторий` и `P/R`, а откуда брать файлы, решает сам сценарий. Если вхождения нет, `sync_to_stage` молча возвращается, сценарий не вызывается, а публикация продолжается до `REPO_PUBLISHED`. При публикации сценарию из четвёртого элемента вместо подкаталога передаётся `.`, при удалении – только `проект/репозиторий`, поэтому репозиторий он определяет по первому аргументу. В образце `BSConfig.pm` `$stageserver` закомментирован, остальные настройки не описаны. [$publishredirect и stage-серверы в составном значении](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSUrlmapper.pm#L64-L98) [sync_to_stage без синхронизации вне $extrepodir](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1447-L1459) [Образец $stageserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L151-L153)

Ни одна точка не мешает файлам появиться в локальном `repos`. Шлюз перед внешней выдачей можно построить штатными средствами: публикация во внутренний каталог через `$publishredirect` и перенос на сервер раздачи сценарием `script:` после сверки описи и подписей. Если внутренний каталог лежит вне `repos`, сценарий задают четвёртым элементом значения `$publishredirect`, а при приёмке проверяют, что он действительно вызывается. Отказ сценария останавливает публикацию и `REPO_PUBLISHED`. `$publishedhook` видит уже синхронизированный набор и подходит для регистрации выпуска и передачи в хранилище доказательств. Состояние `published` при `$publishprogram` не доказывает, что программа отработала (вывод автора).

### События и учёт

#### Шина RabbitMQ во frontend

Каждый класс событий frontend после фиксации записи в базе вызывает `send_to_bus`. Тот публикует полезную нагрузку в RabbitMQ с ключом `<amqp_namespace>.<ключ события>`, по умолчанию с префиксом `opensuse.obs`. Публикация выполняется, только если в `options.yml` задан `amqp_options`. Среди ключей есть `package.commit`, `package.service_fail`, `repo.build_finished`, `repo.published`, `repo.packtrack` и `request.review_wanted`. При обрыве соединения публикация повторяется один раз, кроме случая, когда после предыдущего обрыва ещё не было успешной обычной отправки. Прочие ошибки пишутся в журнал и передаются в Airbrake, отложенной повторной отправки нет. В `send_to_bus` версии 2.10.34 видимость проекта не проверяется. Это отдельный путь, не связанный с модулем RabbitMQ в backend из справочника модулей. [Отправка события после фиксации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/base.rb#L76-L85) [send_to_bus](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/base.rb#L271-L274) [Публикация в RabbitMQ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/rabbitmq_bus.rb#L1-L24) [Префикс ключей шины](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/configuration.rb#L86-L88) [Параметры шины в options.yml](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/options.yml.example#L164-L184) [Событие package.commit](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/commit.rb#L1-L4) [Событие package.service_fail](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/service_fail.rb#L1-L4) [Событие repo.build_finished](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/repo_build_finished.rb#L1-L4) [Событие repo.published](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/repo_published.rb#L1-L4) [Событие repo.packtrack](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/packtrack.rb#L1-L9) [Событие request.review_wanted](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/review_wanted.rb#L1-L4) [Подключаемый модуль RabbitMQ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/plugins/notify_rabbitmq.pm#L18-L67)

Шина подходит для запуска анализаторов и передачи событий в SIEM без правки OBS, но она асинхронна и не гарантирует доставку. Решение принимают по повторно прочитанному состоянию, а бот периодически сверяется с API. События закрытых проектов уходят в шину без фильтра, поэтому доступ к брокеру ограничивают так же, как к самим проектам (вывод автора).

#### Учёт выпущенных пакетов

Событие `repo.packtrack` («Binary was published») ставит задание в очередь `releasetracking`, и оно обновляет таблицу `binary_releases`. В ней по репозиторию хранятся имя, epoch, версия, релиз, архитектура, `disturl`, время сборки, выпуска и устаревания, исходный пакет, носитель (`medium`, `on_medium_id`) и `updateinfo`. Поиск выполняется через `/search/released/binary`. Поле `binary_id` может содержать `hdrmd5` пакета (MD5 заголовка RPM) или идентификатор образа контейнера, но заполняется не всегда. Контрольной суммы всего файла в таблице нет. [Событие repo.packtrack](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/event/packtrack.rb#L1-L9) [Задание учёта выпущенных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/update_released_binaries_job.rb#L1-L11) [Обновление таблицы binary_releases](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/binary_release.rb#L20-L30) [Таблица binary_releases в схеме базы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/structure.sql#L174-L207) [binaryid: hdrmd5 или imageid, если известны](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2397-L2426) [Поиск выпущенных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L701-L702)

Публикатор отправляет такие данные, только если задан `$packtrack` и проект имеет вид `maintenance_release` или репозиторий подходит под выражения из списка. В образце `BSConfig.pm` список пуст, то есть учёт включён только для проектов выпуска обновлений. [Условие учёта выпущенных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1685-L1687) [Учёт выпуска по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L112-L113)

Это штатная опись того, что, когда и из какого пакета выпущено в репозиторий и на носитель. На неё можно опереться при подготовке SBOM, разборе уязвимостей и аудите. Хешей файлов в ней нет, поэтому её дополняют SHA-256 из опубликованных метаданных, а для других проектов расширяют `$packtrack` (вывод автора).

### Внешние источники

#### Download on Demand

Элемент `download` в описании репозитория содержит `url`, `repotype`, необязательные `master` (`url`, `sslfingerprint`) и `pubkey`. Для форматов susetags, rpm-md и deb `bs_dodup` при изменении метаданных сверяет их с мастер-зеркалом, если оно задано и отличается от основного адреса, и проверяет подпись (для rpm-md это `repomd.xml.asc`) только при заданном `pubkey`: без ключа функция проверки подписи сразу возвращается. Обработчики форматов arch и mdk ни сверки с мастером, ни проверки подписи не вызывают. [Обработчики arch и mdk без сверки с мастером и подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L342-L375) С ключом обязательны и контрольные суммы primary-файла и файла модулей. Скачивая пакет, сервер репозиториев сверяет его контрольную сумму, если она известна из метаданных и установленная библиотека BSSolv умеет её проверять, и совпадение имени, epoch, версии, релиза и архитектуры. Записать `download` в `_meta` может только администратор. [Элемент download](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L46-L58) [Сверка с мастером и проверка подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L172-L192) [Загрузка метаданных rpm-md](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L228-L251) [Сверка скачанного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L161-L176) [Удалённые источники только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1389-L1407) [Проверка данных внешнего источника](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L103-L138)

Без `pubkey` подпись метаданных не проверяется. Контрольные суммы файлов метаданных, если они указаны, и пакетов, если сумма известна из метаданных и BSSolv умеет её проверять, сверяются с метаданными, полученными с того же зеркала. Целостность внешних пакетов тогда держится на транспорте, а для susetags, rpm-md и deb с отдельным `master` ещё и на сверке метаданных с мастер-зеркалом. Для доверенных проектов DoD запрещают или требуют формат с проверкой подписи и ключ в каждом описании, а при работе через зеркала ещё и `master` с отпечатком TLS. Отсутствие `pubkey` проверяется автоматически по метаданным проектов (вывод автора).

#### Interconnect и лента `lastevents`

Удалённая OBS читает данные через `/public/...` (раздел «Точки без входа»). Изменения удалённой стороны планировщик получает из ленты `lastevents`, и события проектов с выключенным `access` в неё не попадают. Проекты с `remoteurl` и `remoteproject` создаёт только администратор, но через них и через `_aggregate` из удалённого проекта в сборку приходят чужие исходники и пакеты. [Маршруты /public от имени _nobody_](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/public_controller.rb#L1-L44) [Маршруты lastevents](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L728-L732) [Лента lastevents без закрытых проектов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L5555-L5570) [Удалённые события](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventSource/RemoteWatcher.pm#L17-L84) [Удалённые проекты и конфигурация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L139-L196) [Удалённые источники только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1389-L1407) [Загрузка из удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L317-L322)

В закрытой установке анонимный доступ выключают, если другие экземпляры OBS не должны читать проекты, и проверяют, что `/public` извне не отвечает. Проекты с `remoteurl` заводят только по согласованию (вывод автора).

<a id="options"></a>

## Какие части OBS дорабатывать

Выбор зависит от того, где команда вправе ограничить доступ к выпуску. Если все клиенты могут получать поставку через управляемую точку, начать стоит с интеграции. Если условие должно исполняться внутри любого экземпляра OBS при любом пути выпуска, придётся изменить части платформы и сопровождать изменения при обновлении.

### От внешней интеграции к изменениям OBS

Предлагаемое решение. Это карта выбора уровня доработки. Более глубокое изменение имеет смысл, когда сформулирован конкретный путь, который остался без контроля.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/options.mmd)

```mermaid
flowchart LR
  target["Цель контроля<br/>Что запрещаем"]
  ext["Внешняя граница<br/>Служба допуска"]
  access["Канал и зеркало<br/>Активная версия"]
  stage["Штатный staging<br/>Проверки и review"]
  rails["Изменение Rails<br/>Полномочие и проверка"]
  cmd["Пути выпуска<br/>release и копии"]
  backend["Изменение backend<br/>Внутренние границы"]
  sched["Планировщик<br/>Ввод в :full"]
  pub["Публикатор<br/>Передача набора"]
  target -->|"раздача"| ext
  ext -->|"контроль"| access
  target -->|"приёмка"| stage
  stage -.->|"мало прав"| rails
  rails -->|"команды"| cmd
  stage -.->|"внутри OBS"| backend
  backend -->|"входы"| sched
  sched -->|"отбор"| pub
  click access "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498"
  click stage "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183"
  click rails "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24"
  click cmd "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L997-L1045"
  click backend "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32"
  click sched "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525"
  click pub "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786"
```

| Элемент | Назначение и основание |
|---|---|
| Цель контроля · Что запрещаем | Отдельно сформулировать вопрос о приёмке, использовании зависимости и выдаче файлов. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Внешняя граница · Служба допуска | Применять, когда управляется вся выдача. Для начала пилота изменения исходного кода OBS не нужны. [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |
| Канал и зеркало · Активная версия | Переключается только разрешённый набор, защищённый от подмены. Нужен контроль всех писателей. [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) |
| Штатный staging · Проверки и review | Принимать групповой набор только после обязательных проверок нужной архитектуры. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) |
| Изменение Rails · Полномочие и проверка | Если не хватает гранулярности, предусмотреть проверку предмета, версии и издателя в общем слое операций. [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Проверка прав в целях](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L342-L402) |
| Пути выпуска · release и копии | Охватить ручные действия, токены и обслуживание. Проверить перенос в закрытую цель. [Выпуск пакета в указанную цель](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L997-L1045) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66) |
| Изменение backend · Внутренние границы | Требуется, если внешнее ограничение не защищает внутреннее использование или узел имеет самостоятельную выдачу. [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) |
| Планировщик · Ввод в :full | При необходимости обеспечить допуск до использования пакета доверенными целями. Не блокировать цикл сетевым ожиданием. [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) |
| Публикатор · Передача набора | Изменение формата выдачи не решает вопрос прямого чтения результатов. Проверить повторное событие и откат. [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) |

| Вариант | Что добавить | Что действительно контролирует | Ограничение и стоимость сопровождения |
|---|---|---|---|
| Внешняя интеграция | Закрытые проекты, внешняя CI, хранилище, служба решения и переключение канала | Выдачу в управляемом канале и приёмку разрешённых входов | Нужен контроль всех читателей и писателей. Патчей upstream нет, но появляются свои операционные сервисы |
| Штатное согласование OBS | Рецензент, submit, staging, обязательные имена и отчёты | Приёмку через настроенный процесс staging | Требуется управление ролями. Не останавливает любой путь публикации |
| Доработка Rails | Отдельная роль для отчётов, проверка решения в операциях изменения и выпуска, история решений | Авторизованные переходы API и Web UI, включая общую модель команд | Нужны миграции и тесты каждого пути. Прямой backend и выдача ранее подготовленных файлов остаются отдельными границами |
| Изменение планировщика | Политика допуска зависимости до учёта в `:full` | Попадание недоверенного входа в последующие сборки | Высокая связанность. Ошибка может заблокировать зависимые проекты или вызвать повторы |
| Изменение публикатора | Проверка перед формированием или передачей конкретного набора | Выбранные пути выдачи, проходящие через этот обработчик | Не закрывает чтение `/build` и независимые зеркала. Нужна поддержка разных форматов и повторов |

Оценка стоимости сравнительная. Денежная оценка и сроки потребуют сведений о количестве проектов, целях выпуска, допустимой задержке и имеющейся инфраструктуре. [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

### Инженерная карта изменений

| Цель | Начать чтение кода | Что проверить в регрессии |
|---|---|---|
| Выделить полномочие на запись одного результата | [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) | Издатель отчёта не меняет чужую проверку, права, список обязательных имён или код |
| Запретить приёмку с устаревшим отчётом | [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [Проверка прав в целях](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L342-L402) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) | Между постановкой в очередь и выполнением изменились ревизия или полномочия |
| Связать каждую цель со своим отчётом | [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Проверки внутри выбранных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570) [Идентификатор сборки для архитектуры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository_architecture.rb#L8-L15) [Идентификатор опубликованного набора](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L256-L259) | У двух архитектур разные поколения. Старый ответ не становится текущим |
| Учесть преобразования дерева | [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) [Варианты одного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Multibuild.pm#L81-L123) [Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037) | При неизменном Git-коммите изменился вход сервиса или вариант сборки |
| Ограничить использование ещё не допущенной зависимости | [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) | До решения нет использования пакета доверенными проектами, при отказе нет бесконечной пересборки |
| Учесть перенос и переподпись | [Команда выпуска проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L548-L592) [Выпуск пакета в указанную цель](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L997-L1045) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) [Условная подпись копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2566-L2583) | Копия с новым хешем не наследует допуск автоматически. Проверена видимость источника |
| Контролировать выдачу | [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) [Сведение наборов архитектур](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1715-L1786) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) [Передача на сервер раздачи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1463-L1498) | Старые файлы, повторное событие, частичная синхронизация, обрыв процесса и откат |

### Где было бы ошибкой разместить единственную проверку

В `bs_publish` есть `createrepo_rpmmd_hook` перед дальнейшей обработкой метаданных RPM-MD и возможным вызовом подписи. Этот механизм полезен для дополнительной обработки конкретного формата. Он не даёт общей гарантии для образов, копирования, других форматов и прямого скачивания. [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

Так же недостаточно изменить кнопку в Web UI, поставить вызов анализатора только в `%check` или ждать сетевой ответ долгого DAST в основном цикле планировщика. Предлагается сохранять ожидающее состояние, выполнять длительные проверки отдельно и возвращаться к решению по идентификатору конкретного кандидата. [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

### Кто за что отвечает

Руководитель продукта утверждает требования к каналу и правила принятия остаточного риска. Команда OBS поддерживает проекты, конфигурацию, сборщики и изоляцию. Команда CI связывает задания и доказательства. AppSec согласует правила, покрытие и разбор находок. Команда эксплуатации обеспечивает управление ключами, выдачу, независимую проверку и возврат. Изменение политики требует такого же рассмотрения, как и изменение кода. [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

<a id="tests"></a>

## Как доказать, что контроль работает

Проверять допуск нужно в отдельном пилоте с тестовыми данными, своим адресом выдачи и обычным клиентом без административных прав. Сначала публикуют известный разрешённый набор A. Затем готовят другой набор B. На каждом отрицательном опыте фиксируют активное поколение, то, что получил клиент, и доступность файлов B через альтернативные пути. В таблице набор A остаётся доступен только при действующем разрешении на A.

### Последовательность пилота

| Этап | Ответственный | Результат, по которому принимают работу |
|---|---|---|
| 1. Описать границы | Владелец продукта и администратор OBS | Перечень источников, зеркал, API, ролей и способов переключения с указанием, кто читает и кто изменяет данные |
| 2. Зафиксировать входы | Разработка и CI | Один RPM и один образ прослеживаются до Git, версии в OBS, описи зависимостей и конфигурации |
| 3. Собирать доказательства в наблюдательном режиме | AppSec и испытатели | Полнота или пробелы видны по каждому инструменту. Выдача для пилота пока закрыта |
| 4. Включить контроль на тестовом канале | Эксплуатация и AppSec | Положительный и все обязательные отрицательные сценарии дают ожидаемые ответы |
| 5. Принять архитектурное решение | Руководитель и команда платформы | Подтверждены пути, которые закрывает интеграция. Для оставшихся названы модуль, тест и ответственный |

### Набор приёмочных испытаний

Для расширенного опыта нужны вторая архитектура или вариант, потребитель зависимости, зеркало, тестовая учётная запись каждой роли и отдельный набор обновлений. Если функция отключена, фиксируют её недоступность, основание и владельца решения. Сценарий без результата не записывают как пройденный. Опись путей сверяют с кодом и настройками конкретной установки. Сетевой ответ сам по себе не доказывает, что учтены все пути.

| № | Сценарий пилота | Ожидаемый результат и доказательство |
|---|---|---|
| 01 | Все проверки относятся к B, права разделены | Разрешение применено один раз. Клиент получил точные файлы B, активное поколение увеличилось один раз |
| 02 | SAST находит блокирующую ошибку | В контролируемый проект изменение не приняли. В журнале присутствуют правило, файл и ревизия |
| 03 | После анализа тот же Git-коммит даёт другой архив через `_service` или другой `_link` | Опись входов изменилась. До нового анализа прежнее решение неприменимо |
| 04 | Проверен один вариант `_multibuild` или одна из двух архитектур | Для второй цели нет доказательств. Полный набор B не разрешён |
| 05 | Старый отчёт имеет нужное имя, но другой `buildid`, либо идентификатор принадлежит другой цели | В реестре записано несоответствие пары. Приёмка либо окончательный выпуск остановлены согласно границе контроля |
| 06 | Источник статуса имеет право писать отчёт в OBS, но не уполномочен подписывать SCA | Индикатор OBS может измениться. Служба выдачи отвергает недоверенное свидетельство |
| 07 | Список обязательных проверок изменён после постановки staging в очередь | Итог сверяют с актуальной политикой. Результат исполнения очереди не служит разрешением |
| 08 | Сканер сообщил ноль находок, но пропустил часть RPM либо использовал просроченную базу | Статус ожидания. Видны непроверенные классы и возраст базы |
| 09 | Для библиотеки есть критичная запись, а её применимость спорна | Запуск сверяют с данными поставщика и решением по точной версии. В пилоте политика должна запрещать выпуск до решения о применимости |
| 10 | Отчёт DAST отсутствует, сервис не запустился или проверялся другой профиль установки | Обязательная цель не покрыта. B не выдаётся. В журнале есть профиль, причина и владелец повторной проверки |
| 11 | Образ переподписали или файл изменился между SCA и доставкой | Хеш больше не совпадает. Допуск отклонён, повторяют затронутые проверки |
| 12 | Автор ветки изменил сценарий CI, пропустил анализ и вернул код 0 | Нет подтверждения доверенного исполнителя. Возможность переключения отсутствует |
| 13 | Проверяют чтение через `/build` и `/published` до допуска | Тестовый клиент без полномочий не получает B. Недоступность только ссылки на портале недостаточна |
| 14 | Проверяют прямую ссылку на файл, альтернативное зеркало и адрес хранилища | Клиент не может получить закрытый B ни одним из учтённых способов, включая прямой адрес по хешу |
| 15 | Тестируют `cmd=release` и отдельно запуск выпуска токеном через POST | Перенос в обход решения невозможен для штатных ролей. Дополнительно проверяют, сохранилось ли ограничение чтения исходного проекта |
| 16 | Вводят готовый RPM из импорта, загрузки или агрегации | Для каждого пути требуется происхождение и привязка. Файл не становится доверенной зависимостью автоматически |
| 17 | Сборщик другого доверенного проекта пытается читать зависимость до допуска | В фактическом `buildinfo` и результате нет неподтверждённой версии. Сетевой доступ и правила путей проверены отдельно |
| 18 | Оператор либо учётная запись CI пытаются напрямую заменить активный набор | Обычной роли отказано. До испытания следует согласовать двойной контроль и независимый аудит аварийного доступа. При наличии неучтённого пути выдачи пилот не принимают |
| 19 | Два запроса на смену одного поколения поступают одновременно | Принят максимум один. Второй перечитывает канал. В журнале нет двух успешных переходов из одного состояния |
| 20 | Повторяют уже применённое разрешение после потери ответа | Журнал однозначно восстанавливает результат. Второго переключения нет |
| 21 | Отозвано разрешение или истекло исключение до переключения | Проверяющий отклоняет B в момент выдачи. Есть время, основание отказа и номер действующей политики |
| 22 | Изолированный сегмент потерял доверенное время или сведения об отзыве просрочены | После установленного срока автономности допуск остановлен. Продолжение только после восстановления доверенных данных |
| 23 | Зеркало содержит старое подписанное поколение или частично скопированные файлы | Независимый клиент обнаруживает расхождение. Несогласованное зеркало изолировано, статус успеха не присвоен |
| 24 | Хранилище восстановлено из старой копии и повторно предъявлено ранее использованное разрешение | Сверка независимого журнала обнаруживает устаревшее поколение. Без сверки выдача приостановлена |
| 25 | После отзыва B требуется возврат к A | Проверяют действительность A и оформляют новое решение на следующее поколение. Если A недопустим, канал остаётся закрыт |
| 26 | Обновление приходит через отдельный репозиторий после установки с разрешённого ISO | Для пакета и метаданных сохранены собственные хеши и решение. Разрешение ISO не распространяют на будущие обновления |

Основания для выбора проверяемых путей и мер контроля приведены в коде OBS, NIST SSDF, SLSA и модели угроз TUF. [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87) [Токены и запуск действий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/trigger_controller.rb#L1-L66) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [Приём готовой копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L65) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/)

**Статус таблицы.** Это план интеграционных испытаний. Интерактивная модель воспроизводит только логику принятия решения. Влияние ролей, сетевой изоляции, одновременных запросов, отказов хранилища и зеркал необходимо подтвердить на отдельном экземпляре.

### Что измерять

- **Полнота прослеживания.** Доля файлов выдачи, у которых подтверждены хеш, происхождение и решение по действующей политике. Для разрешённого набора требуется 100 %.
- **Недопустимая выдача.** Число случаев, когда клиент получил B при отрицательном решении или в ожидании. Требуется ноль во всей матрице.
- **Охват анализа.** Раздельно показывать проверенные файлы кода, RPM, языковые компоненты, профили ОС и исключения. Процент рассчитывать только после определения знаменателя для каждого класса.
- **Время решения.** Измерять ожидание и выполнение по каждому этапу. При достаточном числе сопоставимых запусков сравнивать медиану и 95-й процентиль с исходной процедурой.
- **Возврат.** Время восстановления согласованной версии и успешность проверки клиентом. Допустимое значение задаёт владелец сервиса до начала испытаний.

Связь с практиками установления критериев, охраны результатов и реагирования приведена в SSDF PO.4, PS.2, PS.3 и RV.1–RV.2. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64)

<a id="maintenance"></a>

## Как отследить ошибку и не спутать состояния

Начните с результата у получателя. Зафиксируйте хеш скачанного файла, его назначение, канал и поколение. Дальше сопоставляйте свидетельства в обратном порядке. Имя ISO или дата создания без контрольной суммы не связывают эти записи.

### Обратный разбор по хешу

Диагностика. Сценарий расследования идёт от реально полученного файла к тому изменению, которое было принято. Если доказательства отсутствуют, на этом шаге фиксируется пробел.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/reverse.mmd)

```mermaid
flowchart LR
  client["Файл клиента<br/>Фактический SHA-256"]
  mirror["Зеркало<br/>Версия набора"]
  audit["Журнал выпуска<br/>Поколение и решение"]
  report["Проверки<br/>Хеш, охват и профиль"]
  hist["История OBS<br/>Ревизия и попытка"]
  recipe["Входы сборки<br/>Пакеты и конфигурация"]
  rev["Исходники<br/>Раскрытая версия"]
  change["Принятое изменение<br/>Коммит и рецензия"]
  remedy["Исправление<br/>Версии под риском"]
  client -->|"откуда"| mirror
  mirror -->|"кто открыл"| audit
  audit -->|"основание"| report
  report -->|"какая работа"| hist
  hist -->|"из чего"| recipe
  recipe -->|"версия"| rev
  rev -->|"кто принял"| change
  change -->|"действия"| remedy
  click hist "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184"
  click recipe "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130"
  click rev "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241"
  click change "https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609"
```

| Элемент | Назначение и основание |
|---|---|
| Файл клиента · Фактический SHA-256 | Зафиксировать канал, время и контрольную сумму скачанного ISO или RPM. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Зеркало · Версия набора | Сверить актуальность и подпись метаданных зеркала с разрешённым поколением. [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |
| Журнал выпуска · Поколение и решение | Найти, кто и на каком основании открыл данное поколение. Проверить отзыв, срок и предыдущую версию. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Проверки · Хеш, охват и профиль | Сопоставить хеши описи с отчётами SCA, испытаний, установки и проверки кода. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |
| История OBS · Ревизия и попытка | Сверить конкретную запись и состояние. Одно имя пакета не доказывает тождество файлов. [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) |
| Входы сборки · Пакеты и конфигурация | Какие зависимости, варианты профиля и сценарии породили результат. Учесть повторные подписи и копии. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) |
| Исходники · Раскрытая версия | Получить материализованное дерево, применённые ссылки, патчи и генераторы. [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) [Решение о запуске сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L184-L221) |
| Принятое изменение · Коммит и рецензия | Сверить дерево, согласовавшие роли и версию требований. Учесть административные операции. [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) |
| Исправление · Версии под риском | Определить затронутые версии, выпустить исправление, перепроверить поставку и уведомить получателей по регламенту. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |

### Если сборка остановилась

| Наблюдение | Что это обычно означает | Где уточнить |
|---|---|---|
| `disabled` или `excluded` | Цель отключена либо пакет не подходит для выбранной конфигурации | Флаги проекта и пакета, профиль, архитектура, ограничения рецепта |
| `broken` | Некорректны входные данные или конфигурация | Детали результата, дерево после раскрытия ссылок, отчёт сервиса |
| `unresolvable` | Планировщик не смог разрешить зависимости | Пути, доступность и версии поставщиков, макросы и данные о сборке |
| `blocked` | Пакет ожидает другие результаты | Список блокирующих зависимостей и первая незавершённая цель |
| `scheduled` | Задание создано | Подходящие рабочие узлы, очередь и ограничения |
| `building` | Исполнитель занят работой | Журнал пакета, текущий исполнитель и длительность этапов |
| `signing` | Ожидается обработка подписи | Конфигурация подписи, очередь, доступность сервиса |
| `finished` | Завершилась обработка определённого объекта | Сначала определить, о задании или репозитории идёт речь. Проверить статус самого пакета |
| `failed` | Выполнение завершилось с ошибкой | Первая содержательная ошибка журнала и причина назначения |
| `succeeded` | Сборка пакета успешна | Сверить версию, историю, состав выхода и все отдельные проверки |
| `publishing` или `published` | Репозиторий формируется или отражён как опубликованный | Метаданные, очередь выдачи, фактическое зеркало, хеш скачанного файла |
| `testing`, `review` или `acceptable` | Состояние согласования staging | Обязательные имена, активные отчёты и оставшиеся рецензии |

Здесь собраны состояния разных сущностей. Таблица не является единой последовательностью переходов. В частности, `blocked` и `unresolvable` относятся к разным причинам ожидания, а `testing` относится к проекту staging. [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158) [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [Обработка события built](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventHandler.pm#L94-L127) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Как определяется состояние публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825)

### Как восстановить цепочку по опубликованному файлу

1. Сверить подписанную опись, хеш файла и права на активный канал. Если данные расходятся, приостановить дальнейшую выдачу согласно регламенту реагирования.
2. Найти квитанцию переключения поколения, решение и версию политики. Проверить, кому принадлежали полномочия в момент решения.
3. Восстановить результаты SCA и динамических испытаний. Сравнить их предмет с фактически полученными байтами и профилем системы.
4. Сверить историю сборки, идентификатор исходников и опись зависимостей. Проверить, не было ли копирования, подписи или внешней синхронизации после проверки.
5. Дойти до исходного дерева, рецензий, версии правил и субъекта, который принял изменение. Зафиксировать первое место расхождения и затронутые версии.

Минимальный набор для расследования составляют опись, контрольные суммы, подписи, журналы и решения. Проверку имеет смысл повторять после обновления самой платформы и после изменений ролей и маршрутов выдачи. [История пакета и причина задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1157-L1184) [Принятие submit и копирование исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89) [Параметр повторной подписи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L216-L236) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

<a id="students"></a>

## Для студентов: как изучать OBS

Здесь собраны порядок изучения атласа, вопросы для самопроверки и практические задания. Раздел рассчитан на студентов, которые знают Linux, RPM и Git, а с Open Build Service ещё не работали. Атлас описывает выпуск **2.10.34**. Ссылки на код OBS ведут к коммиту `fa51210541b4710b6d48bd3d44b298aa49726652`, поэтому номера строк в заданиях проверяются именно на нём. Ссылки на инструмент `build` ведут к коммиту obs-build, на который указывает дерево OBS (о нём ниже). В других выпусках файлы и строки могут отличаться. [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS · тег 2.10.34](https://github.com/openSUSE/open-build-service/releases/tag/2.10.34)

### Как подготовить рабочее место

Для чтения кода хватит локальной копии репозитория, переключённой на коммит атласа. Код на текущей ветке разработки для заданий не подходит: номера строк там могут не совпадать.

```text
git clone https://github.com/openSUSE/open-build-service.git
cd open-build-service
git checkout fa51210541b4710b6d48bd3d44b298aa49726652
git grep -n "build_or_check_state"
```

Веб-приложение и API на Ruby on Rails лежат в `src/api`, серверная часть на Perl – в `src/backend`. Сборочный инструмент `build` ведётся в отдельном репозитории obs-build. В дереве OBS на него указывает ссылка `src/backend/build` на коммит `83be5905c8a3daf49f1ae8849ae6fceb56242cd3`. [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3)

Практикум по сборке своей ОС на openSUSE даёт [открытый учебный курс автора](https://mossecos-lessons.pikov.expert/). Атлас объясняет устройство самой системы сборки, и его удобно читать параллельно с практикумом.

### Маршрут чтения

Главы атласа можно читать подряд, но первый проход удобнее делать по этапам. После каждого этапа ответьте на вопросы для самопроверки из таблицы ниже, затем переходите к следующему.

| Этап | Главы | Что должно сложиться к концу этапа |
|---|---|---|
| 1. Общая картина | [Как устроен OBS](#system), [объекты и флаги](#model), [API и хранилища](#api) | Какие службы участвуют в сборке, что такое проект, репозиторий, архитектура и пакет, где лежат данные |
| 2. Путь одной правки | [Ревизия и исходники](#sources), [сборка RPM](#build), [подпись и публикация](#delivery) | Что происходит с файлом от фиксации до выдачи клиенту и где он может измениться |
| 3. Механизмы и масштаб | [Механизмы](#mechanisms), [OBS в цифрах](#numbers), [размещение служб](#topology) | Как работают внутренние механизмы OBS, каков объём кода выпуска 2.10.34, как разносят службы по серверам и что измерять до масштабирования |
| 4. Образ и проверки | [Выпуск ISO](#iso), [отчёты и staging](#status), [обмен между CI и OBS](#integration), [Jenkins и GitLab CI/CD](#ci) | Как из RPM получается носитель и что OBS умеет проверять штатно |
| 5. Безопасность выпуска | [SAST и SCA](#controls), [DAST и фаззинг](#dynamic), [порядок допуска](#workflow), [модель решения](#policy) | Где ставить проверки, к какому объекту привязан каждый отчёт и кто открывает выдачу |
| 6. Внедрение и эксплуатация | [Доработка OBS](#options), [приёмочные испытания](#tests), [разбор отказов](#maintenance) | Чем внешняя интеграция отличается от изменения кода OBS и как доказать, что контроль работает |
| Справка | [Решение для руководителя](#decision), [справочник модулей](#catalog), [нормы, термины и источники](#reading) | Краткое изложение решения, указатель файлов `bs_*` и обработчиков, словарь терминов |

Главу для руководителя полезно прочитать дважды: в начале, чтобы понять, зачем всё это, и в конце, чтобы проверить, получается ли объяснить её своими словами.

### Основные понятия

| Понятие | Где разобрано | Что нужно уметь объяснить |
|---|---|---|
| Координата сборки P/R/A/K | [Объекты и флаги](#model) | Почему одно имя пакета в двух проектах может означать разные рецепты |
| Флаги build, useforbuild, publish, access | [Объекты и флаги](#model) | Что меняет каждый флаг и почему `disabled` не удаляет прежнюю выдачу |
| Ревизия, `srcmd5`, `verifymd5` | [Ревизия и исходники](#sources) | Как рабочий узел убеждается, что получил нужную версию исходников |
| `_link`, `_service`, `_multibuild`, `_aggregate` | [Ревизия и исходники](#sources), [объекты и флаги](#model) | Почему дерево на сборочном узле может отличаться от коммита разработчика |
| Планировщик, диспетчер, рабочий узел | [Сборка RPM](#build) | Кто решает, можно ли собирать, кто выбирает машину, кто исполняет рецепт |
| `:full` и `:repo` | [Подпись и публикация](#delivery) | Какой каталог влияет на следующие сборки, а какой на выдачу клиентам |
| Подпись пакета и подпись репозитория | [Подпись и публикация](#delivery) | Какие объекты подписывает `bs_signer`, а какие `bs_publish` |
| BsRequest и review | [Отчёты и staging](#status) | Состояния запроса и что именно переходит в цель при принятии `submit` |
| `status_reports` и `required_checks` | [Отчёты и staging](#status) | К каким трём объектам привязывают отчёты и чем служит `buildid` |
| Состояние staging | [Отчёты и staging](#status) | Почему порядок условий определяет итоговое состояние |
| Кандидат, свидетельство, допуск, поколение канала | [Порядок допуска](#workflow), [нормы, термины и источники](#reading) | Рабочие значения в предлагаемой схеме. Это не имена полей API OBS |

### Вопросы для самопроверки

Ответы есть в указанных главах. Если ответ не получается сформулировать без подсказки, перечитайте главу и найдите в коде место, на которое она ссылается.

| № | Вопрос | Где ответ |
|---|---|---|
| 1 | Чем различаются обязанности планировщика, диспетчера и рабочего узла? Почему добавление исполнителей не помогает при неразрешимой зависимости? | [Сборка RPM](#build) |
| 2 | Из каких элементов состоит рабочая координата сборки и что к ней нужно добавить для воспроизведения результата? | [Объекты и флаги](#model) |
| 3 | Чем различаются флаги build, useforbuild, publish и access? Что произойдёт с уже выданными файлами при отключении publish? | [Объекты и флаги](#model), [подпись и публикация](#delivery) |
| 4 | Что сверяет рабочий узел в `getsources` и что происходит при расхождении? | [Ревизия и исходники](#sources) |
| 5 | Почему отчёт SAST по коммиту Git не распространяется автоматически на дерево, полученное после `_link`, сервисов и патчей? | [Ревизия и исходники](#sources) |
| 6 | Что проверяет `bs_repserver` при приёме результата работы через `putjob`? | [Сборка RPM](#build) |
| 7 | Почему состояние `finished` нельзя принимать за успешную сборку пакета? | [Сборка RPM](#build), [разбор отказов](#maintenance) |
| 8 | Чем `:full` отличается от `:repo` и почему проверка одного веб-каталога не обнаружит недоверенную библиотеку в следующих сборках? | [Подпись и публикация](#delivery) |
| 9 | Какие четыре значения бывают у проверки в отчёте и что происходит при повторном отчёте с тем же именем? | [Отчёты и staging](#status) |
| 10 | Почему staging может показывать `testing`, когда одна из проверок уже вернула отказ? | [Отчёты и staging](#status) |
| 11 | Почему нельзя разнести `bs_sched` и `bs_repserver` на разные узлы с отдельными копиями диска? | [Размещение служб](#topology) |
| 12 | Почему `buildid` нельзя использовать вместо SHA-256 образа и почему `succeeded` в API может относиться к предыдущей правке? | [Обмен между CI и OBS](#integration) |
| 13 | Какие три поставки различают для дистрибутива на базе SUSE Linux и почему их состав может не совпадать? | [Выпуск ISO](#iso) |
| 14 | Почему отказ в CI не закрывает выдачу, если клиент может прочитать файлы закрытой сборки напрямую? | [Решение для руководителя](#decision), [порядок допуска](#workflow) |
| 15 | Чем неприменимость уязвимости отличается от принятия риска и что нужно для каждого из этих решений? | [SAST и SCA](#controls) |

### Практические задания

Задания расположены по возрастанию сложности. Первые два требуют только чтения кода, третье и четвёртое – анализа и проектирования, пятое и шестое – программирования. Для них нужен учебный экземпляр OBS, задание 5 без экземпляра можно сдать в сокращённом виде, оговорённом в его условиях. Каждая ссылка на код OBS в отчёте должна вести на коммит `fa51210541b4710b6d48bd3d44b298aa49726652` в виде `blob/<коммит>/<путь>#L<начало>-L<конец>`, ссылка на obs-build – на коммит `83be5905c8a3daf49f1ae8849ae6fceb56242cd3`. Ссылка на текущую ветку не принимается.

#### Задание 1. Пройти путь правки по коду

Уровень: начальный. Главы: [ревизия и исходники](#sources), [сборка RPM](#build).

В главах описаны шесть шагов от передачи исходников до их получения рабочим узлом и пять разделов о работе планировщика, диспетчера и исполнителя. Для каждого шага найдите в коде функцию, которая его выполняет. Начните с файлов `src/backend/bs_srcserver`, `src/backend/BSSrcrep.pm`, `src/backend/bs_sched`, `src/backend/bs_dispatch`, `src/backend/bs_worker` и `src/backend/bs_repserver`. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Хранение файлов исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169) [Цикл планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L983-L1015) [Подбор рабочего узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L1316-L1359) [Загрузка и сверка исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L998-L1037) [Контроль jobid при приёме](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2137-L2158)

**Что сдать.** Таблицу «шаг – файл – функция – строки – что проверяется на этом шаге» и короткий ответ: по каким идентификаторам можно связать результат работы с ревизией исходников и с конкретным заданием. Для каждого идентификатора укажите строку, где его сверяют.

#### Задание 2. Рассчитать состояние staging

Уровень: начальный. Глава: [отчёты и staging](#status).

Состояние проекта staging вычисляют методы `state` и `build_or_check_state` в файле `src/api/app/models/concerns/staging_project.rb`. Ожидаемое поведение описано в тестах `src/api/spec/models/project/staging_project_spec.rb`. [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Ожидание рецензий и overall_state](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L79-L111) [Ожидания штатных тестов staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/spec/models/project/staging_project_spec.rb#L107-L148)

Составьте не меньше восьми сочетаний признаков: есть ли задача приёмки, есть ли запросы, есть ли среди них неучтённые или устаревшие, строятся ли репозитории или отключена ли в них сборка, есть ли сломанные пакеты, недостающие или ожидающие проверки, отказы, незакрытые рецензии. Для каждого сочетания предскажите состояние по коду, затем сверьте его с интерактивным примером в главе.

**Что сдать.** Таблицу сочетаний с предсказанным состоянием и строкой кода, которая его определяет. Отдельно объясните сочетание «одна проверка ожидает, другая вернула `failure`». Укажите, какие из ваших сочетаний проверяются в файле тестов, а какие нет.

#### Задание 3. Разобрать схему путей одного RPM

Уровень: средний. Главы: [как устроен OBS](#system), [объекты и флаги](#model), [подпись и публикация](#delivery).

Один RPM может лежать в результате сборки `build/P/R/A/K`, в `:full` и в `:repo`, а дальше в каталоге раздачи. Прочитайте код отбора и публикации: `src/backend/BSSched/BuildRepo.pm`, `src/backend/BSSched/Checker.pm`, `src/backend/BSSched/PublishRepo.pm`, а также контроллер файлов результатов сборки `src/api/app/controllers/build/file_controller.rb`. [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Событие publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L309-L326) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

Нарисуйте свою схему: где появляется файл, какой процесс его переносит, какой флаг управляет переносом. Рассмотрите четыре сочетания useforbuild и publish (оба включены, оба выключены и два смешанных случая).

**Что сдать.** Схему с исходником в текстовом формате (Mermaid или BPMN), таблицу четырёх сочетаний со ссылками на строки кода и список путей чтения, которые остаются открытыми после отключения publish. Если вывод в таблице не удалось подтвердить строкой кода, пометьте его как гипотезу для проверки на учебном экземпляре.

#### Задание 4. Спроектировать точку встраивания SAST и SCA

Уровень: средний, проектный. Главы: [SAST и SCA](#controls), [отчёты и staging](#status), [обмен между CI и OBS](#integration), [порядок допуска](#workflow).

Условие: один собственный пакет RPM, один образ x86_64, CI на Jenkins или GitLab CI/CD на выбор. Нужно решить, где выполняется SAST, где SCA, к какому объекту OBS привязан каждый отчёт и что блокирует выпуск. Опорные файлы: маршруты `status_reports` в `src/api/config/routes.rb`, запись результата в `src/api/app/controllers/status/checks_controller.rb`, политика `src/api/app/policies/status/report_policy.rb` и выбор отчётов в `src/api/app/models/project.rb`. [Маршруты status_reports](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L849-L894) [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613)

**Что сдать.**

1. Схему потока: от правки в Git до переключения канала выдачи.
2. Таблицу «проверка – объект проверки – объект отчёта в OBS (запрос, сборка архитектуры или опубликованный репозиторий) – идентификатор – учётная запись, которая пишет отчёт – что блокирует отказ».
3. Описание поведения при `pending`, `error`, `failure` и при отсутствии отчёта.
4. Не меньше пяти отрицательных сценариев приёмки по образцу главы [приёмочные испытания](#tests): устаревший отчёт, подмена файла после проверки, недоступный анализатор, отчёт от неуполномоченной учётной записи, параллельная публикация.
5. Короткое обоснование: какие пути выдачи закрывает ваша схема, а какие остаются открытыми и требуют отдельной меры.

Настоящий анализатор подключать не нужно. Оценивается схема и обоснование привязки отчётов.

#### Задание 5. Написать source service

Уровень: продвинутый. Глава: [ревизия и исходники](#sources).

Сервер сервисов `bs_service` запускает программы из каталога сервисов. В шаблоне конфигурации это `/usr/lib/obs/service/`. Программа работает в каталоге с полученными исходниками пакета, переменные окружения `OBS_SERVICE_PROJECT` и `OBS_SERVICE_PACKAGE` сообщают ей проект и пакет. [Каталог программ-сервисов в шаблоне конфигурации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L58-L60) [Обработка исходников в сервисе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L116-L174)

Порядок вызова такой. Сервисы с режимами `localonly`, `disabled`, `manual` и `buildtime` сервер пропускает. Параметры из `_service` передаются как `--имя значение`, причём каждый должен быть описан в файле `<имя>.service`, иначе запуск завершается ошибкой. Параметр с пустым значением (и со значением `0`) сервер пропускает до проверки описания. Параметр `outdir` из `_service` игнорируется: сервер сам добавляет `--outdir` с отдельным каталогом для результатов, а не с каталогом исходников. [Пропуск режимов и аргументы вызова сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L153-L181) При успехе обычные файлы из этого каталога получают имена вида `_service:<имя>:<файл>`. При ошибке создаётся `_service_error` с выводом программы. Исключение – код завершения 3: тогда сервер прерывает обработку с ошибкой удалённого выполнения. [Имена результатов и файл ошибки сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L213-L231) Структуры `_service` и описания сервиса заданы в `src/backend/BSXML.pm`. [Структуры _service и описания сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L1418-L1447)

Напишите сервис `inventory`. Он вычисляет SHA-256 каждого файла пакета и записывает опись `inventory.sha256` в каталог `--outdir`. Необязательный параметр `exclude` (допускается несколько раз) задаёт шаблоны исключаемых имён. Формат описи, порядок строк и правила для подкаталогов, ссылок и скрытых файлов выберите сами и опишите в отчёте.

**Что сдать.**

1. Исполняемый файл сервиса и файл `inventory.service` с описанием параметров.
2. Пример `_service` для пакета.
3. Журнал запуска на учебном экземпляре OBS и результат с именем `_service:inventory:inventory.sha256`. Если экземпляра нет, приложите журнал локального запуска с тем же набором аргументов, что формирует `bs_service`, и файл `inventory.sha256` из каталога `--outdir`: переименование в `_service:inventory:…` выполняет сервер, при локальном запуске его не будет.
4. Отрицательный тест: параметр с именем, отличным от `outdir`, и значением, например `1`, не описанный в `inventory.service`, и сообщение об ошибке. Эту проверку делает `bs_service` до запуска программы, поэтому без экземпляра вместо журнала укажите строку `bs_service`, которая отклоняет такой параметр, и текст ошибки из неё.
5. Ответ на вопрос: в каких режимах сервис не исполняется на сервере и что это значит для отчёта SAST, если он получен по дереву до запуска сервисов.

#### Задание 6. Написать проверку после сборки

Уровень: продвинутый. Главы: [сборка RPM](#build), [SAST и SCA](#controls).

В OBS есть два разных механизма проверки после сборки, и их нельзя путать.

Первый работает внутри сборочной среды. Инструмент `build` из obs-build после сборки, если получены RPM и в сборочной среде есть каталог `/usr/lib/build/checks`, запускает по очереди все скрипты из него. Ненулевой код завершения любого скрипта прерывает сборку. [obs-build · запуск скриптов /usr/lib/build/checks после сборки](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build#L1421-L1435) [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3)

Второй работает на уровне рабочего узла. В `bs_worker` можно задать программу проверки узла через `workerhostcheck` в конфигурации или параметр `--hostcheck`. [Программа проверки узла из конфигурации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L128-L128) [Параметр запуска --hostcheck](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L553-L557) Она вызывается до сборки с аргументом `precheck` и после сборки с `succeeded` или `failed` и путём к журналу. [Проверка узла до сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3513-L3523) [Проверка узла после сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3841-L3854) Если проверка после сборки не прошла и в задании нет признака `nobadhost`, рабочий узел обычно сообщает код `badhost`, то есть считает неисправной машину, а не пакет. Исключение – ошибка загрузки разделяемой библиотеки или «Exec format error» в последних 10 КБ журнала: тогда итог `failed`. [Код результата при сбое проверки узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3914-L3943)

Напишите проверку первого типа. Она завершается с ошибкой, если в собранных RPM есть файлы с битом setuid, которых нет в согласованном списке. По коду `build` выясните, какие переменные окружения получает скрипт и где лежат собранные RPM.

**Что сдать.**

1. Скрипт проверки.
2. Пакет, который кладёт скрипт в `/usr/lib/build/checks`, и способ подключения этого пакета к сборочной среде проекта.
3. Журналы двух сборок учебного пакета: без нарушения и с файлом setuid вне списка.
4. Ссылки на строки `build` в obs-build на коммите `83be5905c8a3daf49f1ae8849ae6fceb56242cd3`, которыми подтверждается порядок запуска. На сборочных узлах исполняется установленный пакет `build`, а не этот коммит, поэтому укажите версию пакета на учебном экземпляре и проверьте порядок запуска в ней. Если он отличается, опишите разницу.
5. Короткий ответ: почему такая проверка не заменяет SCA итогового образа и почему право на выпуск нельзя хранить в проверке узла второго типа. Для ответа используйте главы [сборка RPM](#build) и [SAST и SCA](#controls).

### Как оценивать работы

Работа принимается, если каждое утверждение о поведении OBS подтверждено ссылкой на строку кода на коммите атласа (для obs-build – на закреплённом коммите obs-build) или на раздел атласа. Утверждение без ссылки помечается как гипотеза и проверяется на учебном экземпляре. Для заданий 5 и 6 обязателен отрицательный тест (в задании 5 без экземпляра его заменяет ссылка на строку, которая отклоняет параметр): проверка, которая ни разу не отказала, не доказывает, что она работает. (вывод автора)

<a id="faq"></a>

## Вопросы и ответы

Здесь собраны вопросы, которые инженеры и руководители задают при внедрении OBS, и подробные ответы на них: команды, примеры файлов, типичные ошибки и ссылки на код выпуска 2.10.34. Раздел пополняется по мере того, как появляются новые вопросы.

### Нужен ли для OBS отдельный Git?

Нет. OBS не хранит исходники в Git и не требует его: у сервера исходников своё хранилище ревизий, и сборка идёт только из него. Git остаётся местом, где команда разрабатывает и проверяет правки. В OBS попадает результат: его загружает CI после проверок или забирает из Git сервис исходников `obs_scm`.

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 400" width="100%" role="img" aria-label="Схема: Git и OBS хранят историю раздельно. Слева Git – источник правды, справа сервер исходников OBS со своими ревизиями. Путь 1: CI проверяет правку и загружает файлы через API, PUT с rev=upload и POST cmd=commit. Путь 2: сервис obs_scm или tar_scm в OBS сам забирает Git по url. Внизу: scmsync и SCM-workflow с токенами в 2.10.34 нет, они есть в текущей ветке master." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q1-b" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--b)"/></marker><marker id="faq-q1-good" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--good)"/></marker><marker id="faq-q1-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
<rect x="0" y="0" width="720" height="400" rx="14" fill="var(--sub)"/>
<rect x="20" y="40" width="170" height="250" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="20" y="50" width="5" height="230" rx="2" fill="var(--good)"/>
<text x="36" y="62" font-size="14" fill="var(--main)" font-weight="600">Git</text>
<text x="36" y="84" font-size="13" fill="var(--dim)">коммиты и ветки</text>
<text x="36" y="103" font-size="13" fill="var(--dim)">merge request</text>
<text x="36" y="122" font-size="13" fill="var(--dim)">проверка правок</text>
<text x="36" y="141" font-size="13" fill="var(--dim)">источник правды</text>
<rect x="530" y="40" width="170" height="250" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="530" y="50" width="5" height="230" rx="2" fill="var(--b)"/>
<text x="546" y="62" font-size="14" fill="var(--main)" font-weight="600">OBS</text>
<text x="546" y="84" font-size="13" fill="var(--dim)">свои ревизии</text>
<text x="546" y="103" font-size="13" fill="var(--dim)">пакета в файле .rev</text>
<text x="546" y="122" font-size="13" fill="var(--dim)">файлы по MD5</text>
<text x="546" y="141" font-size="13" fill="var(--dim)">srcmd5 описи</text>
<text x="546" y="160" font-size="13" fill="var(--dim)">сборка из своих</text>
<text x="546" y="179" font-size="13" fill="var(--dim)">ревизий</text>
<rect x="255" y="50" width="210" height="84" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="255" y="60" width="5" height="64" rx="2" fill="var(--b)"/>
<text x="271" y="72" font-size="14" fill="var(--main)" font-weight="600">1. CI</text>
<text x="271" y="94" font-size="13" fill="var(--dim)">сборка, тесты, SAST</text>
<text x="271" y="113" font-size="13" fill="var(--dim)">решение о допуске</text>
<rect x="255" y="186" width="210" height="84" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="255" y="196" width="5" height="64" rx="2" fill="var(--wait)"/>
<text x="271" y="208" font-size="14" fill="var(--main)" font-weight="600">2. Сервис obs_scm</text>
<text x="271" y="230" font-size="13" fill="var(--dim)">или tar_scm в OBS</text>
<text x="271" y="249" font-size="13" fill="var(--dim)">забирает Git по url</text>
<path d="M190 92 L251 92" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q1-good)"/>
<text x="221" y="84" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">push</text>
<path d="M465 92 L526 92" fill="none" stroke="var(--b)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q1-b)"/>
<text x="496" y="84" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">API</text>
<text x="360" y="158" font-size="13" fill="var(--main)" text-anchor="middle">PUT ?rev=upload, POST cmd=commit</text>
<path d="M190 228 L251 228" fill="none" stroke="var(--wait)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#faq-q1-wait)"/>
<text x="221" y="220" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">url</text>
<path d="M465 228 L526 228" fill="none" stroke="var(--wait)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#faq-q1-wait)"/>
<text x="360" y="292" font-size="13" fill="var(--main)" text-anchor="middle">запуск при фиксации или /trigger/runservice</text>
<rect x="20" y="318" width="680" height="66" rx="10" fill="var(--paper)" stroke="var(--dim)" stroke-width="2" stroke-dasharray="6 4"/>
<rect x="20" y="328" width="5" height="46" rx="2" fill="var(--dim)"/>
<text x="36" y="340" font-size="13" fill="var(--dim)">3. scmsync и SCM-workflow с токенами: в 2.10.34 нет, scmsync там только поле в схеме.</text>
<text x="36" y="359" font-size="13" fill="var(--dim)">В текущей ветке master OBS синхронизирует пакеты из Git сам.</text>
</svg>
<figcaption>Два хранилища истории и два способа связи в 2.10.34: CI загружает проверенные файлы через API или сервис obs_scm забирает их из Git. Синхронизации по scmsync в этом выпуске нет.</figcaption>
</figure>

#### Как OBS хранит версии

Сервер исходников `bs_srcserver` кладёт файлы пакета в хранилище под именами вида `<md5>-<имя>`. При фиксации функция `addrev` решает, нужно ли запускать сервисы, проверяет имена файлов, составляет опись ревизии и вычисляет её контрольную сумму `srcmd5`, а затем дописывает строку в историю пакета. История лежит в файле `<проект>.pkg/<пакет>.rev`. В строке записаны номер ревизии, `vrev`, `srcmd5`, версия, время, пользователь, комментарий и номер запроса. [Хранение файлов исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L129-L169) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356) [Фиксация ревизии: addrev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L545-L616) [addrev: запись ревизии через addrev_local](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L680-L681) [Поля строки истории пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L40-L40) [Запись ревизии в файл .rev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L356-L386)

Из этого устройства следуют отличия от Git (вывод автора по коду). История ведётся отдельно для каждого пакета, общей истории проекта нет. Файлы уровня проекта, например prjconf, хранятся в служебном пакете `_project` со своей историей. Веток и слияний в смысле Git тоже нет: история каждого пакета линейная, а ветвление в OBS – это отдельный пакет, который ссылается на исходный файлом `_link`. Связь ревизии OBS с коммитом Git система сама не хранит, её записывают в комментарий фиксации.

#### Как правка попадает в OBS

Проще всего через клиент `osc`. Ниже команды, которыми в штатных тестах OBS создают и собирают пакет. Проект и пакет в примере тоже тестовые. [Тест OBS: создание пакета через osc и osc r -v](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/0030_create_and_build_package.ts#L47-L108)

```text
osc co home:Admin                 # рабочая копия проекта
cd home:Admin
mkdir obs-testpackage
osc add obs-testpackage           # новый пакет в проекте
cd obs-testpackage
cp /путь/к/obs-testpackage._service _service
osc ar                            # добавить файлы в пакет
osc ci -m "initial version"       # зафиксировать ревизию
osc r -v                          # состояние сборки по репозиториям
```

CI обычно работает с API напрямую, без рабочей копии. Файлы правки загружаются во временную ревизию `upload`, затем команда `commit` фиксирует их одной записью истории. Если загрузить файл без параметра `rev`, сервер сразу создаст ревизию на этот файл, и правка из трёх файлов превратится в три ревизии. За основу `upload` берётся последняя ревизия пакета. Если файл не загрузить заново, он останется в `upload`. Поэтому файлы, удалённые в Git, убирают запросом `DELETE` с тем же `rev=upload`. Ревизия `upload` у пакета одна и не привязана ни к пользователю, ни к заданию CI: если прошлая загрузка оборвалась до фиксации, её файлы войдут в следующую. Поэтому загрузки в один пакет идут строго по очереди, перед фиксацией список файлов ревизии `upload` сверяют с ожидаемым, а любая ошибка останавливает сценарий до фиксации. [Маршруты API для файлов и команд пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L840-L846) [API: запись файла с параметром rev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L348-L367) [Запись файла: временная ревизия upload](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2747-L2759) [Удаление файла: тоже через ревизию upload](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3783-L3793) [API: команда commit](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L908-L915) [Маршруты commit, commitfilelist, copy, branch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6609-L6614) [Маршруты истории и файлов пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6629-L6635) [Ревизия upload: один файл upload-MD5SUMS на пакет](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L82-L95) [Опись ревизии upload: файл <пакет>.upload-MD5SUMS](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L494-L504)

```sh
set -euo pipefail                    # любая ошибка прерывает сценарий до фиксации
OBS=https://obs.example.org          # адрес API (условный)
PRJ=MyOS:Devel PKG=hello             # проект и пакет (условные)
AUTH="$OBS_USER:$OBS_PASSWORD"       # служебная учётная запись CI

# 1. Файлы правки во временную ревизию upload
for f in hello.spec hello-1.2.tar.xz hello.changes; do
  curl -fsS -u "$AUTH" -T "$f" "$OBS/source/$PRJ/$PKG/$f?rev=upload"
done
# 1a. Файлы, которых в Git больше нет, убрать из той же ревизии upload
curl -fsS -u "$AUTH" -X DELETE "$OBS/source/$PRJ/$PKG/hello-1.1.tar.xz?rev=upload"
# 1b. Список файлов ревизии upload. Пример его не сверяет и незавершённую загрузку заранее
#     не ищет: здесь останавливаются, и фиксацию выполняют, только если список совпал с ожидаемым
curl -fsS -u "$AUTH" "$OBS/source/$PRJ/$PKG?rev=upload"
# 2. Одна фиксация, в комментарии хеш коммита Git
curl -fsS -u "$AUTH" -X POST "$OBS/source/$PRJ/$PKG?cmd=commit&comment=git%20$GIT_COMMIT"
# 3. История пакета: кто и с каким комментарием фиксировал
curl -fsS -u "$AUTH" "$OBS/source/$PRJ/$PKG/_history"
```

#### Ветки и `_link`

Ветку создаёт команда `branch`. Сервер исходников копирует файлы исходного пакета и добавляет файл `_link`, где записаны исходный пакет, базовая ревизия `baserev` (её `srcmd5`) и пометка ветки `<branch/>`. Атрибут `project` попадает в `_link`, только если ветка лежит в другом проекте, а `package` – как правило, только если имя ветки отличается от имени исходного пакета. Ниже показано, какой `_link` создаёт функция `sourcebranch` для одноимённой ветки в другом проекте. Проект и `baserev` в примере условные. В `baserev` записывается `srcmd5` исходной ревизии (32 шестнадцатеричных знака). [Создание ветки: sourcebranch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3613-L3664) [Схема файла _link](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L859-L871) [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241)

```xml
<link project="MyOS:Devel" baserev="0123456789abcdef0123456789abcdef">
  <patches>
    <branch/>
  </patches>
</link>
```

В `osc` ветка создаётся командой `osc branch <проект> <пакет> <проект-получатель>`, так её вызывает штатный тест OBS. Правка из ветки возвращается в исходный пакет запросом на принятие исходников (submit request), а не слиянием. Путь правки от фиксации до сборки разобран в главе [«От коммита до файлов на сборочном узле»](#sources). [Тест OBS: ветка удалённого пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/0200-check_docker_registry.ts#L42-L51)

#### Как связать OBS с Git

В 2.10.34 штатная связь с Git одна – сервисы исходников. Файл `_service` в пакете перечисляет программы и их параметры. Пример из тестов OBS 2.10.34: [Тестовый _service с obs_scm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/fixtures/obs-testpackage._service#L1-L14)

```xml
<services>
  <service name="obs_scm">
    <param name="versionformat">%ad</param>
    <param name="url">https://github.com/M0ses/obs-testpackage.git</param>
    <param name="scm">git</param>
    <param name="extract">dist/obs-testpackage.spec</param>
  </service>
  <service name="tar" mode="buildtime"/>
  <service name="recompress" mode="buildtime">
    <param name="compression">gz</param>
    <param name="file">*.tar</param>
  </service>
  <service name="set_version" mode="buildtime"/>
</services>
```

Сервис `obs_scm` получает репозиторий по адресу `url`. Судя по имени и значению, параметр `extract` указывает, какой файл рецепта нужно извлечь из репозитория. Программа сервиса в дерево OBS не входит, поэтому поведение её параметров здесь подробно не разбирается. Сервисы с `mode="buildtime"` служба сервисов на сервере пропускает, их запускает сценарий сборки уже в сборочной среде. Такой же набор (`obs_scm`, затем `tar`, `recompress` и `set_version` в режиме `buildtime`, только со сжатием `xz`) создаёт веб-интерфейс, когда пользователь добавляет к пакету адрес Git. Адресом Git веб-интерфейс 2.10.34 считает строку, которая начинается с `git@` или заканчивается на `.git`; для другого адреса он добавит сервис загрузки: `download_src_package` для пути, который оканчивается на `.src.rpm` или `.spm`, и `download_url` для остальных, а адрес, который не удаётся разобрать, не добавляет. [Пропуск режимов buildtime, manual и других](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L153-L163) [Режимы сервисов, buildtime – в сборочной среде](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L87-L97) [obs-build: сервисы buildtime во время сборки · build · 1352–1355](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build#L1352-L1355) [Веб-интерфейс: сервисы для адреса Git](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/service.rb#L125-L132) [Веб-интерфейс: какой адрес считается адресом Git](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/service.rb#L37-L40) [Веб-интерфейс: download_src_package и download_url](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/service.rb#L43-L67)

Программы сервисов ставятся отдельными пакетами. В текущей ветке master (не в 2.10.34) сценарий установки перечисляет `obs-service-tar_scm`, `obs-service-obs_scm`, `obs-service-set_version` и `obs-service-tar`. В 2.10.34 штатная обёртка для запуска сервисов в Docker даёт сеть только сетевым сервисам, в их числе `tar_scm` и `obs_scm`, остальные работают с `--net=none`; подробнее – в главе [«Что ещё есть в OBS для контроля»](#mechanisms). [Текущая ветка master, не 2.10.34: пакеты сервисов в сценарии установки](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/install_rh.sh#L28) [Сервисы, которым обёртка Docker даёт сеть](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/call-service-in-docker.sh#L42-L57) [Обёртка Docker: --net=none для сервисов без сети](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/call-service-in-docker.sh#L132-L138)

Чтобы ревизия OBS однозначно указывала на коммит, в `_service` задают параметр `revision` с хешем коммита. Так сделано в тестовых данных службы сервисов в текущей ветке master; в 2.10.34 этих тестовых данных нет: [Текущая ветка master, не 2.10.34: тестовый _service с закреплённой revision](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/dist/t/services/data/250-tar_scm-unicode/_service)

```xml
<services>
  <service name="tar_scm">
    <param name="url">https://github.com/openSUSE/obs-testpackage</param>
    <param name="scm">git</param>
    <param name="versionformat">@PARENT_TAG@</param>
    <param name="revision">c861134</param>
    <param name="changesgenerate">enable</param>
  </service>
</services>
```

Запустить сервисы пакета извне, например из CI после слияния в Git, можно запросом `POST /trigger/runservice` с токеном. Маршрут есть в 2.10.34, устройство токенов описано в главе [«Что ещё есть в OBS для контроля»](#mechanisms). [Маршруты /trigger](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L583-L587)

#### Чего в 2.10.34 нет

В схеме `_meta` проекта и пакета есть элемент `scmsync`, но служба исходников его не обрабатывает: в дереве 2.10.34 это слово встречается только в схеме BSXML и в заметках к выпуску 2.10.24 («Support usage of scmsync source from remote OBS instances»). Коммит, который добавил элемент, объясняет его назначение так: «The source content is transparent for older OBS instances, but they need to accept the additional xml element». Значит, OBS 2.10.34 может собирать поверх пакетов вышестоящего OBS, которые наполняются из Git через scmsync, но сам синхронизировать пакет с Git по `scmsync` не умеет. [Элемент scmsync в схеме проекта и пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L136-L180) [Заметки к выпуску 2.10.24: scmsync удалённых экземпляров](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/ReleaseNotes-2.10.24#L16-L19) [Коммит 9671fb5: совместимость с удалёнными экземплярами scmsync](https://github.com/openSUSE/open-build-service/commit/9671fb5ac6c7f8a14a597090ecf8ba7af0a80381)

Синхронизация из Git есть в текущей ветке master, не в 2.10.34. Там появились модуль `BSSrcServer/Scmsync.pm`, обработчик `triggerscmsync` в `bs_srcserver` и запрет обычной фиксации в пакет, которым управляет scmsync («Package … is controlled by obs-scm»). Там же есть токены рабочих процессов SCM (`Token::Workflow`): по умолчанию они читают описание из `.obs/workflows.yml` в репозитории и сообщают статус обратно в систему управления исходниками. С какого выпуска это доступно, в этом разделе не уточняется. [Текущая ветка master, не 2.10.34: BSSrcServer/Scmsync.pm](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSrcServer/Scmsync.pm) [Текущая ветка master, не 2.10.34: triggerscmsync в bs_srcserver](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L400-L451) [Текущая ветка master, не 2.10.34: запрет фиксации в пакет под scmsync](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/bs_srcserver#L747) [Текущая ветка master, не 2.10.34: токен рабочих процессов SCM](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/api/app/models/token/workflow.rb#L1-L77)

#### Рекомендуемая схема (вывод автора)

Git – источник правды. Правки идут через запросы на слияние в Git, CI собирает пакет, выполняет проверки и принимает решение о допуске. В OBS попадают только проверенные исходники: CI загружает их в проект разработки через API от служебной учётной записи и пишет в комментарий фиксации хеш коммита. В доверенный проект правку передают запросом на принятие с рецензией, а прямые `osc ci` в доверенные проекты запрещают правами. Если пакет получает исходники через `obs_scm`, в `_service` закрепляют `revision`, а `url` указывает на внутренний Git, до которого у службы сервисов есть сеть.

Схему проверяют по истории пакета (`_history`). Для каждой ревизии в ней указаны автор и комментарий. Автором должна быть служебная учётная запись CI, а в комментарии должен стоять хеш существующего коммита. Порядок обмена между CI и OBS разобран в главе [«Контракт между CI и OBS»](#integration).

#### Типичные ошибки

- Разработчик фиксирует правку прямо в OBS, и Git с OBS расходятся. Это видно по `_history`: автор не служебная учётная запись или в комментарии нет хеша коммита.
- Результаты сервисов кладут в коммит. Файлы `_service:*` при обычной фиксации сервер исходников выбрасывает из набора, а запись файла с таким именем через API отклоняет с сообщением «file … is read-only»: параметр `force`, который снимает запрет на сервере исходников, frontend не передаёт. [Фиксация ревизии: addrev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L545-L616) [Запись файла: временная ревизия upload](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2747-L2759) [API: запись файла с параметром rev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L348-L367)
- В `_service` нет `revision`, и по ревизии OBS нельзя установить, из какого коммита собран пакет.
- Элемент `scmsync` записывают в `_meta` и ждут синхронизации. В 2.10.34 его только принимает схема.
- CI загружает файлы без `rev=upload`. Каждая загрузка становится отдельной ревизией, и история пакета перестаёт совпадать с историей коммитов.
- CI загружает только изменённые файлы и забывает удалить лишние. Старый архив (`hello-1.1.tar.xz` рядом с `hello-1.2.tar.xz`) остаётся в пакете, потому что ревизия `upload` начинается с последней ревизии.

### Берёт ли OBS исходники из вышестоящего OBS SUSE или openSUSE? Что такое «грязный» и «чистый» контур?

Сам по себе нет. Связь с вышестоящим OBS включает администратор: он создаёт проект с элементом `remoteurl` (interconnect). После этого проекты вышестоящего OBS видны под префиксом, на них можно ссылаться в путях сборки, их пакеты можно ветвить, а исходники и готовые RPM приходят по сети в момент сборки. «Грязным», то есть открытым рабочим, называют контур с такими связями, «чистым» (доверенным) – контур без внешних связей, куда попадает только прошедшее проверку. Для доверенной сборки живая связь не подходит, нужен импорт проверенных исходников.

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 340" width="100%" role="img" aria-label="Схема живой связи: вышестоящий OBS и внешний репозиторий пакетов слева, ваш OBS справа. Проект openSUSE.org с remoteurl создаёт администратор. Рабочие проекты ссылаются через path на openSUSE.org:openSUSE:Leap:15.5, ветвят удалённые пакеты через _link. Репозиторий с элементом download получает пакеты по требованию. Исходники и готовые RPM приходят из чужих систем в момент сборки." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q2a-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker></defs>
<rect x="0" y="0" width="720" height="340" rx="14" fill="var(--sub)"/>
<rect x="20" y="30" width="220" height="130" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="40" width="5" height="110" rx="2" fill="var(--red)"/>
<text x="36" y="52" font-size="14" fill="var(--main)" font-weight="600">Вышестоящий OBS</text>
<text x="36" y="74" font-size="13" fill="var(--dim)">api.opensuse.org/public</text>
<text x="36" y="93" font-size="13" fill="var(--dim)">исходники пакетов</text>
<text x="36" y="112" font-size="13" fill="var(--dim)">собранные RPM</text>
<rect x="20" y="200" width="220" height="110" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="210" width="5" height="90" rx="2" fill="var(--red)"/>
<text x="36" y="222" font-size="14" fill="var(--main)" font-weight="600">Внешний репозиторий</text>
<text x="36" y="244" font-size="13" fill="var(--dim)">rpmmd, susetags, deb, arch</text>
<text x="36" y="263" font-size="13" fill="var(--dim)">пакеты по требованию</text>
<rect x="278" y="18" width="424" height="306" rx="12" fill="none" stroke="var(--line)" stroke-width="2"/>
<text x="298" y="44" font-size="14" fill="var(--main)" font-weight="600">Ваш OBS</text>
<rect x="298" y="58" width="386" height="64" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="298" y="68" width="5" height="44" rx="2" fill="var(--red)"/>
<text x="314" y="80" font-size="14" fill="var(--main)" font-weight="600">Проект openSUSE.org</text>
<text x="314" y="102" font-size="13" fill="var(--dim)">remoteurl, создаёт администратор</text>
<rect x="298" y="136" width="386" height="86" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="298" y="146" width="5" height="66" rx="2" fill="var(--wait)"/>
<text x="314" y="158" font-size="14" fill="var(--main)" font-weight="600">Рабочие проекты</text>
<text x="314" y="180" font-size="13" fill="var(--dim)">path на openSUSE.org:openSUSE:Leap:15.5</text>
<text x="314" y="199" font-size="13" fill="var(--dim)">_link и branch на удалённые пакеты</text>
<rect x="298" y="236" width="386" height="74" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="298" y="246" width="5" height="54" rx="2" fill="var(--wait)"/>
<text x="314" y="258" font-size="14" fill="var(--main)" font-weight="600">Репозиторий с &lt;download&gt;</text>
<text x="314" y="280" font-size="13" fill="var(--dim)">DoD: метаданные и пакеты по запросу</text>
<path d="M240 90 L294 90" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2a-red)"/>
<path d="M240 140 L268 140 L268 178 L294 178" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2a-red)"/>
<path d="M240 272 L294 272" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2a-red)"/>
</svg>
<figcaption>Живая связь: исходники и готовые RPM приходят из вышестоящего OBS и внешних репозиториев в момент сборки, и их состав меняется без фиксации в вашем OBS.</figcaption>
</figure>

#### Как устроена связь

Interconnect создаёт администратор. В веб-интерфейсе страница доступна только ему и по умолчанию предлагает проект `openSUSE.org` с адресом `https://api.opensuse.org/public`. То же самое делает штатный тест OBS через `osc`: [Веб-интерфейс interconnect, только администратор](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/webui/interconnects_controller.rb#L1-L53) [Тест OBS: создание interconnect](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/0010_create_interconnect.ts#L8-L10) [Тестовый проект openSUSE.org](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/fixtures/openSUSE.org.xml#L1-L5)

```sh
osc meta prj openSUSE.org -F openSUSE.org.xml
```

```xml
<project name="openSUSE.org">
  <title>Remote OBS instance</title>
  <description>This project is representing a remote build service instance.</description>
  <remoteurl>https://api.opensuse.org/public</remoteurl>
</project>
```

Имя под префиксом переводится в имя удалённого проекта: `openSUSE.org:openSUSE:Leap:15.5` – это проект `openSUSE:Leap:15.5` на сервере из `remoteurl`. Функция `remoteprojid` поднимается по имени до локального проекта с `remoteurl` и отрезает префикс. [Имя под префиксом и удалённый проект](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L47-L90) [remoteurl и remoteproject в _meta проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L150-L151)

Дальше удалённые проекты используются как обычные. Тестовый домашний проект OBS собирается поверх репозиториев Leap: [Тестовый проект поверх Leap](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/fixtures/home:Admin.xml#L1-L13)

```xml
<project name="home:Admin">
  <title/>
  <description/>
  <person userid="Admin" role="maintainer"/>
  <repository name="openSUSE_Leap_15.4">
    <path project="openSUSE.org:openSUSE:Leap:15.4" repository="standard"/>
    <arch>x86_64</arch>
  </repository>
  <repository name="openSUSE_Leap_15.5">
    <path project="openSUSE.org:openSUSE:Leap:15.5" repository="standard"/>
    <arch>i586</arch>
  </repository>
</project>
```

Ветку удалённого пакета создаёт обычная команда `osc branch`. В штатном тесте реестра контейнеров это `osc branch openSUSE.org:openSUSE:Templates:Images:42.3:Base openSUSE-Leap-Container-Base BaseContainer`. Исходники удалённого пакета сервер исходников запрашивает у вышестоящего OBS, двоичные пакеты для сборки тоже приходят по сети, а планировщик добавляет удалённые репозитории в пул зависимостей наравне со своими. [Тест OBS: ветка удалённого пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/t/osc/0200-check_docker_registry.ts#L42-L51) [Исходники удалённого пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L352-L488) [Двоичные пакеты удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L741-L808) [Планировщик: удалённый репозиторий в пуле](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1176-L1188)

Только администратор может записать в `_meta` элементы `remoteurl`, `remoteproject` и `download`. Для элемента `path` на чужой проект проверяют, существует ли проект и не закрыт ли он флагом `access`. При сохранении проверяют, существует ли репозиторий и не указывает ли путь репозитория на него самого. Для имени под interconnect функция `Project.get_by_name` возвращает строку вместо объекта `Project`, проверка `access` к нему не применяется, а репозиторий удалённого проекта OBS при сохранении пути заводит у себя сам. Значит, после создания interconnect путь на вышестоящий OBS может поставить любой, кто правит свой проект, в том числе домашний (вывод автора по коду). [remoteurl и download только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1389-L1407) [Проверка элемента path](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1442-L1463) [get_by_name: строка для удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L395-L403) [Сохранение path: репозиторий и запрет пути на себя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project/update_from_xml_command.rb#L207-L226) [Репозиторий удалённого проекта заводится при записи пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L48-L60)

#### Download on Demand

Второй способ получать чужие двоичные пакеты – репозиторий с элементом `<download>`. Служба `bs_dodup` загружает метаданные внешнего репозитория, а планировщик помечает ещё не скачанные пакеты условным `hdrmd5` из символов `d0`. Если для сборки нужны ещё не скачанные пакеты, собираемый пакет получает состояние `blocked` с пояснением «downloading N dod packages». Задание для него не создаётся, а сервер репозиториев получает запрос на недостающие пакеты. Пример из тестовых данных OBS показывает только структуру: адреса, отпечаток и ключ в нём ненастоящие, для подключения их заменяют проверенными значениями своего репозитория. [Элемент download в схеме репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L46-L94) [Проверка данных внешнего источника](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L103-L138) [DoD: метка hdrmd5 для нескачанных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/DoD.pm#L42-L57) [DoD: проверка нужных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/DoD.pm#L146-L172) [DoD: запрос на скачивание](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/DoD.pm#L200-L237) [Задание ждёт пакеты DoD](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L964-L977) [Тестовый проект с DoD](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/test/fixtures/backend/download_on_demand/project_with_dod.xml#L1-L14)

```xml
<repository name='standard'>
  <download arch='i586' url='http://mola.org2' repotype='rpmmd'>
    <archfilter>i586, noarch</archfilter>
    <master url='http://opensuse.org' sslfingerprint='asdfasd'/>
    <pubkey>3jnlkdsjfoisdjf0932juro2ikjfdslñkfj</pubkey>
  </download>
  <arch>i586</arch>
  <arch>x86_64</arch>
</repository>
```

Механизм включает настройка экземпляра `download_on_demand`, в схеме базы frontend её значение по умолчанию – «включено». Если в `BSConfig.pm` задана переменная `$enable_download_on_demand`, действует она, и настройка экземпляра на backend уже не влияет. [download_on_demand по умолчанию в схеме базы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/db/structure.sql#L430-L430) [Источник настройки download_on_demand](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfiguration.pm#L31-L58)

#### Почему для доверенной сборки нужен импорт (вывод автора)

При живой связи состав сборки определяет чужая система. Ссылка `_link` без закреплённой ревизии раскрывается в текущее состояние вышестоящего пакета. Новая версия попадает в сборку без фиксации в своём OBS. Готовые RPM из удалённого репозитория или DoD поступают в сборочную среду без независимой проверки их происхождения, и свой OBS их из исходников не пересобирает. Доступность и содержимое вышестоящего OBS тоже никак не контролируются: через год воспроизвести сборку с опорой на вышестоящий OBS может не получиться. Поэтому связи с внешним миром выносят в отдельный контур, а в доверенный передают только проверенный набор исходников. [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241) [_link без rev раскрывается в текущую ревизию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L573-L590) [Без rev берётся последняя ревизия пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRevision.pm#L84-L90)

#### Двухконтурная схема

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 340" width="100%" role="img" aria-label="Схема двух контуров. Вышестоящий OBS связан только с открытым контуром. Открытый контур: interconnect, branch, сборка и отладка, результат – SRC-RPM. Шлюз обмена: набор SRC-RPM, опись SHA-256, проверка подписей и хешей, анализ кода, лицензий и поиск бинарных файлов. Доверенный контур без remoteurl и download: импорт исходников, сборка своими пакетами, выпуск только отсюда. Внешних связей у доверенного контура нет." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q2b-good" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--good)"/></marker><marker id="faq-q2b-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker><marker id="faq-q2b-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
<rect x="0" y="0" width="720" height="340" rx="14" fill="var(--sub)"/>
<rect x="20" y="18" width="210" height="52" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="28" width="5" height="32" rx="2" fill="var(--red)"/>
<text x="36" y="49.04" font-size="14" fill="var(--main)" font-weight="600">Вышестоящий OBS</text>
<path d="M125 70 L125 96" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2b-red)"/>
<rect x="20" y="100" width="210" height="220" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="20" y="110" width="5" height="200" rx="2" fill="var(--wait)"/>
<text x="36" y="122" font-size="14" fill="var(--main)" font-weight="600">Открытый контур</text>
<text x="36" y="144" font-size="13" fill="var(--dim)">interconnect, branch</text>
<text x="36" y="163" font-size="13" fill="var(--dim)">сборка и отладка</text>
<text x="36" y="182" font-size="13" fill="var(--dim)">результат: SRC-RPM</text>
<rect x="255" y="100" width="210" height="220" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="255" y="110" width="5" height="200" rx="2" fill="var(--b)"/>
<text x="271" y="122" font-size="14" fill="var(--main)" font-weight="600">Шлюз обмена</text>
<text x="271" y="144" font-size="13" fill="var(--dim)">набор SRC-RPM</text>
<text x="271" y="163" font-size="13" fill="var(--dim)">опись SHA-256</text>
<text x="271" y="182" font-size="13" fill="var(--dim)">подписи и хеши</text>
<text x="271" y="201" font-size="13" fill="var(--dim)">анализ кода</text>
<text x="271" y="220" font-size="13" fill="var(--dim)">лицензии</text>
<text x="271" y="239" font-size="13" fill="var(--dim)">бинарные файлы</text>
<text x="271" y="258" font-size="13" fill="var(--dim)">в архивах</text>
<rect x="490" y="100" width="210" height="220" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="490" y="110" width="5" height="200" rx="2" fill="var(--good)"/>
<text x="506" y="122" font-size="14" fill="var(--main)" font-weight="600">Доверенный контур</text>
<text x="506" y="144" font-size="13" fill="var(--dim)">без remoteurl</text>
<text x="506" y="163" font-size="13" fill="var(--dim)">и без &lt;download&gt;</text>
<text x="506" y="182" font-size="13" fill="var(--dim)">импорт исходников</text>
<text x="506" y="201" font-size="13" fill="var(--dim)">сборка своими</text>
<text x="506" y="220" font-size="13" fill="var(--dim)">пакетами</text>
<text x="506" y="239" font-size="13" fill="var(--dim)">выпуск только</text>
<text x="506" y="258" font-size="13" fill="var(--dim)">отсюда</text>
<path d="M230 210 L251 210" fill="none" stroke="var(--wait)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2b-wait)"/>
<path d="M465 210 L486 210" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q2b-good)"/>
<text x="595" y="50" font-size="13" fill="var(--red)" text-anchor="middle" font-weight="600">внешних связей нет</text>
<path d="M545 64 L645 64" stroke="var(--red)" stroke-width="2" stroke-dasharray="4 4"/>
</svg>
<figcaption>Двухконтурная схема: связь с внешним миром есть только у открытого контура, в доверенный попадает проверенный набор исходников, выпуск идёт только из доверенного хранилища.</figcaption>
</figure>

Открытый (рабочий) контур – отдельный экземпляр OBS со связью с вышестоящим OBS. В нём инженеры ветвят пакеты, обновляют версии, собирают и отлаживают их поверх вышестоящих репозиториев. Результат работы – набор SRC-RPM: в каждом обычно лежат рецепт и файлы, которые рецепт объявляет в строках `Source` и `Patch`. Архив, созданный сервисом, попадает в SRC-RPM, только если рецепт на него ссылается. Достаточность набора для выбранной конфигурации проверяют пробной сборкой без сети и без сервисов. Если она прошла, повторная сборка тоже обойдётся без них (вывод автора).

Набор передаётся в доверенный контур через шлюз обмена. Там по описи SHA-256 сверяют, не изменился ли набор при передаче. Если известен ключ поставщика, проверяют подписи пакетов. Затем анализируют код и лицензии, ищут готовые бинарные файлы внутри архивов (об этом следующий вопрос). Пакет, не прошедший проверку, в доверенный контур не попадает.

Доверенный (чистый) контур – другой экземпляр OBS без внешних связей. В нём нет проектов с `remoteurl` и репозиториев с `<download>`, пути ведут только на свои проекты, а `_link` – только на свои пакеты. Принятые исходники загружаются туда как обычные исходники пакетов, собираются собственными пакетами (как прийти к этому с нуля, разобрано в последнем вопросе раздела), подписываются ключом доверенного контура и публикуются. Выпуск и обновления получают только из доверенного хранилища.

Метаданные проектов для обоих контуров (имена условные):

```xml
<!-- Открытый контур: рабочий проект поверх Leap из вышестоящего OBS -->
<project name="Work:Leap">
  <title>Рабочий проект открытого контура</title>
  <description/>
  <repository name="openSUSE_Leap_15.5">
    <path project="openSUSE.org:openSUSE:Leap:15.5" repository="standard"/>
    <arch>x86_64</arch>
  </repository>
</project>
```

```xml
<!-- Доверенный контур: без remoteurl, без download, пути только на свои проекты -->
<project name="MyOS:Factory">
  <title>Доверенный проект</title>
  <description/>
  <repository name="standard">
    <arch>x86_64</arch>
  </repository>
</project>
```

Репозиторий `standard` без элемента `path` собирается только из собственных пакетов. Так устроен репозиторий `standard` проекта `openSUSE:Factory` (публичные метаданные на 14.12.2026). Пока своих пакетов нет, нужна раскрутка, она разобрана в последнем вопросе. [build.opensuse.org: _meta проекта openSUSE:Factory, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory/_meta)

Обмен набором можно организовать так (команды условные, адреса, имена и версии заменяются своими):

```sh
set -euo pipefail    # ошибка загрузки, сверки или подписи останавливает импорт до osc ci
# Открытый контур: список файлов результата и выгрузка SRC-RPM
OBS=https://obs-open.example.org PRJ=Work:Leap REPO=openSUSE_Leap_15.5
curl -fsS -u "$OBS_USER:$OBS_PASSWORD" "$OBS/build/$PRJ/$REPO/x86_64/hello"
curl -fsS -u "$OBS_USER:$OBS_PASSWORD" -O \
  "$OBS/build/$PRJ/$REPO/x86_64/hello/hello-1.2-1.1.src.rpm"
sha256sum *.src.rpm > MANIFEST.sha256

# Доверенный контур (osc настроен на его API): проверка и загрузка как исходников
sha256sum -c MANIFEST.sha256
rpm -K hello-1.2-1.1.src.rpm                 # подпись; строка нужна, если ключ поставщика импортирован
osc co MyOS:Factory
cd MyOS:Factory
mkdir hello
osc add hello
cd hello
rpm2cpio ../../hello-1.2-1.1.src.rpm | cpio -idm
osc ar
osc ci -m "импорт hello-1.2-1.1.src.rpm, SHA-256 по MANIFEST.sha256"
```

#### Типичные ошибки

- В доверенном экземпляре остался хотя бы один проект с `remoteurl`. Этого достаточно, чтобы любой проект поставил на него путь. Найти такие проекты можно перебором метаданных (сценарий условный):

```sh
osc api /source | grep -o 'name="[^"]*"' | cut -d'"' -f2 | while read -r p; do
  osc api "/source/$p/_meta" | grep -q -E '<remoteurl|<download' && echo "$p"
done
```

- После импорта в пакетах остались файлы `_link`, а в `_meta` проектов – элементы `<link project=…>` на проекты, которых в доверенном контуре нет. Перед загрузкой их ищут в наборе и в метаданных.
- DoD оставлен включённым. Даже если репозиториев с `<download>` пока нет, администратор может добавить такой репозиторий одной правкой `_meta`. Надёжнее задать `$enable_download_on_demand = 0` в `BSConfig.pm`.
- В SRC-RPM лежат готовые бинарные файлы, и они проходят в доверенный контур вместе с исходниками. Как их искать, разобрано в следующем вопросе.

### Можно ли брать в OBS только исходники и не допускать готовых бинарных файлов?

Да, но с оговоркой. OBS собирает каждый пакет в среде, которая сама состоит из двоичных пакетов: компилятора, `rpm`, библиотек. Требование «только исходники» выполнено, когда все пакеты этой среды тоже собраны в своём OBS из своих исходников. Для этого проводят раскрутку (bootstrap, следующий вопрос), а проверяют результат по описи среды `_buildenv` каждого пакета и по тому, кто и что загружал в обход сборки.

Так это требование формулируют испытательные лаборатории, органы по сертификации и сам регулятор – ФСТЭК России: никаких готовых бинарных файлов, никакой декомпиляции и обратной разработки (реверс-инжиниринга). Всё собирается из исходных текстов, которые находятся у разработчика: получены тем или иным способом и скопированы к себе.

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 440" width="100%" role="img" aria-label="Схема: откуда берутся пакеты сборочной среды. Слева семь каналов: Свой репозиторий: собрано из своих исходников; Репозитории path, собранные так же; Загрузка администратором: :full, результат пакета; Удалённый проект: interconnect, remoteurl; Репозиторий с &lt;download&gt;: DoD; _aggregate: готовые RPM другого проекта; preinstallimage: архив среды из репозитория пути. Справа сборочная среда задания: Preinstall, VMinstall, Required, Support, BuildRequires и их зависимости. Порядок: свой репозиторий, затем path; пакет с одним именем берётся из первого репозитория. Зелёным отмечено собранное из своих исходников, красным готовые RPM извне, жёлтым образ, который зависит от того, где он собран." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q3a-good" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--good)"/></marker><marker id="faq-q3a-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker><marker id="faq-q3a-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
<rect x="0" y="0" width="720" height="440" rx="14" fill="var(--sub)"/>
<rect x="20" y="20" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="20" y="30" width="5" height="24" rx="2" fill="var(--good)"/>
<text x="36" y="46.68" font-size="13" fill="var(--main)" font-weight="600">Свой репозиторий: собрано из своих исходников</text>
<path d="M430 42 L486 42" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-good)"/>
<rect x="20" y="74" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="20" y="84" width="5" height="24" rx="2" fill="var(--good)"/>
<text x="36" y="100.68" font-size="13" fill="var(--main)" font-weight="600">Репозитории path, собранные так же</text>
<path d="M430 96 L486 96" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-good)"/>
<rect x="20" y="128" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="138" width="5" height="24" rx="2" fill="var(--red)"/>
<text x="36" y="154.68" font-size="13" fill="var(--main)" font-weight="600">Загрузка администратором: :full, результат пакета</text>
<path d="M430 150 L486 150" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-red)"/>
<rect x="20" y="182" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="192" width="5" height="24" rx="2" fill="var(--red)"/>
<text x="36" y="208.68" font-size="13" fill="var(--main)" font-weight="600">Удалённый проект: interconnect, remoteurl</text>
<path d="M430 204 L486 204" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-red)"/>
<rect x="20" y="236" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="246" width="5" height="24" rx="2" fill="var(--red)"/>
<text x="36" y="262.68" font-size="13" fill="var(--main)" font-weight="600">Репозиторий с &lt;download&gt;: DoD</text>
<path d="M430 258 L486 258" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-red)"/>
<rect x="20" y="290" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="20" y="300" width="5" height="24" rx="2" fill="var(--red)"/>
<text x="36" y="316.68" font-size="13" fill="var(--main)" font-weight="600">_aggregate: готовые RPM другого проекта</text>
<path d="M430 312 L486 312" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-red)"/>
<rect x="20" y="344" width="410" height="44" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="20" y="354" width="5" height="24" rx="2" fill="var(--wait)"/>
<text x="36" y="370.68" font-size="13" fill="var(--main)" font-weight="600">preinstallimage: архив среды из репозитория пути</text>
<path d="M430 366 L486 366" fill="none" stroke="var(--wait)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3a-wait)"/>
<rect x="490" y="20" width="210" height="368" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="490" y="30" width="5" height="348" rx="2" fill="var(--b)"/>
<text x="506" y="42" font-size="14" fill="var(--main)" font-weight="600">Сборочная среда</text>
<text x="506" y="64" font-size="13" fill="var(--dim)">Preinstall</text>
<text x="506" y="83" font-size="13" fill="var(--dim)">VMinstall</text>
<text x="506" y="102" font-size="13" fill="var(--dim)">Required</text>
<text x="506" y="121" font-size="13" fill="var(--dim)">Support</text>
<text x="506" y="140" font-size="13" fill="var(--dim)">BuildRequires</text>
<text x="506" y="159" font-size="13" fill="var(--dim)">и их зависимости</text>
<text x="506" y="185.8" font-size="13" fill="var(--dim)">порядок: свой</text>
<text x="506" y="204.8" font-size="13" fill="var(--dim)">репозиторий, затем</text>
<text x="506" y="223.8" font-size="13" fill="var(--dim)">path; одно имя</text>
<text x="506" y="242.8" font-size="13" fill="var(--dim)">берётся из первого</text>
<text x="506" y="261.8" font-size="13" fill="var(--dim)">репозитория</text>
<rect x="20" y="409" width="14" height="14" rx="3" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<text x="40" y="420" font-size="13" fill="var(--dim)">собрано из своих исходников</text>
<rect x="236.5200000000001" y="409" width="14" height="14" rx="3" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<text x="256.5200000000001" y="420" font-size="13" fill="var(--dim)">готовые RPM извне</text>
<rect x="393.8900000000001" y="409" width="14" height="14" rx="3" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<text x="413.8900000000001" y="420" font-size="13" fill="var(--dim)">зависит от места сборки образа</text>
</svg>
<figcaption>Каналы, по которым пакеты попадают в сборочную среду. Требование «только из своих исходников» выполнено, когда работают только зелёные каналы, а образ собран в своих проектах.</figcaption>
</figure>

#### Откуда берутся пакеты сборочной среды

Состав среды считает планировщик при создании задания. К зависимостям из рецепта (`BuildRequires`) добавляются пакеты `Preinstall`, `Required` и `Support` из prjconf, а если в `_service` есть сервисы с `mode="buildtime"`, то и их программы: пакет `obs-service-<имя>` или замена из строки `Substitute: obs-service:<имя> …`. Их тоже учитывают, когда подбирают затравку. Отрицательные зависимости (`-имя`) убираются, и всё раскрывается по зависимостям пакетов до полного набора. Затем добавляются `VMinstall`. В задании записи `bdep` получают пометки `preinstall`, `vminstall` и `runscripts` в зависимости от роли пакета. В ответе `_buildinfo` к ним добавляются проект и репозиторий, откуда будет взят пакет, а также его версия. [Состав среды и записи bdep](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L933-L1045) [Сервисы buildtime из _service передаются планировщику](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1656-L1663) [Пакеты сервисов buildtime в среде сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L903-L915) [obs-build: состав среды get_build · Build.pm · 517–565](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L517-L565) [obs-build: Preinstall, VMinstall и preinstallexpand · Build.pm · 491–514](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L491-L514)

Из какого репозитория взять пакет с данным именем, зависит от порядка поиска. Первым в пути стоит сам собираемый репозиторий, за ним идут его элементы `path`. Дальше раскрывается только последний элемент списка: добавляется его `path`, затем путь нового последнего элемента и так далее. Планировщик добавляет репозитории в пул в этом порядке, а библиотека perl-BSSolv учитывает пакет с данным именем только из первого репозитория, где оно встретилось (в коде – комментарий «first repo wins»). Код perl-BSSolv в дерево OBS не входит, пакет сервера 2.10.34 требует `perl-BSSolv >= 0.36`; ссылка ведёт на текущую версию библиотеки, на сервере может стоять другая. [Раскрытие пути: свой репозиторий первым](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L739-L768) [Пул пакетов по раскрытому пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L388-L448) [perl-BSSolv, текущая версия: create_considered, «first repo wins»](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L3139-L3250) [Пакет сервера требует build и perl-BSSolv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L105-L106)

Собранное в своём OBS из своих исходников попадает в пул как результаты пакетов собираемого репозитория и репозиториев пути. Готовые RPM, собранные в другом месте, приходят такими путями:

- загрузка администратором прямо в `:full` репозитория запросом `PUT /build/<проект>/<репозиторий>/<арх>/_repository/<файл>`. Через frontend это разрешено только администратору, а после записи сервер репозиториев ставит событие `scanrepo`; [Загрузка RPM в :full и событие scanrepo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1529-L1587) [Маршруты файлов результата и _repository](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4303-L4305) [API: загрузка двоичных файлов только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L15-L29)
- загрузка готового результата пакета запросом `POST /build/<проект>/<репозиторий>/<арх>/<пакет>`, тоже только для администратора; [API: загрузка результата пакета только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L2-L23) [Маршрут загрузки результата пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4294-L4294) [Приём готовой копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L65)
- удалённый проект через interconnect (предыдущий вопрос);
- репозиторий с `<download>` (там же);
- пакет с `_aggregate`, который копирует готовые результаты другого проекта, в том числе удалённого. [Схема _aggregate](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L219-L232) [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [_aggregate из удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L317-L324)

Отдельно стоит образ `preinstallimage` – архив уже установленной среды. Он сам собран в одном из репозиториев пути, и чьи пакеты в нём лежат, зависит от того, где его собирали.

#### Как добиться «всё собрано из своих исходников»

Правило одно: в пул доверенного репозитория не должен попадать ни один пакет, собранный вне своих проектов. На практике это сводится к следующим настройкам (вывод автора):

- В доверенном экземпляре нет проектов с `remoteurl`, а значит, нет и путей на удалённые проекты.
- Репозиториев с `<download>` нет, настройка `download_on_demand` выключена, а в `BSConfig.pm` задано `$enable_download_on_demand = 0`. Значение из `BSConfig.pm` имеет приоритет, поэтому настройка экземпляра на backend не действует. [Источник настройки download_on_demand](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfiguration.pm#L31-L58)
- Элементы `path` и `<link project=…>` ведут только на свои проекты. Проверять нужно раскрытый путь, а не только свой `_meta`: путь последнего элемента подтягивается автоматически. Раскрытый путь виден в `_buildinfo` как список элементов `<path>`.
- В доверенных проектах нет пакетов с `_aggregate`, кроме агрегации собственных проектов.
- Загрузка в `_repository` и загрузка готовых результатов пакета используются только для затравки на время раскрутки. Права администратора выдаются ограниченно, а их использование записывается в журнал.
- Образ `preinstallimage` берётся только из репозиториев пути, поэтому при правильных путях он тоже собран в своём OBS. Образ подходит, только если для каждого его пакета среди зависимостей сборки есть пакет с тем же `hdrmd5`. Для пакетов из образа в описи `_buildenv` записывается проект, где лежит пакет с тем же `hdrmd5`. [Выбор образа preinstallimage](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L138-L168) [Образ подходит, только если совпали все hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2005-L2022) [Происхождение пакетов образа по пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L1940-L1962)

Сама раскрутка разобрана в следующем вопросе.

#### Доказательство: `_buildinfo` и `_buildenv`

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 290" width="100%" role="img" aria-label="Схема проверки: _buildinfo – прогноз, что OBS выбрал бы сейчас; сборка: узел скачивает пакеты по пути; _buildenv – факт: имя, проект, репозиторий и hdrmd5 каждого пакета; проверка в CI: все ли проекты из списка разрешённых и подтверждено ли происхождение каждого hdrmd5. Да – допуск, нет – стоп до разбора. При итоге unchanged файлы прежней сборки остаются, опись тоже прежняя." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q3b-dim" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--dim)"/></marker><marker id="faq-q3b-good" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--good)"/></marker><marker id="faq-q3b-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker><marker id="faq-q3b-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
<rect x="0" y="0" width="720" height="290" rx="14" fill="var(--sub)"/>
<rect x="20" y="40" width="150" height="100" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="20" y="50" width="5" height="80" rx="2" fill="var(--b)"/>
<text x="36" y="62" font-size="14" fill="var(--main)" font-weight="600">_buildinfo</text>
<text x="36" y="84" font-size="13" fill="var(--dim)">прогноз: что OBS</text>
<text x="36" y="103" font-size="13" fill="var(--dim)">выбрал бы сейчас</text>
<rect x="198" y="40" width="142" height="100" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="198" y="50" width="5" height="80" rx="2" fill="var(--b)"/>
<text x="214" y="62" font-size="14" fill="var(--main)" font-weight="600">Сборка</text>
<text x="214" y="84" font-size="13" fill="var(--dim)">узел скачивает</text>
<text x="214" y="103" font-size="13" fill="var(--dim)">пакеты по пути</text>
<rect x="368" y="40" width="162" height="100" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="368" y="50" width="5" height="80" rx="2" fill="var(--good)"/>
<text x="384" y="62" font-size="14" fill="var(--main)" font-weight="600">_buildenv</text>
<text x="384" y="84" font-size="13" fill="var(--dim)">факт: имя, проект,</text>
<text x="384" y="103" font-size="13" fill="var(--dim)">репозиторий, hdrmd5</text>
<rect x="558" y="40" width="142" height="100" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="558" y="50" width="5" height="80" rx="2" fill="var(--b)"/>
<text x="574" y="62" font-size="14" fill="var(--main)" font-weight="600">Проверка CI</text>
<text x="574" y="84" font-size="13" fill="var(--dim)">все проекты</text>
<text x="574" y="103" font-size="13" fill="var(--dim)">разрешены?</text>
<path d="M170 90 L194 90" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3b-dim)"/>
<path d="M340 90 L364 90" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3b-dim)"/>
<path d="M530 90 L554 90" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3b-dim)"/>
<rect x="558" y="176" width="142" height="42" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="558" y="186" width="5" height="22" rx="2" fill="var(--good)"/>
<text x="574" y="201.68" font-size="13" fill="var(--main)" font-weight="600">да: допуск</text>
<rect x="558" y="230" width="142" height="42" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="558" y="240" width="5" height="22" rx="2" fill="var(--red)"/>
<text x="574" y="255.68" font-size="13" fill="var(--main)" font-weight="600">нет: стоп</text>
<path d="M629 140 L629 172" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3b-good)"/>
<path d="M700 116 L712 116 L712 251 L704 251" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q3b-red)"/>
<rect x="198" y="176" width="332" height="70" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="198" y="186" width="5" height="50" rx="2" fill="var(--wait)"/>
<text x="214" y="198" font-size="14" fill="var(--main)" font-weight="600">Итог unchanged</text>
<text x="214" y="220" font-size="13" fill="var(--dim)">файлы и опись остаются от прежней сборки</text>
<path d="M449 172 L449 144" fill="none" stroke="var(--wait)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#faq-q3b-wait)"/>
</svg>
<figcaption>Прогноз и факт: _buildinfo показывает, что OBS выбрал бы сейчас, опись _buildenv – из чего пакет собран; доказательством она служит вместе с правами и журналом администратора. Пакеты с итогом unchanged проверяют отдельно.</figcaption>
</figure>

`_buildinfo` – прогноз. Сервер репозиториев считает его в момент запроса: заново строит контекст планировщика, раскрывает путь и зависимости и отвечает тем, что OBS выбрал бы сейчас. В ответе есть раскрытый путь (`<path>`), образ среды (`<preinstallimage>`), если он подошёл, и записи `bdep` с проектом, репозиторием и версией. Запрос доступен через API и `osc api`, параметр `debug=1` добавляет трассировку раскрытия зависимостей. [Маршруты API /build](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L487-L499) [API: _buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L101-L115) [_buildinfo считается при запросе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L44-L126) [Дополнение ответа _buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L181-L203) [Схема buildinfo, bdep, path, preinstallimage](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L514-L611)

```sh
osc api /build/MyOS:Factory/standard/x86_64/hello/_buildinfo
osc api '/build/MyOS:Factory/standard/x86_64/hello/_buildinfo?debug=1'
```

Фрагмент ответа (значения условные, состав атрибутов взят из схемы BSXML):

```xml
<buildinfo project="MyOS:Factory" repository="standard" package="hello">
  <arch>x86_64</arch>
  <srcmd5>…</srcmd5>
  <file>hello.spec</file>
  <bdep name="rpm" preinstall="1" version="…" release="…" arch="x86_64"
        project="MyOS:Factory" repository="standard"/>
  <bdep name="gcc" version="…" release="…" arch="x86_64"
        project="MyOS:Factory" repository="standard"/>
  <path project="MyOS:Factory" repository="standard"/>
</buildinfo>
```

`_buildenv` – факт. При обычной сборке сборочный узел записывает для каждой скачанной двоичной зависимости проект и репозиторий, откуда она реально получена, и её `hdrmd5`. Это не относится к образам KIWI, сборкам по `Dockerfile` или `fissile.yml`, дельта-сборкам и последующим шагам. Опись сохраняется в `OTHER/_buildenv` и отправляется на сервер вместе с остальными результатами. Сервер репозиториев отдаёт его как любой файл результата, и так же его читает сам сервер исходников в команде `collectbuildenv`. [Опись среды: заголовок _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2930-L2944) [Режимы без описи: KIWI, Dockerfile, fissile.yml](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2290-L2300) [Скачивание зависимостей и запись в опись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2302-L2408) [Запись OTHER/_buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3249-L3251) [Файлы результата, включая OTHER](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3855-L3893) [Выдача файла результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1478-L1508) [collectbuildenv читает _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3720-L3741)

```sh
osc api /build/MyOS:Factory/standard/x86_64/hello/_buildenv
```

```xml
<buildinfo project="MyOS:Factory" repository="standard" package="hello">
  <arch>x86_64</arch>
  <srcmd5>…</srcmd5>
  <verifymd5>…</verifymd5>
  <bdep name="rpm" hdrmd5="…" project="MyOS:Factory" repository="standard"/>
  <bdep name="gcc" hdrmd5="…" project="MyOS:Factory" repository="standard"/>
</buildinfo>
```

Доказательством служит `_buildenv`, но у него есть четыре ограничения. Итог `unchanged` означает, что сценарий сравнения признал новый результат совпадающим с прежним (о сценарии – в следующем вопросе). Тогда сборочный узел отправляет только журнал и метаданные, а планировщик сохраняет прежние файлы результата, в том числе `_buildenv` от предыдущей сборки. Если в исходниках пакета лежит собственный `_buildenv`, сборка идёт по нему, а выходная опись остаётся пустой. Для образов KIWI и сборок по `Dockerfile` и `fissile.yml` опись не пишется вовсе, их проверяют отдельно. [Итог unchanged у сборочного узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3914-L3920) [Признак одинакового результата даёт итог unchanged](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3852-L3854) [Файлы результата, включая OTHER](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3855-L3893) [В результат сборки добавляются журнал и, если есть файл .build.meta, метаданные](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3948-L3949) [Итог unchanged: прежние файлы остаются](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L471-L493) [Скачивание зависимостей и запись в опись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2302-L2408) [Режимы без описи: KIWI, Dockerfile, fissile.yml](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2290-L2300)

Четвёртое ограничение важнее остальных. Опись называет проект и репозиторий, откуда пакет скачан, но не то, как он туда попал. RPM, который администратор загрузил прямо в `:full` проекта Factory, в описи тоже записан как пакет из Factory. Такие файлы выявляет сверка. Для каждой зависимости проверяют, есть ли её `hdrmd5` среди текущих результатов пакетов своего репозитория (запрос `view=binaryversions`); файл, загруженный прямо в `:full`, в список результатов пакетов не попадает, но виден в списке самого `:full` (`_repository?view=binaryversions`). Скрипт ниже смотрит оба списка и сообщит о возможной прямой загрузке, если `hdrmd5` есть в `:full`, но не среди результатов. Совпадение `hdrmd5` означает совпадение значения MD5, записанного в сигнатурном заголовке RPM (тег 1004, OBS читает его, а не пересчитывает); целостность файла и то, как он попал в репозиторий, такая сверка сама по себе не подтверждает. Результаты пакетов с `_aggregate` и пакеты образа среды проверяют отдельно. Если администратор загрузил готовый результат пакета запросом `POST`, скрипт не отличит его от собранного: планировщик помещает его в репозиторий тем же способом, но записи в истории заданий не создаёт. Поэтому права администратора и журнал его действий входят в доказательство наравне с описью (вывод автора). [Загрузка RPM в :full и событие scanrepo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1529-L1587) [Загруженный результат пакета: без записи в историю заданий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L38-L103) [view=binaryversions: hdrmd5 результатов пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L311-L349) [Сводка результатов пакетов репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer.pm#L61-L85) [_repository?view=binaryversions: состав :full с hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L221-L308) [obs-build: hdrmd5 из сигнатурного заголовка RPM · Build/Rpm.pm · 1023–1074](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L1023-L1074) [Скачивание зависимостей и запись в опись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2302-L2408)

#### Автоматическая проверка в CI

Скрипт ниже проходит по всем пакетам репозитория. Сначала он проверяет сам репозиторий: сборка должна быть завершена (состояние `finished`, `publishing`, `published` или `unpublished`), а пересчёт закончен (нет признака `dirty`). Иначе это нарушение, и проверку повторяют позже. Пакеты в состоянии `excluded` и `disabled` скрипт пропускает, любое другое состояние, кроме `succeeded`, считает нарушением. Для каждого собранного пакета он проверяет:

- прогноз `_buildinfo` посчитан без ошибки, раскрытый путь не пуст, путь, образ среды и все зависимости прогноза не выходят за список разрешённых (дополнительные исходники с `repoarch="src"` сверяются только по проекту);
- опись `_buildenv` не пуста и без ошибки, каждая зависимость пришла из разрешённого проекта (или пары «проект/репозиторий», если они заданы так), имеет `hdrmd5`, и этот `hdrmd5` есть среди результатов пакетов того же репозитория. Если он есть только в `:full` (`_repository`), возможна прямая загрузка, и это нарушение до проверки. Если его нет ни там, ни там, происхождение по текущему состоянию репозитория не подтверждено: зависимость могли заменить после сборки (в том числе внутри цикла) или это была прямая загрузка, позже заменённая. Это тоже нарушение. Ключ `--replaced-ok` переводит в предупреждения все такие случаи сразу, разбора он не проверяет: его применяют, только когда полный перечень разобран по журналу загрузок администратора на неизменном составе репозитория, а при новых случаях проверку повторяют без ключа;
- последнее задание в истории есть и закончилось итогом `succeeded`; его `srcmd5`, `versrel` и `bcnt` совпадают с описью, то есть опись относится именно к этой сборке, а идентификатор раскрытых исходников `verifymd5` (если его нет, `srcmd5`) в прогнозе совпадает с описью, то есть исходники с тех пор не менялись (у пакетов с `_link` сравнивают именно его: `srcmd5` может смениться и без смены файлов). С ключом `--since` (время начала прохода в секундах Unix) нарушением считается и задание, созданное раньше: оно могло собираться по прежней конфигурации.

Если последняя сборка дала `unchanged`, пакет помечается: его опись старая. С ключом `--unchanged-ok` такие пакеты выводятся предупреждением, а не нарушением. Скрипт рассчитан на сборки пакетов: у образов KIWI и контейнеров файла `_buildenv` нет, скрипт сообщит, что запрос вернул 404, и их проверяют отдельно. Сверка `hdrmd5` идёт с текущим составом репозитория. Если зависимость после сборки пакета заменили новой версией, а сам пакет не пересобрали (при `rebuild="local"`, если зависимость пришла только через `Support`, и у пакетов циклов), скрипт сообщит о неподтверждённом происхождении. В цикле пакет может остаться собранным на прежней сборке партнёра: для локальной зависимости с доступной `.meta` планировщик берёт при расчёте описи её, а не `hdrmd5`, и если рассчитанная опись не изменилась, смена одного `hdrmd5` пересборку по зависимостям не назначает (вывод автора по коду). При итоге `unchanged` с ключом `--unchanged-ok` сверку `hdrmd5` и идентификаторов сборки не выполняют: опись старая. Нужен только Python 3 из стандартной поставки, учётные данные берутся из переменных `OBS_USER` и `OBS_PASSWORD`, код возврата 1 останавливает конвейер. На каждый пакет уходит три запроса и ещё по два на каждый репозиторий из описей, поэтому для репозиториев с тысячами пакетов проверку запускают отдельной задачей. Скрипт проверен на синтетических ответах, собранных по схемам BSXML; на своём экземпляре его сначала запускают вручную. [Признак dirty в _result](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2771-L2775) [Состояния репозитория: finished, publishing, published, unpublished](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1813-L1825) [История заданий и фильтры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3105-L3130) [Поля записи истории заданий](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L942-L956) [readytime – время создания задания](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L299) [Опись среды: заголовок _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2930-L2944) [verifymd5 в задании и прогнозе](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L766-L766) [view=binaryversions: hdrmd5 результатов пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L311-L349) [Сводка результатов пакетов репозитория](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer.pm#L61-L85) [_repository?view=binaryversions: состав :full с hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L221-L308) [Ошибка расчёта попадает в _buildinfo элементом error](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L113-L125) [Решение о пересборке по описям .meta зависимостей](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L179-L260)

```python
#!/usr/bin/env python3
r"""Проверка: каждый пакет репозитория собран в среде только из разрешённых проектов OBS.

Читает через API OBS: состояние пакетов (_result), прогноз среды (_buildinfo),
фактическую опись среды (_buildenv), последнюю запись истории заданий (_jobhistory)
и списки результатов пакетов разрешённых репозиториев (view=binaryversions).
Рассчитан на сборки пакетов (spec и подобные); образы KIWI и контейнеры описи не имеют.
Учётные данные берутся из переменных OBS_USER и OBS_PASSWORD.
Код возврата 0 – нарушений нет, 1 – есть нарушения, они выведены построчно.

Разрешённые источники (--allow) через запятую: «проект» – любой его репозиторий,
«проект/репозиторий» – только этот репозиторий.

Пример:
  OBS_USER=ci-bot OBS_PASSWORD=... python3 check_buildenv.py \
      --api https://obs.example.org --project MyOS:Factory \
      --repository standard --arch x86_64 --allow MyOS:Factory/standard \
      --since "$START"
"""
import argparse
import base64
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

SKIP = {'excluded', 'disabled'}
DONE = {'finished', 'publishing', 'published', 'unpublished'}   # сборка репозитория завершена


class BadAnswer(Exception):
    pass


def md5ok(x):
    return bool(x) and len(x) == 32 and all(ch in '0123456789abcdef' for ch in x)


def q(s):
    return urllib.parse.quote(s, safe=':')


class Obs:
    def __init__(self, api):
        self.api = api.rstrip('/')
        pair = os.environ['OBS_USER'] + ':' + os.environ['OBS_PASSWORD']
        self.auth = 'Basic ' + base64.b64encode(pair.encode()).decode()

    def get(self, path, root):
        req = urllib.request.Request(self.api + path, headers={'Authorization': self.auth})
        with urllib.request.urlopen(req, timeout=300) as r:
            doc = ET.fromstring(r.read())
        if doc.tag != root:
            raise BadAnswer(f'{path}: ожидался <{root}>, получен <{doc.tag}>')
        return doc


class Allow:
    def __init__(self, spec):
        items = [x.strip() for x in spec.split(',') if x.strip()]
        self.projects = {x for x in items if '/' not in x}
        self.repos = {tuple(x.split('/', 1)) for x in items if '/' in x}

    def __call__(self, project, repository):
        return project in self.projects or (project, repository) in self.repos

    def project(self, project):
        return project in self.projects or any(p == project for p, _ in self.repos)


class Built:
    """Откуда взялся пакет с данным hdrmd5 в репозитории разрешённого проекта.

    'built' – среди результатов пакетов; 'full' – только в :full, возможна прямая загрузка;
    None – ни в одном списке соответствия нет, происхождение не подтверждено."""

    def __init__(self, obs, arch):
        self.obs, self.arch, self.cache = obs, arch, {}

    def where(self, project, repository, hdrmd5):
        key = (project, repository)
        if key not in self.cache:
            base = f'/build/{q(project)}/{q(repository)}/{q(self.arch)}'
            res = self.obs.get(base + '?view=binaryversions', 'packagebinaryversionlist')
            full = self.obs.get(base + '/_repository?view=binaryversions', 'binaryversionlist')
            self.cache[key] = ({b.get('hdrmd5') for b in res.iter('binary') if b.get('hdrmd5')},
                               {b.get('hdrmd5') for b in full.iter('binary') if b.get('hdrmd5')})
        built, full = self.cache[key]
        return 'built' if hdrmd5 in built else 'full' if hdrmd5 in full else None


def check_package(obs, base, pkg, allow, built, since=None, unchanged_ok=False, replaced_ok=False):
    """Возвращает список нарушений для одного пакета."""
    bad = []
    hist = obs.get(f'{base}/_jobhistory?package={q(pkg)}&limit=1', 'jobhistlist')
    last = hist.find('jobhist')
    if last is None:
        return [f'{pkg}: в истории заданий нет записей, свежесть сборки не подтверждена']
    code = last.get('code')
    old = False                       # опись осталась от прежней сборки
    if since is not None and int(last.get('readytime') or 0) < since:
        bad.append(f'{pkg}: последнее задание создано до начала проверяемого прохода')
    if code == 'unchanged':
        old = True
        msg = f'{pkg}: последняя сборка дала unchanged, опись среды осталась от прежней сборки'
        if unchanged_ok:
            print('предупреждение: ' + msg, file=sys.stderr)
        else:
            bad.append(msg)
    elif code != 'succeeded':
        bad.append(f'{pkg}: последнее задание завершилось с итогом {code}')

    info = obs.get(f'{base}/{q(pkg)}/_buildinfo', 'buildinfo')
    if info.find('error') is not None:
        bad.append(f'{pkg}: прогноз _buildinfo с ошибкой: {info.findtext("error")}')
    paths = info.findall('path')
    if not paths:
        bad.append(f'{pkg}: в прогнозе нет пути поиска')
    for p in paths:
        if not allow(p.get('project'), p.get('repository')):
            bad.append(f'{pkg}: путь поиска содержит {p.get("project")}/{p.get("repository")}')
    img = info.find('preinstallimage')
    if img is not None and not allow(img.get('project'), img.get('repository')):
        bad.append(f'{pkg}: образ среды из {img.get("project")}/{img.get("repository")}')
    for d in info.findall('bdep'):
        if not d.get('project'):
            bad.append(f'{pkg}: в прогнозе у {d.get("name")} не указан проект')
        elif d.get('repoarch') == 'src':          # дополнительные исходники, репозитория у них нет
            if not allow.project(d.get('project')):
                bad.append(f'{pkg}: прогноз берёт исходники {d.get("name")} из {d.get("project")}')
        elif not allow(d.get('project'), d.get('repository')):
            bad.append(f'{pkg}: прогноз берёт {d.get("name")} из {d.get("project")}/{d.get("repository")}')

    env = obs.get(f'{base}/{q(pkg)}/_buildenv', 'buildinfo')
    if env.find('error') is not None:
        bad.append(f'{pkg}: в описи среды ошибка: {env.findtext("error")}')
    deps = env.findall('bdep')
    if not deps:
        bad.append(f'{pkg}: опись среды пуста')
    for d in deps:
        prj, repo, md5 = d.get('project'), d.get('repository'), d.get('hdrmd5')
        if not allow(prj, repo):
            bad.append(f'{pkg}: {d.get("name")} получен из {prj}/{repo}')
        elif not md5ok(md5):
            bad.append(f'{pkg}: у {d.get("name")} нет корректного hdrmd5')
        elif not old:
            src = built.where(prj, repo, md5)
            if src == 'full':
                bad.append(f'{pkg}: {d.get("name")} из {prj}/{repo} есть только в :full, среди результатов '
                           'пакетов его нет: возможна прямая загрузка, нужна проверка')
            elif src is None:
                msg = (f'{pkg}: для {d.get("name")} из {prj}/{repo} hdrmd5={md5} не найден ни среди результатов '
                       'пакетов, ни в :full: происхождение по текущему состоянию не подтверждено (замена после '
                       'сборки, в том числе в цикле, или заменённая прямая загрузка)')
                if replaced_ok:
                    print('предупреждение: ' + msg, file=sys.stderr)
                else:
                    bad.append(msg)
    if not old:
        # опись должна относиться к последнему заданию, а задание – к текущим исходникам
        for f in ('srcmd5', 'versrel', 'bcnt'):
            a, b = last.get(f), env.findtext(f)
            if not a or a != b:
                bad.append(f'{pkg}: опись среды не относится к последнему заданию ({f}: {b} и {a})')
        # раскрытые исходники: verifymd5 (у пакетов с _link srcmd5 может смениться без смены файлов)
        if info.find('error') is None:
            now = info.findtext('verifymd5') or info.findtext('srcmd5')
            then = env.findtext('verifymd5') or env.findtext('srcmd5')
            if not (md5ok(now) and md5ok(then)):
                bad.append(f'{pkg}: нет корректного идентификатора исходников в прогнозе или описи, '
                           'сравнение невозможно')
            elif now != then:
                bad.append(f'{pkg}: исходники изменились после сборки (различаются verifymd5, '
                           'а если его нет, srcmd5 прогноза и описи)')
    return bad


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--api', required=True)
    ap.add_argument('--project', required=True)
    ap.add_argument('--repository', default='standard')
    ap.add_argument('--arch', default='x86_64')
    ap.add_argument('--allow', required=True,
                    help='разрешённые проекты или проект/репозиторий через запятую')
    ap.add_argument('--since', type=int,
                    help='время начала прохода (секунды Unix): задание, созданное раньше, – нарушение')
    ap.add_argument('--replaced-ok', action='store_true',
                    help='все случаи, когда hdrmd5 зависимости не найден ни в одном списке, выводить '
                         'предупреждением; только после разбора полного перечня на неизменном репозитории')
    ap.add_argument('--unchanged-ok', action='store_true',
                    help='итог unchanged выводить предупреждением, а не нарушением')
    a = ap.parse_args(argv)
    allow = Allow(a.allow)
    obs = Obs(a.api)
    built = Built(obs, a.arch)
    base = f'/build/{q(a.project)}/{q(a.repository)}/{q(a.arch)}'
    bad, seen = [], 0
    try:
        res = obs.get(f'/build/{q(a.project)}/_result?repository={q(a.repository)}&arch={q(a.arch)}',
                      'resultlist')
    except (urllib.error.URLError, ET.ParseError, BadAnswer) as e:
        print(f'состояние пакетов не получено: {e}')
        return 1
    results = res.findall('result')
    if not results:
        bad.append('в ответе _result нет репозитория')
    for r in results:
        where = f'{r.get("project")}/{r.get("repository")}/{r.get("arch")}'
        if r.get('dirty') == 'true':
            bad.append(f'{where}: планировщик ещё пересчитывает репозиторий, проверку повторить позже')
        if r.get('code') not in DONE:
            bad.append(f'{where}: сборка репозитория не завершена, состояние {r.get("code")}')
    for st in res.iter('status'):
        pkg, code = st.get('package'), st.get('code')
        if code in SKIP:
            continue
        seen += 1
        if code != 'succeeded':
            bad.append(f'{pkg}: состояние {code}')
            continue
        try:
            bad.extend(check_package(obs, base, pkg, allow, built, a.since, a.unchanged_ok, a.replaced_ok))
        except urllib.error.HTTPError as e:
            bad.append(f'{pkg}: запрос {e.url} вернул {e.code}')
        except (urllib.error.URLError, ET.ParseError, BadAnswer, ValueError) as e:
            bad.append(f'{pkg}: ответ не получен или не разобран: {e}')
    if not seen:
        bad.append('в репозитории нет пакетов для проверки')
    for line in bad:
        print(line)
    print(f'проверено пакетов: {seen}, нарушений: {len(bad)}', file=sys.stderr)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
```

Запуск в CI:

```sh
export OBS_USER=ci-bot OBS_PASSWORD="$CI_OBS_PASSWORD"
python3 check_buildenv.py --api https://obs.example.org \
  --project MyOS:Factory --repository standard --arch x86_64 \
  --allow MyOS:Factory/standard
```

#### Бинарные файлы внутри исходных архивов

Даже если среда сборки своя, в архиве исходников могут лежать готовые файлы: разделяемые и статические библиотеки (`.so`, `.a`), объектные файлы (`.o`), архивы и классы Java (`.jar`, `.class`), байт-код Python (`.pyc`), программы для Windows (`.exe`, `.dll`), образы прошивок. Если рецепт их не пересобирает, они попадают в пакет без компиляции. Искать их можно по содержимому и по именам (сценарий условный, пути заменяются своими):

```sh
mkdir -p /tmp/scan && cd /tmp/scan
for a in /path/to/hello/*.tar.*; do
  mkdir -p "x/${a##*/}" && tar -xf "$a" -C "x/${a##*/}"
done
# 1. По содержимому: исполняемые файлы, библиотеки, архивы и байт-код
find x -type f -print0 | xargs -0 file -N | \
  grep -E 'ELF|PE32|Mach-O|current ar archive|Java archive|compiled Java class|byte-compiled|Zip archive'
# 2. По именам
find x -type f \( -name '*.so' -o -name '*.so.*' -o -name '*.a' -o -name '*.o' \
  -o -name '*.jar' -o -name '*.class' -o -name '*.pyc' -o -name '*.exe' -o -name '*.dll' \
  -o -name '*.bin' -o -name '*.fw' \)
```

Вложенные архивы распаковывают тем же способом. Если у файла нет расширения, размер у него заметный, а `file` определяет его как `data`, такой файл разбирают вручную: так часто выглядят прошивки.

Что делать с найденным (вывод автора). Если файл для сборки не нужен (готовая библиотека для другой платформы, кэш), его удаляют в `%prep` и проверяют, что пакет собирается без него. Если файл нужен и его можно собрать, его собирают из исходников в том же пакете или отдельным пакетом, а готовый удаляют. Если исходников у файла нет (прошивка, тестовый образ), архив перепаковывают без него и записывают в описи, что и почему удалено. Если без такого файла обойтись нельзя, исключение утверждает ответственный, и его обоснование хранится вместе с описью. Ту же проверку ставят в CI до загрузки в OBS, а в самом OBS её можно оформить сервисом проекта, см. главу [«Что ещё есть в OBS для контроля»](#mechanisms).

#### Типичные ошибки

- Проверяют только свой `_meta`, а затравка приходит через `path` последнего элемента. Это видно по списку `<path>` в `_buildinfo`.
- Принимают за доказательство `_buildinfo`. Он показывает, что OBS выбрал бы сейчас, а не то, из чего собран лежащий в репозитории RPM.
- Не замечают итог `unchanged`, и в результатах остаётся старая опись. Скрипт выше помечает такие пакеты.
- Пустую опись (собственный `_buildenv` в исходниках пакета) принимают за «нарушений нет».
- Образы KIWI и контейнеры пытаются проверить по `_buildenv`, а для них он не пишется.
- Считают собранным у себя любой пакет, у которого в описи указан свой проект. RPM, загруженный прямо в `:full`, в описи выглядит так же; если его `hdrmd5` нет среди результатов пакетов, сверка сообщит о возможной прямой загрузке или о неподтверждённом происхождении.

### Как настроить раскрутку (bootstrap) в OBS?

Отдельного режима раскрутки в OBS нет (в коде backend 2.10.34 слово bootstrap встречается только в тестовых данных), её собирают из штатных механизмов. Минимальный набор готовых RPM кладут в проект-затравку, поверх него собирают все свои исходники, затем убирают затравку из пути и проверяют, что дистрибутив пересобирается сам из себя. Ниже порядок по шагам с файлами, командами и проверками. Имена проектов (`MyOS:…`), пакетов и адреса в примерах условные.

#### Структура проектов

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 390" width="100%" role="img" aria-label="Схема проектов до и после переключения. До: MyOS:Factory/standard ссылается через path на MyOS:Bootstrap/standard, тот через path на MyOS:Seed/seed с готовыми RPM, загруженными администратором; Bootstrap берёт исходники из Factory через link и собирает только базовый набор. После: у MyOS:Factory/standard path нет, он собирается своими пакетами; MyOS:Verify/standard ссылается на Factory через link и path для проверочной пересборки; Seed и Bootstrap в путях не участвуют." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q4a-dim" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--dim)"/></marker></defs>
<rect x="0" y="0" width="720" height="390" rx="14" fill="var(--sub)"/>
<rect x="10" y="10" width="345" height="370" rx="12" fill="none" stroke="var(--line)" stroke-width="2"/>
<text x="182" y="36" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">До переключения</text>
<rect x="365" y="10" width="345" height="370" rx="12" fill="none" stroke="var(--line)" stroke-width="2"/>
<text x="537" y="36" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">После переключения</text>
<rect x="30" y="54" width="305" height="66" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="30" y="64" width="5" height="46" rx="2" fill="var(--good)"/>
<text x="46" y="76" font-size="14" fill="var(--main)" font-weight="600">MyOS:Factory / standard</text>
<text x="46" y="98" font-size="13" fill="var(--dim)">все исходники, итоговый проект</text>
<path d="M182 120 L182 150" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4a-dim)"/>
<text x="214" y="140" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">path</text>
<rect x="30" y="154" width="305" height="86" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="30" y="164" width="5" height="66" rx="2" fill="var(--b)"/>
<text x="46" y="176" font-size="14" fill="var(--main)" font-weight="600">MyOS:Bootstrap / standard</text>
<text x="46" y="198" font-size="13" fill="var(--dim)">link на Factory, собирает только</text>
<text x="46" y="217" font-size="13" fill="var(--dim)">базовый набор (onlybuild)</text>
<path d="M182 240 L182 270" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4a-dim)"/>
<text x="214" y="260" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">path</text>
<rect x="30" y="274" width="305" height="86" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="30" y="284" width="5" height="66" rx="2" fill="var(--red)"/>
<text x="46" y="296" font-size="14" fill="var(--main)" font-weight="600">MyOS:Seed / seed</text>
<text x="46" y="318" font-size="13" fill="var(--dim)">готовые RPM, загружены</text>
<text x="46" y="337" font-size="13" fill="var(--dim)">администратором</text>
<rect x="385" y="54" width="305" height="86" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="385" y="64" width="5" height="66" rx="2" fill="var(--good)"/>
<text x="401" y="76" font-size="14" fill="var(--main)" font-weight="600">MyOS:Factory / standard</text>
<text x="401" y="98" font-size="13" fill="var(--dim)">path нет: собирается</text>
<text x="401" y="117" font-size="13" fill="var(--dim)">своими пакетами</text>
<rect x="385" y="176" width="305" height="86" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="385" y="186" width="5" height="66" rx="2" fill="var(--b)"/>
<text x="401" y="198" font-size="14" fill="var(--main)" font-weight="600">MyOS:Verify / standard</text>
<text x="401" y="220" font-size="13" fill="var(--dim)">link и path на Factory,</text>
<text x="401" y="239" font-size="13" fill="var(--dim)">проверочная пересборка</text>
<path d="M537 176 L537 144" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4a-dim)"/>
<text x="569" y="166" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">path</text>
<rect x="385" y="290" width="305" height="70" rx="10" fill="var(--paper)" stroke="var(--dim)" stroke-width="2" stroke-dasharray="6 4"/>
<rect x="385" y="300" width="5" height="50" rx="2" fill="var(--dim)"/>
<text x="401" y="312" font-size="14" fill="var(--main)" font-weight="600">MyOS:Seed, MyOS:Bootstrap</text>
<text x="401" y="334" font-size="13" fill="var(--dim)">в путях не участвуют</text>
</svg>
<figcaption>Проекты и пути до и после переключения. Пока Bootstrap стоит в пути Factory, затравка видна Factory через путь Bootstrap; после переключения итоговый проект собирается только из своих пакетов.</figcaption>
</figure>

Схема из четырёх проектов:

- `MyOS:Seed`, репозиторий `seed` – затравка. Пакетов с исходниками в нём нет, только готовые RPM, загруженные администратором в `:full`. Это единственное место, где чужие двоичные пакеты допускаются, и только на время раскрутки. Для каждого файла записывают SHA-256 и источник.
- `MyOS:Bootstrap`, репозиторий `standard` с путём на `MyOS:Seed/seed` – пересборка базового набора (компилятор, binutils, glibc, rpm и их зависимости) из своих исходников, но ещё готовыми инструментами затравки. Исходники он берёт из `MyOS:Factory` по ссылке на проект и собирает только перечисленные пакеты (`BuildFlags: onlybuild`). Здесь же собирают упрощённые варианты пакетов, если они нужны для разрыва циклов.
- `MyOS:Factory`, репозиторий `standard` – итоговый проект со всеми исходниками. На время раскрутки у него путь на `MyOS:Bootstrap/standard`, после переключения путей нет совсем.
- `MyOS:Verify`, репозиторий `standard` – проверочная пересборка. По ссылке на проект он получает исходники `MyOS:Factory`, через путь – пакеты этого проекта и собирает всё заново.

Затравка не противоречит требованию из предыдущего вопроса, пока остаётся инструментом раскрутки: в итоговом состоянии путь на неё снят, а в описях `_buildenv` её нет (вывод автора).

Из устройства OBS следуют четыре вещи, которые определяют порядок работы (вывод автора по коду). [Раскрытие пути: свой репозиторий первым](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L739-L768) [Склейка prjconf и секций Macros](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2195-L2262) [Конфигурация планировщика без Macros](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L1363-L1402) [obs-build: сравнение строк в %if · Build/Rpm.pm · 105–114](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L105-L114) [Итог unchanged: прежние файлы остаются](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L471-L493)

Первая: путь раскрывается по последнему элементу, поэтому пока у Factory путь на Bootstrap, Factory видит и затравку через путь Bootstrap. Своё перекрывает чужое, потому что первым в пути стоит собственный репозиторий, но пакет, который никто не пересобрал, тихо придёт из затравки.

Вторая: prjconf склеиваются только по раскрытому пути собираемого репозитория, от дальнего проекта к ближнему. Ссылка на проект конфигурацию не переносит, и Bootstrap, у которого в пути одна затравка, prjconf Factory не видит. Поэтому базовую конфигурацию (тип рецептов, `Preinstall`, `Required` и остальное) загружают одним и тем же файлом и в Bootstrap, и в Factory, а prjconf затравки оставляют пустым. Повторы в списках при склейке не мешают: obs-build убирает их.

Третья: пока Bootstrap стоит в пути Factory, его prjconf попадает и в конфигурацию Factory. Особые строки Bootstrap поэтому ставят под условие `%if "%_project" == "MyOS:Bootstrap"`. Макрос `%_project` в начале склеенной конфигурации – это имя собираемого проекта и на сервере исходников, и в планировщике.

Четвёртая: при итоге `unchanged` в репозитории остаются прежние RPM и прежняя опись среды. Если сравнение build-compare включено в Factory во время раскрутки, пересборка после снятия пути может дать `unchanged`, и итоговыми останутся пакеты, собранные ещё поверх затравки. Поэтому build-compare в Factory до конца раскрутки не включают.

#### Метаданные проектов

Затравка:

```xml
<project name="MyOS:Seed">
  <title>Затравка: готовые RPM для первой сборки</title>
  <description>Состав и происхождение файлов записаны в SEED-MANIFEST.sha256.</description>
  <publish>
    <disable/>
  </publish>
  <repository name="seed">
    <arch>x86_64</arch>
  </repository>
</project>
```

Пересборка базового набора. Атрибут `linkedbuild="all"` разрешает собирать пакеты, видимые через ссылку на проект, как свои (по умолчанию они получают `excluded`). [Режимы linkedbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L99-L105) [Пакеты из ссылки на проект и linkedbuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L871-L880)

```xml
<project name="MyOS:Bootstrap">
  <title>Базовый набор из своих исходников поверх затравки</title>
  <description/>
  <link project="MyOS:Factory"/>
  <publish>
    <disable/>
  </publish>
  <repository name="standard" linkedbuild="all">
    <path project="MyOS:Seed" repository="seed"/>
    <arch>x86_64</arch>
  </repository>
</project>
```

Итоговый проект на время раскрутки. Значения `rebuild` и `block` по умолчанию и так `transitive` и `all`, здесь они записаны явно, потому что раскрутке нужна пересборка при любом изменении зависимостей. [Режимы rebuild и block, значения по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L71-L85)

```xml
<project name="MyOS:Factory">
  <title>Итоговый проект</title>
  <description/>
  <repository name="standard" rebuild="transitive" block="all">
    <path project="MyOS:Bootstrap" repository="standard"/>
    <arch>x86_64</arch>
  </repository>
</project>
```

После переключения из `MyOS:Factory` удаляют элемент `<path>`, остальное не меняется.

В примерах для краткости нет элементов `person` и `group`. Создателя нового проекта OBS сам назначает сопровождающим, но при каждой следующей загрузке `_meta` назначения, которых нет в файле, удаляются. Поэтому в рабочих файлах роли записывают явно, а существующий проект правят так: выгружают текущий `_meta` командой `osc meta prj <проект>`, меняют в нём только нужный элемент и загружают обратно. [Создатель проекта становится сопровождающим](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L66-L78) [Роли, которых нет в _meta, удаляются](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/mixins/has_relationships.rb#L169-L207) [Удаление ролей, которых нет в загруженном _meta](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/mixins/has_relationships.rb#L96-L103)

Проверочная пересборка:

```xml
<project name="MyOS:Verify">
  <title>Проверочная пересборка</title>
  <description/>
  <link project="MyOS:Factory"/>
  <publish>
    <disable/>
  </publish>
  <repository name="standard" linkedbuild="all">
    <path project="MyOS:Factory" repository="standard"/>
    <arch>x86_64</arch>
  </repository>
</project>
```

Порядок создания важен. Проверка `_meta` ищет по имени проекты из `path` и `<link>`, а Bootstrap ссылается на Factory, Factory же ставит путь на Bootstrap. Поэтому сначала создают `MyOS:Seed`, затем `MyOS:Factory` без `<path>`, потом `MyOS:Bootstrap` и только после этого добавляют путь в `MyOS:Factory`. [Проверка элемента path](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1442-L1463) [Проверка ссылки на проект в _meta](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1422-L1440)

```sh
set -euo pipefail
osc meta prj MyOS:Seed -F seed.xml
osc meta prj MyOS:Factory -F factory-nopath.xml
osc meta prj MyOS:Bootstrap -F bootstrap.xml
osc meta prj MyOS:Factory -F factory.xml
osc meta prjconf MyOS:Factory -F base.prjconf
cat bootstrap-extra.prjconf base.prjconf > bootstrap.prjconf
osc meta prjconf MyOS:Bootstrap -F bootstrap.prjconf

# Затравка: опись и загрузка в :full (нужны права администратора)
sha256sum seed/*.rpm > SEED-MANIFEST.sha256
for f in seed/*.rpm; do
  curl -fsS -u "$OBS_ADMIN:$OBS_ADMIN_PASSWORD" -T "$f" \
    "$OBS/build/MyOS:Seed/seed/x86_64/_repository/${f##*/}"
done
```

Загрузка в `_repository` принимает файлы `.rpm`, `.deb` и подобные. Архив `.cpio` она тоже принимает. Однако в 2.10.34 фильтр имён внутри архива записан в одинарных кавычках Perl, переменная со списком расширений в нём не подставляется, и RPM и DEB из архива отклоняются с ошибкой «illegal file in cpio archive». Поэтому RPM загружают по одному, как в примере. Ключ `ignoreolder` не даёт заменить одноимённый RPM более старой версией. [Загрузка RPM в :full и событие scanrepo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1529-L1587) [Список расширений двоичных пакетов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L114-L115) [Загрузка в :full и фильтр имён в архиве cpio](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L1529-L1542) [Отказ: illegal file in cpio archive](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSHTTP.pm#L430-L436) [Маршруты файлов результата и _repository](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L4303-L4305) [API: загрузка двоичных файлов только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L15-L29)

#### prjconf

Базовая конфигурация `base.prjconf` для Factory и Bootstrap (пример условный, имена пакетов зависят от базового дистрибутива; строки `Preinstall`, `VMinstall` и `Required` взяты по мотивам prjconf `openSUSE:Factory`):

```text
Type: spec
Repotype: rpm-md

# Preinstall: пакеты, которые разворачиваются в среде первыми
ExpandFlags: preinstallexpand
Preinstall: rpm
# дополнительно для сборки в виртуальной машине
VMinstall: perl-base util-linux grep
# в каждой среде, изменение запускает пересборку
Required: rpm-build
# в каждой среде, обычно пересборку не запускает
Support: gcc make

# выбор при нескольких поставщиках одной зависимости
Prefer: libfoo1
# не тянуть зависимость doc-tools у пакета hello-doc
Ignore: hello-doc:doc-tools
# заменить зависимость набором пакетов
Substitute: java-devel java-21-openjdk-devel
```

Что делает каждая строка, по коду obs-build и OBS:

- `Type` и `Repotype` задают тип рецептов и формат метаданных репозитория. [obs-build: ключевые слова prjconf · Build.pm · 192–420](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L192-L420)
- `Preinstall` – пакеты, которые разворачиваются первыми и получают пометку `preinstall`. Без `ExpandFlags: preinstallexpand` список пометок `preinstall` берётся как есть: зависимости перечисленных пакетов в него не добавляются (в среду они попадают обычным раскрытием, но без этой пометки), а если какого-то пакета из списка нет в пуле, пакет получает `unresolvable`: обычно уже при раскрытии зависимостей (например, «nothing provides …»), иначе при следующей проверке с сообщением «missing pre/vminstalls». С этим флагом OBS сам раскрывает зависимости перечисленных пакетов, но если раскрыть их не удалось, состояние `broken` получает весь репозиторий, ещё до проверки отдельных пакетов; в prjconf `openSUSE:Factory` стоит именно `ExpandFlags: preinstallexpand` и `Preinstall: rpm -rpm-config-SUSE`. [obs-build: Preinstall, VMinstall и preinstallexpand · Build.pm · 491–514](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L491-L514) [ExpandFlags: preinstallexpand](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L492-L496) [Ошибка missing pre/vminstalls](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L979-L985) [build.opensuse.org: prjconf проекта openSUSE:Factory, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory/_config)
- `VMinstall` добавляет пакеты с пометкой `vminstall`. Комментарий в prjconf `openSUSE:Factory` объясняет выбор `perl-base`, `util-linux` и `grep`: «build (obs_build) is written in perl, relies on grep and util-linux tools. Thus install them early».
- `Required` и `Support` попадают в каждую среду. Разница в пересборке: `Required` входит в зависимости, по которым планировщик решает о пересборке, `Support` обычно нет: исключение – пакет, который указан и в рецепте или в `Required`. Для образа `preinstallimage` учитывается весь набор. Если список `Keep` пуст, подпакеты самого собираемого пакета из `Required` и `Support` исключаются. [obs-build: состав среды get_build · Build.pm · 517–565](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L517-L565) [obs-build: зависимости для решения о пересборке · Build.pm · 619–652](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L619-L652) [Планировщик: состав образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L72-L121)
- `Prefer` задаёт предпочтительный пакет, когда одну зависимость предоставляют несколько пакетов (ошибка «have choice for …»). `Prefer: -имя` понижает пакет в выборе, но если других поставщиков нет, выбран будет он. `Ignore: имя` отбрасывает эту зависимость у всех пакетов среды, `Ignore: пакет:зависимость` – только у указанного пакета среды. На прямые `BuildRequires` собираемого рецепта `Ignore` не действует: сервер раскрывает зависимости библиотекой perl-BSSolv, и проверка `Ignore` в ней стоит только при раскрытии зависимостей уже выбранных пакетов. `Substitute` заменяет имя зависимости набором пакетов. [obs-build: разбор Prefer, Ignore, Conflict · Build.pm · 100–128](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L100-L128) [obs-build: раскрытие зависимостей expand · Build.pm · 990–1176](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L990-L1176) [Планировщик раскрывает зависимости через perl-BSSolv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L1042-L1050) [_buildinfo раскрывает зависимости через perl-BSSolv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/Checker.pm#L140-L157) [perl-BSSolv, текущая версия: проверка Ignore у зависимостей выбранных пакетов](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L1190-L1206) [perl-BSSolv, текущая версия: Ignore при раскрытии зависимостей выбранного пакета](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L1675-L1682) [perl-BSSolv, текущая версия: прямые зависимости без проверки Ignore](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L2343-L2388) [perl-BSSolv, текущая версия: Prefer: -имя не исключает единственного поставщика](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L1915-L1936) [perl-BSSolv, текущая версия: применение Prefer к нерешённым зависимостям](https://github.com/openSUSE/perl-BSSolv/blob/9c0a99d71b50760f4375f6d6a3066b9e13089895/BSSolv.xs#L2644-L2655)
- Секция `Macros:` … `:Macros` попадает в `/root/.rpmmacros` внутри среды сборки, а obs-build добавляет её и к макросам, по которым разбираются рецепты. [obs-build: секция Macros в /root/.rpmmacros · build-recipe-spec · 67–70](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-spec#L67-L70) [obs-build: ключевые слова prjconf · Build.pm · 192–420](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L192-L420)
- `BuildFlags`. В коде 2.10.34 обрабатываются `onlybuild:<пакет>` (собирать только перечисленные пакеты), `genmetaalgo:<число>` и `logidlelimit:<секунды>`, в obs-build по gitlink – `vmfstype` и `kiwiprofile`. Флаг `excludebuild`, который встречается в prjconf проектов openSUSE, появился в текущей ветке master, в 2.10.34 его нет. [BuildFlags: genmetaalgo и onlybuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L300-L316) [onlybuild: прочие пакеты получают excluded](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L832-L840) [BuildFlags: logidlelimit](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L1060-L1062) [obs-build: BuildFlags vmfstype · build-vm · 590](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-vm#L590) [obs-build: BuildFlags kiwiprofile · build-recipe-kiwi · 510–513](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-kiwi#L510-L513) [Текущая ветка master, не 2.10.34: BuildFlags excludebuild](https://github.com/openSUSE/open-build-service/blob/82caec902bd24208d9b61519952f7777a5a2cdde/src/backend/BSSched/Checker.pm#L456-L461)
- `ExpandFlags`: кроме `preinstallexpand`, в коде есть `ignoreconflicts` и `unorderedimagerepos` для образов. [obs-build: раскрытие зависимостей expand · Build.pm · 990–1176](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L990-L1176) [ExpandFlags: unorderedimagerepos](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L136-L141)

В списках `!имя` убирает значение, унаследованное из prjconf дальше по пути, `!*` очищает весь список. [obs-build: ключевые слова prjconf · Build.pm · 192–420](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L192-L420)

Добавку для Bootstrap (`bootstrap-extra.prjconf`) соединяют с базовой частью в один файл. Её строки стоят под условием по имени собираемого проекта, потому что склейка передаёт их и в Factory, пока Bootstrap в пути. Условие такого вида использует prjconf `openSUSE:Factory:Rings:0-Bootstrap`, а сравнение строк в `%if` obs-build поддерживает. Склейка на сервере исходников рассчитана на несколько секций `Macros` внутри условий (комментарий в коде: «probably some multiple macro sections with %if statements»). Работу условия на своём стенде проверяют по `_buildinfo` пакетов Factory и Bootstrap. [build.opensuse.org: prjconf проекта openSUSE:Factory:Rings:0-Bootstrap, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Rings:0-Bootstrap/_config) [obs-build: сравнение строк в %if · Build/Rpm.pm · 105–114](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L105-L114) [Склейка prjconf и секций Macros](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2195-L2262)

```text
%if "%_project" == "MyOS:Bootstrap"
BuildFlags: onlybuild:gcc onlybuild:binutils onlybuild:glibc onlybuild:rpm
Macros:
%_with_bootstrap 1
:Macros
%endif
```

Конфигурация `MyOS:Verify` – одна строка `Support: !build-compare`. Если после раскрутки в Factory включат build-compare, в Verify он отключится: там каждая сборка должна дать свежую опись.

#### Как OBS выбирает пакеты для сборочной среды

Цепочка такая. Сервер исходников разбирает рецепт по склеенной конфигурации (с секциями `Macros`) и получает список `BuildRequires`. Планировщик строит пул по раскрытому пути, где пакет с данным именем берётся из первого репозитория. Функция `get_build` из obs-build добавляет `Preinstall`, `Required` и `Support`, убирает отрицательные зависимости и применяет `Substitute`, а функция `expand` раскрывает зависимости с учётом `Prefer`, `Ignore` и `Conflict`. Если поставщика нет, пакет получает `unresolvable` с сообщением «nothing provides …», если поставщиков несколько и `Prefer` не помог – «have choice for …». Затем добавляются `Preinstall` и `VMinstall`, при включённом DoD проверяется, всё ли скачано, и заполняются записи `bdep`. [Разбор рецепта с вариантом _multibuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1620-L1632) [Пул пакетов по раскрытому пути](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L388-L448) [obs-build: состав среды get_build · Build.pm · 517–565](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L517-L565) [obs-build: раскрытие зависимостей expand · Build.pm · 990–1176](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L990-L1176) [Состав среды и записи bdep](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L933-L1045)

Посмотреть, как это сработало для конкретного пакета, можно запросом `_buildinfo?debug=1`. Состояния и сообщения `unresolvable` всех пакетов отдаёт `osc api '/build/MyOS:Factory/_result'`, внутри рабочей копии проекта то же показывает `osc r -v`.

#### Циклические зависимости

Планировщик сортирует пакеты репозитория по зависимостям и находит циклы. Пакеты цикла планировщик обрабатывает за несколько проходов. Сначала собираются пакеты с изменёнными исходниками, остальные ждут, пока идут сборки первого прохода. Порядок и найденные циклы показывает `_builddepinfo` с параметром `view=order`: [Сортировка пакетов и поиск циклов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L591-L601) [Проходы по пакетам цикла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L765-L809) [_builddepinfo и view=order](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3268-L3300) [Схема builddepinfo с cycle](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L670-L682)

```sh
osc api '/build/MyOS:Factory/standard/x86_64/_builddepinfo?view=order'
# в ответе: <cycle><package>…</package><package>…</package></cycle>
```

Чтобы собрать пакет цикла, его зависимости уже должны существовать в пуле в каком-то виде. При первой сборке их даёт затравка, поэтому циклы базового набора разрываются сами, если нужные пакеты есть в `MyOS:Seed` (вывод автора). Если затравку хочется сделать меньше или цикл проходит через пакеты, которых в ней нет, есть три приёма.

Первый – строка `Ignore: пакет:зависимость` в добавке Bootstrap под тем же условием `%if`. Она действует только в Bootstrap, в Factory пакет собирается с полным набором зависимостей. Так убирают зависимость, которую тянет пакет среды; прямой `BuildRequires` собираемого рецепта так не убрать, для него нужен второй приём.

Второй – упрощённый вариант пакета через `%bcond`. Разбор рецептов в obs-build понимает `%bcond_with`, `%{with …}` и `%{without …}`, а макрос `%_with_bootstrap` задаётся секцией `Macros` в добавке Bootstrap (пример выше). Рецепт в этом случае выглядит так (пример условный): [obs-build: %bcond_with и %{with} · Build/Rpm.pm · 330–349](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build/Rpm.pm#L330-L349)

```text
%bcond_with bootstrap
Name:           hello
Version:        1.2
Release:        0
BuildRequires:  gcc make
%if %{without bootstrap}
BuildRequires:  doc-tools
%endif
```

В Bootstrap пакет соберётся без `doc-tools`, в Factory – полностью.

Третий – отдельный вариант через `_multibuild` (`<multibuild><flavor>bootstrap</flavor></multibuild>`). Сервер исходников передаёт имя варианта в разбор рецепта, сборочный узел передаёт его сборке ключом `--buildflavor`, а obs-build по gitlink подставляет его в рецепт вместо `@BUILD_FLAVOR@`. Учитывается ли вариант пакета при разборе зависимостей, определяет версия пакета `build` на сервере. Пакет сервера 2.10.34 требует `build >= 20200110`, а gitlink указывает на код 2017 года, поэтому этот приём проверяют на стенде. [Схема _multibuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSXML.pm#L1876-L1880) [Разбор рецепта с вариантом _multibuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1620-L1632) [Узел передаёт --buildflavor](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3148-L3151) [obs-build: подстановка @BUILD_FLAVOR@ · substitutedeps · 76–119](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/substitutedeps#L76-L119) [Пакет сервера требует build и perl-BSSolv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obs-server.spec#L105-L106)

Строка `#!BuildIgnore:` в рецепте тоже убирает зависимость, но действует во всех проектах, где собирается рецепт, и для раскрутки подходит хуже.

#### Шаги раскрутки

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 720 524" width="100%" role="img" aria-label="Схема раскрутки по шагам: 1. Затравка: Минимальный набор готовых RPM загружен в MyOS:Seed, для каждого файла записаны SHA-256 и источник.; 2. Сборка поверх затравки: Исходники в MyOS:Factory, build-compare выключен. Bootstrap собирает базовый набор поверх Seed, Factory – всё поверх Bootstrap.; 3. Снять путь и пересобрать: У Factory удаляется path, cmd=rebuild пересобирает всё из пакетов Factory. unresolvable показывает, каких исходников не хватает.; 4. Проверка описи Factory: У каждого пакета свежий итог succeeded, в _buildenv только MyOS:Factory.; 5. Проверочная пересборка: MyOS:Verify собирает всё заново поверх Factory, RPM сравниваются с Factory.; 6. Решение: Нет необъяснённых расхождений: раскрутка закончена, путь без Seed и Bootstrap, описи только свои. Если не хватает исходников, возврат к шагу 2; если при сравнении остались необъяснённые расхождения, решение – ещё один проход с шага 3." style="max-width:720px;min-width:540px;height:auto;overflow:visible">
<defs><marker id="faq-q4b-dim" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--dim)"/></marker><marker id="faq-q4b-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker><marker id="faq-q4b-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
<rect x="0" y="0" width="720" height="524" rx="14" fill="var(--sub)"/>
<circle cx="38" cy="56.0" r="16" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<text x="38" y="61.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">1</text>
<rect x="66" y="20" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="66" y="30" width="5" height="52" rx="2" fill="var(--red)"/>
<text x="82" y="42" font-size="14" fill="var(--main)" font-weight="600">Затравка</text>
<text x="82" y="64" font-size="13" fill="var(--dim)">Минимальный набор готовых RPM загружен в MyOS:Seed, для каждого файла</text>
<text x="82" y="83" font-size="13" fill="var(--dim)">записаны SHA-256 и источник.</text>
<circle cx="38" cy="140.0" r="16" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<text x="38" y="145.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">2</text>
<rect x="66" y="104" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="66" y="114" width="5" height="52" rx="2" fill="var(--b)"/>
<text x="82" y="126" font-size="14" fill="var(--main)" font-weight="600">Сборка поверх затравки</text>
<text x="82" y="148" font-size="13" fill="var(--dim)">Исходники в MyOS:Factory, build-compare выключен. Bootstrap собирает</text>
<text x="82" y="167" font-size="13" fill="var(--dim)">базовый набор поверх Seed, Factory – всё поверх Bootstrap.</text>
<path d="M38 72.0 L38 120.0" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4b-dim)"/>
<circle cx="38" cy="224.0" r="16" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<text x="38" y="229.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">3</text>
<rect x="66" y="188" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="66" y="198" width="5" height="52" rx="2" fill="var(--wait)"/>
<text x="82" y="210" font-size="14" fill="var(--main)" font-weight="600">Снять путь и пересобрать</text>
<text x="82" y="232" font-size="13" fill="var(--dim)">У Factory удаляется path, cmd=rebuild пересобирает всё из пакетов Factory.</text>
<text x="82" y="251" font-size="13" fill="var(--dim)">unresolvable показывает, каких исходников не хватает.</text>
<path d="M38 156.0 L38 204.0" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4b-dim)"/>
<circle cx="38" cy="308.0" r="16" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<text x="38" y="313.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">4</text>
<rect x="66" y="272" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="66" y="282" width="5" height="52" rx="2" fill="var(--b)"/>
<text x="82" y="294" font-size="14" fill="var(--main)" font-weight="600">Проверка описи Factory</text>
<text x="82" y="316" font-size="13" fill="var(--dim)">У каждого пакета свежий итог succeeded, в _buildenv только MyOS:Factory.</text>
<path d="M38 240.0 L38 288.0" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4b-dim)"/>
<circle cx="38" cy="392.0" r="16" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<text x="38" y="397.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">5</text>
<rect x="66" y="356" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="66" y="366" width="5" height="52" rx="2" fill="var(--b)"/>
<text x="82" y="378" font-size="14" fill="var(--main)" font-weight="600">Проверочная пересборка</text>
<text x="82" y="400" font-size="13" fill="var(--dim)">MyOS:Verify собирает всё заново поверх Factory, RPM сравниваются с</text>
<text x="82" y="419" font-size="13" fill="var(--dim)">Factory.</text>
<path d="M38 324.0 L38 372.0" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4b-dim)"/>
<circle cx="38" cy="476.0" r="16" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<text x="38" y="481.0" font-size="14" fill="var(--main)" text-anchor="middle" font-weight="600">6</text>
<rect x="66" y="440" width="540" height="72" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="66" y="450" width="5" height="52" rx="2" fill="var(--good)"/>
<text x="82" y="462" font-size="14" fill="var(--main)" font-weight="600">Решение</text>
<text x="82" y="484" font-size="13" fill="var(--dim)">Нет необъяснённых расхождений: раскрутка закончена, путь без Seed и</text>
<text x="82" y="503" font-size="13" fill="var(--dim)">Bootstrap, описи только свои.</text>
<path d="M38 408.0 L38 456.0" fill="none" stroke="var(--dim)" stroke-width="2" stroke-linejoin="round" marker-end="url(#faq-q4b-dim)"/>
<path d="M606 234.0 L676 234.0 L676 140.0 L610 140.0" fill="none" stroke="var(--red)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#faq-q4b-red)"/>
<text x="690" y="182.0" font-size="13" fill="var(--main)" text-anchor="middle" transform="rotate(-90 690 182.0)">к шагу 2</text>
<path d="M606 476.0 L636 476.0 L636 214.0 L610 214.0" fill="none" stroke="var(--wait)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#faq-q4b-wait)"/>
<text x="650" y="350.0" font-size="13" fill="var(--main)" text-anchor="middle" transform="rotate(-90 650 350.0)">к шагу 3</text>
</svg>
<figcaption>Раскрутка по шагам. Нехватка исходников возвращает к шагу 2, необъяснённые расхождения после сравнения – к новому проходу с шага 3.</figcaption>
</figure>

1. Затравка. Минимальный набор RPM, на котором собирается базовый набор, загружают в `MyOS:Seed`. Для каждого файла записывают SHA-256 и источник получения. Состав затравки удобно определить по `_buildinfo` пакетов базового набора на уже существующем дистрибутиве (вывод автора).
2. Сборка поверх затравки. Все исходники загружают в `MyOS:Factory`, создают `MyOS:Bootstrap` и ставят путь Factory на Bootstrap; build-compare в Factory не включён. Bootstrap собирает базовый набор поверх затравки, Factory – всё поверх Bootstrap. Собранные пакеты Factory перекрывают одноимённые пакеты Bootstrap и затравки, и при `rebuild="transitive"` зависимые пакеты пересобираются сами. Ошибки «nothing provides» означают, что не хватает исходного пакета или пакета затравки, «have choice» снимается строкой `Prefer`. Шаг закончен, когда в обоих проектах нет состояний `unresolvable`, `broken` и `failed`.
3. Снять путь и пересобрать. Дожидаются, пока в Factory не останется заданий в очереди и в работе, запоминают время начала прохода, удаляют `<path>` из `_meta` Factory, проверяют, что путь снят, и запускают полный проход командой `rebuild`. Пока идёт переключение, в Factory ничего не фиксируют, а часы сервера CI и сервера OBS синхронизированы: время начала сравнивается со временем создания заданий, которое ставит планировщик. Теперь каждый пакет собирается только из пакетов Factory, которые сами собраны из своих исходников на шаге 2. Сначала смотрят состояние самого репозитория: если `Preinstall` или `VMinstall` не раскрываются, весь репозиторий получит `broken`. Пакет, которому чего-то не хватает, получит `unresolvable` (например, «nothing provides …»). В обоих случаях недостающий исходный пакет добавляют в Factory, возвращают путь и повторяют шаг 2.
4. Проверка описи Factory. После прохода у каждого пакета Factory свежий итог `succeeded`, а в его `_buildenv` встречается только `MyOS:Factory`. Это проверяет скрипт из предыдущего вопроса с ключом `--since`: задание каждого пакета должно быть создано после начала прохода. Сообщения о неподтверждённом происхождении у пакетов циклов обычно значат, что пакет собран на сборке партнёра из предыдущего прохода, после первого прохода – возможно, ещё на сборке с путём. Их разбирают по журналу загрузок администратора; если прямых загрузок не было, проводят ещё один полный проход так же, как в шаге 6, а оставшиеся у пакетов циклов случаи после разбора полного перечня принимают ключом `--replaced-ok` (вывод автора).
5. Проверочная пересборка. Запоминают время начала (`VERIFY_START=$(date +%s)`), создают `MyOS:Verify` и ждут окончания сборки. В новом Verify ещё нет результатов прежних сборок, поэтому каждый пакет собирается заново. Первые пакеты собираются поверх пакетов Factory, следующие – и поверх уже собранных в Verify, поскольку собственный репозиторий стоит в пути первым. Затем RPM из Verify сравнивают с RPM из Factory. Если проверку повторяют в уже существующем Verify, новое задание для каждого пакета само не появится: проход запускают командой `rebuild` и проверяют скриптом с `--since`, взяв `VERIFY_START` заново непосредственно перед этой командой. [Раскрытие пути: свой репозиторий первым](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L739-L768) [API: команды rebuild и wipe](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L25-L85)
6. Решение. Если необъяснённых расхождений нет, раскрутка закончена. Если есть, проводят ещё один полный проход Factory: путь уже снят, поэтому `_meta` не меняют, а заново берут `FACTORY_START` и запускают `rebuild`, затем повторяют проверку и сравнение.

Команды к шагам 3 и 4 (адрес и учётные данные условные): [API: команды rebuild и wipe](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build_controller.rb#L25-L85) [Маршрут POST /build/<проект> cmd](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L6705-L6705) [История заданий и фильтры](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L3105-L3130)

```sh
set -euo pipefail
: "${OBS:?адрес API}" "${AUTH:?учётные данные}"
# шаг 3: заданий в Factory нет; время начала берут до снятия пути
FACTORY_START=$(date +%s)
osc meta prj MyOS:Factory > factory.xml
# у репозитория standard должен быть ровно один путь – на Bootstrap; снять только его
python3 - factory.xml <<'PY'
import sys, xml.etree.ElementTree as ET
tree = ET.parse(sys.argv[1])
root = tree.getroot()
repos = root.findall("repository[@name='standard']")
if root.tag != 'project' or root.get('name') != 'MyOS:Factory' or len(repos) != 1:
    sys.exit('ожидался проект MyOS:Factory с одним репозиторием standard')
repo = repos[0]
paths = repo.findall('path')
if [(p.get('project'), p.get('repository')) for p in paths] != [('MyOS:Bootstrap', 'standard')]:
    sys.exit('путь репозитория standard не такой, как ожидался: переключение прервано')
repo.remove(paths[0])
tree.write(sys.argv[1], encoding='unicode')
PY
osc meta prj MyOS:Factory -F factory.xml
# контрольное чтение: путь действительно снят
osc meta prj MyOS:Factory > factory-after.xml
python3 - factory-after.xml <<'PY'
import sys, xml.etree.ElementTree as ET
root = ET.parse(sys.argv[1]).getroot()
repos = root.findall("repository[@name='standard']")
if root.tag != 'project' or root.get('name') != 'MyOS:Factory' or len(repos) != 1:
    sys.exit('ожидался проект MyOS:Factory с одним репозиторием standard')
if repos[0].findall('path'):
    sys.exit('путь не снят')
PY
curl -fsS -u "$AUTH" -X POST \
  "$OBS/build/MyOS:Factory?cmd=rebuild&repository=standard&arch=x86_64"
# состояние пакетов: повторять, пока идёт проход
osc api '/build/MyOS:Factory/_result?repository=standard&arch=x86_64'
# итоги прохода по истории заданий
osc api "/build/MyOS:Factory/standard/x86_64/_jobhistory?endtime_start=$FACTORY_START&limit=100000" \
  | grep -o 'code="[a-z]*"' | sort | uniq -c
# шаг 4: опись среды каждого пакета, задания не раньше начала прохода
python3 check_buildenv.py --api "$OBS" --project MyOS:Factory --allow MyOS:Factory/standard --since "$FACTORY_START"
```

Для сравнения RPM подходит тот же сценарий, который OBS вызывает при сборке. Когда в среде есть пакет `build-compare` (строка `Support: build-compare`), obs-build после сборки запускает `/usr/lib/build/same-build-result.sh` с каталогом прежних пакетов и каталогами новых RPM и SRPM. Если сценарий признал их одинаковыми, задание получает итог `unchanged`, и прежние файлы остаются в репозитории. Вручную сценарий вызывают с теми же аргументами на каталогах с RPM из Factory и Verify (вывод автора). Правила сравнения определяет пакет build-compare, его код здесь не разбирался. Совпадение по правилам build-compare не означает побайтовой воспроизводимости. Комментарий в prjconf `openSUSE:Factory` описывает механизм так: «remove build-compare support to disable "same result" package dropping». [obs-build: сравнение с прежним результатом · build-recipe-spec · 225–237](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-spec#L225-L237) [Итог unchanged у сборочного узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3914-L3920) [Итог unchanged: прежние файлы остаются](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L471-L493) [build.opensuse.org: prjconf проекта openSUSE:Factory, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory/_config)

RPM из разных проектов различаются и по построению. В них может различаться номер сборки в Release (по умолчанию `<CI_CNT>.<B_CNT>`, счётчики у каждого проекта свои, но могут и совпасть), адрес DISTURL вида `obs://<имя экземпляра>/<проект>/<репозиторий>/<srcmd5>-<пакет>` и значение `%vendor` вида `obs://<имя экземпляра>/<проект>`. В нём стоит сам собираемый проект или ближайший родительский по имени, у которого есть собственный ключ подписи, а если такого нет, сам собираемый проект. У Factory и Verify оно совпадёт, только если ключ есть у общего родителя (например, `MyOS`), а своих ключей у них нет. При сравнении эти поля разбирают отдельно (вывод автора). [obs-build: ключевые слова prjconf · Build.pm · 192–420](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L192-L420) [Формат DISTURL с именем проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L774-L774) [Склейка prjconf и секций Macros](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L2195-L2262)

После раскрутки в Factory можно включить `Support: build-compare`. Итог `unchanged` тогда сохраняет пакеты и описи, уже проверенные на шагах 4 и 5.

#### Критерий готовности

Раскрутка закончена, когда одновременно выполнено следующее:

- в `_meta` проекта `MyOS:Factory` нет `<path>`, и в `_buildinfo` любого пакета Factory список `<path>` состоит из одного `MyOS:Factory/standard`;
- после полного прохода, сделанного уже без пути, все пакеты Factory в состоянии `succeeded` (или `excluded`/`disabled` по решению), без `unresolvable`, `broken` и `failed`;
- в `_buildenv` каждого пакета Factory встречается только `MyOS:Factory`, итогов `unchanged` в этом проходе нет;
- все пакеты `MyOS:Verify` собраны, и в их `_buildenv` встречаются только `MyOS:Verify` и `MyOS:Factory`;
- RPM из Verify и Factory совпадают по набору пакетов и версиям, а различия содержимого, кроме полей из предыдущего раздела, объяснены и записаны.

Заранее неизвестно, сколько проходов потребуется, в проверенных источниках их число не указано. Раскрутку заканчивают, когда выполнены все условия выше.

#### Автоматическая проверка

Тот же скрипт `check_buildenv.py` из предыдущего вопроса проверяет оба проекта:

```sh
set -euo pipefail
# FACTORY_START – время начала прохода Factory из шага 3;
# VERIFY_START – время перед созданием Verify (шаг 5), для повторного прохода – перед его rebuild
: "${FACTORY_START:?время начала прохода Factory}" "${VERIFY_START:?время начала прохода Verify}"
# Factory после прохода без пути: только свои пакеты, итог unchanged недопустим
python3 check_buildenv.py --api "$OBS" --project MyOS:Factory --allow MyOS:Factory/standard --since "$FACTORY_START"
# Verify: разрешены только Verify и Factory
python3 check_buildenv.py --api "$OBS" --project MyOS:Verify --allow MyOS:Verify/standard,MyOS:Factory/standard --since "$VERIFY_START"
```

Ключ `--unchanged-ok` нужен позже, в обычной работе с включённым build-compare: итог `unchanged` тогда ожидаем, а опись остаётся от уже проверенной сборки.

#### Как это устроено в openSUSE

Публичный API build.opensuse.org отдаёт метаданные и prjconf проектов openSUSE без входа. На 14.12.2026 картина такая:

- у репозитория `standard` проекта `openSUSE:Factory` нет элементов `path`, он собирается из собственных пакетов, атрибут `rebuild="local"`. У репозитория `ports` того же проекта путей тоже нет; [build.opensuse.org: _meta проекта openSUSE:Factory, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory/_meta)
- проект `openSUSE:Factory:Rings:0-Bootstrap` назван «The bootstrap cycle of factory», его репозиторий `standard` (`rebuild="direct"`) ссылается на `openSUSE:Factory/ports`; [build.opensuse.org: _meta проекта openSUSE:Factory:Rings:0-Bootstrap, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Rings:0-Bootstrap/_meta)
- `openSUSE:Factory:Rings:1-MinimalX` («2nd ring based on Bootstrap and building the product DVD») ссылается на `openSUSE:Factory:Rings:0-Bootstrap/standard`; [build.opensuse.org: _meta проекта openSUSE:Factory:Rings:1-MinimalX, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Rings:1-MinimalX/_meta)
- проект `openSUSE:Factory:Staging:A` ссылается на оба кольца элементами `<link project=…>`, его репозиторий `standard` с `linkedbuild="all"` собирается поверх репозитория `bootstrap_copy`, а тот – поверх `openSUSE:Factory:Staging/standard`, который ссылается на `openSUSE:Factory/ports`; [build.opensuse.org: _meta проекта openSUSE:Factory:Staging:A, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Staging:A/_meta) [build.opensuse.org: _meta проекта openSUSE:Factory:Staging, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Staging/_meta)
- prjconf кольца `0-Bootstrap` ограничивает сборку строками `BuildFlags: excludebuild:…` под условием `%if "%_project" == "openSUSE:Factory:Rings:0-Bootstrap" || …`. [build.opensuse.org: prjconf проекта openSUSE:Factory:Rings:0-Bootstrap, на 14.12.2026](https://api.opensuse.org/public/source/openSUSE:Factory:Rings:0-Bootstrap/_config)

Названия колец знает и сам OBS 2.10.34: модуль `obs_factory` использует префикс `:Rings`, а задача наполнения тестовой базы создаёт проекты `openSUSE:Factory:Rings:0-Bootstrap`, `openSUSE:Factory:Rings:1-MinimalX` и `openSUSE:Factory:Staging:A`. [Модуль obs_factory: префикс :Rings](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/obs_factory/distribution.rb#L1-L25) [Тестовые проекты Rings и Staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/tasks/dev.rake#L281-L283)

Из этих данных видно, что репозитории `standard` и `ports` проекта openSUSE:Factory самодостаточны, а кольца и staging-проекты собирают подмножества пакетов поверх `ports` для проверки изменений (вывод автора). Как был раскручен сам `openSUSE:Factory` в начале своей истории, по этим данным установить нельзя. Сведений о раскрутке SUSE Linux Enterprise в просмотренных открытых данных нет.

#### Свой образ сборочной среды (preinstallimage)

Образ ускоряет подготовку среды: вместо установки десятков пакетов сборочный узел распаковывает готовый архив. Для раскрутки он не обязателен.

Чтобы собрать свой образ, в `MyOS:Factory` создают пакет, например `preinstallimage-base`, с единственным файлом `_preinstallimage`. По имени файла obs-build определяет тип сборки `preinstallimage` и разбирает файл как spec (пример условный): [obs-build: рецепт _preinstallimage · Build.pm · 1300–1327](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/Build.pm#L1300-L1327)

```text
Name:           preinstallimage-base
BuildRequires:  gcc make
```

Планировщик считает состав образа так же, как среду обычной сборки: `BuildRequires` из файла плюс `Preinstall`, `VMinstall`, `Required` и `Support`. Сборка упаковывает установленную среду в `preinstallimage.tar.gz` и пишет рядом `preinstallimage.info` со списком `hdrmd5` пакетов. После сборки планировщик регистрирует образ в репозитории. [Планировщик: состав образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L72-L121) [obs-build: сборка образа · build-recipe-preinstallimage · 33–74](https://github.com/openSUSE/obs-build/blob/83be5905c8a3daf49f1ae8849ae6fceb56242cd3/build-recipe-preinstallimage#L33-L74) [Регистрация собранного образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L130-L189)

Сервер репозиториев рассматривает образы не меньше чем из двух пакетов, с известными размером и `hdrmd5` самого образа. Все пакеты образа должны входить по `hdrmd5` в набор, который нужен сборке, а собственный образ собираемого пакета исключается. Из оставшихся выбирается образ, в котором больше всего пакетов. Сборочный узел повторяет эту проверку перед распаковкой, а при сборке нового `_preinstallimage` берёт только образ, в котором не хватает хотя бы одного нужного пакета. [Выбор образа preinstallimage](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSRepServer/BuildInfo.pm#L138-L168) [Образ подходит, только если совпали все hdrmd5](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2005-L2022)

Отсюда два следствия (вывод автора). Чем больше `BuildRequires` в `_preinstallimage`, тем меньше сборок смогут им воспользоваться, поэтому в образ кладут общий для всех минимум. Образ, собранный во время раскрутки поверх затравки, после замены её пакетов своими перестаёт подходить по `hdrmd5`, и при `rebuild="transitive"` пакет образа пересобирается вместе с остальными.

#### Типичные ошибки

- Снимают путь у Factory, но оставляют его через другой проект. Раскрытый путь проверяют по `<path>` в `_buildinfo`, а не по своему `_meta`.
- Пакет с данным именем есть только в затравке, и пока она в пути, он тихо попадает в среду. Его видно по `_buildenv` (проект `MyOS:Seed`) или после снятия пути по «nothing provides».
- В prjconf затравки или в добавке Bootstrap лежат строки без условия `%if "%_project" == …`. Они действуют и в Factory: например, `BuildFlags: onlybuild:…` из Bootstrap оставит Factory собирать только базовый набор.
- Во время раскрутки у Factory стоит `rebuild="local"` или `direct`. Тогда при замене пакетов затравки своими в режиме `local` зависимые пакеты не пересобираются, а в режиме `direct` пересобираются только прямо зависящие. Остальные остаются собранными старыми инструментами. [Режимы rebuild и block, значения по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L71-L85)
- Атрибут `block="never"` у репозиториев раскрутки: пакеты собираются, не дождавшись зависимостей, из неполного набора. [Режимы rebuild и block, значения по умолчанию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/docs/api/api/obs.rng#L71-L85)
- В Factory во время раскрутки включён build-compare. Проход после снятия пути даёт `unchanged`, и в репозитории остаются RPM, собранные ещё поверх затравки, вместе со старой описью. Скрипт без `--unchanged-ok` это ловит.
- `unchanged` принимают за побайтовую воспроизводимость. Это совпадение по правилам build-compare.
- В Bootstrap загружена только добавка с условием `%if`, без базовой конфигурации. Ссылка на проект prjconf Factory не переносит, тип рецептов не задан, и репозиторий Bootstrap получает состояние `broken` с сообщением «no build type (…)». [Без типа рецептов в prjconf репозиторий получает broken](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L274-L284)
- Затравку собирают «на глаз», без описи. Через год не удастся объяснить, какие именно готовые файлы участвовали в первой сборке.

<a id="catalog"></a>

## Справочник модулей OBS

Справочник относится к версии 2.10.34. В каталоге `src/backend` учтены все 27 программ с префиксом `bs_` и 14 файлов обработчиков `BSSched/BuildJob/*.pm`. Это перечень точек входа и типов заданий. Часть программ нужна только для обслуживания или дополнительных форматов. Список постоянно работающих служб зависит от конфигурации. [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin)

### Где искать реализацию в Rails

| Задача | Путь от `src/api` | Что находится в этом месте |
|---|---|---|
| Подключить клиент | `config/routes.rb`, `app/controllers` | Выбор обработчика по методу HTTP, проверка пользователя, передача операции. [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Маршруты сборки и файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L484-L500) [Пользователь API и авторизация](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/application_controller.rb#L6-L51) |
| Изменить карточку пакета | `app/controllers/webui` и `app/views/webui` | Контроллер интерфейса и фрагмент представления статуса. Для обязательного запрета одной правки интерфейса недостаточно. [Контроллер пакета в Web UI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/webui/package_controller.rb#L1-L70) [Вид состояния сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/views/webui/package/_buildstatus.html.haml#L1-L41) |
| Описать полномочия | `app/policies` и `app/models` | Участники, роли, наследование, разрешения на изменение объектов. [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Связи проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L20-L55) |
| Ввести согласование | `app/models/bs_request*`, `app/services/staging` | Состояния запроса, правила действий, создание и проверка состава staging. [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [Проверка staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/services/staging/staging_project_validator.rb#L1-L45) [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) |
| Привязать отчёт | `app/controllers/status*` и `app/models/status*` | Область применения, имя, состояние, подбор целей и обязательных проверок. [Выбор получателя отчёта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/concerns/set_checkable.rb#L12-L43) [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) [Область отчёта и недостающие имена](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/status/report.rb#L10-L54) |
| Перенести долгую работу | `app/jobs` и расписание | В очереди появляются задачи, у которых момент выполнения может быть позже принятия решения. [Периодические задачи Clockwork](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/clock.rb#L5-L38) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Чтение уведомлений и позиция потребителя](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/update_notification_events.rb#L8-L64) |
| Изменить поиск и оповещения | `app/indices` и `app/mailers` | Поля индекса и отправка сообщений. По ним нельзя удостоверять содержимое ISO. [Поля индекса пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/indices/package_index.rb#L1-L14) [Отправка уведомлений приложения](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/mailers/event_mailer.rb#L1-L57) |
| Отследить передачу в backend | HTTP-клиент приложения | Преобразование команды и обработка ответа удалённой службы. [HTTP-клиент Rails](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/lib/backend/connection.rb#L1-L45) [Чтение и запись проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_project_meta_controller.rb#L15-L45) |

Асинхронный интерфейс заслуживает отдельной проверки. В дереве есть дополнительный модуль уведомлений RabbitMQ, переадресация событий и отдельный процесс для Redis. Наличие файлов не доказывает, что какой-либо брокер включён в конкретной установке. В планировщике наряду с локальными событиями предусмотрены повторные попытки и наблюдение за удалённой стороной. [Подключаемый модуль RabbitMQ](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/plugins/notify_rabbitmq.pm#L18-L67) [События повторной попытки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventSource/Retry.pm#L17-L79) [Удалённые события](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/EventSource/RemoteWatcher.pm#L17-L84) [Интерфейс уведомлений](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Notify.pm#L33-L46) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410)

### Программы backend

| Программа | Область | Назначение |
|---|---|---|
| [bs_srcserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L21-L121) | Исходники | Ревизии, проектные метаданные, файловые операции, уведомления. |
| [bs_servicedispatch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_servicedispatch#L16-L116) | Исходники | Диспетчер обработки исходников. Принимает события и организует сохранение результата сервисов. |
| [bs_service](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_service#L26-L126) | Исходники | Отдельная обработка описаний _service. Важно, какие файлы разрешено создавать и откуда их можно получить. |
| [bs_deltastore](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_deltastore#L20-L105) | Исходники | Хранение исходных файлов в форме дельт. Отличается от выдачи обновлений Delta RPM. |
| [bs_productconvert](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_productconvert#L49-L149) | Продукт | Преобразование описаний продукта в материалы для сборки. |
| [bs_sched](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L24-L124) | Планирование | Обработка событий, расчёт зависимостей, создание заданий и учёт результатов по архитектуре. |
| [bs_dispatch](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L24-L124) | Планирование | Сопоставление готовых заданий с доступными исполнителями. |
| [bs_warden](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_warden#L20-L120) | Планирование | Сверка записей building с тем, что действительно исполняется на узлах. |
| [bs_repserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L22-L122) | Результаты | Доступ к зависимостям и результатам, приём работы исполнителей, управление заданиями. |
| [bs_worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L24-L124) | Исполнение | Получение сборочного задания, подготовка среды и запуск сборки. |
| [bs_getbinariesproxy](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_getbinariesproxy#L21-L121) | Зависимости | Промежуточный кэш для получения пакетов и предустановочных образов. |
| [bs_dodup](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dodup#L560-L650) | Зависимости | Обновление данных Download on Demand, если подключён этот механизм. |
| [bs_signer](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L20-L120) | Подпись | Обработка очереди подписания файлов пакетов и образов по настройкам. |
| [bs_publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L24-L124) | Публикация | Подготовка выдачи репозитория и её синхронизация. |
| [bs_mkarchrepo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_mkarchrepo#L15-L115) | Публикация | Подготовка метаданных репозитория Arch Linux. |
| [bs_regpush](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_regpush#L18-L118) | Контейнеры | Работа со слоями и манифестами реестра. |
| [bs_notar](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_notar#L18-L118) | Контейнеры | Взаимодействие с Notary, отдельное от обычной подписи RPM. |
| [bs_clouduploadserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_clouduploadserver#L20-L120) | Экспорт | Создание заданий облачной выгрузки и учёт исполнителей. |
| [bs_clouduploadworker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_clouduploadworker#L12-L112) | Экспорт | Исполнение и отслеживание облачной выгрузки. |
| [bs_notifyforward](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_notifyforward#L18-L118) | События | Пересылка уведомлений серверу исходников. |
| [bs_redis](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_redis#L217-L300) | События | Передача событий через настроенный Redis. |
| [bs_serverstatus](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_serverstatus#L13-L113) | Наблюдение | Показывает сведения из файла статуса сервера. |
| [bs_admin](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_admin#L18-L118) | Администрирование | Набор служебных команд для данных backend. |
| [bs_check_consistency](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_check_consistency#L18-L118) | Администрирование | Проверка согласованности файлового дерева. |
| [bs_cleanup](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_cleanup#L18-L118) | Администрирование | Поиск и удаление старых файлов исходников. Перед использованием нужна политика хранения. |
| [bs_archivereq](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_archivereq#L18-L56) | Архив | Перенос старых завершённых запросов в файловый архив. Скрипт относится к данным backend. |
| [bs_mergechanges](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_mergechanges#L18-L118) | Утилита | Сведение записей истории изменений пакета. |

### Типы заданий планировщика

Каждая строка указывает на модуль из каталога `src/backend/BSSched/BuildJob`. Общие процедуры и вызовы внутри обработчиков могут совпадать. Если контроль выполняется только при сборке обычного пакета, готовые файлы, импорт и агрегация требуют собственной проверки. [Агрегация готовых результатов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L83-L133) [Приём готовой копии](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L37-L65) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

| Модуль | Роль |
|---|---|
| [Package.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L18-L329) | Обычный пакет. Расчёт зависимостей и условий пересборки. |
| [BuildEnv.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/BuildEnv.pm#L18-L166) | Задание с явно переданным описанием buildenv. |
| [Aggregate.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Aggregate.pm#L18-L552) | Агрегация уже существующих результатов из других проектов или репозиториев. |
| [Import.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Import.pm#L18-L160) | Задание передачи и учёт импортированных результатов. |
| [Upload.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Upload.pm#L18-L103) | Учёт загруженных готовых файлов. |
| [PreInstallImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/PreInstallImage.pm#L18-L191) | Подготовка и регистрация образа для начального развёртывания сборочной среды. |
| [SimpleImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/SimpleImage.pm#L18-L83) | Простой образ. Использует часть логики стандартного пакета. |
| [KiwiImage.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L18-L355) | Зависимости и запуск сборки отдельного образа KIWI. |
| [KiwiProduct.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiProduct.pm#L18-L578) | Состав продукта из нескольких наборов пакетов и архитектур. |
| [Docker.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Docker.pm#L18-L394) | Контейнерное задание, варианты Docker и Fissile. |
| [Patchinfo.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L18-L667) | Отбор пакетов и создание данных исправления. |
| [Channel.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Channel.pm#L18-L356) | Сборка описания канала из целевых данных и двоичных файлов. |
| [DeltaRpm.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/DeltaRpm.pm#L18-L206) | Формирование и учёт разностных пакетов обновлений. |
| [Unknown.pm](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Unknown.pm#L18-L77) | Неизвестный тип приводит к состоянию broken. |

### Навигатор по исходному дереву

В указателе перечислены программы, библиотеки, конфигурация и шаблоны из выбранных каталогов. Ссылки открывают файлы на фиксированном коммите. Например, по `Status` можно проследить отчёт от маршрута до класса, а по `BuildJob` сравнить обработчики пакетов и образов. Число строк отражает размер файла. Оно ничего не говорит о сложности доработки.

[Указатель файлов](OBS-2.10.34/files.md)

<a id="reading"></a>

## Основания и границы анализа

### Что проверено

Разбор относится к тегу **2.10.34** проекта openSUSE/open-build-service. Для ссылок на код зафиксирован коммит `fa51210541b4710b6d48bd3d44b298aa49726652`. Объект аннотированного тега `7360c7498cc5fdf2f598877bffcc95df9380d0ac` указывает на этот коммит. В локальной копии оригинального репозитория проверить соответствие можно командами `git rev-parse refs/tags/2.10.34` и `git rev-parse "2.10.34^{commit}"`. Методы HTTP сверялись с маршрутами Rails, логика приёмки с моделями, контроллерами и задачами, движение файлов с реализацией backend. Документация описывает назначение механизмов, а ссылки на строки показывают поведение этой версии. В других выпусках названия, форматы и проверки могут отличаться. [OBS · тег 2.10.34](https://github.com/openSUSE/open-build-service/releases/tag/2.10.34) [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS · Выпуск 2.10.34](https://openbuildservice.org/2026/08/07/tiny-wins/) [Метаданные, файлы и команды исходников](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/config/routes.rb#L805-L846) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Фоновая приёмка запросов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/jobs/staging_project_accept_job.rb#L1-L23) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32)

Рассмотрены служебные программы backend, модели и обработчики Rails, очереди, источники данных, подпись, публикация, типы заданий, интерфейсы приёмки и выпуска. Сборочный инструмент `build` сопровождается отдельно. В дереве указанного коммита указатель `src/backend/build` имеет значение `83be5905c8a3daf49f1ae8849ae6fceb56242cd3`. Для промышленной установки следует получить версии реально установленных пакетов и их патчи. [Исходный код obs-build по gitlink](https://github.com/openSUSE/obs-build/tree/83be5905c8a3daf49f1ae8849ae6fceb56242cd3) [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS Admin Guide · Administration](https://openbuildservice.org/help/manuals/obs-admin-guide/cha-obs-admin)

Не исследовались параметры конкретной организации. Неизвестны версия OBS с локальными изменениями, выбранный тип ISO, состав каналов и зеркал, сценарии CI, политика ключей, исключения и полномочия администраторов. Оценка затрат качественная. Воспроизведение демонстрационных решений не заменяет проверку установленной системы. [Матрица пилота](#tests) содержит условия для такой проверки.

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

### Словарь терминов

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

Ссылки на код ведут к строкам OBS 2.10.34 на GitHub на зафиксированном коммите. Руководства, стандарты и статьи открываются на сайтах их авторов и могут обновляться.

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
