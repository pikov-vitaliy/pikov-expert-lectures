(function(){
"use strict";
var $ = function(s, r){ return (r || document).querySelector(s); }, $$ = function(s, r){ return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
var data = function(id){ return JSON.parse($("#" + id).textContent); }, T = data("texts"), LANG = document.documentElement.lang;
var reduce = matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- Поиск ---------- */
/* Сам поиск – в search.js, он о странице не знает. Здесь ему передаются каталог и словарь,
   а найденным записям возвращаются их карточки. Словарь разбирается при первом запросе. */
var cards = new Map($$("#lectures .mats > li").map(function(li){ return [$(".btn", li).getAttribute("href"), li]; }));
var finder = null;
function search(q, kind){
  finder = finder || createHomeSearch(data("materials"), data("searchWords"), LANG, tasks.map(named));
  return finder.search(q, kind || "");
}
/* Как задача названа на странице и какие в ней материалы. */
function named(d){
  var id = d.dataset.task, shownAs = $$('.tbtn[data-go="' + id + '"] :is(.t-name, .t-why), .tab[href="#' + id + '"]').map(function(x){ return x.textContent; });
  return { id: id, names: [d.dataset.name].concat(shownAs), urls: $$(".steps .btn, .more li a", d).map(function(a){ return a.getAttribute("href"); }) };
}
function plain(s){ return s.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9+]+/g, " ").trim(); }

/* ---------- Состояние живёт в адресе: «Назад» возвращает прежний вид ---------- */
var tasks = $$(".task"), IDS = tasks.map(function(d){ return d.dataset.task; }), panels = $$(".panel"), buttons = $$(".tbtn");
var wide = matchMedia("(min-width: 961px)"); /* то же число в style.css: рядом два столбца или один */
function taskOf(id){ return tasks.find(function(d){ return d.dataset.task === id; }); }
function panelOf(id){ return taskOf(id).closest(".panel"); }
function buttonOf(id){ var p = panelOf(id).dataset.panel; return buttons.find(function(b){ return b.dataset.go === p; }); }
function first(id){ return $(".steps > li", taskOf(id)); }
/* На широком экране справа всегда открыт какой-то список, до выбора – первый. На узком до выбора всё свёрнуто. */
function shown(){ return state.task || (wide.matches ? IDS[0] : ""); }
var form = $("#finder"), input = $("#q"), box = $("#results"), listBox = $("#resultList"), chooser = $("#tasks"), head = $("#resultHead"), note = $("#resultNote"), live = $("#live"), moreBtn = $("#moreResults");
function anchor(hash){ try{ return decodeURIComponent(hash.slice(1)); }catch(e){ return ""; /* обрезанная ссылка вида #%D0 – якоря нет */ } }
function read(){ var p = new URLSearchParams(location.search), h = anchor(location.hash), k = p.get("kind"); return { q: (p.get("q") || "").slice(0, 120), kind: Object.hasOwn(T.kinds, k) ? k : "", task: IDS.indexOf(h) >= 0 ? h : "", hash: h }; }
function url(s){ return location.pathname + query(s); }
var state = read();
/* Меняются только q и kind; метки перехода (utm_* и другие) остаются как были. */
function query(s){
  var p = new URLSearchParams(); if(s.q){ p.set("q", s.q); } if(s.kind){ p.set("kind", s.kind); }
  var rest = location.search.slice(1).split("&").filter(function(x){ return x && !/^(q|kind|lang)(=|$)/.test(x); }), all = [p.toString()].concat(rest).filter(Boolean).join("&");
  return (all ? "?" + all : "") + (s.task ? "#" + s.task : "");
}
function go(s, replace){ state = s; try{ history[replace ? "replaceState" : "pushState"](view(false), "", url(s)); }catch(e){ console.warn("Адрес не изменён, «Назад» не сработает:", e.message); } render(); }
/* Что раскрыто, тоже хранится в истории, и у нетронутой страницы тоже: «Назад» показывает страницу такой, какой её оставили,
   и на том же месте. all – показаны все найденные материалы, y – прокрутка в миг ухода по ссылке. */
function nameOf(x){ return x.id || x.closest(".task").dataset.task; }
function view(all){ return { open: $$(".fold, .more").filter(function(x){ return x.open; }).map(nameOf), all: all }; }
function kept(){ var v = history.state; return v && Array.isArray(v.open) ? v : null; }
function remember(all, y){ var v = view(all); if(y >= 0){ v.y = y; } if(JSON.stringify(v) !== JSON.stringify(kept())){ try{ history.replaceState(v, ""); }catch(e){ console.warn("Раскрытое не сохранено, после материала список будет свёрнут:", e.message); } } }
function fill(t, o){ return t.replace(/\{(\w+)\}/g, function(_, n){ return o[n]; }); }

function render(){
  var searching = !!(state.q || state.kind);
  var id = shown(), panel = id ? panelOf(id) : null, button = id ? buttonOf(id) : null;
  function current(a, yes){ if(yes){ a.setAttribute("aria-current", "true"); } else { a.removeAttribute("aria-current"); } }
  panels.forEach(function(p){ p.classList.toggle("on", p === panel); });
  tasks.forEach(function(d){ d.classList.toggle("on", d.dataset.task === id); });
  buttons.forEach(function(b){ b.classList.toggle("on", b === button); current(b, b === button); b.setAttribute("aria-expanded", b === button); });
  $$(".tab").forEach(function(a){ current(a, a.hash === "#" + id); });
  document.documentElement.classList.toggle("searching", searching);
  if(document.activeElement !== input && (plain(input.value) !== plain(state.q) || !state.q)){ input.value = state.q; } /* то, что человек набирает, не трогаем */
  $$("[data-href]").forEach(function(a){ a.href = a.dataset.href + query(a.id === "askRu" ? { q: state.q } : state) + (state.task || a.id === "askRu" ? "" : location.hash); });
  if(searching){ showResults(); } else { box.hidden = true; chooser.hidden = false; listBox.replaceChildren(); live.textContent = ""; }
}
function showResults(){
  var r = search(state.q, state.kind); if(r.mode === "empty"){ r.mode = "start"; } /* одна буква – ещё не запрос */
  var n = r.list.length, course = r.course && (!state.kind || state.kind === "course"), o = { q: state.q, n: n, word: r.word || "", kind: T.kinds[state.kind] || "" };
  head.textContent = fill(r.mode === "start" ? T.hStart : r.mode === "none" ? T.hNone : r.mode === "partial" ? T.hPartial : r.mode === "kind" ? T.hKind : T.hFound, o);
  /* Вид материала вместе с запросом бывает в сохранённой ссылке: говорим, что показано не всё и как увидеть остальное. */
  var notes = [r.mode === "none" ? (/\s/.test(state.q) ? T.nNone : T.nSpell) : r.mode === "partial" ? T.nPartial : r.mode === "fixed" ? T.nFixed : "", state.q && state.kind ? T.nKind : ""].map(function(t){ return fill(t, { n: n, word: o.word, kind: o.kind.toLowerCase() }); });
  note.textContent = notes.filter(Boolean).join(" "); note.hidden = !note.textContent;
  var rows = r.list.map(function(it){ var c = cards.get(it.url).cloneNode(true); var b = $(".btn", c); if(b){ b.classList.remove("main"); } return c; });
  if(rows[0]){ $(".btn", rows[0]).classList.add("main"); }
  if(course){ n += 1; o.n = n; head.textContent = fill(T.hFound, o); rows.unshift($("#courseRow").content.firstElementChild.cloneNode(true)); $$(".btn", rows[1] || rows[0]).forEach(function(b){ if(rows[1]){ b.classList.remove("main"); } }); }
  var goal = course ? "" : r.task, hint = $("#taskHint"); hint.hidden = !goal;
  if(goal){ var td = taskOf(goal); hint.className = "task-hint h-" + td.dataset.hue; $("p", hint).textContent = td.dataset.hint; $("button", hint).dataset.task = goal; $("button .vh", hint).textContent = ": " + td.dataset.name; }
  /* Вопрос из ответов узнаётся и по своему заголовку. Материалов может не найтись, тогда заголовком становится сам вопрос. */
  var asked = plain(state.q), ans = asked && $$(".faq .fold").find(function(d){ return [$("h3", d).textContent].concat(d.dataset.q.split("|")).some(function(p){ return plain(p) === asked; }); });
  if(ans){ var li = document.createElement("li"); li.className = "answer"; if(rows.length){ var b = document.createElement("b"); b.textContent = $("h3", ans).textContent; li.append(b); } else { head.textContent = $("h3", ans).textContent; note.hidden = true; } Array.prototype.forEach.call($(".a", ans).childNodes, function(x){ li.append(x.cloneNode(true)); }); rows.splice(1, 0, li); }
  var all = !!kept() && kept().all;
  rows.forEach(function(x, i){ x.hidden = !all && i >= 6; });
  listBox.replaceChildren.apply(listBox, rows);
  moreBtn.hidden = all || rows.length <= 6; moreBtn.textContent = fill(T.more, { n: rows.length - 6 });
  var ruAsk = $("#askRu"); if(ruAsk){ ruAsk.hidden = !/[а-яё]/i.test(state.q); }
  box.hidden = false; chooser.hidden = !(r.mode === "start" || r.mode === "none");
  /* Вслух говорится и то, по какому запросу показано. То же самое второй раз не пишется, иначе оно и прозвучит дважды. */
  var said = head.textContent + (r.mode === "fixed" ? ". " + notes[0] : ""); if(live.textContent !== said){ live.textContent = said; }
}

/* ---------- Показать результат действия: выбранное и первый материал должны быть в окне ---------- */
function scrollBy_(dy, smooth){ if(Math.abs(dy) > 1){ window.scrollBy({ top: dy, behavior: smooth && Math.abs(dy) < 2 * innerHeight && !reduce.matches ? "smooth" : "instant" }); } }
/* Верх окна закрыт шапкой, поэтому место – то же, что у якорей: ниже неё, с отступом для отметки «Выбрано». */
function edge(){ return parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop); }
function reveal(top, need){ var a = top.getBoundingClientRect().top, b = need.getBoundingClientRect().bottom; if(a < edge() || b > innerHeight - 8){ scrollBy_(a - edge(), true); } }
/* Сверху должно остаться: на узком экране нажатая кнопка, на широком – название списка рядом с кнопками. */
function anchorOf(id){ return wide.matches ? panelOf(id) : buttonOf(id); }
function choose(id, from){
  var anchor = from || buttonOf(id), was = anchor.offsetParent ? anchor.getBoundingClientRect().top : null; /* из результатов поиска: список дел ещё скрыт */
  go({ q: "", kind: "", task: id }, !state.q && !state.kind && shown() === id);
  if(was !== null){ scrollBy_(anchor.getBoundingClientRect().top - was, false); }
  $("h3", taskOf(id)).focus({ preventScroll: true }); reveal(anchorOf(id), first(id));
}
function leave(id){ var b = buttonOf(id); if(!wide.matches){ go({ q: "", kind: "", task: "" }); } b.focus({ preventScroll: true }); reveal(b, b); }
document.addEventListener("click", function(e){
  if(e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey){ return; }
  var k = e.target.closest("a[data-only]"); if(k){ e.preventDefault(); input.value = ""; go({ q: "", kind: k.dataset.only, task: "" }); toResults(true); return; }
  var a = e.target.closest('a[href^="#"]'), b = e.target.closest("[data-act]");
  if(b){ var act = b.dataset.act;
    if(act === "task"){ choose(b.dataset.task); }
    if(act === "back"){ leave(shown()); }
    if(act === "example"){ input.value = b.dataset.q || b.textContent; submit(); }
    if(act === "find"){ toField(); input.select(); }
    if(act === "tasks"){ input.value = ""; go({ q: "", kind: "", task: "" }); $("#ask").focus({ preventScroll: true }); reveal($("#ask"), buttons[0]); }
    if(act === "more"){ var next = $("li[hidden]", listBox); $$("li[hidden]", listBox).forEach(function(x){ x.hidden = false; }); moreBtn.hidden = true; $(".btn", next).focus(); remember(true); }
    if(act === "all"){ var all = $$("#lectures .fold"), open = all.some(function(x){ return !x.open; }); all.forEach(function(x){ x.open = open; }); foldLabel(); }
    return; }
  if(!a){ return; }
  var id = anchor(a.hash);
  if(IDS.indexOf(id) >= 0){ e.preventDefault(); var b2 = a.closest(".tbtn"); if(b2 && !wide.matches && b2.classList.contains("on")){ leave(shown()); } else { choose(b2 && b2.classList.contains("on") ? shown() : id, a.closest(".tab")); } return; }
  openFold(id); menu(false);
});
function menu(open){ $(".site-nav").classList.toggle("open", open); $("#menuBtn").setAttribute("aria-expanded", open); }
/* Раскрытое меню закрыло бы поле, поэтому сначала закрывается оно. */
function toField(){ menu(false); input.focus({ preventScroll: true }); reveal(form, form); }
/* Адрес направления из нескольких разделов раскрывает первый, иначе видны одни заголовки. */
function openFold(id){ var x = id && document.getElementById(id); if(x && x.matches(".group") && !$(".fold[open]", x)){ x = $(".fold", x); } if(x && x.matches(".fold")){ x.open = true; } }
function foldLabel(){ var b = $("#allBtn"); b.textContent = $$("#lectures .fold").every(function(x){ return x.open; }) ? T.closeAll : T.openAll; }
$$(".fold, .more").forEach(function(x){ x.addEventListener("toggle", function(){ foldLabel(); remember(!!kept() && kept().all); }); });

