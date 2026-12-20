import Stripe from 'stripe';
import STORE from '../../data/italian/store.json' with {type:'json'};
import IMPORTS from '../../data/italian/imports.json' with {type:'json'};
import {italianDatabase} from './namespace.mjs';
import {HttpError,json,configured,shopConfig,beginCheckout,exchangeOrderAccess,orderStatus,downloadBook,customerLibrary,webhook} from './commerce.mjs';
import {giftCardsReady,GIFT_TERMS,buyGiftCard,giftPurchaseStatus,giftCardBalance,redeemGiftCard,giftRedemptionAccess,giftRedemptionStatus,giftCardDownload,sweepGiftRedemptions} from './gift-cards.mjs';
import {flushEmail} from './transactional-email.mjs';

export function italianEnvironment(env){
 return {...env,DB:italianDatabase(env.DB),PUBLIC_ORIGIN:'https://zirkahermit.com',STRIPE_CATALOG:STORE.catalog,
  STRIPE_BUNDLE_3_COUPON:STORE.bundleCoupons.three,STRIPE_BUNDLE_5_COUPON:STORE.bundleCoupons.five,STRIPE_COLLECTION_COUPONS:STORE.collectionCoupons,
  CHECKOUT_ENABLED:STORE.enabled?'true':'false',COMMERCE_PORTAL_ENABLED:'false',
  GIFT_CARDS_ENABLED:STORE.enabled?'true':'false',GIFT_REDEMPTION_ENABLED:STORE.enabled?'true':'false',
  GIFT_CARD_PRODUCT:STORE.giftProduct,GIFT_SESSION_PRODUCT:STORE.sessionProduct,GIFT_BOOK_TERMS_VERSION:'2026-12-20.1'};
}
export const italianHost=hostname=>hostname==='zirkahermit.com'||hostname==='www.zirkahermit.com';
const stripeClient=key=>new Stripe(key,{httpClient:Stripe.createFetchHttpClient(),maxNetworkRetries:2});
export async function italianFetch(request,base,dependencies={}){
 const env=italianEnvironment(base),url=new URL(request.url),now=Math.floor((dependencies.now?.()??Date.now())/1000);
 try{
  const stripe=dependencies.stripe||stripeClient(env.STRIPE_SECRET_KEY),giftStripe=dependencies.giftStripe||stripeClient(env.GIFT_STRIPE_SECRET_KEY);
  if(url.pathname==='/api/shop-config'&&request.method==='GET')return await shopConfig(request,env,now);
  if(url.pathname==='/api/health'&&request.method==='GET')return json({ready:configured(env),checkoutEnabled:STORE.enabled&&configured(env)});
  if(url.pathname==='/api/gift-card/config'&&request.method==='GET')return json({enabled:giftCardsReady(env),termsVersion:GIFT_TERMS,bookTermsVersion:env.GIFT_BOOK_TERMS_VERSION,sessionCredit:Boolean(env.GIFT_SESSION_PRODUCT)});
  const routes={
   'POST /api/checkout':[beginCheckout,stripe],'POST /api/order-access':[exchangeOrderAccess,stripe],
   'GET /api/orders':[orderStatus,stripe],'GET /api/my-library':[customerLibrary,stripe],
   'POST /api/gift-card/buy':[buyGiftCard,giftStripe],'GET /api/gift-card/order':[giftPurchaseStatus,giftStripe],
   'POST /api/gift-card/balance':[giftCardBalance,giftStripe],'POST /api/gift-card/redeem':[redeemGiftCard,giftStripe],
   'POST /api/gift-card/access':[giftRedemptionAccess,giftStripe],'GET /api/gift-card/purchase':[giftRedemptionStatus,giftStripe]
  };
  const route=routes[request.method+' '+url.pathname];if(route)return await route[0](request,env,route[1],now);
  if(['GET','HEAD'].includes(request.method)&&url.pathname.startsWith('/api/download/'))return await downloadBook(request,env,stripe,now);
  if(['GET','HEAD'].includes(request.method)&&url.pathname.startsWith('/api/gift-card/download/'))return await giftCardDownload(request,env,giftStripe,now);
  return json({error:'not_found'},404);
 }catch(error){return error instanceof HttpError?json({error:error.code},error.status):json({error:'temporarily_unavailable'},503);}
}
// Both stores independently verify the existing Stripe signature, then ignore
// events belonging to the other store's app IDs. No browser request can select a DB.
export async function italianWebhook(request,base,stripe,giftStripe,now,provider){
 if(!STORE.enabled)return json({received:true});
 const raw=await request.clone().text();let event;
 try{event=await stripe.webhooks.constructEventAsync(raw,request.headers.get('Stripe-Signature'),base.STRIPE_WEBHOOK_SECRET,300,provider);}
 catch{throw new HttpError(400,'invalid_webhook_signature');}
 if(event.livemode!==(base.STRIPE_LIVEMODE==='true'))throw new HttpError(400,'wrong_payment_mode');
 const object=event.data?.object;let app=object?.metadata?.app;
 if(event.type==='charge.refunded'){
  const intentId=typeof object?.payment_intent==='string'?object.payment_intent:object?.payment_intent?.id;
  if(!intentId)return json({received:true});
  const intent=await (giftStripe||stripe).paymentIntents.retrieve(intentId);app=intent.metadata?.app;
 }
 if(!['zirka_grimoire','zirka_gift_card','zirka_gift_redemption'].includes(app))return json({received:true});
 return webhook(request,italianEnvironment(base),stripe,now,provider,giftStripe);
}
export async function importItalianBooks(env){
 for(const file of IMPORTS){
  const existing=await env.BOOK_FILES.head(file.key);
  if(existing?.size===file.size&&existing.customMetadata?.source_sha256===file.sha256)continue;
  const parts=await Promise.all(file.parts.map(key=>env.BOOK_FILES.head(key)));
  if(parts.some(x=>!x)||parts.reduce((n,x)=>n+x.size,0)!==file.size)continue;
  const stream=new FixedLengthStream(file.size);
  const writer=(async()=>{for(const key of file.parts){const part=await env.BOOK_FILES.get(key);if(!part)throw new Error('import_part_missing');await part.body.pipeTo(stream.writable,{preventClose:true});}await stream.writable.getWriter().close();})();
  await Promise.all([writer,env.BOOK_FILES.put(file.key,stream.readable,{sha256:file.sha256,httpMetadata:{contentType:'application/pdf'},customMetadata:{source_sha256:file.sha256,edition:'it',book:file.id}})]);
  await env.BOOK_FILES.delete(file.parts);
  return {imported:file.id};
 }
 return {imported:null};
}
export async function italianMaintenance(base,now){
 for(let attempt=0;attempt<10;attempt++){const result=await importItalianBooks(base);if(!result.imported)break;}
 const env=italianEnvironment(base);
 if(STORE.enabled)await sweepGiftRedemptions(env,stripeClient(env.GIFT_STRIPE_SECRET_KEY),now);
 await flushEmail(env,now);
}
