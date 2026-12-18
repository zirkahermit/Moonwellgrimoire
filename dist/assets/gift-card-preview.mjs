// Presentation only: this page never creates a payment or collects recipient data.
const amount=document.querySelector('#gift-amount');
const preview=document.querySelector('#gift-preview-amount');
if(amount&&preview){
  amount.addEventListener('input',()=>{
    const euros=amount.valueAsNumber;
    if(!Number.isFinite(euros)||euros<25){amount.setCustomValidity('Choose €25 or more.');return;}
    amount.setCustomValidity('');
    const value=new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(euros);
    preview.textContent=value;
    preview.style.fontSize=value.length>8?'clamp(1.35rem,4vw,2.6rem)':'';
  });
}
