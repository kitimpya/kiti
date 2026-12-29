'use client';
import {AuthClient} from '@supabase/auth-js';import {useCallback,useEffect,useRef,useState} from 'react';import {SUPABASE_KEY,SUPABASE_URL} from './config';import {clock} from './wait.mjs';import {sentTo,waitFor} from './use-wait';
// Kiti needs sign-in and function calls only, so it leaves out the rest of the Supabase toolkit. Sessions are saved under the same name as before.
const open=(extra:object={})=>new AuthClient({url:SUPABASE_URL+'/auth/v1',headers:{apikey:SUPABASE_KEY},storageKey:`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`,autoRefreshToken:true,persistSession:true,detectSessionInUrl:true,flowType:'implicit',...extra});
export const db={auth:open()};
// The live page, the bell and the menu ask for the same thing. One answer serves them all for two seconds.
const just=new Map<string,{at:number;got:Promise<unknown>}>();
export function call<T>(fn:string,args:object={}):Promise<T>{
  if(fn!=='live')return ask<T>(fn,args);const k=JSON.stringify(args),old=just.get(k);if(old&&Date.now()-old.at<2000)return old.got as Promise<T>;const got=ask<T>(fn,args);just.clear();just.set(k,{at:Date.now(),got});return got;
}
async function ask<T>(fn:string,args:object):Promise<T>{
  const token=(await db.auth.getSession()).data.session?.access_token,r=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`,{method:'POST',headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(args)}),text=await r.text();
  if(!r.ok){let m='';try{m=(JSON.parse(text) as {message?:string}).message||''}catch{}throw Error(m||'Kiti could not load this. Try again.')}
  return (text?JSON.parse(text):null) as T;
}
/** Answers from this visit to the dashboard. Going back to a page or a date shows them at once, while fresh ones load. Only in this tab, and gone when it closes. */
const memory=new Map<string,unknown>(),keep=(s:string,d:unknown)=>{memory.delete(s);memory.set(s,d);if(memory.size>60)memory.delete(memory.keys().next().value!)};
const SAVED='kiti-memory',KEEP=/^(my_sites|stats|traffic|contacts|insights|learned|pages|visits|funnels|globe_setup|money|my_plan|me)/;
export const forget=()=>{memory.clear();try{sessionStorage.removeItem(SAVED)}catch{}};
// Also kept while the page loads again, in this tab only, so the dashboard is there at once and then refreshes itself. Signing out clears it.
let woken=false;
function wakeUp(){if(woken)return false;woken=true;addEventListener('pagehide',()=>{try{let left=9e5;const out:[string,unknown][]=[];for(const [k,v] of [...memory].reverse()){if(!KEEP.test(k))continue;const n=JSON.stringify(v).length;if(n>left)continue;left-=n;out.unshift([k,v])}sessionStorage.setItem(SAVED,JSON.stringify({at:Date.now(),out}))}catch{}});
  try{const s=JSON.parse(sessionStorage.getItem(SAVED)||'null') as {at:number;out:[string,unknown][]}|null;if(s&&Date.now()-s.at<36e5)for(const [k,v] of s.out)if(!memory.has(k))memory.set(k,v)}catch{}return memory.size>0}
// "The last 7 days" moves by the minute. It is still the same question, so it is remembered by the hour.
const slotOf=(fn:string,key:string)=>fn+key.replace(/(T\d\d):\d\d:\d\d(\.\d+)?Z/g,'$1');
/** Loads data, keeps the old data on screen while new data arrives, and can repeat while the page is visible. */
export function useCall<T>(fn:string,args:object|null,every=0){
  const key=args?JSON.stringify(args):'',slot=key&&slotOf(fn,key),[got,setGot]=useState<{slot:string;d:T}|null>(null),[error,setError]=useState(''),[done,setDone]=useState(''),turn=useRef(0),[,poke]=useState(0);
  // After the first drawing, so the server's page and this one are the same.
  useEffect(()=>{if(wakeUp()||memory.has(slot))poke(1)},[slot]);
  const held=slot&&got?.slot!==slot&&memory.has(slot)?memory.get(slot) as T:undefined,data=held!==undefined?held:got?got.d:null,busy=!slot||(done!==slot&&held===undefined);
  const load=useCallback(async(quiet=false)=>{if(!key)return;const mine=++turn.current,s=slotOf(fn,key);try{const r=await call<T>(fn,JSON.parse(key));keep(s,r);if(mine===turn.current){setGot({slot:s,d:r});setError('')}}catch(e){if(mine===turn.current&&!quiet)setError((e as Error).message)}if(mine===turn.current)setDone(s)},[fn,key]);
  useEffect(()=>{void load();if(!every)return;const t=setInterval(()=>{if(document.visibilityState==='visible')void load(true)},every);return()=>clearInterval(t)},[load,every]);
  return {data,error,busy,load};
}
export type Site={id:string;key:string;name:string;domain:string;timezone:string;currency:string;kpi:string;share_token:string|null;created_at:string;first_event_at:string|null;live:number;today:number;check_state?:'yes'|'no'|null;check_code?:string|null;checked_at?:string|null;line_seen?:boolean;line_gone_at?:string|null};
export type Row={val:string;visitors:number;conversions:number;revenue:number};
export type Kpis={visitors:number;visits:number;pageviews:number;conversions:number;revenue:number|null;bounce:number|null;seconds:number|null};
export type Stats={unit:'hour'|'day'|'month';kpi:string;currency:string;timezone:string;now:Kpis;before:Kpis|null;live:number;series:{at:string;visitors:number;conversions:number;revenue:number}[];groups:Record<string,Row[]|undefined>;goals:{val:string;total:number;visitors:number}[];unlinked:number;other_currencies:string[]};
export type Visit={id:string;visitor_id:string;started_at:string;last_at:string;source:string;channel:string;campaign:string;ad:string;keyword:string;referrer:string;entry:string;exit:string;country:string;region:string;city:string;device:string;os:string;browser:string;pages:number;goals:number;is_returning:boolean;revenue:number;stage?:string;brand?:string;screen?:string;lang?:string;net?:string;battery?:string;scroll?:number;load_ms?:number|null};
export type Deal={val:string;visits:number;whatsapp:number;calls:number;contacted:number;cart:number;orders:number};
export type Insight={total:Omit<Deal,'val'>&{visitors:number;scroll:number|null;load:number|null};groups:Record<string,Deal[]|undefined>};
export type Learned={ready:boolean;kpi:string;visits:number;wins:number;base?:number;at?:string;test?:{visits:number;wins:number;top:number|null;order:number|null};signs?:{f:string;w:number;n:number;k:number;times:number}[]};
export type Filters=Record<string,string>;
export function save(name:string,data:string){const u=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000)}

/** Super admin: opens an account for someone. They choose their own password from the email, so nobody else ever knows it. */
export async function invite(email:string){
  const side=open({persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'kiti-invite'}),secret=Array.from(crypto.getRandomValues(new Uint8Array(30)),x=>x.toString(36).padStart(2,'0')).join('')+'Aa1!';
  const {data,error}=await side.signUp({email,password:secret,options:{emailRedirectTo:location.origin+'/login?welcome=1'}});if(error)throw Error(/rate limit/i.test(error.message)?'Too many emails were sent this hour. Try again later.':error.message);
  if(data.user&&!data.user.identities?.length)throw Error('That email already has an account.');sentTo(email);
}
export async function inviteAgain(email:string){const s=waitFor(email);if(s)throw Error(`This person just got an email. Send the next one in ${clock(s)}.`);const {error}=await db.auth.resend({type:'signup',email,options:{emailRedirectTo:location.origin+'/login?welcome=1'}});if(error)throw Error(/rate limit|security purposes/i.test(error.message)?'Wait a minute before sending it again.':error.message);sentTo(email)}
