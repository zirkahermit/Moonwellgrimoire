import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {setup} from './helpers/shop.mjs';
import {giftCustomerKey,reserveWelcomeGift} from '../src/gift-ledger.mjs';

const UID='MoonwellWelcomeBooking12345';
async function paidBook(h,email,ids=['science'],cookie){
  const p=await h.checkout(ids,cookie);p.session.customer_details={email};h.pay(p.session);
  assert.equal((await h.event(p.session)).status,200);
  const order=await(await h.call('/api/orders?session_id='+p.session.id,{cookie:p.cookie})).json();
  return {...p,order};
}
async function paidSession(h,email,uid=UID,id='pi_WelcomeSession',overrides={}){
  const intent={id,livemode:false,amount:4900,amount_received:4900,currency:'eur',status:'succeeded',metadata:{eventTypeId:'8270854',bookerEmail:email},latest_charge:{id:'ch_welcome',amount:4900,amount_refunded:0,refunded:false,paid:true}};
  h.sessionIntents.set(id,intent);
  const event={triggerEvent:'BOOKING_PAID',payload:{eventTypeId:8270854,organizer:{id:3339530,username:'zirka-hermit'},uid,status:'ACCEPTED',price:4900,currency:'EUR',attendees:[{email}],metadata:{externalId:id,bookerEmail:email},...overrides}};
  const signature=createHmac('sha256',h.env.CAL_WEBHOOK_SECRET).update(JSON.stringify(event)).digest('hex');
  const response=await h.call('/api/cal/webhook',{method:'POST',headers:{'X-Cal-Signature-256':signature},body:event});
  return {response,intent};
}
function count(h){return h.DB.sql.prepare('SELECT COUNT(*) AS n FROM welcome_gift_awards').get().n;}

test('two book payments with the same normalised email unlock one welcome pack across different browsers',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());
  const first=await paidBook(h,'Reader+moon@Example.invalid');h.advance(2);
  const next=await paidBook(h,' reader+moon@example.invalid ',['hecate']);
  assert.equal(first.order.giftStatus,'first_purchase');assert.equal(first.order.gifts.length,3);
  assert.equal(next.order.giftStatus,'already_unlocked');assert.deepEqual(next.order.gifts,[]);assert.equal(next.order.books.length,1);assert.equal(count(h),1);
  const library=await(await h.call('/api/my-library',{cookie:next.cookie})).json();
  assert.equal(library.orders.length,1,'Sharing an email never opens another order or invoice.');assert.equal(library.welcomeGifts.length,3);
  for(const gift of library.welcomeGifts)assert.equal((await h.call(gift.url,{cookie:next.cookie})).status,200);
  assert.equal((await h.call('/api/orders?session_id='+first.session.id,{cookie:next.cookie})).status,404);
});

test('a session first and a book later share the same single welcome award',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());assert.equal((await paidSession(h,'same@example.invalid')).response.status,200);
  h.advance(2);const book=await paidBook(h,'SAME@example.invalid');
  assert.equal(book.order.giftStatus,'already_unlocked');assert.deepEqual(book.order.gifts,[]);assert.equal(count(h),1);
  assert.equal(h.DB.sql.prepare('SELECT qualifying_kind FROM welcome_gift_awards').get().qualifying_kind,'session');
  const gifts=await(await h.call('/api/my-gifts',{cookie:book.cookie})).json();assert.equal(gifts.gifts.length,3);
});

test('a book first and later paid sessions reopen the existing pack without issuing another award',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());await paidBook(h,'same@example.invalid');h.advance(2);
  assert.equal((await paidSession(h,'same@example.invalid')).response.status,200);
  const r=await h.call('/api/session-gifts',{method:'POST',body:{uid:UID}}),d=await r.json();
  assert.equal(r.status,200);assert.equal(d.giftStatus,'already_unlocked');assert.equal(d.gifts.length,3);assert.equal(count(h),1);
  const cookie=r.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await h.call(d.gifts[0].url,{cookie})).status,200);
  assert.equal((await paidSession(h,'same@example.invalid','AnotherWelcomeBookingUID12','pi_WelcomeAgain')).response.status,200);assert.equal(count(h),1);
});

test('an earlier payment arriving later changes the qualifying purchase without creating a second award',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());const now=Math.floor(Date.now()/1000),key=await giftCustomerKey('customer@example.invalid',h.env);
  await Promise.all(['order','session','workshop'].map((kind,i)=>reserveWelcomeGift(h.env,{customerHash:key,kind,reference:'private-source-'+i,paymentIntent:'pi_Proof'+i,paidAt:now-i},now)));
  assert.equal(count(h),1);const award=h.DB.sql.prepare('SELECT * FROM welcome_gift_awards').get();assert.equal(award.qualifying_kind,'workshop');assert.equal(award.paid_at,now-2);
  assert.notEqual(award.customer_hash,'customer@example.invalid');assert.doesNotMatch(JSON.stringify(award),/@example/);
});

test('different payment emails qualify independently and browser data never substitutes for payment identity',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());const first=await paidBook(h,'one@example.invalid');
  const other=await paidBook(h,'two@example.invalid',['hecate'],first.cookie);assert.equal(other.order.giftStatus,'first_purchase');assert.equal(count(h),2);
  const p=await h.checkout(['seven'],undefined,undefined,{customerEmail:'one@example.invalid',giftEligible:true});
  assert.equal(count(h),2);assert.equal((await h.call('/api/my-gifts')).status,200);assert.deepEqual((await(await h.call('/api/my-gifts')).json()).gifts,[]);
});

test('a full refund revokes welcome downloads while keeping the once-only award history',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());const first=await paidBook(h,'refund@example.invalid');
  first.session.payment_intent.latest_charge.refunded=true;
  assert.equal((await h.call(first.order.gifts[0].url,{cookie:first.cookie})).status,403);
  const later=await paidBook(h,'refund@example.invalid',['hecate']);assert.equal(later.order.giftStatus,'already_unlocked');assert.equal(count(h),1);
  assert.deepEqual((await(await h.call('/api/my-gifts',{cookie:later.cookie})).json()).gifts,[]);
});

test('a paid Cal event with inconsistent payment email cannot consume or unlock a welcome pack',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());
  const p=await paidSession(h,'legitimate@example.invalid',UID,'pi_Mismatched',{attendees:[{email:'different@example.invalid'}]});
  assert.equal(p.response.status,409);assert.equal(count(h),0);
});

test('missing verified payment email never falls back to a browser-based welcome award',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());const p=await h.checkout();p.session.customer_details=null;h.pay(p.session);
  assert.equal((await h.event(p.session)).status,200);
  const order=await(await h.call('/api/orders?session_id='+p.session.id,{cookie:p.cookie})).json();
  assert.equal(order.books.length,1);assert.equal(order.giftStatus,'pending_details');assert.deepEqual(order.gifts,[]);assert.equal(count(h),0);
});
