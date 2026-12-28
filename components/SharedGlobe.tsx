'use client';
import {useEffect,useState} from 'react';import dynamic from 'next/dynamic';import {Logo} from './Bits';import {Mascot} from './Mascot';import {Top} from './Top';import type {Person} from './LiveMap';
const LiveMap=dynamic(()=>import('./LiveMap').then(m=>m.LiveMap),{ssr:false,loading:()=><div className="globe"/>});
type G={domain:string;music:string;count:number;visitors:Omit<Person,'page'|'pages'|'goals'|'city'>[]};
/** The page behind a shared globe link. */
export function SharedGlobe({token}:{token:string}){const [g,setG]=useState<G|null>(null),[off,setOff]=useState(false);
  useEffect(()=>{let on=true,t:ReturnType<typeof setTimeout>;const load=async()=>{if(document.visibilityState==='visible'){try{const r=await fetch('/api/globe/'+token);if(!on)return;if(r.status===404){setG(null);setOff(true);return}if(r.ok)setG(await r.json() as G)}catch{}}if(on)t=setTimeout(load,5000)};void load();const back=()=>{if(document.visibilityState==='visible'){clearTimeout(t);void load()}};document.addEventListener('visibilitychange',back);return()=>{on=false;clearTimeout(t);document.removeEventListener('visibilitychange',back)}},[token]);
  if(off)return <div className="site lost"><Top><a className="btn" href="/">See Kiti</a></Top><main><div className="lost-art"><Mascot cheer={0}/></div><h1>This globe is not shared any more</h1><p>The owner turned the link off, or the address is incomplete. Ask them for a new one.</p></main></div>;
  return <main className="globe-page">{g?<LiveMap people={g.visitors.map(v=>({...v,page:'',city:'',pages:0,goals:0}))} taps={[]} count={g.count} site={g.domain} tune={g.music} open/>:<div className="globe"/>}<a className="globe-by" href="/"><Logo/><span>Live globe by <b>Kiti</b></span></a></main>}
