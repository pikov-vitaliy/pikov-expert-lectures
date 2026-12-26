---
title: "CycloneDX"
type: tool
tool: "CycloneDX"
category: format
offline: not-applicable
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# CycloneDX

## Как прочитать граф CycloneDX

Вторая редакция ECMA-424 от декабря 2025 года описывает CycloneDX 1.7. В JSON перечень компонентов находится в `components`, корневой компонент может быть задан в `metadata.component`. Элементы `dependencies` ссылаются на узлы через `ref` и `dependsOn`.

## Учебная проверка

Возьмите `lab/bom.json` и проверку графа `lab/check.py` из [[00 Карты/Файлы практикума|файлов практикума]]. Порядок запуска – в [[03 Практикум/Лаборатория проверки состава|лаборатории]].

```bash
mkdir -p ~/graph-lab && cd ~/graph-lab
cp ~/sca-lab/lab/bom.json ~/sca-lab/lab/check.py .
jq '.metadata.component["bom-ref"], .dependencies' bom.json
python3 check.py; echo "код $?"
cp bom.json good.json
jq '(.dependencies[] | select(.ref=="app") | .dependsOn[0]) = "no-such-ref"' good.json > bom.json
python3 check.py; echo "код $?"
```

Проверьте, что у всех узлов уникальные `bom-ref`, все ссылки разрешаются и каждая библиотека достижима из корня.

> [!success]- Разбор
> Для исходного файла проверка отвечает `OK`, код 0. После правки ссылка ведёт на узел, которого нет: сообщение «ссылка на неизвестный компонент», код 1. Схема CycloneDX такую ошибку не замечает, поэтому граф проверяют отдельно.

## Границы вывода

Пропущенные сведения о зависимостях отличаются от явного пустого списка. Зафиксируйте, для каких узлов состав неизвестен. Сверяйте версию и сериализацию с профилем приёмки. Наличие схемы у издателя стандарта не гарантирует импорт этой версии конкретной системой.

## Связанные темы

- [[01 Курс/М03 Форматы SBOM CycloneDX, SPDX, SWID/00 Карта модуля|М03. Форматы SBOM: CycloneDX, SPDX, SWID]]
- [[01 Курс/М02 SBOM и ППК как машинный источник фактов/00 Карта модуля|М02. SBOM и ППК как машинный источник фактов]]
- [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]]
- [[02 Справочник/VEX в процессе РБПО - откуда берется и как выпускать|VEX в процессе РБПО]]
- [[П02. Чтение CycloneDX JSON руками]]
- [[П09. VDR и VEX различие факта и решения]]
- [[П34. SBOM quality gate]]
- [[04 Инструменты/SPDX]]
- [[04 Инструменты/SWID]]
- [[04 Инструменты/Package URL]]
- [[04 Инструменты/CPE]]
- [[04 Инструменты/OpenVEX]]
- [[04 Инструменты/cdxgen]]

## Источники

- <https://cyclonedx.org/docs/1.7/json/>
- <https://ecma-international.org/publications-and-standards/standards/ecma-424/>
