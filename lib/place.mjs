// A second opinion on the county, from IPGeolocation.io. It is off until IPGEO_API_KEY is set in the hosting.
// The address goes to IPGeolocation.io and stays in this server's memory for a few hours, so the same visitor is asked about once. It is never saved or logged by Kiti.
import {addressOf,countyNamed,isAddress} from './county.mjs';
const KEEP=6*36e5,MOST=5000,kept=new Map();let day='',used=0,stop=0,why='';
const today=()=>new Date().toISOString().slice(0,10),limit=()=>Math.max(1,Math.floor(Number(process.env.IPGEO_DAILY_LIMIT))||950);
const pause=(until,reason)=>{stop=until;if(why!==reason)console.error('[place]',reason);why=reason};
/** For the admin page. Says nothing about the key. */
export function placeState(){const on=!!process.env.IPGEO_API_KEY;return {on,state:!on?'off':Date.now()<stop?why:used?'ok':'waiting',used:day===today()?used:0,limit:limit()}}
async function ask(ip,get){
  if(day!==today()){day=today();used=0;if(why==='limit')stop=0}
  if(used>=limit()){pause(Date.parse(today())+864e5,'limit');return null}used++;
  // The key is part of the address, so the address must never reach a log.
  const r=await get(`https://api.ipgeolocation.io/v3/ipgeo?apiKey=${encodeURIComponent(process.env.IPGEO_API_KEY.trim())}&ip=${encodeURIComponent(ip)}&fields=location.country_code2,location.state_prov,location.state_code,location.city`,{signal:AbortSignal.timeout(1500),cache:'no-store',redirect:'error'});
  if(r.status===401||r.status===403){pause(Date.now()+36e5,'key');return null}if(r.status===429){pause(Date.parse(today())+864e5,'limit');return null}if(!r.ok)return null;
  const l=(await r.json())?.location;if(!l||l.country_code2!=='KE')return null;const county=countyNamed(l.state_prov,l.state_code);if(!county)return null;
  const town=typeof l.city==='string'&&/^[\p{L}\p{M} .'’()-]{2,60}$/u.test(l.city)?l.city:'';return {region:county,city:town}}
/** The county and town for a visit from Kenya, or null to keep the first guess. Never throws, and never takes more than 1.5 seconds. */
export async function betterPlace(headers,country,get=fetch){
  if(!process.env.IPGEO_API_KEY||(country&&country!=='KE')||Date.now()<stop)return null;const ip=addressOf(headers);if(!isAddress(ip))return null;
  const now=Date.now(),old=kept.get(ip);if(old&&now-old.at<KEEP)return old.got;
  if(kept.size>=MOST)kept.delete(kept.keys().next().value);const got=ask(ip,get).catch(()=>null);kept.delete(ip);kept.set(ip,{at:now,got});
  // A failed question is asked again after a minute, not after six hours.
  void got.then(p=>{if(!p){const k=kept.get(ip);if(k?.got===got)k.at=now-KEEP+6e4}});return got}
export const forgetPlaces=()=>{kept.clear();day='';used=0;stop=0;why=''};
