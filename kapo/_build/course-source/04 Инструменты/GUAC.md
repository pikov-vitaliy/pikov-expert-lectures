---
title: "GUAC"
type: tool
tool: "GUAC"
category: platform
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# GUAC

## Поиск по графу поставок

GUAC (Graph for Understanding Artifact Composition) объединяет метаданные программных артефактов и связи между ними. Поддерживается загрузка SBOM CycloneDX и SPDX. По графу можно искать продукты, для которых в источниках описана конкретная зависимость.

## Установка

На 26 декабря 2026 года последний выпуск – 1.1.0 от 13 марта, лицензия Apache-2.0. Нужны Docker и Docker Compose. Из раздела выпусков скачайте программу `guacone` для своей системы и файл `guac-demo-compose.yaml`. Проверьте версию программы:

```bash
guacone --version
```

Затем из каталога с файлом Compose запустите сервер:

```bash
docker compose -f guac-demo-compose.yaml -p guac up --force-recreate
```

Сборщики сведений обращаются к внешним источникам. Для работы без сети проверьте, какие из них включены.

## Учебная проверка

Вход – папка `p41` из [[00 Карты/Файлы практикума|файлов практикума]]: два SBOM приложения `lesson-catalog`, в версии 1.0.0 стоит lodash 4.17.19, в версии 1.0.1 – lodash 4.17.21. Загрузите обе ведомости во втором окне терминала:

```bash
guacone collect files ~/sca-lab/p41
```

Откройте `http://localhost:8080`, там доступна консоль GraphQL. Найдите библиотеку по имени и посмотрите, какой документ принёс каждую связь:

```graphql
{
  packages(pkgSpec: {type: "npm", name: "lodash"}) {
    namespaces { names { name versions { version purl } } }
  }
  IsDependency(isDependencySpec: {dependencyPackage: {name: "lodash"}}) {
    origin
    package { namespaces { names { name versions { version } } } }
    dependencyPackage { namespaces { names { versions { version } } } }
  }
}
```

Затем добавьте в первый запрос точную версию: `pkgSpec: {type: "npm", name: "lodash", version: "4.17.19"}`.

## Что должно получиться

Запрос по имени возвращает обе версии lodash, запрос с версией – одну, 4.17.19. В `IsDependency` две связи: `lesson-catalog` 1.0.0 с lodash 4.17.19 и 1.0.1 с 4.17.21, в поле `origin` указан файл, из которого взята связь.

Команда `guacone query known package` для такого поиска не подходит: ей нужна точная координата, запрос `pkg:npm/lodash` без версии завершается ошибкой. Если библиотека не найдена и в консоли, проверьте, есть ли у неё Package URL в загруженном файле. Запросы проверены на GUAC 1.1.0 с хранением в памяти.

## Границы вывода

Если путь до компонента не найден, проверьте журнал импорта и наличие нужных рёбер во входном SBOM. Граф не восполняет отсутствующие данные о сборке автоматически. В закрытой среде отдельно учтите обращения подключённых сборщиков к внешним источникам.

## Связанные темы

- [[01 Курс/М08 Защита цепочки поставки и OSA/00 Карта модуля|М08. Защита цепочки поставки и OSA]]
- [[01 Курс/М10 Продукт от нескольких поставщиков/00 Карта модуля|М10. Как принять две поставки, не потеряв происхождение]]
- [[03 Практикум/П08. Dependency-Track как портфель SBOM]]
- [[03 Практикум/П28. Поставка от нескольких исполнителей]]
- [[04 Инструменты/bomctl]]
- [[04 Инструменты/OWASP Dependency-Track]]
- [[04 Инструменты/OSV.dev]]

## Источники

- <https://github.com/guacsec/guac>
- <https://docs.guac.sh/guac/ingesting-sboms/>
- <https://docs.guac.sh/guac/setup-install/>
