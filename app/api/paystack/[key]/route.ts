import {rpc} from '../../../../lib/server';
export const dynamic='force-dynamic';
// Paystack calls this address. The database checks Paystack's signature before it believes anything.
export async function POST(req:Request,{params}:{params:Promise<{key:string}>}){
  if(Number(req.headers.get('content-length')||0)>1e6)return Response.json({received:false},{status:413});
  const text=await req.text();if(text.length>1e6)return Response.json({received:false},{status:413});
  try{const status=await rpc<number>('paystack_event',{p_key:(await params).key,p_payload:text,p_signature:req.headers.get('paystack-signature')||''});return Response.json({received:status===200},{status})}
  catch(e){console.error('[paystack]',e instanceof Error?e.message:'failed');return Response.json({received:false},{status:503})}
}
