import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {setup} from './helpers/shop.mjs';
import {amountCents,sixMonthsFrom,newGiftCode,seal,unseal,codeHash,findCard,reserveCredit,availableCredit,spendCredit,releaseCredit} from '../src/gift-card-ledger.mjs';
import {GIFT_CARD_TERMS,reconcileGiftCard,sendGiftCardMail,giftCardEnabled} from '../src/gift-cards.mjs';
import {giftCardPdf} from '../src/gift-card-pdf.mjs';

function giftShop(){
  const shop=setup();Object.assign(shop.env,{GIFT_CARD_SECRET:'gift-card-test-secret-only-at-least-32-characters',GIFT_CARD_PRODUCT_ID:'prod_giftcardmock',MAILERSEND_API_TOKEN:'mailersend-mock-only',GIFT_CARD_SENDER:'gifts@example.invalid',GIFT_CARDS_ENABLED:'true',GIFT_CARD_REDEMPTION_VERIFIED:'true'});
  let n=0;const byKey=new Map();shop.stripe.checkout.sessions.create=async(params,options)=>{
    if(byKey.has(options.idempotencyKey)){const saved=byKey.get(options.idempotencyKey);assert.deepEqual(params,saved.params);return structuredClone(shop.sessions.get(saved.id));}
    shop.createCalls.push({params:structuredClone(params),options});const id=`cs_test_gift${++n}`;const price=params.line_items[0].price_data;
    const session={id,mode:'payment',status:'open',payment_status:'unpaid',livemode:false,currency:'eur',client_reference_id:params.client_reference_id,metadata:params.metadata,amount_total:price.unit_amount,amount_subtotal:price.unit_amount,url:`https://checkout.stripe.com/c/pay/${id}`,line_items:{has_more:false,data:[{quantity:1,price:{...price,id:'price_mock'}}]},payment_intent:{id:`pi_gift${n}`,status:'requires_payment_method',metadata:params.payment_intent_data.metadata,latest_charge:null}};shop.sessions.set(id,session);byKey.set(options.idempotencyKey,{id,params:structuredClone(params)});return structuredClone(session);
  };
  const input={amount:'30.01',recipientEmail:'recipient@example.invalid',confirmRecipientEmail:'recipient@example.invalid',from:'A friend',message:'Enjoy your own path.',requestId:crypto.randomUUID(),termsAccepted:true,termsVersion:GIFT_CARD_TERMS};
  return {...shop,input,async buy(extra={}){const cookie=await shop.newBuyer();const response=await shop.call('/api/gift-card/checkout',{method:'POST',cookie,body:{...input,...extra}});return {cookie,response,session:[...shop.sessions.values()].at(-1),data:await response.json()};}};
}
async function paidShop(){const shop=giftShop();const sale=await shop.buy();assert.equal(sale.response.status,200);shop.pay(sale.session);assert.equal((await shop.event(sale.session)).status,200);const card=await shop.DB.prepare('SELECT * FROM gift_cards').first();const code=await unseal(card.code_cipher,shop.env.GIFT_CARD_SECRET);return {...shop,...sale,card,code};}

