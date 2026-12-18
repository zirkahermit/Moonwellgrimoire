import {BOOK_IDS, priceSelection, singlePrice} from '../dist/assets/pricing.mjs';
import {activePromotion,publicPromotion,promotionQuote,validPromotion,rows} from './promotions.mjs';
import GIFTS from '../data/gifts.json' with {type: 'json'};
import {giftCustomerKey,reserveWelcomeGift,welcomeAccess,giftEvent,sessionGiftPayment,paymentTime} from './gift-ledger.mjs';
import {giftCardStripeEvent} from './gift-cards.mjs';
import {beginGiftRedemption,reconcileGiftRedemption,giftRedemptionEvent} from './gift-redemption.mjs';

export const APP_ID = 'moonwell_grimoire';
export const CATALOG_VERSION = '2026-12-12';
export const DOWNLOAD_LIFETIME = 15 * 60;
export const TERMS_VERSION = '2026-12-13.2';
const INTEGRATION_IDENTIFIER = 'moonwell_grimoire_qmjnzvtr';
const BUYER_COOKIE = '__Host-mw_buyer';
const BUYER_LIFETIME = 30 * 24 * 60 * 60;
const encoder = new TextEncoder();

export class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

export function json(value, status = 200, extra = {}) {
  return new Response(JSON.stringify(value), {status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  }});
}

function encode(bytes) { return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''); }
function decode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new HttpError(401, 'invalid_access');
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4)), c => c.charCodeAt(0));
}
async function mac(value, secret) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return encode(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))));
}
function equal(a, b) {
  if (a.length !== b.length) return false;
  let different = 0;
  for (let i = 0; i < a.length; i++) different |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return different === 0;
}
export async function digest(value) { return encode(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))); }

export async function signToken(payload, secret) {
  const value = encode(encoder.encode(JSON.stringify(payload)));
  return `${value}.${await mac(value, secret)}`;
}

export async function verifyToken(token, secret, now) {
  if (typeof token !== 'string' || token.length > 2048) throw new HttpError(401, 'invalid_access');
  const parts = token.split('.');
  if (parts.length !== 2 || !equal(await mac(parts[0], secret), parts[1])) throw new HttpError(401, 'invalid_access');
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(decode(parts[0]))); } catch { throw new HttpError(401, 'invalid_access'); }
  if (!Number.isSafeInteger(payload.exp) || payload.exp <= now) throw new HttpError(401, 'access_expired');
  return payload;
}

export async function buyer(request, env, now, create = false) {
  const cookie = request.headers.get('Cookie')?.split(';').map(p => p.trim()).find(p => p.startsWith(`${BUYER_COOKIE}=`));
  if (cookie) {
    try {
      const p = await verifyToken(cookie.slice(BUYER_COOKIE.length + 1), env.BUYER_SIGNING_SECRET, now);
      if (p.kind === 'buyer' && /^[0-9a-f-]{36}$/.test(p.id)) return {hash: await digest(p.id)};
    } catch { /* An expired or invalid cookie never authorizes an existing order. */ }
  }
  if (!create) throw new HttpError(401, 'purchase_browser_required');
  const id = crypto.randomUUID();
  const token = await signToken({kind: 'buyer', id, exp: now + BUYER_LIFETIME}, env.BUYER_SIGNING_SECRET);
  return {hash: await digest(id), cookie: `${BUYER_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${BUYER_LIFETIME}`};
}

export function configured(env) {
  return Boolean(env.DB && env.BOOK_FILES && env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET &&
    env.BUYER_SIGNING_SECRET?.length >= 32 && env.DOWNLOAD_SIGNING_SECRET?.length >= 32 &&
    env.INVOICE_SELLER_ADDRESS && env.INVOICE_SELLER_PHONE && env.INVOICE_SELLER_NAME && env.INVOICE_ORGANISATION_NUMBER &&
    env.PUBLIC_ORIGIN && env.STRIPE_CATALOG && env.STRIPE_BUNDLE_3_COUPON && env.STRIPE_BUNDLE_5_COUPON);
}

