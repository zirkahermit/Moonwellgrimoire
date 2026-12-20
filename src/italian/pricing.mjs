export const SINGLE_CENTS = 1997;
export const THREE_CENTS = 4797;
export const FIVE_CENTS = 6997;
export const PRACTICAL_IDS = Object.freeze(['science', 'candles', 'kitchen', 'beauty', 'seven']);
export const DEITY_IDS = Object.freeze(["hecate", "selene", "ares", "hermes", "zeus", "aphrodite", "cronus", "helios", "athena", "artemis"]);
export const DEITY_SINGLE_CENTS = 1111;
export const DEITY_THREE_CENTS = 2666;
export const BOOK_IDS = Object.freeze([...PRACTICAL_IDS,...DEITY_IDS]);

export function singlePrice(id) {
  if (PRACTICAL_IDS.includes(id)) return SINGLE_CENTS;
  if (DEITY_IDS.includes(id)) return DEITY_SINGLE_CENTS;
  throw new RangeError('Unknown book');
}

export function normaliseSelection(value) {
  return [...new Set(Array.isArray(value) ? value.filter(id => BOOK_IDS.includes(id)) : [])];
}

export function priceSelection(value) {
  const ids = normaliseSelection(value);
  const count = ids.length;
  const practicalCount=ids.filter(id=>PRACTICAL_IDS.includes(id)).length;
  const deityCount=count-practicalCount;
  const deityBundles=Math.floor(deityCount/3);
  const practicalRegular=practicalCount*SINGLE_CENTS;
  const practicalTotal=practicalCount===5?FIVE_CENTS:practicalCount>=3?THREE_CENTS+(practicalCount-3)*SINGLE_CENTS:practicalRegular;
  const deityRegular=deityCount*DEITY_SINGLE_CENTS;
  const deityTotal=deityBundles*DEITY_THREE_CENTS+(deityCount%3)*DEITY_SINGLE_CENTS;
  const regular=practicalRegular+deityRegular,total=practicalTotal+deityTotal;
  return {ids,count,regular,total,saving:regular-total,upgrade:practicalCount===4?FIVE_CENTS-practicalTotal:null,
    practicalCount,practicalTotal,practicalSaving:practicalRegular-practicalTotal,
    deityCount,deityBundles,deityTotal,deitySaving:deityRegular-deityTotal};
}

export function money(cents) {
  if (!Number.isInteger(cents)) throw new TypeError('Money must be expressed in integer cents.');
  return new Intl.NumberFormat('it-IT', {style:'currency', currency:'EUR'}).format(cents / 100);
}
