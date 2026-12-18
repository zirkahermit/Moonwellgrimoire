import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers/shop.mjs';
import {queueEmail,flushEmail,openDelivery} from '../src/transactional-email.mjs';
const NOW=1797595200;
function mailShop(t){const h=setup();t.after(()=>h.DB.sql.close());h.env.MAILERSEND_API_TOKEN='local-mailer-token';return h;}
test('payment webhook durably queues one encrypted access email, including repeated events',async t=>{
 const h=mailShop(t),p=await h.checkout();h.pay(p.session);
 const eventId='evt_email';assert.equal((await h.event(p.session,undefined,eventId)).status,200);
 assert.equal((await h.event(p.session,undefined,eventId)).status,200);
 await h.event(p.session);
 const list=h.DB.sql.prepare('SELECT * FROM transactional_email').all();assert.equal(list.length,1);
 assert.ok(!list[0].payload.includes(p.session.customer_details.email));assert.ok(!list[0].payload.includes('/access/'));
 const payload=await openDelivery(list[0].payload,h.env);assert.equal(payload.to,p.session.customer_details.email);assert.match(payload.text,/https:\/\/moonwellgrimoire.com\/access\/#/);
});
test('only confirmed paid payments queue book delivery',async t=>{
 const h=mailShop(t),p=await h.checkout();await h.event(p.session);assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM transactional_email').get().n,0);
});
test('successful sends clear the encrypted payload and retries do not duplicate an accepted email',async t=>{
 const h=mailShop(t);await queueEmail(h.env,{id:'test1',to:'owner@example.invalid',subject:'Check',text:'Private link'},NOW);
 let calls=0;const fetcher=async(url,options)=>{calls++;assert.equal(url,'https://api.mailersend.com/v1/email');const input=JSON.parse(options.body);assert.equal(input.from.email,'orders@moonwellgrimoire.com');assert.equal(input.to.length,1);assert.equal(input.settings.track_clicks,false);return new Response(null,{status:202,headers:{'x-message-id':'provider1'}});};
 assert.equal((await flushEmail(h.env,NOW,{fetcher})).sent,1);await flushEmail(h.env,NOW+120,{fetcher});assert.equal(calls,1);
 const row=h.DB.sql.prepare('SELECT * FROM transactional_email').get();assert.equal(row.state,'sent');assert.equal(row.payload,null);assert.equal(row.message_id,'provider1');
});
test('provider failures use a bounded retry schedule and credential rejection is visible',async t=>{
 const h=mailShop(t);await queueEmail(h.env,{id:'retry',to:'owner@example.invalid',subject:'Check',text:'Body'},NOW);
 await flushEmail(h.env,NOW,{fetcher:async()=>new Response(null,{status:429})});let row=h.DB.sql.prepare('SELECT * FROM transactional_email').get();assert.equal(row.state,'pending');assert.equal(row.next_attempt,NOW+60);
 await flushEmail(h.env,NOW+60,{fetcher:async()=>new Response(null,{status:403})});row=h.DB.sql.prepare('SELECT * FROM transactional_email').get();assert.equal(row.state,'failed');assert.equal(row.last_status,403);
});
test('paused provider messages are retained once without repeated sending',async t=>{
 const h=mailShop(t);await queueEmail(h.env,{id:'paused',to:'owner@example.invalid',subject:'Check',text:'Body'},NOW);
 let calls=0;const fetcher=async()=>{calls++;return new Response(null,{status:202,headers:{'x-message-id':'paused1','x-send-paused':'true'}});};
 assert.equal((await flushEmail(h.env,NOW,{fetcher})).sent,0);await flushEmail(h.env,NOW+86400,{fetcher});assert.equal(calls,1);assert.equal(h.DB.sql.prepare('SELECT state FROM transactional_email').get().state,'paused');
});
test('parallel queue processors acquire a single active lease',async t=>{
 const h=mailShop(t);await queueEmail(h.env,{id:'concurrent',to:'owner@example.invalid',subject:'Check',text:'Body'},NOW);
 let calls=0;const fetcher=async()=>{calls++;return new Response(null,{status:202,headers:{'x-message-id':'one'}});};
 await Promise.all([flushEmail(h.env,NOW,{fetcher}),flushEmail(h.env,NOW,{fetcher})]);assert.equal(calls,1);
});
