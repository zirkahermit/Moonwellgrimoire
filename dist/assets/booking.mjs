import {bookingReference,waitForPaidBooking} from './booking-gifts.mjs';

const status=document.querySelector('#booking-status'),check=document.querySelector('#booking-gift-check');
let currentUid='',busy=false;
async function checkPayment(){
  if(busy||!currentUid)return;
  busy=true;check.disabled=true;
  const outcome=await waitForPaidBooking(currentUid,{
    open:path=>location.assign(path),
    onWaiting:()=>{status.textContent='Complete your payment in the calendar. Your welcome gifts will open when Moonwell receives the paid confirmation.';}
  });
  busy=false;check.disabled=false;
  if(outcome==='pending')status.textContent='Payment confirmation is taking longer than usual. Keep your booking confirmation and check again to open your welcome gifts.';
  if(outcome==='unavailable')status.textContent='Your welcome downloads are unavailable for this booking. Contact Moonwell with your booking reference for help.';
}
check.addEventListener('click',checkPayment);

async function loadCalendar(){
  try{
    const response=await fetch('/assets/booking-config.json',{credentials:'same-origin'});
    if(!response.ok)throw new Error();
    const config=await response.json(),bookingUrl=new URL(config.bookingUrl);
    if(bookingUrl.origin!=='https://cal.com')throw new Error();
    const query=new URLSearchParams(location.search),selected=query.get(config.serviceField);
    const service=config.services.includes(selected)?selected:null;
    if(location.search)history.replaceState(null,'',location.pathname+(service?'?'+new URLSearchParams({[config.serviceField]:service}):''));
    if(service)bookingUrl.searchParams.set(config.serviceField,service);
    document.querySelector('#booking-external').href=bookingUrl.href;

    // Cal.com's official queued embed bootstrap. Forward only the chosen service.
    (function(C,A,L){let p=(a,ar)=>a.q.push(ar),d=C.document;C.Cal=C.Cal||function(){let cal=C.Cal,ar=arguments;if(!cal.loaded){cal.ns={};cal.q=cal.q||[];const script=d.createElement('script');script.src=A;script.onerror=()=>{status.textContent='Please use the Cal.com link below to open the calendar.';};d.head.appendChild(script);cal.loaded=true;}if(ar[0]===L){const api=function(){p(api,arguments);},namespace=ar[1];api.q=api.q||[];if(typeof namespace==='string'){cal.ns[namespace]=cal.ns[namespace]||api;p(cal.ns[namespace],ar);p(cal,['initNamespace',namespace]);}else p(cal,ar);return;}p(cal,ar);};})(window,'https://app.cal.com/embed/embed.js','init');
    const namespace='moonwell-private-session';
    window.Cal('init',namespace,{origin:'https://app.cal.com'});
    window.Cal.config=window.Cal.config||{};window.Cal.config.forwardQueryParams=false;
    const cal=window.Cal.ns[namespace];
    cal('on',{action:'linkReady',callback:()=>{if(!currentUid)status.textContent='Choose a time below. Your calendar displays times in your selected time zone.';}});
    cal('on',{action:'linkFailed',callback:()=>{status.textContent='Please use the Cal.com link below to open the calendar.';}});
    cal('on',{action:'bookingSuccessfulV2',callback:event=>{
      const uid=bookingReference(event.detail?.data,config.eventTypeId);
      if(!uid||busy)return;
      currentUid=uid;check.hidden=false;
      checkPayment();
    }});
    const embedConfig={layout:'month_view',useSlotsViewOnSmallScreen:'true',theme:'dark'};
    if(service)embedConfig[config.serviceField]=service;
    cal('inline',{elementOrSelector:'#moonwell-cal-inline',config:embedConfig,calLink:bookingUrl.pathname.slice(1)});
    cal('ui',{hideEventTypeDetails:false,layout:'month_view',theme:'dark'});
  }catch{status.textContent='Please use the Cal.com link below to open the calendar.';}
}
loadCalendar();
const menu=document.querySelector('[data-action="menu"]');menu?.addEventListener('click',()=>{const open=document.querySelector('#main-nav').classList.toggle('open');menu.setAttribute('aria-expanded',String(open));});
