---
title: "Tern"
type: tool
tool: "Tern"
category: sbom-gen
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# Tern

## Послойный анализ контейнера

Tern создаёт SBOM контейнерных образов. Руководство описывает сбор сведений о пакетах по слоям и запуск сценариев в окружении `chroot`. Среди представлений отчёта есть SPDX и CycloneDX.

Последний выпуск 2.12.1 вышел 14 июля 2023 года. Последняя правка основной ветки, от 8 декабря 2023 года, касается только README. Проект не переведён в архив, но новых выпусков с тех пор не было. Для нового процесса курс рекомендует Syft: режим `--scope all-layers` учитывает содержимое всех слоёв, включая файлы, удалённые на следующих шагах. Tern пригодится, чтобы изучить послойный разбор.

## Установка

Лицензия BSD-2-Clause. Программа рассчитана на Linux, ей нужны `skopeo`, `jq` и `attr`. Tern запускает сценарии внутри файловой системы образа, поэтому для опыта удобнее одноразовый контейнер. Войдите в него из каталога, где будет лежать архив образа:

```bash
mkdir -p ~/tern-lab && cd ~/tern-lab
docker run --rm -it -v "$PWD:/work" -w /work debian:bookworm-slim bash
```

Внутри контейнера:

```bash
apt-get update && apt-get install -y skopeo jq attr git python3-venv
python3 -m venv /opt/tern && . /opt/tern/bin/activate
pip install tern
tern --version
```

Для установки нужна сеть. Готовый архив образа Tern разбирает на месте.

## Учебная проверка

Подготовьте образ, где пакет ставят на одном шаге и удаляют на следующем. Эти команды выполните на своей машине, во втором окне терминала:

```bash
cd ~/tern-lab
cat > Dockerfile <<'DOCKER'
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends hello
RUN apt-get purge -y hello
DOCKER
docker build -t tern-lab:1 .
docker save tern-lab:1 -o image.tar
```

Затем в контейнере с Tern перепишите архив в прежнем формате Docker и постройте отчёт:

```bash
skopeo copy docker-archive:image.tar docker-archive:tern.tar:tern-lab:1
tern report -o output.txt -w tern.tar
grep -nE 'Layer [0-9]|hello|Packages' output.txt
```

Без переписывания архив из Docker с хранилищем containerd даёт отчёт, где во всех слоях `Packages found in Layer: None`.

Проследите пакет в истории слоёв. Сравните с итоговой файловой системой: `docker run --rm tern-lab:1 ls /usr/bin/hello`. То же покажет Syft: `syft tern-lab:1 --scope all-layers` находит пакет, запуск без параметра – нет.

## Что должно получиться

В отчёте пакеты сгруппированы по слоям. Пакет `hello` 2.10-3 указан во втором слое, для третьего пакеты не показаны. В итоговой файловой системе файла `/usr/bin/hello` нет, но слой с ним остался частью образа. Проверено на Tern 2.12.1.

## Границы вывода

Учёт пакета в истории сборки и его доступность приложению требуют отдельных свидетельств. Не запускайте сценарии из сторонних образов на рабочей машине. Для анализа подготовьте изолированную среду и проверьте совместимость инструмента с выбранным образом.

## Связанные темы

- [[01 Курс/М05 Инструменты генерации SBOM/00 Карта модуля|М05. Инструменты генерации SBOM]]
- [[01 Курс/М16 SBOM for AI и честный SBOM контейнерных образов/00 Карта модуля|М16. Состав образа и происхождение модели]]
- [[03 Практикум/П37. Контейнерный образ слои секреты и удаленные файлы]]
- [[03 Практикум/П38. Честный SBOM контейнерного образа]]
- [[04 Инструменты/Syft]]
- [[04 Инструменты/Docker BuildKit]]
- [[04 Инструменты/SPDX]]

## Источники

- <https://github.com/tern-tools/tern>
- <https://github.com/tern-tools/tern/releases>
- <https://github.com/anchore/syft>
