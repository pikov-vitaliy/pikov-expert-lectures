<a id="sources"></a>

## От коммита до файлов на сборочном узле

У Git и OBS разные истории. Коммит фиксирует дерево разработчика, а сервер исходников OBS ведёт версии пакета. Для связи нужно сохранить идентификаторы обеих сторон и опись файлов. Префикс коммита в названии проекта помогает найти проект, но не гарантирует неизменность его содержимого. [Фиксация списка файлов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L3025-L3097) [Изменение пакета и запуск сервиса](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_srcserver#L680-L740) [Метаданные дерева](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSrcrep.pm#L314-L356)

### Как меняется исходное дерево

Оригинальный OBS. Один из возможных путей. Переход к заданию показан сокращённо. Сначала результат сервиса возвращается на сервер исходников, затем планировщик оценивает обновлённое дерево.

[Исходная схема Mermaid](../diagrams/sources.mmd)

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

| Элемент | Назначение и опора в коде |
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
