// Presentation only: this page never creates a payment or collects recipient data.
const amount=document.querySelector('#gift-amount');
const preview=document.querySelector('#gift-preview-amount');
if(amount&&preview){
  amount.addEventListener('input',()=>{
    const euros=amount.valueAsNumber;
    if(!Number.isFinite(euros)||euros<30){amount.setCustomValidity('Choose €30 or more.');return;}
    amount.setCustomValidity('');
    const value=new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(euros);
    preview.textContent=value;
    preview.style.fontSize=value.length>8?'clamp(1.35rem,4vw,2.6rem)':'';
  });
}

const giftAmountInput=document.querySelector('#gift-amount');
const giftAmountButtons=[...document.querySelectorAll('[data-gift-amount], [data-gift-custom]')];
function reflectGiftAmount(selected){for(const option of giftAmountButtons)option.setAttribute('aria-pressed',String(option===selected));}
for(const option of giftAmountButtons)option.addEventListener('click',()=>{if(option.hasAttribute('data-gift-amount')){giftAmountInput.value=option.dataset.giftAmount;giftAmountInput.dispatchEvent(new Event('input',{bubbles:true}));reflectGiftAmount(option);}else{reflectGiftAmount(option);giftAmountInput.focus();giftAmountInput.select();}});
if(giftAmountInput)giftAmountInput.addEventListener('input',()=>{const match=giftAmountButtons.find(option=>option.dataset.giftAmount===giftAmountInput.value);reflectGiftAmount(match||giftAmountButtons.find(option=>option.hasAttribute('data-gift-custom')));});
