const status = document.querySelector('#order-status');
const downloads = document.querySelector('#order-downloads');
const refresh = document.querySelector('#order-refresh');
let sessionId = new URLSearchParams(window.location.search).get('session_id');
let attempts = 0;
let timer;
try {
  if (sessionId) sessionStorage.setItem('moonwell-current-order', sessionId);
  else sessionId = sessionStorage.getItem('moonwell-current-order');
} catch {}
if (window.location.search) history.replaceState(null, '', '/order/');

async function checkOrder() {
  clearTimeout(timer);
  refresh.disabled = true;
  downloads.replaceChildren();
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(sessionId || '')) {
    status.textContent = 'Your order opens here after checkout. For help with a purchase, contact Moonwell Grimoire.';
    refresh.hidden = true;
    return;
  }
  try {
    const response = await fetch(`/api/orders?session_id=${encodeURIComponent(sessionId)}`, {cache: 'no-store', credentials: 'same-origin'});
    const order = await response.json();
    if (!response.ok) {
      status.textContent = [401, 404].includes(response.status)
        ? 'Open this page in the browser you used for checkout. For help with your order, contact Moonwell Grimoire.'
        : 'Your order is temporarily unavailable. Please check again in a moment.';
      return;
    }
    if (order.state === 'paid') {
      status.textContent = 'Your payment is confirmed. Download your English PDF books below. Each link is valid for 15 minutes; use “Refresh download links” to renew it.';
      refresh.textContent = 'Refresh download links';
      for (const book of order.books) {
        const url = new URL(book.url, window.location.origin);
        if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/download/')) continue;
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.className = 'button secondary'; link.href = url.href; link.textContent = `Download ${book.title}`;
        item.append(link); downloads.append(item);
      }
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
