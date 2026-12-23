# Как контролировать выпуск ISO

[Интерактивная версия](brief.html) · OBS 2.10.34 · 2026-12-22

<a id="decision"></a>

## Краткая записка: свой OBS для сборки ОС

**Задача.** Операционную систему для заказчика разрабатывает подрядчик. Заказчику нужно собирать её у себя только из исходного кода, проверять по внутренним требованиям организации к работе с исходным кодом и выпускать версию, сертифицированную по требованиям безопасности информации в системе сертификации ФСТЭК России. Задача этапа – изучить архитектуру Open Build Service (OBS) и подготовить его доработку.

**Ответ.** OBS для этого подходит, переписывать его ядро не нужно (вывод автора по разбору OBS 2.10.34). Предложение автора – развернуть у заказчика собственный OBS в доверенном контуре. Доверенный контур – серверы и хранилища, где лежит только проверенный код: он прошёл статический анализ с полным покрытием, а заимствованные компоненты и зависимости проверены на известные уязвимости по открытым источникам (композиционный анализ, SCA). Всё, что приходит извне и ещё не проверено, в том числе комплекты подрядчика, относится к внешнему (непроверенному) контуру. Рядом с OBS работают CI для проверок и шлюз приёма для кода подрядчика. Свой OBS напрямую с OBS подрядчика не связан: подрядчик передаёт комплекты исходных пакетов (SRC-RPM – архив с исходным кодом, патчи и spec-файл), заказчик проверяет их и только потом собирает у себя. Для начала достаточно настроить штатные возможности OBS. Исходный код OBS правят, только если на пилоте найдётся обход проверок, который настройками не закрыть.

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 900 460" width="100%" role="img" aria-label="Целевая схема развёртывания. Внешний контур: 1, подрядчик со своим Git и OBS готовит комплект исходных пакетов SRC-RPM. Шлюз приёма: 2, приём комплекта и сверка SHA-256 и подписей; 3, проверка исходного кода: статический анализ с покрытием 100 %, композиционный анализ (SCA) и лицензии, поиск бинарных файлов, ревью изменений. Замечания возвращаются подрядчику. Доверенный контур заказчика: 4, Git с проверенным кодом и CI на Jenkins или GitLab, CI загружает код в OBS через API; 5, OBS заказчика без связей с внешними OBS и репозиториями собирает RPM и ISO, подписывает пакеты и файл контрольных сумм; 6, проверка готовых файлов: состав и уязвимости, установка в ВМ, динамический анализ и фаззинг; 7, допуск к испытаниям: все обязательные проверки пройдены, пользователям версия пока недоступна; 8, сертификационные испытания тех же файлов, при положительном результате разрешение на выпуск и публикация в репозитории выпуска. Для каждого обновления отдельно проводят проверки и принимают решение о выпуске." style="max-width:900px;min-width:660px;height:auto;overflow:visible">
<defs><marker id="note-deploy-dim" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--dim)"/></marker><marker id="note-deploy-good" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--good)"/></marker><marker id="note-deploy-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker><marker id="note-deploy-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
<rect x="0" y="0" width="900" height="460" rx="14" fill="var(--sub)"/>
<path d="M6 30 H228 V210 H6 Z" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" stroke-dasharray="7 5"/>
<path d="M232 30 H668 V210 H232 Z" fill="none" stroke="var(--wait)" stroke-width="2" stroke-linejoin="round"/>
<path d="M678 30 H894 V442 H6 V262 H678 Z" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round"/>
<text x="18" y="51" font-size="14" fill="var(--main)" font-weight="600">Внешний контур</text>
<text x="244" y="51" font-size="14" fill="var(--main)" font-weight="600">Шлюз приёма</text>
<text x="690" y="51" font-size="14" fill="var(--main)" font-weight="600">Доверенный контур</text>
<rect x="16" y="62" width="196" height="136" rx="10" fill="var(--paper)" stroke="var(--red)" stroke-width="2"/>
<rect x="16" y="72" width="5" height="116" rx="2" fill="var(--red)"/>
<text x="32" y="84" font-size="14" fill="var(--main)" font-weight="600">1. Подрядчик</text>
<text x="32" y="106" font-size="13" fill="var(--dim)">свой Git и свой OBS</text>
<text x="32" y="125" font-size="13" fill="var(--dim)">внешние репозитории</text>
<text x="32" y="144" font-size="13" fill="var(--dim)">и интернет</text>
<text x="32" y="163" font-size="13" fill="var(--dim)">готовит комплект</text>
<text x="32" y="182" font-size="13" fill="var(--dim)">SRC-RPM версии</text>
<rect x="240" y="62" width="196" height="136" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="240" y="72" width="5" height="116" rx="2" fill="var(--wait)"/>
<text x="256" y="84" font-size="14" fill="var(--main)" font-weight="600">2. Приём комплекта</text>
<text x="256" y="106" font-size="13" fill="var(--dim)">SRC-RPM и настройки</text>
<text x="256" y="125" font-size="13" fill="var(--dim)">сборки ОС, файл</text>
<text x="256" y="144" font-size="13" fill="var(--dim)">контрольных сумм,</text>
<text x="256" y="163" font-size="13" fill="var(--dim)">подписи, журналы;</text>
<text x="256" y="182" font-size="13" fill="var(--dim)">сверка SHA-256</text>
<rect x="464" y="62" width="196" height="136" rx="10" fill="var(--paper)" stroke="var(--wait)" stroke-width="2"/>
<rect x="464" y="72" width="5" height="116" rx="2" fill="var(--wait)"/>
<text x="480" y="84" font-size="14" fill="var(--main)" font-weight="600">3. Проверка кода</text>
<text x="480" y="106" font-size="13" fill="var(--dim)">статический анализ,</text>
<text x="480" y="125" font-size="13" fill="var(--dim)">покрытие 100 %</text>
<text x="480" y="144" font-size="13" fill="var(--dim)">уязвимости (SCA)</text>
<text x="480" y="163" font-size="13" fill="var(--dim)">и лицензии; поиск</text>
<text x="480" y="182" font-size="13" fill="var(--dim)">бинарных файлов</text>
<rect x="688" y="62" width="196" height="136" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="688" y="72" width="5" height="116" rx="2" fill="var(--good)"/>
<text x="704" y="84" font-size="14" fill="var(--main)" font-weight="600">4. Git и CI</text>
<text x="704" y="106" font-size="13" fill="var(--dim)">проверенный код в Git</text>
<text x="704" y="125" font-size="13" fill="var(--dim)">Jenkins или GitLab</text>
<text x="704" y="144" font-size="13" fill="var(--dim)">CI загружает код</text>
<text x="704" y="163" font-size="13" fill="var(--dim)">в OBS и хранит</text>
<text x="704" y="182" font-size="13" fill="var(--dim)">отчёты о проверках</text>
<rect x="688" y="294" width="196" height="136" rx="10" fill="var(--paper)" stroke="var(--b)" stroke-width="2"/>
<rect x="688" y="304" width="5" height="116" rx="2" fill="var(--b)"/>
<text x="704" y="316" font-size="14" fill="var(--main)" font-weight="600">5. OBS заказчика</text>
<text x="704" y="338" font-size="13" fill="var(--dim)">без связей с внешними</text>
<text x="704" y="357" font-size="13" fill="var(--dim)">OBS и репозиториями</text>
<text x="704" y="376" font-size="13" fill="var(--dim)">сборка RPM и ISO,</text>
<text x="704" y="395" font-size="13" fill="var(--dim)">подпись пакетов и</text>
<text x="704" y="414" font-size="13" fill="var(--dim)">контрольных сумм</text>
<rect x="464" y="294" width="196" height="136" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="464" y="304" width="5" height="116" rx="2" fill="var(--good)"/>
<text x="480" y="316" font-size="14" fill="var(--main)" font-weight="600">6. Проверка образа</text>
<text x="480" y="338" font-size="13" fill="var(--dim)">готовые файлы:</text>
<text x="480" y="357" font-size="13" fill="var(--dim)">состав и уязвимости</text>
<text x="480" y="376" font-size="13" fill="var(--dim)">установка в ВМ</text>
<text x="480" y="395" font-size="13" fill="var(--dim)">динамический анализ</text>
<text x="480" y="414" font-size="13" fill="var(--dim)">и фаззинг</text>
<rect x="240" y="294" width="196" height="136" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="240" y="304" width="5" height="116" rx="2" fill="var(--good)"/>
<text x="256" y="316" font-size="14" fill="var(--main)" font-weight="600">7. Проверка отчётов</text>
<text x="256" y="338" font-size="13" fill="var(--dim)">все обязательные</text>
<text x="256" y="357" font-size="13" fill="var(--dim)">проверки пройдены,</text>
<text x="256" y="376" font-size="13" fill="var(--dim)">отчёты по SHA-256;</text>
<text x="256" y="395" font-size="13" fill="var(--dim)">пользователям пока</text>
<text x="256" y="414" font-size="13" fill="var(--dim)">недоступно</text>
<rect x="16" y="294" width="196" height="136" rx="10" fill="var(--paper)" stroke="var(--good)" stroke-width="2"/>
<rect x="16" y="304" width="5" height="116" rx="2" fill="var(--good)"/>
<text x="32" y="316" font-size="14" fill="var(--main)" font-weight="600">8. Сертификация</text>
<text x="32" y="338" font-size="13" fill="var(--dim)">испытания тех же</text>
<text x="32" y="357" font-size="13" fill="var(--dim)">файлов; при успехе</text>
<text x="32" y="376" font-size="13" fill="var(--dim)">разрешение на выпуск</text>
<text x="32" y="395" font-size="13" fill="var(--dim)">и публикация в</text>
<text x="32" y="414" font-size="13" fill="var(--dim)">репозитории выпуска</text>
<path d="M212 130 L236 130" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#note-deploy-red)"/>
<path d="M436 130 L460 130" fill="none" stroke="var(--wait)" stroke-width="2" stroke-linejoin="round" marker-end="url(#note-deploy-wait)"/>
<path d="M660 130 L684 130" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#note-deploy-good)"/>
<path d="M786 198 L786 290" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#note-deploy-good)"/>
<text x="800" y="250" font-size="13" fill="var(--main)" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">через API</text>
<path d="M688 362 L664 362" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#note-deploy-good)"/>
<path d="M464 362 L440 362" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#note-deploy-good)"/>
<path d="M240 362 L216 362" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#note-deploy-good)"/>
<path d="M562 198 L562 236 L114 236 L114 202" fill="none" stroke="var(--red)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#note-deploy-red)"/>
<text x="338" y="230" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">замечания подрядчику</text>
</svg>
<figcaption>Путь версии ОС от подрядчика до выпуска. Пользователи получают версию только после сертификационных испытаний и разрешения на выпуск. Нижний ряд читается справа налево.</figcaption>
</figure>

