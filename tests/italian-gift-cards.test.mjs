import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {setup} from './helpers/italian-shop.mjs';
import {buyGiftCard,reconcileGiftPurchase,giftCardCode,verifiedCard,giftCardPdf,sixMonthsAfter,reserveCardCredit,setRedemptionState,redeemGiftCard,giftRedemptionStatus,giftCardDownload,giftCardWebhook} from '../src/italian/gift-cards.mjs';
import {sealDelivery,openDelivery} from '../src/italian/transactional-email.mjs';
const NOW=Math.floor(Date.parse('2026-12-18T12:00:00Z')/1000),ORIGIN='https://zirkahermit.com';
function harness(t){
 const h=setup();t.after(()=>h.DB.sql.close());Object.assign(h.env,{GIFT_CARDS_ENABLED:'true',GIFT_REDEMPTION_ENABLED:'true',GIFT_STRIPE_SECRET_KEY:'local-gift-key',GIFT_CARD_PRODUCT:'prod_zirkagift',GIFT_SESSION_PRODUCT:'prod_zirkasession',MAILERSEND_API_TOKEN:'local-mailer',GIFT_BOOK_TERMS_VERSION:'2026-12-20.1',ADMIN_OWNER_EMAIL:'owner@example.invalid'});
 const invoices=new Map(),customers=new Map(),records=new Map(),byKey=new Map();let n=0;
 async function once(key,fn){if(byKey.has(key))return structuredClone(byKey.get(key));const result=await fn();byKey.set(key,structuredClone(result));return structuredClone(result);}
 h.stripe.checkout.sessions.create=async(params,options)=>once(options.idempotencyKey,()=>{
  const line=params.line_items[0],id='cs_test_gift'+(++n),amount=line.price_data.unit_amount;
  const session={id,metadata:params.metadata,client_reference_id:params.client_reference_id,mode:'payment',currency:'eur',livemode:false,amount_total:amount,status:'open',payment_status:'unpaid',url:'https://checkout.stripe.com/c/pay/'+id,customer_details:{email:customers.get(params.customer)?.email||'purchaser@example.invalid'},invoice_creation:params.invoice_creation,line_items:{has_more:false,data:[{quantity:1,price:{...line.price_data}}]},payment_intent:{id:'pi_gift'+n,status:'requires_payment_method',amount_received:0,metadata:params.metadata,latest_charge:null}};
  h.sessions.set(id,session);return session;
 });
 h.stripe.prices={retrieve:async id=>({id,currency:'eur',active:true,tax_behavior:'inclusive',unit_amount:id==='price_hecate'?1111:1111,product:'prod_'+id.slice(6)})};
 h.stripe.customers={create:async(data,opts)=>once(opts.idempotencyKey,()=>{const result={id:'cus_gift'+(++n),...data};customers.set(result.id,result);return result;})};
 h.stripe.invoices={
  create:async(data,opts)=>once(opts.idempotencyKey,()=>{const i={id:'in_gift'+(++n),...data,currency:'eur',livemode:false,status:'draft',total:0,amount_paid:0,amount_remaining:0,customer_email:customers.get(data.customer).email,hosted_invoice_url:'https://invoice.stripe.com/i/example',invoice_pdf:'https://invoice.stripe.com/i/example.pdf',post_payment_credit_notes_amount:0,lines:[]};invoices.set(i.id,i);return i;}),
  retrieve:async id=>structuredClone(invoices.get(id)),
  addLines:async(id,data,opts)=>once(opts.idempotencyKey,()=>{const i=invoices.get(id);i.lines=data.lines;i.total=data.lines.reduce((n,l)=>n+l.price_data.unit_amount*l.quantity,0);i.amount_remaining=i.total;return i;}),
  finalizeInvoice:async(id,data,opts)=>once(opts.idempotencyKey,()=>{invoices.get(id).status='open';return invoices.get(id);}),
  attachPayment:async(id,payment,opts)=>once(opts.idempotencyKey,()=>{const i=invoices.get(id);let amount;
   if(payment.payment_record)amount=records.get(payment.payment_record).amount_requested.value;
   else amount=[...h.sessions.values()].find(s=>s.payment_intent.id===payment.payment_intent).payment_intent.amount_received;
   i.amount_paid+=amount;i.amount_remaining=i.total-i.amount_paid;if(i.amount_remaining===0){i.status='paid';i.status_transitions={paid_at:NOW};}return i;
  }),
 };
 h.stripe.paymentRecords={reportPayment:async(data,opts)=>once(opts.idempotencyKey,()=>{const r={id:'pr_gift'+(++n),...data};records.set(r.id,r);return r;})};
 async function fund(amount=5000,deferFulfilment=false){
  const requestId=crypto.randomUUID(),req=new Request(ORIGIN+'/api/gift-card/buy',{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json'},body:JSON.stringify({requestId,amount,email:'recipient@example.invalid',message:'For your next chapter',termsAccepted:true,termsVersion:'2026-12-20.1'})});
  const response=await buyGiftCard(req,h.env,h.stripe,NOW);assert.equal(response.status,200);const cookie=response.headers.get('Set-Cookie').split(';')[0];
  const row=h.DB.sql.prepare('SELECT * FROM gift_card_purchases ORDER BY created_at DESC').get(),session=h.sessions.get(row.stripe_session_id);pay(session);
  if(deferFulfilment)return {row,session,cookie,code:await giftCardCode(row.id,h.env)};
  const result=await reconcileGiftPurchase(row,h.env,h.stripe,NOW);assert.equal(result.state,'paid');return {row,session,card:result.card,cookie,code:await giftCardCode(row.id,h.env)};
 }
 function pay(session){h.pay(session);session.payment_intent.latest_charge.paid=true;session.payment_intent.latest_charge.created=NOW;session.payment_intent.amount_received=session.amount_total;}
 function request(path,input,cookie){return new Request(ORIGIN+path,{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(input)});}
 async function redeem(f,{books=['science'],service,requestId=crypto.randomUUID(),now=NOW}={}){
  const response=await redeemGiftCard(request('/api/gift-card/redeem',{code:f.code,books,...(service?{service}:{}),requestId,email:'reader@example.invalid',name:'Local Reader',address:{country:'IT',line1:'Example street 1',city:'Rome',postal_code:'00100'},digitalConsent:true,sessionTermsAccepted:true,termsVersion:h.env.GIFT_BOOK_TERMS_VERSION},f.cookie),h.env,h.stripe,now);
  return {response,data:await response.json(),requestId};
 }
 return {...h,fund,pay,redeem,request,invoices,records};
}
test('calendar-month expiry clamps leap-year and month-end dates',()=>{
 assert.equal(new Date(sixMonthsAfter(Date.parse('2027-08-31T14:15:16Z')/1000)*1000).toISOString(),'2028-02-29T14:15:16.000Z');
 assert.equal(new Date(sixMonthsAfter(Date.parse('2026-08-31T14:15:16Z')/1000)*1000).toISOString(),'2027-02-28T14:15:16.000Z');
});
test('confirmed card funding issues one card and one encrypted PDF email',async t=>{
 const h=harness(t),f=await h.fund(3000);await reconcileGiftPurchase(f.row,h.env,h.stripe,NOW);
 assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM gift_cards').get().n,1);
 assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM transactional_email').get().n,1);
 const email=await openDelivery(h.DB.sql.prepare('SELECT payload FROM transactional_email').get().payload,h.env);assert.equal(email.to,'recipient@example.invalid');assert.equal(email.attachments.length,1);
 assert.equal((await PDFDocument.load(Buffer.from(email.attachments[0].content,'base64'))).getPageCount(),1);
 assert.equal((await verifiedCard(f.code,h.env,h.stripe,NOW)).balance_cents,3000);
 await assert.rejects(verifiedCard(f.code.replace(/.$/,'x'),h.env,h.stripe,NOW),/gift_card_unavailable/);
 await assert.rejects(verifiedCard(f.code,h.env,h.stripe,f.card.expires_at),/gift_card_unavailable/);
});
test('unpaid funding, wrong amounts, other products and refunds never authorise spending',async t=>{
 const h=harness(t),f=await h.fund();
 f.session.payment_status='unpaid';await assert.rejects(verifiedCard(f.code,h.env,h.stripe,NOW),/gift_card_unavailable/);f.session.payment_status='paid';
 f.session.amount_total++;await assert.rejects(verifiedCard(f.code,h.env,h.stripe,NOW),/payment_mismatch/);f.session.amount_total--;
 const product=f.session.line_items.data[0].price.product;f.session.line_items.data[0].price.product='prod_other';await assert.rejects(verifiedCard(f.code,h.env,h.stripe,NOW),/payment_mismatch/);f.session.line_items.data[0].price.product=product;
 f.session.payment_intent.latest_charge.amount_refunded=1;
 await assert.rejects(verifiedCard(f.code,h.env,h.stripe,NOW),/gift_card_unavailable/);assert.equal(h.DB.sql.prepare('SELECT state FROM gift_cards').get().state,'revoked');
});
test('an unpaid or expired Checkout without a PaymentIntent never issues credit',async t=>{
 const h=harness(t),f=await h.fund(3000,true);
 f.session.payment_intent=null;f.session.status='open';f.session.payment_status='unpaid';
 assert.equal((await reconcileGiftPurchase(f.row,h.env,h.stripe,NOW)).state,'processing');
 f.session.status='expired';
 assert.equal((await reconcileGiftPurchase(f.row,h.env,h.stripe,NOW)).state,'expired');
 assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM gift_cards').get().n,0);
 assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM transactional_email').get().n,0);
});
test('automatic tax requires inclusive catalogue prices while tax-disabled invoices retain their exact total',async t=>{
 const h=harness(t),f=await h.fund(),retrieve=h.stripe.prices.retrieve;
 h.stripe.prices.retrieve=async id=>({...await retrieve(id),tax_behavior:'unspecified'});
 h.env.STRIPE_AUTOMATIC_TAX='true';
 await assert.rejects(h.redeem(f),/catalogue_unavailable/);
 h.env.STRIPE_AUTOMATIC_TAX='false';
 const r=await h.redeem(f);assert.equal(r.data.state,'paid');
 const invoice=[...h.invoices.values()][0];assert.equal(invoice.total,1111);assert.equal(invoice.lines[0].price_data.tax_behavior,'inclusive');
});
test('atomic ledger prevents double-spending and restores only cancelled or fully refunded credit',async t=>{
 const h=harness(t),f=await h.fund(3000);
 const reserve=async(credit)=>reserveCardCredit(h.env,{id:crypto.randomUUID(),cardId:f.card.id,buyerHash:'test-buyer',requestId:crypto.randomUUID(),selection:{kind:'books',books:['science']},total:credit,credit,payload:await sealDelivery({},h.env),createdAt:NOW});
 const results=await Promise.allSettled([reserve(2500),reserve(2500)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const row=results.find(r=>r.status==='fulfilled').value;assert.equal(h.DB.sql.prepare('SELECT held_cents FROM gift_cards').get().held_cents,2500);
 await setRedemptionState(h.env,row.id,'paid',NOW);await setRedemptionState(h.env,row.id,'paid',NOW);assert.equal(h.DB.sql.prepare('SELECT balance_cents FROM gift_cards').get().balance_cents,500);
 await setRedemptionState(h.env,row.id,'refunded',NOW);await setRedemptionState(h.env,row.id,'refunded',NOW);assert.equal(h.DB.sql.prepare('SELECT balance_cents FROM gift_cards').get().balance_cents,3000);
 const again=await reserve(2000);await setRedemptionState(h.env,again.id,'cancelled',NOW);assert.equal(h.DB.sql.prepare('SELECT held_cents FROM gift_cards').get().held_cents,0);
});
test('full gift credit produces a fully paid invoice, exact balance and browser-bound downloads',async t=>{
 const h=harness(t),f=await h.fund(5000),r=await h.redeem(f);assert.equal(r.data.state,'paid');assert.equal(r.data.credit,1111);
 assert.equal(h.DB.sql.prepare('SELECT balance_cents FROM gift_cards').get().balance_cents,3889);
 const invoice=[...h.invoices.values()][0];assert.equal(invoice.total,1111);assert.equal(invoice.amount_paid,1111);assert.equal(invoice.lines[0].price_data.unit_amount,1111);assert.equal(invoice.lines[0].discounts,undefined);
 assert.deepEqual([...h.records.values()][0].payment_method_details,{type:'custom',custom:{display_name:'Zirka Hermit Gift Card'}});
 const retried=await h.redeem(f,{requestId:r.requestId});assert.equal(retried.data.state,'paid');assert.equal(h.records.size,1);assert.equal(h.invoices.size,1);
 const status=await giftRedemptionStatus(new Request(ORIGIN+'/api/gift-card/purchase?id='+r.data.id,{headers:{Cookie:f.cookie}}),h.env,h.stripe,NOW);const body=await status.json();assert.equal(body.books.length,1);assert.equal(body.gifts.length,0);
 const file=await giftCardDownload(new Request(ORIGIN+body.books[0].url,{headers:{Cookie:f.cookie}}),h.env,h.stripe,NOW);assert.equal(file.status,200);
 await assert.rejects(giftCardDownload(new Request(ORIGIN+body.books[0].url),h.env,h.stripe,NOW));
 await assert.rejects(giftRedemptionStatus(new Request(ORIGIN+'/api/gift-card/purchase?id='+r.data.id),h.env,h.stripe,NOW));
});
test('partial gift credit reserves the balance until the separate Stripe payment succeeds',async t=>{
 const h=harness(t),f=await h.fund(3000);const first=await h.redeem(f);assert.equal(first.data.state,'paid');
 const partial=await h.redeem(f,{books:['science','candles']});assert.equal(partial.data.state,'pending');assert.match(partial.data.url,/checkout.stripe.com/);assert.equal(h.invoices.size,1);
 let card=h.DB.sql.prepare('SELECT * FROM gift_cards').get();assert.equal(card.balance_cents,1889);assert.equal(card.held_cents,1889);
 const cash=[...h.sessions.values()].find(s=>s.metadata.app==='zirka_gift_redemption');assert.equal(cash.amount_total,333);
 h.pay(cash);const paid=await h.redeem(f,{books:['science','candles'],requestId:partial.requestId});assert.equal(paid.data.state,'paid');
 card=h.DB.sql.prepare('SELECT * FROM gift_cards').get();assert.equal(card.balance_cents,0);assert.equal(card.held_cents,0);
 const invoice=[...h.invoices.values()].at(-1);assert.equal(invoice.total,2222);assert.equal(invoice.amount_paid,2222);
});
test('service credit issues a paid session request to the owner instead of asking for payment twice',async t=>{
 const h=harness(t),f=await h.fund(5000),r=await h.redeem(f,{service:'consulto'});assert.equal(r.data.state,'paid');assert.equal(r.data.credit,4900);
 const row=h.DB.sql.prepare("SELECT payload FROM transactional_email WHERE id LIKE 'session-credit-owner:%'").get();const email=await openDelivery(row.payload,h.env);assert.equal(email.to,h.env.ADMIN_OWNER_EMAIL);assert.match(email.text,/evita di richiedere un secondo pagamento/i);
 assert.equal(h.DB.sql.prepare('SELECT balance_cents FROM gift_cards').get().balance_cents,100);
});

test('an expired remainder Checkout releases its hold while a network failure keeps funds held',async t=>{
 const h=harness(t),f=await h.fund(3000);await h.redeem(f);const partial=await h.redeem(f,{books:['science','candles']});
 const cash=[...h.sessions.values()].find(s=>s.metadata.app==='zirka_gift_redemption');h.stripe.failExpire=true;
 await assert.rejects(h.redeem(f,{books:['science','candles'],requestId:partial.requestId,now:NOW+3601}));assert.equal(h.DB.sql.prepare('SELECT held_cents FROM gift_cards').get().held_cents,1889);
 h.stripe.failExpire=false;await assert.rejects(h.redeem(f,{books:['science','candles'],requestId:partial.requestId,now:NOW+3601}),/gift_checkout_expired/);
 assert.equal(cash.status,'expired');assert.equal(h.DB.sql.prepare('SELECT held_cents FROM gift_cards').get().held_cents,0);assert.equal(h.DB.sql.prepare('SELECT balance_cents FROM gift_cards').get().balance_cents,1889);
});
test('full merchandise credit notes restore gift credit once and revoke downloads',async t=>{
 const h=harness(t),f=await h.fund(5000),r=await h.redeem(f);const invoice=[...h.invoices.values()][0];invoice.post_payment_credit_notes_amount=invoice.total;
 const status=await giftRedemptionStatus(new Request(ORIGIN+'/api/gift-card/purchase?id='+r.data.id,{headers:{Cookie:f.cookie}}),h.env,h.stripe,NOW);assert.equal((await status.json()).state,'refunded');
 assert.equal(h.DB.sql.prepare('SELECT balance_cents FROM gift_cards').get().balance_cents,5000);
 await giftRedemptionStatus(new Request(ORIGIN+'/api/gift-card/purchase?id='+r.data.id,{headers:{Cookie:f.cookie}}),h.env,h.stripe,NOW);assert.equal(h.DB.sql.prepare('SELECT balance_cents FROM gift_cards').get().balance_cents,5000);
});

test('a remainder below Stripe minimum leaves the excess credit on the card and charges EUR 0.50',async t=>{
 const h=harness(t),f=await h.fund(3332);await h.redeem(f);const r=await h.redeem(f,{books:['science','candles']});const cash=[...h.sessions.values()].find(s=>s.metadata.app==='zirka_gift_redemption');
 assert.equal(cash.amount_total,50);const card=h.DB.sql.prepare('SELECT * FROM gift_cards').get();assert.equal(card.held_cents,2172);assert.equal(card.balance_cents-card.held_cents,49);
});

test('old incomplete redemptions require owner reconciliation before Stripe idempotency expires',async t=>{
 const h=harness(t),f=await h.fund(3000);await h.redeem(f);const partial=await h.redeem(f,{books:['science','candles']});
 const cash=[...h.sessions.values()].find(s=>s.metadata.app==='zirka_gift_redemption');h.pay(cash);
 const result=await h.redeem(f,{books:['science','candles'],requestId:partial.requestId,now:NOW+23*3600});
 assert.equal(result.data.state,'pending');assert.equal(h.invoices.size,1);assert.equal(h.DB.sql.prepare('SELECT held_cents FROM gift_cards').get().held_cents,1889);
 assert.equal(h.DB.sql.prepare("SELECT COUNT(*) AS n FROM transactional_email WHERE id LIKE 'gift-review:%'").get().n,1);
});

test('gift funding webhooks deliver without a browser return and repeated events issue once',async t=>{
 const h=harness(t),f=await h.fund(3000,true);f.session.payment_status='unpaid';
 const event={type:'checkout.session.completed',data:{object:{id:f.session.id,metadata:f.session.metadata}}};
 assert.equal(await giftCardWebhook(event,h.env,h.stripe,NOW),true);assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM gift_cards').get().n,0);
 f.session.payment_status='paid';await giftCardWebhook(event,h.env,h.stripe,NOW);await giftCardWebhook(event,h.env,h.stripe,NOW);
 assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM gift_cards').get().n,1);assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM transactional_email').get().n,1);
 assert.equal((await verifiedCard(f.code,h.env,h.stripe,NOW)).balance_cents,3000);
});
