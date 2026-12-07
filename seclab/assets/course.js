// Apply the shared preference before the stylesheet is painted.
const themeKey = 'report-theme-choice';
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
// Night (20:00-07:00 local time) is dark by default; a manual choice lasts until the next switch.
const themeNight = () => { const h = new Date().getHours(); return h >= 20 || h < 7; };
const themeUntil = () => { const n = new Date(), b = new Date(n), h = n.getHours(); if (h >= 20) { b.setDate(b.getDate() + 1); b.setHours(7, 0, 0, 0); } else if (h < 7) b.setHours(7, 0, 0, 0); else b.setHours(20, 0, 0, 0); return b.getTime(); };
let themePreference;
function refreshTheme(){
  try {
    themePreference = JSON.parse(localStorage.getItem(themeKey));
  } catch {
    // When storage is blocked the switch still works in the current document.
  }
  applyTheme();
}
function applyTheme(){
  const manual = themePreference && themePreference.until > Date.now()
    && (themePreference.theme === 'dark' || themePreference.theme === 'light');
  const dark = manual ? themePreference.theme === 'dark' : themeNight();
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const button = document.getElementById('theme-toggle');
  if (!button) return;
  button.querySelector('span').textContent = dark ? 'Светлая тема' : 'Тёмная тема';
  button.title = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
  button.hidden = false;
}
function switchTheme(){
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  themePreference = {theme, until: themeUntil()};
  applyTheme();
  try { localStorage.setItem(themeKey, JSON.stringify(themePreference)); } catch {}
}
refreshTheme();
window.addEventListener('storage', event => {
  if (event.key === themeKey || event.key === null) refreshTheme();
});
window.addEventListener('pageshow', refreshTheme);
systemTheme.addEventListener('change', applyTheme);
setInterval(refreshTheme, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshTheme(); });

// Deep links can be shared with a single group, including from the offline copy.
function openExtraTask(){
  const id = location.hash.slice(1);
  if (!/^d[1-6]$/.test(id)) return;
  const task = document.getElementById(id);
  if (task && task.matches('#extra details')){
    task.open = true;
    task.scrollIntoView({block:'start'});
  }
}

// Print every collapsible block; browsers without ::details-content need the open attribute.
let closedForPrint = [];
window.addEventListener('beforeprint', () => {
  closedForPrint = [...document.querySelectorAll('details:not([open])')];
  closedForPrint.forEach(item => { item.open = true; });
});
window.addEventListener('afterprint', () => { closedForPrint.forEach(item => { item.open = false; }); closedForPrint = []; });

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('theme-toggle').addEventListener('click', switchTheme);
  applyTheme();
  window.addEventListener('hashchange', openExtraTask);
  openExtraTask();
});