export async function shopConfig(request, env, now) {
  const enabled = env.CHECKOUT_ENABLED === 'true' && configured(env);
  const customer = enabled ? await buyer(request, env, now, true) : {};
  return json({checkoutEnabled: enabled,...(env.GIFT_CARD_REDEMPTION_VERIFIED==='true'?{giftRedemptionEnabled:true}:{}), livePromotion: publicPromotion(await activePromotion(env,now)), termsVersion: TERMS_VERSION}, 200, customer.cookie ? {'Set-Cookie': customer.cookie} : {});
}

export function quoteBooks(value) {
  if (!Array.isArray(value) || !value.length || value.length > BOOK_IDS.length || value.some(id => !BOOK_IDS.includes(id)) || new Set(value).size !== value.length) {
    throw new HttpError(400, 'invalid_book_selection');
  }
  return priceSelection(BOOK_IDS.filter(id => value.includes(id)));
}

export async function readBody(request, maximum) {
  let length = 0;
  const chunks = [];
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'invalid_request');
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maximum) { await reader.cancel(); throw new HttpError(413, 'request_too_large'); }
    chunks.push(value);
  }
  const buffer = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder().decode(buffer);
}

export async function readJson(request) {
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) throw new HttpError(415, 'json_required');
  const raw = await readBody(request, 8192);
  try { return JSON.parse(raw); } catch { throw new HttpError(400, 'invalid_json'); }
}

export function assertOrigin(request, env) {
  if (request.headers.get('Origin') !== env.PUBLIC_ORIGIN) throw new HttpError(403, 'origin_not_allowed');
}

function catalog(env) {
  let data;
  try { data = typeof env.STRIPE_CATALOG === 'string' ? JSON.parse(env.STRIPE_CATALOG) : env.STRIPE_CATALOG; } catch { throw new HttpError(503, 'shop_unavailable'); }
  if (!data || BOOK_IDS.some(id => !/^price_[A-Za-z0-9]+$/.test(data[id]?.price) || !data[id]?.title)) throw new HttpError(503, 'shop_unavailable');
  return data;
}

