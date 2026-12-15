<a id="decision"></a>

## Задача и решение

### Задача

Операционную систему для заказчика разрабатывает сторонняя команда – подрядчик. Заказчику нужно собирать эту ОС у себя только из исходного кода, проверять её по внутренним требованиям организации к работе с исходным кодом и выпускать версию, сертифицированную по требованиям безопасности информации в системе сертификации ФСТЭК России. Собирать ОС предполагается в Open Build Service (OBS) – системе, которая собирает пакеты RPM, репозитории и образы ОС. Задача этого этапа – изучить архитектуру OBS и подготовить его доработку: что развернуть у себя, как принимать код от подрядчика, где ставить проверки и как работать с OBS подрядчика.

### Короткий ответ

OBS для этой задачи подходит, переписывать его ядро не нужно (вывод автора по разбору OBS 2.10.34). Предложение автора:

1. Развернуть у заказчика собственный OBS в доверенном контуре – там, где находятся только проверенные компоненты (определение ниже). Этот OBS не связан с внешними OBS и репозиториями и собирает только свои проекты.
2. Развернуть CI на Jenkins или GitLab CI/CD. Непроверенный код подрядчика CI проверяет в шлюзе приёма на отдельных агентах без права публикации. В доверенном контуре CI загружает проверенный исходный код в OBS, проверяет образы и хранит отчёты о проверках.
3. Код подрядчика принимать через шлюз приёма. Подрядчик передаёт комплект исходных пакетов RPM (SRC-RPM) с файлом контрольных сумм, подписями и журналами сборки. Заказчик проверяет комплект и только после этого загружает его в свой OBS.
4. OBS дорабатывать настройками: проекты и права, конфигурация сборки проекта (prjconf), отключённые внешние связи, сервисы и обработчики (hooks) публикации. Исходный код OBS менять, только если на пилоте найдётся обход проверок, который настройками не закрыть.

**Доверенный контур** – серверы и хранилища заказчика, где находятся только проверенные компоненты. Исходный код в них прошёл статический анализ с полным (100 %) покрытием. Заимствованные компоненты и зависимости проверены на известные уязвимости по открытым источникам, например по БДУ ФСТЭК России и CVE. Такую проверку называют композиционным анализом (SCA). Полное покрытие – требование организации, сам OBS его не проверяет.

**Внешний (непроверенный) контур** – всё, что поступает из внешних репозиториев и из интернета: исходный код, SRC-RPM и зависимости, которые ещё не прошли статический анализ и проверку на известные уязвимости. Комплект подрядчика тоже относится к внешнему контуру, пока не прошёл проверки при приёме. Пакеты для выпуска собирают только в доверенном контуре.

**Шлюз приёма** – отдельные серверы на границе контуров. В шлюзе комплект проверяют, но в доверенный контур ещё не переносят. Если хотя бы одна проверка не пройдена, комплект остаётся во внешнем контуре.

### Целевая схема развёртывания

На схеме два контура, шлюз приёма между ними и путь одной версии ОС от подрядчика до выпуска. Номер в блоке – номер шага.

