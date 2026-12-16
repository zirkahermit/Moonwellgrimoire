import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setup} from './helpers/shop.mjs';
import GIFTS from '../data/gifts.json' with {type:'json'};

const ORIGIN='https://moonwellgrimoire.com';
const UID='r4ndomPrivateBookingUID12';
function calIntent(h,overrides={}){
  const p={id:'pi_MoonwellSessionTest',livemode:false,amount:4900,amount_received:4900,currency:'eur',status:'succeeded',latest_charge:{id:'ch_cal',amount:4900,amount_refunded:0,refunded:false,paid:true},...overrides};
  h.sessionIntents.set(p.id,p);return p;
}
function calEvent(overrides={}){return {triggerEvent:'BOOKING_PAID',createdAt:new Date().toISOString(),payload:{eventTypeId:8270854,organizer:{id:3339530,username:'zirka-hermit'},uid:UID,bookingId:123,price:4900,currency:'EUR',status:'ACCEPTED',metadata:{externalId:'pi_MoonwellSessionTest'},attendees:[{email:'private@example.invalid',name:'Private test attendee'}],responses:{notes:'Sensitive preparation text'},...overrides}};}
async function calWebhook(h,event,signature){const body=JSON.stringify(event);return h.call('/api/cal/webhook',{method:'POST',body:event,headers:{'X-Cal-Signature-256':signature||createHmac('sha256',h.env.CAL_WEBHOOK_SECRET).update(body).digest('hex')}});}
function access(h,uid=UID,cookie){return h.call('/api/session-gifts',{method:'POST',cookie,body:{uid}});}

test('each new customer receives the same three first-purchase gifts without changing its invoice total',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());
  for(const ids of [['science'],['hecate'],['hecate','selene','artemis'],['science','candles','seven'],['science','hecate']]){
    const p=await h.checkout(ids),amount=p.session.amount_total;h.pay(p.session);
    const order=await(await h.call('/api/orders?session_id='+p.session.id,{cookie:p.cookie})).json();
    assert.equal(order.total,amount);assert.deepEqual(order.gifts.map(g=>g.id),GIFTS.map(g=>g.id));
    assert.deepEqual(new Set(order.books.map(b=>b.id)),new Set(ids));
    for(const gift of order.gifts){const f=await h.call(gift.url,{cookie:p.cookie});assert.equal(f.status,200);assert.match(await f.text(),/gifts\/Moonwell-Grimoire-/);assert.equal(f.headers.get('Cache-Control'),'private, no-store');}
  }
});

test('gift links require confirmed payment, expire, and remain bound to the paid order browser',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());const p=await h.checkout();
  let order=await(await h.call('/api/orders?session_id='+p.session.id,{cookie:p.cookie})).json();assert.deepEqual(order.gifts,[]);
  h.pay(p.session);order=await(await h.call('/api/orders?session_id='+p.session.id,{cookie:p.cookie})).json();const g=order.gifts[0];
  assert.equal((await h.call(g.url)).status,401);assert.equal((await h.call(g.url,{cookie:await h.newBuyer()})).status,403);
  assert.equal((await h.call(g.url.replace('/api/gifts/','/api/download/'),{cookie:p.cookie})).status,404);
  h.advance(901);assert.equal((await h.call(g.url,{cookie:p.cookie})).status,401);
});

test('an invoice recovery restores gifts with the particular order and full refunds revoke existing gift URLs',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());const p=await h.checkout(['hecate']);h.pay(p.session);
  const order=await(await h.call('/api/orders?session_id='+p.session.id,{cookie:p.cookie})).json();
  const recovered=await h.call('/api/order-access',{method:'POST',body:{token:new URL(order.accessUrl).hash.slice(1)}});assert.equal(recovered.status,200);
  const cookie=recovered.headers.get('Set-Cookie').split(';')[0];
  const restored=await(await h.call('/api/orders?session_id='+p.session.id,{cookie})).json();assert.equal(restored.gifts.length,3);
  p.session.payment_intent.latest_charge.refunded=true;p.session.payment_intent.latest_charge.amount_refunded=p.session.amount_total;
  assert.equal((await h.call(restored.gifts[0].url,{cookie})).status,403);
});

