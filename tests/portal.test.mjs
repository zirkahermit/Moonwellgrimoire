import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,SignJWT,createLocalJWKSet,exportJWK} from 'jose';
import {setup} from './helpers/shop.mjs';
import {requireAdmin,dashboard} from '../src/admin.mjs';
import {promotionAdmin,closePromotion,expireDuePromotions,livePrice} from '../src/promotions.mjs';
import {PRACTICAL_IDS} from '../dist/assets/pricing.mjs';

const origin='https://moonwellgrimoire.com';
function portal(h){
 h.env.COMMERCE_PORTAL_ENABLED='true';
 h.env.STRIPE_LIVE_COUPONS=Object.fromEntries([10,30,50].map(p=>[p,Object.fromEntries([1,2,3,4,5].map(n=>[n,`moonwell_live_${p}_${n}_eur_v1`]))]));
 return Math.floor(Date.now()/1000);
}
function command(data,site=origin){return new Request(origin+'/api/admin/promotions',{method:'POST',headers:{Origin:site,'Content-Type':'application/json'},body:JSON.stringify(data)});}
async function start(h,now,percent=50,minutes=60){return (await promotionAdmin(command({action:'start',name:'Test live',percent,minutes}),h.env,h.stripe,now)).json();}

test('owner access checks signature, issuer, audience, expiry and owner instead of trusting a header',async()=>{
 const {privateKey,publicKey}=await generateKeyPair('RS256');const pub=await exportJWK(publicKey);pub.kid='local-owner-key';
 const keys=createLocalJWKSet({keys:[pub]});const now=Math.floor(Date.now()/1000);
 const env={ADMIN_ACCESS_ISSUER:'https://moonwell-test.cloudflareaccess.com',ADMIN_ACCESS_AUD:'a'.repeat(64),ADMIN_OWNER_EMAIL:'owner@example.invalid'};
 const token=async(payload={},opts={})=>new SignJWT({email:'owner@example.invalid',...payload}).setProtectedHeader({alg:'RS256',kid:pub.kid}).setSubject('owner-local').setIssuer(opts.issuer||env.ADMIN_ACCESS_ISSUER).setAudience(opts.audience||env.ADMIN_ACCESS_AUD).setIssuedAt(now).setExpirationTime(opts.exp||now+60).sign(privateKey);
 const req=t=>new Request(origin+'/api/admin/dashboard',{headers:{'Cf-Access-Jwt-Assertion':t}});
 assert.equal(await requireAdmin(req(await token()),env,now,keys),'owner-local');
 for(const value of [await token({email:'other@example.invalid'}),await token({}, {audience:'b'.repeat(64)}),await token({}, {issuer:'https://attacker.example'}),await token({}, {exp:now-60}),(await token()).slice(0,-5)+'xxxxx'])await assert.rejects(()=>requireAdmin(req(value),env,now,keys),e=>e.status===403);
 await assert.rejects(()=>requireAdmin(new Request(origin+'/admin/'),env,now,keys),e=>e.status===401);
});

test('private HTML and administrative APIs fail closed without a configured signed owner session',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());
 for(const p of ['/admin/','/admin','/admin/data','/api/admin/dashboard','/api/admin/promotions'])assert.equal((await h.call(p)).status,503);
});

test('live checkout uses the full retail base, exact cents and a single non-stacking coupon for all selections',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());const now=portal(h),cookie=await h.newBuyer();
 for(const percent of [10,30,50]){
  const {promotion}=await start(h,now,percent);
  for(let mask=1;mask<32;mask++){
   const ids=PRACTICAL_IDS.filter((_,i)=>mask&(1<<i));
   const p=await h.checkout(ids,cookie,undefined,{offerCode:'LIVE'+percent,promotionId:promotion.id,amount:1});
   assert.equal(p.response.status,200);assert.equal(p.session.amount_total,Math.round(ids.length*1997*(100-percent)/100));
   assert.equal(h.createCalls.at(-1).params.discounts.length,1);
   assert.equal(h.createCalls.at(-1).params.metadata.promotion_id,promotion.id);
  }
  let closed;for(let n=0;n<5;n++){closed=await closePromotion(promotion.id,h.env,h.stripe,now+1);if(closed.closed)break;}assert.equal(closed.closed,true);
 }
 assert.equal(livePrice(1997,50),999);assert.equal(livePrice(9985,50),4993);
});

test('live codes keep their original practical-guide scope and cannot replace the deity bundle',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());const now=portal(h);const {promotion}=await start(h,now);
 for(const books of [['hecate'],['science','hecate'],['hecate','selene','artemis']]){
  const result=await h.checkout(books,undefined,undefined,{offerCode:'LIVE50',promotionId:promotion.id});
  assert.equal(result.response.status,400);assert.equal(result.data.error,'live_offer_not_available_for_collection');
 }
 assert.equal(h.createCalls.length,0);
});

