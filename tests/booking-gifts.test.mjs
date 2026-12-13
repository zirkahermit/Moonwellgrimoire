import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bookingReference,waitForPaidBooking} from '../dist/assets/booking-gifts.mjs';

const UID='privateMoonwellBookingReference12',EVENT=8270854;
const paid=()=>Response.json({state:'paid',giftStatus:'first_purchase',gifts:[{id:'calendar'}]});

test('a calendar notification alone cannot open gifts, and only its private reference reaches Moonwell',async()=>{
  const data={uid:UID,eventTypeId:EVENT,status:'ACCEPTED',paymentRequired:false,email:'private@example.invalid',responses:{birth:'Private answer'}};
  const uid=bookingReference(data,EVENT),requests=[],opened=[];assert.equal(uid,UID);
  const outcome=await waitForPaidBooking(uid,{attempts:2,request:async(url,options)=>{requests.push({url,options});return Response.json({state:'checking',gifts:[]},{status:202});},wait:async()=>{},open:path=>opened.push(path)});
  assert.equal(outcome,'pending');assert.deepEqual(opened,[]);
  for(const r of requests){assert.equal(r.url,'/api/session-gifts');assert.deepEqual(JSON.parse(r.options.body),{uid:UID});assert.equal(r.options.credentials,'same-origin');}
  assert.equal(bookingReference({...data,eventTypeId:EVENT+1},EVENT),null);
  assert.equal(bookingReference({...data,uid:'email@example.invalid'},EVENT),null);
});

test('confirmed payment opens private gift recovery through a fragment after pending responses',async()=>{
  let calls=0;const opened=[];
  const outcome=await waitForPaidBooking(UID,{attempts:3,request:async()=>++calls===1?Response.json({state:'checking'},{status:202}):paid(),wait:async()=>{},open:path=>opened.push(path)});
  assert.equal(outcome,'paid');assert.equal(calls,2);
  const url=new URL(opened[0],'https://moonwellgrimoire.com');assert.equal(url.search,'');assert.equal(new URLSearchParams(url.hash.slice(1)).get('uid'),UID);
});

test('returning customers reopen their existing pack while refused or malformed responses never redirect',async()=>{
  const opened=[];
  assert.equal(await waitForPaidBooking(UID,{request:async()=>Response.json({state:'paid',giftStatus:'already_unlocked',gifts:[{id:'calendar'}]}),open:path=>opened.push(path)}),'paid');
  assert.equal(opened.length,1);
  for(const response of [Response.json({state:'paid',gifts:[{}]},{status:403}),Response.json({state:'paid',giftStatus:'unavailable',gifts:[]}),Response.json({state:'checking',giftStatus:'first_purchase',gifts:[{}]})]){
    const result=await waitForPaidBooking(UID,{attempts:1,request:async()=>response,open:()=>assert.fail('Unverified payment redirected')});assert.notEqual(result,'paid');
  }
});

test('the on-site booking route is private and forwards a selected service without arbitrary query data',()=>{
  const page=readFileSync('dist/book-session/index.html','utf8');assert.match(page,/noindex,nofollow/);assert.doesNotMatch(page,/application\/ld\+json|src="\/assets\/app.mjs"/);
  assert.ok(!readFileSync('dist/sitemap.xml','utf8').includes('/book-session/'));
  const config=JSON.parse(readFileSync('dist/assets/booking-config.json','utf8'));assert.equal(config.eventTypeId,EVENT);assert.equal(config.services.length,18);
  const sessions=readFileSync('dist/sessions/index.html','utf8');assert.match(sessions,/https:\/\/moonwellgrimoire.com\/book-session\/\?service=Tarot/);
});
