import {MEASUREMENT_VERSION,savedChoice,sourceName,EVENTS,PAGES} from './measurement-rules.mjs';

const KEY='moonwell-measurement-choice',SOURCE_KEY='moonwell-measurement-source';
const page=document.body.dataset.measurePage,book=document.body.dataset.measureBook||'';
const publicPage=PAGES.includes(page);
const banner=document.querySelector('#measurement-banner');
let choice=null,sent=0;
try{choice=savedChoice(localStorage.getItem(KEY));}catch{}
const browserDeclines=navigator.globalPrivacyControl===true||navigator.doNotTrack==='1';
if(browserDeclines)choice='decline';

function source(){
  try{
    const stored=sessionStorage.getItem(SOURCE_KEY);if(stored)return sourceName(stored);
    const param=new URLSearchParams(location.search).get('utm_source');
    let value=param?sourceName(param):'direct';
    if(!param&&document.referrer){
      const host=new URL(document.referrer).hostname;
      if(host!==location.hostname){value=/(^|\.)tiktok\.com$/.test(host)?'tiktok':/(^|\.)instagram\.com$/.test(host)?'instagram':/(^|\.)facebook\.com$/.test(host)?'facebook':/(^|\.)youtube\.com$/.test(host)?'youtube':/(^|\.)substack\.com$/.test(host)?'substack':/(^|\.)(google\.[a-z.]+|bing\.com)$/.test(host)?'search':'other';}
    }
    sessionStorage.setItem(SOURCE_KEY,value);return value;
  }catch{return 'direct';}
}

export function track(event,selectedBook=book){
  if(choice!=='allow'||!publicPage||!EVENTS.includes(event)||sent>=60)return;
  const body={consent:MEASUREMENT_VERSION,event,page,book:selectedBook||'',source:source(),device:innerWidth<651?'mobile':innerWidth<1001?'tablet':'desktop'};
  sent++;
  // No cookie, customer ID, private URL, query string or booking answer is sent.
  fetch('/api/measurement',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',cache:'no-store',keepalive:true,body:JSON.stringify(body)}).catch(()=>{});
}
function updateChoice(next){
  choice=browserDeclines?'decline':next;
  try{localStorage.setItem(KEY,JSON.stringify({version:MEASUREMENT_VERSION,choice,at:Date.now()}));if(choice==='decline')sessionStorage.removeItem(SOURCE_KEY);}catch{}
  if(banner)banner.hidden=true;
  if(choice==='allow')track('page_view');
}
globalThis.addEventListener?.('storage',event=>{
  if(event.key!==KEY)return;
  choice=browserDeclines?'decline':savedChoice(event.newValue);
  if(choice!=='allow'){try{sessionStorage.removeItem(SOURCE_KEY);}catch{}}
  if(banner)banner.hidden=Boolean(choice)||!publicPage;
});
document.addEventListener('click',event=>{
  const settings=event.target.closest('[data-measure-settings]');
  if(settings&&banner){banner.hidden=false;banner.querySelector('button')?.focus();return;}
  const button=event.target.closest('[data-measure-choice]');if(button){updateChoice(button.dataset.measureChoice);return;}
  const tracked=event.target.closest('[data-track]');if(tracked)track(tracked.dataset.track);
  const booking=event.target.closest('a[href]');if(booking){try{const u=new URL(booking.href);if(u.origin===location.origin&&u.pathname==='/book-session/')track('booking_open');}catch{}}
});
if(banner&&!choice&&publicPage)banner.hidden=false;
if(choice==='allow'&&publicPage)track('page_view');
