import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import Stripe from 'stripe';
import {createWorker} from '../src/worker.mjs';
import {TERMS_VERSION} from '../src/commerce.mjs';
import {BOOK_IDS, priceSelection} from '../dist/assets/pricing.mjs';

const ORIGIN = 'https://moonwellgrimoire.com';
const schema = ['0001_orders.sql','0002_order_access.sql'].map(name=>readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8')).join('\n');

// Execute the actual migration and production SQL against SQLite, with D1's binding interface.
function database() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(schema);
  const db = {
    sql,
    prepare(text) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        async first() { return sql.prepare(text).get(...params) || null; },
        async run() { return sql.prepare(text).run(...params); },
      };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try { const result = []; for (const statement of statements) result.push(await statement.run()); sql.exec('COMMIT'); return result; }
      catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  return db;
}

function setup() {
  const DB = database();
  const env = {
    DB,
    BOOK_FILES: {async get(key) { return {body: `%PDF-1.7\nPrivate test file: ${key}`, size: 64}; }},
    STRIPE_SECRET_KEY: 'sk_test_mock_only',
    STRIPE_WEBHOOK_SECRET: 'whsec_mock_only',
    BUYER_SIGNING_SECRET: 'buyer-signing-key-for-local-tests-only-123456789',
    DOWNLOAD_SIGNING_SECRET: 'download-key-for-local-tests-only-987654321',
    PUBLIC_ORIGIN: ORIGIN,
    STRIPE_CATALOG: Object.fromEntries(BOOK_IDS.map(id => [id, {price: `price_${id}`, title: id}])),
    STRIPE_BUNDLE_3_COUPON: 'coupon_three',
    STRIPE_BUNDLE_5_COUPON: 'coupon_five',
    STRIPE_LIVEMODE: 'false',
    STRIPE_AUTOMATIC_TAX: 'false',
    STRIPE_INVOICE_TAX_IDS: ['txi_localmerchant'],
    INVOICE_SELLER_NAME: 'Local test seller',
    INVOICE_ORGANISATION_NUMBER: '999999999',
    INVOICE_CONTACT_EMAIL: 'local-test@example.invalid',
    INVOICE_SELLER_ADDRESS: 'Private invoice address for local tests',
    INVOICE_SELLER_PHONE: '+00000000000',
    CHECKOUT_ENABLED: 'true',
  };
  let clock = Date.now();
  let counter = 0;
  const sessions = new Map();
  const byKey = new Map();
  const createCalls = [];
  const real = new Stripe('sk_test_mock_only');
  const stripe = {
    webhooks: real.webhooks,
    checkout: {sessions: {
      async create(params, options) {
        assert.ok(!(Object.hasOwn(params, 'allow_promotion_codes') && params.discounts?.length),
          'Stripe rejects allow_promotion_codes together with discounts, even when false.');
        createCalls.push(structuredClone({params, options}));
        const existing = byKey.get(options.idempotencyKey);
        if (existing) { assert.deepEqual(params, existing.params); return structuredClone(sessions.get(existing.id)); }
        const id = `cs_test_session${++counter}`;
        const count = params.line_items.length;
        const discount = params.discounts?.[0].coupon === 'coupon_five' ? 2988 : params.discounts ? 1194 : 0;
        const session = {
          id, mode: 'payment', status: 'open', payment_status: 'unpaid', livemode: false, currency: 'eur',
          client_reference_id: params.client_reference_id, metadata: {...params.metadata},
          invoice_creation: {enabled: params.invoice_creation.enabled},
          amount_subtotal: count * 1997, amount_total: count * 1997 - discount,
          url: `https://checkout.stripe.com/c/pay/${id}`,
          line_items: {has_more: false, data: params.line_items.map(item => ({quantity: item.quantity, price: {id: item.price, currency: 'eur', unit_amount: 1997}}))},
          payment_intent: {id: `pi_${counter}`, status: 'requires_payment_method', metadata: {...params.metadata}, latest_charge: null},
        };
        sessions.set(id, session); byKey.set(options.idempotencyKey, {id, params: structuredClone(params)});
        if (stripe.onCreate) await stripe.onCreate(session);
        return structuredClone(session);
      },
      async retrieve(id) {
        if (!sessions.has(id)) throw new Error('Stripe session not found');
        return structuredClone(sessions.get(id));
      },
    }},
    paymentIntents: {async retrieve(id) { return structuredClone([...sessions.values()].find(s => s.payment_intent.id === id).payment_intent); }},
  };
  const worker = createWorker({stripe, now: () => clock});
  async function call(path, {method = 'GET', body, cookie, origin = ORIGIN, headers = {}} = {}) {
    return worker.fetch(new Request(`${ORIGIN}${path}`, {method, headers: {
      ...(body ? {'Content-Type': 'application/json'} : {}),
      ...(method === 'POST' ? {Origin: origin} : {}),
      ...(cookie ? {Cookie: cookie} : {}), ...headers,
    }, ...(body ? {body: JSON.stringify(body)} : {})}), env);
  }
  async function newBuyer() {
    const response = await call('/api/shop-config');
    assert.equal(response.status, 200);
    return response.headers.get('Set-Cookie').split(';')[0];
  }
  async function checkout(ids = ['science'], cookie, requestId = crypto.randomUUID(), extra = {}) {
    cookie ||= await newBuyer();
    const response = await call('/api/checkout', {method: 'POST', cookie, body: {books: ids, requestId, digitalConsent: true, termsVersion: TERMS_VERSION, ...extra}});
    const data = await response.json();
    const session = [...sessions.values()].find(s => s.url === data.url || data.url?.includes(`session_id=${s.id}`));
    return {response, data, session, cookie, requestId};
  }
  function pay(session) {
    session.status = 'complete'; session.payment_status = 'paid'; session.url = null;
    session.payment_intent.status = 'succeeded';
    session.payment_intent.latest_charge = {id: 'ch_mock', amount: session.amount_total, amount_refunded: 0, refunded: false};
  }
  async function event(session, type = 'checkout.session.completed', id = `evt_${crypto.randomUUID()}`, object = session) {
    const payload = JSON.stringify({id, object: 'event', livemode: false, type, data: {object}});
    const signature = real.webhooks.generateTestHeaderString({payload, secret: env.STRIPE_WEBHOOK_SECRET});
    return worker.fetch(new Request(`${ORIGIN}/api/stripe/webhook`, {method: 'POST', headers: {'Stripe-Signature': signature}, body: payload}), env);
  }
  return {env, DB, sessions, stripe, createCalls, call, newBuyer, checkout, pay, event, advance(seconds) { clock += seconds * 1000; }};
}

