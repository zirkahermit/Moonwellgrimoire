import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {italianSql,italianDatabase} from '../src/italian/namespace.mjs';
import {quoteBooks,shopConfig,beginCheckout,orderStatus,downloadBook,webhook} from '../src/italian/commerce.mjs';
import {giftCardCode as italianCode} from '../src/italian/gift-cards.mjs';
import {giftCardCode as englishCode} from '../src/gift-cards.mjs';
import {setup} from './helpers/italian-shop.mjs';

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
test('the Italian catalogue accepts exactly its five books at the approved EUR 11.11 and bundle totals',()=>{
 const ids=['science','candles','kitchen','beauty','seven'];
 for(let mask=1;mask<32;mask++){const selection=ids.filter((_,i)=>mask&(1<<i)),count=selection.length;assert.equal(quoteBooks(selection).total,count===5?3889:count>=3?2666+(count-3)*1111:count*1111);}
 assert.throws(()=>quoteBooks(['hecate']),/invalid_book_selection/);
});
test('Italian and English gift-card codes have separate identities even for the same record ID',async()=>{
 const env={DOWNLOAD_SIGNING_SECRET:'local-shared-secret-for-identity-test-123456789'};const id=crypto.randomUUID();assert.notEqual(await italianCode(id,env),await englishCode(id,env));
});
test('every Italian selection sends matching Stripe prices, discounts and expected total',async t=>{
 const h=setup();t.after(()=>h.DB.sql.close());const now=Math.floor(Date.now()/1000);
 const config=await shopConfig(new Request(h.env.PUBLIC_ORIGIN+'/api/shop-config'),h.env,now);const cookie=config.headers.get('set-cookie').split(';')[0];
 const ids=['science','candles','kitchen','beauty','seven'];
 for(let mask=1;mask<32;mask++){
  const books=ids.filter((_,i)=>mask&(1<<i));
  const response=await beginCheckout(new Request(h.env.PUBLIC_ORIGIN+'/api/checkout',{method:'POST',headers:{Origin:h.env.PUBLIC_ORIGIN,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({books,requestId:crypto.randomUUID(),digitalConsent:true,termsVersion:'2026-12-20.1'})}),h.env,h.stripe,now);
  assert.equal(response.status,200);const session=[...h.sessions.values()].at(-1);
  assert.equal(session.amount_total,quoteBooks(books).total);
  const params=h.createCalls.at(-1).params;
  assert.equal(params.discounts?.[0]?.coupon,books.length===5?'zirka_it_bundle_5_eur_1111_v1':books.length>=3?'zirka_it_bundle_3_eur_1111_v1':undefined);
  assert.ok(session.line_items.data.every(line=>line.price.unit_amount===1111));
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
