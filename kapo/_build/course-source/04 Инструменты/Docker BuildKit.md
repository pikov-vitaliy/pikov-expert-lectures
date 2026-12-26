---
title: "Docker BuildKit"
type: tool
tool: "Docker BuildKit"
category: sbom-gen
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# Docker BuildKit

## Какие стадии попали в SBOM контейнера

При включении SBOM в BuildKit по умолчанию сканируется финальная стадия образа. Параметры Dockerfile `BUILDKIT_SBOM_SCAN_STAGE` и `BUILDKIT_SBOM_SCAN_CONTEXT` позволяют расширить охват на другие стадии и контекст сборки.

## Установка

На 26 декабря 2026 года последний выпуск BuildKit – 0.35.2 от 10 декабря, лицензия Apache-2.0. BuildKit входит в Docker, для команд ниже нужен Buildx.

```bash
docker buildx version
```

Если при сборке Docker ответит, что аттестации не поддерживаются для драйвера `docker`, включите хранилище образов containerd или создайте сборщик с драйвером `docker-container`.

Сборщик загружает базовые образы и сканер из реестра. В закрытой среде их кладут в свой реестр заранее.

## Учебная проверка

Создайте отдельный каталог, в нём программу и многостадийный Dockerfile. Компилятор есть только на первой стадии:

```bash
mkdir -p ~/buildkit-lab && cd ~/buildkit-lab
cat > main.c <<'C'
#include <stdio.h>
int main(void) { puts("demo"); return 0; }
C
cat > Dockerfile <<'DOCKER'
# syntax=docker/dockerfile:1
ARG BUILDKIT_SBOM_SCAN_STAGE=false
FROM alpine:3.24.2 AS build
ARG BUILDKIT_SBOM_SCAN_STAGE
RUN apk add --no-cache gcc musl-dev
COPY main.c /src/main.c
RUN gcc -o /src/app /src/main.c

FROM alpine:3.24.2
COPY --from=build /src/app /usr/local/bin/app
CMD ["/usr/local/bin/app"]
DOCKER
```

Соберите дважды. Вторая команда включает описание стадии `build`, результат пишется в другой каталог:

```bash
docker buildx build --sbom=true --output type=local,dest=out1 .
docker buildx build --sbom=true --build-arg BUILDKIT_SBOM_SCAN_STAGE=true \
  --output type=local,dest=out2 .
ls out1 out2 | grep sbom
```

Найдите `gcc` и `musl` в каждом файле SBOM. Параметр `--build-arg` действует только потому, что переменная объявлена в Dockerfile строками `ARG`.

## Что должно получиться

В `out1` один документ SPDX, `sbom.spdx.json`: он описывает финальную стадию, пакет `musl` в нём есть, `gcc` нет. В `out2` появляется второй, `sbom-build.spdx.json`, и компилятор виден там. Описание финальной стадии при этом не меняется.

Своей программы `app` среди пакетов нет ни в одном документе: сканер видит пакеты Alpine, а для скопированного файла сведений о пакете нет. Команды проверены на BuildKit 0.35.2 и Buildx 0.39.0.

## Границы вывода

Сохраните привязку документа к платформе и дайджесту результата. Проверьте, что выбранный способ экспорта сохраняет аттестации. Отнесите компилятор к среде сборки, пока нет свидетельства его присутствия в поставляемом образе.

## Связанные темы

- [[01 Курс/М16 SBOM for AI и честный SBOM контейнерных образов/00 Карта модуля|М16. Состав образа и происхождение модели]]
- [[01 Курс/М08 Защита цепочки поставки и OSA/00 Карта модуля|М08. Защита цепочки поставки и OSA]]
- [[03 Практикум/П37. Контейнерный образ слои секреты и удаленные файлы]]
- [[03 Практикум/П38. Честный SBOM контейнерного образа]]
- [[04 Инструменты/Syft]]
- [[04 Инструменты/Tern]]
- [[04 Инструменты/SLSA]]

## Источники

- <https://docs.docker.com/build/metadata/attestations/sbom/>
