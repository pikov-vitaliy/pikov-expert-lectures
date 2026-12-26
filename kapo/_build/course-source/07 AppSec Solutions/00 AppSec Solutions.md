# AppSec Solutions

Компонент заблокирован при загрузке, но нашёлся в сборке. Проследите его путь в [[04 Инструменты/AppSec.Track|AppSec.Track]], затем проверьте, как результат дошёл до [[04 Инструменты/AppSec.Hub|AppSec.Hub]]. Решите, достаточно ли данных для выпуска.

## Маршрут занятия

1. [[01 Курс/М17 AppSec.Track и AppSec.Hub/00 Карта модуля|М17. AppSec.Track и AppSec.Hub]] · [[01 Курс/М17 AppSec.Track и AppSec.Hub/02 План занятия|План для преподавателя]].
2. [[П41. AppSec.Track и две версии SBOM|П41. Сопоставьте два SBOM]].
3. [[П42. AppSec.Hub от импорта до решения|П42. Проверьте импорт и решение о выпуске]].
4. Заполните [[08 Шаблоны/Протокол проверки AppSec.Track и AppSec.Hub|протокол испытаний]] и ответьте на [[01 Курс/М17 AppSec.Track и AppSec.Hub/04 Контрольные вопросы|контрольные вопросы]].

## AppSec.Track · состав и политики

- [[07 AppSec Solutions/01. AppSec.Track от загрузки пакета до сборки|Как пакет оказался в сборке после блокировки?]]
- [[07 AppSec Solutions/02. AppSec.Track CLI и выбор входа|Два архива .tar и три способа проверки]]
- [[07 AppSec Solutions/03. AppSec.Track граф зависимостей и границы SBOM|Почему у всех библиотек один уровень?]]
- [[07 AppSec Solutions/04. AppSec.Track неизвестная версия и формат generic|Как читать пустой список уязвимостей]]
- [[07 AppSec Solutions/05. AppSec.Track политики исключения и сроки|Когда начнёт действовать блокировка?]]
- [[07 AppSec Solutions/06. AppSec.Track достижимость и пределы анализа|Можно ли сделать вывод о вызове уязвимой функции?]]
- [[07 AppSec Solutions/07. AppSec.Track CLI в CI и закрытом контуре|Сборка прошла. Была ли проверка?]]

## AppSec.Hub · ASOC и управление результатами

- [[07 AppSec Solutions/08. AppSec.Hub ASOC и происхождение результата|Откуда появилась находка?]]
- [[07 AppSec Solutions/09. AppSec.Hub импорт и фильтры OSA|Почему четыре компонента превратились в один?]]
- [[07 AppSec Solutions/10. AppSec.Hub проблемы статусы и дефекты|Закрыта одна задача. Сколько проблем устранено?]]
- [[07 AppSec Solutions/11. AppSec.Hub исключения OSA и обратная связь с Track|Когда решение в Hub меняет поведение Track]]
- [[07 AppSec Solutions/12. AppSec.Hub Quality Gate и решение о выпуске|Почему нулевой код не разрешает выпуск]]

## Интеграция и приёмка

- [[07 AppSec Solutions/13. Связка Track и Hub версии и контрольный импорт|Что проверить при переходе на Track 4.11.0 и Hub 2026.4.2]]
- [[07 AppSec Solutions/14. AppSec.Hub внешний отчёт и проверка выгрузки|Как отличить исчезновение строки от устранения причины]]
- [[07 AppSec Solutions/15. Приёмка AppSec Solutions и сравнение результатов|Как защитить результат пилота AppSec Solutions]]

## Источники и проверка выводов

Начните с [архитектуры Track](https://track-docs.appsec.global/product_overview/) и [описания Hub](https://appsec.global/appsechub). Перед совместным испытанием проверьте [[07 AppSec Solutions/13. Связка Track и Hub версии и контрольный импорт|версии и передачу результата]].

- [[Карта источников#AppSec Solutions|19 карточек источников по AppSec Solutions]].
- [[П33. AppSec и CodeScoring сравнение по задаче|П33. Сопоставление на проекте C/C++]] · [[00 Карты/Сравнение AppSec Solutions и CodeScoring|Сравнение на одном образце]].

[[00 Карты/Карта AppSec Solutions|Карта раздела]] · [[07 CodeScoring/00 CodeScoring|CodeScoring]] · [[Навигатор курса SCA OSA|Все разделы]]
