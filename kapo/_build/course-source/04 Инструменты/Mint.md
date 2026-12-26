---
title: "Mint"
type: tool
tool: "Mint"
category: container
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# Mint

## Что изменилось после уменьшения образа

Mint (раньше DockerSlim, затем SlimToolkit) уменьшает контейнерные образы. При анализе поведения можно задавать дополнительные обращения к приложению. Изменение состава файлов влияет и на данные, доступные сканеру.

## Установка

Последний выпуск на 26 декабря 2026 года – 1.41.8 от 12 декабря 2025 года, лицензия Apache-2.0. Нужен Docker.

```bash
brew install mintoolkit     # macOS и Linux
mint --version
```

В разделе выпусков есть архивы для macOS и Linux. Анализ идёт на локальном образе, работу без сети проверьте на своей версии.

## Учебная проверка

Подготовьте сервис с двумя функциями. Страница `/` отвечает строкой, страница `/about` читает отдельный файл `about.txt`:

```bash
mkdir -p ~/mint-lab/app && cd ~/mint-lab
echo 'Справка о сервисе' > app/about.txt
cat > app/server.py <<'PY'
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/":
            body = b"ok\n"
        elif self.path == "/about":
            body = Path("/app/about.txt").read_bytes()
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.end_headers()
        self.wfile.write(body)

HTTPServer(("", 8000), Handler).serve_forever()
PY
cat > Dockerfile <<'DOCKER'
FROM python:3.12-slim
COPY app /app
EXPOSE 8000
CMD ["python", "/app/server.py"]
DOCKER
docker build -t mint-lab:1 .
```

Уменьшите образ дважды. В первый раз Mint обращается только к `/`, во второй – к обеим страницам:

```bash
mint slim --target mint-lab:1 --tag mint-lab:one --http-probe-cmd / --http-probe-crawl=false
mint slim --target mint-lab:1 --tag mint-lab:two --http-probe-cmd / --http-probe-cmd /about --http-probe-crawl=false
docker image ls mint-lab
```

Каждый из трёх образов запустите и запросите обе страницы. Для других образов замените тег и имя файла со списком:

```bash
docker run -d --name mint-check -p 127.0.0.1:8000:8000 mint-lab:one
curl http://127.0.0.1:8000/
curl http://127.0.0.1:8000/about
docker logs mint-check
docker export mint-check | tar -t > files-one.txt
docker rm -f mint-check
```

Сохраните дайджесты образов, перечни файлов и SBOM исходного и уменьшенного образов, построенные одной версией сканера.

## Что должно получиться

Исходный образ отвечает на оба запроса. В `mint-lab:one` страница `/` работает, а запрос `/about` обрывается: в проверочном опыте программа упала. В `mint-lab:two` работают обе. Размер в том же опыте уменьшился со 178 до 34 МБ, Syft вместо 103 пакетов нашёл 2.

Причину сбоя сначала считайте гипотезой. Проверьте, есть ли нужный файл в образе, что записано в журнале контейнера, не изменились ли права. Здесь нет `about.txt`, а в журнале последней стоит другая ошибка, `No module named 'traceback'`: удалён и модуль Python, который печатает сообщение о сбое.

Уменьшение числа пакетов тоже разберите. Часть файлов удалена, у части осталось содержимое, но пропала база пакетного менеджера, по которой их узнавал сканер. На другом образе число распознанных пакетов может и не измениться. Опыт выполнен на Mint 1.41.8.

## Границы вывода

Если компонент пропал из отчёта, установите, удалены ли его файлы или только метаданные, по которым его находил сканер. Динамические проверки выполняйте в изолированной среде на доверенном приложении. Снижение числа находок без такой сверки трудно интерпретировать.

## Связанные темы

- [[01 Курс/М16 SBOM for AI и честный SBOM контейнерных образов/00 Карта модуля|М16. Состав образа и происхождение модели]]
- [[01 Курс/М05 Инструменты генерации SBOM/00 Карта модуля|М05. Инструменты генерации SBOM]]
- [[П38. Честный SBOM контейнерного образа]]
- [[П37. Контейнерный образ слои секреты и удаленные файлы]]
- [[04 Инструменты/Docker BuildKit]]
- [[04 Инструменты/Trivy]]
- [[04 Инструменты/Syft]]

## Источники

- <https://github.com/mintoolkit/mint>