export async function beginCheckout(request, env, stripe, now) {
  const started=performance.now();
  if (env.CHECKOUT_ENABLED !== 'true' || !configured(env)) throw new HttpError(503, 'shop_not_open');
  assertOrigin(request, env);
  const input = await readJson(request);
  let quote = quoteBooks(input.books);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId || '')) throw new HttpError(400, 'invalid_request_id');
  if (input.offerCode && env.COMMERCE_PORTAL_ENABLED!=='true') throw new HttpError(400,'offer_unavailable');
  quote=await promotionQuote(input,quote,env,now);
  if (input.digitalConsent !== true || input.termsVersion !== TERMS_VERSION) throw new HttpError(400, 'digital_delivery_consent_required');
  const c = catalog(env);
  const customer = await buyer(request, env, now);
  const params = {
    mode: 'payment',
    integration_identifier: INTEGRATION_IDENTIFIER,
    adaptive_pricing: {enabled: false},
    customer_creation: 'always',
    line_items: quote.ids.map(id => ({price: c[id].price, quantity: 1})),
    automatic_tax: {enabled: env.STRIPE_AUTOMATIC_TAX === 'true'},
    billing_address_collection: 'required',
    name_collection: {individual: {enabled: true, optional: false}},
    tax_id_collection: {enabled: true},
    custom_text: {submit: {message: 'English PDF books for personal use. You requested immediate digital delivery and acknowledged the loss of the withdrawal right once delivery begins. [Purchase terms](https://moonwellgrimoire.com/terms/) · [Privacy](https://moonwellgrimoire.com/privacy/)'}},
    expires_at: quote.promotion ? Math.max(now+1800,Math.min(now+3600,quote.promotion.ends_at)) : now+3600,
    success_url: `${env.PUBLIC_ORIGIN}/order/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.PUBLIC_ORIGIN}/library/?checkout=cancelled`,
    metadata: {app: APP_ID, catalog_version: CATALOG_VERSION, terms_version: TERMS_VERSION, digital_delivery_consent: 'accepted'},
  };
  if (quote.promotion) {
    params.discounts=[{coupon:quote.coupon}];
    params.metadata.promotion_id=quote.promotion.id;
    params.metadata.offer_code=quote.promotion.code;
  } else if (quote.deitySaving) {
    let coupons;
    try { coupons=typeof env.STRIPE_COLLECTION_COUPONS==='string'?JSON.parse(env.STRIPE_COLLECTION_COUPONS):env.STRIPE_COLLECTION_COUPONS; }
    catch { throw new HttpError(503,'shop_unavailable'); }
    const coupon=coupons?.[String(quote.saving)];
    if (coupon!==`moonwell_deities_saving_${quote.saving}_eur_v1`) throw new HttpError(503,'shop_unavailable');
    params.discounts=[{coupon}];
  } else if (quote.practicalCount >= 3) params.discounts = [{coupon: quote.practicalCount === 5 ? env.STRIPE_BUNDLE_5_COUPON : env.STRIPE_BUNDLE_3_COUPON}];
  const orderId = crypto.randomUUID();
  params.client_reference_id = orderId;
  params.metadata.order_id = orderId;
  params.payment_intent_data = {metadata: {...params.metadata}};
  const accessUrl = await orderAccessUrl(orderId, env);
  let taxIds = env.STRIPE_INVOICE_TAX_IDS || [];
  if (typeof taxIds === 'string') { try { taxIds = JSON.parse(taxIds); } catch { throw new HttpError(503, 'shop_unavailable'); } }
  if (!Array.isArray(taxIds) || taxIds.some(id => !/^txi_[A-Za-z0-9]+$/.test(id))) throw new HttpError(503, 'shop_unavailable');
  params.invoice_creation = {enabled: true, invoice_data: {
    description: 'Moonwell Grimoire · Complete English PDF editions',
    ...(env.INVOICE_SELLER_NAME && env.INVOICE_ORGANISATION_NUMBER ? {custom_fields: [
      {name: 'Seller', value: env.INVOICE_SELLER_NAME},
      {name: 'Organisation number', value: env.INVOICE_ORGANISATION_NUMBER},
    ]} : {}),
    metadata: {...params.metadata},
    footer: `Access your purchased books on any device: ${accessUrl}\nYour first Moonwell purchase includes the Magical Calendar 2027, Seven Chakra Workbook and Grimoire Reference Sheets at no extra cost, once per customer across all purchase types. Returning customers keep access to their existing welcome pack. Use the same payment email. Keep this private link with your invoice. You requested immediate digital delivery and acknowledged that your withdrawal right ends when delivery begins. Terms: ${env.PUBLIC_ORIGIN}/terms/ (version ${TERMS_VERSION}). Seller address: ${env.INVOICE_SELLER_ADDRESS}. Telephone: ${env.INVOICE_SELLER_PHONE}. Support: ${env.INVOICE_CONTACT_EMAIL || 'contact@zirkahermit.com'}`,
    rendering_options: {amount_tax_display: 'include_inclusive_tax'},
    ...(taxIds.length ? {account_tax_ids: taxIds} : {}),
  }};
  if(input.giftCode)return beginGiftRedemption({input,quote,params,orderId,customer},env,stripe,now);
  const selection = JSON.stringify(quote.ids);
  await env.DB.prepare(`INSERT INTO orders (id, buyer_hash, request_id, book_ids, expected_cents, stripe_params, state, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'creating', ?, ?) ON CONFLICT(buyer_hash, request_id) DO NOTHING`)
    .bind(orderId, customer.hash, input.requestId, selection, quote.total, JSON.stringify(params), now, now).run();
  const order = await env.DB.prepare('SELECT * FROM orders WHERE buyer_hash = ? AND request_id = ?').bind(customer.hash, input.requestId).first();
  if (!order || (order.payment_kind&&order.payment_kind!=='checkout') || order.book_ids !== selection) throw new HttpError(409, 'request_id_already_used');
  const savedPromotion=JSON.parse(order.stripe_params).metadata?.promotion_id || null;
  if (savedPromotion!==(quote.promotion?.id||null)) throw new HttpError(409,'request_id_already_used');
  if (env.COMMERCE_PORTAL_ENABLED==='true' && quote.promotion) await env.DB.prepare('UPDATE orders SET promotion_id=?,offer_code=? WHERE id=? AND promotion_id IS NULL').bind(quote.promotion.id,quote.promotion.code,order.id).run();
  if (!order.stripe_session_id && now >= order.created_at + 3600) throw new HttpError(409, 'checkout_expired');
  // A retry uses the exact parameters saved before the first Stripe call, including order ID.
  let session;
  if (order.stripe_session_id) {
    session = await stripe.checkout.sessions.retrieve(order.stripe_session_id);
  } else {
    session = await stripe.checkout.sessions.create(JSON.parse(order.stripe_params), {idempotencyKey: `moonwell-order-${order.id}`});
    await env.DB.prepare(`UPDATE orders SET stripe_session_id = ?, updated_at = ? WHERE id = ? AND (stripe_session_id IS NULL OR stripe_session_id = ?)`)
      .bind(session.id, now, order.id, session.id).run();
  }
  const headers = customer.cookie ? {'Set-Cookie': customer.cookie} : {};
  if (session.status === 'complete') return json({url: `${env.PUBLIC_ORIGIN}/order/?session_id=${encodeURIComponent(session.id)}`}, 200, headers);
  if (!await validPromotion(savedPromotion,env,now+Math.floor((performance.now()-started)/1000))) {
    if (session.status==='open') await stripe.checkout.sessions.expire(session.id);
    await env.DB.prepare("UPDATE orders SET state='expired',updated_at=? WHERE id=? AND state NOT IN ('paid','refunded')").bind(now,order.id).run();
    throw new HttpError(409,'offer_unavailable');
  }
  if (session.status !== 'open' || !session.url) throw new HttpError(409, 'checkout_expired');
  const target = new URL(session.url);
  if (target.protocol !== 'https:' || target.hostname !== 'checkout.stripe.com') throw new HttpError(502, 'invalid_checkout_response');
  return json({url: session.url}, 200, headers);
}

