import {recordMeasurement,expireMeasurement} from './measurement.mjs';
import Stripe from 'stripe';
import {expireGiftRedemptions,giftRedemptionQuote} from './gift-redemption.mjs';
import {HttpError, beginCheckout, configured, downloadBook, downloadGift, exchangeOrderAccess, json, orderStatus, shopConfig, webhook,customerLibrary,customerGifts} from './commerce.mjs';
import {calGiftWebhook,sessionGiftAccess,downloadSessionGift} from './session-gifts.mjs';
import {requireAdmin,dashboard} from './admin.mjs';
import {promotionAdmin,expireDuePromotions} from './promotions.mjs';
import {giftCardConfig,giftCardCheckout,giftCardOrder,giftCardBalance,giftCardAccess,sendGiftCardMail} from './gift-cards.mjs';

export function createWorker(dependencies = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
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
        if(url.pathname==='/api/measurement'&&request.method==='POST')return await recordMeasurement(request,env,now);
        if(url.pathname==='/api/gift-card/config'&&request.method==='GET')return await giftCardConfig(request,env,now);
        const stripe = dependencies.stripe || (env.STRIPE_SECRET_KEY && new Stripe(env.STRIPE_SECRET_KEY, {httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2}));
        if(url.pathname==='/api/gift-card/quote'&&request.method==='POST')return await giftRedemptionQuote(request,env,stripe,now);
        if(url.pathname==='/api/gift-card/checkout'&&request.method==='POST')return await giftCardCheckout(request,env,stripe,now);
        if(url.pathname==='/api/gift-card/order'&&request.method==='POST')return await giftCardOrder(request,env,stripe,now);
        if(url.pathname==='/api/gift-card/balance'&&request.method==='POST')return await giftCardBalance(request,env,now);
        if(url.pathname==='/api/gift-card/access'&&request.method==='POST')return await giftCardAccess(request,env,now);
        if(url.pathname==='/api/admin/dashboard'&&request.method==='GET')return await dashboard(request,env,now);
        if(url.pathname==='/api/admin/promotions'&&request.method==='POST')return await promotionAdmin(request,env,stripe,now);
        if(url.pathname==='/api/my-library'&&request.method==='GET')return await customerLibrary(request,env,stripe,now);
        if(url.pathname==='/api/my-gifts'&&request.method==='GET')return await customerGifts(request,env,stripe,now);
        if (url.pathname === '/api/checkout' && request.method === 'POST') return await beginCheckout(request, env, stripe, now);
        if (url.pathname === '/api/order-access' && request.method === 'POST') return await exchangeOrderAccess(request, env, stripe, now);
        if (url.pathname === '/api/stripe/webhook' && request.method === 'POST') return await webhook(request, env, stripe, now, Stripe.createSubtleCryptoProvider());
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
      const stripe=new Stripe(env.STRIPE_SECRET_KEY,{httpClient:Stripe.createFetchHttpClient(),maxNetworkRetries:2});
      ctx.waitUntil(expireDuePromotions(env,stripe,Math.floor(controller.scheduledTime/1000)));
      ctx.waitUntil(expireGiftRedemptions(env,stripe,Math.floor(controller.scheduledTime/1000)));
      ctx.waitUntil(sendGiftCardMail(env,Math.floor(controller.scheduledTime/1000)));
      const now=Math.floor(controller.scheduledTime/1000);if(Math.floor(now/60)%1440===7)ctx.waitUntil(expireMeasurement(env,now));
    },
  };
}

export default createWorker();
