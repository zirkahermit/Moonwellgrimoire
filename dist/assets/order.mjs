import {showReadingStart} from './reading-next.mjs';
import {showGifts} from './gift-links.mjs';
const status = document.querySelector('#order-status');
const downloads = document.querySelector('#order-downloads');
const refresh = document.querySelector('#order-refresh');
const giftMessage=document.querySelector('#order-gift-message');
const giftSection=document.querySelector('#order-gifts'),giftDownloads=document.querySelector('#order-gift-downloads');
const documents = document.querySelector('#order-documents');
let sessionId = new URLSearchParams(window.location.search).get('session_id');
let attempts = 0;
let timer;
let readingGeneration=0;
try {
  if (sessionId) sessionStorage.setItem('moonwell-current-order', sessionId);
  else sessionId = sessionStorage.getItem('moonwell-current-order');
} catch {}
if (window.location.search) history.replaceState(null, '', '/order/');

async function checkOrder() {
  const generation=++readingGeneration;
  clearTimeout(timer);
  refresh.disabled = true;
  downloads.replaceChildren();
  documents.replaceChildren();
  const next=document.querySelector('#order-reading');if(next)next.hidden=true;
  giftSection.hidden=true;giftDownloads.replaceChildren();giftMessage.hidden=true;giftMessage.replaceChildren();
  if (!/^(?:cs_(?:live|test)_[A-Za-z0-9]+|in_[A-Za-z0-9]+)$/.test(sessionId || '')) {
    status.textContent = 'Your order opens here after checkout. For help with a purchase, contact Moonwell Grimoire.';
    refresh.hidden = true;
    return;
  }
  try {
    const response = await fetch(`/api/orders?session_id=${encodeURIComponent(sessionId)}`, {cache: 'no-store', credentials: 'same-origin'});
    const order = await response.json();
    if (!response.ok) {
      status.textContent = [401, 404].includes(response.status)
        ? 'Use the private book-access link on your Stripe invoice to open this order on another device or restore access. For help, contact Moonwell Grimoire.'
        : 'Your order is temporarily unavailable. Please check again in a moment.';
      return;
    }
    if (order.state === 'paid') {
      showReadingStart(document.querySelector('#order-reading'),order.books.map(b=>b.id),()=>generation===readingGeneration);
      status.textContent = 'Your payment is confirmed. Download your English PDF books below. Each link is valid for 15 minutes; use “Refresh download links” to renew it.';
      refresh.textContent = 'Refresh download links';
      showGifts(giftDownloads,order.gifts);giftSection.hidden=!giftDownloads.children.length;
      if(order.giftStatus==='already_unlocked'){
        giftMessage.hidden=false;giftMessage.append('Your welcome pack is attached to your first Moonwell purchase. ');
        const link=document.createElement('a');link.href='/my-library/';link.className='text-link';link.textContent='Return to your welcome gifts';giftMessage.append(link);
      }else if(order.giftStatus==='pending_details'){giftMessage.hidden=false;giftMessage.textContent='Your books are ready. Contact Moonwell with your order reference if you need help with your welcome gifts.';}
      for (const book of order.books) {
        const url = new URL(book.url, window.location.origin);
        if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/download/')) continue;
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.className = 'button secondary'; link.href = url.href; link.textContent = `Download ${book.title}`;
        item.append(link); downloads.append(item);
      }
      for(const [label,value,external] of [['View your invoice',order.invoiceUrl,true],['Download invoice PDF',order.invoicePdfUrl,true],['Keep your private book-access link',order.accessUrl,false]]){
        if(!value)continue;
        const url=new URL(value,window.location.origin);
        if(url.protocol!=='https:'||(external?!['invoice.stripe.com','pay.stripe.com'].includes(url.hostname):url.origin!==window.location.origin||url.pathname!=='/access/'))continue;
        const link=document.createElement('a');link.className='text-link';link.href=url.href;link.textContent=label;
        if(external){link.target='_blank';link.rel='noopener noreferrer';}
        const paragraph=document.createElement('p');paragraph.append(link);documents.append(paragraph);
      }
      if(!order.invoiceUrl){const note=document.createElement('p');note.textContent='Stripe is preparing your invoice. Refresh this page in a moment; your invoice also contains a private link for returning to your books.';documents.append(note);}
      try {
        const key = 'moonwell-grimoire-book-bag-v1';
        const purchased = new Set(order.books.map(b => b.id));
        const bag = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(bag)) localStorage.setItem(key, JSON.stringify(bag.filter(id => !purchased.has(id))));
      } catch {}
    } else if (order.state === 'refunded') status.textContent = 'This order has been refunded. For questions about your purchase, contact Moonwell Grimoire.';
    else if (order.state === 'expired') status.textContent = 'This checkout has expired. Return to the library to choose your books and open a new checkout.';
    else if (order.state === 'failed') status.textContent = 'Stripe has not confirmed this payment. Please check your payment method or contact Moonwell Grimoire for help.';
    else {
      status.textContent = 'Your payment is being checked. Your books will appear here when Stripe confirms it.';
      if (++attempts < 15) timer = setTimeout(checkOrder, 2000);
    }
  } catch { status.textContent = 'Please check your connection and try again. Your order will be checked before download links appear.'; }
  finally { refresh.disabled = false; }
}
refresh.addEventListener('click', () => { attempts = 0; checkOrder(); });
checkOrder();
