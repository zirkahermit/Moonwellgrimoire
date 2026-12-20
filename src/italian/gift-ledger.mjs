import EVENTS from '../../data/italian/gift-events.json' with {type:'json'};

export function normalisePaymentEmail(value){
  if(typeof value!=='string')return null;
  const email=value.trim().normalize('NFC').toLowerCase();
  return email.length<=254&&/^[^\s@\x00-\x1f]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)?email:null;
}

export async function giftCustomerKey(value,env){
  const email=normalisePaymentEmail(value);
  if(!email)return null;
  const bytes=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',bytes.encode(env.DOWNLOAD_SIGNING_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const result=new Uint8Array(await crypto.subtle.sign('HMAC',key,bytes.encode('zirka-welcome-email-v1:'+email)));
  return Array.from(result,b=>b.toString(16).padStart(2,'0')).join('');
}

export function paymentTime(value,now){return Number.isSafeInteger(value)&&value>0&&value<=now+300?value:now;}

export async function reserveWelcomeGift(env,{customerHash,kind,reference,paymentIntent,paidAt},now){
  if(!/^[a-f0-9]{64}$/.test(customerHash||'')||!['order','session','workshop'].includes(kind)||!reference||!/^pi_[A-Za-z0-9]+$/.test(paymentIntent||''))return null;
  // The primary key is the atomic cross-channel uniqueness rule. An earlier
  // authoritative payment can arrive later via a retried webhook, but never adds a second award.
  await env.DB.prepare(`INSERT INTO welcome_gift_awards(customer_hash,qualifying_kind,qualifying_reference,payment_intent_id,paid_at,awarded_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(customer_hash) DO UPDATE SET
    qualifying_kind=excluded.qualifying_kind,qualifying_reference=excluded.qualifying_reference,
    payment_intent_id=excluded.payment_intent_id,paid_at=excluded.paid_at
    WHERE excluded.paid_at<welcome_gift_awards.paid_at`).bind(customerHash,kind,reference,paymentIntent,paymentTime(paidAt,now),now).run();
  return env.DB.prepare('SELECT * FROM welcome_gift_awards WHERE customer_hash=?').bind(customerHash).first();
}

export async function welcomeAccess(env,customerHash,buyerHash,now){
  await env.DB.prepare('INSERT INTO welcome_gift_access(customer_hash,buyer_hash,created_at) VALUES(?,?,?) ON CONFLICT(customer_hash,buyer_hash) DO NOTHING').bind(customerHash,buyerHash,now).run();
}

export function giftEvent(eventTypeId){return EVENTS.find(e=>e.eventTypeId===eventTypeId);}

export async function sessionGiftPayment(stripe,id,env,event){
  if(!event||!/^pi_[A-Za-z0-9]+$/.test(id||''))return {state:'mismatch'};
  const intent=await stripe.paymentIntents.retrieve(id,{expand:['latest_charge']});
  if(intent.livemode!==(env.STRIPE_LIVEMODE==='true')||intent.amount!==event.priceCents||intent.currency!==event.currency)return {state:'mismatch'};
  const charge=typeof intent.latest_charge==='object'?intent.latest_charge:null;
  if(charge&&(charge.refunded===true||(charge.amount>0&&charge.amount_refunded>=charge.amount)))return {state:'refunded',intent};
  if(intent.status!=='succeeded'||intent.amount_received!==event.priceCents||!charge||charge.paid!==true)return {state:'unpaid',intent};
  return {state:'paid',intent};
}
