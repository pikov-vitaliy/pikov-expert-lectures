import { openStorage, readItem, writeItem } from './storage.js';

export const THEME_KEY = 'digit-lab-theme';
const DAY_STARTS = 7;
const NIGHT_STARTS = 20;

export const themeByClock = (now) => (now.getHours() >= NIGHT_STARTS || now.getHours() < DAY_STARTS ? 'dark' : 'light');

/** The nearest 07:00 or 20:00 of this computer: until then the reader's own choice holds. */
export function nextTurn(now) {
  const turn = new Date(now);
  turn.setMinutes(0, 0, 0);
  if (now.getHours() < DAY_STARTS) turn.setHours(DAY_STARTS);
  else if (now.getHours() < NIGHT_STARTS) turn.setHours(NIGHT_STARTS);
  else {
    turn.setDate(turn.getDate() + 1);
    turn.setHours(DAY_STARTS);
  }
  return turn;
}

export function themeNow(now, saved) {
  try {
    const choice = JSON.parse(saved ?? 'null');
    if (['light', 'dark'].includes(choice?.theme) && choice.until > now.getTime()) return choice.theme;
  } catch { // reason: not our record, so the clock decides
  }
  return themeByClock(now);
}

/** Keeps the page in step with the clock, with the button and with the other open tabs. */
export function bindTheme(button, { labels, onChange = () => {} }) {
  const root = document.documentElement;
  const storage = openStorage('localStorage');
  let timer;
  let choice = readItem(storage, THEME_KEY);
  /** Paper is light whatever the hour is. */
  let printing = false;
  const apply = () => {
    const now = new Date();
    const theme = printing ? 'light' : themeNow(now, choice);
    const changed = root.dataset.theme !== theme;
    root.dataset.theme = theme;
    button.setAttribute('aria-label', theme === 'dark' ? labels.light : labels.dark);
    button.title = button.getAttribute('aria-label');
    clearTimeout(timer);
    timer = setTimeout(apply, Math.max(1000, nextTurn(now) - now));
    if (changed || printing) onChange({ theme, atOnce: printing });
  };
  button.addEventListener('click', () => {
    choice = JSON.stringify({ theme: root.dataset.theme === 'dark' ? 'light' : 'dark', until: nextTurn(new Date()).getTime() });
    writeItem(storage, THEME_KEY, choice);
    apply();
  });
  addEventListener('storage', (event) => {
    if (event.key !== THEME_KEY) return;
    choice = event.newValue;
    apply();
  });
  const print = (on) => () => {
    printing = on;
    apply();
  };
  addEventListener('beforeprint', print(true));
  addEventListener('afterprint', print(false));
  // The colours of the system take the place of ours, and the pictures have to be painted with them.
  matchMedia('(forced-colors: active)').addEventListener('change', () => onChange({ theme: root.dataset.theme, atOnce: false }));
  // A laptop that slept through the evening does not fire the timer in time.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); });
  apply();
}