test('a browser redirect, email or booking integer cannot authorize session gifts',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());
  const r=await access(h);assert.equal(r.status,202);assert.deepEqual((await r.json()).gifts,[]);
  for(const uid of ['123','buyer@example.invalid','../books/science',''])assert.equal((await access(h,uid)).status,400);
  assert.equal((await h.call('/api/session-gifts',{method:'POST',origin:'https://other.invalid',body:{uid:UID}})).status,403);
  assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM session_gifts').get().n,0);
});

test('only a signed paid Moonwell Cal event with an independently verified Stripe payment grants gifts',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());calIntent(h);
  assert.equal((await calWebhook(h,calEvent(),'0'.repeat(64))).status,400);
  assert.equal((await calWebhook(h,calEvent({eventTypeId:123}))).status,200);assert.equal((await access(h)).status,202);
  for(const change of [{organizer:{id:123,username:'other'}},{price:1},{status:'PENDING'},{currency:'USD'}])assert.equal((await calWebhook(h,calEvent(change))).status,409);
  assert.equal((await calWebhook(h,calEvent())).status,200);assert.equal((await calWebhook(h,calEvent())).status,200);
  assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM session_gifts').get().n,1);
  const r=await access(h);assert.equal(r.status,200);const d=await r.json();assert.equal(d.state,'paid');assert.equal(d.gifts.length,3);
  const cookie=r.headers.get('Set-Cookie').split(';')[0];
  for(const g of d.gifts){assert.equal((await h.call(g.url,{cookie})).status,200);assert.equal((await h.call(g.url,{cookie:await h.newBuyer()})).status,403);}
  const row=h.DB.sql.prepare('SELECT * FROM session_gifts').get();assert.notEqual(row.uid_hash,UID);
  assert.doesNotMatch(JSON.stringify(row),/private@example|Private test|Sensitive preparation/);
  assert.equal((await h.call('/api/orders?session_id=cs_test_notowned',{cookie})).status,404);
});

test('unpaid, wrong-mode and wrong-amount Stripe intents cannot authorize session gifts',async t=>{
  for(const changes of [{status:'requires_payment_method'},{amount:100},{currency:'usd'},{livemode:true},{amount_received:0},{latest_charge:null}]){
    const h=setup();t.after(()=>h.DB.sql.close());calIntent(h,changes);const r=await calWebhook(h,calEvent());assert.ok([403,409].includes(r.status));assert.equal((await access(h)).status,202);
  }
});

test('session gift URLs expire and a full Stripe refund revokes access before any refund webhook arrives',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());const p=calIntent(h);await calWebhook(h,calEvent());
  const r=await access(h),d=await r.json(),cookie=r.headers.get('Set-Cookie').split(';')[0];
  h.advance(901);assert.equal((await h.call(d.gifts[0].url,{cookie})).status,401);
  const refreshed=await(await access(h,UID,cookie)).json();p.latest_charge.refunded=true;p.latest_charge.amount_refunded=4900;
  assert.equal((await h.call(refreshed.gifts[0].url,{cookie})).status,403);assert.equal((await access(h,UID,cookie)).status,403);
  assert.equal(h.DB.sql.prepare('SELECT state FROM session_gifts').get().state,'refunded');
});

test('gift presentation uses declared estimates and every book retains genuine contents and samples',()=>{
  const page=readFileSync('dist/gifts/index.html','utf8');assert.match(page,/publisher estimates/);assert.match(page,/<del>€30.91<\/del>/);
  for(const g of GIFTS){assert.ok(page.includes(g.title));assert.ok(page.includes(`<del>€${(g.valueCents/100).toFixed(2)}</del>`));}
  const books=JSON.parse(readFileSync('data/books.json','utf8'));
  for(const b of books){const html=readFileSync(`dist/books/${b.slug}/index.html`,'utf8');assert.match(html,/<section class="section book-sales-section">/);assert.match(html,/<aside class="first-practice">/);assert.ok(html.includes(`/assets/previews/${b.id}/sample.pdf`));assert.ok(html.includes(`/assets/contents/${b.id}/contents.pdf`));}
  const html=readFileSync('dist/session-gifts/index.html','utf8');assert.match(html,/noindex,nofollow/);assert.ok(!html.includes('application/ld+json'));assert.ok(!html.includes('src="/assets/app.mjs"'));
  assert.ok(!readFileSync('dist/sitemap.xml','utf8').includes('/session-gifts/'));
});