test('all 31 selections use the agreed server totals and do not trust a client amount', async t => {
  const h = setup(); t.after(() => h.DB.sql.close());
  const cookie = await h.newBuyer();
  for (let mask = 1; mask < 32; mask++) {
    const ids = BOOK_IDS.filter((_, i) => mask & (1 << i));
    const p = await h.checkout(ids, cookie, undefined, {amount: 1, coupon: 'free'});
    assert.equal(p.response.status, 200);
    assert.equal(p.session.amount_total, priceSelection(ids).total);
    assert.notEqual(h.createCalls.at(-1).params.allow_promotion_codes, true);
  }
});

test('invalid selections, invented live codes and a foreign origin cannot open checkout', async t => {
  const h = setup(); t.after(() => h.DB.sql.close()); const cookie = await h.newBuyer();
  for (const ids of [[], ['science', 'science'], ['not-a-book'], ['science', null]]) assert.equal((await h.checkout(ids, cookie)).response.status, 400);
  assert.equal((await h.checkout(['science'], cookie, undefined, {offerCode: 'LIVE50'})).response.status, 400);
  const blocked = await h.call('/api/checkout', {method: 'POST', cookie, origin: 'https://elsewhere.example', body: {books: ['science'], requestId: crypto.randomUUID()}});
  assert.equal(blocked.status, 403); assert.equal(h.createCalls.length, 0);
});

