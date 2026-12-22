"""Кирпичики слайдов: таблица, полосы, блок «Что сделать», источники."""
import re
from collections import namedtuple
S=namedtuple('S','id title part html')
def table(head,rows,cls=''):
    h=''.join(f'<th scope="col">{x}</th>' for x in head)
    b=''.join('<tr>'+''.join(f'<td data-label="{head[i]}">{c}</td>' for i,c in enumerate(r))+'</tr>' for r in rows)
    for r in rows: assert len(r)==len(head),r
    return f'<table class="table {cls}"><thead><tr>{h}</tr></thead><tbody>{b}</tbody></table>'
def bars(title,rows,top,unit='',note=''):
    """rows: (подпись, значение, текст значения). Полоса – доля от top, число подписано всегда."""
    out=''
    for name,v,txt in rows:
        assert 0<=v<=top,(name,v,top)
        out+=f'<div class="bar-row"><span class="bar-name">{name}</span><b>{txt}{unit}</b><span class="bar-track" aria-hidden="true"><i style="width:{100*v/top:.2f}%"></i></span></div>'
    return f'<figure class="bars"><figcaption>{title}</figcaption>{out}'+(f'<p class="bar-note">{note}</p>' if note else '')+'</figure>'
def do(*items):
    return '<aside class="do"><h3>Что сделать в курсовой</h3><ol>'+''.join(f'<li>{x}</li>' for x in items)+'</ol></aside>'
def fact(text): return f'<p class="fact">{text}</p>'
def now(id,title,kicker,h2,facts,panel,todo):
    return S(id,title,'Актуальное видение',f'<span class="kicker">{kicker}</span>\n<h2>{h2}</h2>\n<div class="now-grid"><div class="facts">'+''.join(fact(f) for f in facts)+f'</div><div class="visual-panel">{panel}</div></div>\n{todo}')
