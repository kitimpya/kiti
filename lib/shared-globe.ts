import {rpc} from './server';
export type Shared={domain:string;music:string;count:number;visitors:{visitor:string;country:string}[]};
// A shared globe can have many viewers. One answer serves all of them for four seconds, so the database is asked once and not once per person.
const kept=new Map<string,{at:number;got:Promise<Shared|null>}>(),HOLD=4000;
/** Who is on a shared globe now. Null when the link is wrong or turned off. */
export function sharedGlobe(t:string):Promise<Shared|null>{if(!/^[0-9a-f]{32}$/.test(t))return Promise.resolve(null);
  const now=Date.now();let k=kept.get(t);if(!k||now-k.at>HOLD){for(const [i,x] of kept)if(now-x.at>HOLD)kept.delete(i);if(kept.size>500)kept.clear();const got=rpc<Shared|null>('shared_globe',{p_token:t});got.catch(()=>kept.delete(t));k={at:now,got};kept.set(t,k)}return k.got}
