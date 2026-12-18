import {APP_ID,HttpError,digest,json,assertOrigin,readJson,buyer,quoteBooks} from './commerce.mjs';
import {availableCredit,codeHash,findCard,reserveCredit,spendCredit,releaseCredit,seal,unseal} from './gift-card-ledger.mjs';
import {giftCustomerKey,reserveWelcomeGift,welcomeAccess} from './gift-ledger.mjs';
import {singlePrice} from '../dist/assets/pricing.mjs';
import {reconcileGiftCard,limitGiftLookup} from './gift-cards.mjs';
import {promotionQuote} from './promotions.mjs';

const objectId=value=>typeof value==='string'?value:value?.id;
const fail=()=>{throw new HttpError(409,'gift_invoice_mismatch');};
const safeUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&['invoice.stripe.com','pay.stripe.com'].includes(u.hostname)?u.href:null;}catch{return null;}};

export async function giftRedemptionQuote(request,env,stripe,now){
  if(env.GIFT_CARD_REDEMPTION_VERIFIED!=='true'||!env.GIFT_CARD_SECRET)throw new HttpError(503,'gift_redemption_not_open');
  assertOrigin(request,env);await buyer(request,env,now);await limitGiftLookup(request,env,now);
  const input=await readJson(request),quote=await promotionQuote(input,quoteBooks(input.books),env,now);
  const card=await findCard(input.giftCode,env,now);
  const funding=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(card.id).first();
  if((await reconcileGiftCard(funding,env,stripe,now)).state!=='paid')throw new HttpError(409,'gift_credit_unavailable');
  const available=await availableCredit(card.id,env),allocation=giftAllocation(quote.total,available);
  return json({totalCents:quote.total,availableCents:available,giftCreditCents:allocation.credit,remainderCents:allocation.remainder,expiresAt:card.expires_at});
}

export function giftAllocation(total,available){
  if(!Number.isSafeInteger(total)||total<=0||!Number.isSafeInteger(available)||available<=0)throw new HttpError(409,'gift_credit_unavailable');
  let credit=Math.min(total,available);
  // EUR cash payments below 50 cents cannot be collected. Keep that small
  // portion on the gift card, so the customer pays exactly the same total.
  if(total-credit>0&&total-credit<50)credit=Math.max(0,total-50);
  if(!credit)throw new HttpError(409,'gift_credit_unavailable');
  return {credit,remainder:total-credit};
}

function billingDetails(value){
  const clean=(v,max,required=true)=>{
    if(typeof v!=='string'||v.trim().length>max||(required&&!v.trim())||/[\x00-\x1f]/.test(v))throw new HttpError(400,'gift_billing_required');
    return v.trim();
  };
  const email=clean(value?.email,254).toLowerCase();
  if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))throw new HttpError(400,'gift_billing_required');
  const address=value?.address;
  const country=clean(address?.country,2).toUpperCase();
  if(!/^[A-Z]{2}$/.test(country))throw new HttpError(400,'gift_billing_required');
  return {email,name:clean(value?.name,120),address:{line1:clean(address?.line1,150),city:clean(address?.city,100),postal_code:clean(address?.postal_code,20),country,...(address?.state?{state:clean(address.state,100)}:{})}};
}

