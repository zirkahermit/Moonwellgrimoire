const status=document.querySelector('#access-status');
const token=window.location.hash.slice(1);
history.replaceState(null,'','/access/');
async function restore(){
  if(!token){status.textContent='Open the private book-access link included on your Stripe invoice. For help, contact contact@zirkahermit.com.';return;}
  try{
    const response=await fetch('/api/order-access',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({token})});
    const data=await response.json();
    if(!response.ok){status.textContent='This book-access link is unavailable. Check the link on your Stripe invoice or contact contact@zirkahermit.com.';return;}
    const target=new URL(data.url,window.location.origin);
    if(target.origin!==window.location.origin||target.pathname!=='/order/')throw new Error('invalid_destination');
    window.location.replace(target.href);
  }catch{status.textContent='Please check your connection and reopen the private link on your invoice. Your payment is checked before access is restored.';}
}
restore();
