import {BOOK_IDS, PRACTICAL_IDS, DEITY_IDS, normaliseSelection, priceSelection, singlePrice, money} from './pricing.mjs';

const STORAGE_KEY = 'moonwell-grimoire-book-bag-v1';
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let books = [], config = {}, selection = [], previewBook = null, previewPage = 0, previewMode = 'previews', toastTimer;
let appliedOffer=null;
let bundleCollection='practical';
try { selection = normaliseSelection(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')); } catch { selection = []; }

const ready = Promise.all([
  fetch('/catalog.json').then(r => { if (!r.ok) throw new Error('catalog'); return r.json(); }),
  fetch('/shop-config.json').then(r => { if (!r.ok) throw new Error('config'); return r.json(); })
]).then(async ([catalog, settings]) => {
  books=catalog; config={...settings,checkoutEnabled:false};
  try {
    const response=await fetch('/api/shop-config',{cache:'no-store',credentials:'same-origin'});
    if(response.ok)config={...config,...await response.json()};
  } catch {}
  document.querySelectorAll('[data-add],[data-preview],[data-filter],[data-action="bag"],[data-action="search"],[data-action="bundle"],[data-action="complete"]').forEach(button=>button.disabled=false);
  render(); renderSearch('');
});
ready.catch(() => { document.querySelectorAll('[data-add],[data-action="bundle"],[data-action="complete"]').forEach(b=>b.disabled=true); });

function save() {
  selection = normaliseSelection(selection);
  try { localStorage.setItem(STORAGE_KEY,JSON.stringify(selection)); } catch {}
  render();
}
function toast(message) {
  const node = document.querySelector('#toast');
  node.textContent = message; node.classList.add('visible');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>node.classList.remove('visible'),3200);
}
function openDialog(id) {
  document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
  const dialog=document.getElementById(id);
  if (dialog && !dialog.open) dialog.showModal();
}
function complete() {
  selection=normaliseSelection([...selection,...PRACTICAL_IDS]); save(); openDialog('bag-dialog');
}
function render() {
  const p=priceSelection(selection);
  if(appliedOffer&&(p.deityCount||!config.livePromotion||config.livePromotion.id!==appliedOffer.id||config.livePromotion.endsAt<=Date.now()/1000))appliedOffer=null;
  const offer=appliedOffer;
  const total=offer?Math.round(p.regular*(100-offer.percent)/100):p.total;
  document.querySelectorAll('[data-bag-count]').forEach(node=>{node.textContent=p.count;node.hidden=!p.count;});
  document.querySelectorAll('[data-action="bag"]').forEach(node=>node.setAttribute('aria-label',`Open book bag, ${p.count} ${p.count===1?'book':'books'}`));
  document.querySelectorAll('[data-add]').forEach(button=>{
    const added=selection.includes(button.dataset.add);
    if (!button.dataset.originalLabel) button.dataset.originalLabel=button.textContent;
    button.textContent=added?'In your bag':button.dataset.originalLabel;
    button.disabled=added;
  });
  const items=document.querySelector('#bag-items');
  const summary=document.querySelector('#bag-summary');
  if (!p.count) {
    items.innerHTML='<div class="empty-bag"><p class="eyebrow">A PLACE FOR YOUR NEXT SUBJECT</p><h3>Your bag is ready<br>for its first book.</h3><p>Explore the library or choose a three-book bundle.</p><button class="button secondary" data-action="browse">Explore the library</button></div>';
    summary.hidden=true; return;
  }
  summary.hidden=false;
  items.innerHTML=selection.map(id=>{
    const b=books.find(book=>book.id===id);if(!b)return '';
    return `<article class="bag-item"><a href="/books/${esc(b.slug)}/"><img src="/assets/${esc(b.cover)}" alt="${esc(b.title)} cover" width="65" height="92"></a><div><h3><a href="/books/${esc(b.slug)}/">${esc(b.title)}</a></h3><p>English PDF · ${b.pages} pages · ${money(singlePrice(id))}</p><button class="remove-item" data-remove="${esc(id)}" aria-label="Remove ${esc(b.title)}">Remove</button></div></article>`;
  }).join('');
  const upgrade=p.upgrade===null?'':`<div class="upgrade"><p>Complete the practical collection with the fifth guide for just <strong>${money(p.upgrade)}</strong> more.</p><button class="button small" data-action="complete">Add the fifth guide · ${money(p.upgrade)}</button></div>`;
  const savingsLines=offer?`<div class="summary-line savings"><span>${esc(offer.code)}</span><span>−${money(p.regular-total)}</span></div>`:
    `${p.practicalSaving?`<div class="summary-line savings"><span>Practical-guide bundle savings</span><span>−${money(p.practicalSaving)}</span></div>`:''}${p.deitySaving?`<div class="summary-line savings"><span>Returning to the Gods · ${p.deityBundles} ${p.deityBundles===1?'bundle':'bundles'} of three</span><span>−${money(p.deitySaving)}</span></div>`:''}`;
  const consent=config.checkoutEnabled?'<label class="digital-consent"><input id="digital-consent" type="checkbox"><span>I request immediate access to my PDF books and acknowledge that my withdrawal right ends when digital delivery begins. I accept the <a href="/terms/" target="_blank" rel="noopener">purchase terms</a> and have read the <a href="/privacy/" target="_blank" rel="noopener">privacy information</a>.</span></label>':'';
  const entry=p.deityCount?'<p class="bag-note">Returning to the Gods: any three volumes for €26.66. Savings are applied automatically. Live codes are available on orders containing only practical guides.</p>':offer?`<div class="live-active"><p>${esc(offer.code)} · ${offer.percent}% off individual prices</p><button data-action="remove-offer">Remove live code and use bundle pricing</button><p class="offer-countdown" data-offer-end="${offer.endsAt}"></p></div>`:'<div class="offer-entry"><label class="sr-only" for="live-code">Live session code</label><input id="live-code" autocomplete="off" maxlength="12" placeholder="Live session code"><button class="button secondary small" data-action="apply-offer">Apply</button></div>';
  const warning=offer&&p.total<total?`<p class="offer-warning">Your bundle is ${money(p.total)}, saving ${money(total-p.total)} more. Remove the live code to choose the bundle price.</p>`:'';
  summary.innerHTML=`${offer?'':upgrade}<div class="summary-line"><span>${p.count} ${p.count===1?'book':'books'} at individual prices</span><span>${money(p.regular)}</span></div>${savingsLines}${entry}${warning}<div class="summary-line total"><span>Total</span><span>${money(total)}</span></div><div class="bag-gifts"><strong>Your first purchase: welcome PDF pack · €0 extra</strong><p>Magical Calendar 2027 <del>€9.97</del> · €0<br>Seven Chakra Workbook <del>€7.97</del> · €0<br>13 grimoire sheets <del>€12.97</del> · €0</p><p class="value-note">Once per customer across Moonwell. Use the same payment email. Publisher-estimated standalone values.</p><a href="/gifts/" class="text-link">See what’s included</a></div>${consent}<button class="button" data-action="checkout" ${config.checkoutEnabled?'disabled':''}>${config.checkoutEnabled?'Continue to checkout':'Checkout temporarily unavailable'}</button><p class="bag-note">English PDF editions. Single payment. Download and keep your books. Your first Moonwell purchase unlocks three welcome PDFs. Prices include applicable tax. Your invoice and private book-access link are provided through Stripe after payment.</p>`;
}
function openBundle(collection='practical',suggested=[]) {
  bundleCollection=collection==='deities'?'deities':'practical';
  const eligible=bundleCollection==='deities'?DEITY_IDS:PRACTICAL_IDS;
  const current=(suggested.length?suggested:selection).filter(id=>eligible.includes(id)).slice(0,3);
  document.querySelector('#bundle-title').textContent=bundleCollection==='deities'?'Choose three Returning to the Gods volumes':'Choose three practical guides';
  document.querySelector('#bundle-instruction').innerHTML=bundleCollection==='deities'?'Any three of these ten English PDF volumes for <strong class="gold">€26.66</strong>. Save 20%. Change any selection to make the bundle your own.':'Any three practical guides for <strong class="gold">€47.97</strong>. Pick the subjects you want to explore.';
  document.querySelectorAll('[name="bundle-book"]').forEach(input=>{
    input.closest('[data-collection]').hidden=!eligible.includes(input.value);
    input.checked=current.includes(input.value);
  });
  updateBundle(); openDialog('bundle-dialog');
}
function updateBundle() {
  const chosen=[...document.querySelectorAll(`[data-collection="${bundleCollection}"] [name="bundle-book"]:checked`)];
  document.querySelector('#bundle-progress').textContent=`${chosen.length} of 3 books selected`;
  document.querySelector('#bundle-add').disabled=chosen.length!==3;
  document.querySelectorAll('[name="bundle-book"]').forEach(input=>input.disabled=input.closest('[data-collection]').hidden||(chosen.length===3&&!input.checked));
}
function renderSearch(query) {
  const q=query.trim().toLowerCase();
  const matches=books.filter(b=>[b.title,b.category,b.description,...b.inside].join(' ').toLowerCase().includes(q));
  document.querySelector('#search-results').innerHTML=matches.length?matches.map(b=>`<a class="search-result" href="/books/${esc(b.slug)}/"><img src="/assets/${esc(b.cover)}" alt="" width="45" height="64"><div><h3>${esc(b.title)}</h3><p>${esc(b.category)} · English PDF · ${money(singlePrice(b.id))}</p></div></a>`).join(''):'<p>No matching books yet. Try “Hecate”, “candles” or “rituals”.</p>';
}
function previewLength() { return previewMode==='contents' ? Math.max(1,Number(previewBook?.contentsCount)||1) : 3; }
function showPreview(id,page=0,mode='previews') {
  previewBook=books.find(b=>b.id===id); if(!previewBook)return;
  previewMode=mode==='contents'?'contents':'previews';
  previewPage=Math.min(previewLength()-1,Math.max(0,Number(page)||0));
  updatePreview(); openDialog('preview-dialog');
}
function updatePreview() {
  const contents=previewMode==='contents';
  document.querySelector('#preview-title').textContent=`${previewBook.title} · ${contents?'Complete contents':'Reading sample'}`;
  const image=document.querySelector('#preview-image');
  image.src=`/assets/${previewMode}/${previewBook.id}/${previewPage+1}.webp`;
  image.alt=`${contents?'Contents':'Interior reading'} page ${previewPage+1} from ${previewBook.title}`;
  document.querySelector('#preview-count').textContent=`${contents?'Contents':'Sample'} ${previewPage+1} of ${previewLength()}`;
  document.querySelector('#preview-prev').disabled=previewPage===0;
  document.querySelector('#preview-next').disabled=previewPage===previewLength()-1;
  document.querySelector('#preview-pdf').href=`/assets/${previewMode}/${previewBook.id}/${contents?'contents':'sample'}.pdf`;
}

document.addEventListener('click',async event=>{
  const close=event.target.closest('[data-close]');
  if(close){close.closest('dialog').close();return;}
  const menu=event.target.closest('[data-action="menu"]');
  if(menu){const open=document.querySelector('#main-nav').classList.toggle('open');menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?'Close navigation':'Open navigation');return;}
  if(event.target.closest('#main-nav a')){document.querySelector('#main-nav').classList.remove('open');document.querySelector('[data-action="menu"]').setAttribute('aria-expanded','false');}
  const trigger=event.target.closest('[data-action],[data-add],[data-remove],[data-preview],[data-filter]');
  if(!trigger)return;
  try{await ready;}catch{toast('Please refresh to load the library.');return;}
  if(trigger.dataset.add){selection.push(trigger.dataset.add);save();if(trigger.hasAttribute('data-open-bag'))openDialog('bag-dialog');else toast('Book added to your bag.');return;}
  if(trigger.dataset.remove){selection=selection.filter(id=>id!==trigger.dataset.remove);save();return;}
  if(trigger.dataset.preview){showPreview(trigger.dataset.preview,trigger.dataset.page,trigger.dataset.previewType);return;}
  if(trigger.dataset.filter){
    document.querySelectorAll('[data-filter]').forEach(button=>button.setAttribute('aria-pressed',String(button===trigger)));
    document.querySelectorAll('[data-book-card]').forEach(card=>card.hidden=trigger.dataset.filter!=='all'&&card.dataset.collection!==trigger.dataset.filter);
    return;
  }
  switch(trigger.dataset.action){
    case 'bag':await refreshOffer();render();openDialog('bag-dialog');break;
    case 'apply-offer':{
      if(priceSelection(selection).deityCount){toast('Live codes apply to orders containing only practical guides.');break;}
      const code=document.querySelector('#live-code').value.trim().toUpperCase();
      await refreshOffer();const p=config.livePromotion;
      if(!p||p.code!==code||p.endsAt<=Date.now()/1000){toast('This live code is unavailable. Check the code and the broadcast time.');break;}
      appliedOffer={...p};render();break;
    }
    case 'remove-offer':appliedOffer=null;render();break;
    case 'search':openDialog('search-dialog');document.querySelector('#book-search').focus();break;
    case 'bundle':openBundle(trigger.dataset.collection,trigger.dataset.suggested?.split(',')||[]);break;
    case 'complete':complete();break;
    case 'browse':document.querySelector('#bag-dialog').close();window.location.assign('/library/');break;
    case 'checkout':{
      if(!config.checkoutEnabled){openDialog('checkout-dialog');break;}
      if(trigger.disabled)break;
      if(!document.querySelector('#digital-consent')?.checked){toast('Please confirm immediate digital delivery before continuing.');break;}
      trigger.disabled=true;
      trigger.textContent='Opening secure checkout…';
      const key='moonwell-checkout-'+BOOK_IDS.filter(id=>selection.includes(id)).join('+')+'-'+(appliedOffer?.id||'bundle');
      let requestId;
      try {requestId=sessionStorage.getItem(key);if(!requestId){requestId=crypto.randomUUID();sessionStorage.setItem(key,requestId);}}
      catch {toast('Please allow browser storage to continue to checkout.');render();break;}
      try {
        const response=await fetch('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({books:selection,requestId,digitalConsent:true,termsVersion:config.termsVersion,...(appliedOffer?{offerCode:appliedOffer.code,promotionId:appliedOffer.id}:{})})});
        const data=await response.json();
        if(!response.ok){
          if(['checkout_expired','offer_unavailable','request_id_already_used'].includes(data.error))sessionStorage.removeItem(key);
          if(data.error==='offer_unavailable'){appliedOffer=null;await refreshOffer();toast('The live offer has ended. Your books are saved at the available bundle price.');render();break;}
          throw new Error('checkout');
        }
        const target=new URL(data.url);
        if(target.protocol!=='https:'||!(target.hostname==='checkout.stripe.com'||(target.origin===window.location.origin&&target.pathname==='/order/')))throw new Error('checkout');
        window.location.assign(target.href);
      }catch{toast('Checkout is temporarily unavailable. Your books are saved; please try again.');render();}
      break;
    }
  }
});
document.addEventListener('change',event=>{
  if(event.target.id==='digital-consent'){
    const button=document.querySelector('[data-action="checkout"]');
    if(button)button.disabled=!event.target.checked;
  }
});
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{
  if(event.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
}));
document.querySelectorAll('[name="bundle-book"]').forEach(input=>input.addEventListener('change',updateBundle));
document.querySelector('#bundle-add').addEventListener('click',()=>{
  const chosen=[...document.querySelectorAll(`[data-collection="${bundleCollection}"] [name="bundle-book"]:checked`)].map(input=>input.value);
  if(chosen.length!==3)return;
  selection=normaliseSelection([...selection,...chosen]);save();openDialog('bag-dialog');
});
document.querySelector('#book-search').addEventListener('input',event=>renderSearch(event.target.value));
document.querySelector('#preview-prev').addEventListener('click',()=>{if(previewPage>0){previewPage--;updatePreview();}});
document.querySelector('#preview-next').addEventListener('click',()=>{if(previewPage<previewLength()-1){previewPage++;updatePreview();}});
document.querySelector('#preview-dialog').addEventListener('keydown',event=>{
  if(event.key==='ArrowLeft'&&previewPage>0){previewPage--;updatePreview();}
  if(event.key==='ArrowRight'&&previewPage<previewLength()-1){previewPage++;updatePreview();}
});

async function refreshOffer(){
  try{const r=await fetch('/api/shop-config',{cache:'no-store',credentials:'same-origin'});if(r.ok)config={...config,...await r.json()};}catch{}
}
setInterval(()=>{
  const node=document.querySelector('[data-offer-end]');if(!node)return;
  const remaining=Number(node.dataset.offerEnd)-Math.floor(Date.now()/1000);
  if(remaining<=0){appliedOffer=null;render();toast('The live offer has ended. Available bundle pricing is restored.');return;}
  node.textContent=`Offer ends in ${Math.floor(remaining/60)}m ${String(remaining%60).padStart(2,'0')}s.`;
},1000);
