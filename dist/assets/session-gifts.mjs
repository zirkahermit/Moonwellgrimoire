import {showGifts} from './gift-links.mjs';
// Retain only Cal's random booking UID; remove all forwarded attendee data immediately.
const query=new URLSearchParams(location.search);
let uid=query.get('uid')||'';
if(location.search||location.hash)history.replaceState(null,'','/session-gifts/');
const valid=value=>/^[A-Za-z0-9_-]{16,80}$/.test(value||'');
try{if(valid(uid))sessionStorage.setItem('moonwell-session-gifts',uid);else uid=sessionStorage.getItem('moonwell-session-gifts')||'';}catch{}
const status=document.querySelector('#session-gift-status'),list=document.querySelector('#session-gift-downloads'),refresh=document.querySelector('#session-gift-refresh');
let timer,attempts=0;
async function check(){
  clearTimeout(timer);refresh.disabled=true;list.replaceChildren();
  if(!valid(uid)){status.textContent='Your gifts open here after your paid Moonwell booking. To return, paste the private booking link from your Cal.com confirmation below.';refresh.disabled=false;return;}
  try{
    const response=await fetch('/api/session-gifts',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({uid})});
    const d=await response.json();
    if(response.status===202){status.textContent='Waiting for Cal.com to confirm your paid Moonwell booking. Your gifts will appear here when the confirmation arrives.';if(++attempts<15)timer=setTimeout(check,2000);return;}
    if(!response.ok){status.textContent='Your session gifts are temporarily unavailable. Check your private booking link or contact Moonwell with your booking reference.';return;}
    showGifts(list,d.gifts,'session');status.textContent='Your payment is confirmed. Download all three English PDF gifts below and save them for personal use. Links last 15 minutes; refresh to renew them.';refresh.textContent='Refresh download links';
  }catch{status.textContent='Please check your connection and try again. Your session payment is checked before downloads appear.';}
  finally{refresh.disabled=false;}
}
refresh.addEventListener('click',()=>{attempts=0;check();});
document.querySelector('#session-gift-restore').addEventListener('submit',event=>{
  event.preventDefault();const input=document.querySelector('#booking-link');
  try{
    const u=new URL(input.value.trim());
    if(u.protocol!=='https:'||!['cal.com','app.cal.com'].includes(u.hostname))throw new Error();
    const candidate=u.searchParams.get('uid')||u.pathname.match(/^\/booking\/([A-Za-z0-9_-]+)\/?$/)?.[1];
    if(!valid(candidate))throw new Error();uid=candidate;input.value='';try{sessionStorage.setItem('moonwell-session-gifts',uid);}catch{}attempts=0;check();
  }catch{status.textContent='Paste the private Cal.com booking link from your confirmation. It contains your individual booking reference.';}
});
check();

const menu=document.querySelector('[data-action="menu"]');menu?.addEventListener('click',()=>{const open=document.querySelector('#main-nav').classList.toggle('open');menu.setAttribute('aria-expanded',String(open));});
