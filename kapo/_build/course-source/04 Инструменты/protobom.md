---
title: "protobom"
type: tool
tool: "protobom"
category: format
offline: not-applicable
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# protobom

## Промежуточная модель SBOM

protobom задаёт представление данных SBOM с помощью Protocol Buffers. Библиотека позволяет читать и записывать документы CycloneDX и SPDX. Поддерживаемые версии для чтения и записи перечислены в таблице проекта.

## Установка

На 26 декабря 2026 года последний выпуск – 0.7.0 от 29 октября, лицензия Apache-2.0. Это библиотека для Go, отдельной программы в ней нет. Нужен установленный Go. Библиотеку подключают к модулю, поэтому сначала создайте его в пустом каталоге:

```bash
go version
mkdir -p ~/protobom-lab && cd ~/protobom-lab
go mod init example.org/sbom-lab
go get github.com/protobom/protobom@v0.7.0
```

Вне модуля `go get` отвечает `go.mod file not found` и ничего не ставит. Готовый пример преобразования – проект `sbom-convert` той же группы. Преобразование локальных файлов сети не требует, загрузка модуля Go – требует.

## Учебная проверка

В том же каталоге сохраните учебный документ как `bom.json`. В нём две версии одной выдуманной библиотеки, лицензия с выбором условий и цепочка зависимостей:

```json
{
  "bomFormat": "CycloneDX",
  "specVersion": "1.5",
  "serialNumber": "urn:uuid:33333333-3333-4333-8333-333333333333",
  "version": 1,
  "metadata": {
    "component": {"type": "application", "name": "demo", "version": "1.0.0", "bom-ref": "app"}
  },
  "components": [
    {"type": "library", "name": "libdemo", "version": "1.0.0", "purl": "pkg:generic/libdemo@1.0.0", "bom-ref": "lib-1",
     "licenses": [{"expression": "MIT OR Apache-2.0"}]},
    {"type": "library", "name": "libdemo", "version": "2.0.0", "purl": "pkg:generic/libdemo@2.0.0", "bom-ref": "lib-2"}
  ],
  "dependencies": [
    {"ref": "app", "dependsOn": ["lib-1"]},
    {"ref": "lib-1", "dependsOn": ["lib-2"]}
  ]
}
```

Программу сохраните как `main.go`. Она переводит документ в SPDX 2.3 и обратно в CycloneDX 1.5:

```go
package main

import (
	"log"

	"github.com/protobom/protobom/pkg/formats"
	"github.com/protobom/protobom/pkg/reader"
	"github.com/protobom/protobom/pkg/writer"
)

func convert(from, to string, format formats.Format) {
	doc, err := reader.New().ParseFile(from)
	if err != nil {
		log.Fatal(err)
	}
	if err := writer.New(writer.WithFormat(format)).WriteFile(doc, to); err != nil {
		log.Fatal(err)
	}
}

func main() {
	convert("bom.json", "bom.spdx.json", formats.SPDX23JSON)
	convert("bom.spdx.json", "back.cdx.json", formats.CDX15JSON)
}
```

```bash
go mod tidy
go run .
```

Сравните `bom.json` и `back.cdx.json`: связи, идентификаторы и лицензионное выражение.

## Что должно получиться

Появятся `bom.spdx.json` и `back.cdx.json`. На этом входе обе версии `libdemo`, их PURL, выражение `MIT OR Apache-2.0` и цепочка `app`, `lib-1`, `lib-2` сохраняются. Меняется `serialNumber`, добавляются `timestamp` со значением 1970 года и сведения об инструменте. Составьте такой же список для своего документа. Чем больше в нём заполнено полей, тем внимательнее ищите потери.

## Границы вывода

Для каждого поля отметьте, сохранено ли оно, изменилось ли представление или потеряно значение. Передача через общую модель не гарантирует сохранения всех расширений формата. Подпись оригинала относится к исходному документу.

## Связанные темы

- [[01 Курс/М03 Форматы SBOM CycloneDX, SPDX, SWID/00 Карта модуля|М03. Форматы SBOM: CycloneDX, SPDX, SWID]]
- [[01 Курс/М05 Инструменты генерации SBOM/00 Карта модуля|М05. Инструменты генерации SBOM]]
- [[03 Практикум/П02. Чтение CycloneDX JSON руками]]
- [[04 Инструменты/CycloneDX]]
- [[04 Инструменты/SPDX]]
- [[04 Инструменты/bomctl]]

## Источники

- <https://github.com/protobom/protobom>
- <https://github.com/protobom/sbom-convert>
