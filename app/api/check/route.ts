import {check} from '../../../lib/check.mjs';import {rpc} from '../../../lib/server';
export const dynamic='force-dynamic';export const runtime='nodejs';
type Mine={id:string;key:string;domain:string};const last=new Map<string,number>();
const say=(o:object,status=200)=>Response.json(o,{status,headers:{'Cache-Control':'no-store'}});
/** Only the owner can ask, and only for the address saved with that website. */
export async function POST(req:Request){
  const auth=req.headers.get('authorization')||'';if(!/^Bearer [\w.-]{20,4000}$/.test(auth))return say({code:'signin'},401);
  let id='';try{const b=await req.json() as {site?:unknown};id=String(b.site||'')}catch{return say({code:'error'},400)}
  let site:Mine|undefined;try{site=(await rpc<Mine[]>('my_sites',{},auth)).find(s=>s.id===id)}catch{return say({code:'signin'},401)}
  if(!site)return say({code:'error'},404);
  const now=Date.now();if(now-(last.get(id)||0)<3000)return say({code:'wait'},429);if(last.size>5000)last.clear();last.set(id,now);
  try{return say(await check(site.domain,site.key))}catch{return say({code:'unreachable'})}
}