test('expired, mismatched and closed live codes cannot start a checkout or be reused for a later live',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());const now=portal(h);const {promotion}=await start(h,now,50,1);
 assert.equal((await h.checkout(['science'],undefined,undefined,{offerCode:'LIVE10',promotionId:promotion.id})).response.status,409);
 assert.equal((await h.checkout(['science'],undefined,undefined,{offerCode:'LIVE50',promotionId:crypto.randomUUID()})).response.status,409);
 h.advance(61);
 assert.equal((await h.checkout(['science'],undefined,undefined,{offerCode:'LIVE50',promotionId:promotion.id})).response.status,409);
 await expireDuePromotions(h.env,h.stripe,now+61);
 const next=await start(h,now+61,50,1);
 assert.notEqual(next.promotion.id,promotion.id);
 assert.equal((await h.checkout(['science'],undefined,undefined,{offerCode:'LIVE50',promotionId:promotion.id})).response.status,409);
});

test('ending a live expires open sessions, preserves paid purchases and keeps closure pending after an API failure',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());const now=portal(h);const {promotion}=await start(h,now);
 const open=await h.checkout(['science'],undefined,undefined,{offerCode:'LIVE50',promotionId:promotion.id});
 const paid=await h.checkout(['candles'],undefined,undefined,{offerCode:'LIVE50',promotionId:promotion.id});h.pay(paid.session);await h.event(paid.session);
 h.stripe.failExpire=true;
 assert.deepEqual(await closePromotion(promotion.id,h.env,h.stripe,now+2),{closed:false,pending:1});
 assert.equal((await h.checkout(['science'],undefined,undefined,{offerCode:'LIVE50',promotionId:promotion.id})).response.status,409);
 await assert.rejects(()=>start(h,now+2),e=>e.status===409);
 h.stripe.failExpire=false;assert.equal((await closePromotion(promotion.id,h.env,h.stripe,now+3)).closed,true);
 assert.equal(h.sessions.get(open.session.id).status,'expired');
 const available=await h.call('/api/orders?session_id='+paid.session.id,{cookie:paid.cookie});assert.equal((await available.json()).books.length,1);
});

test('an in-flight live checkout is expired if the owner closes its promotion before creation returns',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());const now=portal(h);const {promotion}=await start(h,now);
 h.stripe.onCreate=async()=>{await h.env.DB.prepare("UPDATE live_promotions SET state='closed',closed_at=? WHERE id=?").bind(now,promotion.id).run();};
 const p=await h.checkout(['science'],undefined,undefined,{offerCode:'LIVE50',promotionId:promotion.id});
 assert.equal(p.response.status,409);assert.equal([...h.sessions.values()][0].status,'expired');
});

test('promotion controls validate limits and origin, and concurrent starts cannot leave two offers active',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());const now=portal(h);
 await assert.rejects(()=>promotionAdmin(command({action:'start',name:'Live',percent:50,minutes:60},'https://elsewhere.example'),h.env,h.stripe,now),e=>e.status===403);
 for(const [percent,minutes] of [[100,60],[50,0],[50,241]])await assert.rejects(()=>start(h,now,percent,minutes),e=>e.status===400);
 const results=await Promise.allSettled([start(h,now),start(h,now)]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(h.DB.sql.prepare("SELECT COUNT(*) AS n FROM live_promotions WHERE state='active'").get().n,1);
});

test('the customer library unifies owned and restored orders without exposing other browsers or private invoice fields',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());portal(h);
 const one=await h.checkout();h.pay(one.session);await h.event(one.session);
 const two=await h.checkout(['candles'],one.cookie);h.pay(two.session);await h.event(two.session);
 const other=await h.checkout(['kitchen']);h.pay(other.session);await h.event(other.session);
 const r=await h.call('/api/my-library',{cookie:one.cookie});const d=await r.json();
 assert.equal(d.orders.length,2);assert.equal(d.orders.flatMap(x=>x.books).length,2);
 assert.doesNotMatch(JSON.stringify(d),/Private invoice address|stripe_params|buyer_hash/);
 const fresh=await h.newBuyer();assert.equal((await(await h.call('/api/my-library',{cookie:fresh})).json()).orders.length,0);
 const capability=(await(await h.call('/api/orders?session_id='+one.session.id,{cookie:one.cookie})).json()).accessUrl;
 const restore=await h.call('/api/order-access',{method:'POST',cookie:fresh,body:{token:new URL(capability).hash.slice(1)}});assert.equal(restore.status,200);
 assert.equal((await(await h.call('/api/my-library',{cookie:fresh})).json()).orders.length,1);
});

test('the private report counts paid live revenue separately and excludes uncompleted checkouts',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());const now=portal(h);const {promotion}=await start(h,now);
 const paid=await h.checkout(['science'],undefined,undefined,{offerCode:'LIVE50',promotionId:promotion.id});h.pay(paid.session);await h.event(paid.session);
 await h.checkout(['science']);
 const data=await(await dashboard(new Request(origin+'/api/admin/dashboard'),h.env,now+10)).json();
 assert.equal(data.paidOrders,1);assert.equal(data.paidCents,999);assert.equal(data.promotions[0].paid_cents,999);
 assert.doesNotMatch(JSON.stringify(data),/stripe_params|Private invoice address|owner@example/);
});
