import {HttpError,json,readBody,readJson,assertOrigin,digest,buyer,verifyToken,giftLinks,giftFile} from './commerce.mjs';
import SESSION from '../data/session-config.json' with {type: 'json'};

const encoder=new TextEncoder();
const uidPattern=/^[A-Za-z0-9_-]{16,80}$/;
function ready(env){return env.DB&&env.BOOK_FILES&&env.STRIPE_SECRET_KEY&&env.CAL_WEBHOOK_SECRET?.length>=32&&env.DOWNLOAD_SIGNING_SECRET?.length>=32&&env.BUYER_SIGNING_SECRET?.length>=32;}
function same(a,b){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}

async function payment(stripe,id,env){
  if(!/^pi_[A-Za-z0-9]+$/.test(id||''))throw new HttpError(409,'payment_mismatch');
  const p=await stripe.paymentIntents.retrieve(id,{expand:['latest_charge']});
  if(p.livemode!==(env.STRIPE_LIVEMODE==='true')||p.amount!==SESSION.priceCents||p.currency!=='eur')throw new HttpError(409,'payment_mismatch');
  const charge=typeof p.latest_charge==='object'?p.latest_charge:null;
  if(charge&&(charge.refunded===true||(charge.amount>0&&charge.amount_refunded>=charge.amount)))return 'refunded';
  if(p.status!=='succeeded'||p.amount_received!==SESSION.priceCents||!charge||charge.paid!==true)throw new HttpError(403,'payment_not_confirmed');
  return 'paid';
}

export async function calGiftWebhook(request,env,stripe,now){
  if(!ready(env))throw new HttpError(503,'gifts_unavailable');
  const raw=await readBody(request,256*1024);
  const signature=request.headers.get('X-Cal-Signature-256')||'';
  const key=await crypto.subtle.importKey('raw',encoder.encode(env.CAL_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(raw)));
  const expected=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  if(!/^[a-f0-9]{64}$/.test(signature)||!same(signature,expected))throw new HttpError(400,'invalid_webhook_signature');
  let event;try{event=JSON.parse(raw);}catch{throw new HttpError(400,'invalid_json');}
  // Ignore other events and all existing Zirka bookings on this shared account.
  const p=event.payload;
  if(event.triggerEvent!=='BOOKING_PAID'||p?.eventTypeId!==SESSION.eventTypeId)return json({received:true});
  if(p.organizer?.id!==3339530||p.organizer?.username!=='zirka-hermit'||!uidPattern.test(p.uid||'')||p.status!=='ACCEPTED'||p.price!==SESSION.priceCents||String(p.currency).toLowerCase()!=='eur')throw new HttpError(409,'booking_mismatch');
  const intent=p.metadata?.externalId;
  const state=await payment(stripe,intent,env),hash=await digest(p.uid);
  const existing=await env.DB.prepare('SELECT * FROM session_gifts WHERE uid_hash=?').bind(hash).first();
  if(existing&&existing.payment_intent_id!==intent)throw new HttpError(409,'booking_mismatch');
  await env.DB.prepare(`INSERT INTO session_gifts(uid_hash,payment_intent_id,state,created_at,verified_at) VALUES(?,?,?,?,?)
    ON CONFLICT(uid_hash) DO UPDATE SET state=CASE WHEN session_gifts.state='refunded' THEN 'refunded' ELSE excluded.state END,verified_at=excluded.verified_at`).bind(hash,intent,state,now,now).run();
  return json({received:true});
}

async function checkedEntitlement(hash,env,stripe,now){
  const row=await env.DB.prepare('SELECT * FROM session_gifts WHERE uid_hash=?').bind(hash).first();
  if(!row)return null;
  if(row.state!=='paid')throw new HttpError(403,'download_unavailable');
  const state=await payment(stripe,row.payment_intent_id,env);
  await env.DB.prepare('UPDATE session_gifts SET state=?,verified_at=? WHERE uid_hash=?').bind(state,now,hash).run();
  if(state!=='paid')throw new HttpError(403,'download_unavailable');
  return row;
}

export async function sessionGiftAccess(request,env,stripe,now){
  if(!ready(env))throw new HttpError(503,'gifts_unavailable');
  assertOrigin(request,env);
  const input=await readJson(request);
  if(!uidPattern.test(input.uid||''))throw new HttpError(400,'invalid_booking_reference');
  // Cal's random UID is a private capability for these complimentary files only.
  // A redirect, email address, booking integer or browser-supplied payment status grants nothing.
  const hash=await digest(input.uid),row=await checkedEntitlement(hash,env,stripe,now);
  if(!row)return json({state:'checking',gifts:[]},202);
  const customer=await buyer(request,env,now,true);
  await env.DB.prepare('INSERT INTO session_gift_access(uid_hash,buyer_hash,created_at) VALUES(?,?,?) ON CONFLICT(uid_hash,buyer_hash) DO NOTHING').bind(hash,customer.hash,now).run();
  return json({state:'paid',gifts:await giftLinks('session',hash,customer.hash,env,now)},200,customer.cookie?{'Set-Cookie':customer.cookie}:{});
}

export async function downloadSessionGift(request,env,stripe,now){
  if(!ready(env))throw new HttpError(503,'gifts_unavailable');
  const url=new URL(request.url),gift=url.pathname.slice('/api/session-gift/'.length);
  const customer=await buyer(request,env,now);
  const token=await verifyToken(url.searchParams.get('token'),env.DOWNLOAD_SIGNING_SECRET,now);
  if(token.kind!=='gift'||token.source!=='session'||token.gift!==gift||token.buyer!==customer.hash)throw new HttpError(403,'invalid_access');
  const access=await env.DB.prepare('SELECT uid_hash FROM session_gift_access WHERE uid_hash=? AND buyer_hash=?').bind(token.reference,customer.hash).first();
  if(!access||!await checkedEntitlement(token.reference,env,stripe,now))throw new HttpError(403,'download_unavailable');
  return giftFile(request,env,gift);
}
