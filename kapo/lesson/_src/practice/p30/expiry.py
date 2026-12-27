from datetime import datetime, timezone


def utc(day):
    return datetime(2026, 1, day, tzinfo=timezone.utc)


def applies(item, build, rule, now):
    return (
        item["approved"] is True
        and item["build"] == build
        and item["rule"] == rule
        and item["start"] <= now < item["end"]
    )


record = dict(approved=True, build="demo-A", rule="policy-A",
              start=utc(2), end=utc(4))
cases = [
    (record, "demo-A", "policy-A", utc(1), False),
    (record, "demo-A", "policy-A", utc(2), True),
    (record, "demo-A", "policy-A", utc(3), True),
    (record, "demo-A", "policy-A", utc(4), False),
    (record, "demo-B", "policy-A", utc(3), False),
    (record, "demo-A", "policy-B", utc(3), False),
    (dict(record, approved=False), "demo-A", "policy-A", utc(3), False),
]
for index, case in enumerate(cases, 1):
    actual = applies(*case[:4])
    if actual != case[4]:
        raise SystemExit(f"Ошибка случая {index}")
    print(index, actual)
