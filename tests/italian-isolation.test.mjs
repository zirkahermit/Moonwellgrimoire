import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {italianSql,italianDatabase} from '../src/italian/namespace.mjs';
import {quoteBooks,shopConfig,beginCheckout,orderStatus,downloadBook,webhook} from '../src/italian/commerce.mjs';
import {giftCardCode as italianCode} from '../src/italian/gift-cards.mjs';
import {giftCardCode as englishCode} from '../src/gift-cards.mjs';
import {setup} from './helpers/italian-shop.mjs';
import {createWorker} from '../src/worker.mjs';

test('Italian schema and queries coexist with English records without sharing tables',async()=>{
 const sql=new DatabaseSync(':memory:');
 try{
  for(let n=1;n<=8;n++){const file=['orders','order_access','live_promotions','session_gifts','welcome_gifts','measurement','transactional_email','gift_cards'][n-1];sql.exec(readFileSync(new URL(`../migrations/000${n}_${file}.sql`,import.meta.url),'utf8'));}
  sql.exec(readFileSync(new URL('../migrations/0009_italian_commerce.sql',import.meta.url),'utf8'));
  sql.prepare("INSERT INTO orders(id,buyer_hash,request_id,book_ids,expected_cents,stripe_params,state,created_at,updated_at)VALUES('english','buyer','request','[]',1997,'{}','creating',1,1)").run();
  const fake={prepare:query=>sql.prepare(query),batch:statements=>statements.map(s=>s.run())};
  const it=italianDatabase(fake);assert.equal(it.prepare('SELECT count(*) AS n FROM orders').get().n,0);assert.equal(sql.prepare('SELECT count(*) AS n FROM orders').get().n,1);
  assert.equal(italianSql('SELECT * FROM gift_cards WHERE id=?'),'SELECT * FROM zh_gift_cards WHERE id=?');
 }finally{sql.close();}
});
test('the Italian catalogue accepts exactly its five books at the matching Moonwell totals',()=>{
 const ids=['science','candles','kitchen','beauty','seven'];
 for(let mask=1;mask<32;mask++){const selection=ids.filter((_,i)=>mask&(1<<i)),count=selection.length;assert.equal(quoteBooks(selection).total,count===5?6997:count>=3?4797+(count-3)*1997:count*1997);}
 assert.throws(()=>quoteBooks(['unknown']),/invalid_book_selection/);
 assert.equal(quoteBooks(['hecate']).total,1111);
 assert.equal(quoteBooks(['hecate','selene','ares']).total,2666);
 assert.equal(quoteBooks(['science','candles','kitchen','hecate','selene','ares']).total,7463);
});
test('Italian and English gift-card codes have separate identities even for the same record ID',async()=>{
 const env={DOWNLOAD_SIGNING_SECRET:'local-shared-secret-for-identity-test-123456789'};const id=crypto.randomUUID();assert.notEqual(await italianCode(id,env),await englishCode(id,env));
});
test('Italian deity and mixed orders use the correct coupons and deliver all fifteen paid files',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());const now=Math.floor(Date.now()/1000);
 const config=await shopConfig(new Request(h.env.PUBLIC_ORIGIN+'/api/shop-config'),h.env,now);const cookie=config.headers.get('set-cookie').split(';')[0];
 const all=['science','candles','kitchen','beauty','seven','hecate','selene','ares','hermes','zeus','aphrodite','cronus','helios','athena','artemis'];
 for(const [books,total,saving] of [[['hecate','selene','ares'],2666,667],[['science','candles','kitchen','hecate','selene','ares'],7463,1861],[all,16106,4989]]){
  const response=await beginCheckout(new Request(h.env.PUBLIC_ORIGIN+'/api/checkout',{method:'POST',headers:{Origin:h.env.PUBLIC_ORIGIN,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({books,requestId:crypto.randomUUID(),digitalConsent:true,termsVersion:'2026-12-20.1'})}),h.env,h.stripe,now);
  assert.equal(response.status,200);const session=[...h.sessions.values()].at(-1);assert.equal(session.amount_total,total);
  assert.equal(h.createCalls.at(-1).params.discounts[0].coupon,`zirka_deities_saving_${saving}_eur_v1`);
  h.pay(session);const status=await orderStatus(new Request(h.env.PUBLIC_ORIGIN+'/api/orders?session_id='+session.id,{headers:{Cookie:cookie}}),h.env,h.stripe,now);const order=await status.json();
  assert.equal(order.state,'paid');assert.equal(order.books.length,books.length);
  const ebook=order.books.find(book=>book.id==='hecate')||order.books.find(book=>book.url.includes('/hecate?'));
  assert.ok(ebook);const file=await downloadBook(new Request(h.env.PUBLIC_ORIGIN+ebook.url,{headers:{Cookie:cookie}}),h.env,h.stripe,now);assert.equal(file.status,200);assert.match(await file.text(),/zirka-it\/books\/hecate.pdf/);
 }
});
test('confirmed Italian book payment uses Italian metadata, receipt route and private Italian PDF',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());const now=Math.floor(Date.now()/1000);let requestedKey;
 h.env.BOOK_FILES={async get(key){requestedKey=key;return {body:'%PDF Italian fixture',size:20};}};
 const config=await shopConfig(new Request(h.env.PUBLIC_ORIGIN+'/api/shop-config'),h.env,now);const cookie=config.headers.get('set-cookie').split(';')[0];
 const req=new Request(h.env.PUBLIC_ORIGIN+'/api/checkout',{method:'POST',headers:{Origin:h.env.PUBLIC_ORIGIN,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({books:['science'],requestId:crypto.randomUUID(),digitalConsent:true,termsVersion:'2026-12-20.1'})});
 const response=await beginCheckout(req,h.env,h.stripe,now);assert.equal(response.status,200);const session=[...h.sessions.values()][0];
 assert.equal(session.metadata.app,'zirka_grimoire');assert.equal(h.createCalls[0].params.locale,'it');assert.match(h.createCalls[0].params.success_url,/zirkahermit.com\/ordine\?/);
 h.pay(session);
 const status=await orderStatus(new Request(h.env.PUBLIC_ORIGIN+'/api/orders?session_id='+session.id,{headers:{Cookie:cookie}}),h.env,h.stripe,now);const order=await status.json();assert.equal(order.state,'paid');assert.equal(order.gifts.length,0);
 assert.match(order.accessUrl,/zirkahermit.com\/accesso#/);
 const file=await downloadBook(new Request(h.env.PUBLIC_ORIGIN+order.books[0].url,{headers:{Cookie:cookie}}),h.env,h.stripe,now);assert.equal(file.status,200);assert.equal(requestedKey,'zirka-it/books/science.pdf');
});
test('the shared signed webhook fulfils an Italian order in its own tables and ignores English ownership',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());h.DB.sql.exec(readFileSync(new URL('../migrations/0009_italian_commerce.sql',import.meta.url),'utf8'));
 const base={...h.env};h.env.DB=italianDatabase(h.DB);const now=Math.floor(Date.now()/1000);
 const config=await shopConfig(new Request(h.env.PUBLIC_ORIGIN+'/api/shop-config'),h.env,now);const cookie=config.headers.get('set-cookie').split(';')[0];
 await beginCheckout(new Request(h.env.PUBLIC_ORIGIN+'/api/checkout',{method:'POST',headers:{Origin:h.env.PUBLIC_ORIGIN,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({books:['hecate'],requestId:crypto.randomUUID(),digitalConsent:true,termsVersion:'2026-12-20.1'})}),h.env,h.stripe,now);
 const session=[...h.sessions.values()][0];h.pay(session);
 const payload=JSON.stringify({id:'evt_italian_isolated_payment',livemode:false,type:'checkout.session.completed',data:{object:session}});
 const signature=h.stripe.webhooks.generateTestHeaderString({payload,secret:base.STRIPE_WEBHOOK_SECRET});
 const worker=createWorker({stripe:h.stripe,giftStripe:h.stripe,now:()=>now*1000});
 for(let i=0;i<2;i++){
  const r=await worker.fetch(new Request('https://moonwellgrimoire.com/api/stripe/webhook',{method:'POST',headers:{'Stripe-Signature':signature},body:payload}),base);assert.equal(r.status,200);
 }
 assert.equal(h.DB.sql.prepare('SELECT state FROM zh_orders').get().state,'paid');
 assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM orders').get().n,0);
});