function expectedSession(session, order, env) {
  const ids = JSON.parse(order.book_ids);
  const original = JSON.parse(order.stripe_params);
  const expectedPrices = original.line_items.map(item => item.price);
  const metadata = session.metadata || {};
  if (metadata.app !== APP_ID || metadata.order_id !== order.id || metadata.catalog_version !== original.metadata.catalog_version ||
      session.client_reference_id !== order.id || session.mode !== 'payment' || session.currency !== 'eur' ||
      session.livemode !== (env.STRIPE_LIVEMODE === 'true') ||
      (order.stripe_session_id && order.stripe_session_id !== session.id)) throw new HttpError(409, 'payment_mismatch');
  const lines = session.line_items?.data;
  if (!Array.isArray(lines) || lines.length !== ids.length || session.line_items.has_more ||
      expectedPrices.some((price,index) => lines.filter(item => item.price?.id === price && item.quantity === 1 && item.price.currency === 'eur' && item.price.unit_amount === singlePrice(ids[index])).length !== 1)) {
    throw new HttpError(409, 'payment_mismatch');
  }
  // Price IDs, unit amounts and quantities identify the goods; the agreed gross
  // total remains fixed when Stripe separates inclusive VAT on the invoice.
  if (session.amount_total !== order.expected_cents) throw new HttpError(409, 'payment_mismatch');
  if (original.invoice_creation?.enabled && session.invoice_creation?.enabled !== true) throw new HttpError(409, 'payment_mismatch');
}

