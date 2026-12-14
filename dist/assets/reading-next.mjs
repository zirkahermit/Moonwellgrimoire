let paths;
export async function showReadingStart(container,ids,isCurrent=()=>true){
  if(!container)return;
  try{
    paths=paths||await fetch('/reading-paths.json').then(r=>{if(!r.ok)throw new Error();return r.json();});
    const books=paths.filter(b=>ids.includes(b.id));if(!books.length||!isCurrent())return;
    container.replaceChildren();
    const wrap=document.createElement('div');wrap.className='container prose';
    const eyebrow=document.createElement('p');eyebrow.className='eyebrow';eyebrow.textContent='NOW OPEN YOUR BOOK';
    const h=document.createElement('h2');h.textContent='Give your first chapter a place in your practice.';wrap.append(eyebrow,h);
    for(const book of books.slice(0,3)){
      const title=document.createElement('h3');title.textContent=book.title;
      const step=document.createElement('p');step.textContent=book.firstStep;wrap.append(title,step);
    }
    const a=document.createElement('a');a.href='/practice-pages/';a.className='button secondary';a.textContent='Use the free pages to record your practice';wrap.append(a);
    const p=document.createElement('p');p.textContent='For English Notes, articles and opening announcements, ';
    const sub=document.createElement('a');sub.href='https://substack.com/@moonwellgrimoire';sub.target='_blank';sub.rel='noopener noreferrer';sub.className='text-link';sub.textContent='read and subscribe on Moonwell’s Substack';p.append(sub);wrap.append(p);
    const related=paths.find(b=>books.some(owned=>owned.related.includes(b.id))&&!ids.includes(b.id));
    if(related&&/^[a-z0-9-]+$/.test(related.slug)){
      const next=document.createElement('p');next.textContent='When you want to explore a connected subject, ';
      const link=document.createElement('a');link.className='text-link';link.href='/books/'+related.slug+'/';link.textContent='read a sample of '+related.title;next.append(link);wrap.append(next);
    }
    container.append(wrap);container.hidden=false;
  }catch{/* Purchased files and their access never depend on reading suggestions. */}
}
