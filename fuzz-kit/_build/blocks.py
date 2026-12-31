"""Parts the slides are drawn with: blocks, icons, arrows, tiles, bars, a grid of lines, code."""
import re
from html import escape

ICONS = {name: (x, y) for y, row in enumerate((
    "bench wrap sample furnace target book chest chest-open", "bug parcel parcel-open shield arrow sword stone gear", "person key lens sun moon check cross cart",
    "pick clock coin folder model polygon app torch", "scroll exit plus bin upload lock gem flag", "cube slab hollow dashed help warn sapling plug", "right left grass oven cracked crane swap note", "speaker mute")) for x, name in enumerate(row.split())}


def at(step=0, light=0):
    """Attributes: the step at which a part appears and the step at which it is highlighted."""
    return (f' data-s="{step}"' if step else "") + (f' data-h="{light}"' if light else "")


def icon(name, scale=6, step=0):
    x, y = ICONS[name]
    return f'<i class="ic" style="--s:{scale};--x:{x};--y:{y}"{at(step)}></i>'


def box(inside, kind="", step=0, light=0, style=""):
    return f'<div class="box {kind}{" hl" if light else ""}"{at(step, light)}{f" style={chr(34)}{style}{chr(34)}" if style else ""}>{inside}</div>'


def said(big, small="", pic="", scale=7):
    """A block with an icon, a word and a line under it."""
    return f'{f"<div>{icon(pic, scale)}</div>" if pic else ""}<b>{big}</b>{f"<small>{small}</small>" if small else ""}'


def row(*parts, gap=34, step=0, kind=""):
    return f'<div class="row {kind}" style="gap:{gap}px"{at(step)}>{"".join(parts)}</div>'


def col(*parts, gap=26, step=0, kind="", style=""):
    return f'<div class="col {kind}" style="gap:{gap}px;{style}"{at(step)}>{"".join(parts)}</div>'


def fill(*parts, gap=34, kind=""):
    return f'<div class="fill {kind}" style="gap:{gap}px">{"".join(parts)}</div>'


