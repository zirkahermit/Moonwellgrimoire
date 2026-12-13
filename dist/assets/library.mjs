import {showGifts} from './gift-links.mjs';
import {money} from './pricing.mjs';
const status=document.querySelector('#library-status'),list=document.querySelector('#my-orders'),more=document.querySelector('#library-more');
const welcomePanel=document.querySelector('#welcome-gift-panel'),welcomeList=document.querySelector('#welcome-gift-downloads');
let cursor=null;
function safeLink(value,label,kind){
  try{const u=new URL(value,location.origin);const local=u.origin===location.origin;
    if(u.protocol!=='https:'|| (kind==='invoice'?!['invoice.stripe.com','pay.stripe.com'].includes(u.hostname):!local||!/^\/api\/(download|gifts)\//.test(u.pathname)))return null;
    const a=document.createElement('a');a.href=u.href;a.textContent=label;a.className='button secondary small';
    if(!local){a.target='_blank';a.rel='noopener noreferrer';}return a;
  }catch{return null;}
}
async function load(reset=false){
  more.disabled=true;if(reset){list.replaceChildren();cursor=null;welcomePanel.hidden=true;welcomeList.replaceChildren();}status.textContent='Checking your books…';
  try{
    const r=await fetch('/api/my-library'+(cursor?'?cursor='+encodeURIComponent(cursor):''),{credentials:'same-origin',cache:'no-store'});
    if(!r.ok)throw new Error('unavailable');const d=await r.json();
    showGifts(welcomeList,d.welcomeGifts);welcomePanel.hidden=!welcomeList.children.length;
    for(const order of d.orders){
      const article=document.createElement('article');article.className='my-order';
      const heading=document.createElement('h2');heading.textContent='Order '+order.id.slice(0,8);
      const p=document.createElement('p');p.textContent=new Date(order.createdAt*1000).toLocaleDateString('en-GB')+' · '+money(order.total)+' · '+order.state;
      article.append(heading,p);
      if(order.state==='paid')for(const b of order.books){const a=safeLink(b.url,'Download '+b.title,'book');if(a)article.append(a);}
      if(order.invoiceUrl){const a=safeLink(order.invoiceUrl,'View invoice','invoice');if(a)article.append(a);}
      list.append(article);
    }
    cursor=d.nextCursor;more.hidden=!cursor;
    status.textContent=list.children.length||welcomeList.children.length?'Your available books and welcome gifts are shown below. Refresh to renew download links.':'Your books and first-purchase welcome gifts will appear here after payment. To recover a book order, use its private invoice link below.';
  }catch{status.textContent='Please check your connection and try again. Your payment is checked before download links appear.';}
  finally{more.disabled=false;}
}
more.addEventListener('click',()=>load());
document.querySelector('#library-refresh').addEventListener('click',()=>load(true));
document.querySelector('#restore-form').addEventListener('submit',async e=>{
  e.preventDefault();const button=document.querySelector('#restore-order');button.disabled=true;
  try{
    const u=new URL(document.querySelector('#private-link').value.trim());
    if(u.origin!==location.origin||u.pathname!=='/access/'||!u.hash)throw new Error('invalid');
    const r=await fetch('/api/order-access',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({token:u.hash.slice(1)})});
    if(!r.ok)throw new Error('unavailable');document.querySelector('#private-link').value='';await load(true);
  }catch{status.textContent='Check the private book-access link on your invoice. The order must be paid and available.';}
  finally{button.disabled=false;}
});
load(true);
