/** How long someone waits before the next email to the same address: 1 minute, then 2, then 5. After four in an hour, until the hour is over. The server has its own limit, so this is only here to be clear and friendly. */
const WAITS=[60,120,300],MOST=4,DEVICE=10,HOUR=3600e3;
export const nameOf=e=>{let h=5381;for(const c of e.trim().toLowerCase())h=(h*33^c.codePointAt(0))>>>0;return h.toString(36)};
const recent=(list,now)=>(Array.isArray(list)?list:[]).filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&x[1]<=now&&now-x[1]<HOUR);
/** Seconds left. `list` holds [address code, time] of the emails asked for on this device. */
export function left(list,email,now=Date.now()){
  const all=recent(list,now),mine=all.filter(x=>x[0]===nameOf(email)),last=mine.at(-1);let until=0;
  if(last)until=mine.length>=MOST?mine.at(-MOST)[1]+HOUR:last[1]+WAITS[Math.min(mine.length,WAITS.length)-1]*1000;
  if(all.length>=DEVICE)until=Math.max(until,all.at(-DEVICE)[1]+HOUR);return Math.max(0,Math.ceil((until-now)/1000));
}
export const add=(list,email,now=Date.now())=>[...recent(list,now),[nameOf(email),now]];
export const clock=s=>s>=3600?'1 hour':`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
