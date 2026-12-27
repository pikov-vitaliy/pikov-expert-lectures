#!/usr/bin/env bash
# Запуск стенда SSRF в Linux: те же проверки, что в start.ps1.
# Нужны только docker и curl. Запуск: bash start.sh
# Другой порт вместо 8080: bash start.sh --port 8090
set -euo pipefail

here=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
compose_file=$here/docker-compose.yml
stop_script=$here/stop.sh
project_name=appsec-day2-ssrf
lab_port=8080

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

# Вывод docker об ошибке попадает на экран как есть.
run_docker() {
  docker "$@" || fail "Docker command failed: docker $*"
}

# Стенд уже запускался, поэтому при ошибке его нужно убрать. Копию, которая была до запуска, – только остановить.
fail_after_start() {
  printf '%s\n' "$1" >&2
  if [ -n "$left" ]; then
    docker compose --project-name "$project_name" -f "$compose_file" stop || fail 'Stopping also failed'
    fail 'The earlier copy of the lab is stopped, not removed. To start afresh, remove it: bash stop.sh'
  fi
  bash "$stop_script" || fail 'Cleanup also failed'
  exit 1
}

# Адреса, на которых Docker открыл порты работающих контейнеров проекта.
published_addresses() {
  local ids id ports line
  ids=$(run_docker ps --filter "label=com.docker.compose.project=$project_name" --format '{{.ID}}') || exit 1
  for id in $ids; do
    ports=$(run_docker port "$id") || exit 1
    while IFS= read -r line; do
      if [ -n "$line" ]; then printf '%s\n' "${line##*-> }"; fi
    done <<< "$ports"
  done
}

# До команды up ничего не меняется и не останавливается: при ошибке сценарий просто выходит.
if [ "$#" -gt 0 ]; then
  if [ "$#" -ne 2 ] || [ "$1" != --port ]; then fail 'Usage: bash start.sh [--port 1024-65535]'; fi
  if ! [[ $2 =~ ^[1-9][0-9]{3,4}$ ]] || [ "$2" -lt 1024 ] || [ "$2" -gt 65535 ]; then
    fail "Port must be a number from 1024 to 65535; found '$2'"
  fi
  lab_port=$2
fi
lab_url=http://127.0.0.1:$lab_port/

for program in docker curl; do
  command -v "$program" > /dev/null || fail "Required program is not installed: $program"
done

server_version=$(run_docker version --format '{{.Server.Version}}') || exit 1
if ! [[ $server_version =~ ^([0-9]+)\. ]] || [ "${BASH_REMATCH[1]}" -lt 28 ]; then
  fail "Docker Engine 28.0.0 or newer is required; found '$server_version'"
fi
run_docker compose version > /dev/null

bash "$stop_script" --validate-only || exit 1

running=$(run_docker ps --filter "label=com.docker.compose.project=$project_name" --format '{{.ID}}') || exit 1
if [ -n "$running" ]; then
  addresses=$(published_addresses) || exit 1
  fail "The lab is already running (${addresses:-no published port}); use it or stop it first: bash stop.sh"
fi

# Остановленный стенд хранит результаты прошлой работы: при ошибке запуска он только останавливается.
left=$(run_docker ps --all --filter "label=com.docker.compose.project=$project_name" --format '{{.ID}}') || exit 1

# Код 7 у curl означает, что соединение не принято: порт свободен.
probe=0
curl -q --silent --output /dev/null --noproxy '*' --connect-timeout 3 --max-time 5 "$lab_url" || probe=$?
if [ "$probe" -ne 7 ]; then
  fail "Local port $lab_port is occupied; choose another port: bash start.sh --port 8090"
fi

export SSRF_LAB_PORT=$lab_port
run_docker compose --project-name "$project_name" -f "$compose_file" config --quiet

docker compose --project-name "$project_name" -f "$compose_file" up --build --detach \
  || fail_after_start 'Docker command failed: docker compose up'

addresses=$(published_addresses) || fail_after_start 'Published ports could not be read'
if [ "$addresses" != "127.0.0.1:$lab_port" ]; then
  fail_after_start "The lab must be published on 127.0.0.1:$lab_port only; found: ${addresses:-nothing}"
fi

ready=no
for _ in {1..30}; do
  if status=$(curl -q --silent --output /dev/null --noproxy '*' --max-time 3 --write-out '%{http_code}' "$lab_url") \
    && [ "$status" = 200 ]; then
    ready=yes
    break
  fi
  sleep 0.5
done
if [ "$ready" != yes ]; then
  fail_after_start 'SSRF fixture did not become HTTP-ready within the bounded wait'
fi
printf 'LAB READY %s\n' "$lab_url"
