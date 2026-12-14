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

В каталоге `src/backend` 27 программ с префиксом `bs_`, вместе 30 771 строка. Часть из них работает постоянно, часть нужна для обслуживания и дополнительных форматов. Назначение каждой описано в [справочнике модулей](catalog.md). Четыре крупнейшие программы – сервер исходников, сервер репозиториев, исполнитель сборки и публикатор – занимают 18 276 строк, 59 % кода программ. [bs_srcserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L21-L121) [bs_repserver](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_repserver#L22-L122) [bs_worker](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_worker#L24-L124) [bs_publish](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L24-L124)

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
