export const MEASUREMENT_VERSION='moonwell-stats-v1';
export const MEASUREMENT_DAYS=180;
export const SOURCES=['direct','tiktok','instagram','facebook','youtube','substack','search','other'];
export const DEVICES=['mobile','tablet','desktop'];
export const EVENTS=['page_view','preview_open','add_to_bag','bundle_open','bundle_add','checkout_open','booking_open','subscribe_open','download_free'];
export const PAGES=['home','library','book','sessions','gifts','learning','about','practice','newsletter','live','contact','privacy','terms'];

export function savedChoice(raw,now=Date.now()){
  try{const c=JSON.parse(raw);return c?.version===MEASUREMENT_VERSION&&['allow','decline'].includes(c.choice)&&Number.isSafeInteger(c.at)&&c.at<=now&&now-c.at<MEASUREMENT_DAYS*86400000?c.choice:null;}catch{return null;}
}
export function sourceName(value){
  const v=String(value||'').trim().toLowerCase();
  if(['ig','instagram'].includes(v))return 'instagram';
  if(['fb','facebook'].includes(v))return 'facebook';
  if(['google','bing','search'].includes(v))return 'search';
  return SOURCES.includes(v)?v:'other';
}
