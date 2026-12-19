// Temporary, owner-directed Stripe sandbox verification. No public route.
import Stripe from 'stripe';
import {buyGiftCard,reconcileGiftPurchase,giftCardCode,redeemGiftCard,giftRedemptionStatus,giftCardDownload,GIFT_TERMS} from './gift-cards.mjs';
import {sealDelivery,openDelivery,flushEmail} from './transactional-email.mjs';
const RUN='gift-credit-2026-12-19-v2';
export async function runGiftQa(env,now){
 if(!env.GIFT_QA_DB||!env.GIFT_STRIPE_QA_SECRET_KEY||env.GIFT_QA_ENABLED!=='true')return;
 if(!/^[rs]k_test_/.test(env.GIFT_STRIPE_QA_SECRET_KEY)||env.GIFT_QA_DB===env.DB)throw new Error('sandbox_only');
 const db=env.GIFT_QA_DB,stripe=new Stripe(env.GIFT_STRIPE_QA_SECRET_KEY,{httpClient:Stripe.createFetchHttpClient(),maxNetworkRetries:2});
 await db.prepare("INSERT INTO gift_qa_runs(id,stage) VALUES(?,'fixtures') ON CONFLICT DO NOTHING").bind(RUN).run();
 let row=await db.prepare('SELECT * FROM gift_qa_runs WHERE id=?').bind(RUN).first();
 if(['complete','failed','merchandise_refund_verified','refunds_verified'].includes(row.stage))return;
 const save=async(stage,data)=>db.prepare('UPDATE gift_qa_runs SET stage=?,payload=?,checkout_url=?,last_error=NULL WHERE id=?').bind(stage,await sealDelivery(data,env),data.checkoutUrl||null,RUN).run();
 const req=(path,body,cookie)=>new Request(env.PUBLIC_ORIGIN+path,{method:'POST',headers:{Origin:env.PUBLIC_ORIGIN,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
 try{
  let data=row.payload?await openDelivery(row.payload,env):{};
  // Reusable prices provisioned in the isolated sandbox dashboard. Checkout
  // inline prices are automatically archived and cannot serve as catalogue prices.
  if(data.catalog)data.catalog={science:{price:'price_1UoOvXHMpXbOffdie9nojdXI',product:'prod_Vq55Utg78IVio8',title:'QA Science'},candles:{price:'price_1UoVqhHMpXbOffdismYUK5YV',product:'prod_VqCFLOB7HHSO52',title:'QA Candles'}};
  if(data.checkoutUrl&&row.checkout_url!==data.checkoutUrl)await db.prepare('UPDATE gift_qa_runs SET checkout_url=? WHERE id=?').bind(data.checkoutUrl,RUN).run();
  if(row.stage==='fixtures'){
   const session=await stripe.checkout.sessions.create({mode:'payment',integration_identifier:'moonwell_qa_fixtures_fthqunzm',line_items:[['Gift credit',3000,'txcd_10502000'],['QA Science',1997,null],['QA Candles',1997,null]].map(([name,amount,tax_code])=>({quantity:1,price_data:{currency:'eur',unit_amount:amount,tax_behavior:'inclusive',product_data:{name,...(tax_code?{tax_code}:{})}}})),success_url:env.PUBLIC_ORIGIN+'/gift-card/',cancel_url:env.PUBLIC_ORIGIN+'/gift-card/'},{idempotencyKey:RUN+'-fixtures'});
   if(session.livemode!==false)throw new Error('sandbox_only');
   const lines=await stripe.checkout.sessions.listLineItems(session.id,{limit:5});
   const items=lines.data.map(l=>({price:l.price.id,product:typeof l.price.product==='string'?l.price.product:l.price.product.id,title:l.description}));
   await stripe.checkout.sessions.expire(session.id);
   data={catalog:{science:items[1],candles:items[2]},product:items[0].product};await save('funding',data);return;
  }
  const testEnv={...env,DB:db,STRIPE_LIVEMODE:'false',STRIPE_AUTOMATIC_TAX:'false',STRIPE_CATALOG:data.catalog,GIFT_CARD_PRODUCT:data.product,GIFT_CARDS_ENABLED:'true',GIFT_REDEMPTION_ENABLED:'true',GIFT_STRIPE_SECRET_KEY:env.GIFT_STRIPE_QA_SECRET_KEY,GIFT_BOOK_TERMS_VERSION:'2026-12-13.2'};
  if(row.stage==='funding'){
   const response=await buyGiftCard(req('/api/gift-card/buy',{amount:5000,email:env.ADMIN_OWNER_EMAIL,message:'Stripe sandbox test only. This card has no live value.',requestId:'7c9646d1-cab4-42af-b094-a744f3c208ac',termsAccepted:true,termsVersion:GIFT_TERMS}),testEnv,stripe,now);
   data.cookie=response.headers.get('Set-Cookie').split(';')[0];data.checkoutUrl=(await response.json()).url;
   const purchase=await db.prepare('SELECT * FROM gift_card_purchases ORDER BY created_at DESC LIMIT 1').first();data.cardId=purchase.id;
   await save('waiting_funding',data);return;
  }
  const purchase=await db.prepare('SELECT * FROM gift_card_purchases WHERE id=?').bind(data.cardId).first();
  const funded=await reconcileGiftPurchase(purchase,testEnv,stripe,now);
  const status=id=>giftRedemptionStatus(new Request(env.PUBLIC_ORIGIN+'/api/gift-card/purchase?id='+id,{headers:{Cookie:data.cookie}}),testEnv,stripe,now);
  if(row.stage==='check_funding_refund'){
   if(funded.state!=='refunded')return;
   const card=await db.prepare('SELECT state FROM gift_cards WHERE id=?').bind(data.cardId).first();
   if(card.state!=='revoked')throw new Error('funding_refund_not_revoked');
   await save('refunds_verified',data);return;
  }
  if(funded.state!=='paid')return;
  await flushEmail(testEnv,now);
  const code=await giftCardCode(data.cardId,testEnv);
  const details={code,email:env.ADMIN_OWNER_EMAIL,name:'Moonwell Sandbox Test',address:{country:'NO',line1:'Elsetvegen 297',city:'Skien',postal_code:'3731'},digitalConsent:true,termsVersion:testEnv.GIFT_BOOK_TERMS_VERSION};
  if(row.stage==='waiting_funding'){
   const response=await redeemGiftCard(req('/api/gift-card/redeem',{...details,books:['science'],requestId:'cc40cb10-ec26-4ed7-b074-aaab7802c1cd'},data.cookie),testEnv,stripe,now);
   const full=await response.json();if(full.state!=='paid')throw new Error('full_credit_not_paid');data.fullId=full.id;await save('full_paid',data);await flushEmail(testEnv,now);return;
  }
  if(row.stage==='full_paid'){
   const response=await redeemGiftCard(req('/api/gift-card/redeem',{...details,books:['science','candles'],requestId:data.expiryVerified?'80f7992e-7467-42aa-8d5a-942ab729c844':'f9c9dd6e-1242-4df7-a580-27fb9ec5924a'},data.cookie),testEnv,stripe,now);
   const partial=await response.json();data.partialId=partial.id;data.checkoutUrl=partial.url;await save(data.expiryVerified?'waiting_cash':'expire_cash',data);return;
  }
  if(row.stage==='expire_cash'){
   const redemption=await db.prepare('SELECT stripe_session_id FROM gift_redemptions WHERE id=?').bind(data.partialId).first();
   const session=await stripe.checkout.sessions.retrieve(redemption.stripe_session_id);
   if(session.livemode!==false||session.payment_status==='paid')throw new Error('unsafe_expiry_test');
   if(session.status==='open')await stripe.checkout.sessions.expire(session.id);
   if((await (await status(data.partialId)).json()).state!=='cancelled')throw new Error('expiry_not_cancelled');
   const card=await db.prepare('SELECT balance_cents,held_cents FROM gift_cards WHERE id=?').bind(data.cardId).first();
   if(card.balance_cents!==3003||card.held_cents!==0)throw new Error('expiry_did_not_release_hold');
   data.expiryVerified=true;await save('full_paid',data);return;
  }
  if(row.stage==='waiting_cash'){
   const response=await status(data.partialId);
   const partial=await response.json();if(partial.state!=='paid')return;
   const file=await giftCardDownload(new Request(env.PUBLIC_ORIGIN+partial.books[0].url,{headers:{Cookie:data.cookie}}),testEnv,stripe,now);
   if(file.status!==200||file.headers.get('Content-Type')!=='application/pdf')throw new Error('private_pdf_unavailable');
   await file.body?.cancel();data.privateDownloadVerified=true;
   const card=await db.prepare('SELECT balance_cents,held_cents FROM gift_cards WHERE id=?').bind(data.cardId).first();
   if(card.balance_cents!==0||card.held_cents!==0)throw new Error('incorrect_final_balance');
   await save('complete',data);await flushEmail(testEnv,now);
  }
  if(row.stage==='check_merchandise_refund'){
   if((await (await status(data.fullId)).json()).state!=='refunded')return;
   await status(data.fullId);
   const card=await db.prepare('SELECT balance_cents,held_cents FROM gift_cards WHERE id=?').bind(data.cardId).first();
   if(card.balance_cents!==1997||card.held_cents!==0)throw new Error('merchandise_refund_balance');
   await save('merchandise_refund_verified',data);
  }
 }catch(error){await db.prepare('UPDATE gift_qa_runs SET last_error=? WHERE id=?').bind(String(error.code||error.type||error.message||'qa_failed').replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,80),RUN).run();}
}
