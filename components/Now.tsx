'use client';
import {useEffect,useState} from 'react';import {rpc} from '../lib/server';import {num} from '../lib/words.mjs';import {Place} from './Bits';
type N={people:number;minutes:number[];places:{country:string;region:string;n:number}[]};
const clock=(ago:number)=>new Date(Date.now()-ago*60000).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
/** Real visitors on kiti.co.ke in the last 30 minutes, counted by Kiti itself. Totals only. */
export function Now(){
  const [data,setData]=useState<N|null>(null),[error,setError]=useState(false);
  // Waits a moment, so the person reading this is already counted. Rests while the page is hidden.
  useEffect(()=>{const load=()=>{if(document.visibilityState==='visible')rpc<N>('kiti_now',{}).then(setData,()=>setError(true))},first=setTimeout(load,1500),again=setInterval(load,15000);return()=>{clearTimeout(first);clearInterval(again)}},[]);
  if(error&&!data)return null;const m=data?.minutes||Array<number>(30).fill(0),top=Math.max(1,...m);
  return <section className="here" aria-busy={!data} aria-label="People on kiti.co.ke in the last 30 minutes"><p>People here in the last 30 minutes</p><strong>{data?num(data.people):'–'}<i className="pulse"/></strong>
    <div className="spark" aria-hidden="true">{m.map((n,i)=><i key={i} className={n?'':'zero'} style={{height:n?Math.max(10,n/top*100)+'%':'3px'}} title={data?`${clock(29-i)}: ${n}`:undefined}/>)}</div><div className="when" aria-hidden="true">{data&&[29,22,15,7,0].map(a=><span key={a}>{clock(a)}</span>)}</div>
    <ul>{data?.places.map(p=><li key={p.country+p.region}><Place code={p.country} region={p.region}/><b>{num(p.n)}</b></li>)}</ul><small>Real visitors, counted by Kiti</small></section>;
}