export async function reconcileOrder(order, env, stripe, now, eventId = null) {
  if(order.payment_kind==='gift_invoice')return reconcileGiftRedemption(order,env,stripe,now);
  if (!order.stripe_session_id) throw new HttpError(503, 'payment_processing');
  const session = await stripe.checkout.sessions.retrieve(order.stripe_session_id, {expand: ['line_items', 'payment_intent.latest_charge', 'invoice']});
  if (session.line_items?.has_more) session.line_items=await stripe.checkout.sessions.listLineItems(session.id,{limit:100});
  expectedSession(session, order, env);
  const intent = session.payment_intent;
  const charge = typeof intent === 'object' ? intent?.latest_charge : null;
  const refunded = charge && typeof charge === 'object' && (charge.refunded === true || (charge.amount_refunded >= charge.amount && charge.amount > 0));
  let state = order.state;
  if (refunded) state = 'refunded';
  else if (order.state !== 'refunded' && session.status === 'complete' && session.payment_status === 'paid') state = 'paid';
  else if (!['paid', 'refunded'].includes(order.state) && session.status === 'complete' && ['requires_payment_method', 'canceled'].includes(intent?.status)) state = 'failed';
  else if (!['paid', 'refunded'].includes(order.state) && session.status === 'expired') state = 'expired';
  else if (!['paid', 'refunded'].includes(order.state)) state = 'processing';
  const paymentIntent = typeof intent === 'string' ? intent : intent?.id || null;
  const statements = [env.DB.prepare(`UPDATE orders SET state = CASE WHEN state = 'refunded' THEN 'refunded' ELSE ? END,
    stripe_session_id = COALESCE(stripe_session_id, ?), stripe_payment_intent_id = COALESCE(?, stripe_payment_intent_id), updated_at = ? WHERE id = ?`)
    .bind(state, session.id, paymentIntent, now, order.id)];
  if(env.COMMERCE_PORTAL_ENABLED==='true')statements.push(env.DB.prepare('UPDATE orders SET refunded_cents=MAX(refunded_cents,?) WHERE id=?').bind(refunded?order.expected_cents:Math.min(order.expected_cents,Math.max(0,Number(charge?.amount_refunded)||0)),order.id));
  if (eventId) statements.push(env.DB.prepare('INSERT INTO stripe_events (id, order_id, processed_at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING').bind(eventId, order.id, now));
  await env.DB.batch(statements);
  let saved = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(order.id).first();
  if(saved.state==='paid'){
    const customerHash=saved.gift_customer_hash||await giftCustomerKey(session.customer_details?.email||session.invoice?.customer_email,env);
    if(customerHash){
      await env.DB.prepare('UPDATE orders SET gift_customer_hash=COALESCE(gift_customer_hash,?) WHERE id=?').bind(customerHash,order.id).run();
      const award=await reserveWelcomeGift(env,{customerHash,kind:'order',reference:order.id,paymentIntent,paidAt:paymentTime(charge?.created,now)},now);
      if(award)await welcomeAccess(env,customerHash,saved.buyer_hash,now);
      saved={...saved,gift_customer_hash:customerHash};
    }
  }
  return {...saved, invoiceUrl: invoiceLink(session.invoice?.hosted_invoice_url), invoicePdfUrl: invoiceLink(session.invoice?.invoice_pdf)};
}

function invoiceLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ['invoice.stripe.com', 'pay.stripe.com'].includes(url.hostname) ? url.href : null;
  } catch { return null; }
}

export async function orderAccessUrl(id, env) {
  // A private, per-order capability delivered inside the customer's Stripe invoice.
  // The fragment stays out of HTTP URLs, access logs and referrer headers.
  return `${env.PUBLIC_ORIGIN}/access/#${id}.${await mac(`moonwell-order-access-v1:${id}`, env.DOWNLOAD_SIGNING_SECRET)}`;
}

async function authorizedOrder(order, customer, env) {
  if (!order) return false;
  if (order.buyer_hash === customer.hash) return true;
  return Boolean(await env.DB.prepare('SELECT order_id FROM order_access WHERE order_id = ? AND buyer_hash = ?').bind(order.id, customer.hash).first());
}

export async function exchangeOrderAccess(request, env, stripe, now) {
  if (!configured(env)) throw new HttpError(503, 'shop_unavailable');
  assertOrigin(request, env);
  const input = await readJson(request);
  const match = typeof input.token === 'string' && input.token.match(/^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/);
  if (!match || !equal(await mac(`moonwell-order-access-v1:${match[1]}`, env.DOWNLOAD_SIGNING_SECRET), match[2])) throw new HttpError(403, 'invalid_order_access');
  let order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(match[1]).first();
  if (!order?.stripe_session_id&&!order?.stripe_invoice_id) throw new HttpError(404, 'order_not_found');
  order = await reconcileOrder(order, env, stripe, now);
  if (order.state !== 'paid') throw new HttpError(403, 'download_unavailable');
  const customer = await buyer(request, env, now, true);
  await env.DB.prepare('INSERT INTO order_access (order_id, buyer_hash, created_at) VALUES (?, ?, ?) ON CONFLICT(order_id, buyer_hash) DO NOTHING').bind(order.id, customer.hash, now).run();
  return json({url: `/order/?session_id=${encodeURIComponent(order.stripe_session_id||order.stripe_invoice_id)}`}, 200, customer.cookie ? {'Set-Cookie': customer.cookie} : {});
}