export async function beginGiftRedemption({input,quote,params,orderId,customer},env,stripe,now){
  if(env.GIFT_CARD_REDEMPTION_VERIFIED!=='true'||!env.GIFT_CARD_SECRET)throw new HttpError(503,'gift_redemption_not_open');
  const billing=billingDetails(input.billing);
  const hash=await codeHash(input.giftCode,env);
  const inputHash=await digest(JSON.stringify({billing,hash,ids:quote.ids,terms:input.termsVersion,promotion:quote.promotion?.id||null}));
  let order=await env.DB.prepare('SELECT * FROM orders WHERE buyer_hash=? AND request_id=?').bind(customer.hash,input.requestId).first();
  if(!order){
    const card=await findCard(input.giftCode,env,now);
    const funding=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(card.id).first();
    if((await reconcileGiftCard(funding,env,stripe,now)).state!=='paid')throw new HttpError(409,'gift_credit_unavailable');
    const allocation=giftAllocation(quote.total,await availableCredit(card.id,env));
    const expires=Math.min(now+1800,card.expires_at);
    params.metadata.kind='gift_redemption';
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO orders(id,buyer_hash,request_id,book_ids,expected_cents,stripe_params,state,payment_kind,created_at,updated_at) VALUES(?,?,?,?,?,?,'creating','gift_invoice',?,?) ON CONFLICT(buyer_hash,request_id) DO NOTHING`).bind(orderId,customer.hash,input.requestId,JSON.stringify(quote.ids),quote.total,JSON.stringify(params),now,now),
      env.DB.prepare(`INSERT INTO gift_card_redemptions(order_id,card_id,input_hash,billing_cipher,credit_cents,expires_at,created_at,updated_at) SELECT id,?,?,?,?,?,?,? FROM orders WHERE id=? ON CONFLICT(order_id) DO NOTHING`).bind(card.id,inputHash,await seal(billing,env.GIFT_CARD_SECRET),allocation.credit,expires,now,now,orderId),
    ]);
    order=await env.DB.prepare('SELECT * FROM orders WHERE buyer_hash=? AND request_id=?').bind(customer.hash,input.requestId).first();
  }
  const redemption=await env.DB.prepare('SELECT * FROM gift_card_redemptions WHERE order_id=?').bind(order.id).first();
  const card=redemption&&await env.DB.prepare('SELECT code_hash FROM gift_cards WHERE id=?').bind(redemption.card_id).first();
  if(order.payment_kind!=='gift_invoice'||!redemption||redemption.input_hash!==inputHash||card?.code_hash!==hash)throw new HttpError(409,'request_id_already_used');
  if(redemption.stage==='paid'){const checked=await reconcileGiftRedemption(order,env,stripe,now);if(checked.state!=='paid')throw new HttpError(409,'gift_credit_unavailable');return json({url:`${env.PUBLIC_ORIGIN}/order/?session_id=${encodeURIComponent(redemption.stripe_invoice_id)}`});}
  if(redemption.stage==='review')throw new HttpError(409,'gift_credit_unavailable');
  if(redemption.stage==='void')throw new HttpError(409,'checkout_expired');
  if(now>=redemption.expires_at){await cancelGiftRedemption(order,redemption,env,stripe,now);throw new HttpError(409,'checkout_expired');}
  const currentFunding=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(redemption.card_id).first();
  if((await reconcileGiftCard(currentFunding,env,stripe,now)).state!=='paid')throw new HttpError(409,'gift_credit_unavailable');
  await reserveCredit({cardId:redemption.card_id,orderId:order.id,amountCents:redemption.credit_cents,expiresAt:redemption.expires_at},env,now);
  const invoice=await createGiftInvoice(order,redemption,env,stripe,now);
  const saved=await reconcileGiftRedemption({...order,stripe_invoice_id:invoice.id},env,stripe,now);
  const url=saved.state==='paid'?`${env.PUBLIC_ORIGIN}/order/?session_id=${encodeURIComponent(invoice.id)}`:safeUrl(invoice.hosted_invoice_url);
  if(!url)throw new HttpError(503,'payment_processing');
  return json({url,giftCreditCents:redemption.credit_cents,remainderCents:order.expected_cents-redemption.credit_cents,orderUrl:`/order/?session_id=${encodeURIComponent(invoice.id)}`});
}

async function createGiftInvoice(order,row,env,stripe,now){
  const key=step=>({idempotencyKey:`moonwell-gift-redeem-${order.id}-${step}`});
  const saved=JSON.parse(order.stripe_params),billing=await unseal(row.billing_cipher,env.GIFT_CARD_SECRET);
  const metadata={...saved.metadata,kind:'gift_redemption'};
  if(!row.stripe_customer_id){
    const customer=await stripe.customers.create({...billing,metadata:{app:APP_ID,kind:'gift_redemption',order_id:order.id},...(saved.automatic_tax.enabled?{tax:{validate_location:'immediately'}}:{})},key('customer'));
    row.stripe_customer_id=customer.id;
    await env.DB.prepare('UPDATE gift_card_redemptions SET stripe_customer_id=?,updated_at=? WHERE order_id=?').bind(customer.id,now,order.id).run();
  }
  let invoice;
  if(row.stripe_invoice_id){
    invoice=await stripe.invoices.retrieve(row.stripe_invoice_id);
    if(invoice.status!=='draft')return invoice;
  }else{
    invoice=await stripe.invoices.create({customer:row.stripe_customer_id,currency:'eur',collection_method:'send_invoice',due_date:row.expires_at,auto_advance:false,pending_invoice_items_behavior:'exclude',automatic_tax:saved.automatic_tax,...saved.invoice_creation.invoice_data,metadata,...(saved.discounts?{discounts:saved.discounts}:{})},key('invoice'));
    row.stripe_invoice_id=invoice.id;
    await env.DB.batch([
      env.DB.prepare('UPDATE gift_card_redemptions SET stripe_invoice_id=?,updated_at=? WHERE order_id=?').bind(invoice.id,now,order.id),
      env.DB.prepare('UPDATE orders SET stripe_invoice_id=?,updated_at=? WHERE id=?').bind(invoice.id,now,order.id),
    ]);
  }
  for(const [index,item] of saved.line_items.entries())await stripe.invoiceItems.create({customer:row.stripe_customer_id,invoice:invoice.id,pricing:{price:item.price},quantity:item.quantity},key(`line-${index}`));
  if(!row.stripe_credit_id){
    const credit=await stripe.customers.createBalanceTransaction(row.stripe_customer_id,{amount:-row.credit_cents,currency:'eur',description:'Moonwell gift card credit',metadata:{app:APP_ID,order_id:order.id}},key('credit'));
    row.stripe_credit_id=credit.id;
    await env.DB.prepare('UPDATE gift_card_redemptions SET stripe_credit_id=?,updated_at=? WHERE order_id=?').bind(credit.id,now,order.id).run();
  }
  // Credit is a post-tax invoice balance, never a discount on the goods.
  invoice=await stripe.invoices.finalizeInvoice(invoice.id,{auto_advance:false},key('finalize'));
  await env.DB.prepare("UPDATE gift_card_redemptions SET stage='open',updated_at=? WHERE order_id=? AND stage='creating'").bind(now,order.id).run();
  return invoice;
}

export async function reconcileGiftRedemption(order,env,stripe,now){
  const row=await env.DB.prepare('SELECT * FROM gift_card_redemptions WHERE order_id=?').bind(order.id).first();
  if(!row?.stripe_invoice_id)throw new HttpError(503,'payment_processing');
  const funding=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(row.card_id).first();
  await reconcileGiftCard(funding,env,stripe,now);
  const invoice=await stripe.invoices.retrieve(row.stripe_invoice_id,{expand:['payments.data.payment.payment_intent.latest_charge']});
  const original=JSON.parse(order.stripe_params);
  const lines=invoice.lines?.has_more?await stripe.invoices.listLineItems(invoice.id,{limit:100}):invoice.lines;
  const ids=JSON.parse(order.book_ids),prices=original.line_items;
  if(invoice.id!==row.stripe_invoice_id||invoice.metadata?.app!==APP_ID||invoice.metadata?.kind!=='gift_redemption'||invoice.metadata?.order_id!==order.id||invoice.currency!=='eur'||invoice.livemode!==(env.STRIPE_LIVEMODE==='true')||objectId(invoice.customer)!==row.stripe_customer_id)fail();
  if(invoice.status==='draft')return {...order,state:'processing'};
  if(invoice.total!==order.expected_cents||invoice.starting_balance!==-row.credit_cents||invoice.amount_due!==order.expected_cents-row.credit_cents||lines?.has_more||lines?.data?.length!==prices.length||prices.some((p,index)=>lines.data.filter(line=>objectId(line.pricing?.price_details?.price||line.price)===p.price&&line.quantity===1&&String(line.pricing?.unit_amount_decimal||line.price?.unit_amount)===String(singlePrice(ids[index]))).length!==1))fail();
  if(original.automatic_tax.enabled&&invoice.automatic_tax?.status!=='complete')fail();
  const card=await env.DB.prepare('SELECT state,expires_at FROM gift_cards WHERE id=?').bind(row.card_id).first();
  const payments=invoice.payments?.has_more?null:invoice.payments?.data||[];
  // Any cash refund or credit note holds fulfilment for review. A later stale
  // paid event never re-opens a refunded or manually reviewed order.
  const refunded=invoice.post_payment_credit_notes_amount>0||payments?.some(p=>{const c=p.payment?.payment_intent?.latest_charge;return c&&typeof c==='object'&&c.amount_refunded>0;});
  let state=order.state;
  if(card?.state!=='active'||invoice.status==='paid'&&(!Number.isSafeInteger(invoice.status_transitions?.paid_at)||invoice.status_transitions.paid_at>card.expires_at)||refunded||row.stage==='review'||state==='refunded')state='refunded';
  else if(invoice.status==='paid'&&invoice.amount_remaining===0){
    const paid=payments?.filter(p=>p.status==='paid')||[];
    if(!payments||invoice.amount_paid!==invoice.amount_due)fail();
    if(invoice.amount_due>0){
      if(!paid.length||paid.reduce((sum,p)=>sum+p.amount_paid,0)!==invoice.amount_due||paid.some(p=>{const intent=p.payment?.payment_intent,charge=intent?.latest_charge;return p.payment?.type!=='payment_intent'||typeof intent!=='object'||intent.status!=='succeeded'||intent.currency!=='eur'||intent.livemode!==invoice.livemode||typeof charge!=='object'||charge.paid!==true||charge.amount_refunded>0;}))fail();
    }
    await spendCredit(order.id,env,now);state='paid';
  }else if(invoice.status==='void'){await cancelGiftRedemption(order,row,env,stripe,now);state='expired';}
  else state='processing';
  await env.DB.batch([
    env.DB.prepare("UPDATE orders SET state=CASE WHEN state='refunded' THEN 'refunded' ELSE ? END,updated_at=? WHERE id=?").bind(state,now,order.id),
    env.DB.prepare('UPDATE gift_card_redemptions SET stage=?,updated_at=? WHERE order_id=?').bind(state==='paid'?'paid':state==='refunded'?'review':state==='expired'?'void':'open',now,order.id),
  ]);
  const cashIntent=payments?.find(p=>p.status==='paid'&&p.payment?.type==='payment_intent')?.payment?.payment_intent;
  if(objectId(cashIntent))await env.DB.prepare('UPDATE orders SET stripe_payment_intent_id=COALESCE(stripe_payment_intent_id,?) WHERE id=?').bind(objectId(cashIntent),order.id).run();
  if(state==='paid'){
    const hash=await giftCustomerKey(invoice.customer_email,env);
    if(hash){
      await env.DB.prepare('UPDATE orders SET gift_customer_hash=COALESCE(gift_customer_hash,?) WHERE id=?').bind(hash,order.id).run();
      await reserveWelcomeGift(env,{customerHash:hash,kind:'order',reference:order.id,paymentIntent:invoice.id,paidAt:invoice.status_transitions?.paid_at||now},now);
      await welcomeAccess(env,hash,order.buyer_hash,now);order={...order,gift_customer_hash:hash};
    }
  }
  return {...order,state,invoiceUrl:safeUrl(invoice.hosted_invoice_url),invoicePdfUrl:safeUrl(invoice.invoice_pdf)};
}

export async function cancelGiftRedemption(order,row,env,stripe,now){
  if(!row.stripe_invoice_id){
    // An unknown create outcome can still have produced an invoice/customer.
    // Keep the hold for operator reconciliation rather than spend it twice.
    await env.DB.prepare("UPDATE gift_card_redemptions SET stage='review',updated_at=? WHERE order_id=?").bind(now,order.id).run();return;
  }
  let invoice=await stripe.invoices.retrieve(row.stripe_invoice_id);
  if(invoice.status==='paid'){await reconcileGiftRedemption(order,env,stripe,now);return;}
  if(invoice.status==='draft'){
    // Drafts have never been exposed for payment. Finalize only after ordinary
    // retry recovery; an ambiguous/incomplete draft stays reserved for review.
    await env.DB.prepare("UPDATE gift_card_redemptions SET stage='review',updated_at=? WHERE order_id=?").bind(now,order.id).run();return;
  }
  if(invoice.status==='open')invoice=await stripe.invoices.voidInvoice(invoice.id,{}, {idempotencyKey:`moonwell-gift-redeem-${order.id}-void`});
  if(invoice.status!=='void')throw new HttpError(503,'gift_cancel_pending');
  // Stripe reverses its invoice-balance application on void. Remove that
  // returned balance from this dedicated customer before releasing the hold.
  if(row.stripe_credit_id)await stripe.customers.createBalanceTransaction(row.stripe_customer_id,{amount:row.credit_cents,currency:'eur',description:'Return unused Moonwell gift card credit',metadata:{app:APP_ID,order_id:order.id}},{idempotencyKey:`moonwell-gift-redeem-${order.id}-undo-credit`});
  await releaseCredit(order.id,env,now);
  await env.DB.batch([env.DB.prepare("UPDATE orders SET state='expired',updated_at=? WHERE id=? AND state NOT IN ('paid','refunded')").bind(now,order.id),env.DB.prepare("UPDATE gift_card_redemptions SET stage='void',updated_at=? WHERE order_id=?").bind(now,order.id)]);
}

export async function expireGiftRedemptions(env,stripe,now){
  if(env.GIFT_CARD_REDEMPTION_VERIFIED!=='true')return;
  const rows=(await env.DB.prepare("SELECT order_id FROM gift_card_redemptions WHERE stage IN ('creating','open') AND expires_at<=? LIMIT 10").bind(now).all()).results||[];
  for(const item of rows){const order=await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(item.order_id).first();const row=await env.DB.prepare('SELECT * FROM gift_card_redemptions WHERE order_id=?').bind(item.order_id).first();await cancelGiftRedemption(order,row,env,stripe,now);}
}

export async function giftRedemptionEvent(event,env,stripe,now){
  const object=event.data.object;
  if(!event.type.startsWith('invoice.')||object.metadata?.app!==APP_ID||object.metadata?.kind!=='gift_redemption')return false;
  const order=await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(object.metadata.order_id||'').first();
  if(!order)throw new HttpError(503,'order_not_ready');
  if(order.stripe_invoice_id&&order.stripe_invoice_id!==object.id)fail();
  await reconcileGiftRedemption(order,env,stripe,now);return true;
}
