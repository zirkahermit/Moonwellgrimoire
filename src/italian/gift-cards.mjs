import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {HttpError,json,assertOrigin,readJson,buyer,mac,signToken,verifyToken,quoteBooks,giftLinks} from './commerce.mjs';
import SERVICES from '../../data/italian/services.json' with {type:'json'};
import {giftCustomerKey,reserveWelcomeGift,welcomeAccess,normalisePaymentEmail} from './gift-ledger.mjs';
import {queueEmail,sealDelivery,openDelivery,emailConfigured} from './transactional-email.mjs';

export const GIFT_TERMS='2026-12-20.1';
const app='zirka_gift_card',redemptionApp='zirka_gift_redemption';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const money=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(n/100);
const catalogue=env=>typeof env.STRIPE_CATALOG==='string'?JSON.parse(env.STRIPE_CATALOG):env.STRIPE_CATALOG;
export function giftCardsReady(env){return Boolean(env.GIFT_STRIPE_SECRET_KEY)&&env.GIFT_CARDS_ENABLED==='true'&&emailConfigured(env)&&env.GIFT_CARD_PRODUCT&&env.GIFT_REDEMPTION_ENABLED==='true';}
function requireReady(env){if(!giftCardsReady(env))throw new HttpError(503,'gift_cards_not_open');}
export function sixMonthsAfter(timestamp){
 const d=new Date(timestamp*1000),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+6);
 const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return Math.floor(d.getTime()/1000);
}
export async function giftCardCode(id,env){return `${id}.${await mac('zirka-gift-card-v1:'+id,env.DOWNLOAD_SIGNING_SECRET)}`;}
export async function verifiedCard(code,env,stripe,now,{allowExpired=false}={}){
 const match=typeof code==='string'&&code.trim().match(/^([a-f0-9-]{36})\.([A-Za-z0-9_-]{43})$/);
 if(!match||!uuid.test(match[1]))throw new HttpError(403,'gift_card_unavailable');
 const expected=await giftCardCode(match[1],env);let diff=expected.length^code.trim().length;
 for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^(code.trim().charCodeAt(i)||0);
 if(diff)throw new HttpError(403,'gift_card_unavailable');
 const purchase=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(match[1]).first();
 if(!purchase||!purchase.stripe_session_id)throw new HttpError(403,'gift_card_unavailable');
 if((await reconcileGiftPurchase(purchase,env,stripe,now)).state!=='paid')throw new HttpError(403,'gift_card_unavailable');
 const card=await env.DB.prepare('SELECT * FROM gift_cards WHERE id=?').bind(match[1]).first();
 if(!card||card.state!=='active'||(!allowExpired&&card.expires_at<=now))throw new HttpError(403,'gift_card_unavailable');return card;
}
function checkoutLink(url){try{const u=new URL(url);if(u.protocol==='https:'&&u.hostname==='checkout.stripe.com')return u.href;}catch{}throw new HttpError(502,'invalid_checkout_response');}
export async function buyGiftCard(request,env,stripe,now){
 requireReady(env);assertOrigin(request,env);const input=await readJson(request);
 const to=normalisePaymentEmail(input.email);
 if(!to||!Number.isSafeInteger(input.amount)||input.amount<3000||input.amount>100000||!uuid.test(input.requestId||''))throw new HttpError(400,'invalid_gift_details');
 if(input.termsAccepted!==true||input.termsVersion!==GIFT_TERMS)throw new HttpError(400,'gift_terms_required');
 const message=typeof input.message==='string'?input.message.trim():'';if(message.length>300)throw new HttpError(400,'gift_message_too_long');
 const customer=await buyer(request,env,now,true),id=crypto.randomUUID();
 const params={mode:'payment',locale:'it',integration_identifier:'zirka_gift_card_qmjnzvtr',adaptive_pricing:{enabled:false},customer_creation:'always',
  line_items:[{quantity:1,price_data:{currency:'eur',product:env.GIFT_CARD_PRODUCT,unit_amount:input.amount,tax_behavior:'inclusive'}}],
  automatic_tax:{enabled:env.STRIPE_AUTOMATIC_TAX==='true'},billing_address_collection:'required',name_collection:{individual:{enabled:true,optional:false}},tax_id_collection:{enabled:true},
  expires_at:now+3600,success_url:env.PUBLIC_ORIGIN+'/gift-card-ordine?session_id={CHECKOUT_SESSION_ID}',cancel_url:env.PUBLIC_ORIGIN+'/gift-card/?cancelled=1',
  client_reference_id:id,metadata:{app,card_id:id,terms_version:GIFT_TERMS},payment_intent_data:{metadata:{app,card_id:id}},
  invoice_creation:{enabled:true,invoice_data:{description:'Gift card digitale di Zirka Hermit',metadata:{app,card_id:id},footer:`Gift card da ${money(input.amount)}. Valida sei mesi dal pagamento confermato. Condizioni: ${env.PUBLIC_ORIGIN}/gift-card/#gift-card-terms. Support: contact@zirkahermit.com. Seller: ${env.INVOICE_SELLER_NAME}. Organisation: ${env.INVOICE_ORGANISATION_NUMBER}. Address: ${env.INVOICE_SELLER_ADDRESS}. Telephone: ${env.INVOICE_SELLER_PHONE}.`}}};
 await env.DB.prepare(`INSERT INTO gift_card_purchases(id,buyer_hash,request_id,amount_cents,delivery,stripe_params,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(buyer_hash,request_id) DO NOTHING`).bind(id,customer.hash,input.requestId,input.amount,await sealDelivery({to,message},env),JSON.stringify(params),now).run();
 let row=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE buyer_hash=? AND request_id=?').bind(customer.hash,input.requestId).first();
 const delivery=await openDelivery(row.delivery,env);
 if(row.amount_cents!==input.amount||delivery.to!==to||delivery.message!==message)throw new HttpError(409,'request_id_already_used');
 if(!row.stripe_session_id&&row.created_at+3600<=now)throw new HttpError(409,'checkout_expired');
 const session=row.stripe_session_id?await stripe.checkout.sessions.retrieve(row.stripe_session_id):await stripe.checkout.sessions.create(JSON.parse(row.stripe_params),{idempotencyKey:'zirka-card-'+row.id});
 await env.DB.prepare('UPDATE gift_card_purchases SET stripe_session_id=COALESCE(stripe_session_id,?) WHERE id=?').bind(session.id,row.id).run();
 if(session.status==='complete')return json({url:env.PUBLIC_ORIGIN+'/gift-card-ordine?session_id='+session.id},200,customer.cookie?{'Set-Cookie':customer.cookie}:{});
 if(session.status!=='open')throw new HttpError(409,'checkout_expired');
 return json({url:checkoutLink(session.url)},200,customer.cookie?{'Set-Cookie':customer.cookie}:{});
}
export async function giftCardPdf(card,env){
 const pdf=await PDFDocument.create(),page=pdf.addPage([595,842]),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const gold=rgb(.72,.58,.32),ink=rgb(.07,.05,.1);page.drawRectangle({x:0,y:0,width:595,height:842,color:ink});page.drawRectangle({x:30,y:30,width:535,height:782,borderColor:gold,borderWidth:2});
 const draw=(text,y,size=12,f=font)=>page.drawText(text,{x:55,y,size,font:f,color:gold,maxWidth:485,lineHeight:size+5});
 draw('ZIRKA HERMIT',735,26,bold);draw('GIFT CARD DIGITALE',690,14);draw('EUR '+(card.value_cents/100).toFixed(2),620,42,bold);
 draw('Un regalo per il suo cammino',570,20);draw('Il tuo codice riservato',510,13,bold);
 const code=await giftCardCode(card.id,env);draw(code.slice(0,37),480,12);draw(code.slice(37),457,12);
 draw('Usala su zirkahermit.com/riscatta',400,14,bold);
 draw('Valida fino al '+new Date(card.expires_at*1000).toISOString().replace('T',' ').slice(0,19)+' UTC',365,12);
 draw('Usa il credito per uno o piu acquisti disponibili.',320);draw('Il credito residuo resta disponibile fino alla scadenza.',295);
 draw('Custodisci il codice: chi lo possiede puo usare il credito.',250,11);
 draw('Assistenza: contact@zirkahermit.com',160,12);draw('Condizioni: zirkahermit.com/gift-card',130,11);
 return pdf.save();
}
function attachment(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return {content:btoa(s),filename:'Zirka-Hermit-Gift-Card.pdf',disposition:'attachment'};}
export async function reconcileGiftPurchase(row,env,stripe,now){
 const session=await stripe.checkout.sessions.retrieve(row.stripe_session_id,{expand:['line_items','payment_intent.latest_charge','invoice']});
 const line=session.line_items?.data?.[0],saved=JSON.parse(row.stripe_params);
 if(session.metadata?.app!==app||session.metadata.card_id!==row.id||session.client_reference_id!==row.id||session.mode!=='payment'||session.currency!=='eur'||session.livemode!==(env.STRIPE_LIVEMODE==='true')||session.id!==row.stripe_session_id||session.amount_total!==row.amount_cents||session.line_items?.has_more||session.line_items?.data?.length!==1||line.quantity!==1||line.price?.unit_amount!==row.amount_cents||line.price?.currency!=='eur'||(typeof line.price.product==='string'?line.price.product:line.price.product?.id)!==saved.line_items[0].price_data.product)throw new HttpError(409,'payment_mismatch');
 const intent=session.payment_intent,charge=intent&&typeof intent==='object'?intent.latest_charge:null;
 if(charge&&(charge.refunded||charge.amount_refunded>0)){
  await env.DB.batch([env.DB.prepare("UPDATE gift_cards SET state='revoked' WHERE id=?").bind(row.id),env.DB.prepare("UPDATE gift_card_purchases SET state='refunded' WHERE id=?").bind(row.id)]);return {state:'refunded'};
 }
 if(row.state==='refunded')return {state:'refunded'};
 if(session.status!=='complete'||session.payment_status!=='paid'||!charge||!charge.paid||intent.status!=='succeeded')return {state:session.status==='expired'?'expired':'processing'};
 const paidAt=charge.created;
 if(!Number.isSafeInteger(paidAt)||paidAt<=0||paidAt>now+300)throw new HttpError(409,'payment_mismatch');
 await env.DB.batch([env.DB.prepare(`INSERT INTO gift_cards(id,value_cents,balance_cents,issued_at,expires_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING`).bind(row.id,row.amount_cents,row.amount_cents,paidAt,sixMonthsAfter(paidAt)),env.DB.prepare("UPDATE gift_card_purchases SET state='paid',paid_at=?,payment_intent_id=? WHERE id=? AND state<>'refunded'").bind(paidAt,intent.id,row.id)]);
 const card=await env.DB.prepare('SELECT * FROM gift_cards WHERE id=?').bind(row.id).first();
 if(!row.delivery)return {state:'paid',card};
 const delivery=await openDelivery(row.delivery,env),code=await giftCardCode(row.id,env);
 await queueEmail(env,{id:'gift-card:'+row.id,to:delivery.to,subject:'La tua gift card di Zirka Hermit',text:`In allegato trovi la tua gift card di Zirka Hermit da ${money(card.value_cents)}, in formato PDF.\n\n${delivery.message?delivery.message+'\n\n':''}Apri la pagina riservata della tua gift card:\n${env.PUBLIC_ORIGIN}/riscatta#${code}\n\nValida fino al ${new Date(card.expires_at*1000).toISOString()}. Conserva il PDF e il codice. Per assistenza, rispondi a questa email.`,attachments:[attachment(await giftCardPdf(card,env))]},now);
 return {state:'paid',card};
}
export async function giftPurchaseStatus(request,env,stripe,now){
 const customer=await buyer(request,env,now),sid=new URL(request.url).searchParams.get('session_id');
 if(!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sid||''))throw new HttpError(404,'order_not_found');
 const row=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE stripe_session_id=? AND buyer_hash=?').bind(sid,customer.hash).first();if(!row)throw new HttpError(404,'order_not_found');
 const result=await reconcileGiftPurchase(row,env,stripe,now),email=await env.DB.prepare('SELECT state FROM transactional_email WHERE id=?').bind('gift-card:'+row.id).first();
 return json({state:result.state,amount:row.amount_cents,deliveryState:email?.state||'pending',...(result.card?{expiresAt:result.card.expires_at}:{})});
}
export async function giftCardBalance(request,env,stripe,now){
 assertOrigin(request,env);const input=await readJson(request),card=await verifiedCard(input.code,env,stripe,now,{allowExpired:true});
 return json({value:card.value_cents,balance:card.balance_cents,available:Math.max(0,card.balance_cents-card.held_cents),expiresAt:card.expires_at,expired:card.expires_at<=now});
}
// A reservation holds funds atomically in SQLite. No browser amount is trusted.
export async function reserveCardCredit(env,{id,cardId,buyerHash,requestId,selection,total,credit,payload,createdAt,expiresAt=createdAt+3600}){
 await env.DB.prepare(`INSERT INTO gift_redemptions(id,card_id,buyer_hash,request_id,selection,total_cents,credit_cents,state,payload,created_at,expires_at) VALUES(?,?,?,?,?,?,?,'reserving',?,?,?) ON CONFLICT(buyer_hash,request_id) DO NOTHING`).bind(id,cardId,buyerHash,requestId,JSON.stringify(selection),total,credit,payload,createdAt,expiresAt).run();
 return env.DB.prepare('SELECT * FROM gift_redemptions WHERE buyer_hash=? AND request_id=?').bind(buyerHash,requestId).first();
}
export async function setRedemptionState(env,id,state,now){
 await env.DB.prepare(`UPDATE gift_redemptions SET state=?,payload=CASE WHEN ? IN ('cancelled','refunded') THEN NULL ELSE payload END,paid_at=CASE WHEN ?='paid' THEN COALESCE(paid_at,?) ELSE paid_at END WHERE id=? AND state<>?`).bind(state,state,state,now,id,state).run();
}

