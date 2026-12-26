---
title: "SBOMit"
type: tool
tool: "SBOMit"
category: signing
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# SBOMit

## SBOM по свидетельствам сборки

SBOMit описывает получение состава на основании аттестаций in-toto. Реализация `sbomit` (версия 0.3.0 от 6 ноября 2026 года) разбирает аттестации Witness и выводит SPDX 2.3, CycloneDX 1.4 или 1.5. По умолчанию выбран SPDX 2.3. Если получатель принимает только CycloneDX 1.6, понадобится преобразование с проверкой потерь. Для установления происхождения нужны исходные свидетельства и связь с проверяемой сборкой.

## Установка

Лицензия Apache-2.0. Нужен установленный Go.

```bash
go install github.com/sbomit/sbomit@latest
export PATH="$PATH:$(go env GOPATH)/bin"
sbomit --help
go version -m "$(command -v sbomit)" | grep sbomit
```

Последняя команда показывает номер версии, из которой собрана программа. Она читает готовый файл аттестации. Работу без сети проверьте на своей версии.

## Учебная проверка

Сначала нужна аттестация [[04 Инструменты/Witness|Witness]]. Установите под его наблюдением одну библиотеку Python в каталог проекта. Нужны Git, OpenSSL и Python.

```bash
mkdir -p ~/sbomit-lab/src && cd ~/sbomit-lab
openssl genpkey -algorithm ed25519 -out key.pem
python3 -m venv venv && . venv/bin/activate
cd src && git init
echo 'six==1.17.0' > requirements.txt
git add requirements.txt
git -c user.name=demo -c user.email=demo@localhost commit -m demo
witness run --step install --signer-file-key-path ../key.pem -o ../attestation.json -- \
  pip install --no-cache-dir --no-compile --ignore-installed --prefix ./app -r requirements.txt
cd ..
```

По сохранённой аттестации создайте перечень:

```bash
sbomit generate attestation.json --format cdx15 --output sbom.cdx.json
jq -r '.components[] | [.type, .name, .version, .purl] | @tsv' sbom.cdx.json
```

Отдельно перечислите файлы, для которых пакет установить не удалось. Затем удалите каталог `src/app`, замените `--prefix ./app` на `--target ./lib`, повторите установку с новой аттестацией и сравните перечни. Если каталог оставить, Witness запишет его как исходный материал, и пакет найдётся по старым файлам.

## Что должно получиться

В `sbom.cdx.json` есть библиотека `pkg:pypi/six@1.17.0`. Остальные записи имеют тип `file`: `requirements.txt`, сам модуль `six.py` и служебные файлы каталога `.git`. Раздела `dependencies` нет, README тоже предупреждает, что перечень плоский.

После установки с `--target ./lib` пакета в перечне нет, остались только файлы. Программа узнаёт пакеты Python по пути `site-packages`, а в `./lib` его нет. Содержимое при этом то же самое, поэтому пустой перечень пакетов не доказывает, что библиотек не было.

## Границы вывода

Если часть процесса не наблюдалась, укажите, как это повлияло на состав. Обращение сборщика к файлу ещё не означает, что он поставляется пользователю. Для независимой сверки используйте SBOM конечного артефакта.

## Связанные темы

- [[01 Курс/М08 Защита цепочки поставки и OSA/00 Карта модуля|М08. Защита цепочки поставки и OSA]]
- [[01 Курс/М05 Инструменты генерации SBOM/00 Карта модуля|М05. Инструменты генерации SBOM]]
- [[03 Практикум/П14. Подпись SBOM через Sigstore]]
- [[03 Практикум/П15. SLSA и in-toto provenance]]
- [[04 Инструменты/in-toto]]
- [[04 Инструменты/SLSA]]
- [[04 Инструменты/Sigstore Cosign]]

## Источники

- <https://github.com/SBOMit/specification/blob/main/specification.md>
- <https://github.com/SBOMit/sbomit>
