import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {Miniflare} from 'miniflare';
import Stripe from 'stripe';
import {BOOK_IDS} from '../dist/assets/pricing.mjs';

test('the compiled Worker checks a payment and serves a private PDF in the Cloudflare runtime', async t => {
  const origin = 'https://moonwellgrimoire.com';
  const webhookSecret = 'whsec_cloudflare_local_test_only';
  const catalog = Object.fromEntries(BOOK_IDS.map(id => [id, {price: `price_${id}`, title: id}]));
  let session;
  let calls = 0;
  const values = {
    CHECKOUT_ENABLED: 'true', PUBLIC_ORIGIN: origin, STRIPE_SECRET_KEY: 'sk_test_mock_only',
    STRIPE_WEBHOOK_SECRET: webhookSecret, BUYER_SIGNING_SECRET: 'local-buyer-secret-at-least-32-bytes-123456789',
    DOWNLOAD_SIGNING_SECRET: 'local-download-secret-at-least-32-bytes-987654321', STRIPE_LIVEMODE: 'false',
    STRIPE_AUTOMATIC_TAX: 'false', STRIPE_BUNDLE_3_COUPON: 'coupon_three', STRIPE_BUNDLE_5_COUPON: 'coupon_five',
    INVOICE_SELLER_NAME: 'Local runtime test seller', INVOICE_ORGANISATION_NUMBER:'999999999',
    INVOICE_SELLER_ADDRESS:'Private runtime test invoice address', INVOICE_SELLER_PHONE:'+00000000000',
  };
  const mf = new Miniflare({
    telemetry: {enabled: false}, logRequests: false,
    workers: [{
      config: {
        name: 'moonwell-local-test', compatibilityDate: '2026-12-09',
        manifest: {mainModule: 'worker.mjs', modules: {'worker.mjs': {type: 'esm', contents: readFileSync('.cloudflare/output/v1/workers/default/bundle/worker.mjs', 'utf8')}}},
        env: {
          ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, {type: 'text', value}])),
          STRIPE_CATALOG: {type: 'json', value: catalog}, ASSETS: {type: 'assets'},
          DB: {type: 'd1', id: 'local-orders'}, BOOK_FILES: {type: 'r2', name: 'local-private-books'},
        },
        assets: {directory: resolve('dist'), hasUserWorker: true, runWorkerFirst: ['/api/*','/admin','/admin/*'], notFoundHandling: '404-page'},
      },
      dev: {outboundService: {type: 'fetcher', async handler(request) {
        const url = new URL(request.url);
        assert.equal(url.hostname, 'api.stripe.com', 'Only the mocked Stripe API may receive an outbound test request.');
        calls++;
        if (request.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
          const params = new URLSearchParams(await request.text());
          assert.equal(params.get('line_items[0][price]'), 'price_science');
          assert.equal(params.get('line_items[0][quantity]'), '1');
          assert.equal(params.get('automatic_tax[enabled]'), 'false');
          assert.equal(params.get('invoice_creation[enabled]'), 'true');
          assert.equal(params.get('customer_creation'), 'always');
          session = {
            id: 'cs_test_cloudflareruntime', object: 'checkout.session', mode: 'payment', currency: 'eur', livemode: false,
            status: 'open', payment_status: 'unpaid', amount_total: 1997, amount_subtotal: 1997,
            client_reference_id: params.get('client_reference_id'),
            invoice_creation: {enabled: true},customer_details:{email:'runtime-buyer@example.invalid'},
            metadata: Object.fromEntries(['app', 'order_id', 'catalog_version'].map(key => [key, params.get(`metadata[${key}]`)])),
            url: 'https://checkout.stripe.com/c/pay/cs_test_cloudflareruntime',
            line_items: {has_more: false, data: [{quantity: 1, price: {id: 'price_science', currency: 'eur', unit_amount: 1997}}]},
            payment_intent: {id: 'pi_local', status: 'requires_payment_method', latest_charge: null},
          };
        } else assert.equal(url.pathname, '/v1/checkout/sessions/cs_test_cloudflareruntime');
        return new Response(JSON.stringify(session), {headers: {'Content-Type': 'application/json'}});
      }}},
    }],
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  for(const name of ['0001_orders.sql','0002_order_access.sql','0003_live_promotions.sql','0004_session_gifts.sql','0005_welcome_gifts.sql','0006_measurement.sql','0007_gift_cards.sql','0008_gift_redemption.sql'])await db.exec(readFileSync(`migrations/${name}`, 'utf8').replace(/--[^\n]*/g,'').replaceAll('\n', ' '));
  const bucket = await mf.getR2Bucket('BOOK_FILES');
  await bucket.put('books/science.pdf', '%PDF-1.7\nPrivate runtime test book');
  await bucket.put('gifts/Moonwell-Grimoire-Magical-Calendar-2027.pdf','%PDF-1.7\nPrivate runtime welcome gift');
  const config = await mf.dispatchFetch(`${origin}/api/shop-config`);
  assert.deepEqual(await config.json(), {checkoutEnabled: true, livePromotion: null, termsVersion:'2026-12-13.2'});
  const cookie = config.headers.get('Set-Cookie').split(';')[0];
  const checkout = await mf.dispatchFetch(`${origin}/api/checkout`, {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'}, body: JSON.stringify({books: ['science'], requestId: crypto.randomUUID(),digitalConsent:true,termsVersion:'2026-12-13.2'})});
  assert.equal(checkout.status, 200); assert.equal((await checkout.json()).url, session.url);
  session.status = 'complete'; session.payment_status = 'paid';
  session.payment_intent.status = 'succeeded';
  session.payment_intent.latest_charge = {id: 'ch_local', amount: 1997, amount_refunded: 0, refunded: false};
  const stripe = new Stripe('sk_test_mock_only');
  const payload = JSON.stringify({id: 'evt_runtime', livemode: false, type: 'checkout.session.completed', data: {object: session}});
  const signature = stripe.webhooks.generateTestHeaderString({payload, secret: webhookSecret});
  const webhook = await mf.dispatchFetch(`${origin}/api/stripe/webhook`, {method: 'POST', headers: {'Stripe-Signature': signature}, body: payload});
  assert.equal(webhook.status, 200);
  const status = await mf.dispatchFetch(`${origin}/api/orders?session_id=${session.id}`, {headers: {Cookie: cookie}});
  assert.equal(status.status, 200); const order = await status.json(); assert.equal(order.state, 'paid');
  assert.equal(order.giftStatus,'first_purchase');assert.equal(order.gifts.length,3);
  const gift=await mf.dispatchFetch(`${origin}${order.gifts[0].url}`,{headers:{Cookie:cookie}});
  assert.equal(gift.status,200);assert.equal(await gift.text(),'%PDF-1.7\nPrivate runtime welcome gift');
  const download = await mf.dispatchFetch(`${origin}${order.books[0].url}`, {headers: {Cookie: cookie}});
  assert.equal(download.status, 200); assert.equal(await download.text(), '%PDF-1.7\nPrivate runtime test book');
  assert.equal(download.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await mf.dispatchFetch(`${origin}/books/science.pdf`)).status, 404);
  assert.equal((await mf.dispatchFetch(`${origin}${order.books[0].url}`)).status, 401);
  assert.equal((await db.prepare('SELECT state FROM orders').first()).state, 'paid');
  const restore=await mf.dispatchFetch(`${origin}/api/order-access`,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:new URL(order.accessUrl).hash.slice(1)})});
  assert.equal(restore.status,200);const restoredCookie=restore.headers.get('Set-Cookie').split(';')[0];
  const restoredOrder=await mf.dispatchFetch(`${origin}/api/orders?session_id=${session.id}`,{headers:{Cookie:restoredCookie}});
  assert.equal(restoredOrder.status,200);assert.equal((await restoredOrder.json()).books.length,1);
  session.payment_intent.latest_charge.refunded = true;
  assert.equal((await mf.dispatchFetch(`${origin}${order.gifts[0].url}`, {headers: {Cookie: cookie}})).status,403);
  assert.equal((await mf.dispatchFetch(`${origin}${order.books[0].url}`, {headers: {Cookie: cookie}})).status, 403);
  assert.equal((await db.prepare('SELECT state FROM orders').first()).state, 'refunded');
  assert.ok(calls >= 5);
  assert.equal((await mf.dispatchFetch(`${origin}/admin/`)).status,503,'Private HTML must pass the Worker authorization gate.');
});
