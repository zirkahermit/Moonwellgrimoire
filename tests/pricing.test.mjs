import test from 'node:test';
import assert from 'node:assert/strict';
import {priceSelection, normaliseSelection, BOOK_IDS, money} from '../dist/assets/pricing.mjs';

test('the agreed retail and bundle prices apply to unique books', () => {
  const expected = [0, 1997, 3994, 4797, 6794, 6997];
  for (let n = 0; n <= 5; n++) assert.equal(priceSelection(BOOK_IDS.slice(0,n)).total, expected[n]);
});
test('every possible three-book combination receives the same bundle price', () => {
  for (let a=0;a<5;a++) for (let b=a+1;b<5;b++) for (let c=b+1;c<5;c++) {
    assert.equal(priceSelection([BOOK_IDS[a],BOOK_IDS[b],BOOK_IDS[c]]).total, 4797);
  }
});
test('four-book shoppers see the agreed EUR 2.03 completion offer', () => {
  for (const excluded of BOOK_IDS) {
    const p = priceSelection(BOOK_IDS.filter(id=>id!==excluded));
    assert.equal(p.total,6794); assert.equal(p.upgrade,203);
    assert.equal(priceSelection([...p.ids,excluded]).total-p.total,p.upgrade);
  }
});
test('duplicates and unrecognised stored data cannot change prices', () => {
  assert.deepEqual(normaliseSelection(null),[]);
  assert.equal(priceSelection(['science','science','arbitrary',null]).total,1997);
  assert.equal(priceSelection([...BOOK_IDS,...BOOK_IDS]).total,6997);
  assert.equal(priceSelection(BOOK_IDS).saving,2988);
});
test('currency formatting keeps integer cents', () => {
  assert.equal(money(203),'€2.03'); assert.equal(money(6997),'€69.97');
  assert.throws(()=>money(2.03),TypeError);
});
