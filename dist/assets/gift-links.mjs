export function showGifts(node,gifts,source='order'){
  node.replaceChildren();
  for(const gift of gifts||[]){
    try{
      const url=new URL(gift.url,location.origin);
      const prefix=source==='session'?'/api/session-gift/':source==='gift-credit'?'/api/gift-card/download/':'/api/gifts/';
      if(url.origin!==location.origin||url.protocol!=='https:'||!url.pathname.startsWith(prefix))continue;
      const item=document.createElement('li'),link=document.createElement('a');
      link.href=url.href;link.className='button secondary';link.textContent='Download '+gift.title;
      item.append(link);node.append(item);
    }catch{}
  }
}
