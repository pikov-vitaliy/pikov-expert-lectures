---
title: "GHSA – номер бюллетеня GitHub"
type: "glossary"
aliases: ["GHSA", "GitHub Security Advisory"]
tags: [глоссарий, уязвимости, identifiers]
status: ready
updated: 2026-12-26
---

# GHSA – номер бюллетеня GitHub

## Термин

GitHub Security Advisory (GHSA) – бюллетень безопасности GitHub.

## Определение

В GitHub Advisory Database каждому бюллетеню присваивается уникальный GHSA ID вида `GHSA-xxxx-xxxx-xxxx`. Эта запись может содержать дополнительные идентификаторы, включая CVE ID.

Подробнее: [[04 Инструменты/GitHub Security Advisory|бюллетени GitHub на практике]].

## Проверьте себя

В отчёте есть GHSA-c2qf-rxjj-qqgw и CVE-2022-25883. Это две уязвимости?

> [!success]- Разбор
> Одна: бюллетень GHSA ссылается на этот CVE. При подсчёте объедините записи, а оба номера и ссылку на бюллетень сохраните.

## Связанные темы

[[02 Справочник/Глоссарий/CVE|CVE]] · [[02 Справочник/Глоссарий/OSV|OSV]] · [[02 Справочник/Глоссарий/BDU|БДУ ФСТЭК России]]

Где применяется: [[01 Курс/М04 Идентификаторы компонентов и уязвимостей/00 Карта модуля|М04. Идентификаторы компонентов и уязвимостей]] · [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]] · [[03 Практикум/П07. OSV-Scanner и lockfiles|П07. OSV-Scanner и lockfiles]].

## Источник

- [GitHub Advisory Database, GHSA IDs](https://docs.github.com/en/code-security/concepts/vulnerability-reporting-and-management/github-advisory-database)
