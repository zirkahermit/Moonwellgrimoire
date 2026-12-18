import {money} from './pricing.mjs';
const status=document.querySelector('#admin-status'),out=document.querySelector('#admin-output');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=n=>n?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Oslo'}).format(new Date(n*1000)):'Still open';
async function load(){
  status.textContent='Loading your shop…';
  try{
    const r=await fetch('/api/admin/dashboard?days='+document.querySelector('#report-days').value,{cache:'no-store',credentials:'same-origin'});
    if(!r.ok)throw new Error('unavailable');
    const d=await r.json();
    const queue=document.querySelector('#email-queue-status');if(queue)queue.textContent=(d.emailQueue||[]).map(x=>`${x.state}: ${x.count}${x.lastStatus?' (HTTP '+x.lastStatus+')':''}`).join(' · ')||'No delivery emails queued yet.';
    document.querySelector('#paid-revenue').textContent=money(d.paidCents);
    document.querySelector('#paid-orders').textContent=d.paidOrders;
    document.querySelector('#order-average').textContent=money(d.averageOrderCents);
    document.querySelector('#refunded-revenue').textContent=money(d.refundedCents);
    const open=d.promotions.find(p=>p.state!=='closed');
    document.querySelector('#promotion-start').disabled=Boolean(open);
    document.querySelector('#current-promotion').innerHTML=open?`<h3>${esc(open.name)}</h3><p><strong>${esc(open.code)} · ${open.percent}%</strong> · ${esc(open.state)}</p><p>Ends ${esc(date(open.ends_at))}</p><button class="button secondary" data-close-promotion="${esc(open.id)}">${open.state==='closing'?'Retry closing pending checkouts':'End offer and close unpaid checkouts'}</button>`:'<p>No live offer is active. Book bundle prices apply.</p>';
    document.querySelector('#promotion-history').innerHTML=d.promotions.length?d.promotions.map(p=>`<tr><td>${esc(p.name)}</td><td>${esc(p.code)}</td><td>${esc(date(p.starts_at))}</td><td>${esc(p.state)}</td><td>${p.paid_orders}</td><td>${money(p.paid_cents)}</td></tr>`).join(''):'<tr><td colspan="6">Your live sessions will appear here.</td></tr>';
    document.querySelector('#recent-orders').innerHTML=d.recent.length?d.recent.map(o=>`<tr><td>${esc(o.id.slice(0,8))}</td><td>${esc(date(o.createdAt))}</td><td>${esc(o.books.join(', '))}</td><td>${esc(o.state)}</td><td>${money(o.total)}</td><td>${esc(o.offerCode||'Bundle / retail')}</td></tr>`).join(''):'<tr><td colspan="6">No orders yet.</td></tr>';
    document.querySelector('#measurement-basis').textContent=d.measurement?.basis||'Optional statistics begin after a visitor allows measurement.';
    const activity=d.measurement?.rows||[];
    document.querySelector('#measurement-rows').innerHTML=activity.length?activity.map(x=>`<tr><td>${esc(x.event)}</td><td>${esc(x.page)}</td><td>${esc(x.source)}</td><td>${esc(x.device)}</td><td>${Number(x.total)}</td></tr>`).join(''):'<tr><td colspan="5">No voluntary activity recorded in this period.</td></tr>';
    out.hidden=false;status.textContent='Updated. Times are shown in Oslo time. Amounts include applicable tax; payment fees are not deducted.';
  }catch{status.textContent='Your private shop data could not be loaded. Refresh this page to sign in again or try shortly.';}
}
document.querySelector('#report-days').addEventListener('change',load);
document.querySelector('#admin-refresh').addEventListener('click',load);
document.querySelector('#live-form').addEventListener('submit',async e=>{
  e.preventDefault();const button=document.querySelector('#promotion-start');button.disabled=true;
  await change({action:'start',name:document.querySelector('#live-name').value,percent:Number(document.querySelector('#live-percent').value),minutes:Number(document.querySelector('#live-minutes').value)});
});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-close-promotion]');if(b){b.disabled=true;await change({action:'close',id:b.dataset.closePromotion});}});
async function change(data){
  try{
    const r=await fetch('/api/admin/promotions',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify(data)});
    const d=await r.json();if(!r.ok)throw new Error(d.error);
    await load();
    if(d.pending)status.textContent=`The offer no longer accepts new checkouts. ${d.pending} checkouts still need closure. Retry closing to confirm.`;
  }catch(e){await load();status.textContent=e.message==='another_promotion_open'?'Close the current promotion before starting another.':'The change was not confirmed. Refresh the dashboard to check its current state.';}
}
load();

const emailTest=document.querySelector('#email-test');
emailTest?.addEventListener('click',async()=>{
 emailTest.disabled=true;const status=document.querySelector('#email-test-status');
 status.textContent='Sending your delivery check…';
 try{const response=await fetch('/api/admin/email-test',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:crypto.randomUUID()})});const d=await response.json();status.textContent=response.ok&&d.sent?'MailerSend accepted the check. Confirm delivery in your inbox.':'The email was queued but acceptance is unconfirmed. Check the delivery queue and MailerSend.';}catch{status.textContent='The request could not be confirmed. Refresh the delivery queue before trying again.';}finally{emailTest.disabled=false;}
});
