import {HttpError, json, readJson} from './commerce.mjs';

export const LIVE_PERCENTAGES = Object.freeze([10, 30, 50]);
export function livePrice(regular, percent) {
  if (!Number.isSafeInteger(regular) || regular < 1 || !LIVE_PERCENTAGES.includes(percent)) throw new HttpError(400, 'invalid_live_offer');
  return Math.round(regular * (100 - percent) / 100);
}
export async function rows(statement) { return (await statement.all()).results || []; }
export function publicPromotion(p) {
  return p ? {id:p.id, name:p.name, code:p.code, percent:p.percent, endsAt:p.ends_at} : null;
}
export async function activePromotion(env, now) {
  if (env.COMMERCE_PORTAL_ENABLED !== 'true') return null;
  return env.DB.prepare("SELECT id,name,code,percent,ends_at FROM live_promotions WHERE state='active' AND starts_at<=? AND ends_at>? LIMIT 1").bind(now,now).first();
}
function couponMap(env) {
  try { return typeof env.STRIPE_LIVE_COUPONS==='string' ? JSON.parse(env.STRIPE_LIVE_COUPONS) : env.STRIPE_LIVE_COUPONS; }
  catch { throw new HttpError(503,'live_offer_unavailable'); }
}
export async function promotionQuote(input, quote, env, now) {
  if (!input.offerCode) return {...quote,promotion:null,coupon:null};
  if (quote.deityCount) throw new HttpError(400,'live_offer_not_available_for_collection');
  const code=typeof input.offerCode==='string'?input.offerCode.trim().toUpperCase():'';
  const p=await activePromotion(env,now);
  if (!p || code!==p.code || input.promotionId!==p.id) throw new HttpError(409,'offer_unavailable');
  const coupon=couponMap(env)?.[String(p.percent)]?.[String(quote.count)];
  if (coupon!==`moonwell_live_${p.percent}_${quote.count}_eur_v1`) throw new HttpError(503,'live_offer_unavailable');
  const total=livePrice(quote.regular,p.percent);
  return {...quote,total,saving:quote.regular-total,promotion:p,coupon};
}
export async function validPromotion(id,env,now) {
  if (!id) return true;
  return Boolean(await env.DB.prepare("SELECT id FROM live_promotions WHERE id=? AND state='active' AND ends_at>? AND starts_at<=?").bind(id,now,now).first());
}
async function expireSession(order,env,stripe,now) {
  if (!order.stripe_session_id) {
    // Retry with the exact durable idempotency key if creation's outcome was unknown.
    if (now < order.created_at+86400) {
      const session=await stripe.checkout.sessions.create(JSON.parse(order.stripe_params),{idempotencyKey:`moonwell-order-${order.id}`});
      order={...order,stripe_session_id:session.id};
      await env.DB.prepare('UPDATE orders SET stripe_session_id=COALESCE(stripe_session_id,?),updated_at=? WHERE id=?').bind(session.id,now,order.id).run();
    } else throw new HttpError(503,'promotion_checkout_requires_review');
  }
  let session=await stripe.checkout.sessions.retrieve(order.stripe_session_id);
  if (session.status==='open') {
    try {session=await stripe.checkout.sessions.expire(session.id);}
    catch {session=await stripe.checkout.sessions.retrieve(session.id);}
  }
  if (session.status==='open') throw new HttpError(503,'promotion_closure_pending');
  if (session.status==='expired') await env.DB.prepare("UPDATE orders SET state='expired',updated_at=? WHERE id=? AND state NOT IN ('paid','refunded')").bind(now,order.id).run();
  await env.DB.prepare('UPDATE orders SET promotion_checkout_closed=1 WHERE id=?').bind(order.id).run();
}
export async function closePromotion(id,env,stripe,now) {
  const p=await env.DB.prepare('SELECT id,state FROM live_promotions WHERE id=?').bind(id).first();
  if (!p) throw new HttpError(404,'promotion_not_found');
  if (p.state==='closed') return {closed:true,pending:0};
  await env.DB.prepare("UPDATE live_promotions SET state='closing',ends_at=MIN(ends_at,?) WHERE id=?").bind(now,id).run();
  const orders=await rows(env.DB.prepare("SELECT id,stripe_session_id,stripe_params,created_at FROM orders WHERE promotion_id=? AND state IN ('creating','processing') AND promotion_checkout_closed=0 ORDER BY created_at LIMIT 10").bind(id));
  let pending=0;
  for (const order of orders) {
    try {await expireSession(order,env,stripe,now);}
    catch {pending++;}
  }
  // A session that became complete during closure must still be reconciled by the signed webhook.
  const remaining=await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE promotion_id=? AND state IN ('creating','processing') AND promotion_checkout_closed=0").bind(id).first();
  pending=Math.max(pending,Number(remaining.n));
  if (!pending) await env.DB.prepare("UPDATE live_promotions SET state='closed',closed_at=? WHERE id=?").bind(now,id).run();
  return {closed:pending===0,pending};
}
export async function expireDuePromotions(env,stripe,now) {
  if (env.COMMERCE_PORTAL_ENABLED!=='true') return;
  const due=await rows(env.DB.prepare("SELECT id FROM live_promotions WHERE state='closing' OR (state='active' AND ends_at<=?) LIMIT 5").bind(now));
  for (const p of due) await closePromotion(p.id,env,stripe,now);
}
export async function promotionAdmin(request,env,stripe,now) {
  if (request.headers.get('Origin')!==env.PUBLIC_ORIGIN) throw new HttpError(403,'origin_not_allowed');
  const input=await readJson(request);
  if (input.action==='close') {
    if (!/^[a-f0-9-]{36}$/.test(input.id||'')) throw new HttpError(400,'invalid_promotion');
    const result=await closePromotion(input.id,env,stripe,now);
    await env.DB.prepare('INSERT INTO admin_audit (id,action,promotion_id,created_at) VALUES (?,?,?,?)').bind(crypto.randomUUID(),'promotion.close',input.id,now).run();
    return json(result,result.closed?200:202);
  }
  if (input.action!=='start' || !LIVE_PERCENTAGES.includes(input.percent) || !Number.isInteger(input.minutes) || input.minutes<1 || input.minutes>240) throw new HttpError(400,'invalid_promotion');
  const name=typeof input.name==='string'?input.name.trim():'';
  if (!name || name.length>100 || /[\x00-\x1f<>]/.test(name)) throw new HttpError(400,'invalid_promotion');
  const map=couponMap(env);
  if (![1,2,3,4,5].every(n=>map?.[input.percent]?.[n]===`moonwell_live_${input.percent}_${n}_eur_v1`)) throw new HttpError(503,'live_offer_unavailable');
  const id=crypto.randomUUID();
  try { await env.DB.batch([
    env.DB.prepare("INSERT INTO live_promotions (id,name,code,percent,state,starts_at,ends_at,created_at) VALUES (?,?,?,?,'active',?,?,?)").bind(id,name,`LIVE${input.percent}`,input.percent,now,now+input.minutes*60,now),
    env.DB.prepare('INSERT INTO admin_audit (id,action,promotion_id,created_at) VALUES (?,?,?,?)').bind(crypto.randomUUID(),'promotion.start',id,now),
  ]); } catch (error) {
    if (await env.DB.prepare("SELECT id FROM live_promotions WHERE state IN ('active','closing') LIMIT 1").first()) throw new HttpError(409,'another_promotion_open');
    throw error;
  }
  return json({promotion:publicPromotion(await activePromotion(env,now))},201);
}
