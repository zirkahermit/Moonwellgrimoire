import {measurementSummary} from './measurement.mjs';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import {HttpError,json} from './commerce.mjs';
import {rows} from './promotions.mjs';

export async function requireAdmin(request,env,now,verify) {
  const issuer=env.ADMIN_ACCESS_ISSUER;
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer||'') || !/^[a-f0-9]{64}$/.test(env.ADMIN_ACCESS_AUD||'') || !env.ADMIN_OWNER_EMAIL) throw new HttpError(503,'admin_not_configured');
  const token=request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || token.length>16384) throw new HttpError(401,'admin_sign_in_required');
  try {
    const keys=verify || createRemoteJWKSet(new URL(issuer+'/cdn-cgi/access/certs'),{timeoutDuration:5000});
    const {payload}=await jwtVerify(token,keys,{issuer,audience:env.ADMIN_ACCESS_AUD,algorithms:['RS256'],requiredClaims:['exp','iat','sub','email'],currentDate:new Date(now*1000),maxTokenAge:'8h',clockTolerance:5});
    if (typeof payload.email!=='string' || payload.email.toLowerCase()!==env.ADMIN_OWNER_EMAIL.toLowerCase()) throw new Error('wrong_owner');
    return payload.sub;
  } catch {throw new HttpError(403,'admin_access_denied');}
}

export async function dashboard(request,env,now) {
  const days=Number(new URL(request.url).searchParams.get('days')||30);
  if (![7,30,90,365].includes(days)) throw new HttpError(400,'invalid_date_range');
  const since=now-days*86400;
  const totals=await rows(env.DB.prepare('SELECT state,COUNT(*) AS orders,COALESCE(SUM(expected_cents),0) AS cents,COALESCE(SUM(refunded_cents),0) AS refunds FROM orders WHERE created_at>=? GROUP BY state').bind(since));
  const recent=await rows(env.DB.prepare('SELECT id,book_ids,expected_cents,state,created_at,promotion_id,offer_code FROM orders ORDER BY created_at DESC LIMIT 100'));
  const promotions=await rows(env.DB.prepare(`SELECT p.id,p.name,p.code,p.percent,p.state,p.starts_at,p.ends_at,p.closed_at,
    COUNT(CASE WHEN o.state='paid' THEN 1 END) AS paid_orders,
    COALESCE(SUM(CASE WHEN o.state='paid' THEN o.expected_cents-o.refunded_cents ELSE 0 END),0) AS paid_cents,
    COUNT(CASE WHEN o.state='refunded' THEN 1 END) AS refunded_orders
    FROM live_promotions p LEFT JOIN orders o ON o.promotion_id=p.id GROUP BY p.id ORDER BY p.created_at DESC LIMIT 50`));
  const emailQueue=await rows(env.DB.prepare('SELECT state,COUNT(*) AS count,MAX(last_status) AS lastStatus FROM transactional_email GROUP BY state'));
  const paid=totals.find(x=>x.state==='paid')||{orders:0,cents:0};
  const refunded=totals.find(x=>x.state==='refunded')||{orders:0,cents:0};
  const net=paid.cents-(paid.refunds||0);
  return json({days,emailQueue,measurement:await measurementSummary(env,since),currency:'eur',paidOrders:paid.orders,paidCents:net,refundedOrders:refunded.orders,refundedCents:totals.reduce((n,x)=>n+x.refunds,0),averageOrderCents:paid.orders?Math.round(net/paid.orders):0,
    recent:recent.map(o=>({id:o.id,books:JSON.parse(o.book_ids),total:o.expected_cents,state:o.state,createdAt:o.created_at,promotionId:o.promotion_id,offerCode:o.offer_code})),promotions});
}
