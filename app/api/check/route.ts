import {check} from '../../../lib/check.mjs';import {rpc} from '../../../lib/server';import {decide} from '../../../lib/verified.mjs';
export const dynamic='force-dynamic';export const runtime='nodejs';
type Mine={id:string;key:string;domain:string;live:number;today:number;line_seen:boolean;line_gone_at:string|null;check_state:string|null};const last=new Map<string,number>();
const say=(o:object,status=200)=>Response.json(o,{status,headers:{'Cache-Control':'no-store'}});
/** Only the owner can ask, and only for the address saved with that website. */
export async function POST(req:Request){
  const auth=req.headers.get('authorization')||'';if(!/^Bearer [\w.-]{20,4000}$/.test(auth))return say({code:'signin'},401);
  let id='';try{const b=await req.json() as {site?:unknown};id=String(b.site||'')}catch{return say({code:'error'},400)}
  let site:Mine|undefined;try{site=(await rpc<Mine[]>('my_sites',{},auth)).find(s=>s.id===id)}catch{return say({code:'signin'},401)}
  if(!site)return say({code:'error'},404);
  const now=Date.now();if(now-(last.get(id)||0)<3000)return say({code:'wait',state:site.check_state},429);if(last.size>5000)last.clear();last.set(id,now);
  let r:{code:string;to?:string;status?:number};try{r=await check(site.domain,site.key)}catch{r={code:'unreachable'}}
  const state=decide(r.code,site);if(state)await rpc('save_check',{p_site:id,p_code:r.code,p_state:state},auth).catch(e=>console.error('[check]',e instanceof Error?e.message:'failed'));
  return say({...r,state:state||site.check_state,removed:r.code==='missing'&&site.line_seen});
}