test('a signed browser cookie is issued before checkout, and missing or forged cookies fail', async t => {
  const h = setup(); t.after(() => h.DB.sql.close());
  for (const cookie of [undefined, '__Host-mw_buyer=forged']) {
    const result = await h.call('/api/checkout', {method: 'POST', cookie, body: {books: ['science'], requestId: crypto.randomUUID(), digitalConsent: true, termsVersion: TERMS_VERSION}});
    assert.equal(result.status, 401);
  }
  const response = await h.call('/api/shop-config');
  assert.match(response.headers.get('Set-Cookie'), /Secure; HttpOnly; SameSite=Lax/);
  assert.equal(h.createCalls.length, 0);
});

test('double clicks and a retried unknown Stripe outcome keep a single durable order', async t => {
  const h = setup(); t.after(() => h.DB.sql.close()); const cookie = await h.newBuyer(); const requestId = crypto.randomUUID();
  let timeout = true;
  h.stripe.onCreate = async () => { if (timeout) { timeout = false; throw new Error('Network timeout after Stripe created the session'); } };
  assert.equal((await h.checkout(['science'], cookie, requestId)).response.status, 503);
  assert.equal((await h.checkout(['science'], cookie, requestId)).response.status, 200);
  assert.equal((await h.checkout(['science'], cookie, requestId)).response.status, 200);
  assert.equal(h.sessions.size, 1);
  assert.equal(h.DB.sql.prepare('SELECT count(*) AS count FROM orders').get().count, 1);
  assert.equal((await h.checkout(['candles'], cookie, requestId)).response.status, 409);
});

test('a completed checkout retry returns the existing order without another charge', async t => {
  const h = setup(); t.after(() => h.DB.sql.close()); const p = await h.checkout(); h.pay(p.session);
  const retry = await h.checkout(['science'], p.cookie, p.requestId);
  assert.equal(retry.response.status, 200); assert.match(retry.data.url, /\/order\/\?session_id=cs_test_/);
  assert.equal(h.sessions.size, 1);
});

test('an abandoned request older than its fixed expiry cannot create a new session', async t => {
  const h = setup(); t.after(() => h.DB.sql.close()); const cookie = await h.newBuyer(); const requestId = crypto.randomUUID();
  h.stripe.onCreate = async () => { throw new Error('lost response'); };
  await h.checkout(['science'], cookie, requestId); h.advance(3601);
  assert.equal((await h.checkout(['science'], cookie, requestId)).response.status, 409);
  assert.equal(h.sessions.size, 1);
});

test('a redirect and an unpaid or failed payment never deliver a PDF', async t => {
  const h = setup(); t.after(() => h.DB.sql.close()); const p = await h.checkout();
  let response = await h.call(`/api/orders?session_id=${p.session.id}`, {cookie: p.cookie});
  assert.deepEqual((await response.json()).books, []);
  p.session.status = 'complete';
  response = await h.event(p.session, 'checkout.session.async_payment_failed'); assert.equal(response.status, 200);
  response = await h.call(`/api/orders?session_id=${p.session.id}`, {cookie: p.cookie});
  const result = await response.json(); assert.equal(result.state, 'failed'); assert.deepEqual(result.books, []);
});

test('verified payment gives only the purchased books and short-lived private downloads', async t => {
  const h = setup(); t.after(() => h.DB.sql.close()); const p = await h.checkout(['science', 'candles', 'seven']); h.pay(p.session);
  assert.equal((await h.event(p.session)).status, 200);
  const response = await h.call(`/api/orders?session_id=${p.session.id}`, {cookie: p.cookie}); const data = await response.json();
  assert.equal(data.state, 'paid'); assert.deepEqual(data.books.map(b => b.id), ['science', 'candles', 'seven']);
  const download = await h.call(data.books[0].url, {cookie: p.cookie});
  assert.equal(download.status, 200); assert.match(await download.text(), /Private test file: books\/science.pdf/);
  assert.equal(download.headers.get('Cache-Control'), 'private, no-store'); assert.equal(download.headers.get('Referrer-Policy'), 'no-referrer');
  assert.match(download.headers.get('Content-Disposition'), /^attachment/);
  assert.equal((await h.call(data.books[0].url.replace('/science?', '/beauty?'), {cookie: p.cookie})).status, 403);
  h.advance(901); assert.equal((await h.call(data.books[0].url, {cookie: p.cookie})).status, 401);
});

