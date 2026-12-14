import {HttpError,assertOrigin,readBody} from './commerce.mjs';
import {BOOK_IDS} from '../dist/assets/pricing.mjs';
import {MEASUREMENT_VERSION,EVENTS,PAGES,SOURCES,DEVICES} from '../dist/assets/measurement-rules.mjs';

export async function recordMeasurement(request,env,now){
  assertOrigin(request,env);
  if(!request.headers.get('Content-Type')?.startsWith('application/json'))throw new HttpError(415,'json_required');
  let input;try{input=JSON.parse(await readBody(request,1024));}catch(error){if(error instanceof HttpError)throw error;throw new HttpError(400,'invalid_measurement');}
  const keys=['consent','event','page','book','source','device'];
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!keys.includes(k))||input.consent!==MEASUREMENT_VERSION||!EVENTS.includes(input.event)||!PAGES.includes(input.page)||!SOURCES.includes(input.source)||!DEVICES.includes(input.device)||typeof input.book!=='string'||(input.book!==''&&!BOOK_IDS.includes(input.book)))throw new HttpError(400,'invalid_measurement');
  if(!env.DB)throw new HttpError(503,'measurement_unavailable');
  const day=Math.floor(now/86400)*86400;
  await env.DB.prepare(`INSERT INTO shop_measurement_daily(day,event,page,book,source,device,total) VALUES(?,?,?,?,?,?,1)
    ON CONFLICT(day,event,page,book,source,device) DO UPDATE SET total=MIN(shop_measurement_daily.total+1,1000000)`)
    .bind(day,input.event,input.page,input.book,input.source,input.device).run();
  return new Response(null,{status:204,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex,nofollow'}});
}

export async function measurementSummary(env,since){
  const r=await env.DB.prepare('SELECT event,page,source,device,SUM(total) AS total FROM shop_measurement_daily WHERE day>=? GROUP BY event,page,source,device ORDER BY total DESC LIMIT 500').bind(Math.floor(since/86400)*86400).all();
  return {rows:r.results||[],basis:'Voluntary anonymous event counts. Actions can repeat; these are not unique visitors. Payment totals above include all verified book orders.'};
}
export async function expireMeasurement(env,now){
  if(env.DB)await env.DB.prepare('DELETE FROM shop_measurement_daily WHERE day<?').bind(Math.floor(now/86400)*86400-90*86400).run();
}
