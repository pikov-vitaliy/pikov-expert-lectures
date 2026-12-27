rm -f findings.json || exit 1
rc=0
python3 check.py || { echo 'СТОП: состав. Лицензии и уязвимости не проверялись'; exit 1; }
python3 licenses.py || rc=1
grype sbom:./bom.json --only-fixed --fail-on high -o json > findings.json; g=$?
case $g in
  0) echo 'Уязвимости: порог не превышен' ;;
  2) echo 'СТОП: порог уязвимостей'; rc=1 ;;
  *) echo "СБОЙ анализа, код $g. Уязвимости не проверены"; rm -f findings.json; rc=1 ;;
esac
[ "$rc" -eq 0 ] && echo 'Все обязательные проверки пройдены'
exit "$rc"
