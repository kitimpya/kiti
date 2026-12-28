import {rpc} from '../../../../lib/server';
export const dynamic='force-dynamic';
// Stripe calls this address. The database checks Stripe's signature before it believes anything.
export async function POST(req:Request,{params}:{params:Promise<{key:string}>}){
  const text=await req.text();
  try{const status=await rpc<number>('stripe_event',{p_key:(await params).key,p_payload:text,p_signature:req.headers.get('stripe-signature')||''});return Response.json({received:status===200},{status})}
  catch(e){console.error('[stripe]',e instanceof Error?e.message:'failed');return Response.json({received:false},{status:503})}
}
