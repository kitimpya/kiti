// Dates in the website's own time zone.
const DAY=86400000;
function parts(t,tz){const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).formatToParts(new Date(t)).map(x=>[x.type,Number(x.value)]));return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)}
/** The moment a local date begins, given as yyyy-mm-dd. */
export function startOf(day,tz){const want=Date.parse(day+'T00:00:00Z');let t=want;for(let i=0;i<3;i++)t+=want-parts(t,tz);return t}
export const dayOf=(t,tz)=>new Date(parts(t,tz)).toISOString().slice(0,10);
export const addDays=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
export const PERIODS=[['today','Today','T'],['24h','Last 24 hours','D'],['7d','Last 7 days','W'],['30d','Last 30 days','M'],['90d','Last 90 days','Q'],['12m','Last 12 months','Y'],['all','All time','A']];
const LENGTH={today:1,'7d':7,'30d':30,'90d':90,'12m':365};
/** Start, end and the start of the period to compare with, as ISO text. `back` counts whole periods into the past.
 *  A period that is still running ends now, and is compared with the same part of the one before. */
export function rangeOf(p,tz,created,now=Date.now()){
  const back=p.back||0,iso=(a,b,was)=>[a,Math.min(b,Math.max(a+60000,now+60000)),was].map(t=>new Date(t).toISOString());
  if(p.id==='24h'){const end=now-back*DAY;return iso(end-DAY,end,end-2*DAY)}
  if(p.id==='all'){const a=startOf(dayOf(Date.parse(created),tz),tz);return iso(a,now+60000,a-(now-a))}
  const today=dayOf(now,tz),n=p.id==='custom'?Math.round((Date.parse(p.to)-Date.parse(p.from))/DAY)+1:LENGTH[p.id]||7,first=addDays(p.id==='custom'?p.from:addDays(today,1-n),-back*n);
  return iso(startOf(first,tz),startOf(addDays(first,n),tz),startOf(addDays(first,-n),tz));
}
export function labelOf(p,tz,created){const [a,b]=rangeOf(p,tz,created),f=t=>new Date(t).toLocaleDateString('en-GB',{timeZone:tz,day:'numeric',month:'short'});if(p.back||p.id==='custom'){const x=f(a),y=f(Date.parse(b)-1000);return x===y?x:x+' to '+y}return PERIODS.find(q=>q[0]===p.id)?.[1]||''}
