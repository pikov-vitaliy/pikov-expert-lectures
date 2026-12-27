#!/usr/bin/env bash
# Остановка стенда Juice Shop в Linux: те же проверки, что в stop.ps1.
# Удаляются только объекты с метками этого комплекта.
# Запуск: bash stop.sh
# Только проверка меток, без удаления: bash stop.sh --validate-only
set -euo pipefail

here=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
compose_file=$here/compose.yaml
project_name=appsec-day1-juice-shop
owner_key=expert.pikov.lab
owner_value=appsec-day1-juice-shop
config_key=expert.pikov.config
config_value=appsec-day1-juice-shop-v1

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

# Вывод docker об ошибке попадает на экран как есть.
run_docker() {
  docker "$@" || fail "Docker command failed: docker $*"
}

list_objects() {
  local filter="label=com.docker.compose.project=$project_name"
  case $1 in
    container) run_docker ps --all --filter "$filter" --format '{{.ID}}' ;;
    network) run_docker network ls --filter "$filter" --format '{{.ID}}' ;;
    volume) run_docker volume ls --filter "$filter" --format '{{.Name}}' ;;
  esac
}

assert_owned_project_objects() {
  local kind ids id labels_path labels
  for kind in container network volume; do
    ids=$(list_objects "$kind") || exit 1
    labels_path=.Labels
    if [ "$kind" = container ]; then labels_path=.Config.Labels; fi
    for id in $ids; do
      labels=$(run_docker "$kind" inspect --format \
        "{{index $labels_path \"$owner_key\"}} {{index $labels_path \"$config_key\"}}" "$id") || exit 1
      if [ "$labels" != "$owner_value $config_value" ]; then
        fail "Foreign $kind object '$id' uses Compose project '$project_name'; cleanup stopped"
      fi
    done
  done
}

validate_only=no
if [ "$#" -gt 0 ]; then
  if [ "$#" -ne 1 ] || [ "$1" != --validate-only ]; then fail "Unexpected argument: $1"; fi
  validate_only=yes
fi
command -v docker > /dev/null || fail 'Required program is not installed: docker'

assert_owned_project_objects
if [ "$validate_only" = yes ]; then
  echo 'OWNERSHIP OK'
  exit 0
fi

run_docker compose --project-name "$project_name" -f "$compose_file" down --volumes --remove-orphans
assert_owned_project_objects

remaining=''
for kind in container network volume; do
  ids=$(list_objects "$kind") || exit 1
  if [ -n "$ids" ]; then remaining="$remaining $ids"; fi
done
if [ -n "$remaining" ]; then
  fail "Cleanup incomplete for '$project_name':$remaining"
fi
echo 'CLEANUP OK'
