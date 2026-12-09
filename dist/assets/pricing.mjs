export const SINGLE_CENTS = 1997;
export const THREE_CENTS = 4797;
export const FIVE_CENTS = 6997;
export const BOOK_IDS = Object.freeze(['science', 'candles', 'kitchen', 'beauty', 'seven']);

export function normaliseSelection(value) {
  return [...new Set(Array.isArray(value) ? value.filter(id => BOOK_IDS.includes(id)) : [])];
}

export function priceSelection(value) {
  const ids = normaliseSelection(value);
  const count = ids.length;
  const regular = count * SINGLE_CENTS;
  const total = count === 5 ? FIVE_CENTS : count >= 3 ? THREE_CENTS + (count - 3) * SINGLE_CENTS : regular;
  return {ids, count, regular, total, saving: regular - total, upgrade: count === 4 ? FIVE_CENTS - total : null};
}

export function money(cents) {
  if (!Number.isInteger(cents)) throw new TypeError('Money must be expressed in integer cents.');
  return new Intl.NumberFormat('en-IE', {style:'currency', currency:'EUR'}).format(cents / 100);
}
