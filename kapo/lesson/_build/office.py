"""Пропускает готовые файлы через настоящие Word и Excel и убирает из них следы компьютера."""
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from contextlib import contextmanager
from pathlib import Path
from xml.sax.saxutils import escape

from core import BuildError

AUTHOR = 'Виталий Пиков'
SCRIPT = Path(__file__).with_name('office.ps1')
STATES = {  # что office.ps1 сообщает об экземпляре
    'foreign': 'не подтверждено, что этот экземпляр {app} запустил сборщик, поэтому ничего не закрыто. Сохраните и закройте свои документы {app}, потом повторите',
    'shared': 'в экземпляре {app}, который запустил сборщик (процесс {id}), открыто чужое окно или документ, поэтому он оставлен открытым. Закройте его сами',
}


def state(app, text):
    return '; '.join(STATES[s].format(app=app, id=n) for s, n in re.findall(r'(?m)^STATE (\w+) (\d+)', text))


def left(app, pid):
    """Что сказать после тайм-аута. Зависший экземпляр не отвечает, есть ли в нём чужие документы, поэтому его не закрывают."""
    if not pid.exists():
        return f'свой экземпляр {app} опознать не удалось, поэтому ничего не закрыто. Если он остался, закройте его в диспетчере задач'
    return (f'экземпляр {app}, который запустил сборщик (процесс {pid.read_text()}), не закрыт: в нём мог оказаться и чужой документ. '
            'Если он ещё работает и ваших документов в нём нет, завершите его в диспетчере задач')


def run(app, jobs, limit=420):
    """jobs: path, pdf, check (только открыть), fit (строки листа под высоту текста), set (подставить значения и прочитать).
    Возвращает по записи на файл: pages и values."""
    with tempfile.TemporaryDirectory() as tmp:
        task, pid = Path(tmp, 'jobs.json'), Path(tmp, 'pid.txt')
        jobs = [{**j, 'path': str(Path(j['path']).resolve()), 'pdf': str(Path(j['pdf']).resolve()) if j.get('pdf') else None,
                 'check': bool(j.get('check')), 'fit': j.get('fit', []), 'set': j.get('set', [])} for j in jobs]
        task.write_text(json.dumps(jobs, ensure_ascii=False, allow_nan=False), encoding='utf-8')
        command = ['powershell', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', str(SCRIPT), '-App', app, '-Jobs', str(task), '-PidFile', str(pid)]
        proc = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW)
        try:
            raw, _ = proc.communicate(timeout=limit)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.communicate()
            raise BuildError(f'{app} не ответил за {limit} с; {left(app, pid)}') from None
        text = raw.decode('utf-8', 'replace')
        note = state(app, text)
        if proc.returncode:
            rest = re.sub(r'(?m)^STATE .*$', '', text).strip()[-900:]
            raise BuildError(f'{app} не обработал файлы: {"; ".join(filter(None, (note, rest)))}')
        if note:
            print(f'Внимание: {note}', file=sys.stderr)
    out, values = [], []
    for line in text.splitlines():
        if line.startswith('VALUES '):
            values.append(line[7:].split('|'))
        elif line.startswith('PAGES '):
            out.append({'pages': int(line[6:]), 'values': values})
            values = []
    if len(out) != len(jobs):
        raise BuildError(f'{app}: файлов {len(jobs)}, обработано {len(out)}: {text.strip()[-500:]}')
    return out


@contextmanager
def beside(path):
    """Временный файл рядом с целевым, у каждого процесса свой: удалось – становится целевым, сбой – убирается."""
    tmp = path.with_name(f'{path.name}.{os.getpid()}.tmp')
    try:
        yield tmp
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def rewrite(path, change):
    """Переписывает части архива: change(имя, байты) возвращает новые байты или None – убрать часть."""
    path = Path(path)
    with beside(path) as tmp, zipfile.ZipFile(path) as src, zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as dst:
        for info in src.infolist():
            data = change(info.filename, src.read(info))
            if data is not None:
                dst.writestr(info.filename, data)


def clean(path):
    """Автор вместо имени учётной записи, без пути к папке сборки и без настроек принтера."""
    def change(name, data):
        if name.startswith('xl/printerSettings/'):
            return None
        if not name.endswith(('.xml', '.rels')):
            return data
        text = data.decode('utf-8')
        if name == 'docProps/core.xml':
            text = re.sub(r'(<cp:lastModifiedBy>)[^<]*', lambda m: m[1] + escape(AUTHOR), text)
        elif name == 'docProps/app.xml':
            text = re.sub(r'<(Company|Manager)>[^<]*</\1>', '', text)
        elif name == 'xl/workbook.xml':
            text = re.sub(r'<mc:AlternateContent(?:(?!</mc:AlternateContent>).)*?absPath.*?</mc:AlternateContent>', '', text, flags=re.S)
        elif name.startswith('xl/worksheets/_rels/'):
            text = re.sub(r'<Relationship [^>]*printerSettings[^>]*/>', '', text)
        elif re.fullmatch(r'xl/worksheets/sheet\d+\.xml', name):
            text = re.sub(r'(<pageSetup [^>]*?) r:id="[^"]*"', r'\1', text)
        elif name == '[Content_Types].xml':
            text = re.sub(r'<Default Extension="bin"[^>]*/>', '', text)
        return text.encode('utf-8')
    rewrite(path, change)
