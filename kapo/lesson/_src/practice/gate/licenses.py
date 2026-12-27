import json
from pathlib import Path

bom = json.loads(Path("bom.json").read_text(encoding="utf-8-sig"))
allowed = ([{"license": {"id": "MIT"}}], [{"license": {"id": "ISC"}}])
parts = bom["components"]
if not isinstance(parts, list) or not parts:
    raise SystemExit("Нет компонентов для проверки")
blocked = [part["bom-ref"] for part in parts if part.get("licenses") not in allowed]
if blocked:
    raise SystemExit("Нужен разбор лицензий: " + ", ".join(blocked))
print("Условия учебного правила выполнены")