def arrow(length=150, step=0, color="#16211c", turn=0, label=""):
    """A pixel arrow to the right, 8 px a step; turn – degrees by 90."""
    n = max(3, length // 8)
    head = "".join(f'<rect x="{n - 5 + i}" y="{i}" width="2" height="{9 - 2 * i}"/>' for i in range(5))
    svg = f'<svg class="ar" width="{n * 8}" height="72" viewBox="0 0 {n} 9" fill="{color}" shape-rendering="crispEdges" style="transform:rotate({turn}deg)"><rect x="0" y="3" width="{n - 5}" height="3"/>{head}</svg>'
    return f'<div class="col" style="gap:0"{at(step)}>{f"<span class=cap>{label}</span>" if label else ""}{svg}</div>'


def tiles(text, kind="well", marks=None, small=False, step=0, glow=None, show=None):
    """Characters, or a list of bytes, as tiles. marks – {index: colour}, glow – {index: step} to light, show – {index: step} to appear."""
    one = [("·" if c == " " else "↵" if c == "\n" else c) for c in text]
    return f'<div class="tiles{" s" if small else ""}"{at(step)}>' + "".join(f'<div class="box tile {(marks or {}).get(i, kind)}{" hl" if i in (glow or {}) else ""}"{at((show or {}).get(i, 0), (glow or {}).get(i, 0))}>{escape(c)}</div>' for i, c in enumerate(one)) + "</div>"


def code(text, tag="", size="", lights=None, steps=None, step=0):
    """lights – {line number: step} to highlight, steps – {line number: step} to appear. {{…}} – an accent, ~~…~~ – a pale comment, [[2:…]] – words marked at step 2."""
    lines = []
    for n, line in enumerate(text.strip("\n").split("\n"), 1):
        line = escape(line, quote=False).replace("{{", "<em>").replace("}}", "</em>")
        line = re.sub(r"\[\[(\d):(.*?)\]\]", r'<span class="mk" data-h="\1">\2</span>', line)
        while "~~" in line:
            line = line.replace("~~", "<i>", 1).replace("~~", "</i>", 1)
        light, show = (lights or {}).get(n, 0), (steps or {}).get(n, 0)
        lines.append(f'<span class="ln{" hl" if light else ""}"{at(show, light)}>{line or " "}</span>')
    return f'<div class="box code {size} has-tag"{at(step)}>{f"<span class={chr(34)}box tag gold{chr(34)}>{tag}</span>" if tag else ""}{"".join(lines)}</div>'


def bars(*rows, top):
    """(name, value, words, colours, step[, (least, most)]); the length of a bar is value / top, the whisker shows the spread of the runs."""
    out = []
    for name, value, words, (light, dark), step, *spread in rows:
        whisker = f'<u style="left:{spread[0][0] / top:.2%};width:{(spread[0][1] - spread[0][0]) / top:.2%}"></u>' if spread else ""
        inside = value / top > .72
        out.append(f'<b{at(step)}>{name}</b><div class="box bar well"{at(step)}><span style="--p:{value / top:.4f};--fillbar:{light};--gap:{dark}"></span>{whisker}<b class="{"in" if inside else ""}" style="--p:{value / top:.4f}">{words}</b></div>')
    return f'<div class="bars">{"".join(out)}</div>'


GREEN, GOLD, RED, BLUE = ("#0b8263", "#04523e"), ("#e0ab2f", "#a97b14"), ("#b83a33", "#74201b"), ("#1b69a8", "#0c3d66")


def cells(total, reached, more=0, columns=23, step=0, late="z"):
    """One square a line: reached, reached in addition, not reached. The place of a square is not the place of the line."""
    out = "".join(f'<i class="{"y" if i < reached else late if i < reached + more else ""}"{at(step) if reached <= i < reached + more else ""}></i>' for i in range(total))
    return f'<div class="cells" style="--n:{columns}">{out}</div>'


def table(rows, head=None, steps=None):
    top = f"<tr>{''.join(f'<th>{x}</th>' for x in head)}</tr>" if head else ""
    return '<div class="box wide" style="padding:10px 26px"><table>' + top + "".join(f"<tr{at((steps or {}).get(n, 0))}>{''.join(f'<td>{x}</td>' for x in r)}</tr>" for n, r in enumerate(rows, 1)) + "</table></div>"


def picture(name, text="", day=False, width=720, size=84):
    """The whole frame is a picture; the title stands over its calm place."""
    return dict(picture=name, over=text, day=day, width=width, size=size)


INK = {"k": "#16211c", "w": "#f6f8f0", "g": "#98a896", "d": "#66756a", "y": "#ffd36b", "o": "#bb8b1c", "r": "#b83a33", "n": "#0b8263", "l": "#37b892", "b": "#1b69a8", "t": "#8a5c34"}
ART = {
    "die": "kkkkkkkkkkkk kwwwwwwwwwwk kwkkwwwwkkwk kwkkwwwwkkwk kwwwwwwwwwwk kwwwwkkwwwwk kwwwwkkwwwwk kwwwwwwwwwwk kwkkwwwwkkwk kwkkwwwwkkwk kwwwwwwwwwwk kkkkkkkkkkkk",
    "bell": "....kk.... ...kyyk... ..kyyyyk.. ..kywyyk.. ..kywyok.. ..kywyok.. .kyyyyyok. kyyyyyyyok kkkkkkkkkk ...koyk... ....kk....",
    "dial": "...kkkkkk... ..kwwwwwwk.. .kwwwwwwrwk. kwgwwwwrwwwk kwwwwwrrwwgk kwwwwkkwwwwk kgwwwkkwwwwk kwwwwwwwwwwk kkkkkkkkkkkk",
    "scale": ".....kk..... kkkkkkkkkkkk .k...kk...k. .k...kk...k. kkk..kk..kkk kyk..kk..kyk kkk..kk..kkk .....kk..... ...kkkkkk...",
    "loop": "..kkkkkk.... .kllllllk... kllkkkkllk.. klk....klkk. klk...kllllk klk....kllk. kllk....kk.. .kllkkkkllk. ..kllllllk.. ...kkkkkk...",
    "map": ".kk......kk. klk....klk. .klk..klk.. ..klkklk... ...kllk.... ....kk..... ...kllk.... ...kllk.... ...kkkk....",
    "stack": ".kkkkkkkkk.. .kwwwwwwwkk. .kwggggwwwk. .kkkkkkkkkk. .kwwwwwwwwk. .kwgggggwwk. .kkkkkkkkkk. .kwwwwwwwwk. .kwggggwwwk. .kkkkkkkkkk.",
    "tree": "....kkk.... ...klllk... ...kkkkk... .....k..... ..kkkkkkk.. ..k..k..k.. .kkk.kkk.kkk .kyk.kyk.kyk .kkk.kkk.kkk",
    "lamp": "...kkkk... ..klllnk.. .klwllnnk. .klwllnnk. .kllllnnk. ..klnnnk.. ...kkkk... ..kggggk.. ..kddddk.. .kkkkkkkk.",
}


def art(name, scale=12, step=0, light=0):
    """A small drawing that is not among the icons."""
    lines = ART[name].split()
    dots = "".join(f'<rect x="{x}" y="{y}" width="1" height="1" fill="{INK[c]}"/>' for y, line in enumerate(lines) for x, c in enumerate(line) if c != ".")
    wide = max(map(len, lines))
    return f'<svg class="ar" width="{wide * scale}" height="{len(lines) * scale}" viewBox="0 0 {wide} {len(lines)}" shape-rendering="crispEdges"{at(step, light)}>{dots}</svg>'


def swap(first, then, step):
    """The second part covers the first one from its step on."""
    return f'<div class="swap"><div>{first}</div><div class="over-it"{at(step)}>{then}</div></div>'


def words(text, step=0, light=0, kind=""):
    """A line of text on the sky, without a block."""
    return f'<p class="say {kind}{" hl" if light else ""}"{at(step, light)}>{text}</p>'


def trace(points, low, high, color, name, first, last, step=0, light=0, height=190):
    """A line of the log over the executions: points – [(execution, value)], drawn as steps."""
    a, z = points[0][0], points[-1][0]
    xy = [((x - a) / (z - a) * 1200, height - 16 - (y - low) / (high - low) * (height - 32)) for x, y in points]
    way = f"M{xy[0][0]:.0f} {xy[0][1]:.0f}" + "".join(f"H{x:.0f}V{y:.0f}" for x, y in xy[1:])
    return (f'<div class="box wide trace{" hl" if light else ""}"{at(step, light)}><b>{name}</b><span>{first}</span>'
            f'<svg width="1200" height="{height}" viewBox="0 0 1200 {height}" fill="none" stroke="{color}" stroke-width="10" shape-rendering="crispEdges"><path d="{way}"/></svg><span>{last}</span></div>')