### Что предлагается согласовать

1. Развернуть стенд: сервер OBS, сборочные узлы, CI на Jenkins или GitLab CI/CD, сервер статического анализа и SCA, шлюз приёма.
2. Согласовать с подрядчиком формат передачи. Предлагаемый состав комплекта: SRC-RPM всех пакетов, конфигурация проектов и описание образа, файл контрольных сумм с подписью подрядчика, журналы сборки, списки сборочных зависимостей и перечень изменений. Там же договориться, как заказчик возвращает замечания и как подрядчик присылает исправления.
3. Выбрать CI. Если в организации уже сопровождается Jenkins, разумно начать с него. Если разработка и согласования ведутся в GitLab, стоит оценить GitLab CI/CD в установленной редакции.
4. Назначить ответственных: администратор OBS (проекты, сборочные узлы, их изоляция), инженер CI, специалист по безопасности приложений (правила проверок, разбор срабатываний), эксплуатация (ключи подписи, репозиторий выпуска).
5. Утвердить правила выпуска: какие проверки обязательны и кто вправе разрешить выпуск с известной, но не исправленной уязвимостью.

### Первый шаг

Принять от подрядчика комплект с одним пакетом и проверить на стенде всю цепочку: приём и сверку контрольных сумм, статический и композиционный анализ, загрузку в свой OBS, сборку в закрытом проекте, отчёты о проверках с SHA-256 файлов. Сборочные зависимости для этого пакета временно берут из проекта с готовыми RPM известного происхождения. По итогам станет видно, каких настроек OBS и каких служб рядом с ним не хватает для полного дистрибутива. Следующие этапы – полный комплект и пересборка всей ОС в своём OBS без готовых RPM, сборка ISO, затем выпуск и обновления.

