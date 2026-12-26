import { byId } from './dom.js';
import { LANGUAGE_KEY, loadTranslator } from './i18n.js';
import { openStorage, writeItem } from './storage.js';
import { bindTheme } from './theme.js';

const { t } = await loadTranslator();
bindTheme(byId('theme'), { labels: { dark: t('theme.dark'), light: t('theme.light') } });

const contents = byId('contents');
const places = [...contents.querySelectorAll('a')].map((link) => ({ link, heading: byId(link.hash.slice(1)) }));
let current = null;

/**
 * Marks the section the reader is in: the last heading in the upper third of the window or above it.
 * Several short sections fit there at once, and the last ones never come up that far. So the section named in the address goes first while its heading is in sight.
 */
function follow() {
  const top = ({ heading }) => heading.getBoundingClientRect().top;
  const atEnd = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  const reached = places.filter((place) => top(place) < (atEnd ? innerHeight : innerHeight / 3));
  const now = reached.find((place) => place.link.hash === location.hash && top(place) >= 0) ?? reached.at(-1) ?? null;
  if (now === current) return;
  current?.link.removeAttribute('aria-current');
  now?.link.setAttribute('aria-current', 'true');
  current = now;
  if (!now) return;
  const { offsetTop, offsetHeight } = now.link;
  if (offsetTop < contents.scrollTop || offsetTop + offsetHeight > contents.scrollTop + contents.clientHeight) contents.scrollTop = offsetTop - contents.clientHeight / 2;
}
addEventListener('scroll', follow, { passive: true });
addEventListener('resize', follow);
addEventListener('hashchange', follow);
follow();

const language = byId('language');
// The anchors are the same in both languages, so the reader stays at the same section.
language.addEventListener('click', () => {
  if (!writeItem(openStorage('localStorage'), LANGUAGE_KEY, language.lang)) language.search = `?lang=${language.lang}`;
  language.hash = current?.link.hash ?? '';
});
