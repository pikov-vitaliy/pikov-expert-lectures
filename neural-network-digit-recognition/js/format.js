/** The decimal sign belongs to the language of the page. Outside a page (tests, scripts) it is a point. */
const SIGN = globalThis.document?.documentElement.lang === 'ru' ? ',' : '.';
const NOTHING = '–';

const localize = (text) => text.replace('.', SIGN).replaceAll('-', '−');
const isZero = (value, digits) => Number(Math.abs(value).toFixed(digits)) === 0;

/** Fixed digits and a true minus sign. What rounds to zero has no sign. */
export function fixed(value, digits = 2) {
  if (!Number.isFinite(value)) return NOTHING;
  return localize((isZero(value, digits) ? 0 : value).toFixed(digits));
}

export function signed(value, digits = 2) {
  return value > 0 && Number.isFinite(value) && !isZero(value, digits) ? `+${fixed(value, digits)}` : fixed(value, digits);
}

/** Tiny values keep their size instead of turning into 0.000000. */
export function precise(value, digits = 6) {
  if (Number.isFinite(value) && value !== 0 && Math.abs(value) < 10 ** -digits * 5) return localize(value.toExponential(3));
  return fixed(value, digits);
}

/** For a number the reader is going to calculate with: a fixed count of digits that mean something, however small it is. */
export function significant(value, digits) {
  return Number.isFinite(value) ? localize(value.toPrecision(digits)) : NOTHING;
}