/* Одна буква – ещё не запрос: и при вводе, и по кнопке «Найти». */
function typed(){ var q = input.value.trim(); return q.length === 1 ? "" : q; }
function submit(){ var q = typed(); if(!q){ if(state.q){ go({ q: "", kind: "", task: "" }, true); } input.focus(); return; } if(q !== state.q || state.kind || state.task){ go({ q: q, kind: "", task: "" }, !!state.q); } else { render(); } toResults(true); }
function toResults(focusHead){ if(focusHead){ (box.hidden ? $("#ask") : head).focus({ preventScroll: true }); } reveal(focusHead ? box : form, $("li", listBox) || box); }
form.addEventListener("submit", function(e){ e.preventDefault(); clearTimeout(timer); submit(); });
var timer = 0;
input.addEventListener("input", function(){ clearTimeout(timer); timer = setTimeout(function(){ var q = typed(); if(q === state.q){ return; } var started = !!state.q; go({ q: q, kind: state.kind, task: "" }, started); /* вид остаётся, во всех ищет «Найти» */
  if(q && innerWidth <= 700){ var y = form.getBoundingClientRect().top; if(y > edge()){ scrollBy_(y - edge() + 6, false); } } }, 140); });
input.addEventListener("keydown", function(e){ if(e.key === "Escape" && input.value){ e.preventDefault(); clearTimeout(timer); input.value = ""; if(state.q){ go({ q: "", kind: "", task: "" }); } } });
document.addEventListener("keydown", function(e){ if(e.key !== "Escape" || e.defaultPrevented || e.target === input){ return; } if($(".site-nav").classList.contains("open")){ menu(false); $("#menuBtn").focus(); } else if(shown() && e.target.closest(".panel")){ leave(shown()); } });
/* «/» ставит курсор в поиск. */
document.addEventListener("keydown", function(e){ if(e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && !e.target.closest("input, select, textarea")){ e.preventDefault(); toField(); } });
document.addEventListener("click", function(e){ var a = e.target.closest("a[href]"); if(a && (a.origin !== location.origin || a.pathname !== location.pathname)){ remember(!!kept() && kept().all, Math.round(scrollY)); } }, true);
wide.addEventListener("change", render);
/* В записи истории – что было раскрыто. Нет записи (переход по якорю) – раскрытое остаётся как есть. */
function restore(v){ $$(".fold, .more").forEach(function(x){ x.open = !!v && v.open.indexOf(nameOf(x)) >= 0; }); }
addEventListener("popstate", function(){ clearTimeout(timer); state = read(); input.value = state.q; var v = kept(); if(v){ restore(v); } render(); if(!v){ openFold(state.hash); } remember(!!v && v.all); });

