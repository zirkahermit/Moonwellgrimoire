import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers/shop.mjs';
import {measurementSummary,expireMeasurement} from '../src/measurement.mjs';
import {MEASUREMENT_VERSION,savedChoice,sourceName} from '../dist/assets/measurement-rules.mjs';

const body={consent:MEASUREMENT_VERSION,event:'preview_open',page:'book',book:'hecate',source:'tiktok',device:'mobile'};

test('measurement records only bounded anonymous counters and cannot create an order or grant a download',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());
  for(let i=0;i<2;i++)assert.equal((await h.call('/api/measurement',{method:'POST',body})).status,204);
  const row=h.DB.sql.prepare('SELECT * FROM shop_measurement_daily').get();assert.equal(row.total,2);
  assert.deepEqual(Object.keys(row).sort(),['book','day','device','event','page','source','total']);
  assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM orders').get().n,0);assert.equal(h.createCalls.length,0);
  const report=await measurementSummary(h.env,0);assert.equal(report.rows[0].total,2);assert.match(report.basis,/not unique visitors/);
  assert.equal((await h.call('/api/admin/dashboard')).status,503);
});

test('unconsented, private, cross-origin or identifying measurement is rejected before storage',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());
  for(const change of [{consent:undefined},{page:'order'},{book:'buyer@example.invalid'},{source:'private campaign email'},{device:'fingerprint'},{uid:'privateBookingReference123'},{email:'private@example.invalid'},{event:'purchase'}]){
    assert.equal((await h.call('/api/measurement',{method:'POST',body:{...body,...change}})).status,400);
  }
  assert.equal((await h.call('/api/measurement',{method:'POST',origin:'https://other.invalid',body})).status,403);
  assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM shop_measurement_daily').get().n,0);
});

test('daily measurement cleanup preserves current counters and removes older aggregate counts',async t=>{
  const h=setup();t.after(()=>h.DB.sql.close());await h.call('/api/measurement',{method:'POST',body});
  const day=h.DB.sql.prepare('SELECT day FROM shop_measurement_daily').get().day;
  await expireMeasurement(h.env,day+89*86400);assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM shop_measurement_daily').get().n,1);
  await expireMeasurement(h.env,day+91*86400);assert.equal(h.DB.sql.prepare('SELECT COUNT(*) AS n FROM shop_measurement_daily').get().n,0);
});

test('statistics consent expires and arbitrary campaign information becomes a fixed broad category',()=>{
  const now=Date.now(),saved=choice=>JSON.stringify({version:MEASUREMENT_VERSION,choice,at:now});
  assert.equal(savedChoice(saved('allow'),now),'allow');assert.equal(savedChoice(saved('decline'),now),'decline');
  assert.equal(savedChoice(saved('allow'),now+181*86400000),null);assert.equal(savedChoice('{}',now),null);
  assert.equal(sourceName('buyer@example.invalid'),'other');assert.equal(sourceName('IG'),'instagram');
});

let instance=0;
async function browserFixture(t,{page='book',choice=null,signal=false}={}){
  const names=['document','navigator','localStorage','sessionStorage','location','fetch','innerWidth','addEventListener'],previous=new Map(names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]));
  t.after(()=>{for(const n of names){const p=previous.get(n);if(p)Object.defineProperty(globalThis,n,p);else delete globalThis[n];}});
  const sent=[],listeners={},values=new Map(),session=new Map(),banner={hidden:true,querySelector:()=>({focus(){}})};
  if(choice)values.set('moonwell-measurement-choice',JSON.stringify({version:MEASUREMENT_VERSION,choice,at:Date.now()}));
  const props={document:{body:{dataset:{measurePage:page,measureBook:page==='book'?'hecate':''}},referrer:'',querySelector:()=>banner,addEventListener:(type,fn)=>{listeners[type]=fn;}},navigator:{globalPrivacyControl:signal},localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},sessionStorage:{getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)},location:{hostname:'moonwellgrimoire.com',origin:'https://moonwellgrimoire.com',search:'?utm_source=tiktok&email=private%40example.invalid'},innerWidth:500,fetch:async(url,options)=>{sent.push({url,options});return new Response(null,{status:204});}};
  for(const [name,value] of Object.entries(props))Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
  Object.defineProperty(globalThis,'addEventListener',{value:(type,fn)=>{listeners[type]=fn;},configurable:true,writable:true});
  const module=await import('../dist/assets/measurement.mjs?test='+ ++instance);
  const click=choice=>listeners.click({target:{closest:selector=>selector==='[data-measure-choice]'?{dataset:{measureChoice:choice}}:null}});
  const storage=choice=>listeners.storage({key:'moonwell-measurement-choice',newValue:JSON.stringify({version:MEASUREMENT_VERSION,choice,at:Date.now()})});
  return {sent,banner,module,click,storage,values};
}

test('browser sends no statistics before consent, starts after opt-in and stops immediately after withdrawal',async t=>{
  const f=await browserFixture(t);assert.equal(f.sent.length,0);assert.equal(f.banner.hidden,false);
  f.click('allow');assert.equal(f.sent.length,1);const p=f.sent[0];assert.equal(p.options.credentials,'omit');
  assert.deepEqual(JSON.parse(p.options.body),{consent:MEASUREMENT_VERSION,event:'page_view',page:'book',book:'hecate',source:'tiktok',device:'mobile'});
  assert.doesNotMatch(p.options.body,/private|@|email|utm_source/);
  f.storage('decline');f.module.track('add_to_bag');assert.equal(f.sent.length,1);
  f.click('allow');assert.equal(f.sent.length,2);
  f.click('decline');f.module.track('add_to_bag');assert.equal(f.sent.length,2);
});

test('private pages never send a measurement even when the browser previously allowed statistics',async t=>{
  const f=await browserFixture(t,{page:'private',choice:'allow'});f.module.track('checkout_open');assert.equal(f.sent.length,0);
});

test('browser privacy signals keep optional measurement off',async t=>{
  const f=await browserFixture(t,{choice:'allow',signal:true});f.click('allow');f.module.track('preview_open');assert.equal(f.sent.length,0);
});
