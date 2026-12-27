truth = {("libssl3", "3.0.11"), ("zlib1g", "1.2.13"), ("semver", "7.3.7"),
         ("lodash", "4.17.19"), ("course-kit", "2.0")}
tools = {
    "Средство 1": {("libssl3", "3.0.11"), ("zlib1g", "1.2.13"),
                   ("semver", "7.3.7"), ("demo-app", "1.0.0")},
    "Средство 2": {("libssl3", "3.0.11"), ("zlib1g", "1.2.13"),
                   ("semver", "7.3.7"), ("lodash", "4.17.21"), ("course-kit", "2.0")},
}

def names(rows):
    return {name for name, _ in rows}

def report(title, key, expected, found):
    if not expected or not found:
        raise SystemExit("Пустой перечень: считать долю не от чего")
    good = expected & found
    print(f"{title}, {key}: верно {len(good)}, лишнее {len(found - expected)}, "
          f"пропущено {len(expected - found)}, точность {len(good)}/{len(found)}, "
          f"полнота {len(good)}/{len(expected)}")

for title, found in tools.items():
    report(title, "имя", names(truth), names(found))
    report(title, "имя и версия", truth, found)
