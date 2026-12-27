---
title: "Как читать граф Conan 2"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, conan, сборка]
status: ready
updated: 2026-12-26
---

# Как читать граф Conan 2

Пакет Conan описывается несколькими полями. Имя и версия относятся к рецепту, ревизия рецепта фиксирует его вариант, `package_id` отражает правила совместимости конфигурации, а ревизия двоичного пакета различает его конкретные реализации.

## Получение графа

Выполняйте команды только для доверенного проекта с заданными профилями и согласованными источниками. Здесь используются уже настроенные профили по умолчанию. Если выпуск собирали с другими профилями, повторите их для обеих команд.

```bash
conan lock create . --lockfile-out=release.lock
conan graph info . --lockfile=release.lock --format=json > graph.json
```

Проверьте поля `ref`, `package_id`, `prev`, `context`, `settings` и `options`. Отсутствующие значения не восстанавливайте по названию пакета. В обычном файле блокировки Conan 2 сохраняются версии и ревизии рецептов. Чтобы установить, какой двоичный пакет использовался, нужны дополнительные сведения.

## Почему граф расходится с поставкой

Рецепт может изменить расчёт `package_id`. Поэтому проверьте фактический результат при переключении `shared`, даже если ожидаете разные идентификаторы.

Разделите зависимости для инструментов сборки и целевого продукта. Метка `host` сама по себе не доказывает включение в итоговый файл. И наоборот, код, созданный инструментом из контекста `build`, может оказаться в продукте. Сверьте граф с журналом, картой и содержимым поставки.

## Связанные материалы

- Установка и короткая проверка: [[04 Инструменты/Conan|Conan]]
- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П21. Conan graph и package identity|П21. Как Conan различает сборки одного пакета]] · [[03 Практикум/П24. PURL нормализация и private qualifiers|П24. Какие поля PURL нельзя потерять при нормализации]]
- [[05 Нормативка/ГОСТ Р 56939-2024|ГОСТ Р 56939-2024]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/private Conan qualifiers|Как сопоставить пакет Conan с открытым проектом]] · [[06 C C++ legacy/vcpkg manifests|Что фиксируют манифест и версии vcpkg]] · [[06 C C++ legacy/version normalization|Как сравнивать версии Debian и RPM]] · [[06 C C++ legacy/PURL pkg generic fallback|Когда уместен pkg:generic]]

## Источники

- [Conan 2, graph info](https://docs.conan.io/2/reference/commands/graph/info.html)
- [Conan 2, package_id](https://docs.conan.io/2/reference/conanfile/methods/package_id.html)
- [Conan 2, lockfiles](https://docs.conan.io/2/tutorial/versioning/lockfiles.html)
- [Conan 2, lock create](https://docs.conan.io/2/reference/commands/lock/create.html)
- [Conan 2, требования рецепта](https://docs.conan.io/2/reference/conanfile/methods/requirements.html)
