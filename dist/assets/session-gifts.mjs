import {showGifts} from './gift-links.mjs';
const query=new URLSearchParams(location.search);
const fragment=new URLSearchParams(location.hash.slice(1));
let uid=query.get('uid')||fragment.get('uid')||'';
// Discard every forwarded personal field before any request; retain only the private UID.
if(location.search||location.hash||location.pathname!=='/welcome-gifts/')history.replaceState(null,'','/welcome-gifts/');
const valid=value=>/^[A-Za-z0-9_-]{16,80}$/.test(value||'');
try{if(valid(uid))sessionStorage.setItem('moonwell-session-gifts',uid);else uid=sessionStorage.getItem('moonwell-session-gifts')||'';}catch{}
const status=document.querySelector('#session-gift-status'),list=document.querySelector('#session-gift-downloads'),refresh=document.querySelector('#session-gift-refresh');
let timer,attempts=0;
function ready(gifts,first=false){
  showGifts(list,gifts);refresh.textContent='Refresh download links';
  status.textContent=(first?'Your first Moonwell payment is confirmed. Your welcome pack is unlocked. ':'Your welcome pack was already unlocked with your first Moonwell purchase. Download the same PDFs again here. ')+'Save the files for personal use. Links last 15 minutes; refresh to renew them.';
}
async function check(){
  clearTimeout(timer);refresh.disabled=true;list.replaceChildren();
  try{
    if(!valid(uid)){
      const r=await fetch('/api/my-gifts',{credentials:'same-origin',cache:'no-store'});const d=await r.json();
      if(r.ok&&d.gifts?.length){ready(d.gifts);return;}
      status.textContent='Your first paid Moonwell purchase unlocks one welcome pack. Return with the private Cal.com booking link below, or recover a book order with the private link on its invoice in My books & orders.';return;
    }
    const response=await fetch('/api/session-gifts',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({uid})});
    const d=await response.json();
    if(response.status===202){
      status.textContent=attempts<15?'Waiting for Cal.com to confirm your paid Moonwell booking. Your welcome gifts will appear when the confirmation arrives.':'Your payment confirmation is still arriving. Check again or contact Moonwell with your booking reference for help.';
      if(++attempts<15)timer=setTimeout(check,2000);return;
    }
    if(!response.ok){status.textContent='Your welcome gifts are temporarily unavailable. Check your private booking link or contact Moonwell with your booking reference.';return;}
    if(!d.gifts?.length){status.textContent='Your session payment is confirmed. Your welcome pack is associated with an earlier purchase. Contact Moonwell if you need help with access.';return;}
    ready(d.gifts,d.giftStatus==='first_purchase');
  }catch{status.textContent='Please check your connection and try again. Your payment is checked before downloads appear.';}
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
