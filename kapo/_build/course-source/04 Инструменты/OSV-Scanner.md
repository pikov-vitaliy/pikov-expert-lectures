---
title: "OSV-Scanner"
type: tool
tool: "OSV-Scanner"
category: sca-scanner
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# OSV-Scanner

## OSV-Scanner по проекту и SBOM

OSV-Scanner ищет поддерживаемые файлы фиксации зависимостей, Git-репозитории и SBOM. Для SPDX и CycloneDX используются координаты Package URL. Правила автоматического распознавания файлов указаны в руководстве `scan-source`.

## Установка

На 26 декабря 2026 года последний выпуск – 2.8.1 от 22 декабря, лицензия Apache-2.0.

```bash
brew install osv-scanner                # macOS и Linux
winget install Google.OSVScanner        # Windows
osv-scanner --version
```

По умолчанию сканер запрашивает сведения у OSV.dev. Автономный режим разобран ниже, в границах вывода.

## Учебная проверка

Сравните два входа одного учебного выпуска: файл фиксации версий и SBOM, построенный по нему. Понадобятся `package-lock.json` из [[00 Карты/Файлы практикума|файлов практикума]] и [[04 Инструменты/Syft|Syft]].

```bash
mkdir -p ~/osv-lab/demo && cd ~/osv-lab
cp ~/sca-lab/syft/package-lock.json demo/
syft ./demo -o cyclonedx-json@1.6=./demo.cdx.json
osv-scanner scan source ./demo; echo "код $?"
osv-scanner scan source -L ./demo.cdx.json; echo "код $?"
```

SBOM распознаётся по имени: `bom.json`, `*.cdx.json`, `*.spdx.json` и ещё несколько вариантов из руководства. Файл `sbom.json` сначала переименуйте.

Для контрольного опыта уберите из SBOM координаты пакетов:

```bash
jq 'del(.components[].purl)' demo.cdx.json > no-purl.cdx.json
osv-scanner scan source -L ./no-purl.cdx.json; echo "код $?"
```

Сравните отчёты. Если набор пакетов различается, установите причину: распознано ли имя файла, есть ли PURL, совпадают ли версии. Если расхождений нет, так и запишите.

## Что должно получиться

Первые две команды дают одинаковый ответ и код 1. На 26 декабря 2026 года для semver 7.3.7 в таблице две записи, GHSA-c2qf-rxjj-qqgw и GHSA-rfgr-cjwv-66j6. Расхождений между этими отчётами нет, и это верный результат.

Третья команда отвечает `No issues found` и кодом 0, хотя библиотека та же. Отличие только в строке `Filtered 2 local/unscannable package/s`: без PURL пакеты отфильтрованы. Такой ноль нельзя считать чистым результатом.

Код 0 сам по себе означает, что файл прочитан, а известных уязвимостей для проверенных пакетов не найдено. Код 128 – источники пакетов не найдены. Для файла с именем `sbom.json` сканер сообщает, что не подобрал обработчик, и завершается с кодом 127. Команды проверены на версии 2.8.1.

## Границы вывода

Параметр `--offline` предполагает заранее подготовленную локальную базу. При её отсутствии запуск завершится ошибкой. Режим `--offline-vulnerabilities` ограничивает обращение за сведениями об уязвимостях, но другие функции всё ещё могут использовать сеть. Проверьте охват и дату базы.

## Связанные темы

- [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]]
- [[01 Курс/М04 Идентификаторы компонентов и уязвимостей/00 Карта модуля|М04. Идентификаторы компонентов и уязвимостей]]
- [[03 Практикум/П07. OSV-Scanner и lockfiles]]
- [[03 Практикум/П09. VDR и VEX различие факта и решения|П09. VDR и VEX]]
- [[04 Инструменты/OSV.dev]]
- [[04 Инструменты/Package URL|Package URL (PURL)]]
- [[04 Инструменты/GitHub Security Advisory]]
- [[04 Инструменты/Grype]]
- [[04 Инструменты/EPSS]]
- [[04 Инструменты/БДУ ФСТЭК России|БДУ ФСТЭК России]]

## Источники

- <https://github.com/google/osv-scanner/blob/main/docs/scan-source.md>
- <https://github.com/google/osv-scanner/blob/main/docs/offline-mode.md>
- <https://github.com/google/osv-scanner/blob/main/docs/installation.md>
- <https://github.com/google/osv-scanner/blob/main/docs/output.md>