test('a session ID or copied download URL never authorizes a different browser', async t => {
  const h = setup(); t.after(() => h.DB.sql.close()); const p = await h.checkout(); h.pay(p.session);
  const other = await h.newBuyer();
  const owned = await h.call(`/api/orders?session_id=${p.session.id}`, {cookie: p.cookie}); const data = await owned.json();
  assert.equal((await h.call(`/api/orders?session_id=${p.session.id}`, {cookie: other})).status, 404);
  assert.equal((await h.call(data.books[0].url, {cookie: other})).status, 403);
  assert.equal((await h.call(data.books[0].url)).status, 401);
  assert.equal((await h.call(data.books[0].url + 'tampered', {cookie: p.cookie})).status, 401);
});

test('payment amounts, line items and live/test mismatches are rejected', async t => {
  const h = setup(); t.after(() => h.DB.sql.close()); const p = await h.checkout(); h.pay(p.session);
  p.session.amount_total = 1;
  assert.equal((await h.event(p.session)).status, 409);
  p.session.amount_total = 1997; p.session.line_items.data[0].price.id = 'price_beauty';
  assert.equal((await h.event(p.session)).status, 409);
  p.session.line_items.data[0].price.id = 'price_science'; p.session.livemode = true;
  assert.equal((await h.event(p.session)).status, 409);
  assert.notEqual(h.DB.sql.prepare('SELECT state FROM orders').get().state, 'paid');
});

test('a duplicate event is harmless and an older event reads current Stripe state', async t => {
  const h = setup(); t.after(() => h.DB.sql.close()); const p = await h.checkout(); const old = structuredClone(p.session); h.pay(p.session);
  const id = 'evt_duplicate';
  assert.equal((await h.event(p.session, 'checkout.session.completed', id)).status, 200);
  assert.equal((await h.event(p.session, 'checkout.session.completed', id)).status, 200);
  assert.equal((await h.event(p.session, 'checkout.session.async_payment_failed', 'evt_old', old)).status, 200);
  assert.equal(h.DB.sql.prepare('SELECT state FROM orders').get().state, 'paid');
  assert.equal(h.DB.sql.prepare('SELECT count(*) AS count FROM stripe_events').get().count, 2);
});

test('a webhook arriving before checkout response saving binds the same order', async t => {
  const h = setup(); t.after(() => h.DB.sql.close());
  h.stripe.onCreate = async session => { h.pay(session); assert.equal((await h.event(session)).status, 200); };
  const p = await h.checkout();
  assert.equal(p.response.status, 200);
  const order = h.DB.sql.prepare('SELECT * FROM orders').get();
  assert.equal(order.state, 'paid'); assert.equal(order.stripe_session_id, p.session.id);
});

test('refunds revoke old download tokens, even before a refund webhook arrives', async t => {
  const h = setup(); t.after(() => h.DB.sql.close()); const p = await h.checkout(); h.pay(p.session);
  const response = await h.call(`/api/orders?session_id=${p.session.id}`, {cookie: p.cookie}); const data = await response.json();
  const charge = p.session.payment_intent.latest_charge; charge.refunded = true; charge.amount_refunded = charge.amount;
  assert.equal((await h.call(data.books[0].url, {cookie: p.cookie})).status, 403);
  assert.equal(h.DB.sql.prepare('SELECT state FROM orders').get().state, 'refunded');
  assert.equal((await h.event(p.session, 'charge.refunded', 'evt_refund', {payment_intent: p.session.payment_intent.id})).status, 200);
  assert.equal((await h.event(p.session, 'checkout.session.completed', 'evt_late')).status, 200);
  assert.equal(h.DB.sql.prepare('SELECT state FROM orders').get().state, 'refunded');
});

test('a refund preceding completion uses current intent metadata without opening access', async t => {
  const h = setup(); t.after(() => h.DB.sql.close()); const p = await h.checkout(); h.pay(p.session);
  p.session.payment_intent.latest_charge.refunded = true;
  assert.equal((await h.event(p.session, 'charge.refunded', 'evt_refund_first', {payment_intent: p.session.payment_intent.id})).status, 200);
  assert.equal(h.DB.sql.prepare('SELECT state FROM orders').get().state, 'refunded');
});

