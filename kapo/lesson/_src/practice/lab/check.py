import json
from pathlib import Path

def check(bom):
    if not isinstance(bom, dict) or (bom.get("bomFormat"), bom.get("specVersion")) != ("CycloneDX", "1.6"):
        return ["ожидается CycloneDX 1.6"]
    try:
        root = bom["metadata"]["component"]["bom-ref"]
        parts = bom["components"]
        edges = bom["dependencies"]
        if not isinstance(parts, list) or not parts or not isinstance(edges, list):
            return ["проверьте состав и связи"]
        refs = [root] + [item["bom-ref"] for item in parts]
        if not all(isinstance(s, str) and s.strip() for s in refs) or len(set(refs)) != len(refs):
            return ["пустой или повторный bom-ref"]
        issues = []
        for comp in parts:
            fields = ("name", "version", "purl")
            if not all(isinstance(comp.get(k), str) and comp[k].strip() for k in fields):
                issues.append("нет координат " + comp["bom-ref"])
            elif comp["purl"] != "pkg:npm/" + comp["name"] + "@" + comp["version"]:
                issues.append("проверьте PURL " + comp["bom-ref"])
        graph = {}
        for edge in edges:
            ref, children = edge["ref"], edge["dependsOn"]
            if ref in graph or ref not in refs or not isinstance(children, list):
                return ["ошибка строки графа"]
            if any(child not in refs for child in children):
                return ["ссылка на неизвестный компонент"]
            graph[ref] = children
        if set(graph) != set(refs):
            issues.append("не все зависимости описаны")
        if set(graph.get(root, [])) != set(refs[1:]):
            issues.append("проверьте прямые связи")
        return issues
    except (KeyError, TypeError):
        return ["неверная структура"]

if __name__ == "__main__":
    result = check(json.loads(Path("bom.json").read_text(encoding="utf-8-sig")))
    print(result or "OK")
    raise SystemExit(1 if result else 0)
