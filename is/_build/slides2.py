"""Часть 2: сквозной пример. Таблицы и запросы те же, что в materials/avtoservis.txt; сборщик выполняет их."""
from kit import *
B='Сквозной пример'
DDL='''CREATE TABLE client (
  client_id  INTEGER PRIMARY KEY,
  full_name  VARCHAR(120) NOT NULL,
  phone      VARCHAR(20)  NOT NULL
);
CREATE TABLE car (
  car_id       INTEGER PRIMARY KEY,
  client_id    INTEGER      NOT NULL REFERENCES client (client_id),
  plate_number VARCHAR(12)  NOT NULL UNIQUE,
  model        VARCHAR(60)  NOT NULL
);
CREATE TABLE master (
  master_id  INTEGER PRIMARY KEY,
  full_name  VARCHAR(120) NOT NULL
);
CREATE TABLE service (
  service_id INTEGER PRIMARY KEY,
  name       VARCHAR(120)  NOT NULL UNIQUE,
  price      NUMERIC(10,2) NOT NULL CHECK (price >= 0)
);
CREATE TABLE repair_order (
  order_id   INTEGER PRIMARY KEY,
  car_id     INTEGER     NOT NULL REFERENCES car (car_id),
  order_date DATE        NOT NULL,
  status     VARCHAR(20) DEFAULT 'принят' NOT NULL
             CHECK (status IN ('принят', 'в работе', 'готов', 'выдан'))
);
CREATE TABLE order_item (
  order_id       INTEGER NOT NULL REFERENCES repair_order (order_id),
  service_id     INTEGER NOT NULL REFERENCES service (service_id),
  quantity       INTEGER NOT NULL CHECK (quantity > 0),
  price_in_order NUMERIC(10,2) NOT NULL CHECK (price_in_order >= 0),
  master_id      INTEGER NOT NULL REFERENCES master (master_id),
  PRIMARY KEY (order_id, service_id)
);'''
DATA='''INSERT INTO client VALUES (1, 'Орлова Анна', '+7 900 000-00-01'), (2, 'Белов Пётр', '+7 900 000-00-02');
INSERT INTO car VALUES (1, 1, 'А001АА', 'Седан'), (2, 2, 'В002ВВ', 'Универсал');
INSERT INTO master VALUES (1, 'Громов Илья'), (2, 'Седов Олег');
INSERT INTO service VALUES (1, 'Замена масла', 2000), (2, 'Диагностика', 1500), (3, 'Шиномонтаж', 1200);
INSERT INTO repair_order VALUES (101, 1, '2000-01-10', 'выдан'), (102, 1, '2000-02-10', 'принят');
INSERT INTO order_item VALUES (101, 1, 1, 2000, 1), (101, 2, 1, 1500, 2), (102, 3, 4, 1200, 1);'''
FIND='''SELECT c.client_id, c.full_name, a.plate_number
FROM client AS c
LEFT JOIN car AS a ON a.client_id = c.client_id
WHERE c.phone = '+7 900 000-00-01';'''
QUERY='''SELECT o.order_id, a.plate_number, o.status
FROM car AS a
JOIN repair_order AS o ON o.car_id = a.car_id
WHERE a.client_id = 1
ORDER BY o.order_id DESC;'''
RESULT=[(102,'А001АА','принят'),(101,'А001АА','выдан')]
WRITE='''BEGIN;
INSERT INTO repair_order (order_id, car_id, order_date)
VALUES (103, 2, '2000-03-10');
INSERT INTO order_item
VALUES (103, 1, 1,
  (SELECT price FROM service
   WHERE service_id = 1), 1);
COMMIT;'''
SUM='''SELECT SUM(quantity * price_in_order) AS total
FROM order_item
WHERE order_id = 101;'''
esc=lambda s:s.replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')
def code(s,label): return f'<pre class="code" tabindex="0" role="region" aria-label="{label}"><code>{esc(s)}</code></pre>'
def box(x,y,t,cls='',w=132): return f'<g class="{cls}"><rect x="{x}" y="{y}" width="{w}" height="40" rx="7"/><text x="{x+w/2}" y="{y+25}">{t}</text></g>'
def line(x1,y1,x2,y2,a,b,pa,pb,cls=''): return f'<g class="{cls}"><path d="M{x1} {y1}L{x2} {y2}"/><text class="c" x="{pa[0]}" y="{pa[1]}">{a}</text><text class="c" x="{pb[0]}" y="{pb[1]}">{b}</text></g>'
FIRST='<svg class="er" viewBox="0 0 380 330" role="img" aria-label="Первая диаграмма: клиент 1:M автомобиль, автомобиль 1:M заказ, клиент 1:M заказ (избыточная связь), мастер M:N заказ, заказ M:N услуга.">'+line(136,30,244,30,'1','M',(147,24),(232,24))+line(310,50,310,130,'1','M',(322,66),(322,124))+line(90,50,262,130,'1','M',(96,74),(228,138),'warn')+line(136,270,262,170,'M','N',(140,254),(228,186),'warn')+line(310,170,310,270,'M','N',(323,188),(323,264),'warn')+box(4,10,'Клиент')+box(244,10,'Автомобиль')+box(244,130,'Заказ')+box(4,270,'Мастер')+box(244,270,'Услуга')+'</svg>'
FINAL='<svg class="er" viewBox="0 0 380 330" role="img" aria-label="Исправленная диаграмма: клиент 1:M автомобиль, автомобиль 1:M заказ, заказ 1:M позиция заказа, услуга 1:M позиция заказа, мастер 1:M позиция заказа.">'+line(136,30,244,30,'1','M',(147,24),(232,24))+line(310,50,310,100,'1','M',(322,66),(322,95))+line(310,140,310,190,'1','M',(322,156),(322,185))+line(310,230,310,280,'M','1',(322,246),(322,275))+line(136,210,226,210,'1','M',(147,204),(214,204))+box(4,10,'Клиент')+box(244,10,'Автомобиль')+box(244,100,'Заказ')+box(226,190,'Позиция заказа','new',150)+box(4,190,'Мастер')+box(244,280,'Услуга')+'</svg>'
PART2=[
S('example-1','Из описания в таблицы',B,'''
<span class="kicker">Сквозной пример · автосервис</span>
<h2>Из описания в таблицы</h2>
<div class="now-grid"><div class="facts">
<p class="fact">Клиент сдаёт в ремонт один или несколько автомобилей.</p>
<p class="fact">Заказ оформляется на один автомобиль. У автомобиля может ещё не быть заказов, а может быть несколько.</p>
<p class="fact">В заказ входит одна или несколько услуг из прайса. У каждой своё количество и цена на день заказа.</p>
<p class="fact">Каждую услугу в заказе выполняет один мастер. Одна услуга записывается в заказ один раз; если её делают повторно, увеличивается количество.</p>
<p class="text">Допущения: у клиента один телефон, смену владельца автомобиля не учитываем. Для второго телефона понадобилась бы отдельная сущность.</p>
</div><div class="visual-panel">'''+table(['Сущность','Ключ','Атрибуты'],[['Клиент','код клиента','ФИО, телефон'],['Автомобиль','код автомобиля','госномер (тоже уникален), модель'],['Заказ','номер заказа','дата, статус'],['Услуга','код услуги','название (тоже уникально), цена по прайсу'],['Мастер','код мастера','ФИО']])+'''
<p class="text">Каждая строка опирается на фразу описания. Это краткая выписка: в таблице 2.1 у атрибута ещё тип, размер, допустимые значения и значение по умолчанию.</p></div></div>'''),
S('example-2','Две диаграммы',B,'''
<span class="kicker">Сквозной пример · анализ ER-диаграммы</span>
<h2>Первая диаграмма и исправленная</h2>
<div class="grid cols-2 er-pair"><figure class="visual-panel"><figcaption>Первая: всё, что нашлось в тексте</figcaption>'''+FIRST+'''</figure><figure class="visual-panel"><figcaption>После анализа</figcaption>'''+FINAL+'''</figure></div>'''+table(['Что нашли','Что сделали','Почему'],[['Связь «клиент – заказ»','Удалили','Клиента можно найти через автомобиль, пока действует допущение, что владелец не меняется.'],['M:N «заказ – услуга»','Ввели позицию заказа, ключ: номер заказа + код услуги','У связи есть свои атрибуты: количество и цена в заказе.'],['M:N «мастер – заказ»','Связали мастера с позицией','Видно, кто какую работу выполнил.']])),
S('example-3','Нормализация на примере',B,'''
<span class="kicker">Сквозной пример · нормализация</span>
<h2>Нормализация на примере заказа</h2>'''+table(['Форма','Таблицы (ключ подчёркнут)','Какая зависимость мешала'],[
['1НФ','Позиция (<u>номер заказа</u>, <u>код услуги</u>, дата, статус, автомобиль, название услуги, цена по прайсу, количество, цена в заказе, код мастера, ФИО мастера)','Списков в полях нет, но дата и статус повторяются в каждой строке заказа.'],
['2НФ','Заказ (<u>номер заказа</u>, дата, статус, автомобиль)<br>Услуга (<u>код услуги</u>, название, цена по прайсу)<br>Позиция (<u>номер заказа</u>, <u>код услуги</u>, количество, цена в заказе, код мастера, ФИО мастера)','От части ключа зависели: номер заказа определял дату, статус и автомобиль; код услуги – название и цену по прайсу.'],
['3НФ','Заказ и Услуга – без изменений<br>Мастер (<u>код мастера</u>, ФИО)<br>Позиция (<u>номер заказа</u>, <u>код услуги</u>, количество, цена в заказе, код мастера)','ФИО определялось кодом мастера, а он ключом позиции не является.']],'wide-mid')+'''
<div class="checklist"><div class="check">Цена в заказе и цена по прайсу – разные факты. Замена масла подорожала с 2000 до 2400 рублей, а сумма старого заказа осталась 3500: так и должно быть.</div><div class="check">Сумму заказа не храним: она вычисляется из позиций.</div></div>'''),
S('example-4','От требования до формы',B,'''
<span class="kicker">Сквозной пример · транзакция на чтение</span>
<h2>От требования до формы</h2>
<div class="now-grid"><div>'''+table(['Звено','В примере'],[['Требование','Найти заказы клиента по телефону'],['Кто выполняет','Приёмщик'],['Путь по модели','Клиент по телефону, его автомобили, их заказы'],['Поле ввода','Телефон'],['Поля из базы','Код и ФИО клиента, номер заказа, госномер, статус'],['Клиента нет','Кнопка «Добавить клиента»'],['Клиентов несколько','Показать ФИО и госномера, приёмщик выбирает'],['Заказов нет','Сообщение «Заказов пока нет»']])+'''</div>
<div class="visual-panel">'''+code('-- 1. Клиент\n'+FIND+'\n-- 2. Его заказы: 1 – найденный client_id\n'+QUERY,'Два запроса: клиент по телефону и его заказы')+table(['order_id','plate_number','status'],[[str(c) for c in r] for r in RESULT],'mini')+'''
<p class="text">Если цепочка где-то рвётся, исправляйте модель, а не форму.</p></div></div>
<div class="contact-strip"><a href="materials/avtoservis.txt" download="avtoservis.sql">Скачать таблицы, данные и запросы (SQL)</a></div>'''),
S('example-5','Запись заказа',B,'''
<span class="kicker">Сквозной пример · транзакция на запись</span>
<h2>Заказ и его позиции записываются вместе или не записываются совсем</h2>
<div class="now-grid"><div class="visual-panel">'''+code(WRITE,'Транзакция: новый заказ с одной позицией')+'''
<p class="text">Статус не указан, его подставит значение по умолчанию: «принят». Цена копируется из прайса: считаем, что заказ вводят в день оформления. Если вторая команда ошибётся, выполните ROLLBACK вместо COMMIT: он уберёт и первую. Сама схема заказ без позиций не запрещает, поэтому обе команды и стоят в одной транзакции.</p></div>
<div>'''+table(['Попробуйте записать','Что ответит база'],[['Мастера с кодом 99, которого нет','Отказ: внешний ключ'],['Ту же услугу в тот же заказ второй раз','Отказ: составной первичный ключ'],['Количество 0 или цену меньше нуля','Отказ: CHECK'],['Второй автомобиль с тем же госномером','Отказ: UNIQUE']])+'''
<p class="text">Такая таблица с четырьмя скриншотами отказов – готовая проверка физической модели.</p></div></div>'''),
]
