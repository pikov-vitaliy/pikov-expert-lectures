---
title: "sbom-updater"
type: tool
tool: "sbom-updater"
category: sbom-management
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# sbom-updater

## Перенос метаданных между перечнями

`sbom-updater.py` разработан в ИСП РАН и входит в один набор с [[04 Инструменты/sbom-checker|sbom-checker]]. Здесь используется открытая копия набора в репозитории Deckhouse, которая синхронизируется с исходным проектом. Скрипт обрабатывает CycloneDX JSON. Параметр `--update` позволяет перенести доступные метаданные из прежнего перечня. Входной и выходной файлы указываются позиционно.

## Установка

Нужны Git и Python 3.8 или новее. Если вы уже ставили [[04 Инструменты/sbom-checker|sbom-checker]], программа лежит в том же каталоге.

```bash
mkdir -p ~/ppk-lab && cd ~/ppk-lab
git clone https://github.com/deckhouse/3p-ispras-sbom-toolkit
cd 3p-ispras-sbom-toolkit
python3 -m venv venv && . venv/bin/activate
pip install -r requirements.txt
python sbom-updater.py --help
git rev-parse --short HEAD
```

Отдельной команды для версии нет. Последняя команда показывает ревизию набора, запишите её рядом с результатом.
В Windows окружение включают командой `venv\Scripts\activate`. Работу без сети проверьте на своей версии.

## Учебная проверка

Прежний перечень с заполненными полями возьмите из карточки Методики, раздел [[05 Нормативка/Методика ФСТЭК России 2026 и состав ППК#Пример минимальной записи|Пример минимальной записи]]. Сохраните его в каталоге программы как `previous.json`. Рядом создайте `current.json`, перечень новой сборки: та же zlib 1.3.1 и новая библиотека cJSON 1.7.18.

```json
{
  "bomFormat": "CycloneDX",
  "specVersion": "1.7",
  "version": 1,
  "metadata": {
    "timestamp": "2026-12-26T09:00:00Z",
    "component": { "type": "application", "name": "Учебный продукт", "version": "1.1.0" }
  },
  "components": [
    { "type": "library", "name": "zlib", "version": "1.3.1", "purl": "pkg:generic/zlib@1.3.1" },
    { "type": "library", "name": "cJSON", "version": "1.7.18", "purl": "pkg:generic/cJSON@1.7.18" }
  ]
}
```

```bash
python sbom-updater.py --update previous.json current.json candidate.json
```

Проверьте, какие сведения перенесены автоматически. Затем в `current.json` замените версию zlib на 1.3.2 в обоих полях, запишите результат в `candidate-132.json` и сравните.

## Что должно получиться

В `candidate.json` те же два компонента, что в `current.json`. У zlib появились свойства `GOST:` и внешняя ссылка из прежнего перечня, у продукта – изготовитель. У cJSON заполненных сведений нет, их вносят вручную. Входные файлы не изменились.

В `candidate-132.json` свойств нет и у zlib. Программа сопоставляет компоненты по точной паре «имя и версия», поэтому после обновления библиотеки сведения придётся подтвердить заново. Поле `version` документа в новом файле увеличено, `timestamp` обновлён.

## Границы вывода

По инструкции `--props` может поставить `yes` в отсутствующие поля `GOST:attack_surface` и `GOST:security_function`. Параметры `--ref` и `--fix-all` могут оставить заглушки. До приёмки проверьте каждое значение по архитектуре продукта и данным о происхождении. Сам факт работы скрипта не подтверждает участие компонента в функциях безопасности.

## Связанные темы

- [[01 Курс/М05 Инструменты генерации SBOM/00 Карта модуля|М05. Инструменты генерации SBOM]]
- [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]]
- [[03 Практикум/П34. SBOM quality gate]]
- [[03 Практикум/П24. PURL нормализация и private qualifiers]]
- [[04 Инструменты/sbom-checker]]
- [[04 Инструменты/Package URL]]
- [[04 Инструменты/CPE]]

## Источники

- <https://github.com/deckhouse/3p-ispras-sbom-toolkit>
- <https://gitlab.community.ispras.ru/sdl-tools/sbom-checker>
