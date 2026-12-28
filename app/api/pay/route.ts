import {rpc} from '../../../lib/server';import {HOME} from '../../../lib/config';
export const dynamic='force-dynamic';
// The secret key is read here and nowhere else. It is never sent to a browser and never written to a log.
const API=process.env.PAYSTACK_API_URL||'https://api.paystack.co'; // The other address is only for tests.
const key=()=>{const k=(process.env.PAYSTACK_SECRET_KEY||'').trim();return /^[a-z]{2}_live_\S{10,}$/.test(k)?k:''};
const no=(error:string,status:number)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
/** Tells the admin page if the key has been added. Says nothing about the key itself. */
export async function GET(){return Response.json({ready:!!key()},{headers:{'Cache-Control':'no-store'}})}
/** Opens Paystack's payment page. The price comes from the database, not from the browser. */
export async function POST(req:Request){
  const auth=req.headers.get('authorization')||'';if(!/^Bearer \S{20,4000}$/.test(auth))return no('Sign in first.',401);
  if(!key())return no('Payments are not open yet. Nothing was charged.',503);
  let plan='',months=0;try{const text=await req.text();if(text.length>500)return no('Choose a plan.',400);const b=JSON.parse(text) as {plan?:unknown;months?:unknown};plan=String(b.plan||'');months=Number(b.months)}catch{return no('Choose a plan.',400)}
  if(!/^[a-z]{2,20}$/.test(plan)||(months!==1&&months!==12))return no('Choose a plan.',400);
  let o:{reference:string;amount:number;email:string;name:string;months:number};
  try{o=await rpc('start_payment',{p_plan:plan,p_months:months},auth)}catch(e){const x=e as {status?:number;say?:string};return x.say?no(x.say,400):x.status===401||x.status===403?no('Sign in again, then try once more.',401):no('Kiti could not start the payment. Nothing was charged. Try again.',503)}
  try{
    const r=await fetch(API+'/transaction/initialize',{method:'POST',headers:{Authorization:'Bearer '+key(),'Content-Type':'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),
      body:JSON.stringify({email:o.email,amount:String(o.amount*100),currency:'KES',reference:o.reference,callback_url:HOME+'/app/plan',metadata:JSON.stringify({cancel_action:HOME+'/app/plan',custom_fields:[{display_name:'Plan',variable_name:'plan',value:`Kiti ${o.name}, ${o.months===12?'1 year':'1 month'}`}]})})});
    const b=await r.json().catch(()=>null) as {status?:boolean;message?:string;data?:{authorization_url?:string}}|null,url=b?.data?.authorization_url||'';
    if(!r.ok||!b?.status||!/^https:\/\/checkout\.paystack\.com\/[\w-]+$/.test(url)){console.error('[pay] paystack',r.status,String(b?.message||'').slice(0,200));return no('Paystack did not open the payment page. Nothing was charged. Try again in a minute.',502)}
    return Response.json({url},{headers:{'Cache-Control':'no-store'}});
  }catch(e){console.error('[pay]',e instanceof Error?e.name:'failed');return no('Paystack did not answer. Nothing was charged. Try again in a minute.',502)}
}
