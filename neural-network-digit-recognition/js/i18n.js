import { LabError } from './lab-error.js';

/** The language the reader has chosen by hand. start.js reads it before the page is drawn. */
export const LANGUAGE_KEY = 'digit-lab-language';

/**
 * Texts of one language. A dictionary entry is a string with {places} or an object with plural forms,
 * chosen by {n}: { one: '{n} step', other: '{n} steps' }.
 */
export function createTranslator(lang, dictionary) {
  const plural = new Intl.PluralRules(lang);
  const t = (key, params = {}) => {
    const entry = dictionary[key];
    if (entry === undefined) {
      console.error(`No text for "${key}" (${lang})`);
      return key;
    }
    const template = typeof entry === 'string' ? entry : entry[plural.select(params.n)] ?? entry.other;
    return template.replace(/\{(\w+)\}/g, (place, name) => (name in params ? String(params[name]) : place));
  };
  const percent = (value, digits = 1) => {
    const text = (value * 100).toFixed(digits);
    return lang === 'ru' ? `${text.replace('.', ',')}\u00a0%` : `${text}%`;
  };
  /** An error in the words of the page. The technical message stays in the console. */
  const errorText = (error) => {
    const known = error instanceof LabError && dictionary[`error.${error.code}`] !== undefined;
    if (!known) console.error(error);
    return known ? t(`error.${error.code}`, error.params) : t('error.unexpected');
  };
  return { lang, t, percent, errorText };
}

export async function loadTranslator(lang = document.documentElement.lang) {
  const known = lang === 'ru' ? 'ru' : 'en';
  const { default: dictionary } = await import(`./locales/${known}.js`);
  return createTranslator(known, dictionary);
}
