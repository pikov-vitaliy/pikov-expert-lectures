"""Живой маршрут запроса № 142: две неподвижные картинки (широкая и телефонная) и координаты станций для сценария."""
from html import escape
from math import pi

RIGHT = [('Замысел', ['5.3', '5.6', '5.7']), ('Компоненты', ['5.17', '5.16']), ('Код', ['5.4', '5.8', '5.14', '5.15', '5.9']), ('Сборка', ['5.12', '5.13'])]
LEFT = [('Проверка', ['5.10', '5.11', '5.18', '5.19']), ('Выпуск', ['5.20', '5.21']), ('Эксплуатация', ['5.22', '5.24', '5.23'])]  # снизу вверх
SHORT = {'5.1': 'План процессов', '5.2': 'Обучение', '5.3': 'Требования', '5.4': 'Конфигурация', '5.5': 'Запросы и недостатки', '5.6': 'Архитектура', '5.7': 'Угрозы', '5.8': 'Правила кода',
         '5.9': 'Экспертиза кода', '5.10': 'Статический анализ', '5.11': 'Динамический анализ', '5.12': 'Система сборки', '5.13': 'Сборочная среда', '5.14': 'Доступ к коду', '5.15': 'Секреты',
         '5.16': 'Чужие компоненты', '5.17': 'Поставщики', '5.18': 'Функциональное', '5.19': 'Нефункциональное', '5.20': 'Выпуск', '5.21': 'Поставка', '5.22': 'Поддержка', '5.23': 'Реагирование',
         '5.24': 'Поиск уязвимостей', '5.25': 'Вывод версии'}
WIDE = dict(name='wide', w=680, h=628, left=172, right=508, top=62, bottom=560, r=44, pw=40, ph=23, inner=30, labels=True, y0=104, y1=536, gap=15, rail=604, out=(112, 62))
SLIM = dict(name='slim', w=360, h=520, left=26, right=334, top=36, bottom=462, r=26, pw=36, ph=22, inner=27, labels=False, y0=74, y1=446, gap=5, rail=500, out=None)


def layout(g):
    """Координаты станций и расстояние каждой вдоль кольца от верхней середины по часовой стрелке."""
    cx = (g['left'] + g['right']) / 2; st = {'5.5': dict(x=cx, y=g['top'], s=0, side='hub')}; heads = []
    half = g['right'] - g['r'] - cx; arc = pi * g['r'] / 2
    def column(groups, x, side):
        n = sum(len(v) for _, v in groups); step = (g['y1'] - g['y0'] - g['gap'] * (len(groups) - 1)) / (n - 1)
        y = g['y0'] if side == 'right' else g['y1']; sign = 1 if side == 'right' else -1
        for name, items in groups:
            heads.append((name, side, y if side == 'right' else y - step * (len(items) - 1)))
            for p in items:
                st[p] = dict(x=x, y=round(y, 1), side=side); y += sign * step
            y += sign * g['gap']
    column(RIGHT, g['right'], 'right'); column(LEFT, g['left'], 'left')
    line_top = g['top'] + g['r']; side_len = g['bottom'] - g['top'] - 2 * g['r']
    for p, a in st.items():
        if a['side'] == 'right': a['s'] = half + arc + (a['y'] - line_top)
        if a['side'] == 'left': a['s'] = half + arc + side_len + arc + (g['right'] - g['left'] - 2 * g['r']) + arc + (g['bottom'] - g['r'] - a['y'])
    if g['out']: st['5.25'] = dict(x=g['out'][0], y=g['out'][1], side='out')
    else: st['5.25'] = dict(x=g['left'] + 62, y=g['top'], side='out')
    q = g['w'] / 4
    st['5.1'] = dict(x=q * .62 if g['labels'] else 40, y=g['rail'], side='rail'); st['5.2'] = dict(x=q * 2.35 if g['labels'] else 200, y=g['rail'], side='rail')
    return st, heads, cx


