'use client';
import {useEffect,useState} from 'react';
export type LiveNow={count:number;visitors:{visitor:string}[]};
let last:LiveNow|null=null;
/** The bell asks every 5 seconds who is here. It hands the answer to whoever wants to show it, so nothing is asked twice. */
export function tellLive(d:LiveNow){last=d;dispatchEvent(new Event('kiti-live'))}
export function useLive(){const [d,setD]=useState<LiveNow|null>(null);useEffect(()=>{const f=()=>setD(last);f();addEventListener('kiti-live',f);return()=>{removeEventListener('kiti-live',f)}},[]);return d}
export const forgetLive=()=>{last=null};
