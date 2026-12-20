#!/bin/bash
# Загрузка записи лекции EP01 на хостинг: ep01-*.m4a -> ~/56939-lections.pikov.expert/www/media/ep01/
# Записи не хранятся в git и не входят в выпуск: выкладка сайта (_PROJECT/deploy-hosting.ps1) папку www/media
# не стирает (rsync --exclude=/media/) и не кладёт в резервную копию (tar --exclude=www/media).
# Какие файлы нужны, берётся из audio-timing.json рядом (его же читает build-content.py).
# Запуск из Git Bash:  bash 56939-lections/EP01/upload-audio.sh <папка с файлами ep01-*.m4a>
# Повторный запуск сверяет файлы по SHA-256: загружает новые и изменившиеся, у остальных выставляет права.
# Коды выхода: 0 – всё на месте, 1 – нет файла или папки, 2 – неверный вызов, 3 – сбой загрузки или проверки.
set -euo pipefail
SRC="${1:?папка с файлами ep01-*.m4a}"
[ -d "$SRC" ] || { echo "нет папки $SRC"; exit 1; }
HOST="${HOST:-pikov-hosting}"
DST="56939-lections.pikov.expert/www/media/ep01"
TIMING="$(cd "$(dirname "$0")" && pwd)/audio-timing.json"
[ -f "$TIMING" ] || { echo "нет $TIMING"; exit 1; }
NAME_RE='^ep01-(full|slide-[0-9]{2})-([0-9a-f]{12})\.m4a$'   # только такие имена уходят в удалённые команды
mapfile -t NAMES < <(grep -o '"src": *"\.\./media/ep01/[^"]*"' "$TIMING" | sed 's#.*/##; s#"$##')
[ "${#NAMES[@]}" -eq 30 ] || { echo "в $TIMING ожидалось 30 записей (29 слайдов и целая), найдено ${#NAMES[@]}"; exit 2; }
# Ровно одна целая запись и по одной на слайды 01–29, без повторов.
KINDS="$(printf '%s\n' "${NAMES[@]}" | sed -E 's/^ep01-(full|slide-[0-9]{2})-.*/\1/' | sort | tr '\n' ' ')"
WANT="full $(for i in $(seq -w 1 29); do printf 'slide-%s ' "$i"; done)"
[ "$KINDS" = "$WANT" ] || { echo "в $TIMING не полный набор записей: $KINDS"; exit 2; }
for n in "${NAMES[@]}"; do [[ "$n" =~ $NAME_RE ]] || { echo "недопустимое имя $n"; exit 2; }; done
declare -A SUM   # хеш, сверенный с именем: им же проверяется файл на хостинге
for n in "${NAMES[@]}"; do
  [[ "$n" =~ $NAME_RE ]]
  f="$SRC/$n"; [ -f "$f" ] || { echo "нет файла $f"; exit 1; }
  sum="$(sha256sum < "$f" | awk '{print $1}')"   # из stdin: с путём вида C:\… sha256sum ставит перед хешем «\»
  [ "${sum:0:12}" = "${BASH_REMATCH[2]}" ] || { echo "$n: содержимое не совпадает с хешем в имени"; exit 3; }
  SUM["$n"]="$sum"
done
ssh -o BatchMode=yes "$HOST" "mkdir -p ~/$DST && chmod 755 ~/56939-lections.pikov.expert/www/media ~/$DST"
declare -A REMOTE
# Список хешей на хостинге: сбой SSH или sha256sum – остановка, а не «пустой каталог».
LIST="$(ssh -o BatchMode=yes "$HOST" "cd ~/$DST && shopt -s nullglob && for f in *.m4a; do sha256sum \"\$f\" || exit 3; done")" \
  || { echo "не удалось прочитать хеши файлов на хостинге"; exit 3; }
while read -r sum name; do name="${name#\*}"; [ -n "$name" ] && REMOTE["$name"]="$sum"; done <<< "$LIST"   # «*имя» – двоичный режим sha256sum
for n in "${NAMES[@]}"; do
  f="$SRC/$n"; sum="${SUM[$n]}"
  if [ "${REMOTE[$n]:-}" = "$sum" ]; then
    ssh -o BatchMode=yes "$HOST" "chmod 644 ~/$DST/$n"; echo "есть   $n"; continue
  fi
  echo "грузим $n ($(( $(stat -c %s "$f") / 1024 )) КБ)"
  scp -q "$f" "$HOST:$DST/$n.part"
  ssh -o BatchMode=yes "$HOST" "cd ~/$DST && [ \"\$(sha256sum $n.part | cut -d' ' -f1)\" = $sum ] && chmod 644 $n.part && mv -f $n.part $n" \
    || { echo "ошибка проверки $n"; exit 3; }
done
ssh -o BatchMode=yes "$HOST" "du -sh ~/$DST; quota -s 2>/dev/null | tail -1"
echo UPLOAD-AUDIO-DONE
