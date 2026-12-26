---
title: "Microsoft SBOM Tool"
type: tool
tool: "Microsoft SBOM Tool"
category: sbom-gen
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# Microsoft SBOM Tool

## Состав каталога поставки

Microsoft SBOM Tool использует каталог поставки и отдельный путь для поиска компонентов сборки. README проекта описывает генерацию SPDX 2.2 по умолчанию и выбор SPDX 3.0 параметром `-mi SPDX:3.0`.

## Установка

На 26 декабря 2026 года на странице выпусков последняя версия – 4.1.5 от 15 декабря 2025 года. Метки в репозитории идут дальше, и Homebrew ставит 4.1.13. Запишите номер, который получился у вас. Лицензия MIT.

```bash
winget install Microsoft.SbomTool      # Windows
brew install sbom-tool                 # macOS и Linux
sbom-tool version
```

Работу без сети проверьте на своей версии.

## Учебная проверка

Подготовьте каталог исходников `src` и каталоги поставки. В `src` лежит `package-lock.json` из [[00 Карты/Файлы практикума|файлов практикума]], в поставке – один учебный файл:

```bash
mkdir -p ~/sbomtool-lab && cd ~/sbomtool-lab
mkdir src drop drop3
cp ~/sca-lab/syft/package-lock.json src/
echo 'учебный файл' > drop/app.txt
cp drop/app.txt drop3/
```

Создайте перечень и проверьте каталог по нему. В `-b` указан каталог поставки, в `-bc` – где искать компоненты, дальше идут имя и версия продукта, поставщик и основа пространства имён:

```bash
sbom-tool generate -b ./drop -bc ./src -pn demo -pv 1.0.0 -ps Example -nsb https://example.com/demo
sbom-tool validate -b ./drop -o ./result.json -mi SPDX:2.2
```

Затем допишите в файл поставки одну строку и повторите проверку. Документ SPDX 3.0 создайте во втором каталоге: в `drop` перечень уже есть, и повторный `generate` остановится с ошибкой.

```bash
echo 'ещё строка' >> drop/app.txt
sbom-tool validate -b ./drop -o ./result-changed.json -mi SPDX:2.2; echo "код $?"
sbom-tool generate -b ./drop3 -bc ./src -pn demo -pv 1.0.0 -ps Example -nsb https://example.com/demo -mi SPDX:3.0
```

Проверьте оба документа в целевом импортёре.

## Что должно получиться

После `generate` документ лежит в `drop/_manifest/spdx_2.2/manifest.spdx.json`, в нём есть `pkg:npm/semver@7.3.7`. Документ SPDX 3.0 – в `drop3/_manifest/spdx_3.0`.

Команда `validate` сверяет хеши файлов поставки с документом. Для нетронутого каталога в `result.json` стоит `"Result":"Success"`. После правки в `result-changed.json` будет `"Result":"Failure"` и ошибка `InvalidHash` с путём `./app.txt`. Код завершения зависит от сборки: выпуск 4.1.5 вернул 3, пакет для .NET версии 4.1.13 вернул 0 при том же `Failure`. В конвейере проверяйте поле `Result`, а не только код.

## Границы вывода

Если каталог поставки верен, а рабочая область анализа содержит посторонние проекты, отчёт может оказаться шире выпуска. Сверьте перечень файлов и происхождение нескольких зависимостей. Не выводите поддержку профиля заказчика только из номера основной версии SPDX.

## Связанные темы

- [[01 Курс/М05 Инструменты генерации SBOM/00 Карта модуля|М05. Инструменты генерации SBOM]]
- [[01 Курс/М03 Форматы SBOM CycloneDX, SPDX, SWID/00 Карта модуля|М03. Форматы SBOM: CycloneDX, SPDX, SWID]]
- [[03 Практикум/П03. Генерация SBOM через Syft]]
- [[03 Практикум/П34. SBOM quality gate]]
- [[04 Инструменты/SPDX]]
- [[04 Инструменты/Package URL]]
- [[04 Инструменты/protobom]]

## Источники

- <https://github.com/microsoft/sbom-tool>
