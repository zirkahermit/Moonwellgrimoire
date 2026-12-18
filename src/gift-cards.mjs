import {APP_ID,HttpError,assertOrigin,buyer,configured,digest,json,readJson,signToken,verifyToken} from './commerce.mjs';
import {amountCents,availableCredit,codeHash,findCard,newGiftCode,seal,sixMonthsFrom,unseal} from './gift-card-ledger.mjs';
import {giftCardPdf} from './gift-card-pdf.mjs';

export const GIFT_CARD_TERMS='2026-12-18.1';
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const rows=async statement=>(await statement.all()).results||[];
const email=value=>typeof value==='string'&&value.trim().length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value.trim());
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base64=bytes=>{let result='';for(let p=0;p<bytes.length;p+=8192)result+=String.fromCharCode(...bytes.subarray(p,p+8192));return btoa(result);};

export function giftCardConfigured(env){
  return configured(env)&&env.GIFT_CARD_SECRET?.length>=32&&env.MAILERSEND_API_TOKEN&&email(env.GIFT_CARD_SENDER)&&/^prod_[A-Za-z0-9]+$/.test(env.GIFT_CARD_PRODUCT_ID||'');
}
export function giftCardEnabled(env){
  // The funding sale must stay closed until both email delivery and shop-wide
  // redemption have been verified with the actual account integrations.
  return Boolean(giftCardConfigured(env)&&env.GIFT_CARDS_ENABLED==='true'&&env.GIFT_CARD_REDEMPTION_VERIFIED==='true');
}
export async function giftCardConfig(request,env,now){
  const customer=await buyer(request,env,now,true);
  return json({enabled:giftCardEnabled(env),minimumCents:3000,presetCents:[3000,5000,10000],currency:'eur',validityCalendarMonths:6,termsVersion:GIFT_CARD_TERMS},200,customer.cookie?{'Set-Cookie':customer.cookie}:{});
}