/* ---------- Тема, меню, язык ---------- */
function themeLabel(){ $("#themeBtn").setAttribute("aria-label", document.documentElement.dataset.theme === "dark" ? T.toLight : T.toDark); $("#themeBtn").title = $("#themeBtn").getAttribute("aria-label"); }
$("#themeBtn").addEventListener("click", function(){ peTheme.toggle(); themeLabel(); });
(function tick(){ setTimeout(function(){ peTheme.apply(); themeLabel(); tick(); }, peTheme.wait()); })();
document.addEventListener("visibilitychange", function(){ if(!document.hidden){ peTheme.apply(); themeLabel(); } });
/* Поле поиска ушло под шапку (она высотой 56 px) – в ней появляется кнопка, которая к нему возвращает. */
new IntersectionObserver(function(seen){ var last = seen[seen.length - 1]; $(".site-header").classList.toggle("past", !last.isIntersecting && last.boundingClientRect.top < 56); }, { rootMargin: "-56px 0px 0px" }).observe(input);
$("#menuBtn").addEventListener("click", function(){ menu(!$(".site-nav").classList.contains("open")); });
var ruLine = $("#ruLine"); if(ruLine && /^ru\b/i.test(navigator.language || "")){ ruLine.hidden = false; }
$("#year").textContent = new Date().getFullYear();

