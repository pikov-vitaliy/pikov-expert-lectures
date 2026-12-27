/* Язык из адреса: ссылки вида /?lang=ru&… ведут на страницу этого языка. Остальные параметры и якорь
   сохраняются. Язык браузера на адрес не влияет: / – всегда английская страница, /ru/ – русская. */
(function(){
  var r = document.documentElement, asked = /[?&]lang=(ru|en)(?=&|$)/.exec(location.search);
  if(!asked){ return; }
  var rest = location.search.slice(1).split("&").filter(function(p){ return p && !/^lang(=|$)/.test(p); }).join("&");
  var target = (asked[1] === "ru" ? "/ru/" : "/") + (rest ? "?" + rest : "") + location.hash;
  if(asked[1] === r.lang){ history.replaceState(null, "", target); return; }
  r.hidden = true;
  window.ym = function(){}; /* посещение посчитает та страница, которая откроется */
  location.replace(target);
})();
/* Тема до отрисовки: с 20:00 до 07:00 тёмная, днём светлая. Выбор кнопкой живёт до ближайшей смены дня и ночи. */
(function(){
  var r = document.documentElement, KEY = "pe-theme";
  r.classList.add("js");
  function nextSwitch(d){ var n = new Date(d); n.setMinutes(0, 0, 0); if(d.getHours() < 7){ n.setHours(7); } else if(d.getHours() < 20){ n.setHours(20); } else { n.setDate(n.getDate() + 1); n.setHours(7); } return n.getTime(); }
  function byClock(d){ var h = d.getHours(); return (h >= 20 || h < 7) ? "dark" : "light"; }
  function apply(){
    var now = new Date(), t = byClock(now);
    try{ var s = JSON.parse(localStorage.getItem(KEY)); if(s && s.until > now.getTime() && (s.t === "dark" || s.t === "light")){ t = s.t; } }catch(e){ t = byClock(now); /* причина: хранилище закрыто или запись в нём чужая. Для человека это не ошибка, тема идёт по часам */ }
    paint(t);
  }
  function paint(t){ r.dataset.theme = t; document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){ m.content = t === "dark" ? "#0e1613" : "#f3f6f4"; m.removeAttribute("media"); }); }
  window.peTheme = {
    apply: apply,
    toggle: function(){ var t = r.dataset.theme === "dark" ? "light" : "dark"; paint(t); try{ localStorage.setItem(KEY, JSON.stringify({ t: t, until: nextSwitch(new Date()) })); }catch(e){ console.warn("Выбор темы не сохранён, после перезагрузки тема пойдёт по часам:", e.message); } },
    wait: function(){ return nextSwitch(new Date()) - Date.now() + 1000; }
  };
  apply();
})();
