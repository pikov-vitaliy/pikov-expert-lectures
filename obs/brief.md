# Как контролировать выпуск ISO

[Интерактивная версия](brief.html) · OBS 2.10.34 · 2026-12-14

<a id="decision"></a>

## С чего начать пилот контроля выпуска

**Предлагается согласовать пилот на отдельном канале выдачи.** Поручить команде платформы проследить один пакет от изменения кода до установки ОС с ISO. Поручить AppSec задать условия отказа. Попросить эксплуатацию показать, какие файлы до и после решения получает обычный клиент.

В OBS есть встроенная проверка результатов при приёмке группы изменений. За публикацию отвечает другая служба. Пока клиент может получить пакет или образ напрямую, отказ в CI не даёт гарантии, что этот файл останется закрытым. [Условие постановки приёмки в очередь](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/staging/staging_projects_controller.rb#L43-L57) [Выбор актуальных отчётов](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/project.rb#L1591-L1613) [Условия публикации](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/Checker.pm#L1095-L1149) [Получение, загрузка и удаление двоичного файла](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/controllers/build/file_controller.rb#L1-L40) [Копирование и изменение видимости](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/helpers/maintenance_helper.rb#L43-L87)

### Где можно остановить выпуск

Проект решения. Три отдельных решения. Нижний ряд показывает, что останется закрытым при отказе.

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

| Элемент | Назначение и опора в коде |
|---|---|
| Приёмка исходников · SAST и рецензии | Принимать однозначно заданное дерево и рецепт. Учитывать результаты генерации, а также зависимости и версию политики. [Авторизация рецензента и переход из review](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request_permission_check.rb#L265-L323) [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) |
| Сборка кандидата · OBS, RPM и ISO | В пилоте OBS собирает образ в закрытой области. Изоляцию проверяют отдельно. Для результата фиксируют номер сборки и хеш файла. [Зависимости образа KIWI](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob/KiwiImage.pm#L76-L130) [Запись задания, причины и buildinfo](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L293-L318) |
| Выдача клиенту · Служба выпуска | Сверить срок, роль, поколение и точную опись, затем переключить канал. Обратная проверка выполняется от имени клиента. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |
| Нет приёмки · Изменение ожидает | При непроверенных исходниках или неоконченной рецензии новая версия не переходит в доверенную сборку. [Смена состояния с блокировкой записи](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/models/bs_request.rb#L579-L609) |
| Закрытый образ · SCA и испытания ВМ | Завершённая сборка остаётся изолированной, пока не подтверждены состав и результаты работы системы. [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) |
| Выдача запрещена · Конфликт или отзыв | Прежняя версия может оставаться активной, только если она ещё разрешена. При отсутствии допустимой версии нужна остановка выдачи. [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/) |

### Что требуется от пилота

| Решение | Как проверяем результат |
|---|---|
| Оставить расчёт зависимостей и сборку за OBS | Для одного изменения известны исходная ревизия, версия RPM и точный хеш ISO |
| Выбрать одну действующую систему CI | Jenkins или GitLab CI/CD показывает причины остановки. Автор кода не может разрешить себе выпуск |
| Разделить проверку и выдачу | Открыть канал может только служба выпуска после проверки разрешения на конкретный набор файлов |

Сначала проверить два случая. В первом все условия соблюдены и клиент получает одобренный образ. Во втором после анализа пытаются передать другой файл под тем же именем. У клиента должна остаться прежняя разрешённая версия. Затем повторить опыт с недоступным анализатором, вторым зеркалом и запоздавшим ответом о предыдущей сборке. [NIST SP 800-218 · SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) [SLSA v1.2 · Build provenance](https://slsa.dev/spec/v1.2/provenance) [TUF · Модель угроз обновления](https://theupdateframework.io/docs/security/)

### Когда оправдано изменение OBS

Если управление доступом и отдельная точка раздачи закрывают все пути, достаточно поддерживать интеграцию. Если требуется сузить право на запись отчёта, начать с политики Rails. Если неподтверждённый RPM используется другой доверенной сборкой, проверить изоляцию проектов и механизм включения в набор зависимостей. Для каждой правки исходного кода OBS нужен воспроизводимый случай, в котором штатных механизмов недостаточно. [Кто может менять отчёт](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/api/app/policies/status/report_policy.rb#L1-L24) [Содержимое каталога :full](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildRepo.pm#L153-L199) [Ошибки и использование результата](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/BSSched/BuildJob.pm#L484-L525) [Обработка события и повторы](https://github.com/openSUSE/open-build-service/blob/fa51210541b4710b6d48bd3d44b298aa49726652/src/backend/bs_publish#L2878-L2926)

К оценке сроков и затрат понадобятся версия OBS с локальными патчами, редакция CI, тип установочного образа, число архитектур, пути обновлений и требования к автономности. Разбор выполнен для оригинальной версии 2.10.34. Внедрение в конкретной инфраструктуре предстоит проверить. [OBS · тег 2.10.34](https://github.com/openSUSE/open-build-service/releases/tag/2.10.34) [Дерево OBS 2.10.34](https://github.com/openSUSE/open-build-service/tree/fa51210541b4710b6d48bd3d44b298aa49726652)

[Службы OBS](index.md#system) · [Место CI](index.md#ci) · [Состав ISO](index.md#iso) · [Изменить решение](index.md#policy) · [План приёмки](index.md#tests)