function billing(input){
 const email=normalisePaymentEmail(input.email),name=typeof input.name==='string'?input.name.trim():'';
 const a=input.address||{};
 if(!email||!name||name.length>100||!/^([A-Z]{2})$/.test(a.country||'')||!a.line1||!a.city||!a.postal_code)throw new HttpError(400,'billing_details_required');
 const address={};for(const k of ['line1','line2','city','postal_code','state','country'])if(a[k]!==undefined){if(typeof a[k]!=='string'||a[k].length>150)throw new HttpError(400,'invalid_billing_address');address[k]=a[k].trim();}
 return {email,name,address};
}
async function invoiceSelection(input,env,stripe){
 if(input.service){const service=SERVICES.find(s=>s.id===input.service);if(!service||!env.GIFT_SESSION_PRODUCT)throw new HttpError(400,'invalid_service');return {kind:'session',service:service.id,title:service.title,minutes:service.minutes,total:4900,lines:[{quantity:1,description:service.title+' - '+service.minutes+' minuti, appuntamento concordato via email',price_data:{currency:'eur',product:env.GIFT_SESSION_PRODUCT,unit_amount:4900,tax_behavior:'inclusive'}}]};}
 const quote=quoteBooks(input.books),c=catalogue(env),items=[];
 // Allocate the existing bundle total across its original products. Gift credit
 // is later recorded as payment, never as a discount that reduces the tax base.
 const prices=await Promise.all(quote.ids.map(id=>stripe.prices.retrieve(c[id].price)));
 const subtotal=prices.reduce((n,p)=>n+p.unit_amount,0);let assigned=0;
 for(let i=0;i<quote.ids.length;i++){
  const price=prices[i];if(price.currency!=='eur'||!price.active||(env.STRIPE_AUTOMATIC_TAX==='true'&&price.tax_behavior!=='inclusive'))throw new HttpError(503,'catalogue_unavailable');
  const amount=i===quote.ids.length-1?quote.total-assigned:Math.floor(quote.total*price.unit_amount/subtotal);assigned+=amount;
  items.push({quantity:1,description:c[quote.ids[i]].title,price_data:{currency:'eur',product:typeof price.product==='string'?price.product:price.product.id,unit_amount:amount,tax_behavior:'inclusive'}});
 }
 return {kind:'books',books:quote.ids,total:quote.total,lines:items};
}
export async function redeemGiftCard(request,env,stripe,now){
 requireReady(env);assertOrigin(request,env);const input=await readJson(request);
 if(!uuid.test(input.requestId||''))throw new HttpError(400,'invalid_request_id');
 if((input.service?input.sessionTermsAccepted!==true:input.digitalConsent!==true)||input.termsVersion!==env.GIFT_BOOK_TERMS_VERSION)throw new HttpError(400,'digital_delivery_consent_required');
 const customer=await buyer(request,env,now,true);
 const card=await verifiedCard(input.code,env,stripe,now),details=billing(input),selection={...await invoiceSelection(input,env,stripe),termsVersion:env.GIFT_BOOK_TERMS_VERSION,digitalDeliveryConsent:!input.service,sessionTermsAccepted:Boolean(input.service)};
 const existing=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE buyer_hash=? AND request_id=?').bind(customer.hash,input.requestId).first();
 let row=existing;
 if(!row){
  let credit=Math.min(card.balance_cents-card.held_cents,selection.total);
  if(credit<selection.total&&selection.total-credit<50)credit=selection.total-50;
  if(credit<selection.total&&card.expires_at<now+1800)throw new HttpError(409,'gift_credit_unavailable');
  if(credit<1)throw new HttpError(409,'gift_credit_unavailable');
  row=await reserveCardCredit(env,{id:crypto.randomUUID(),cardId:card.id,buyerHash:customer.hash,requestId:input.requestId,selection,total:selection.total,credit,payload:await sealDelivery(details,env),createdAt:now,expiresAt:Math.min(now+3600,card.expires_at)});
 }
 const savedSelection=JSON.parse(row.selection);
 if(row.card_id!==card.id||savedSelection.kind!==selection.kind||savedSelection.service!==selection.service||JSON.stringify(savedSelection.books)!==JSON.stringify(selection.books))throw new HttpError(409,'request_id_already_used');
 if(row.expires_at<=now&&['reserving','pending'].includes(row.state)){await prepareGiftInvoice(row,env,stripe,now);row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(row.id).first();if(row.state==='cancelled')throw new HttpError(409,'gift_checkout_expired');}
 const prepared=await prepareGiftInvoice(row,env,stripe,now);
 row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(row.id).first();
 const result=await reconcileRedemption(row,env,stripe,now);
 return json({...result,id:row.id,url:result.state==='paid'?env.PUBLIC_ORIGIN+'/gift-card-accesso#'+row.id:prepared?.checkoutUrl},200,customer.cookie?{'Set-Cookie':customer.cookie}:{});
}
async function prepareGiftInvoice(row,env,stripe,now){
 if(!['reserving','pending'].includes(row.state))return;
 // Stripe may prune idempotency results after 24 hours. Stop new mutations
 // before that boundary and ask the owner to reconcile the existing references.
 if(now-row.created_at>=23*3600){
  await queueEmail(env,{id:'gift-review:'+row.id,to:env.ADMIN_OWNER_EMAIL,subject:'Gift-card payment needs reconciliation',text:`Gift-card order ${row.id} has remained incomplete for 23 hours. Its credit remains held and downloads stay closed. Check its existing Stripe customer, Checkout, invoice and payment references before any manual retry or credit release.`},now);return;
 }
 const data=await openDelivery(row.payload,env),selection=JSON.parse(row.selection),key='zirka-gift-invoice-'+row.id;
 let customerId=row.customer_id;
 if(!customerId){const customer=await stripe.customers.create({...data,metadata:{app:redemptionApp,redemption_id:row.id}},{idempotencyKey:key+'-customer'});customerId=customer.id;await env.DB.prepare('UPDATE gift_redemptions SET customer_id=COALESCE(customer_id,?) WHERE id=?').bind(customerId,row.id).run();}
 const cash=row.total_cents-row.credit_cents;
 let cashIntent=row.cash_payment_intent_id;
 if(cash>0){
  let params=row.stripe_params?JSON.parse(row.stripe_params):null;
  if(!params){
   if(now>=row.expires_at) {await setRedemptionState(env,row.id,'cancelled',now);return;}
   params={mode:'payment',locale:'it',integration_identifier:'zirka_credit_balance_qmjnzvtr',customer:customerId,adaptive_pricing:{enabled:false},
    line_items:[{quantity:1,price_data:{currency:'eur',product:env.GIFT_CARD_PRODUCT,unit_amount:cash,tax_behavior:'inclusive'}}],
    automatic_tax:{enabled:env.STRIPE_AUTOMATIC_TAX==='true'},expires_at:row.expires_at,
    metadata:{app:redemptionApp,redemption_id:row.id},payment_intent_data:{metadata:{app:redemptionApp,redemption_id:row.id}},client_reference_id:row.id,
    success_url:env.PUBLIC_ORIGIN+'/gift-card-accesso#'+row.id,cancel_url:env.PUBLIC_ORIGIN+'/riscatta',
    custom_text:{submit:{message:`Remaining payment for a Zirka purchase of ${money(row.total_cents)}, with ${money(row.credit_cents)} reserved gift-card credit. Your complete purchase invoice is issued after payment.`}}};
   await env.DB.prepare('UPDATE gift_redemptions SET stripe_params=COALESCE(stripe_params,?) WHERE id=?').bind(JSON.stringify(params),row.id).run();
  }
  const session=row.stripe_session_id?await stripe.checkout.sessions.retrieve(row.stripe_session_id,{expand:['payment_intent.latest_charge','line_items']}):await stripe.checkout.sessions.create(params,{idempotencyKey:key+'-cash'});
  if(!row.stripe_session_id)await env.DB.prepare('UPDATE gift_redemptions SET stripe_session_id=COALESCE(stripe_session_id,?) WHERE id=?').bind(session.id,row.id).run();
  if(session.metadata?.app!==redemptionApp||session.metadata?.redemption_id!==row.id||session.amount_total!==cash||session.currency!=='eur'||session.livemode!==(env.STRIPE_LIVEMODE==='true')||session.client_reference_id!==row.id)throw new HttpError(409,'payment_mismatch');
  if(session.status==='expired'){await setRedemptionState(env,row.id,'cancelled',now);return;}
  if(session.status!=='complete'||session.payment_status!=='paid'){
   if(now>=row.expires_at&&session.status==='open'){const expired=await stripe.checkout.sessions.expire(session.id);if(expired.status==='expired')await setRedemptionState(env,row.id,'cancelled',now);return;}
   await env.DB.prepare("UPDATE gift_redemptions SET state='pending' WHERE id=? AND state='reserving'").bind(row.id).run();return {checkoutUrl:checkoutLink(session.url)};
  }
  const intent=typeof session.payment_intent==='object'?session.payment_intent:await stripe.paymentIntents.retrieve(session.payment_intent,{expand:['latest_charge']});
  if(intent.status!=='succeeded'||intent.amount_received!==cash||!intent.latest_charge?.paid||intent.latest_charge.refunded||intent.latest_charge.amount_refunded>0)throw new HttpError(409,'payment_mismatch');
  cashIntent=intent.id;await env.DB.prepare('UPDATE gift_redemptions SET cash_payment_intent_id=COALESCE(cash_payment_intent_id,?) WHERE id=?').bind(cashIntent,row.id).run();
 }
 // Funding must remain valid immediately before any gift credit is consumed.
 const purchase=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(row.card_id).first();
 if((await reconcileGiftPurchase(purchase,env,stripe,now)).state!=='paid')throw new HttpError(403,'gift_card_unavailable');
 let invoiceId=row.invoice_id;
 if(!invoiceId){
  const invoice=await stripe.invoices.create({customer:customerId,collection_method:'send_invoice',days_until_due:1,currency:'eur',auto_advance:false,automatic_tax:{enabled:env.STRIPE_AUTOMATIC_TAX==='true'},pending_invoice_items_behavior:'exclude',metadata:{app:redemptionApp,redemption_id:row.id,terms_version:selection.termsVersion,digital_delivery_consent:selection.digitalDeliveryConsent?'accepted':'not_applicable'},footer:`Gift card payment: ${money(row.credit_cents)}. Separate Stripe payment: ${money(cash)}. Order reference: ${row.id}. Seller: ${env.INVOICE_SELLER_NAME}. Organisation: ${env.INVOICE_ORGANISATION_NUMBER}. Address: ${env.INVOICE_SELLER_ADDRESS}. Telephone: ${env.INVOICE_SELLER_PHONE}. Support: contact@zirkahermit.com.`},{idempotencyKey:key});
  invoiceId=invoice.id;await env.DB.prepare('UPDATE gift_redemptions SET invoice_id=COALESCE(invoice_id,?) WHERE id=?').bind(invoiceId,row.id).run();
 }
 let invoice=await stripe.invoices.retrieve(invoiceId);
 if(invoice.status==='draft'){
  await stripe.invoices.addLines(invoiceId,{lines:selection.lines},{idempotencyKey:key+'-lines'});
  invoice=await stripe.invoices.finalizeInvoice(invoiceId,{auto_advance:false},{idempotencyKey:key+'-finalize'});
 }
 if(invoice.total!==row.total_cents||invoice.currency!=='eur'||invoice.livemode!==(env.STRIPE_LIVEMODE==='true')||invoice.metadata?.redemption_id!==row.id)throw new HttpError(409,'invoice_mismatch');
 if(cashIntent)await stripe.invoices.attachPayment(invoiceId,{payment_intent:cashIntent},{idempotencyKey:key+'-cash-attach'});
 let recordId=row.payment_record_id;
 if(!recordId){
  const record=await stripe.paymentRecords.reportPayment({amount_requested:{currency:'eur',value:row.credit_cents},initiated_at:row.created_at,customer_details:{customer:customerId},payment_method_details:{type:'custom',custom:{display_name:'Zirka Hermit Gift Card'}},processor_details:{type:'custom',custom:{payment_reference:row.id}},outcome:'guaranteed',guaranteed:{guaranteed_at:row.created_at},metadata:{app:redemptionApp,redemption_id:row.id}},{idempotencyKey:key+'-credit'});
  recordId=record.id;await env.DB.prepare('UPDATE gift_redemptions SET payment_record_id=COALESCE(payment_record_id,?) WHERE id=?').bind(recordId,row.id).run();
 }
 await stripe.invoices.attachPayment(invoiceId,{payment_record:recordId},{idempotencyKey:key+'-attach'});
 await env.DB.prepare("UPDATE gift_redemptions SET state='pending' WHERE id=? AND state='reserving'").bind(row.id).run();
}
function safeInvoiceUrl(value){try{const u=new URL(value);if(u.protocol==='https:'&&['invoice.stripe.com','pay.stripe.com'].includes(u.hostname))return u.href;}catch{}return null;}
export async function reconcileRedemption(row,env,stripe,now){
 if(!row.invoice_id)return {state:row.state};
 const invoice=await stripe.invoices.retrieve(row.invoice_id);
 if(invoice.metadata?.app!==redemptionApp||invoice.metadata?.redemption_id!==row.id||invoice.currency!=='eur'||invoice.total!==row.total_cents||invoice.livemode!==(env.STRIPE_LIVEMODE==='true'))throw new HttpError(409,'invoice_mismatch');
 let state=row.state;
 if(state==='paid'&&row.cash_payment_intent_id){const intent=await stripe.paymentIntents.retrieve(row.cash_payment_intent_id,{expand:['latest_charge']});const charge=intent.latest_charge;if(charge&&(charge.refunded||charge.amount_refunded>=charge.amount&&charge.amount>0)){await setRedemptionState(env,row.id,'refunded',now);state='refunded';}}
 if(state==='paid'&&invoice.post_payment_credit_notes_amount>=row.total_cents){await setRedemptionState(env,row.id,'refunded',now);state='refunded';}
 if(invoice.status==='paid'&&invoice.amount_remaining===0&&invoice.amount_paid===row.total_cents){
  if(['reserving','pending'].includes(state)){if(!row.payment_record_id)throw new HttpError(503,'credit_payment_processing');await setRedemptionState(env,row.id,'paid',now);state='paid';await env.DB.prepare('UPDATE gift_redemptions SET payload=NULL WHERE id=?').bind(row.id).run();}
  if(state==='paid'){
   const purchase=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(row.card_id).first();
   const customerHash=await giftCustomerKey(invoice.customer_email,env);
   if(customerHash){await env.DB.prepare('UPDATE gift_redemptions SET gift_customer_hash=COALESCE(gift_customer_hash,?) WHERE id=?').bind(customerHash,row.id).run();await reserveWelcomeGift(env,{customerHash,kind:'order',reference:row.id,paymentIntent:row.cash_payment_intent_id||purchase.payment_intent_id,paidAt:invoice.status_transitions?.paid_at||now},now);await welcomeAccess(env,customerHash,row.buyer_hash,now);}
   const selection=JSON.parse(row.selection);
   if(selection.kind==='session')await queueEmail(env,{id:'session-credit-owner:'+row.id,to:env.ADMIN_OWNER_EMAIL,subject:'Appuntamento pagato con gift card da concordare',text:`Una persona ha pagato ${selection.title} con il credito della gift card.\nCliente: ${invoice.customer_email}\nRiferimento: ${row.id}\nConcorda direttamente con la persona un appuntamento di ${selection.minutes} minuti. La fattura è già pagata: evita di richiedere un secondo pagamento su Cal.com.`},now);
   const token=await signToken({kind:'gift-redemption-access',id:row.id,exp:now+365*86400},env.DOWNLOAD_SIGNING_SECRET);
   await queueEmail(env,{id:'redemption:'+row.id,to:invoice.customer_email,subject:'Il tuo acquisto con gift card è pronto',text:`Il pagamento è confermato. Hai usato ${money(row.credit_cents)} della tua gift card di Zirka Hermit.${selection.kind==='session'?' Ti contatteremo a questo indirizzo per concordare l’appuntamento. La sessione è già pagata.':''}\n\nApri la pagina riservata del tuo acquisto:\n${env.PUBLIC_ORIGIN}/gift-card-accesso#${token}\n\nConserva il collegamento. La tua fattura: ${safeInvoiceUrl(invoice.hosted_invoice_url)||'Scrivi a Zirka per riceverne una copia.'}\n\nZirka Hermit`},now);
  }
 }else if(['void','uncollectible'].includes(invoice.status)){
  if(['reserving','pending'].includes(state)){await setRedemptionState(env,row.id,'cancelled',now);state='cancelled';}
 }
 return {state,total:row.total_cents,credit:row.credit_cents,remaining:Math.max(0,invoice.amount_remaining||0),invoiceUrl:safeInvoiceUrl(invoice.hosted_invoice_url),invoicePdfUrl:safeInvoiceUrl(invoice.invoice_pdf)};
}
export async function giftRedemptionAccess(request,env,stripe,now){
 assertOrigin(request,env);const input=await readJson(request),customer=await buyer(request,env,now,true);
 const token=await verifyToken(input.token,env.DOWNLOAD_SIGNING_SECRET,now);
 if(token.kind!=='gift-redemption-access'||!uuid.test(token.id||''))throw new HttpError(403,'invalid_access');
 let row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(token.id).first();if(!row)throw new HttpError(404,'order_not_found');
 if(['reserving','pending'].includes(row.state)){await prepareGiftInvoice(row,env,stripe,now);row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(row.id).first();}
 const status=await reconcileRedemption(row,env,stripe,now);if(status.state!=='paid')throw new HttpError(403,'download_unavailable');
 // Restore an explicit, per-purchase browser grant rather than moving ownership.
 if(row.gift_customer_hash)await welcomeAccess(env,row.gift_customer_hash,customer.hash,now);
 await env.DB.prepare('INSERT INTO gift_redemption_access(redemption_id,buyer_hash) VALUES(?,?) ON CONFLICT DO NOTHING').bind(row.id,customer.hash).run();
 return json({id:row.id,...status},200,customer.cookie?{'Set-Cookie':customer.cookie}:{});
}
async function authorisedRedemption(id,request,env,now){
 const customer=await buyer(request,env,now),row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(id).first();
 if(!row)throw new HttpError(404,'order_not_found');
 if(row.buyer_hash!==customer.hash&&!await env.DB.prepare('SELECT redemption_id FROM gift_redemption_access WHERE redemption_id=? AND buyer_hash=?').bind(id,customer.hash).first())throw new HttpError(404,'order_not_found');
 return {customer,row};
}
export async function giftRedemptionStatus(request,env,stripe,now){
 const id=new URL(request.url).searchParams.get('id');if(!uuid.test(id||''))throw new HttpError(404,'order_not_found');
 const access=await authorisedRedemption(id,request,env,now),customer=access.customer;let row=access.row;
 if(['reserving','pending'].includes(row.state)){await prepareGiftInvoice(row,env,stripe,now);row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(row.id).first();}
 const status=await reconcileRedemption(row,env,stripe,now),books=[];
 if(status.state==='paid')for(const book of JSON.parse(row.selection).books||[]){const token=await signToken({kind:'gift-download',id:row.id,buyer:customer.hash,book,exp:now+900},env.DOWNLOAD_SIGNING_SECRET);books.push({id:book,title:catalogue(env)[book].title,url:'/api/gift-card/download/'+book+'?token='+token});}
 row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(row.id).first();
 let gifts=[];if(status.state==='paid'&&row.gift_customer_hash){await welcomeAccess(env,row.gift_customer_hash,customer.hash,now);gifts=await giftLinks('welcome',row.gift_customer_hash,customer.hash,env,now);}
 return json({...status,books,gifts,service:JSON.parse(row.selection).title||null});
}
export async function giftCardDownload(request,env,stripe,now){
 const book=new URL(request.url).pathname.split('/').at(-1),token=await verifyToken(new URL(request.url).searchParams.get('token'),env.DOWNLOAD_SIGNING_SECRET,now);
 const {customer,row}=await authorisedRedemption(token.id,request,env,now);
 if(token.kind!=='gift-download'||token.buyer!==customer.hash||token.book!==book||!JSON.parse(row.selection).books?.includes(book))throw new HttpError(403,'invalid_access');
 const status=await reconcileRedemption(row,env,stripe,now);if(status.state!=='paid')throw new HttpError(403,'download_unavailable');
 const funding=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(row.card_id).first();
 if((await reconcileGiftPurchase(funding,env,stripe,now)).state!=='paid')throw new HttpError(403,'download_unavailable');
 const file=await env.BOOK_FILES.get('zirka-it/books/'+book+'.pdf');if(!file)throw new HttpError(503,'file_temporarily_unavailable');
 return new Response(request.method==='HEAD'?null:file.body,{headers:{'Content-Type':'application/pdf','Content-Length':String(file.size),'Content-Disposition':`attachment; filename="Zirka-Hermit-${book}.pdf"`,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
}
export async function giftCardWebhook(event,env,stripe,now){
 const object=event.data.object;
 if(event.type.startsWith('checkout.')&&object.metadata?.app===app){
  let row=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(object.metadata.card_id||'').first();if(!row)throw new HttpError(503,'order_not_ready');
  if(row.stripe_session_id&&row.stripe_session_id!==object.id)throw new HttpError(409,'payment_mismatch');
  if(!row.stripe_session_id){await env.DB.prepare('UPDATE gift_card_purchases SET stripe_session_id=? WHERE id=? AND stripe_session_id IS NULL').bind(object.id,row.id).run();row={...row,stripe_session_id:object.id};}
  await reconcileGiftPurchase(row,env,stripe,now);return true;
 }
 if(event.type.startsWith('checkout.')&&object.metadata?.app===redemptionApp){const row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(object.metadata.redemption_id||'').first();if(!row)throw new HttpError(503,'order_not_ready');await prepareGiftInvoice(row,env,stripe,now);const saved=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(row.id).first();await reconcileRedemption(saved,env,stripe,now);return true;}
 if(event.type==='credit_note.created'&&typeof object.invoice==='string'){const row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE invoice_id=?').bind(object.invoice).first();if(row){await reconcileRedemption(row,env,stripe,now);return true;}}
 if(event.type.startsWith('invoice.')&&object.metadata?.app===redemptionApp){
  const row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(object.metadata.redemption_id||'').first();if(!row)throw new HttpError(503,'order_not_ready');
  if(row.invoice_id!==object.id)throw new HttpError(409,'payment_mismatch');await reconcileRedemption(row,env,stripe,now);return true;
 }
 if(event.type==='charge.refunded'){
  const intentId=typeof object.payment_intent==='string'?object.payment_intent:object.payment_intent?.id;
  if(!intentId)return false;const intent=await stripe.paymentIntents.retrieve(intentId);
  if(intent.metadata?.app===redemptionApp){const row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(intent.metadata.redemption_id||'').first();if(row)await reconcileRedemption(row,env,stripe,now);return true;}
  if(intent.metadata?.app===app){const row=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(intent.metadata.card_id||'').first();if(row?.stripe_session_id)await reconcileGiftPurchase(row,env,stripe,now);return true;}
 }
 return false;
}
export async function sweepGiftRedemptions(env,stripe,now){
 if(env.GIFT_REDEMPTION_ENABLED!=='true')return;
 await env.DB.prepare("UPDATE gift_card_purchases SET delivery='' WHERE id IN (SELECT id FROM gift_cards WHERE expires_at<?)").bind(now-30*86400).run();
 const rows=(await env.DB.prepare("SELECT * FROM gift_redemptions WHERE state IN ('reserving','pending') ORDER BY created_at LIMIT 10").all()).results;
 for(const row of rows)try{await prepareGiftInvoice(row,env,stripe,now);const saved=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=?').bind(row.id).first();await reconcileRedemption(saved,env,stripe,now);}catch{/* A failed invoice operation never releases held funds or grants a download. */}
}

export async function giftRedemptionAward(env,id,customerHash,stripe,now){
 const row=await env.DB.prepare('SELECT * FROM gift_redemptions WHERE id=? AND gift_customer_hash=?').bind(id,customerHash).first();if(!row)return false;
 const status=await reconcileRedemption(row,env,stripe,now);if(status.state!=='paid')return false;
 const purchase=await env.DB.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(row.card_id).first();return (await reconcileGiftPurchase(purchase,env,stripe,now)).state==='paid';
}