test('invalid webhook signatures and missing configuration fail closed', async t => {
  const h = setup(); t.after(() => h.DB.sql.close());
  const cookie = await h.newBuyer();
  const bad = await h.call('/api/stripe/webhook', {method: 'POST', body: {type: 'checkout.session.completed'}, headers: {'Stripe-Signature': 't=1,v1=forged'}});
  assert.equal(bad.status, 400);
  h.env.CHECKOUT_ENABLED = 'false';
  assert.deepEqual(await (await h.call('/api/shop-config')).json(), {checkoutEnabled: false, livePromotion: null, termsVersion: TERMS_VERSION});
  assert.equal((await h.checkout(['science'], cookie)).response.status, 503);
  delete h.env.STRIPE_SECRET_KEY;
  const unavailable = await h.call('/api/orders?session_id=cs_test_arbitrary');
  assert.equal(unavailable.status, 503); assert.deepEqual(await unavailable.json(), {error: 'shop_unavailable'});
});

test('immediate digital delivery requires express consent to the current purchase terms', async t => {
  const h=setup();t.after(()=>h.DB.sql.close());const cookie=await h.newBuyer();
  for(const extra of [{digitalConsent:false},{digitalConsent:null},{termsVersion:'old-version'}]){
    const result=await h.checkout(['science'],cookie,undefined,extra);
    assert.equal(result.response.status,400);assert.equal(result.data.error,'digital_delivery_consent_required');
  }
  assert.equal(h.createCalls.length,0);
});

test('Checkout creates a paid invoice with seller tax IDs and a stable private recovery link', async t => {
  const h=setup();t.after(()=>h.DB.sql.close());const p=await h.checkout(['science','candles','beauty']);
  const params=h.createCalls[0].params;
  assert.equal(params.invoice_creation.enabled,true);assert.equal(params.customer_creation,'always');
  assert.deepEqual(params.invoice_creation.invoice_data.account_tax_ids,['txi_localmerchant']);
  assert.equal(params.invoice_creation.invoice_data.metadata.order_id,params.client_reference_id);
  assert.equal(params.metadata.digital_delivery_consent,'accepted');assert.equal(params.metadata.terms_version,TERMS_VERSION);
  assert.equal(params.adaptive_pricing.enabled,false);assert.match(params.integration_identifier,/[a-z]{8}$/);
  assert.ok(params.invoice_creation.invoice_data.footer.includes(`${ORIGIN}/access/#`));
  assert.equal(params.name_collection.individual.enabled,true);assert.equal(params.tax_id_collection.enabled,true);
  assert.deepEqual(params.invoice_creation.invoice_data.custom_fields,[{name:'Seller',value:'Local test seller'},{name:'Organisation number',value:'999999999'}]);
  assert.match(params.invoice_creation.invoice_data.footer,/local-test@example\.invalid/);
  assert.ok(params.invoice_creation.invoice_data.footer.includes(h.env.INVOICE_SELLER_ADDRESS));
  assert.ok(params.invoice_creation.invoice_data.footer.includes(h.env.INVOICE_SELLER_PHONE));
  await h.checkout(['science','candles','beauty'],p.cookie,p.requestId);
  assert.deepEqual(h.createCalls[0].params,params);assert.equal(h.sessions.size,1);
});

test('inclusive tax retains the agreed gross price and an altered gross payment is rejected', async t => {
  const h=setup();t.after(()=>h.DB.sql.close());h.env.STRIPE_AUTOMATIC_TAX='true';
  const p=await h.checkout();h.pay(p.session);
  assert.equal(h.createCalls[0].params.automatic_tax.enabled,true);
  p.session.total_details={amount_tax:333,amount_discount:0};
  p.session.amount_subtotal=1664;
  assert.equal((await h.event(p.session)).status,200);
  p.session.amount_total=2330;
  assert.equal((await h.call(`/api/orders?session_id=${p.session.id}`,{cookie:p.cookie})).status,409);
});