export async function webhook(request, env, stripe, now, cryptoProvider) {
  if (!configured(env)) throw new HttpError(503, 'shop_unavailable');
  const raw = await readBody(request, 1024 * 1024);
  let event;
  try { event = await stripe.webhooks.constructEventAsync(raw, request.headers.get('Stripe-Signature'), env.STRIPE_WEBHOOK_SECRET, 300, cryptoProvider); }
  catch { throw new HttpError(400, 'invalid_webhook_signature'); }
  if (event.livemode !== (env.STRIPE_LIVEMODE === 'true')) throw new HttpError(400, 'wrong_payment_mode');
  if(await giftRedemptionEvent(event,env,stripe,now))return json({received:true});
  const known = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired', 'charge.refunded'];
  if (!known.includes(event.type)) return json({received: true});
  if(await giftCardStripeEvent(event,env,stripe,now))return json({received:true});
  if (await env.DB.prepare('SELECT id FROM stripe_events WHERE id = ?').bind(event.id).first()) return json({received: true});
  const object = event.data.object;
  let order;
  if (event.type.startsWith('checkout.')) {
    if (object.metadata?.app !== APP_ID) return json({received: true});
    order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(object.metadata.order_id || '').first();
    if (!order) throw new HttpError(503, 'order_not_ready');
    if (order.stripe_session_id && order.stripe_session_id !== object.id) throw new HttpError(409, 'payment_mismatch');
    // The order is durable before checkout creation. A webhook may bind its session before the API call returns.
    if (!order.stripe_session_id) order.stripe_session_id = object.id;
  } else {
    const intentId = typeof object.payment_intent === 'string' ? object.payment_intent : object.payment_intent?.id;
    order = intentId ? await env.DB.prepare('SELECT * FROM orders WHERE stripe_payment_intent_id = ?').bind(intentId).first() : null;
    if (!order) {
      // A refund can precede our first completion event. Read its current PaymentIntent metadata.
      if (!intentId) return json({received: true});
      const intent = await stripe.paymentIntents.retrieve(intentId);
      if (intent.metadata?.app !== APP_ID) return json({received: true});
      order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(intent.metadata.order_id || '').first();
      if (!order?.stripe_session_id) throw new HttpError(503, 'order_not_ready');
    }
  }
  // Retrieve authoritative current state; never grant access from the event payload or browser redirect.
  await reconcileOrder(order, env, stripe, now, event.id);
  return json({received: true});
}

export async function orderStatus(request, env, stripe, now) {
  if (!configured(env)) throw new HttpError(503, 'shop_unavailable');
  const customer = await buyer(request, env, now);
  const id = new URL(request.url).searchParams.get('session_id') || '';
  if (!/^(?:cs_(?:live|test)_[A-Za-z0-9]+|in_[A-Za-z0-9]+)$/.test(id)) throw new HttpError(404, 'order_not_found');
  let order = await env.DB.prepare('SELECT * FROM orders WHERE stripe_session_id = ? OR stripe_invoice_id = ?').bind(id,id).first();
  if (!await authorizedOrder(order, customer, env)) throw new HttpError(404, 'order_not_found');
  order = await reconcileOrder(order, env, stripe, now);
  const books = [];
  let giftStatus=null,gifts=[];
  if (order.state === 'paid') {
    const c = catalog(env);
    for (const book of JSON.parse(order.book_ids)) {
      const token = await signToken({kind: 'download', order: order.id, buyer: customer.hash, book, exp: now + DOWNLOAD_LIFETIME}, env.DOWNLOAD_SIGNING_SECRET);
      books.push({id: book, title: c[book].title, url: `/api/download/${book}?token=${token}`});
    }
    if(order.gift_customer_hash){
      const award=await env.DB.prepare('SELECT * FROM welcome_gift_awards WHERE customer_hash=?').bind(order.gift_customer_hash).first();
      if(award){
        await welcomeAccess(env,order.gift_customer_hash,customer.hash,now);
        giftStatus=award.qualifying_kind==='order'&&award.qualifying_reference===order.id?'first_purchase':'already_unlocked';
        if(giftStatus==='first_purchase')gifts=await giftLinks('welcome',order.gift_customer_hash,customer.hash,env,now);
      }else giftStatus='pending_details';
    }else giftStatus='pending_details';
  }
  return json({state: order.state, total: order.expected_cents, books,
    gifts,giftStatus,
    ...(order.state === 'paid' ? {invoiceUrl: order.invoiceUrl, invoicePdfUrl: order.invoicePdfUrl, accessUrl: await orderAccessUrl(order.id, env)} : {})});
}

