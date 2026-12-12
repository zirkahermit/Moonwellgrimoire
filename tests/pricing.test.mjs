import test from 'node:test';
import assert from 'node:assert/strict';
import {priceSelection, normaliseSelection, BOOK_IDS, PRACTICAL_IDS, DEITY_IDS, singlePrice, money} from '../dist/assets/pricing.mjs';

test('the agreed retail and bundle prices apply to unique books', () => {
  const expected = [0, 1997, 3994, 4797, 6794, 6997];
  for (let n = 0; n <= 5; n++) assert.equal(priceSelection(PRACTICAL_IDS.slice(0,n)).total, expected[n]);
});
test('every possible three-book combination receives the same bundle price', () => {
  for (let a=0;a<5;a++) for (let b=a+1;b<5;b++) for (let c=b+1;c<5;c++) {
    assert.equal(priceSelection([PRACTICAL_IDS[a],PRACTICAL_IDS[b],PRACTICAL_IDS[c]]).total, 4797);
  }
});
test('four-book shoppers see the agreed EUR 2.03 completion offer', () => {
  for (const excluded of PRACTICAL_IDS) {
    const p = priceSelection(PRACTICAL_IDS.filter(id=>id!==excluded));
    assert.equal(p.total,6794); assert.equal(p.upgrade,203);
    assert.equal(priceSelection([...p.ids,excluded]).total-p.total,p.upgrade);
  }
});
test('duplicates and unrecognised stored data cannot change prices', () => {
  assert.deepEqual(normaliseSelection(null),[]);
  assert.equal(priceSelection(['science','science','arbitrary',null]).total,1997);
  assert.equal(priceSelection([...PRACTICAL_IDS,...PRACTICAL_IDS]).total,6997);
  assert.equal(priceSelection(PRACTICAL_IDS).saving,2988);
});

test('all 120 distinct deity triples cost EUR 26.66', () => {
  let checked=0;
  for(let a=0;a<10;a++)for(let b=a+1;b<10;b++)for(let c=b+1;c<10;c++){
    const p=priceSelection([DEITY_IDS[a],DEITY_IDS[b],DEITY_IDS[c]]);
    assert.equal(p.total,2666);assert.equal(p.regular,3333);assert.equal(p.saving,667);checked++;
  }
  assert.equal(checked,120);
});

test('deity bundles repeat in groups of three while remaining volumes stay at EUR 11.11', () => {
  const totals=[0,1111,2222,2666,3777,4888,5332,6443,7554,7998,9109];
  for(let n=0;n<=10;n++)assert.equal(priceSelection(DEITY_IDS.slice(0,n)).total,totals[n]);
  assert.equal(priceSelection(['hecate','hecate','selene']).total,2222);
});

test('every mixed collection count preserves both sets of agreed prices', () => {
  for(let p=0;p<=5;p++)for(let d=0;d<=10;d++){
    const quote=priceSelection([...PRACTICAL_IDS.slice(0,p),...DEITY_IDS.slice(0,d)]);
    assert.equal(quote.total,priceSelection(PRACTICAL_IDS.slice(0,p)).total+priceSelection(DEITY_IDS.slice(0,d)).total);
    assert.equal(quote.regular,[...PRACTICAL_IDS.slice(0,p),...DEITY_IDS.slice(0,d)].reduce((sum,id)=>sum+singlePrice(id),0));
    assert.equal(quote.upgrade,p===4?203:null);
  }
  assert.equal(priceSelection(BOOK_IDS).total,16106);
});
test('currency formatting keeps integer cents', () => {
  assert.equal(money(203),'€2.03'); assert.equal(money(6997),'€69.97');
  assert.throws(()=>money(2.03),TypeError);
});
