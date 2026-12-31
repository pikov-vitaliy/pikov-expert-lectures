// The theme before rendering: from 20:00 to 07:00 it is night, the rest of the time day. A choice made with the button lasts until the next change.
// A page opened in the evening or in the morning changes the theme by itself at 20:00 and at 07:00.
function say(text, ...values) { return text.replace(/\{(\d+)\}/g, (all, i) => values[i] ?? all); }  // ground.js uses it
(function () {
  var KEY = "fuzz-day-theme", root = document.documentElement;
  function next(now) {  // the nearest 07:00 or 20:00
    var hour = now.getHours(), until = new Date(now);
    if (hour >= 20) until.setDate(until.getDate() + 1);
    until.setHours(hour >= 7 && hour < 20 ? 20 : 7, 0, 0, 0);
    return until.getTime();
  }
  function dusk() {  // sunset or sunrise goes along with the world; on a page not yet shown and with reduced motion the change is instant
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.classList.add("dusk");
    clearTimeout(dusk.timer);
    dusk.timer = setTimeout(function () { root.classList.remove("dusk"); }, 3700);
  }
  function set() {
    var now = new Date(), hour = now.getHours(), theme = hour >= 20 || hour < 7 ? "dark" : "light";
    try {
      var saved = JSON.parse(localStorage.getItem(KEY));
      if (saved && saved.until > now.getTime() && (saved.theme === "dark" || saved.theme === "light")) theme = saved.theme;
    } catch (e) { /* reason: browser storage is disabled or damaged, the theme by time stays */ }
    if (root.dataset.theme && root.dataset.theme !== theme) dusk();
    if (root.dataset.theme !== theme) root.dataset.theme = theme;
    setTimeout(set, Math.min(next(now) - now.getTime() + 500, 3600000));  // at least once an hour: the computer could have been asleep
  }
  set();
  window.switchTheme = function () {
    dusk();
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(KEY, JSON.stringify({ theme: root.dataset.theme, until: next(new Date()) }));
    } catch (e) { /* reason: browser storage is disabled, the choice lasts until going to another page */ }
  };
})();
