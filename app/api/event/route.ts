import {clean} from '../../../lib/collect.mjs';import {betterPlace} from '../../../lib/place.mjs';import {rpc} from '../../../lib/server';
export const dynamic='force-dynamic';
const HEAD={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store'};
let warned=0;
export const OPTIONS=()=>new Response(null,{status:204,headers:HEAD});
// Always answers 204, so tracking can never disturb a customer's website.
export async function POST(req:Request){
  try{const text=await req.text();if(text.length<=8000){const e=clean(JSON.parse(text),req.headers);if(e){if(e.kind!=='ping'){const p=await betterPlace(req.headers,(e as {country?:string}).country||'');if(p)Object.assign(e,p,{country:'KE'})}await rpc('collect',{p:e})}}}
  catch(e){if(!(e instanceof SyntaxError)&&Date.now()-warned>60000){warned=Date.now();console.error('[event]',e instanceof Error?e.message:'failed')}}
  return new Response(null,{status:204,headers:HEAD});
}
