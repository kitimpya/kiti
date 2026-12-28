import {SUPABASE_KEY,SUPABASE_URL} from './config';
export async function rpc<T>(name:string,args:object,auth=''):Promise<T>{
  const r=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json',...(auth?{Authorization:auth}:{})},body:JSON.stringify(args),cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error(`${name} ${r.status}`);return await r.json() as T;
}
