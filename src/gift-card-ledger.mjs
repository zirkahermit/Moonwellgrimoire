import {HttpError,signToken,digest} from './commerce.mjs';

const enc=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const unb64=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-value.length%4)%4)),c=>c.charCodeAt(0));

export function amountCents(value){
  // Parse decimals as strings. Never round binary floats into a customer's credit.
  if(typeof value!=='string'||!/^\d{1,6}(?:[.,]\d{1,2})?$/.test(value.trim()))throw new HttpError(400,'invalid_gift_amount');
  const [euros,cents='']=value.trim().replace(',','.').split('.');
  const amount=Number(euros)*100+Number(cents.padEnd(2,'0'));
  if(amount<3000)throw new HttpError(400,'gift_minimum_30');
  if(amount>99999999)throw new HttpError(400,'gift_amount_too_large');
  return amount;
}

export function sixMonthsFrom(timestamp){
  const from=new Date(timestamp*1000);
  const end=new Date(Date.UTC(from.getUTCFullYear(),from.getUTCMonth()+7,0,from.getUTCHours(),from.getUTCMinutes(),from.getUTCSeconds()));
  end.setUTCDate(Math.min(from.getUTCDate(),end.getUTCDate()));
  return Math.floor(end.getTime()/1000);
}

export async function seal(value,secret){
  const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode(secret)),{name:'AES-GCM'},false,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  return `v1.${b64(iv)}.${b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(value)))))}`;
}
export async function unseal(value,secret){
  const [version,iv,data]=String(value).split('.');
  if(version!=='v1'||!iv||!data)throw new Error('Invalid encrypted gift data');
  const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode(secret)),{name:'AES-GCM'},false,['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},key,unb64(data))));
}

export function newGiftCode(){
  // 160 random bits; printable code avoids ambiguous 0/O and 1/I characters.
  const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let text='';const bytes=crypto.getRandomValues(new Uint8Array(32));
  for(const n of bytes)text+=alphabet[n&31];
  return `MW-${text.match(/.{1,4}/g).join('-')}`;
}
export function normaliseCode(value){
  if(typeof value!=='string'||value.length>80)throw new HttpError(404,'gift_card_unavailable');
  const clean=value.toUpperCase().replace(/[\s-]/g,'');
  if(!/^MW[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{32}$/.test(clean))throw new HttpError(404,'gift_card_unavailable');
  return clean;
}
export async function codeHash(code,env){
  const signed=await signToken({kind:'gift-code',value:normaliseCode(code)},env.GIFT_CARD_SECRET);
  return digest(signed);
}
export async function findCard(code,env,now){
  const card=await env.DB.prepare('SELECT * FROM gift_cards WHERE code_hash=?').bind(await codeHash(code,env)).first();
  if(!card||card.state!=='active'||card.expires_at<=now)throw new HttpError(404,'gift_card_unavailable');
  return card;
}
export async function availableCredit(cardId,env){
  const row=await env.DB.prepare(`SELECT c.balance_cents-COALESCE((SELECT SUM(h.amount_cents) FROM gift_card_holds h WHERE h.card_id=c.id AND h.state='held'),0) AS available FROM gift_cards c WHERE c.id=?`).bind(cardId).first();
  return row?.available??0;
}

export async function reserveCredit({cardId,orderId,amountCents:amount,expiresAt},env,now){
  if(!Number.isSafeInteger(amount)||amount<=0||!Number.isSafeInteger(expiresAt)||expiresAt<=now)throw new HttpError(400,'invalid_gift_reservation');
  const id=crypto.randomUUID();
  // One INSERT ... SELECT checks unspent funds and active holds atomically in D1.
  // Holds never silently expire: void/expire the external invoice first, then release.
  await env.DB.prepare(`INSERT INTO gift_card_holds(id,card_id,order_id,amount_cents,created_at,expires_at)
    SELECT ?,c.id,?,?,?,? FROM gift_cards c WHERE c.id=? AND c.state='active' AND c.expires_at>? AND c.expires_at>=?
    AND c.balance_cents-COALESCE((SELECT SUM(amount_cents) FROM gift_card_holds WHERE card_id=c.id AND state='held'),0)>=?
    ON CONFLICT(order_id) DO NOTHING`).bind(id,orderId,amount,now,expiresAt,cardId,now,expiresAt,amount).run();
  const hold=await env.DB.prepare('SELECT * FROM gift_card_holds WHERE order_id=?').bind(orderId).first();
  if(!hold||hold.card_id!==cardId||hold.amount_cents!==amount||hold.state!=='held')throw new HttpError(409,'gift_credit_unavailable');
  await env.DB.prepare(`INSERT INTO gift_card_movements(id,card_id,reference,kind,amount_cents,created_at) VALUES(?,?,?,'reserve',?,?) ON CONFLICT(reference) DO NOTHING`).bind(crypto.randomUUID(),cardId,`reserve:${orderId}`,amount,now).run();
  return hold;
}

export async function spendCredit(orderId,env,now){
  const hold=await env.DB.prepare('SELECT * FROM gift_card_holds WHERE order_id=?').bind(orderId).first();
  if(!hold||hold.state==='released')throw new HttpError(409,'gift_reservation_unavailable');
  if(hold.state==='spent')return hold;
  // Idempotent movement is the transaction marker, written last in the same batch.
  await env.DB.batch([
    env.DB.prepare(`UPDATE gift_cards SET balance_cents=balance_cents-? WHERE id=? AND balance_cents>=? AND EXISTS(SELECT 1 FROM gift_card_holds WHERE order_id=? AND state='held')`).bind(hold.amount_cents,hold.card_id,hold.amount_cents,orderId),
    env.DB.prepare(`UPDATE gift_card_holds SET state='spent' WHERE order_id=? AND state='held'`).bind(orderId),
    env.DB.prepare(`INSERT INTO gift_card_movements(id,card_id,reference,kind,amount_cents,created_at) VALUES(?,?,?,'spend',?,?) ON CONFLICT(reference) DO NOTHING`).bind(crypto.randomUUID(),hold.card_id,`spend:${orderId}`,hold.amount_cents,now),
  ]);
  return {...hold,state:'spent'};
}

export async function releaseCredit(orderId,env,now){
  // Caller must first verify the external payment request is definitively void/expired.
  const hold=await env.DB.prepare('SELECT * FROM gift_card_holds WHERE order_id=?').bind(orderId).first();
  if(!hold||hold.state!=='held')return;
  await env.DB.batch([
    env.DB.prepare("UPDATE gift_card_holds SET state='released' WHERE order_id=? AND state='held'").bind(orderId),
    env.DB.prepare(`INSERT INTO gift_card_movements(id,card_id,reference,kind,amount_cents,created_at) VALUES(?,?,?,'release',?,?) ON CONFLICT(reference) DO NOTHING`).bind(crypto.randomUUID(),hold.card_id,`release:${orderId}`,hold.amount_cents,now),
  ]);
}
