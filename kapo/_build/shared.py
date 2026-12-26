"""Общее для сборщиков КАПО: чтение файлов, записи JSON, даты, блоки кода заметок и проверка SVG."""
import json
import re
import xml.etree.ElementTree as ET
from collections import namedtuple
from datetime import date

SVG_TAGS = {'svg', 'title', 'defs', 'marker', 'pattern', 'path', 'rect', 'g', 'text', 'tspan', 'circle', 'ellipse', 'line'}
Block = namedtuple('Block', 'row size quote indent language code')


class SetupError(Exception):
    """Собрать или проверить не удалось: нет папки, файл не читается или испорчен."""


class FenceError(ValueError):
    """Блок кода не закрыт. Текст: заметка и строка."""


def read(path):
    try:
        return path.read_text(encoding='utf-8-sig').replace('\r\n', '\n')
    except UnicodeDecodeError as error:
        raise SetupError(f'{path}: файл не в UTF-8 ({error})') from error
    except OSError as error:
        raise SetupError(f'{path}: не читается ({error})') from error


def load(path, kind=dict):
    try:
        data = json.loads(read(path))
    except ValueError as error:
        raise SetupError(f'{path}: испорчен JSON ({error})') from error
    if not isinstance(data, kind):
        raise SetupError(f'{path}: ожидался {"список записей" if kind is list else "набор полей"}')
    return data


def records(path, /, **fields):
    """Список записей из JSON. fields – обязательные поля и их типы."""
    data = load(path, list)
    for number, item in enumerate(data, 1):
        bad = [name for name, kind in fields.items() if not isinstance(item, dict) or not isinstance(item.get(name), kind)]
        if bad:
            raise SetupError(f'{path}, запись {number}: нет поля или негодное значение: {", ".join(bad)}')
    return data


def is_day(text):
    """Дата вида 2026-12-26, которая есть в календаре."""
    if not re.fullmatch(r'20\d\d-\d\d-\d\d', text):
        return False
    try:
        date.fromisoformat(text)
    except ValueError:                               # причина: ошибка и есть ответ, такого дня нет
        return False
    return True


def pieces(text, name, shift=0):
    """Заметка по порядку: строка вне кода – str, блок кода – Block. Блок может стоять во врезке и в пункте списка.
    Одно правило для страниц, схем и файлов практикума: иначе в архив попадёт не тот код, что на сайте."""
    lines, i = text.split('\n'), 0
    while i < len(lines):
        head = re.match(r'((?:> ?)*)( *)(`{3,}|~{3,})\s*([^`]*)$', lines[i])
        if not head:
            yield lines[i]
            i += 1
            continue
        quote, indent, fence, language = head.groups()
        code, start = [], i
        i += 1
        while i < len(lines) and not re.fullmatch(r'(?:> ?)* *' + re.escape(fence[0]) + '{' + str(len(fence)) + r',}\s*', lines[i]):
            line = lines[i][len(quote):] if quote and lines[i].startswith(quote) else re.sub(r'^(?:> ?)*', '', lines[i]) if quote else lines[i]
            code.append(re.sub(r'^ {0,' + str(len(indent)) + '}', '', line) if indent else line)
            i += 1
        if i == len(lines):
            raise FenceError(f'{name}, строка {start + 1 + shift}: блок кода не закрыт')
        i += 1
        yield Block(start + 1, i - start, quote, indent, language.strip(), '\n'.join(code))


def check_svg(text, name):
    """Рисунок вставляется в страницу как есть, поэтому в нём допустимы только фигуры и подписи: без сценариев, обработчиков и ссылок."""
    if '<!' in text:                                 # DOCTYPE с сущностями: рисунку он не нужен
        raise ValueError(f'{name}: ожидался SVG без сценариев, а в файле есть объявление «<!»')
    try:
        tags = list(ET.fromstring(text).iter())
    except ET.ParseError as error:
        raise ValueError(f'{name}: ожидался SVG без сценариев, а файл не разбирается ({error})') from error
    bad = {tag.tag.rpartition('}')[2] for tag in tags} - SVG_TAGS
    bad |= {key for tag in tags for key in tag.attrib if key.lower().startswith('on') or key.endswith('href')}
    if bad or tags[0].tag != '{http://www.w3.org/2000/svg}svg':
        raise ValueError(f'{name}: ожидался SVG без сценариев, лишнее: {", ".join(sorted(bad)) or tags[0].tag}')
    return text
