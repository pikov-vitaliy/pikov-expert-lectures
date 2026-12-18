// Apply the shared preference before the stylesheet is painted.
const themeKey = 'report-theme-choice';
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
// Night (20:00-07:00 local time) is dark by default; a manual choice lasts until the next switch.
const themeNight = () => { const h = new Date().getHours(); return h >= 20 || h < 7; };
const themeUntil = () => { const n = new Date(), b = new Date(n), h = n.getHours(); if (h >= 20) { b.setDate(b.getDate() + 1); b.setHours(7, 0, 0, 0); } else if (h < 7) b.setHours(7, 0, 0, 0); else b.setHours(20, 0, 0, 0); return b.getTime(); };
// Only records written by this logic (v: 2) count; older year-long records are ignored.
const themeValid = c => !!c && c.v === 2 && (c.theme === 'dark' || c.theme === 'light') && c.until > Date.now() && c.until <= themeUntil();
let themePreference;
let themeBoundary;
let themeUnsaved = false; // the last choice could not be written to storage
function refreshTheme(){
  if (themeUnsaved && themeValid(themePreference)) { applyTheme(); return; }
  themeUnsaved = false;
  try {
    const saved = JSON.parse(localStorage.getItem(themeKey));
    if (themeValid(saved)) themePreference = saved;
    else if (!themeValid(themePreference)) themePreference = null;
  } catch {
    // When storage is blocked the switch still works in the current document.
  }
  applyTheme();
}
function applyTheme(){
  const manual = themeValid(themePreference);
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
  themePreference = {v: 2, theme, until: themeUntil()};
  applyTheme();
  try { localStorage.setItem(themeKey, JSON.stringify(themePreference)); themeUnsaved = false; } catch { themeUnsaved = true; }
}
refreshTheme();
window.addEventListener('storage', event => {
  if (event.key === themeKey || event.key === null) refreshTheme();
});
window.addEventListener('pageshow', () => { refreshTheme(); scheduleTheme(); });
systemTheme.addEventListener('change', applyTheme);
// One timer for the next 07:00 or 20:00 instead of polling.
function scheduleTheme(){
  clearTimeout(themeBoundary);
  themeBoundary = setTimeout(() => { refreshTheme(); scheduleTheme(); }, Math.max(0, themeUntil() - Date.now()));
}
scheduleTheme();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshTheme(); scheduleTheme(); } });

// A deep link to a collapsed block (or to something inside it) opens that block.
function openExtraTask(){
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) return;
  const target = document.getElementById(id);
  const block = target && (target.matches('details') ? target : target.closest('details'));
  if (block && !block.open){
    block.open = true;
    target.scrollIntoView({block:'start'});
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
