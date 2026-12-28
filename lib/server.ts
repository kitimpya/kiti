import {SUPABASE_KEY,SUPABASE_URL} from './config';
export async function rpc<T>(name:string,args:object,auth=''):Promise<T>{
  const r=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json',...(auth?{Authorization:auth}:{})},body:JSON.stringify(args),cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!r.ok){const m=await r.json().catch(()=>null) as {message?:string;code?:string}|null;throw Object.assign(Error(`${name} ${r.status}`),{status:r.status,/* Written by Kiti for people to read. */say:m?.code==='P0001'&&m.message||''})}return await r.json() as T;
}