def ring(g, cx):
    l, r, t, b, k = g['left'], g['right'], g['top'], g['bottom'], g['r']
    return f"M{cx} {t}H{r - k}A{k} {k} 0 0 1 {r} {t + k}V{b - k}A{k} {k} 0 0 1 {r - k} {b}H{l + k}A{k} {k} 0 0 1 {l} {b - k}V{t + k}A{k} {k} 0 0 1 {l + k} {t}Z"


def svg(g, names):
    st, heads, cx = layout(g); w, h = g['pw'], g['ph']; out = []
    a = out.append
    a(f'<svg class="route-svg route-{g["name"]}" viewBox="0 0 {g["w"]} {g["h"]}" role="group" aria-label="Маршрут запроса № 142 через двадцать пять процессов">')
    a(f'<path class="ring-bed" d="{ring(g, cx)}"/><path class="ring" d="{ring(g, cx)}"/>')
    if g['out']: a(f'<path class="spur" d="M{g["left"]} {g["top"] + g["r"]}C{g["left"]} {g["top"] + 14} {g["left"] - 14} {g["top"]} {g["out"][0] + w / 2 + 2} {g["top"]}"/>')
    a(f'<path class="rail" d="M12 {g["rail"]}H{g["w"] - 12}"/>')
    a('<path class="back" d="M0 0"/>')
    if g['labels']:
        for name, side, y in heads:
            x = g['right'] + w / 2 + 8 if side == 'right' else g['left'] - w / 2 - 8
            a(f'<text class="grp" x="{x}" y="{y - 17:.1f}" text-anchor="{"start" if side == "right" else "end"}">{name}</text>')
    for p in sorted(st, key=lambda x: int(x[2:])):
        q = st[p]; x, y = q['x'], q['y']; hub = p == '5.5'; W = w + (10 if hub else 0); H = h + (6 if hub else 0)
        a(f'<a class="st" data-p="{p}" href="processes.html#p{p.replace(".", "-")}"><title>{p} {escape(names[p])}</title>'
          f'<rect class="plate" x="{x - W / 2:.1f}" y="{y - H / 2:.1f}" width="{W}" height="{H}" rx="4"/><text class="no" x="{x:.1f}" y="{y + 4:.1f}">{p}</text>'
          f'<path class="tick" d="M{x + W / 2 - 5:.1f} {y - H / 2 - 1:.1f}l3 3.4 6-7"/>')
        if g['labels']:
            t = SHORT[p]
            if q['side'] == 'right': a(f'<text class="nm" x="{x + W / 2 + 8:.1f}" y="{y + 4.6:.1f}">{t}</text>')
            elif q['side'] == 'left': a(f'<text class="nm" x="{x - W / 2 - 8:.1f}" y="{y + 4.6:.1f}" text-anchor="end">{t}</text>')
            elif q['side'] == 'rail': a(f'<text class="nm on-rail" x="{x + W / 2 + 8:.1f}" y="{y + 4.6:.1f}">{t}</text>')
            elif q['side'] == 'out': a(f'<text class="nm" x="{x + W / 2:.1f}" y="{y - H / 2 - 7:.1f}" text-anchor="end">{t}</text>')
            else: a(f'<text class="nm hubname" x="{x:.1f}" y="{y - H / 2 - 9:.1f}" text-anchor="middle">{t}</text>')
        elif q['side'] == 'rail': a(f'<text class="nm on-rail" x="{x + W / 2 + 6:.1f}" y="{y + 4.4:.1f}">{SHORT[p]}</text>')
        a('</a>')
    a('<g class="tag" hidden><g class="tag-in"><path class="tag-body" d="M-21 -11H14l8 11-8 11H-21a3 3 0 0 1-3-3V-8a3 3 0 0 1 3-3Z"/><circle class="tag-hole" cx="13" cy="0" r="2.4"/><text class="tag-no" x="-7" y="4">142</text></g></g>')
    a('</svg>')
    geo = dict(stations={p: {k: (round(v, 1) if isinstance(v, float) else v) for k, v in q.items()} for p, q in st.items()}, cx=cx, left=g['left'], right=g['right'], top=g['top'], inner=g['inner'])
    return '\n'.join(out), geo


def both(names):
    a, ga = svg(WIDE, names); b, gb = svg(SLIM, names)
    return a + '\n' + b, dict(wide=ga, slim=gb)