export async function customerLibrary(request,env,stripe,now) {
  if (!configured(env)) throw new HttpError(503,'shop_unavailable');
  let customer;
  try {customer=await buyer(request,env,now);} catch {return json({orders:[],nextCursor:null});}
  const raw=new URL(request.url).searchParams.get('cursor');
  const match=raw?.match(/^(\d{1,12})\.([a-f0-9-]{36})$/);
  if(raw&&!match)throw new HttpError(400,'invalid_cursor');
  const cursor=match?Number(match[1]):now+1;
  const cursorId=match?.[2]||'ffffffff-ffff-ffff-ffff-ffffffffffff';
  const list=await rows(env.DB.prepare(`SELECT DISTINCT o.id,o.stripe_session_id,o.stripe_invoice_id,o.state,o.created_at,o.expected_cents FROM orders o
    LEFT JOIN order_access a ON a.order_id=o.id AND a.buyer_hash=?
    WHERE (o.buyer_hash=? OR a.buyer_hash=?) AND (o.created_at<? OR (o.created_at=? AND o.id<?)) AND (o.stripe_session_id IS NOT NULL OR o.stripe_invoice_id IS NOT NULL)
    ORDER BY o.created_at DESC,o.id DESC LIMIT 10`).bind(customer.hash,customer.hash,customer.hash,cursor,cursor,cursorId));
  const orders=[];
  for(const order of list){
    const response=await orderStatus(new Request(`${env.PUBLIC_ORIGIN}/api/orders?session_id=${encodeURIComponent(order.stripe_session_id||order.stripe_invoice_id)}`,{headers:request.headers}),env,stripe,now);
    orders.push({id:order.id,createdAt:order.created_at,...await response.json()});
  }
  return json({orders,welcomeGifts:await browserWelcomeGifts(customer.hash,env,stripe,now),nextCursor:list.length===10?`${list.at(-1).created_at}.${list.at(-1).id}`:null});
}

export async function downloadBook(request, env, stripe, now) {
  if (!configured(env)) throw new HttpError(503, 'shop_unavailable');
  const url = new URL(request.url);
  const book = url.pathname.slice('/api/download/'.length);
  if (!BOOK_IDS.includes(book)) throw new HttpError(404, 'book_not_found');
  const customer = await buyer(request, env, now);
  const token = await verifyToken(url.searchParams.get('token'), env.DOWNLOAD_SIGNING_SECRET, now);
  if (token.kind !== 'download' || token.book !== book || token.buyer !== customer.hash) throw new HttpError(403, 'invalid_access');
  let order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(token.order).first();
  if (!await authorizedOrder(order, customer, env) || order.state !== 'paid' || !JSON.parse(order.book_ids).includes(book)) throw new HttpError(403, 'download_unavailable');
  order = await reconcileOrder(order, env, stripe, now);
  if (order.state !== 'paid') throw new HttpError(403, 'download_unavailable');
  const file = await env.BOOK_FILES.get(`books/${book}.pdf`);
  if (!file) throw new HttpError(503, 'file_temporarily_unavailable');
  return new Response(request.method === 'HEAD' ? null : file.body, {headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="Moonwell-Grimoire-${book}.pdf"`,
    'Content-Length': String(file.size),
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  }});
}

export async function giftLinks(source,reference,buyerHash,env,now) {
  return Promise.all(GIFTS.map(async gift=>{
    const token=await signToken({kind:'gift',source,reference,buyer:buyerHash,gift:gift.id,exp:now+DOWNLOAD_LIFETIME},env.DOWNLOAD_SIGNING_SECRET);
    return {id:gift.id,title:gift.title,pages:gift.pages,url:`/api/gifts/${gift.id}?token=${token}`};
  }));
}

export async function giftFile(request,env,giftId) {
  const gift=GIFTS.find(g=>g.id===giftId);
  if(!gift)throw new HttpError(404,'gift_not_found');
  const file=await env.BOOK_FILES.get(`gifts/${gift.file}`);
  if(!file)throw new HttpError(503,'file_temporarily_unavailable');
  return new Response(request.method==='HEAD'?null:file.body,{headers:{
    'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${gift.file}"`,
    'Content-Length':String(file.size),'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",
  }});
}