export async function giftCardCheckout(request,env,stripe,now){
  if(!giftCardEnabled(env))throw new HttpError(503,'gift_cards_not_open');
  assertOrigin(request,env);
  const input=await readJson(request);
  const amount=amountCents(input.amount);
  if(!uuid(input.requestId))throw new HttpError(400,'invalid_request_id');
  if(!email(input.recipientEmail))throw new HttpError(400,'invalid_recipient_email');
  if(input.recipientEmail!==input.confirmRecipientEmail)throw new HttpError(400,'recipient_emails_do_not_match');
  if(input.termsAccepted!==true||input.termsVersion!==GIFT_CARD_TERMS)throw new HttpError(400,'gift_terms_required');
  const recipient={email:input.recipientEmail.trim(),message:typeof input.message==='string'?input.message.trim():'',from:typeof input.from==='string'?input.from.trim():''};
  if(recipient.message.length>500||recipient.from.length>80)throw new HttpError(400,'gift_message_too_long');
  const customer=await buyer(request,env,now);
  const inputHash=await digest(JSON.stringify({amount,recipient,terms:GIFT_CARD_TERMS}));
  const id=crypto.randomUUID();
  const meta={app:APP_ID,kind:'gift_card',gift_purchase_id:id,terms_version:GIFT_CARD_TERMS};
  const params={
    mode:'payment',adaptive_pricing:{enabled:false},customer_creation:'always',
    line_items:[{price_data:{currency:'eur',unit_amount:amount,product:env.GIFT_CARD_PRODUCT_ID},quantity:1}],
    // A multi-purpose monetary voucher is funded at face value. Tax on the
    // underlying books/services is calculated when the voucher is redeemed.
    automatic_tax:{enabled:false},billing_address_collection:'required',
    metadata:meta,payment_intent_data:{metadata:meta},client_reference_id:id,
    success_url:`${env.PUBLIC_ORIGIN}/gift-card/order/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url:`${env.PUBLIC_ORIGIN}/gift-card/?checkout=cancelled`,expires_at:now+3600,
    custom_text:{submit:{message:'Digital Moonwell gift card. Valid for six calendar months from payment. Delivered as a PDF to the email you chose. Keep the gift code private. Gift-card purchase terms apply; your statutory consumer rights remain protected.'}},
    invoice_creation:{enabled:true,invoice_data:{description:'Moonwell Grimoire multi-purpose gift card',metadata:meta,
      custom_fields:[{name:'Seller',value:env.INVOICE_SELLER_NAME},{name:'Organisation number',value:env.INVOICE_ORGANISATION_NUMBER}],
      footer:`Gift-card funding at face value. Valid for six calendar months from payment. Tax on the purchased goods/services is determined on redemption. Terms: ${env.PUBLIC_ORIGIN}/gift-card/. Seller address: ${env.INVOICE_SELLER_ADDRESS}. Telephone: ${env.INVOICE_SELLER_PHONE}. Support: ${env.INVOICE_CONTACT_EMAIL}.`,
    }},
  };
  await env.DB.prepare(`INSERT INTO gift_card_purchases(id,buyer_hash,request_id,amount_cents,recipient_cipher,input_hash,stripe_params,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(buyer_hash,request_id) DO NOTHING`).bind(id,customer.hash,input.requestId,amount,await seal(recipient,env.GIFT_CARD_SECRET),inputHash,JSON.stringify(params),now,now).run();
  const purchase=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE buyer_hash=? AND request_id=?').bind(customer.hash,input.requestId).first();
  if(purchase.input_hash!==inputHash)throw new HttpError(409,'request_id_already_used');
  if(now>=purchase.created_at+3600&&!purchase.stripe_session_id)throw new HttpError(409,'checkout_expired');
  const session=purchase.stripe_session_id?await stripe.checkout.sessions.retrieve(purchase.stripe_session_id):await stripe.checkout.sessions.create(JSON.parse(purchase.stripe_params),{idempotencyKey:`moonwell-gift-card-${purchase.id}`});
  await env.DB.prepare(`UPDATE gift_card_purchases SET stripe_session_id=COALESCE(stripe_session_id,?),state=CASE WHEN state='creating' THEN 'processing' ELSE state END,updated_at=? WHERE id=?`).bind(session.id,now,purchase.id).run();
  if(session.status==='expired')throw new HttpError(409,'checkout_expired');
  return json({url:session.status==='complete'?`${env.PUBLIC_ORIGIN}/gift-card/order/?session_id=${encodeURIComponent(session.id)}`:session.url});
}

export async function reconcileGiftCard(purchase,env,stripe,now){
  const session=await stripe.checkout.sessions.retrieve(purchase.stripe_session_id,{expand:['line_items.data.price.product','payment_intent.latest_charge']});
  const saved=JSON.parse(purchase.stripe_params);const item=session.line_items?.data?.[0];
  const product=typeof item?.price?.product==='string'?item.price.product:item?.price?.product?.id;
  if(session.metadata?.app!==APP_ID||session.metadata?.kind!=='gift_card'||session.metadata?.gift_purchase_id!==purchase.id||session.client_reference_id!==purchase.id||session.livemode!==(env.STRIPE_LIVEMODE==='true')||session.mode!=='payment'||session.currency!=='eur'||session.amount_total!==purchase.amount_cents||session.amount_subtotal!==purchase.amount_cents||session.line_items?.has_more||session.line_items?.data?.length!==1||item.quantity!==1||item.price.unit_amount!==purchase.amount_cents||product!==saved.line_items[0].price_data.product)throw new HttpError(409,'gift_payment_mismatch');
  const intent=session.payment_intent;
  const charge=typeof intent==='object'?intent.latest_charge:null;
  const refunded=Boolean(charge&&typeof charge==='object'&&(charge.amount_refunded>0||charge.refunded));
  if(refunded){
    await env.DB.batch([
      env.DB.prepare(`UPDATE gift_card_purchases SET state=?,updated_at=? WHERE id=?`).bind(charge.refunded?'refunded':'review',now,purchase.id),
      env.DB.prepare("UPDATE gift_cards SET state='frozen' WHERE id=?").bind(purchase.id),
      env.DB.prepare("UPDATE gift_card_mail SET state='blocked' WHERE card_id=? AND state!='sent'").bind(purchase.id),
    ]);
    return {state:charge.refunded?'refunded':'review'};
  }
  if(['refunded','review'].includes(purchase.state))return {state:purchase.state};
  if(session.payment_status!=='paid'||session.status!=='complete'){
    const state=session.status==='expired'?'expired':'processing';
    await env.DB.prepare('UPDATE gift_card_purchases SET state=?,updated_at=? WHERE id=? AND state!=\'paid\'').bind(state,now,purchase.id).run();
    return {state};
  }
  if(typeof intent!=='object'||intent.status!=='succeeded'||!charge||typeof charge!=='object'||charge.amount!==purchase.amount_cents||intent.metadata?.gift_purchase_id!==purchase.id)throw new HttpError(409,'gift_payment_mismatch');
  const issuedAt=charge.created;
  if(!Number.isSafeInteger(issuedAt)||issuedAt>now+300)throw new HttpError(409,'gift_payment_mismatch');
  const code=newGiftCode();
  await env.DB.batch([
    env.DB.prepare(`UPDATE gift_card_purchases SET state='paid',stripe_payment_intent_id=?,paid_at=COALESCE(paid_at,?),updated_at=? WHERE id=? AND state NOT IN ('refunded','review')`).bind(intent.id,issuedAt,now,purchase.id),
    env.DB.prepare(`INSERT INTO gift_cards(id,code_hash,code_cipher,original_cents,balance_cents,issued_at,expires_at) SELECT id,?,?,?,?,?,? FROM gift_card_purchases WHERE id=? AND state='paid' ON CONFLICT(id) DO NOTHING`).bind(await codeHash(code,env),await seal(code,env.GIFT_CARD_SECRET),purchase.amount_cents,purchase.amount_cents,issuedAt,sixMonthsFrom(issuedAt),purchase.id),
    env.DB.prepare(`INSERT INTO gift_card_movements(id,card_id,reference,kind,amount_cents,created_at) SELECT ?,id,?,'issue',original_cents,? FROM gift_cards WHERE id=? ON CONFLICT(reference) DO NOTHING`).bind(crypto.randomUUID(),`issue:${purchase.id}`,now,purchase.id),
    env.DB.prepare(`INSERT INTO gift_card_mail(card_id,retry_at) SELECT id,? FROM gift_cards WHERE id=? ON CONFLICT(card_id) DO NOTHING`).bind(now,purchase.id),
  ]);
  return {state:'paid'};
}

export async function giftCardStripeEvent(event,env,stripe,now){
  const object=event.data.object;
  let purchase;
  if(event.type.startsWith('checkout.')&&object.metadata?.kind==='gift_card'&&object.metadata?.app===APP_ID){
    purchase=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(object.metadata.gift_purchase_id||'').first();
    if(!purchase)throw new HttpError(503,'gift_purchase_not_ready');
    if(purchase.stripe_session_id&&purchase.stripe_session_id!==object.id)throw new HttpError(409,'gift_payment_mismatch');
    if(!purchase.stripe_session_id){await env.DB.prepare('UPDATE gift_card_purchases SET stripe_session_id=? WHERE id=? AND stripe_session_id IS NULL').bind(object.id,purchase.id).run();purchase.stripe_session_id=object.id;}
  }else if(event.type==='charge.refunded'){
    const intentId=typeof object.payment_intent==='string'?object.payment_intent:object.payment_intent?.id;
    if(!intentId)return false;
    purchase=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE stripe_payment_intent_id=?').bind(intentId).first();
    if(!purchase){
      const intent=await stripe.paymentIntents.retrieve(intentId);
      if(intent.metadata?.kind!=='gift_card'||intent.metadata?.app!==APP_ID)return false;
      purchase=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(intent.metadata.gift_purchase_id||'').first();
      if(!purchase?.stripe_session_id)throw new HttpError(503,'gift_purchase_not_ready');
    }
  }else return false;
  await reconcileGiftCard(purchase,env,stripe,now);return true;
}

export async function giftCardOrder(request,env,stripe,now){
  assertOrigin(request,env);const input=await readJson(request);const customer=await buyer(request,env,now);
  const purchase=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE stripe_session_id=? AND buyer_hash=?').bind(String(input.sessionId||''),customer.hash).first();
  if(!purchase)throw new HttpError(404,'gift_purchase_not_found');
  const result=await reconcileGiftCard(purchase,env,stripe,now);
  const mail=await env.DB.prepare('SELECT state FROM gift_card_mail WHERE card_id=?').bind(purchase.id).first();
  // The purchaser gets delivery status, never the recipient's spendable code.
  return json({...result,amountCents:purchase.amount_cents,delivery:mail?.state||'pending'});
}

export async function limitGiftLookup(request,env,now){
  const ip=request.headers.get('CF-Connecting-IP');
  if(!ip&&env.STRIPE_LIVEMODE==='true')throw new HttpError(503,'gift_lookup_unavailable');
  const bucket=await digest(`gift-lookup:${ip||'local-test'}:${Math.floor(now/900)}:${env.GIFT_CARD_SECRET}`);
  await env.DB.prepare(`INSERT INTO gift_card_rate_limits(bucket,attempts,expires_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1`).bind(bucket,now+900).run();
  const row=await env.DB.prepare('SELECT attempts FROM gift_card_rate_limits WHERE bucket=?').bind(bucket).first();
  if(row.attempts>20)throw new HttpError(429,'gift_lookup_try_later');
}
export async function giftCardBalance(request,env,now){
  if(!env.GIFT_CARD_SECRET||!env.DB)throw new HttpError(503,'gift_cards_not_open');
  assertOrigin(request,env);await limitGiftLookup(request,env,now);const input=await readJson(request);const card=await findCard(input.code,env,now);
  return json({originalCents:card.original_cents,balanceCents:card.balance_cents,availableCents:await availableCredit(card.id,env),expiresAt:card.expires_at});
}

export async function sendGiftCardMail(env,now,{fetcher=fetch}={}){
  if(!giftCardConfigured(env))return {sent:0};
  const pending=await rows(env.DB.prepare(`SELECT m.*,c.state AS card_state,c.code_cipher,c.original_cents,c.issued_at,c.expires_at,p.recipient_cipher FROM gift_card_mail m JOIN gift_cards c ON c.id=m.card_id JOIN gift_card_purchases p ON p.id=c.id WHERE m.state='pending' AND m.retry_at<=? AND c.state='active' ORDER BY m.retry_at LIMIT 3`).bind(now));
  // MailerSend does not document a server idempotency key. A crashed or
  // ambiguous send is held for provider-log review, never automatically resent.
  await env.DB.prepare("UPDATE gift_card_mail SET state='blocked' WHERE state='sending' AND lease_until<=?").bind(now).run();
  let sent=0;
  for(const message of pending){
    if(message.attempt>=8||message.expires_at<=now){await env.DB.prepare("UPDATE gift_card_mail SET state='blocked' WHERE card_id=?").bind(message.card_id).run();continue;}
    const leased=await env.DB.prepare(`UPDATE gift_card_mail SET state='sending',lease_until=?,first_attempt_at=COALESCE(first_attempt_at,?),attempt=attempt+1 WHERE card_id=? AND state='pending' AND retry_at<=? RETURNING card_id`).bind(now+120,now,message.card_id,now).first();
    if(!leased)continue;
    const recipient=await unseal(message.recipient_cipher,env.GIFT_CARD_SECRET);const code=await unseal(message.code_cipher,env.GIFT_CARD_SECRET);
    const pdf=await giftCardPdf({amountCents:message.original_cents,code,issuedAt:message.issued_at,expiresAt:message.expires_at});
    const access=await signToken({kind:'gift-pdf',id:message.card_id,exp:message.expires_at},env.GIFT_CARD_SECRET);
    const url=`${env.PUBLIC_ORIGIN}/gift-card/redeem/#${access}`;
    const value=`€${(message.original_cents/100).toFixed(2)}`;
    const html=`<h1>A Moonwell gift, chosen for you.</h1><p>${recipient.from?`${escape(recipient.from)} has sent you`:'You have received'} a <strong>${value} Moonwell Grimoire gift card</strong>.</p>${recipient.message?`<p>${escape(recipient.message).replaceAll('\n','<br>')}</p>`:''}<p>Your PDF is attached. It contains your personal code, value and expiry date. Choose a book to study or a reading or guided session from the available catalogue. Any unspent credit stays on your card until expiry.</p><p><a href="${url}">Open your gift card</a></p><p>Valid for six calendar months from purchase, until ${new Date(message.expires_at*1000).toISOString()}. Keep the PDF, code and private link safe.</p><p>With warmth,<br>Zirka Hermit<br>Moonwell Grimoire</p><p>Questions? <a href="mailto:${escape(env.INVOICE_CONTACT_EMAIL)}">${escape(env.INVOICE_CONTACT_EMAIL)}</a></p>`;
    try{
      const response=await fetcher('https://api.mailersend.com/v1/email',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${env.MAILERSEND_API_TOKEN}`},signal:AbortSignal.timeout(20000),body:JSON.stringify({from:{name:'Moonwell Grimoire',email:env.GIFT_CARD_SENDER},to:[{email:recipient.email}],subject:`Your ${value} Moonwell Grimoire gift card`,html,attachments:[{filename:'Moonwell-Grimoire-Gift-Card.pdf',content:base64(pdf),disposition:'attachment'}],tags:['moonwell-gift-card',`mw-gift-${message.card_id}`],settings:{track_clicks:false,track_opens:false,track_content:false}})});
      if(response.status===202&&response.headers.get('x-message-id')){
        await env.DB.prepare("UPDATE gift_card_mail SET state='sent',provider_id=?,sent_at=?,lease_until=NULL WHERE card_id=?").bind(response.headers.get('x-message-id'),now,message.card_id).run();sent++;
      }else if(response.status===429){
        // An explicit quota rejection did not accept the email and is safe to retry.
        await env.DB.prepare("UPDATE gift_card_mail SET state='pending',retry_at=?,lease_until=NULL WHERE card_id=?").bind(now+Math.min(3600,60*2**message.attempt),message.card_id).run();
      }else{
        await env.DB.prepare("UPDATE gift_card_mail SET state='blocked',lease_until=NULL WHERE card_id=?").bind(message.card_id).run();
      }
    }catch{
      await env.DB.prepare("UPDATE gift_card_mail SET state='blocked',lease_until=NULL WHERE card_id=?").bind(message.card_id).run();
    }
  }
  await env.DB.prepare('DELETE FROM gift_card_rate_limits WHERE expires_at<?').bind(now).run();
  return {sent};
}

export async function giftCardAccess(request,env,now){
  assertOrigin(request,env);const input=await readJson(request);const token=await verifyToken(input.token,env.GIFT_CARD_SECRET,now);
  if(token.kind!=='gift-pdf'||!uuid(token.id))throw new HttpError(403,'gift_card_unavailable');
  const card=await env.DB.prepare("SELECT * FROM gift_cards WHERE id=? AND state='active' AND expires_at>?").bind(token.id,now).first();
  if(!card)throw new HttpError(404,'gift_card_unavailable');
  return json({code:await unseal(card.code_cipher,env.GIFT_CARD_SECRET),originalCents:card.original_cents,balanceCents:card.balance_cents,availableCents:await availableCredit(card.id,env),expiresAt:card.expires_at});
}
