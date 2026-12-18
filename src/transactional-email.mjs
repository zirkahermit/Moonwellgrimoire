import {normalisePaymentEmail} from './gift-ledger.mjs';

const encoder=new TextEncoder();
const FROM='orders@moonwellgrimoire.com';
export function emailConfigured(env){return Boolean(env.MAILERSEND_API_TOKEN&&env.DB&&env.DOWNLOAD_SIGNING_SECRET);}
const base64=bytes=>btoa(String.fromCharCode(...bytes));
const unbase64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
async function encryptionKey(env){
  const material=await crypto.subtle.importKey('raw',encoder.encode(env.DOWNLOAD_SIGNING_SECRET),'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:encoder.encode('moonwell-transactional-v1'),info:encoder.encode('encrypted-email-outbox')},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealDelivery(payload,env){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await encryptionKey(env),encoder.encode(JSON.stringify(payload))));
  return `${base64(iv)}.${base64(bytes)}`;
}
export async function openDelivery(value,env){
  const [iv,data]=value.split('.');
  const decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:unbase64(iv)},await encryptionKey(env),unbase64(data));
  return JSON.parse(new TextDecoder().decode(decrypted));
}
export async function queueEmail(env,{id,to,subject,text,attachments},now){
  const recipient=normalisePaymentEmail(to);
  if(!recipient)throw new Error('Invalid delivery address');
  const payload=await sealDelivery({to:recipient,subject,text,...(attachments?{attachments}:{})},env);
  await env.DB.prepare(`INSERT INTO transactional_email(id,payload,state,next_attempt,created_at) VALUES(?,?,'pending',?,?) ON CONFLICT(id) DO NOTHING`).bind(id,payload,now,now).run();
}
export async function flushEmail(env,now,{fetcher=fetch,limit=5}={}){
  if(!emailConfigured(env))return {configured:false,sent:0};
  const rows=(await env.DB.prepare(`SELECT id,payload,attempts FROM transactional_email WHERE payload IS NOT NULL AND ((state IN ('pending','paused') AND next_attempt<=?) OR (state='sending' AND lease_until<?)) ORDER BY next_attempt LIMIT ?`).bind(now,now,Math.min(10,limit)).all()).results;
  let sent=0;
  for(const row of rows){
    const lease=crypto.randomUUID();
    await env.DB.prepare(`UPDATE transactional_email SET state='sending',lease_token=?,lease_until=?,attempts=attempts+1 WHERE id=? AND ((state IN ('pending','paused') AND next_attempt<=?) OR (state='sending' AND lease_until<?))`).bind(lease,now+120,row.id,now,now).run();
    const owned=await env.DB.prepare('SELECT id FROM transactional_email WHERE id=? AND lease_token=?').bind(row.id,lease).first();
    if(!owned)continue;
    let response;
    try{
      const payload=await openDelivery(row.payload,env);
      response=await fetcher('https://api.mailersend.com/v1/email',{method:'POST',headers:{Authorization:`Bearer ${env.MAILERSEND_API_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({from:{email:FROM,name:'Moonwell Grimoire'},to:[{email:payload.to}],reply_to:{email:'contact@zirkahermit.com',name:'Moonwell Grimoire'},subject:payload.subject,text:payload.text,settings:{track_clicks:false,track_opens:false,track_content:false},...(payload.attachments?{attachments:payload.attachments}:{}),tags:['moonwell-transactional']}),signal:AbortSignal.timeout(20000)});
      const messageId=response.headers.get('x-message-id');
      // An accepted request without an ID or with paused sending is not delivery success.
      if(response.status===202&&messageId&&!response.headers.get('x-send-paused')){
        await env.DB.prepare(`UPDATE transactional_email SET state='sent',payload=NULL,message_id=?,last_status=?,sent_at=?,lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=?`).bind(messageId,202,now,row.id,lease).run();sent++;continue;
      }
      if(response.status===202&&messageId){
        // MailerSend already owns this message. Do not submit a duplicate while paused.
        await env.DB.prepare(`UPDATE transactional_email SET state='paused',message_id=?,last_status=202,next_attempt=?,lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=?`).bind(messageId,now+86400*365,row.id,lease).run();continue;
      }
    }catch{/* Persist only a status, never provider bodies, credentials or recipient data. */}
    const status=response?.status||0,permanent=[400,401,403,404,422].includes(status),failed=permanent||row.attempts>=9;
    await env.DB.prepare(`UPDATE transactional_email SET state=?,last_status=?,next_attempt=?,lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=?`).bind(failed?'failed':'pending',status,now+Math.min(86400,60*2**Math.min(row.attempts,10)),row.id,lease).run();
  }
  // Purge exhausted delivery payloads after 30 days; retain non-sensitive audit state.
  await env.DB.prepare("UPDATE transactional_email SET payload=NULL WHERE state='failed' AND created_at<?").bind(now-30*86400).run();
  return {configured:true,sent};
}
export async function queueBookEmail(env,order,session,accessUrl,now){
  if(!env.MAILERSEND_API_TOKEN)return;
  const to=normalisePaymentEmail(session.customer_details?.email||session.invoice?.customer_email);
  if(!to)return;
  await queueEmail(env,{id:`book:${order.id}`,to,subject:'Your Moonwell Grimoire books are ready',text:`Your payment is confirmed.\n\nOpen your private link to download your books and access any welcome gifts included with your first purchase:\n${accessUrl}\n\nKeep this link private. It restores your purchased books on another device.\n\nYour invoice is issued separately by Stripe.\nOrder reference: ${order.id}\n\nFor help, reply to this email.\nMoonwell Grimoire\nhttps://moonwellgrimoire.com`},now);
}