/* ---------- Первый показ ---------- */
/* Пока страница грузится, браузер сам подтягивает якорь к верхнему краю, иногда и после загрузки. Поэтому место
   ставится сразу и ещё несколько кадров после загрузки, если человек не начал листать сам. */
function hold(place){
  var moved = false, root = document.documentElement, n = 0;
  function put(){ requestAnimationFrame(function(){ if(!moved){ place(); } }); }
  function again(){ put(); if(++n < 12 && !moved){ requestAnimationFrame(again); } else { root.style.scrollBehavior = ""; } }
  function start(){ root.style.scrollBehavior = "auto"; again(); }
  ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function(n){ addEventListener(n, function(){ moved = true; }, { once: true, passive: true }); });
  if(document.readyState !== "complete"){ put(); addEventListener("load", start, { once: true }); } else { start(); }
}
/* Ссылка сразу на дело. */
function land(){
  var id = state.task;
  hold(function(){ if(state.task !== id){ return; } if(wide.matches){ scrollTo({ top: 0, behavior: "instant" }); reveal(anchorOf(id), first(id)); } else { scrollBy_(buttonOf(id).getBoundingClientRect().top - edge(), false); } });
}
/* В разметке каталог раскрыт для чтения без сценария. Здесь он свёрнут, а после «Назад» такой, каким его оставили. */
var before = kept();
restore(before);
themeLabel(); render(); document.documentElement.classList.add("ready"); foldLabel(); if(!before){ openFold(state.hash); }
var nav = performance.getEntriesByType("navigation")[0];
if(!nav || nav.type === "navigate"){ if(state.task){ land(); } else if(state.q || state.kind){ requestAnimationFrame(function(){ reveal(form, $("li", listBox) || box); }); } else if(state.hash){ var x = document.getElementById(state.hash); if(x){ requestAnimationFrame(function(){ x.scrollIntoView({ behavior: "instant" }); }); } } }
if(nav && nav.type === "back_forward" && before && before.y >= 0){ hold(function(){ scrollTo({ top: before.y, behavior: "instant" }); }); }
window.peSearch = search;
})();
