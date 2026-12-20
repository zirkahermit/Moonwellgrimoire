import {runGiftQa} from './gift-qa.mjs';
import {italianHost,italianFetch,italianWebhook,italianMaintenance} from './italian/storefront.mjs';
import {giftCardsReady,GIFT_TERMS,buyGiftCard,giftPurchaseStatus,giftCardBalance,redeemGiftCard,giftRedemptionAccess,giftRedemptionStatus,giftCardDownload,sweepGiftRedemptions} from './gift-cards.mjs';
import {flushEmail,emailConfigured,queueEmail} from './transactional-email.mjs';
import {recordMeasurement,expireMeasurement} from './measurement.mjs';
import Stripe from 'stripe';
import {HttpError, beginCheckout, readJson, assertOrigin, configured, downloadBook, downloadGift, exchangeOrderAccess, json, orderStatus, shopConfig, webhook,customerLibrary,customerGifts} from './commerce.mjs';
import {calGiftWebhook,sessionGiftAccess,downloadSessionGift} from './session-gifts.mjs';
import {requireAdmin,dashboard} from './admin.mjs';
import {promotionAdmin,expireDuePromotions} from './promotions.mjs';

export function createWorker(dependencies = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if(italianHost(url.hostname))return italianFetch(request,env,dependencies);
      const now = Math.floor((dependencies.now?.() ?? Date.now()) / 1000);
      try {
        const admin=url.pathname==='/admin'||url.pathname.startsWith('/admin/')||url.pathname.startsWith('/api/admin/');
        if(admin) await requireAdmin(request,env,now,dependencies.adminKeys);
        if (!url.pathname.startsWith('/api/')) {
          const response=await env.ASSETS.fetch(request);
          if(!admin)return response;
          const secured=new Response(response.body,response);secured.headers.set('Cache-Control','private, no-store');secured.headers.set('X-Robots-Tag','noindex,nofollow');return secured;
        }
        if (url.pathname === '/api/shop-config' && request.method === 'GET') return await shopConfig(request, env, now);
        if (url.pathname === '/api/health' && request.method === 'GET') return json({ready: configured(env), checkoutEnabled: env.CHECKOUT_ENABLED === 'true' && configured(env)});
        if(url.pathname==='/api/admin/email-test'&&request.method==='POST'){
          await requireAdmin(request,env,now,dependencies.adminKeys);assertOrigin(request,env);
          if(!emailConfigured(env))throw new HttpError(503,'email_not_configured');
          const input=await readJson(request);
          if(!/^[a-f0-9-]{36}$/.test(input.requestId||''))throw new HttpError(400,'invalid_request_id');
          await queueEmail(env,{id:'owner-test:'+input.requestId,to:env.ADMIN_OWNER_EMAIL,subject:'Moonwell Grimoire delivery check',text:'The Moonwell Grimoire website sent this delivery check through its production Worker and MailerSend. No payment was taken and no customer was contacted.'},now);
          return json(await flushEmail(env,now,{fetcher:dependencies.emailFetch||fetch}));
        }
        if(url.pathname==='/api/gift-card/config'&&request.method==='GET')return json({enabled:giftCardsReady(env),termsVersion:GIFT_TERMS,bookTermsVersion:env.GIFT_BOOK_TERMS_VERSION,sessionCredit:Boolean(env.GIFT_SESSION_PRODUCT)});
        if(url.pathname==='/api/measurement'&&request.method==='POST')return await recordMeasurement(request,env,now);
        const stripe = dependencies.stripe || (env.STRIPE_SECRET_KEY && new Stripe(env.STRIPE_SECRET_KEY, {httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2}));
        const giftStripe=dependencies.giftStripe||(env.GIFT_STRIPE_SECRET_KEY&&new Stripe(env.GIFT_STRIPE_SECRET_KEY,{httpClient:Stripe.createFetchHttpClient(),maxNetworkRetries:2}));
        if(url.pathname.startsWith('/api/gift-card/')){
          if(!giftStripe)throw new HttpError(503,'gift_cards_not_open');
          const routes={'POST /api/gift-card/buy':buyGiftCard,'GET /api/gift-card/order':giftPurchaseStatus,'POST /api/gift-card/balance':giftCardBalance,'POST /api/gift-card/redeem':redeemGiftCard,'POST /api/gift-card/access':giftRedemptionAccess,'GET /api/gift-card/purchase':giftRedemptionStatus};
          const route=routes[request.method+' '+url.pathname];if(route)return await route(request,env,giftStripe,now);
          if(url.pathname.startsWith('/api/gift-card/download/')&&['GET','HEAD'].includes(request.method))return await giftCardDownload(request,env,giftStripe,now);
        }
        if(url.pathname==='/api/admin/dashboard'&&request.method==='GET')return await dashboard(request,env,now);
        if(url.pathname==='/api/admin/promotions'&&request.method==='POST')return await promotionAdmin(request,env,stripe,now);
        if(url.pathname==='/api/my-library'&&request.method==='GET')return await customerLibrary(request,env,stripe,now);
        if(url.pathname==='/api/my-gifts'&&request.method==='GET')return await customerGifts(request,env,stripe,now);
        if (url.pathname === '/api/checkout' && request.method === 'POST') return await beginCheckout(request, env, stripe, now);
        if (url.pathname === '/api/order-access' && request.method === 'POST') return await exchangeOrderAccess(request, env, stripe, now);
        if (url.pathname === '/api/stripe/webhook' && request.method === 'POST') {
          const response=await webhook(request.clone(), env, stripe, now, Stripe.createSubtleCryptoProvider(),giftStripe);
          if(response.ok)await italianWebhook(request,env,stripe,giftStripe,now,Stripe.createSubtleCryptoProvider());
          return response;
        }
        if (url.pathname === '/api/orders' && request.method === 'GET') return await orderStatus(request, env, stripe, now);
        if(url.pathname==='/api/cal/webhook'&&request.method==='POST')return await calGiftWebhook(request,env,stripe,now);
        if(url.pathname==='/api/session-gifts'&&request.method==='POST')return await sessionGiftAccess(request,env,stripe,now);
        if(url.pathname.startsWith('/api/session-gift/')&&['GET','HEAD'].includes(request.method))return await downloadSessionGift(request,env,stripe,now);
        if(url.pathname.startsWith('/api/gifts/')&&['GET','HEAD'].includes(request.method))return await downloadGift(request,env,stripe,now);
        if (url.pathname.startsWith('/api/download/') && ['GET', 'HEAD'].includes(request.method)) return await downloadBook(request, env, stripe, now);
        return json({error: 'not_found'}, 404);
      } catch (error) {
        if (error instanceof HttpError) return json({error: error.code}, error.status);
        // Credentials, payment payloads, buyer tokens and download URLs must never enter logs or responses.
        return json({error: 'temporarily_unavailable'}, 503);
      }
    },
    async scheduled(controller,env,ctx){
      ctx.waitUntil(italianMaintenance(env,Math.floor(controller.scheduledTime/1000)).catch(()=>{console.error(JSON.stringify({event:'italian_maintenance_failed'}));}));
      if(env.GIFT_QA_ENABLED==='true')ctx.waitUntil(runGiftQa(env,Math.floor(controller.scheduledTime/1000)));
      const stripe=new Stripe(env.STRIPE_SECRET_KEY,{httpClient:Stripe.createFetchHttpClient(),maxNetworkRetries:2});
      ctx.waitUntil(expireDuePromotions(env,stripe,Math.floor(controller.scheduledTime/1000)));
      const now=Math.floor(controller.scheduledTime/1000);if(env.GIFT_STRIPE_SECRET_KEY)ctx.waitUntil(sweepGiftRedemptions(env,new Stripe(env.GIFT_STRIPE_SECRET_KEY,{httpClient:Stripe.createFetchHttpClient(),maxNetworkRetries:2}),now));ctx.waitUntil((async()=>{
        if(env.ADMIN_OWNER_EMAIL&&emailConfigured(env))await queueEmail(env,{id:'owner-check:release-2026-12-18-v1',to:env.ADMIN_OWNER_EMAIL,subject:'Moonwell Grimoire delivery check',text:'The Moonwell Grimoire website sent this delivery check through its production Worker and MailerSend. No payment was taken and no customer was contacted.'},now);
        await flushEmail(env,now,{fetcher:dependencies.emailFetch||fetch});
      })());if(Math.floor(now/60)%1440===7)ctx.waitUntil(expireMeasurement(env,now));
    },
  };
}

export default createWorker();
