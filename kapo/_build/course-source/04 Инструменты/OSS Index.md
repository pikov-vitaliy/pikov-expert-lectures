---
title: "OSS Index"
type: tool
tool: "OSS Index"
category: vuln-source
offline: online
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# OSS Index

## Переход с OSS Index на Sonatype Guide

Sonatype перенесла API OSS Index в Sonatype Guide и сохранила интерфейс совместимости: формат запросов и ответов прежний. С 28 апреля 2026 года запросы к старому адресу перенаправляются в Guide и действуют его тарифы и лимиты. Полное отключение старого адреса Sonatype назначила на 31 декабря 2026 года.

В настройках сканера укажите адрес `https://api.guide.sonatype.com` и токен Guide. OWASP Dependency-Check без учётных данных отключает этот анализатор, и сведений OSS Index в отчёте не будет. Проверьте по журналу запуска, что анализатор работал.

## Учебная проверка

Составьте перечень клиентов, которые ещё используют прежнюю точку доступа. Для каждого проверьте поддерживаемый адрес, способ авторизации и ограничения запросов по версии клиента.

Отправьте один и тот же запрос о публичном пакете без токена и со своим токеном. В обоих случаях запишите код ответа, во втором – ещё и распознанные координаты. Во второй команде `curl` попросит пароль: вставьте токен, на экране он не появится. Имя пользователя [может быть любым](https://help.sonatype.com/en/using-guide-personal-access-tokens-with-oss-index-api-integrations.html).

```bash
A=https://api.guide.sonatype.com/api/v3/component-report
curl -sS -o without.json -w '%{http_code}\n' -H 'Content-Type: application/json' \
  -d '{"coordinates":["pkg:npm/semver@7.3.7"]}' $A
curl -sS -u user -o with.json -w '%{http_code}\n' -H 'Content-Type: application/json' \
  -d '{"coordinates":["pkg:npm/semver@7.3.7"]}' $A
```

> [!success]- Разбор
> Без токена сервер отвечает 401, и это не означает, что у пакета нет уязвимостей. Клиент, который принимает такой ответ за пустой список, даст ложный чистый отчёт. С токеном проверьте в `with.json`, что координата распознана с нужной версией.

## Границы вывода

Ошибка авторизации, ограничение частоты и ответ без совпадений требуют разных действий. Пустой массив `vulnerabilities` в ответе может означать, что компонент не найден в базе. Диапазоны версий в PURL интерфейс совместимости не поддерживает, указывайте точную версию. При онлайн-проверке сторонний сервис может получить сведения о составе продукта. Убедитесь, что такая передача разрешена. Для закрытой среды выбирайте согласованный локальный источник.

## Связанные темы

- [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]]
- [[01 Курс/М04 Идентификаторы компонентов и уязвимостей/00 Карта модуля|М04. Идентификаторы компонентов и уязвимостей]]
- [[04 Инструменты/OWASP Dependency-Check]]
- [[04 Инструменты/Package URL]]
- [[04 Инструменты/CVE]]
- [[04 Инструменты/NVD]]
- [[04 Инструменты/OSV.dev]]
- [[04 Инструменты/GitHub Security Advisory]]
- [[П24. PURL нормализация и private qualifiers]]
- [[П06. Grype поверх готового SBOM]]

## Источники

- <https://help.sonatype.com/en/oss-index-migration-to-sonatype-guide.html>
- <https://help.sonatype.com/en/oss-index-migration-steps.html>
- <https://github.com/dependency-check/DependencyCheck#readme>
- <https://dependency-check.github.io/DependencyCheck/analyzers/oss-index-analyzer.html>