<figure class="chart" tabindex="0" style="margin:24px 0 14px;overflow-x:auto">
<svg viewBox="0 0 900 460" width="100%" role="img" aria-label="Целевая схема развёртывания. Внешний контур: 1, подрядчик со своим Git и OBS готовит комплект исходных пакетов SRC-RPM. Шлюз приёма: 2, приём комплекта и сверка SHA-256 и подписей; 3, проверка исходного кода: статический анализ с покрытием 100 %, композиционный анализ (SCA) и лицензии, поиск бинарных файлов, ревью изменений. Замечания возвращаются подрядчику. Доверенный контур заказчика: 4, Git с проверенным кодом и CI на Jenkins или GitLab, CI загружает код в OBS через API; 5, OBS заказчика без связей с внешними OBS и репозиториями собирает RPM и ISO, подписывает пакеты и файл контрольных сумм; 6, проверка готовых файлов: состав и уязвимости, установка в ВМ, динамический анализ и фаззинг; 7, допуск к испытаниям: все обязательные проверки пройдены, пользователям версия пока недоступна; 8, сертификационные испытания тех же файлов, при положительном результате разрешение на выпуск и публикация в репозитории выпуска. Для каждого обновления отдельно проводят проверки и принимают решение о выпуске." style="max-width:900px;min-width:660px;height:auto;overflow:visible">
<defs><marker id="dec-deploy-dim" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--dim)"/></marker><marker id="dec-deploy-good" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--good)"/></marker><marker id="dec-deploy-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--red)"/></marker><marker id="dec-deploy-wait" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--wait)"/></marker></defs>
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
<path d="M212 130 L236 130" fill="none" stroke="var(--red)" stroke-width="2" stroke-linejoin="round" marker-end="url(#dec-deploy-red)"/>
<path d="M436 130 L460 130" fill="none" stroke="var(--wait)" stroke-width="2" stroke-linejoin="round" marker-end="url(#dec-deploy-wait)"/>
<path d="M660 130 L684 130" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#dec-deploy-good)"/>
<path d="M786 198 L786 290" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#dec-deploy-good)"/>
<text x="800" y="250" font-size="13" fill="var(--main)" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">через API</text>
<path d="M688 362 L664 362" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#dec-deploy-good)"/>
<path d="M464 362 L440 362" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#dec-deploy-good)"/>
<path d="M240 362 L216 362" fill="none" stroke="var(--good)" stroke-width="2" stroke-linejoin="round" marker-end="url(#dec-deploy-good)"/>
<path d="M562 198 L562 236 L114 236 L114 202" fill="none" stroke="var(--red)" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" marker-end="url(#dec-deploy-red)"/>
<text x="338" y="230" font-size="13" fill="var(--main)" text-anchor="middle" paint-order="stroke" stroke="var(--sub)" stroke-width="5" stroke-linejoin="round">замечания подрядчику</text>
</svg>
<figcaption>Путь версии ОС от подрядчика до выпуска. Код подрядчика попадает в доверенный контур только через шлюз приёма. Пользователи получают версию только после сертификационных испытаний и разрешения на выпуск. Нижний ряд читается справа налево.</figcaption>
</figure>

1. Подрядчик собирает и отлаживает ОС в своём Git и своём OBS. Для каждой версии он готовит комплект: SRC-RPM всех пакетов, настройки проектов и описание образа, файл контрольных сумм, подписи и журналы сборки.
2. Шлюз приёма получает комплект, проверяет подпись подрядчика к файлу контрольных сумм и сверяет по нему состав и SHA-256 остальных файлов. Принятый комплект хранится без изменений.
3. Сервер анализа в шлюзе приёма проверяет исходный код: статический анализ (SAST) с полным покрытием, композиционный анализ (SCA) и проверку лицензий, поиск готовых бинарных файлов в архивах, ревью изменений относительно прошлой версии. Замечания уходят подрядчику.
4. Проверенный исходный код записывают в Git заказчика. CI загружает его в OBS через API от служебной учётной записи и пишет в комментарий фиксации хеш коммита Git.
5. OBS заказчика собирает пакеты RPM и образ ISO только из своих проектов. Служба подписи OBS подписывает пакеты RPM ключом заказчика. Образ ISO OBS целиком не подписывает: для него вычисляют SHA-256 и подписывают файл контрольных сумм. Подпись меняет пакеты, поэтому дальнейшие проверки идут по окончательным файлам: подписанным RPM и образу ISO с подписанным файлом контрольных сумм. Кандидат в выпуск – эти пакеты и образ ISO одной версии, которые проверяют перед выпуском. Пользователи ОС к OBS заказчика доступа не имеют.
6. CI проверяет кандидата в выпуск: сверяет состав образа (SBOM) с известными уязвимостями, устанавливает образ в тестовой ВМ, запускает динамический анализ (DAST) и фаззинг. В каждом отчёте указан SHA-256 проверенного файла.
7. Служба решения о выпуске сверяет результаты: все обязательные проверки пройдены, отчёты относятся к этой версии исходного кода и к собранным из неё файлам. Только тогда кандидата в выпуск можно передать на сертификационные испытания. Пользователям версия пока недоступна.
8. Те же файлы с теми же SHA-256 и отчёты о проверках передают на сертификационные испытания. Если результат положительный, служба решения выдаёт разрешение на выпуск этих файлов. Служба выпуска сверяет SHA-256 и публикует версию в репозитории выпуска – репозитории, из которого пользователи получают пакеты, обновления и образы ISO. Как сертификация устроена для обновлений, в разборе OBS не рассматривается. Порядок шагов 7 и 8 – предложение автора.

Шаги 4 и 5 опираются на рекомендуемую схему связи Git и OBS из главы [«Вопросы и ответы»](faq.md), шаги 5–7 – на [порядок выпуска](workflow.md). [API: запись файла с параметром rev](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L348-L367) [API: команда commit](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/source_controller.rb#L908-L915)

#### Какие серверы и службы развернуть

Первые две строки относятся к шлюзу приёма, остальные – к доверенному контуру.

| Сервер или служба | Что делает | Часть OBS |
|---|---|---|
| Сервер приёма и хранилище комплектов | Принимает комплекты подрядчика, сверяет SHA-256 и подписи, хранит полученные файлы без изменений | Нет |
| Сервер статического анализа и SCA | Собирает пакеты под контролем анализатора: анализатор получает настоящие параметры компиляции из сборки. Выполняет SAST и SCA, считает покрытие, хранит результаты разбора срабатываний. Эти сборки не выпускают. Задания CI здесь выполняют отдельные агенты без права публикации | Нет |
| Git заказчика | Хранит проверенный исходный код и историю изменений. Из него CI загружает код в OBS | Нет |
| CI: Jenkins или GitLab CI/CD | Передаёт проверенный код в OBS, ждёт окончания сборки, запускает проверки образа, сохраняет отчёты о проверках | Нет |
| OBS: веб-интерфейс и API | Веб-приложение и API на Rails с базой данных SQL: права, проекты, запросы на изменение, отчёты о проверках. Точка входа для инженеров и CI | Да |
| OBS: серверная часть (backend) | Сервер исходников `bs_srcserver` хранит ревизии исходных файлов пакетов. Сервер репозиториев `bs_repserver` и планировщики `bs_sched` решают, что пересобрать. Диспетчер `bs_dispatch` раздаёт задания сборочным узлам. Служба сервисов `bs_service` обрабатывает исходные файлы, публикатор `bs_publish` публикует репозитории. На стенде все службы можно поставить на один сервер. Сервер репозиториев и его планировщики работают на одной системе | Да |
| Сборочные узлы `bs_worker` | Собирают пакеты и образы. Тип изоляции задают явно, например `kvm`: при значении `auto` и без KVM и Xen сборка идёт в chroot | Да |
| Служба подписи `bs_signer` с программой `sign` | Подписывает пакеты RPM и файлы контрольных сумм образов, метаданные репозитория подписывает публикатор. Нужен ключ заказчика с паролем и сроком действия вместо ключа, который создаёт сценарий установки | Да |
| Тестовые ВМ | Установка образа, проверка работающей системы, DAST и фаззинг | Нет |
| Хранилище артефактов и отчётов | Неизменяемые копии кандидатов в выпуск и отчёты о проверках на весь срок поддержки версии | Нет |
| Служба решения о выпуске, служба выпуска, репозиторий выпуска | Разрешение выдаётся на конкретные файлы по их SHA-256. Опубликовать версию может только служба выпуска | Нет |

Состав серверов и служб – предложение автора. Для строк с «Нет» в последнем столбце архитектура OBS не определяет, какие программы выбрать. Службы OBS и их размещение разобраны в главах [«Как устроен Open Build Service»](system.md) и [«Как разнести OBS по серверам»](topology.md), изоляция сборочных узлов и ключи подписи – в главе [«Что ещё есть в OBS для контроля»](mechanisms.md). [OBS User Guide · Architecture](https://openbuildservice.org/help/manuals/obs-user-guide/cha-obs-architecture) [Распределение ролей backend](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/DESIGN#L1-L32) [Выбор секции и сервера проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Partition.pm#L26-L76) [Список событий планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_sched#L391-L410) [Условие отправки на подпись](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L2384-L2414) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) [Подпись ISO: замена заготовок .asc и .key, пересчёт суммы образа](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L159-L250) [Пересчёт суммы ISO в файле .sha256](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L291-L311) [Пересчёт суммы только для файлов *.iso.sha256](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_signer#L457-L458) [Тип изоляции OBS_VM_TYPE](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/sysconfig.obs-server#L205-L212) [Выбор изоляции при auto](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L123-L146) [Сообщение о типе сборщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/obsworker#L355-L367) [Ключ по умолчанию при установке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/dist/setup-appliance.sh#L541-L593)

### Как работать с подрядчиком

**Что передаёт подрядчик.** Для каждой версии ОС и для каждого обновления – комплект:

- SRC-RPM каждого пакета: архив с исходным кодом, патчи и spec-файл;
- настройки проектов: метаданные проекта (`_meta`) и конфигурацию сборки (prjconf), а также описание образа KIWI и другие файлы, без которых не собрать установочный образ;
- файл контрольных сумм – SHA-256 всех остальных файлов комплекта – и отдельную подпись подрядчика к нему;
- журналы сборки и списки сборочных зависимостей `_buildenv` из его OBS (для обычных пакетов OBS записывает их сам, для образов KIWI – нет);
- перечень изменений относительно предыдущего комплекта.

Состав комплекта – предложение автора, его согласуют с подрядчиком до начала работ. Выгрузка SRC-RPM из одного OBS и загрузка в другой показана командами в главе [«Вопросы и ответы»](faq.md). [Заголовок _buildenv со сведениями о сборочной среде](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2930-L2944) [Скачивание зависимостей и запись в _buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2302-L2408) [Запись OTHER/_buildenv](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L3249-L3251) [Режимы без _buildenv: KIWI, Dockerfile, fissile.yml](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L2290-L2300)

**Что заказчик проверяет при приёме.**

1. Проверяет подпись подрядчика к файлу контрольных сумм и сверяет по нему состав и SHA-256 остальных файлов. Если файла не хватает, есть лишний файл или сумма не совпала, комплект не принимают.
2. Ищет готовые бинарные файлы внутри архивов исходного кода.
3. Собирает пакеты пробной сборкой без сети и без сервисов. Если сборка прошла, исходного кода в комплекте достаточно, чтобы собрать этот пакет. Достаточность комплекта для всей ОС подтверждают на этапе 2 плана: пересборкой всего дистрибутива и установкой образа.
4. Выполняет статический анализ с полным покрытием. Покрытие считают по списку всех исходных файлов пакета, включая патчи и код, который создаётся при сборке. Отчёт без срабатываний не считается успехом, если анализатор обработал не все файлы. Способ подсчёта согласуют до пилота (предложение автора).
5. Проверяет заимствованные компоненты и зависимости на известные уязвимости и лицензии.
6. Проводит ревью изменений: сравнивает spec-файлы и патчи с предыдущей версией.

**Что заказчик возвращает подрядчику.** Перечень замечаний по каждому пакету: подтверждённые ошибки и уязвимости после разбора срабатываний, найденные бинарные файлы, несовпавшие хеши, пакеты, которые не собираются без сети. Подрядчик исправляет их у себя и передаёт новый комплект. Внутри уже принятого комплекта ничего не правят: исправление приходит только новым комплектом с новым файлом контрольных сумм (предложение автора).

**Как идут обновления.** Обновление – тоже комплект, но только с изменёнными пакетами. Его проверяют так же. Зависимые пакеты OBS заказчика пересобирает сам: по умолчанию действует режим пересборки `transitive`. Исключения у этого режима есть, поэтому CI сверяет список затронутых пакетов с тем, что OBS фактически пересобрал. Для обновления отдельно фиксируют состав выпуска, отдельно принимают решение о выпуске и проверяют установку обновления поверх прежней версии. [Сравнение входов сборки](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L226-L284) [Проверка обычного пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L73-L168) [Сумма входов и режим rebuild](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Package.pm#L179-L196) [Приёмка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_maintenance_release.rb#L30-L65) [Обработка обновления](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/Patchinfo.pm#L97-L137)

**Почему свой OBS не подключают к OBS подрядчика.** В OBS есть штатная связь с другой установкой OBS – interconnect (`remoteurl`) – и загрузка недостающих пакетов из внешнего репозитория во время сборки (download on demand, DoD). Через interconnect OBS получает исходный код и готовые пакеты из другой установки OBS, а через DoD – недостающие готовые пакеты. Если ревизия в ссылке `_link` не закреплена, в сборку попадает текущее состояние чужого пакета, и состав сборки меняется без согласования с заказчиком. Поэтому доверенный OBS с OBS подрядчика не связывают, а исходный код передают комплектами через шлюз приёма (вывод автора). [Исходные файлы удалённого пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L352-L488) [Двоичные пакеты удалённого проекта](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Remote.pm#L741-L808) [_link без rev раскрывается в текущую ревизию](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L573-L590) [DoD: запрос на скачивание](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/DoD.pm#L200-L237) [Задание ждёт пакеты DoD](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L964-L977) [Применение изменений в ссылке](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Link.pm#L209-L241)

### Где стоят проверки и что останавливает выпуск

Каждая проверка относится к конкретному объекту: к исходному коду, к собранному пакету или к образу с его SHA-256. Если обязательная проверка не пройдена, версию с этим объектом не выпускают.

| Этап | Проверка | Кто проводит | Что блокирует отказ |
|---|---|---|---|
| Приём комплекта | SHA-256 и подписи по файлу контрольных сумм, бинарные файлы в архивах, пробная сборка без сети | Шлюз приёма, автоматически | Комплект не принимают, подрядчик получает замечания |
| Исходный код | SAST с полным покрытием, ревью изменений spec-файлов и патчей | Сервер анализа в шлюзе приёма; специалист по безопасности приложений (AppSec) разбирает срабатывания | Пакет не попадает в Git и OBS доверенного контура |
| Заимствованные компоненты и зависимости | SCA по открытым базам уязвимостей, лицензии | Сервер анализа в шлюзе приёма; AppSec решает по каждой уязвимости, затрагивает ли она выпуск | Пакет не попадает в доверенный контур |
| Сборка в OBS заказчика | Сборочные зависимости только из своих проектов, тесты `%check` и проверки внутри сборки. Пакет, не прошедший проверку, не должен попасть в следующие сборки выпуска, в том числе в том же проекте. Это проверяют на стенде; если настроек мало, дорабатывают планировщик | OBS; CI сверяет журналы сборки и `_buildenv` – список сборочных зависимостей с проектом и репозиторием каждой | Кандидата в выпуск с этим пакетом не выпускают, пакет пересобирают после исправления |
| Готовый образ ISO | SBOM и SCA образа, установка в ВМ, DAST и фаззинг | CI, тестовые ВМ | Образ с этим SHA-256 не выпускают |
| Перед испытаниями и перед выпуском | Все обязательные проверки пройдены, отчёты подписаны и не устарели. По записям о происхождении сборки (provenance) – из какого кода, какими инструментами и на каком сборочном узле получен файл – подтверждено, что RPM и ISO собраны из проверенного исходного кода; перед выпуском – ещё и положительный результат сертификационных испытаний | Служба решения о выпуске | Новую версию не публикуют. Пользователи получают текущую версию, пока её распространение разрешено. Если срок истёк или версию отозвали, файлы перестают отдавать |
| После выпуска | Новые уязвимости в сохранённом составе выпуска, отзыв ключа | AppSec, эксплуатация | Выпуск этой версии останавливают, выпускают исправление |

Отказ в CI сам по себе выпуск не останавливает. Если файлы сборки можно скачать напрямую – через `/build`, серверы OBS, файловое хранилище или зеркало, – пользователь получит их и без разрешения. Поэтому OBS заказчика и его хранилища закрывают от пользователей сетью и правами, а опубликовать версию может только служба выпуска. На стенде проверяют, что обычный пользователь получает файлы только из репозитория выпуска (предложение автора). Подробно этапы проверок разобраны в главах [«В каком месте проводить проверки»](controls.md) и [«Как проверять работающую ОС»](dynamic.md). [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) [Ранее опубликованные файлы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/PublishRepo.pm#L176-L204) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Росстандарт · ГОСТ Р 56939-2024](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)

Отчёты о проверках и состав выпуска хранят во внешнем архиве весь срок поддержки версии: срок хранения артефактов в CI не должен решать, останутся ли сведения о выпущенной ОС (глава [«Два варианта организации CI»](ci.md)). Предложение автора: из этого архива готовят материалы к сертификационным испытаниям.

### Что дорабатывать в OBS, а что нет

**Настройки OBS без правки его кода** (предложение автора):

- В доверенном OBS нет проектов с `remoteurl`, DoD выключен строкой `our $enable_download_on_demand = 0;` в `BSConfig.pm`, пути `path` и ссылки `_link` ведут только на свои проекты. [remoteurl и download только администратору](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1389-L1407) [Источник настройки download_on_demand](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfiguration.pm#L31-L58)
- Дистрибутив собирают из своего исходного кода через раскрутку (bootstrap): временный проект с готовыми RPM, пересборка базовых пакетов – компилятора, glibc, rpm, – затем этот проект убирают из путей. Порядок с файлами и командами – в главе [«Вопросы и ответы»](faq.md). [Раскрытие пути: свой репозиторий первым](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/ProjPacks.pm#L739-L768) [Итог unchanged: прежние файлы остаются](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L471-L493)
- Проекты OBS закрывают флагом `access` от сотрудников без прав. OBS 2.10.34 не даёт указать закрытый проект в `path` другого проекта, поэтому какие проекты закрывать, решают вместе со схемой путей между проектами и проверяют на стенде. Права настраивают так, чтобы автор пакета не мог менять `path`, prjconf, список обязательных проверок и целевой проект выпуска. [Пользователи, группы и роли](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/relationship.rb#L1-L19) [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Пути и цели репозиториев](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/repository.rb#L1-L21) [Проверка path в репозитории](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1442-L1463)
- Сборочные узлы работают с явно заданной изоляцией, например `kvm`. Доверенные проекты закрепляют за такими узлами функцией `$dispatch_constraint`. [Образец $dispatch_constraint](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSConfig.pm.template#L215-L223) [Вызов $dispatch_constraint для узла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_dispatch#L739-L740) [Список безопасных песочниц](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSDispatcher/Constraints.pm#L34-L41)
- CI записывает результаты в OBS как отчёты о проверках (`status_reports`). Обязательные проверки задают списком `required_checks`. OBS учитывает обязательные проверки репозиториев и архитектур только при приёмке staging – промежуточного проекта для совместной проверки группы изменений. Обычный запрос на изменение без них всё равно можно принять (вывод автора по коду). Поэтому обязательность проверок для выпуска обеспечивает служба решения о выпуске. [Запись результата и замена по имени](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/checks_controller.rb#L11-L62) [Настройка обязательных имён](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/status/required_checks_controller.rb#L17-L44) [Требования к запросу по целевым проектам](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L1120-L1122) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Проверки внутри выбранных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1563-L1570) [Расчёт состояния staging](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/concerns/staging_project.rb#L165-L183) [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57)
- Выпуск строится на штатных точках публикатора: публикация во внутренний каталог (`$publishredirect`) и перенос на сервер выпуска сценарием после сверки контрольных сумм и подписей. Если внутренний каталог лежит вне `repos`, сценарий задают четвёртым элементом `$publishredirect`, а его вызов проверяют на стенде. [$publishredirect и stage-серверы в составном значении](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSUrlmapper.pm#L64-L98) [Передача на stage-серверы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1427-L1485) [sync_to_stage без синхронизации вне $extrepodir](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L1447-L1459)

**Можно добавить, но не как единственную проверку.** Сервис проекта `_project/_service` останавливает сборку пакета при отказе, но его правит сопровождающий проекта. Кроме того, при принятии запроса submit OBS копирует файлы с параметром `noservice=1`, и сервисы целевого проекта не запускаются. Обработчик `createrepo_rpmmd_hook` публикатор вызывает при создании метаданных RPM-MD: он не гарантирует проверку каждого образа и не контролирует скачивание через `/build`. То же относится к запуску анализатора в секции `%check` spec-файла: он видит только свою сборку. [Сервисы проекта и связанных проектов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L462-L524) [Ошибка и ожидание сервиса при чтении](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcServer/Service.pm#L416-L459) [Ошибки сервиса в сводке для планировщика](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L1364-L1390) [Состояния blocked и broken по ошибке пакета](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L842-L868) [Принятие запроса (submit request) и копирование исходных файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_action_submit.rb#L68-L89) [Фиксация с параметром noservice](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L561-L572) [Запуск сервиса после фиксации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L714-L718) [Обработчик RPM-MD и подпись метаданных](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L710-L751) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40)

**Рядом с OBS придётся разработать свои службы** (предложение автора): шлюз приёма, модуль интеграции CI с OBS (задание CI, которое передаёт изменение в OBS и забирает результат), службу решения о выпуске и службу выпуска. Это не правка OBS, но эти службы придётся сопровождать.

**Код OBS автор предлагает менять, только если пилот покажет обход проверок, который настройками не закрыть.** Например, отдельная роль для записи отчётов о проверках, правило планировщика, которое не пускает непроверенный пакет в сборочные зависимости других пакетов, проверка в публикаторе. Каждую такую правку придётся переносить при обновлении OBS. Варианты и их цена – в главе [«Какие части OBS дорабатывать»](options.md), остальные механизмы – в главе [«Что ещё есть в OBS для контроля»](mechanisms.md). [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926)

### План работ

План – предложение автора. Сроки в разборе не оцениваются.

| Этап | Что сделать | Чем заканчивается |
|---|---|---|
| 1. Стенд и один пакет | Развернуть на стенде OBS заказчика (все службы на одном сервере и отдельные сборочные узлы), CI и сервер анализа. Принять от подрядчика комплект с одним пакетом, провести проверки при приёме, загрузить пакет в OBS и собрать. Сборочные зависимости на этом этапе временно берут из проекта с готовыми RPM известного происхождения, как при раскрутке. Такую сборку не выпускают | Пакет собран в закрытом проекте из проверенного исходного кода. Отчёты о проверках ссылаются на SHA-256 его файлов. При отказе любой проверки пакет не попадает в кандидата в выпуск |
| 2. Весь дистрибутив | Принять полный комплект, провести раскрутку, собрать образ ISO в OBS заказчика | Проверочная пересборка без временного проекта с готовыми RPM проходит. Для каждого RPM проверены актуальность и полнота `_buildenv` и происхождение сборочных зависимостей: все они собраны в своих проектах из проверенного кода, готовые RPM напрямую не загружали. Критерии проверки – в главе [«Вопросы и ответы»](faq.md). Образ устанавливается в тестовой ВМ |
| 3. Выпуск | Подпись ключом заказчика, служба решения о выпуске, служба выпуска. Состав выпуска и отчёты для сертификационных испытаний | Приёмочные испытания пройдены: пользователь получает только версию с разрешением на выпуск. При отказе остаётся текущая версия, пока её распространение разрешено |
| 4. Обновления | Порядок приёма обновлений от подрядчика и выпуска обновлений | Обновление проверено установкой поверх прежней версии и выпущено по отдельному решению |

Для оценки сроков нужны число пакетов и архитектур, тип установочного образа, версия OBS у подрядчика и его локальные изменения, выбранный CI и требования к изоляции доверенного контура от интернета. Разбор выполнен для оригинального OBS 2.10.34 на фиксированном коммите, версию OBS у подрядчика нужно уточнить. Испытания для этапа 3 описаны в главе [«Как проверить, что решение о выпуске работает»](tests.md). [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652) [OBS · Выпуск 2.10.34](https://openbuildservice.org/2026/08/07/tiny-wins/) [OBS · тег 2.10.34](https://github.com/openSUSE/open-build-service/releases/tag/2.10.34)

### Где читать подробнее

- Службы OBS и как они связаны – [«Как устроен Open Build Service»](system.md).
- Размещение служб по серверам – [«Как разнести OBS по серверам»](topology.md).
- Два контура, импорт SRC-RPM, бинарные файлы в архивах, раскрутка – [«Вопросы и ответы»](faq.md).
- Сборка образа ISO – [«Как из пакетов RPM собирают установочный ISO»](iso.md).
- Связка CI и OBS – [«Обмен данными между CI и OBS»](integration.md) и [«Два варианта организации CI»](ci.md).
- Проверки – [«В каком месте проводить проверки»](controls.md) и [«Как проверять работающую ОС»](dynamic.md).
- Выпуск – [«Порядок выпуска без изменений в коде OBS»](workflow.md).
- Доработка OBS – [«Какие части OBS дорабатывать»](options.md) и [«Что ещё есть в OBS для контроля»](mechanisms.md).
