// An embed notification identifies a booking. Only the server can confirm its payment.
export function bookingReference(data,eventTypeId){
  return data?.eventTypeId===eventTypeId&&/^[A-Za-z0-9_-]{16,80}$/.test(data?.uid||'')?data.uid:null;
}

export async function waitForPaidBooking(uid,{request=fetch,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),open,onWaiting=()=>{},attempts=102}={}){
  if(!/^[A-Za-z0-9_-]{16,80}$/.test(uid||''))return 'invalid';
  for(let attempt=0;attempt<attempts;attempt++){
    try{
      const response=await request('/api/session-gifts',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({uid})});
      const result=await response.json();
      if(response.ok&&response.status!==202&&result.state==='paid'){
        if(result.gifts?.length&&['first_purchase','already_unlocked'].includes(result.giftStatus)){
          open('/welcome-gifts/#'+new URLSearchParams({uid}));return 'paid';
        }
        return 'unavailable';
      }
      if(response.status===400||response.status===403||response.status===409)return 'unavailable';
    }catch{/* A temporary network failure never grants access. */}
    onWaiting();
    if(attempt+1<attempts)await wait(attempt<15?2000:10000);
  }
  return 'pending';
}