test('custom EUR amounts preserve cents and enforce the €30 minimum',()=>{
  for(const [s,n] of [['30',3000],['30.01',3001],['49,99',4999],['1000.5',100050]])assert.equal(amountCents(s),n);
  for(const value of ['29.99','-25','25.001','2e3','Infinity','',25,null,'9999999'])assert.throws(()=>amountCents(value));
});
test('six calendar months preserves UTC time and clamps month-end dates',()=>{
  for(const [start,end] of [['2026-08-31T13:14:15Z','2027-02-28T13:14:15Z'],['2027-08-31T13:14:15Z','2028-02-29T13:14:15Z'],['2026-12-17T23:00:00Z','2027-06-17T23:00:00Z']])assert.equal(new Date(sixMonthsFrom(Date.parse(start)/1000)*1000).toISOString(),new Date(end).toISOString());
});
test('gift data is authenticated and encrypted, with high-entropy unambiguous codes',async()=>{
  const secret='one-secret-with-at-least-32-characters';const encrypted=await seal({email:'person@example.invalid'},secret);assert.ok(!encrypted.includes('person'));assert.deepEqual(await unseal(encrypted,secret),{email:'person@example.invalid'});await assert.rejects(()=>unseal(encrypted,secret+'changed'));
  const codes=new Set(Array.from({length:500},newGiftCode));assert.equal(codes.size,500);for(const c of codes)assert.match(c,/^MW-(?:[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-){7}[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
});
test('funding stays closed until real redemption and email setup are verified',async()=>{
  const s=giftShop();s.env.GIFT_CARD_REDEMPTION_VERIFIED='false';assert.equal(giftCardEnabled(s.env),false);const sale=await s.buy();assert.equal(sale.response.status,503);assert.equal(s.createCalls.length,0);
});
test('checkout validates delivery email, terms, same origin and exact retry inputs',async()=>{
  const s=giftShop();for(const extra of [{amount:'29.99'},{recipientEmail:'wrong'},{confirmRecipientEmail:'different@example.invalid'},{termsAccepted:false}])assert.equal((await s.buy(extra)).response.status,400);
  const sale=await s.buy();assert.equal(sale.response.status,200);assert.equal((await s.call('/api/gift-card/checkout',{method:'POST',cookie:sale.cookie,body:s.input})).status,200);assert.equal(s.createCalls.length,1);
  assert.equal((await s.call('/api/gift-card/checkout',{method:'POST',cookie:sale.cookie,body:{...s.input,amount:'50'}})).status,409);
  assert.equal((await s.call('/api/gift-card/checkout',{method:'POST',cookie:sale.cookie,origin:'https://foreign.invalid',body:s.input})).status,403);
  const params=s.createCalls[0].params;assert.equal(params.automatic_tax.enabled,false);assert.ok(!params.metadata.recipientEmail);assert.ok(!params.payment_method_types);assert.ok(!params.custom_text.submit.message.includes('loss of'));
});
test('no paid redirect can issue a card; repeated signed events issue exactly once',async()=>{
  const s=giftShop();const sale=await s.buy();const purchase=await s.DB.prepare('SELECT * FROM gift_card_purchases').first();await reconcileGiftCard(purchase,s.env,s.stripe,Math.floor(Date.now()/1000));assert.equal((await s.DB.prepare('SELECT count(*) AS n FROM gift_cards').first()).n,0);
  s.pay(sale.session);for(let i=0;i<3;i++)assert.equal((await s.event(sale.session)).status,200);
  assert.equal((await s.DB.prepare('SELECT count(*) AS n FROM gift_cards').first()).n,1);assert.equal((await s.DB.prepare('SELECT count(*) AS n FROM gift_card_mail').first()).n,1);assert.equal((await s.DB.prepare("SELECT count(*) AS n FROM gift_card_movements WHERE kind='issue'").first()).n,1);
});
test('wrong amount/product or payment metadata never issues value',async()=>{
  for(const mutation of [x=>x.amount_total++,x=>x.line_items.data[0].price.product='prod_other',x=>x.payment_intent.metadata={app:'other'},x=>x.livemode=true]){const s=giftShop();const sale=await s.buy();s.pay(sale.session);mutation(sale.session);assert.equal((await s.event(sale.session)).status,409);assert.equal((await s.DB.prepare('SELECT count(*) AS n FROM gift_cards').first()).n,0);}
});
test('concurrent holds cannot spend the same credit twice; repeat debit is idempotent',async()=>{
  const s=await paidShop(),now=Math.floor(Date.now()/1000);const outcomes=await Promise.allSettled(['one','two'].map(orderId=>reserveCredit({cardId:s.card.id,orderId,amountCents:2000,expiresAt:now+300},s.env,now)));assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);assert.equal(await availableCredit(s.card.id,s.env),1001);
  const hold=outcomes.find(x=>x.status==='fulfilled').value;await Promise.all([spendCredit(hold.order_id,s.env,now),spendCredit(hold.order_id,s.env,now)]);assert.equal((await s.DB.prepare('SELECT balance_cents FROM gift_cards').first()).balance_cents,1001);assert.equal((await s.DB.prepare("SELECT count(*) AS n FROM gift_card_movements WHERE kind='spend'").first()).n,1);
});
test('abandoned holds require explicit external cancellation before release',async()=>{
  const s=await paidShop(),now=Math.floor(Date.now()/1000);await reserveCredit({cardId:s.card.id,orderId:'hold',amountCents:1000,expiresAt:now+30},s.env,now);assert.equal(await availableCredit(s.card.id,s.env),2001);assert.equal(await availableCredit(s.card.id,s.env),2001);await releaseCredit('hold',s.env,now+31);assert.equal(await availableCredit(s.card.id,s.env),3001);await assert.rejects(()=>spendCredit('hold',s.env,now+32));
});
test('expired cards cannot reserve funds or reveal balance',async()=>{
  const s=await paidShop();await assert.rejects(()=>findCard(s.code,s.env,s.card.expires_at));await assert.rejects(()=>reserveCredit({cardId:s.card.id,orderId:'late',amountCents:100,expiresAt:s.card.expires_at+10},s.env,s.card.expires_at-1));
});
test('funding refunds freeze value and block pending delivery, even for stale completed events',async()=>{
  const s=await paidShop();s.session.payment_intent.latest_charge.amount_refunded=s.session.amount_total;s.session.payment_intent.latest_charge.refunded=true;assert.equal((await s.event(s.session,'charge.refunded',undefined,{payment_intent:s.session.payment_intent.id})).status,200);assert.equal((await s.DB.prepare('SELECT state FROM gift_cards').first()).state,'frozen');assert.equal((await s.DB.prepare('SELECT state FROM gift_card_mail').first()).state,'blocked');await assert.rejects(()=>findCard(s.code,s.env,Math.floor(Date.now()/1000)));assert.equal((await s.event(s.session)).status,200);assert.equal((await s.DB.prepare('SELECT state FROM gift_cards').first()).state,'frozen');
});
test('email contains the gift PDF and recipient only; repeated scheduler calls do not resend',async()=>{
  const s=await paidShop();const calls=[];const fetcher=async(url,opts)=>{calls.push({url,opts,body:JSON.parse(opts.body)});return new Response(null,{status:202,headers:{'x-message-id':'mock-message-id'}});};const now=Math.floor(Date.now()/1000);assert.equal((await sendGiftCardMail(s.env,now,{fetcher})).sent,1);assert.equal((await sendGiftCardMail(s.env,now+60,{fetcher})).sent,0);assert.equal(calls.length,1);assert.deepEqual(calls[0].body.to,[{email:'recipient@example.invalid'}]);const text=JSON.stringify(calls[0].body);assert.ok(!text.includes(s.env.INVOICE_SELLER_ADDRESS));assert.ok(!text.includes(s.env.INVOICE_SELLER_NAME));const bytes=Buffer.from(calls[0].body.attachments[0].content,'base64');assert.equal((await PDFDocument.load(bytes)).getPageCount(),1);assert.equal(calls[0].url,'https://api.mailersend.com/v1/email');assert.equal(calls[0].opts.headers.Authorization,'Bearer mailersend-mock-only');assert.equal(calls[0].body.attachments[0].disposition,'attachment');assert.equal(calls[0].body.settings.track_clicks,false);assert.ok(calls[0].body.tags.includes(`mw-gift-${s.card.id}`));
});
test('purchaser status cannot disclose the gift code or another purchaser order',async()=>{
  const s=await paidShop();const response=await s.call('/api/gift-card/order',{method:'POST',cookie:s.cookie,body:{sessionId:s.session.id}});assert.equal(response.status,200);assert.ok(!(await response.text()).includes(s.code));const other=await s.newBuyer();assert.equal((await s.call('/api/gift-card/order',{method:'POST',cookie:other,body:{sessionId:s.session.id}})).status,404);
});
test('repeated failed code checks are rate limited without storing raw IP addresses',async()=>{
  const s=giftShop();for(let i=0;i<20;i++)assert.equal((await s.call('/api/gift-card/balance',{method:'POST',body:{code:'bad'}})).status,404);assert.equal((await s.call('/api/gift-card/balance',{method:'POST',body:{code:'bad'}})).status,429);
});
test('sample certificate is a real single-page PDF without spendable credit',async()=>{
  const bytes=await giftCardPdf({amountCents:5000,code:'MW-SAMPLE-NOT-VALID',issuedAt:1797552000,expiresAt:sixMonthsFrom(1797552000),sample:true});assert.equal((await PDFDocument.load(bytes)).getPageCount(),1);
});

test('ambiguous MailerSend failures are held for review instead of resending money-bearing PDFs',async()=>{
  for(const failure of ['timeout','server','missing-id']){
    const s=await paidShop();let calls=0;const now=Math.floor(Date.now()/1000);
    const fetcher=async()=>{calls++;if(failure==='timeout')throw new Error('Network timeout');return new Response(null,{status:failure==='server'?503:202});};
    await sendGiftCardMail(s.env,now,{fetcher});await sendGiftCardMail(s.env,now+300,{fetcher});assert.equal(calls,1);assert.equal((await s.DB.prepare('SELECT state FROM gift_card_mail').first()).state,'blocked');
  }
});
test('explicit MailerSend rate rejection is retried without creating another gift card',async()=>{
  const s=await paidShop();let calls=0;const now=Math.floor(Date.now()/1000);const fetcher=async()=>{calls++;return new Response(null,calls===1?{status:429}:{status:202,headers:{'x-message-id':'accepted'}});};
  await sendGiftCardMail(s.env,now,{fetcher});await sendGiftCardMail(s.env,now+61,{fetcher});assert.equal(calls,2);assert.equal((await s.DB.prepare('SELECT count(*) AS n FROM gift_cards').first()).n,1);assert.equal((await s.DB.prepare('SELECT state FROM gift_card_mail').first()).state,'sent');
});
