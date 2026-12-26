---
title: "Как сравнивать версии Debian и RPM"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, version, semver, epoch, matching]
status: ready
updated: 2026-12-26
---

# Как сравнивать версии Debian и RPM

Сохраняйте исходную строку версии. В Debian её части описывает схема `[epoch:]upstream_version[-debian_revision]`. В RPM используют `[epoch:]version[-release]` и собственные правила упорядочения. Удаление ревизии до проверки может скрыть различие между пакетами с разными исправлениями.

## Воспроизводимый пример Debian

```bash
dpkg --compare-versions '3.0.11-1~deb12u2' gt '3.0.11' && echo greater
dpkg --compare-versions '3.0.11-1~deb12u2' lt '3.0.11-1' && echo less
dpkg --compare-versions '1:1.0-1' gt '2.0-1' && echo epoch
```

Ожидаются строки `greater`, `less`, `epoch`. В первом случае сравниваются одинаковые версии исходного проекта, при этом ревизия `1~deb12u2` больше отсутствующей ревизии. Во втором случае после общей части `1` тильда сортируется раньше конца строки. В третьем случае старшая эпоха определяет результат до сравнения основной версии.

## От версии к уязвимости

Для пакета дистрибутива используйте его бюллетень и правила сравнения. Если отдельно проверяете исходный проект, запишите, откуда взята его версия и какие исправления перенесены в пакет.

Для BSI TR-03183-2 v2.1.0, п. 5.2.2, существующий идентификатор версии компонента сохраняют. Преобразованное значение для поиска храните отдельно с указанием правила.

## Связанные материалы

- [[01 Курс/М04 Идентификаторы компонентов и уязвимостей/00 Карта модуля|М04. Идентификаторы компонентов и уязвимостей]] · [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П24. PURL нормализация и private qualifiers|П24. Какие поля PURL нельзя потерять при нормализации]] · [[03 Практикум/П25. CPE alias worklist|П25. Как проверить соответствие компонента записи CPE]]
- [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/CISA Minimum Elements for SBOM|CISA Minimum Elements for SBOM]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/dpkg apt metadata|Как проверить пакет Debian и его лицензионные сведения]] · [[06 C C++ legacy/CPE alias для libssl3|Как связать libssl.so.3 с пакетом и записью об уязвимости]] · [[06 C C++ legacy/detection accuracy|Как измерить точность и полноту инвентаризации]]

## Источники

- [Debian, deb-version(7)](https://manpages.debian.org/bookworm/dpkg-dev/deb-version.7.en.html)
- [Debian, dpkg(1), compare-versions](https://manpages.debian.org/bookworm/dpkg/dpkg.1.en.html)
- [RPM, формат версий](https://rpm.org/docs/latest/man/rpm-version.7)
- [Debian, FAQ по безопасности](https://www.debian.org/security/faq)
- [BSI TR-03183-2 v2.1.0](https://www.bsi.bund.de/SharedDocs/Downloads/EN/BSI/Publications/TechGuidelines/TR03183/BSI-TR-03183-2_v2_1_0.pdf?__blob=publicationFile&v=6)
