import {rpc} from '../../../lib/server';
export const dynamic='force-dynamic';
// Paystack calls this when someone pays for Kiti. The database checks Paystack's signature before it believes anything.
export async function POST(req:Request){
  if(Number(req.headers.get('content-length')||0)>3e5)return Response.json({received:false},{status:413});
  const text=await req.text();if(text.length>3e5)return Response.json({received:false},{status:413});
  try{const status=await rpc<number>('billing_event',{p_payload:text,p_signature:(req.headers.get('paystack-signature')||'').slice(0,2000)});return Response.json({received:status===200},{status})}
  catch(e){console.error('[billing]',e instanceof Error?e.message:'failed');return Response.json({received:false},{status:503})}
}
