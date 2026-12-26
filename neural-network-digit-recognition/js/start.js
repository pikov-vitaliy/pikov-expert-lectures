/*
 * Runs before anything is drawn, on every page of the lab: the language, the theme and the size.
 * A plain script, because a module would start after the first frame and the page would blink.
 */
(function () {
  var root = document.documentElement;
  function read(key) {
    try { return localStorage.getItem(key); } catch (error) { return null; }
  }
  // An address that asks for English is a choice too: the next page of the lab has no such address.
  var english = root.lang === 'en' && new URLSearchParams(location.search).get('lang') === 'en';
  if (english) {
    try { localStorage.setItem('digit-lab-language', 'en'); } catch (error) { /* reason: nothing can be stored, so there is no other choice to remember */ }
  }
  // English is the language of the address without /ru/. A reader who has chosen Russian goes on there.
  if (root.lang === 'en' && !english && read('digit-lab-language') === 'ru') {
    location.replace('/ru' + location.pathname + location.hash);
    return;
  }
  // The same rule as in theme.js: dark from 20:00 to 07:00, the reader's choice holds until the next turn.
  var now = new Date();
  var theme = now.getHours() >= 20 || now.getHours() < 7 ? 'dark' : 'light';
  try {
    var choice = JSON.parse(read('digit-lab-theme') || 'null');
    if (choice && (choice.theme === 'dark' || choice.theme === 'light') && choice.until > now.getTime()) theme = choice.theme;
  } catch (error) { /* reason: not our record, so the clock decides */ }
  root.dataset.theme = theme;
  if (read('ai-engineers-projector') === '1') root.classList.add('large');
  // A page taken from the memory of the browser may be older than the models saved since.
  addEventListener('pageshow', function (event) { if (event.persisted) location.reload(); });
}());
