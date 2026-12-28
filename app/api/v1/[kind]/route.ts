import {rpc} from '../../../../lib/server';
export const dynamic='force-dynamic';
const KINDS:Record<string,string>={goals:'goal',payments:'payment',subscriptions:'subscription'};
export async function POST(req:Request,{params}:{params:Promise<{kind:string}>}){
  const type=KINDS[(await params).kind];if(!type)return Response.json({error:'Unknown address'},{status:404});
  const token=/^Bearer (\S{10,200})$/.exec(req.headers.get('authorization')||'')?.[1];if(!token)return Response.json({error:'Send your key: Authorization: Bearer kiti_...'},{status:401});
  let body:unknown;try{const t=await req.text();if(t.length>10000)throw 0;body=JSON.parse(t)}catch{return Response.json({error:'Send JSON'},{status:400})}
  if(!body||typeof body!=='object'||Array.isArray(body))return Response.json({error:'Send one JSON object'},{status:400});
  try{const r=await rpc<{ok:boolean;status:number;error?:string}>('api_send',{p_token:token,p:{...body,type}});return Response.json(r.ok?{ok:true}:{error:r.error},{status:r.status})}
  catch(e){console.error('[api]',e instanceof Error?e.message:'failed');return Response.json({error:'Try again shortly'},{status:503})}
}
