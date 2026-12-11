const button=document.querySelector('#practice-print');
if(button){button.disabled=false;button.addEventListener('click',()=>window.print());}
