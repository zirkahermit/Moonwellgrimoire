import Stripe from 'stripe';
import {HttpError, beginCheckout, configured, downloadBook, exchangeOrderAccess, json, orderStatus, shopConfig, webhook} from './commerce.mjs';

export function createWorker(dependencies = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
      const now = Math.floor((dependencies.now?.() ?? Date.now()) / 1000);
      try {
        if (url.pathname === '/api/shop-config' && request.method === 'GET') return await shopConfig(request, env, now);
        if (url.pathname === '/api/health' && request.method === 'GET') return json({ready: configured(env), checkoutEnabled: env.CHECKOUT_ENABLED === 'true' && configured(env)});
        const stripe = dependencies.stripe || (env.STRIPE_SECRET_KEY && new Stripe(env.STRIPE_SECRET_KEY, {httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2}));
        if (url.pathname === '/api/checkout' && request.method === 'POST') return await beginCheckout(request, env, stripe, now);
        if (url.pathname === '/api/order-access' && request.method === 'POST') return await exchangeOrderAccess(request, env, stripe, now);
        if (url.pathname === '/api/stripe/webhook' && request.method === 'POST') return await webhook(request, env, stripe, now, Stripe.createSubtleCryptoProvider());
        if (url.pathname === '/api/orders' && request.method === 'GET') return await orderStatus(request, env, stripe, now);
        if (url.pathname.startsWith('/api/download/') && ['GET', 'HEAD'].includes(request.method)) return await downloadBook(request, env, stripe, now);
        return json({error: 'not_found'}, 404);
      } catch (error) {
        if (error instanceof HttpError) return json({error: error.code}, error.status);
        // Credentials, payment payloads, buyer tokens and download URLs must never enter logs or responses.
        return json({error: 'temporarily_unavailable'}, 503);
      }
    },
  };
}

export default createWorker();