test('an invoice link restores only its paid order on a new browser and keeps downloads browser-bound', async t => {
  const h=setup();t.after(()=>h.DB.sql.close());const p=await h.checkout(['science']);h.pay(p.session);
  const token=h.createCalls[0].params.invoice_creation.invoice_data.footer.match(/\/access\/#([^\s]+)/)[1];
  const restored=await h.call('/api/order-access',{method:'POST',body:{token}});
  assert.equal(restored.status,200);const cookie=restored.headers.get('Set-Cookie').split(';')[0];
  assert.notEqual(cookie,p.cookie);assert.match(restored.headers.get('Set-Cookie'),/Secure; HttpOnly; SameSite=Lax/);
  const path=(await restored.json()).url;
  const order=await (await h.call(path.replace('/order/','/api/orders'),{cookie})).json();
  assert.deepEqual(order.books.map(b=>b.id),['science']);
  assert.equal((await h.call(order.books[0].url,{cookie})).status,200);
  assert.equal((await h.call(order.books[0].url,{cookie:p.cookie})).status,403);
  const other=await h.checkout(['beauty']);h.pay(other.session);
  assert.equal((await h.call(`/api/orders?session_id=${other.session.id}`,{cookie})).status,404);
  assert.equal(h.DB.sql.prepare('SELECT count(*) AS count FROM order_access').get().count,1);
});

test('private recovery links reject unpaid, refunded, altered and cross-origin requests', async t => {
  const h=setup();t.after(()=>h.DB.sql.close());const p=await h.checkout();
  const token=h.createCalls[0].params.invoice_creation.invoice_data.footer.match(/\/access\/#([^\s]+)/)[1];
  assert.equal((await h.call('/api/order-access',{method:'POST',body:{token}})).status,403);
  h.pay(p.session);
  const altered=token.slice(0,-1)+(token.endsWith('A')?'B':'A');
  assert.equal((await h.call('/api/order-access',{method:'POST',body:{token:altered}})).status,403);
  assert.equal((await h.call('/api/order-access',{method:'POST',body:{token},origin:'https://elsewhere.example'})).status,403);
  const restored=await h.call('/api/order-access',{method:'POST',body:{token}});const cookie=restored.headers.get('Set-Cookie').split(';')[0];
  const order=await (await h.call(`/api/orders?session_id=${p.session.id}`,{cookie})).json();
  p.session.payment_intent.latest_charge.refunded=true;
  assert.equal((await h.call(order.books[0].url,{cookie})).status,403);
  assert.equal((await h.call('/api/order-access',{method:'POST',body:{token}})).status,403);
});

test('verified paid orders expose only Stripe invoice destinations and recovery credentials stay private', async t => {
  const h=setup();t.after(()=>h.DB.sql.close());const p=await h.checkout();
  assert.equal((await (await h.call(`/api/orders?session_id=${p.session.id}`,{cookie:p.cookie})).json()).accessUrl,undefined);
  h.pay(p.session);
  p.session.invoice={hosted_invoice_url:'https://invoice.stripe.com/i/test_invoice',invoice_pdf:'https://pay.stripe.com/invoice/test_invoice/pdf'};
  let result=await h.call(`/api/orders?session_id=${p.session.id}`,{cookie:p.cookie});let data=await result.json();
  assert.equal(data.invoiceUrl,p.session.invoice.hosted_invoice_url);assert.match(data.accessUrl,/\/access\/#/);
  assert.ok(!JSON.stringify(data).includes(h.env.INVOICE_SELLER_ADDRESS));
  assert.ok(!JSON.stringify(data).includes(h.env.INVOICE_SELLER_PHONE));
  assert.equal(result.headers.get('Cache-Control'),'private, no-store');
  p.session.invoice.hosted_invoice_url='https://untrusted.example/invoice';p.session.invoice.invoice_pdf='javascript:alert(1)';
  data=await (await h.call(`/api/orders?session_id=${p.session.id}`,{cookie:p.cookie})).json();
  assert.equal(data.invoiceUrl,null);assert.equal(data.invoicePdfUrl,null);
  p.session.invoice_creation.enabled=false;
  assert.equal((await h.call(`/api/orders?session_id=${p.session.id}`,{cookie:p.cookie})).status,409);
});
