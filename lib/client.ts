'use client';
import {createClient} from '@supabase/supabase-js';import {useCallback,useEffect,useRef,useState} from 'react';import {SUPABASE_KEY,SUPABASE_URL} from './config';
export const db=createClient(SUPABASE_URL,SUPABASE_KEY);
export async function call<T>(fn:string,args:object={}):Promise<T>{const {data,error}=await db.rpc(fn,args as never);if(error)throw Error(error.message);return data as T}
/** Loads data, keeps the old data on screen while new data arrives, and can repeat while the page is visible. */
export function useCall<T>(fn:string,args:object|null,every=0){
  const [data,setData]=useState<T|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),turn=useRef(0),key=args?JSON.stringify(args):'';
  const load=useCallback(async(quiet=false)=>{if(!key)return;const mine=++turn.current;if(!quiet)setBusy(true);try{const r=await call<T>(fn,JSON.parse(key));if(mine===turn.current){setData(r);setError('')}}catch(e){if(mine===turn.current&&!quiet)setError((e as Error).message)}if(mine===turn.current)setBusy(false)},[fn,key]);
  useEffect(()=>{void load();if(!every)return;const t=setInterval(()=>{if(document.visibilityState==='visible')void load(true)},every);return()=>clearInterval(t)},[load,every]);
  return {data,error,busy,load};
}
export type Site={id:string;key:string;name:string;domain:string;timezone:string;currency:string;kpi:string;share_token:string|null;created_at:string;first_event_at:string|null;live:number;today:number};
export type Row={val:string;visitors:number;conversions:number;revenue:number};
export type Kpis={visitors:number;visits:number;pageviews:number;conversions:number;revenue:number|null;bounce:number|null;seconds:number|null};
export type Stats={unit:'hour'|'day'|'month';kpi:string;currency:string;timezone:string;now:Kpis;before:Kpis|null;live:number;series:{at:string;visitors:number;conversions:number;revenue:number}[];groups:Record<string,Row[]|undefined>;goals:{val:string;total:number;visitors:number}[];unlinked:number;other_currencies:string[]};
export type Visit={id:string;visitor_id:string;started_at:string;last_at:string;source:string;channel:string;campaign:string;ad:string;keyword:string;referrer:string;entry:string;exit:string;country:string;region:string;city:string;device:string;os:string;browser:string;pages:number;goals:number;is_returning:boolean;revenue:number};
export type Filters=Record<string,string>;
export function save(name:string,data:string){const u=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000)}
