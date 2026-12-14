"""Офлайн-модель. Внешних вызовов, анализа реальных пакетов и публикации нет."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
try:
    DATA = json.loads((HERE / 'examples.json').read_bytes())
except (OSError, ValueError) as error:
    print('Не удалось прочитать условия.', error, file=sys.stderr)
    sys.exit(3)
STEPS = ('source', 'build', 'composition', 'runtime', 'decision')
SCENARIOS = {item['key']: item for item in DATA['scenarios']}
CHECKS = {item['id']: item for item in DATA['checks']}
OUTPUT = Path('evidence')


def decide(values):
    if (set(values) != set(CHECKS) or
            any(type(value) is not bool for value in values.values())):
        raise ValueError('Неизвестный, отсутствующий или неверный признак')
    failed = [value for key, value in CHECKS.items() if not values[key]]
    verdict = next((name for name in DATA['priority']
                    if any(row['result'] == name for row in failed)), 'Допуск')
    return {'verdict': verdict, 'failed': [row['id'] for row in failed]}


def step(which, name, candidate):
    index = STEPS.index(which)
    previous = None
    for pos, part in enumerate(STEPS[:index]):
        raw = (OUTPUT / (part + '.json')).read_bytes()
        parent = json.loads(raw)
        expected = dict(step=part, example=name, candidate=candidate,
                        simulation=True, released=False, verdict='Этап пройден',
                        failed=[], evaluated_steps=list(STEPS[:pos + 1]),
                        parent_sha256=previous)
        if (parent != expected or parent['simulation'] is not True
                or parent['released'] is not False):
            raise ValueError('Несогласованный предыдущий шаг ' + part)
        previous = hashlib.sha256(raw).hexdigest()
    missing = set(SCENARIOS[name]['missing'])
    if missing - set(CHECKS):
        raise ValueError('Некорректный пример')
    processed = STEPS[:index + 1]
    result = decide({key: key not in missing or row['step'] not in processed
                     for key, row in CHECKS.items()})
    if which != STEPS[-1] and result['verdict'] == 'Допуск':
        result['verdict'] = 'Этап пройден'
    record = dict(simulation=True, released=False, example=name,
                  candidate=candidate, step=which, parent_sha256=previous,
                  evaluated_steps=processed, **result)
    OUTPUT.mkdir(exist_ok=True)
    (OUTPUT / (which + '.json')).write_text(
        json.dumps(record, ensure_ascii=False, indent=2), encoding='utf-8')
    print(which, result['verdict'], ', '.join(result['failed']))
    return {'Допуск': 0, 'Этап пройден': 0, 'Ожидание': 2, 'Блокировка': 4,
            'Повторная сверка': 5}[result['verdict']]


class ModelArguments(argparse.ArgumentParser):
    def error(self, message):
        self.print_usage(sys.stderr)
        self.exit(3, 'Ошибка параметров. ' + message + '\n')


def main():
    parser = ModelArguments(description=__doc__, allow_abbrev=False)
    parser.add_argument('stage', choices=('all',) + STEPS)
    parser.add_argument('--example', choices=list(SCENARIOS), default='incomplete')
    parser.add_argument('--candidate', default='sample-01')
    args = parser.parse_args()
    if not args.candidate.strip():
        parser.error('Укажите непустой идентификатор кандидата.')
    for which in STEPS if args.stage == 'all' else [args.stage]:
        code = step(which, args.example, args.candidate)
        if code:
            return code
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError) as error:
        print('Остановка модели.', error, file=sys.stderr)
        sys.exit(3)
