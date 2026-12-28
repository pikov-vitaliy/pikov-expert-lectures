# Источники и проверочная база

Материалы подготовлены для занятий по темам:

- «Обзор системы управления событиями информационной безопасности KOMRAD Enterprise SIEM»
- «Практическое применение KOMRAD Enterprise SIEM»

Материалы рассчитаны на полный учебный день; конкретное расписание определяется организатором проведения.

## Стандарты

ГОСТ Р 59547-2021, ГОСТ Р 59548-2022, ГОСТ Р 59709-2022, ГОСТ Р 59710-2022, ГОСТ Р 59711-2022, ГОСТ Р 59712-2022.

## Официальные страницы, проверенные 13.05.2026

- https://npo-echelon.ru/komrad-siem/ - страница продукта и форма получения демоверсии.
- https://docs.etecs.ru/komrad/docs/intro/ - документация KOMRAD 4.5.X: назначение, функциональность, технические характеристики, сертификат ФСТЭК России.
- https://docs.etecs.ru/komrad/docs/install/prerequisites/ - требования к системе.
- https://docs.etecs.ru/komrad/docs/install/auto_install/ - автоматическая установка KOMRAD 4.5.X.
- https://docs.etecs.ru/komrad/docs/install/install_astra/ - установка на Astra Linux Special Edition.
- https://docs.etecs.ru/komrad/docs/manage/collectors/wmi_agent/ - Windows WMI-агент.
- https://docs.etecs.ru/komrad/docs/components/tcp-ports/ - перечень TCP-портов.
- https://docs.etecs.ru/komrad/blog/Релиз%204.5/ - описание релиза 4.5.
- https://www.virtualbox.org/manual/topics/installation.html - установка VirtualBox и Extension Pack.

## Что важно не перепутать на занятии

- В официальной документации открыта ветка 4.5.X; часть страниц рядом с ней уже имеет ветку 4.6.X, поэтому для занятия по 4.5 нужно явно выбирать 4.5.X.
- Задания написаны для демоверсии 4.5.22 на Astra Linux 1.8 и WMI-агента для Windows; если вы скачали у производителя более свежую демоверсию, подставляйте имена файлов из своего архива.
- Официальные требования 4.5.X указывают Astra Linux 1.7 с обновлениями и Astra Linux 1.8 как поддерживаемые ОС, а VirtualBox - как поддерживаемую среду виртуализации.
- В [памятке по стенду](02-virtualbox-komrad-stand.md) и [практических заданиях](03-practice-variants.md) команды и IP-адреса приведены как шаблон: преподаватель должен заменить `KOMRAD_IP`, `WIN_IP`, `LINUX_IP` на адреса реального стенда.
