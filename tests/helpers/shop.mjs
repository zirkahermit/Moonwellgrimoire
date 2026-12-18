import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import Stripe from 'stripe';
import {createWorker} from '../../src/worker.mjs';
import {TERMS_VERSION} from '../../src/commerce.mjs';
import {BOOK_IDS, priceSelection, singlePrice} from '../../dist/assets/pricing.mjs';

const ORIGIN = 'https://moonwellgrimoire.com';
const schema = ['0001_orders.sql','0002_order_access.sql','0003_live_promotions.sql','0004_session_gifts.sql','0005_welcome_gifts.sql','0006_measurement.sql','0007_gift_cards.sql','0008_gift_redemption.sql'].map(name=>readFileSync(new URL(`../../migrations/${name}`, import.meta.url), 'utf8')).join('\n');

// Execute the actual migration and production SQL against SQLite, with D1's binding interface.
function database() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(schema);
  let batchQueue=Promise.resolve();
  const db = {
    sql,
    prepare(text) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        async first() { return sql.prepare(text).get(...params) || null; },
        async all() { return {results:sql.prepare(text).all(...params)}; },
        async run() { return sql.prepare(text).run(...params); },
      };
    },
    batch(statements) {
      const task=batchQueue.then(async()=>{
        sql.exec('BEGIN');
        try { const result = []; for (const statement of statements) result.push(await statement.run()); sql.exec('COMMIT'); return result; }
        catch (error) { sql.exec('ROLLBACK'); throw error; }
      });
      batchQueue=task.catch(()=>{});return task;
    },
  };
  return db;
}

export function setup() {
  const DB = database();
  const env = {
    DB,
    BOOK_FILES: {async get(key) { return {body: `%PDF-1.7\nPrivate test file: ${key}`, size: 64}; }},
    STRIPE_SECRET_KEY: 'sk_test_mock_only',
    STRIPE_WEBHOOK_SECRET: 'whsec_mock_only',
    CAL_WEBHOOK_SECRET: 'cal-webhook-secret-for-local-tests-only-123456789',
    BUYER_SIGNING_SECRET: 'buyer-signing-key-for-local-tests-only-123456789',
    DOWNLOAD_SIGNING_SECRET: 'download-key-for-local-tests-only-987654321',
    PUBLIC_ORIGIN: ORIGIN,
    STRIPE_CATALOG: Object.fromEntries(BOOK_IDS.map(id => [id, {price: `price_${id}`, title: id}])),
    STRIPE_BUNDLE_3_COUPON: 'coupon_three',
    STRIPE_BUNDLE_5_COUPON: 'coupon_five',
    STRIPE_COLLECTION_COUPONS: Object.fromEntries([667,1334,2001,1861,2528,3195,3655,4322,4989].map(n=>[n,`moonwell_deities_saving_${n}_eur_v1`])),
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
  const sessionIntents=new Map();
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
        const coupon=params.discounts?.[0].coupon;
        const live=coupon?.match(/^moonwell_live_(10|30|50)_([1-5])_eur_v1$/);
        if(live)assert.equal(Number(live[2]),count);
        const subtotal=params.line_items.reduce((sum,item)=>sum+singlePrice(item.price.slice(6))*item.quantity,0);
        const collection=coupon?.match(/^moonwell_deities_saving_(\d+)_eur_v1$/);
        const discount=live?subtotal-Math.round(subtotal*(100-Number(live[1]))/100):collection?Number(collection[1]):coupon==='coupon_five'?2988:coupon?1194:0;
        const session = {
          id, mode: 'payment', status: 'open', payment_status: 'unpaid', livemode: false, currency: 'eur',
          client_reference_id: params.client_reference_id, metadata: {...params.metadata},
          invoice_creation: {enabled: params.invoice_creation.enabled},
          customer_details: {email: `customer${counter}@example.invalid`},
          amount_subtotal: subtotal, amount_total: subtotal - discount,
          url: `https://checkout.stripe.com/c/pay/${id}`,
          line_items: {has_more: false, data: params.line_items.map(item => ({quantity: item.quantity, price: {id: item.price, currency: 'eur', unit_amount: singlePrice(item.price.slice(6))}}))},
          payment_intent: {id: `pi_${counter}`, status: 'requires_payment_method', metadata: {...params.metadata}, latest_charge: null},
        };
        sessions.set(id, session); byKey.set(options.idempotencyKey, {id, params: structuredClone(params)});
        if (stripe.onCreate) await stripe.onCreate(session);
        return structuredClone(session);
      },
      async expire(id) { if(stripe.failExpire)throw new Error('Network unavailable');const s=sessions.get(id);if(s.status!=='open')throw new Error('Not open');s.status='expired';s.url=null;return structuredClone(s); },
      async retrieve(id) {
        if (!sessions.has(id)) throw new Error('Stripe session not found');
        const copy=structuredClone(sessions.get(id));
        if(copy.line_items.data.length>10)copy.line_items={has_more:true,data:copy.line_items.data.slice(0,10)};
        return copy;
      },
      async listLineItems(id,params) { assert.equal(params.limit,100);return structuredClone(sessions.get(id).line_items); },
    }},
    paymentIntents: {async retrieve(id) { return structuredClone(sessionIntents.get(id)||[...sessions.values()].find(s => s.payment_intent.id === id).payment_intent); }},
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
    session.payment_intent.latest_charge = {id: 'ch_mock', amount: session.amount_total, amount_refunded: 0, refunded: false, created: Math.floor(clock/1000)};
  }
  async function event(session, type = 'checkout.session.completed', id = `evt_${crypto.randomUUID()}`, object = session) {
    const payload = JSON.stringify({id, object: 'event', livemode: false, type, data: {object}});
    const signature = real.webhooks.generateTestHeaderString({payload, secret: env.STRIPE_WEBHOOK_SECRET});
    return worker.fetch(new Request(`${ORIGIN}/api/stripe/webhook`, {method: 'POST', headers: {'Stripe-Signature': signature}, body: payload}), env);
  }
  return {env, DB, sessions, sessionIntents, stripe, createCalls, call, newBuyer, checkout, pay, event, advance(seconds) { clock += seconds * 1000; }};
}