### Где можно остановить выпуск

Предлагаемое решение. Выпуск можно остановить в трёх местах. Нижний ряд показывает, что происходит при отказе.

[Исходная схема Mermaid](OBS-2.10.34/diagrams/decision.mmd)

```mermaid
flowchart LR
  source["Принятие изменения<br/>SAST и ревью изменений"]
  candidate["Кандидат в выпуск<br/>Сборка RPM и ISO в OBS"]
  release["Выпуск версии<br/>Служба выпуска"]
  denycode["Изменение не принято<br/>Ожидает проверки"]
  denyiso["Образ не выпущен<br/>SCA и испытания в ВМ"]
  denyrel["Отказ в выпуске<br/>Конфликт или отзыв"]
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
| Принятие изменения · SAST и ревью изменений | Исходный код подрядчика проверяют в шлюзе приёма: статический анализ, композиционный анализ, ревью spec-файлов и патчей. В Git и проекты OBS доверенного контура загружают только проверенную ревизию. [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Кандидат в выпуск · Сборка RPM и ISO в OBS | OBS заказчика собирает пакеты и образ ISO, подписывает пакеты ключом заказчика, для образа подписывают файл контрольных сумм. Пользователи к OBS доступа не имеют. Изоляцию сборочных узлов проверяют отдельно. Для каждого файла записывают SHA-256. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) |
| Выпуск версии · Служба выпуска | Служба решения о выпуске выдаёт разрешение, только если все обязательные проверки пройдены и сертификационные испытания дали положительный результат. Служба выпуска проверяет срок действия разрешения, номер версии репозитория выпуска и файл контрольных сумм и публикует новую версию. После выпуска файлы ещё раз проверяют от имени обычного пользователя. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |
| Изменение не принято · Ожидает проверки | Если исходный код не прошёл проверку или ревью не закончено, пакет не попадает в доверенный контур. Подрядчик получает замечания и присылает исправление новым комплектом. [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) |
| Образ не выпущен · SCA и испытания в ВМ | Собранный образ остаётся в закрытом проекте, пока композиционный анализ (SCA) не подтвердил состав, а испытания в виртуальной машине – работу системы. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |
| Отказ в выпуске · Конфликт или отзыв | Новую версию не публикуют. Пользователи получают текущую версию, пока её распространение разрешено. Если срок истёк или версию отозвали, файлы из репозитория выпуска больше не отдают. [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |

Сроки в записке не оцениваются. Для оценки нужны число пакетов и архитектур, тип установочного образа, версия OBS у подрядчика и выбранный CI. [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS · Выпуск 2.10.34](https://openbuildservice.org/2026/08/07/tiny-wins/)

Подробно: [задача и решение](index.md#decision), [размещение служб OBS по серверам](index.md#topology), [два контура и подготовка своей сборочной среды](index.md#faq), [что дорабатывать в OBS](index.md#options), [выбор CI](index.md#ci).
