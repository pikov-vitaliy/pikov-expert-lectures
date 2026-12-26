---
title: "OWASP Dependency-Check"
type: tool
tool: "OWASP Dependency-Check"
category: sca-scanner
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# OWASP Dependency-Check

## Как проверить совпадение Dependency-Check

OWASP Dependency-Check ищет известные уязвимости в зависимостях. Один из механизмов собирает признаки компонента, определяет кандидата CPE и сопоставляет его с данными NVD. Набор анализаторов зависит от конфигурации.

## Установка

На 26 декабря 2026 года последний выпуск – 13.1.0 от 13 декабря, лицензия Apache-2.0. Нужна Java 11 или новее. Архив программы лежит в разделе выпусков проекта, внутри него каталог `dependency-check`.

```bash
mkdir -p ~/depcheck-lab && cd ~/depcheck-lab
curl -fLO https://github.com/dependency-check/DependencyCheck/releases/download/v13.1.0/dependency-check-13.1.0-release.zip
unzip dependency-check-13.1.0-release.zip
java -version
./dependency-check/bin/dependency-check.sh --version
```

В Windows вместо последней команды выполните `.\dependency-check\bin\dependency-check.bat --version`. Для анализатора OSS Index нужны отдельные учётные данные, без них он отключается, см. [[04 Инструменты/OSS Index|карточку OSS Index]].

## Учебная проверка

Вход – библиотека с известной уязвимостью, `log4j-core` 2.14.1 с Maven Central. Файл нужен только для анализа, запускать его незачем. Оставайтесь в каталоге `depcheck-lab`:

```bash
mkdir demo
curl -fL https://repo1.maven.org/maven2/org/apache/logging/log4j/log4j-core/2.14.1/log4j-core-2.14.1.jar \
  -o demo/log4j-core-2.14.1.jar
read -rs -p 'NVD API key: ' NVD_API_KEY; echo
./dependency-check/bin/dependency-check.sh --out . --scan ./demo --nvdApiKey "$NVD_API_KEY"
unset NVD_API_KEY
```

Первый запуск загружает данные NVD. Без [ключа NVD API](https://nvd.nist.gov/developers/request-an-api-key) загрузка идёт очень медленно, поэтому получите ключ до занятия. Команда `read` рассчитана на Bash: ключ не попадёт в историю команд. Пока программа работает, он виден в списке процессов этого компьютера.

Для одного результата выпишите признаки, по которым определён продукт. Сопоставьте кандидата CPE и бюллетень поставщика. При ошибке классификации обоснуйте узкое исключение и повторите тест на другой версии библиотеки.

## Что должно получиться

В текущем каталоге появится отчёт HTML. Для `log4j-core-2.14.1.jar` в нём перечислены признаки, по которым выбран продукт, и кандидат CPE. Среди записей ищите CVE-2021-44228: по [бюллетеню Apache](https://logging.apache.org/security.html) версия 2.14.1 затронута. Если записи нет, проверьте журнал: база могла не загрузиться. По нему же видно, какие анализаторы отключились. Сохраните его рядом с отчётом.

Команды составлены по README и [перечню параметров](https://dependency-check.github.io/DependencyCheck/dependency-check-cli/arguments.html).

## Границы вывода

Планируйте обновление базы с учётом ограничений NVD API. Проверьте поведение при недоступном источнике. Для закрытой среды отдельно учитывайте внешние вызовы дополнительных анализаторов. Отключение обновлений в одном месте не доказывает автономность всей проверки.

## Связанные темы

- [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]]
- [[01 Курс/М04 Идентификаторы компонентов и уязвимостей/00 Карта модуля|М04. Идентификаторы компонентов и уязвимостей]]
- [[03 Практикум/П25. CPE alias worklist]]
- [[03 Практикум/П34. SBOM quality gate]]
- [[04 Инструменты/CPE]]
- [[04 Инструменты/NVD]]
- [[04 Инструменты/OWASP Dependency-Track]]
- [[04 Инструменты/Grype]]
- [[04 Инструменты/OSV-Scanner]]

## Источники

- <https://github.com/dependency-check/DependencyCheck>
- <https://owasp.org/projects/dependency-check>
- <https://dependency-check.github.io/DependencyCheck/analyzers/oss-index-analyzer.html>
