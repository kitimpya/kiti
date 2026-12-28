import {rpc} from '../../../../lib/server';
export const dynamic='force-dynamic';
// A shared globe can have many viewers. One answer serves all of them for four seconds, so the database is asked once and not once per person.
const kept=new Map<string,{at:number;got:Promise<unknown>}>(),HOLD=4000;
export async function GET(_:Request,{params}:{params:Promise<{token:string}>}){const t=(await params).token,H={'Cache-Control':'no-store'};if(!/^[0-9a-f]{32}$/.test(t))return Response.json(null,{status:404,headers:H});
  const now=Date.now();let k=kept.get(t);if(!k||now-k.at>HOLD){for(const [i,x] of kept)if(now-x.at>HOLD)kept.delete(i);if(kept.size>500)kept.clear();k={at:now,got:rpc('shared_globe',{p_token:t})};kept.set(t,k)}
  try{const d=await k.got;return Response.json(d,{status:d?200:404,headers:H})}catch{kept.delete(t);return Response.json(null,{status:503,headers:H})}}
