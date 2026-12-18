import {queueEmail} from './transactional-email.mjs';
import {HttpError,json,readBody,readJson,assertOrigin,digest,buyer,giftLinks,downloadGift,paidWelcomeAward} from './commerce.mjs';
import {giftEvent,sessionGiftPayment,giftCustomerKey,normalisePaymentEmail,reserveWelcomeGift,welcomeAccess,paymentTime} from './gift-ledger.mjs';

const encoder=new TextEncoder(),uidPattern=/^[A-Za-z0-9_-]{16,80}$/;
function ready(env){return env.DB&&env.BOOK_FILES&&env.STRIPE_SECRET_KEY&&env.CAL_WEBHOOK_SECRET?.length>=32&&env.DOWNLOAD_SIGNING_SECRET?.length>=32&&env.BUYER_SIGNING_SECRET?.length>=32;}
function same(a,b){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
function requirePayment(result){
  if(result.state==='mismatch')throw new HttpError(409,'payment_mismatch');
  if(result.state==='unpaid')throw new HttpError(403,'payment_not_confirmed');
}

export async function calGiftWebhook(request,env,stripe,now){
  if(!ready(env))throw new HttpError(503,'gifts_unavailable');
  const raw=await readBody(request,256*1024),signature=request.headers.get('X-Cal-Signature-256')||'';
  const key=await crypto.subtle.importKey('raw',encoder.encode(env.CAL_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(raw)));
  const expected=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  if(!/^[a-f0-9]{64}$/.test(signature)||!same(signature,expected))throw new HttpError(400,'invalid_webhook_signature');
  let event;try{event=JSON.parse(raw);}catch{throw new HttpError(400,'invalid_json');}
  const p=event?.payload,config=giftEvent(p?.eventTypeId);
  // Only explicitly configured Moonwell events participate; existing Zirka events never do.
  if(event?.triggerEvent!=='BOOKING_PAID'||!config)return json({received:true});
  if(p.organizer?.id!==config.organizerId||p.organizer?.username!==config.organizerUsername||!uidPattern.test(p.uid||'')||p.status!=='ACCEPTED'||p.price!==config.priceCents||String(p.currency).toLowerCase()!==config.currency)throw new HttpError(409,'booking_mismatch');
  const email=normalisePaymentEmail(p.attendees?.[0]?.email);
  if(!email||(p.metadata?.bookerEmail&&normalisePaymentEmail(p.metadata.bookerEmail)!==email))throw new HttpError(409,'booking_mismatch');
  const intentId=p.metadata?.externalId,result=await sessionGiftPayment(stripe,intentId,env,config);
  requirePayment(result);
  const metadata=result.intent?.metadata;
  if((metadata?.eventTypeId&&String(metadata.eventTypeId)!==String(config.eventTypeId))||(metadata?.bookerEmail&&normalisePaymentEmail(metadata.bookerEmail)!==email))throw new HttpError(409,'payment_mismatch');
  const hash=await digest(p.uid),customerHash=await giftCustomerKey(email,env);
  const existing=await env.DB.prepare('SELECT * FROM session_gifts WHERE uid_hash=?').bind(hash).first();
  if(existing&&(existing.payment_intent_id!==intentId||(existing.customer_hash&&existing.customer_hash!==customerHash)))throw new HttpError(409,'booking_mismatch');
  await env.DB.prepare(`INSERT INTO session_gifts(uid_hash,payment_intent_id,state,created_at,verified_at,customer_hash,event_type_id) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(uid_hash) DO UPDATE SET state=CASE WHEN session_gifts.state='refunded' THEN 'refunded' ELSE excluded.state END,verified_at=excluded.verified_at,customer_hash=COALESCE(session_gifts.customer_hash,excluded.customer_hash)`).bind(hash,intentId,result.state,now,now,customerHash,config.eventTypeId).run();
  if(result.state==='paid')await reserveWelcomeGift(env,{customerHash,kind:config.kind,reference:hash,paymentIntent:intentId,paidAt:paymentTime(result.intent.latest_charge?.created,now)},now);
  if(result.state==='paid'&&env.MAILERSEND_API_TOKEN)await queueEmail(env,{id:'session:'+hash,to:email,subject:'Your Moonwell welcome gifts are ready',text:`Your session payment is confirmed. Open your private link to access your welcome pack:\n${env.PUBLIC_ORIGIN}/welcome-gifts/#uid=${encodeURIComponent(p.uid)}\n\nKeep this link private. Cal.com sends your appointment details separately. For help, reply to this email.\nMoonwell Grimoire`},now);
  return json({received:true});
}

async function checkedEntitlement(hash,env,stripe,now){
  const row=await env.DB.prepare('SELECT * FROM session_gifts WHERE uid_hash=?').bind(hash).first();
  if(!row)return null;
  if(row.state!=='paid')throw new HttpError(403,'download_unavailable');
  const result=await sessionGiftPayment(stripe,row.payment_intent_id,env,giftEvent(row.event_type_id));requirePayment(result);
  await env.DB.prepare('UPDATE session_gifts SET state=?,verified_at=? WHERE uid_hash=?').bind(result.state,now,hash).run();
  if(result.state!=='paid')throw new HttpError(403,'download_unavailable');
  return row;
}

export async function sessionGiftAccess(request,env,stripe,now){
  if(!ready(env))throw new HttpError(503,'gifts_unavailable');
  assertOrigin(request,env);const input=await readJson(request);
  if(!uidPattern.test(input?.uid||''))throw new HttpError(400,'invalid_booking_reference');
  const hash=await digest(input.uid),row=await checkedEntitlement(hash,env,stripe,now);
  if(!row)return json({state:'checking',gifts:[]},202);
  const customer=await buyer(request,env,now,true);
  const award=await paidWelcomeAward(row.customer_hash,env,stripe,now);
  if(!award)return json({state:'paid',giftStatus:'unavailable',gifts:[]},200,customer.cookie?{'Set-Cookie':customer.cookie}:{});
  await welcomeAccess(env,row.customer_hash,customer.hash,now);
  const first=award.qualifying_kind===giftEvent(row.event_type_id).kind&&award.qualifying_reference===hash;
  return json({state:'paid',giftStatus:first?'first_purchase':'already_unlocked',gifts:await giftLinks('welcome',row.customer_hash,customer.hash,env,now)},200,customer.cookie?{'Set-Cookie':customer.cookie}:{});
}

export async function downloadSessionGift(request,env,stripe,now){return downloadGift(request,env,stripe,now);}
