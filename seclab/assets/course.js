// Apply the shared preference before the stylesheet is painted.
const themeKey = 'report-theme-choice';
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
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
  const dark = manual ? themePreference.theme === 'dark' : systemTheme.matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const button = document.getElementById('theme-toggle');
  if (!button) return;
  button.querySelector('span').textContent = dark ? 'Светлая тема' : 'Тёмная тема';
  button.title = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
  button.hidden = false;
}
function switchTheme(){
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  themePreference = {theme, until: Date.now() + 365 * 86400000};
  applyTheme();
  try { localStorage.setItem(themeKey, JSON.stringify(themePreference)); } catch {}
}
refreshTheme();
window.addEventListener('storage', event => {
  if (event.key === themeKey || event.key === null) refreshTheme();
});
window.addEventListener('pageshow', refreshTheme);
systemTheme.addEventListener('change', applyTheme);

// Only the dated session gets a live marker. Reusing the material never starts a countdown.
const parts = new Intl.DateTimeFormat('en-GB', { timeZone:'Europe/Moscow', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
function markSession(){
  const date = Object.fromEntries(parts.formatToParts(new Date()).map(p=>[p.type,p.value]));
  const now = document.querySelector('#now');
  now.hidden = true;
  document.querySelectorAll('.slot.active').forEach(item=>item.classList.remove('active'));
  if (date.year + date.month + date.day !== '20261207') return;
  const time = date.hour + ':' + date.minute;
  for (const item of document.querySelectorAll('.slot')){
    if (time >= item.dataset.start && time < item.dataset.end){
      item.classList.add('active');
      now.href = '#' + item.id;
      now.textContent = 'Сейчас идёт ' + item.querySelector('small').textContent.toLowerCase();
      now.hidden = false;
      return;
    }
  }
}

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

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('theme-toggle').addEventListener('click', switchTheme);
  applyTheme();
  markSession();
  setInterval(markSession, 30000);
  window.addEventListener('hashchange', openExtraTask);
  openExtraTask();
});