export async function downloadGift(request,env,stripe,now) {
  if(!configured(env))throw new HttpError(503,'shop_unavailable');
  const url=new URL(request.url),gift=url.pathname.match(/^\/api\/(?:gifts|session-gift)\/([a-z0-9-]+)$/)?.[1];
  if(!GIFTS.some(g=>g.id===gift))throw new HttpError(404,'gift_not_found');
  const customer=await buyer(request,env,now);
  const token=await verifyToken(url.searchParams.get('token'),env.DOWNLOAD_SIGNING_SECRET,now);
  if(token.kind!=='gift'||token.source!=='welcome'||token.gift!==gift||token.buyer!==customer.hash)throw new HttpError(403,'invalid_access');
  const access=await env.DB.prepare('SELECT customer_hash FROM welcome_gift_access WHERE customer_hash=? AND buyer_hash=?').bind(token.reference,customer.hash).first();
  if(!access||!await paidWelcomeAward(token.reference,env,stripe,now))throw new HttpError(403,'download_unavailable');
  return giftFile(request,env,gift);
}

export async function paidWelcomeAward(customerHash,env,stripe,now){
  const award=await env.DB.prepare('SELECT * FROM welcome_gift_awards WHERE customer_hash=?').bind(customerHash).first();
  if(!award)return null;
  if(award.qualifying_kind==='order'){
    let order=await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(award.qualifying_reference).first();
    if(!order||order.gift_customer_hash!==customerHash)return null;
    order=await reconcileOrder(order,env,stripe,now);
    return order.state==='paid'?award:null;
  }
  const row=await env.DB.prepare('SELECT * FROM session_gifts WHERE uid_hash=?').bind(award.qualifying_reference).first();
  const event=giftEvent(row?.event_type_id);
  if(!row||row.customer_hash!==customerHash||row.state!=='paid'||event?.kind!==award.qualifying_kind)return null;
  const checked=await sessionGiftPayment(stripe,row.payment_intent_id,env,event);
  if(checked.state==='refunded')await env.DB.prepare("UPDATE session_gifts SET state='refunded',verified_at=? WHERE uid_hash=?").bind(now,row.uid_hash).run();
  return checked.state==='paid'?award:null;
}

async function browserWelcomeGifts(buyerHash,env,stripe,now){
  const awards=await rows(env.DB.prepare('SELECT a.customer_hash FROM welcome_gift_awards a JOIN welcome_gift_access x ON x.customer_hash=a.customer_hash WHERE x.buyer_hash=? ORDER BY a.paid_at LIMIT 10').bind(buyerHash));
  for(const award of awards)if(await paidWelcomeAward(award.customer_hash,env,stripe,now))return giftLinks('welcome',award.customer_hash,buyerHash,env,now);
  return [];
}

export async function customerGifts(request,env,stripe,now){
  if(!configured(env))throw new HttpError(503,'shop_unavailable');
  let customer;try{customer=await buyer(request,env,now);}catch{return json({gifts:[]});}
  return json({gifts:await browserWelcomeGifts(customer.hash,env,stripe,now)});
}
