import json
import sys
from pathlib import Path

from jsonschema import Draft7Validator
from referencing import Registry, Resource


def read(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as err:
        print("Не удалось прочитать", path, "-", err)
        raise SystemExit(2)


names = ("bom-1.6.schema.json", "spdx.schema.json", "jsf-0.82.schema.json")
docs = [read(name) for name in names]
registry = Registry().with_resources(
    (doc["$id"], Resource.from_contents(doc)) for doc in docs
)
bom = read(sys.argv[1])
errors = list(Draft7Validator(docs[0], registry=registry).iter_errors(bom))
for err in errors:
    print("/".join(map(str, err.path)) or "корень", "-", err.message[:200])
print("Ошибок схемы:", len(errors))
raise SystemExit(1 if errors else 0)
