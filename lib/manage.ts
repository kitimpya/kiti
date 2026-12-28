import {call} from './client';import {num} from './words.mjs';
type S={id:string;domain:string};type Step=(t:string)=>void;
/** Deletes in small steps, so even a very busy website finishes. */
export async function clearData(s:S,from:string,to:string,payments:boolean,step:Step){let n=0;for(;;){const r=await call<{visits:number;payments:number;more:boolean}>('clear_data',{p_site:s.id,p_domain:s.domain,p_from:from,p_to:to,p_payments:payments});n+=r.visits;step(`${num(n)} visits deleted`);if(!r.more)return n}}
export async function deleteSites(list:S[],step:Step){for(const [i,s] of list.entries()){if(list.length>1)step(`${i+1} of ${list.length}: ${s.domain}`);await clearData(s,'2000-01-01T00:00:00Z','2100-01-01T00:00:00Z',true,list.length>1?()=>{}:step);await call('delete_sites',{p_ids:[s.id]})}}
export async function inParts<T>(ids:T[],fn:string,args:(p:T[])=>object){for(let i=0;i<ids.length;i+=500)await call(fn,args(ids.slice(i,i+500)))}
