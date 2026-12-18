import {priceSelection,money} from './pricing.mjs';
import {showGifts} from './gift-links.mjs';
const $=s=>document.querySelector(s);
let config={},code='',balance=null,requestId=null;
const errors={gift_cards_not_open:'Gift card purchases are being prepared. Please try again after launch.',gift_card_unavailable:'Check your private code and expiry. Contact Moonwell if you need help.',gift_credit_unavailable:'This credit is already held for another purchase or has been used. Check your balance again.',billing_details_required:'Complete your name, email and invoice address.',digital_delivery_consent_required:'Please accept the purchase and delivery terms.',gift_checkout_expired:'This payment window has expired. Check your balance and start again.',request_id_already_used:'Start a new purchase after checking the current one.'};
async function api(path,{method='POST',body}={}){const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw new Error(errors[d.error]||'Your request could not be confirmed. Check again or contact Moonwell before starting another payment.');return d;}
function safeRedirect(value){const u=new URL(value,location.origin);if(u.protocol!=='https:'||(u.origin!==location.origin&&u.hostname!=='checkout.stripe.com'))throw new Error('The payment destination could not be verified.');location.assign(u.href);}
async function start(){try{config=await api('/api/gift-card/config',{method:'GET'});if($('#gift-card-buy')&&!config.enabled)$('#gift-card-buy').querySelector('button').disabled=true;}catch{config.enabled=false;}}
start();
$('#gift-card-buy')?.addEventListener('submit',async e=>{
 e.preventDefault();const button=e.currentTarget.querySelector('button'),status=$('#gift-buy-status');button.disabled=true;
 try{const amount=Number($('#gift-amount').value);if(!Number.isFinite(amount)||amount<30||amount>1000||Math.round(amount*100)!==Number((amount*100).toFixed(6)))throw new Error('Choose an amount from €30 to €1,000, with at most two decimal places.');
 const body={amount:Math.round(amount*100),email:$('#gift-recipient').value,message:$('#gift-message').value,termsAccepted:$('#gift-terms').checked,termsVersion:config.termsVersion};const signature=JSON.stringify(body);if(signature!==requestId?.signature)requestId={id:crypto.randomUUID(),signature};status.textContent='Opening secure payment…';const d=await api('/api/gift-card/buy',{body:{...body,requestId:requestId.id}});safeRedirect(d.url);
 }catch(error){status.textContent=error.message;button.disabled=false;}
});
if($('#gift-code')){
 try{const fragment=location.hash.slice(1);if(fragment){code=decodeURIComponent(fragment);history.replaceState(null,'','/redeem/');sessionStorage.setItem('moonwell-gift-card',code);}else code=sessionStorage.getItem('moonwell-gift-card')||'';}catch{}
 $('#gift-code').value=code;
 $('#gift-balance-form').addEventListener('submit',async e=>{e.preventDefault();const status=$('#gift-balance-status');$('#gift-redeem-section').hidden=true;
 try{code=$('#gift-code').value.trim();balance=await api('/api/gift-card/balance',{body:{code}});sessionStorage.setItem('moonwell-gift-card',code);status.textContent=`Available credit: ${money(balance.available)}. Total remaining: ${money(balance.balance)}. Expires ${new Date(balance.expiresAt*1000).toLocaleString()}.`;$('#gift-redeem-section').hidden=balance.expired||balance.available<=0||!config.enabled;$('#gift-service').disabled=!config.sessionCredit;reflectTotal();}catch(error){status.textContent=error.message;}
 });
 function selection(){return {books:[...document.querySelectorAll('[name="gift-book"]:checked')].map(e=>e.value),service:$('#gift-service').value};}
 function reflectTotal(){const s=selection();const total=s.service?4900:s.books.length?priceSelection(s.books).total:0;let credit=Math.min(total,balance?.available||0);if(credit<total&&total-credit<50)credit=Math.max(0,total-50);$('#gift-redemption-total').textContent=`Purchase: ${money(total)} · Gift credit: ${money(credit)} · To pay: ${money(total-credit)}${total>credit&&total-credit===50?' (Stripe minimum payment; unused credit stays on your card)':''}`;}
 $('#gift-redeem-form').addEventListener('change',reflectTotal);
 $('#gift-redeem-form').addEventListener('submit',async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button'),status=$('#gift-redeem-status');button.disabled=true;
 try{const s=selection();if(s.service&&s.books.length)throw new Error('Choose books or one session for this purchase. You can use the remaining credit again.');if(!s.service&&!s.books.length)throw new Error('Choose at least one book or one session.');
 const body={code,...s,email:$('#gift-billing-email').value,name:$('#gift-billing-name').value,address:{line1:$('#gift-billing-line1').value,city:$('#gift-billing-city').value,postal_code:$('#gift-billing-postcode').value,state:$('#gift-billing-state').value,country:$('#gift-billing-country').value.toUpperCase()},digitalConsent:$('#gift-delivery-consent').checked,sessionTermsAccepted:$('#gift-delivery-consent').checked,termsVersion:config.bookTermsVersion};
 const signature=JSON.stringify(body);if(signature!==requestId?.signature)requestId={id:crypto.randomUUID(),signature};status.textContent='Checking your credit and preparing your purchase…';const d=await api('/api/gift-card/redeem',{body:{...body,requestId:requestId.id}});if(d.id)sessionStorage.setItem('moonwell-gift-purchase',d.id);if(d.url)safeRedirect(d.url);else throw new Error('Your purchase is being prepared. Keep this tab and check again shortly.');
 }catch(error){status.textContent=error.message;button.disabled=false;}
 });
}
if($('#gift-purchase-status')){
 const sid=new URLSearchParams(location.search).get('session_id');if(sid){sessionStorage.setItem('moonwell-gift-funding',sid);history.replaceState(null,'','/gift-card/order/');}
 let attempts=0;
 async function check(){try{const id=sessionStorage.getItem('moonwell-gift-funding');if(!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id||''))throw new Error('Open this page in the browser used for your gift-card purchase.');const d=await api('/api/gift-card/order?session_id='+encodeURIComponent(id),{method:'GET'});$('#gift-purchase-status').textContent=d.state==='paid'?(d.deliveryState==='sent'?'Your payment is confirmed. MailerSend has accepted the gift-card email for delivery.':'Your payment is confirmed and the gift-card email is being prepared.'):'Payment status: '+d.state;if(d.state==='processing'&&++attempts<15)setTimeout(check,2000);}catch(error){$('#gift-purchase-status').textContent=error.message;}}
 $('#gift-purchase-refresh').addEventListener('click',check);check();
}
if($('#gift-access-status')){
 let reference=location.hash.slice(1);if(reference){history.replaceState(null,'','/gift-card/access/');sessionStorage.setItem('moonwell-gift-purchase-access',reference);}else reference=sessionStorage.getItem('moonwell-gift-purchase-access')||sessionStorage.getItem('moonwell-gift-purchase')||'';
 let attempts=0;
 async function check(){try{
  let id=reference;if(reference.includes('.')){const restored=await api('/api/gift-card/access',{body:{token:reference}});id=restored.id;}
  const d=await api('/api/gift-card/purchase?id='+encodeURIComponent(id),{method:'GET'});$('#gift-access-status').textContent=d.state==='paid'?(d.service?'Your session is paid. Zirka will contact you to arrange your appointment.':'Your books are ready to download. Keep the private access email to restore this purchase on another device.'):'Purchase status: '+d.state;
  showGifts($('#gift-access-books'),d.books||[],'gift-credit');showGifts($('#gift-access-gifts'),d.gifts||[]);const docs=$('#gift-access-documents');docs.replaceChildren();for(const [label,url] of [['View your invoice',d.invoiceUrl],['Download invoice PDF',d.invoicePdfUrl]])if(url){const u=new URL(url);if(u.protocol==='https:'&&['invoice.stripe.com','pay.stripe.com'].includes(u.hostname)){const p=document.createElement('p'),a=document.createElement('a');a.href=u.href;a.textContent=label;a.className='text-link';p.append(a);docs.append(p);}}
  if(['pending','reserving'].includes(d.state)&&++attempts<15)setTimeout(check,2000);
 }catch(error){$('#gift-access-status').textContent=error.message;}}
 $('#gift-access-refresh').addEventListener('click',check);check();
}

const menu=document.querySelector('[data-action="menu"]');menu?.addEventListener('click',()=>{const open=document.querySelector('#main-nav').classList.toggle('open');menu.setAttribute('aria-expanded',String(open));});
