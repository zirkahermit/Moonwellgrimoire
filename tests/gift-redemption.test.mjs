import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers/shop.mjs';
import {APP_ID,TERMS_VERSION} from '../src/commerce.mjs';
import {newGiftCode,codeHash,seal,sixMonthsFrom,availableCredit} from '../src/gift-card-ledger.mjs';
import {giftAllocation,expireGiftRedemptions} from '../src/gift-redemption.mjs';

async function shop(amount=5000){
  const s=setup(),now=Math.floor(Date.now()/1000),cardId=crypto.randomUUID(),code=newGiftCode();
  Object.assign(s.env,{GIFT_CARD_SECRET:'test-only-gift-key-more-than-32-characters',GIFT_CARD_REDEMPTION_VERIFIED:'true'});
  const fundParams={line_items:[{price_data:{product:'prod_giftmock'}}]};
  const funding={id:'cs_test_funding',mode:'payment',metadata:{app:APP_ID,kind:'gift_card',gift_purchase_id:cardId},client_reference_id:cardId,livemode:false,currency:'eur',amount_total:amount,amount_subtotal:amount,status:'complete',payment_status:'paid',line_items:{has_more:false,data:[{quantity:1,price:{unit_amount:amount,product:'prod_giftmock'}}]},payment_intent:{id:'pi_funding',status:'succeeded',metadata:{gift_purchase_id:cardId},latest_charge:{amount,amount_refunded:0,created:now}}};
  const retrieve=s.stripe.checkout.sessions.retrieve;s.stripe.checkout.sessions.retrieve=async id=>id===funding.id?structuredClone(funding):retrieve(id);
  await s.DB.prepare("INSERT INTO gift_card_purchases(id,buyer_hash,request_id,amount_cents,recipient_cipher,input_hash,stripe_params,stripe_session_id,state,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?, 'paid',?,?)").bind(cardId,'funder',crypto.randomUUID(),amount,await seal({email:'recipient@example.invalid'},s.env.GIFT_CARD_SECRET),'test',JSON.stringify(fundParams),funding.id,now,now).run();
  await s.DB.prepare('INSERT INTO gift_cards(id,code_hash,code_cipher,original_cents,balance_cents,issued_at,expires_at) VALUES(?,?,?,?,?,?,?)').bind(cardId,await codeHash(code,s.env),await seal(code,s.env.GIFT_CARD_SECRET),amount,amount,now,sixMonthsFrom(now)).run();
  const customers=new Map(),invoices=new Map(),byKey=new Map(),calls=[];
  const once=async(name,params,options,fn)=>{
    assert.ok(options?.idempotencyKey);const k=options.idempotencyKey;
    if(byKey.has(k)){assert.deepEqual(params,byKey.get(k).params);return structuredClone(byKey.get(k).value);}
    calls.push({name,params:structuredClone(params),key:k});const value=fn();byKey.set(k,{params:structuredClone(params),value:structuredClone(value)});return structuredClone(value);
  };
  s.stripe.customers={
    create:async(p,o)=>once('customer',p,o,()=>{const c={id:`cus_${customers.size+1}`,...p,balance:0};customers.set(c.id,c);return c;}),
    createBalanceTransaction:async(id,p,o)=>once('credit',{id,...p},o,()=>{const c=customers.get(id);c.balance+=p.amount;return {id:`cbtxn_${calls.length}`,amount:p.amount,ending_balance:c.balance};}),
  };
  s.stripe.invoices={
    create:async(p,o)=>once('invoice',p,o,()=>{const c=customers.get(p.customer);const i={id:`in_${invoices.size+1}`,...p,status:'draft',livemode:false,lines:{has_more:false,data:[]},payments:{has_more:false,data:[]},customer_email:c.email,total:0};invoices.set(i.id,i);return i;}),
    retrieve:async id=>structuredClone(invoices.get(id)),
    finalizeInvoice:async(id,p,o)=>once('finalize',{id,...p},o,()=>{const i=invoices.get(id),c=customers.get(i.customer);i.total=i.lines.data.reduce((sum,l)=>sum+Number(l.pricing.unit_amount_decimal),0);const coupon=i.discounts?.[0]?.coupon;if(coupon==='coupon_three')i.total-=1194;if(coupon==='coupon_five')i.total-=2988;if(coupon?.startsWith('moonwell_deities_saving_'))i.total-=Number(coupon.split('_')[3]);i.starting_balance=c.balance;i.amount_due=i.total+c.balance;i.amount_remaining=i.amount_due;i.amount_paid=0;i.automatic_tax={enabled:true,status:'complete'};i.hosted_invoice_url=`https://invoice.stripe.com/i/${id}`;i.invoice_pdf=`https://invoice.stripe.com/i/${id}/pdf`;c.balance=0;i.status=i.amount_due?'open':'paid';i.status_transitions={paid_at:i.amount_due?null:now};return i;}),
    voidInvoice:async(id,p,o)=>once('void',{id,...p},o,()=>{if(s.stripe.failVoid)throw new Error('network');const i=invoices.get(id);assert.equal(i.status,'open');i.status='void';customers.get(i.customer).balance=i.starting_balance;return i;}),
  };
  s.stripe.invoiceItems={create:async(p,o)=>once('item',p,o,()=>{const i=invoices.get(p.invoice);assert.equal(i.status,'draft');const id=p.pricing.price.slice(6),amount=['science','candles','kitchen','beauty','seven'].includes(id)?1997:1111;const l={id:`il_${i.lines.data.length+1}`,quantity:p.quantity,pricing:{price_details:{price:p.pricing.price},unit_amount_decimal:String(amount)}};i.lines.data.push(l);return l;})};
  const input={giftCode:code,billing:{name:'Local test reader',email:'reader@example.invalid',address:{line1:'Example 1',city:'Test',country:'NO',postal_code:'0001'}}};
  function payInvoice(invoice){invoice.status='paid';invoice.amount_paid=invoice.amount_due;invoice.amount_remaining=0;invoice.status_transitions.paid_at=now;invoice.payments.data=[{status:'paid',amount_paid:invoice.amount_due,payment:{type:'payment_intent',payment_intent:{id:`pi_${invoice.id}`,status:'succeeded',currency:'eur',livemode:false,latest_charge:{paid:true,amount:invoice.amount_due,amount_refunded:0}}}}];}
  return {...s,code,cardId,funding,customers,invoices,calls,input,payInvoice,async redeem(books=['science'],cookie,requestId=crypto.randomUUID(),extra={}){return s.checkout(books,cookie,requestId,{...input,...extra});}};
}

