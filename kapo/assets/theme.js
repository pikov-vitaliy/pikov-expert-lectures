/* Ставится в <head> до отрисовки: ночью (20:00–07:00) тёмная тема, днём светлая.
   Ручной выбор действует до ближайшей смены дня и ночи. */
(function () {
  var root = document.documentElement, KEY = 'kapo-theme', memory = null;
  function night(d) { var h = d.getHours(); return h >= 20 || h < 7; }
  function nextTurn(d) {
    var t = new Date(d); t.setMinutes(0, 0, 0);
    if (d.getHours() < 7) t.setHours(7); else if (d.getHours() < 20) t.setHours(20); else { t.setDate(t.getDate() + 1); t.setHours(7); }
    return t.getTime();
  }
  function alive(s) { return s && s.until > Date.now() && (s.theme === 'dark' || s.theme === 'light') ? s.theme : null; }
  function saved() {
    try { return alive(memory) || alive(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return null; }      // хранилище закрыто или запись испорчена: тема по часам
  }
  function set(theme) {
    var changed = root.getAttribute('data-theme') !== theme;
    root.setAttribute('data-theme', theme);
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
      b.textContent = theme === 'dark' ? '☀' : '☾';
      b.setAttribute('aria-label', theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
    });
    if (changed) dispatchEvent(new Event('sitetheme'));      // слайды занятия передают тему окну слушателей
  }
  function auto() { return saved() || (night(new Date()) ? 'dark' : 'light'); }
  function flip() {
    var theme = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    var choice = { theme: theme, until: nextTurn(new Date()) };
    try { localStorage.setItem(KEY, JSON.stringify(choice)); memory = null; } catch (e) { memory = choice; }      // не записалось: выбор живёт до перезагрузки
    set(theme);
  }
  window.siteTheme = {
    flip: flip,
    follow: function (theme) { if (theme === 'dark' || theme === 'light') { memory = { theme: theme, until: nextTurn(new Date()) }; set(theme); } }
  };
  set(auto());
  document.addEventListener('DOMContentLoaded', function () {
    set(root.getAttribute('data-theme'));
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
      b.addEventListener('click', flip);
    });
    setInterval(function () { set(auto()); }, 60000);
  });
})();