test('credit allocation preserves exact cents, including the minimum cash-charge edge',()=>{
  assert.deepEqual(giftAllocation(1997,5000),{credit:1997,remainder:0});assert.deepEqual(giftAllocation(4797,3000),{credit:3000,remainder:1797});assert.deepEqual(giftAllocation(5010,5000),{credit:4960,remainder:50});assert.throws(()=>giftAllocation(1997,0));
});
test('a fully gift-funded book keeps its taxable price, unlocks the purchased PDF and awards welcome gifts once',async()=>{
  const s=await shop();s.env.STRIPE_AUTOMATIC_TAX='true';const sale=await s.redeem();assert.equal(sale.response.status,200,JSON.stringify(sale.data));const i=[...s.invoices.values()][0];assert.equal(i.total,1997);assert.equal(i.starting_balance,-1997);assert.equal(i.amount_due,0);assert.equal(s.calls.find(c=>c.name==='invoice').params.discounts,undefined);assert.equal(await availableCredit(s.cardId,s.env),3003);
  const order=await s.call(`/api/orders?session_id=${i.id}`,{cookie:sale.cookie});const data=await order.json();assert.equal(data.state,'paid');assert.equal(data.books.length,1);assert.equal(data.gifts.length,3);assert.equal((await s.call(data.books[0].url,{cookie:sale.cookie})).status,200);assert.equal((await s.call(data.gifts[0].url,{cookie:sale.cookie})).status,200);
  const again=await s.redeem(['science'],sale.cookie,sale.requestId);assert.equal(again.response.status,200);assert.equal(s.calls.filter(c=>c.name==='credit').length,1);assert.equal((await s.DB.prepare('SELECT count(*) AS n FROM welcome_gift_awards').first()).n,1);
});
test('partial gift payment reserves credit, collects only the remainder and fulfils after authoritative payment',async()=>{
  const s=await shop(3000);const sale=await s.redeem(['science','candles','kitchen']);assert.equal(sale.response.status,200,JSON.stringify(sale.data));const i=[...s.invoices.values()][0];assert.equal(i.total,4797);assert.equal(i.amount_due,1797);assert.equal(i.status,'open');assert.equal(await availableCredit(s.cardId,s.env),0);assert.equal((await s.DB.prepare('SELECT balance_cents FROM gift_cards').first()).balance_cents,3000);
  let response=await s.call(`/api/orders?session_id=${i.id}`,{cookie:sale.cookie});assert.equal((await response.json()).books.length,0);s.payInvoice(i);assert.equal((await s.event(i,'invoice.paid')).status,200);response=await s.call(`/api/orders?session_id=${i.id}`,{cookie:sale.cookie});assert.equal((await response.json()).books.length,3);assert.equal((await s.DB.prepare('SELECT balance_cents FROM gift_cards').first()).balance_cents,0);assert.equal((await s.event(i,'invoice.paid')).status,200);
});
test('abandoned invoices release funds only after confirmed void and removal of restored Stripe credit',async()=>{
  const s=await shop(3000),sale=await s.redeem(['science','candles','kitchen']);const i=[...s.invoices.values()][0];s.stripe.failVoid=true;await assert.rejects(()=>expireGiftRedemptions(s.env,s.stripe,Math.floor(Date.now()/1000)+1801));assert.equal(await availableCredit(s.cardId,s.env),0);s.stripe.failVoid=false;await expireGiftRedemptions(s.env,s.stripe,Math.floor(Date.now()/1000)+1801);assert.equal(i.status,'void');assert.equal(await availableCredit(s.cardId,s.env),3000);assert.equal([...s.customers.values()][0].balance,0);assert.equal((await s.redeem(['science','candles','kitchen'],sale.cookie,sale.requestId)).response.status,409);
});
test('funding refunded before its webhook cannot buy goods; invoice and cash changes cannot unlock downloads',async()=>{
  const s=await shop();s.funding.payment_intent.latest_charge.amount_refunded=100;const blocked=await s.redeem();assert.equal(blocked.response.status,409);assert.equal(s.calls.length,0);
  for(const change of [i=>i.total++,i=>i.starting_balance++,i=>i.livemode=true,i=>i.lines.data[0].pricing.price_details.price='price_other']){const t=await shop(3000),sale=await t.redeem(['science','candles','kitchen']),i=[...t.invoices.values()][0];t.payInvoice(i);change(i);assert.equal((await t.call(`/api/orders?session_id=${i.id}`,{cookie:sale.cookie})).status,409);assert.equal((await t.DB.prepare('SELECT balance_cents FROM gift_cards').first()).balance_cents,3000);}
});
test('purchased access and invoices remain browser-bound while recovery opens just that order',async()=>{
  const s=await shop(),sale=await s.redeem(),i=[...s.invoices.values()][0];const other=await s.newBuyer();assert.equal((await s.call(`/api/orders?session_id=${i.id}`,{cookie:other})).status,404);const own=await(await s.call(`/api/orders?session_id=${i.id}`,{cookie:sale.cookie})).json();const token=new URL(own.accessUrl).hash.slice(1);assert.equal((await s.call('/api/order-access',{method:'POST',cookie:other,body:{token}})).status,200);assert.equal((await s.call(`/api/orders?session_id=${i.id}`,{cookie:other})).status,200);const library=await(await s.call('/api/my-library',{cookie:other})).json();assert.equal(library.orders.length,1);
});
test('a cash refund or later funding refund revokes existing gift-paid download tokens',async()=>{
  for(const refund of ['cash','funding']){const s=await shop(3000),sale=await s.redeem(['science','candles','kitchen']),i=[...s.invoices.values()][0];s.payInvoice(i);const own=await(await s.call(`/api/orders?session_id=${i.id}`,{cookie:sale.cookie})).json();if(refund==='cash')i.payments.data[0].payment.payment_intent.latest_charge.amount_refunded=100;else s.funding.payment_intent.latest_charge.amount_refunded=100;assert.equal((await s.call(own.books[0].url,{cookie:sale.cookie})).status,403);}
});
test('same request cannot switch gift code, billing identity, or back to a cash Checkout session',async()=>{
  const s=await shop(),sale=await s.redeem();assert.equal((await s.redeem(['science'],sale.cookie,sale.requestId,{billing:{...s.input.billing,name:'Changed'}})).response.status,409);assert.equal((await s.checkout(['science'],sale.cookie,sale.requestId)).response.status,409);assert.equal(s.createCalls.length,0);
});
