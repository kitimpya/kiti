'use client';
import {useEffect,useRef,useState} from 'react';import {XIcon} from '@primer/octicons-react';import {faceOf} from '../lib/faces.mjs';import {cash,goalName,num,pct,person} from '../lib/words.mjs';import {signName} from '../lib/insights.mjs';import {Mark,Place} from './Bits';import {PageLink} from './PageLink';import type {Person} from './LiveMap';
export type Detail={kpi:string;currency:string;visits:number;first:string;did:boolean;usual:number|null;chance:number|null;alike:number;wins:number;why:[string,number][]|null;worth:number|null};
const long=(ms:number)=>{const s=Math.max(0,Math.floor(ms/1000)),m=Math.floor(s/60);return m<60?`${m} min ${s%60} sec`:`${Math.floor(m/60)} h ${m%60} min`};
const about=(k:string)=>k==='contact'?'Chance they contact you':k==='payment'?'Chance they pay':`Chance of “${goalName(k)}”`,done=(k:string)=>k==='contact'?'Already contacted you':k==='payment'?'Already paid':`Already did “${goalName(k)}”`;
/** The usual visit sits in the middle. Four times the usual is the far right. */
const spotOf=(d:Detail)=>d.did?100:d.chance!==null&&d.usual?Math.min(97,Math.max(3,50+25*Math.log2(d.chance/d.usual))):null;
const Meter=({d,at}:{d:Detail;at:number})=><div className="g-meter" role="img" aria-label={d.did?done(d.kpi):`${pct(d.chance,1)}, the usual is ${pct(d.usual,1)}`}><i style={{left:at+'%'}}/></div>;
/** One line for the card of a new visitor. */
export function Chance({p,detail}:{p:Person;detail:(p:Person)=>Promise<Detail|null>}){const [d,setD]=useState<Detail|null>(null),ask=useRef(detail),who=useRef(p);
  useEffect(()=>{let on=true;void ask.current(who.current).then(r=>{if(on)setD(r)},()=>{});return()=>{on=false}},[]);const at=d&&spotOf(d);
  return d&&at!==null?<div className="g-chance"><span>{d.did?done(d.kpi):<>{about(d.kpi)}: <b>{pct(d.chance,1)}</b></>}</span><Meter d={d} at={at}/></div>:null}
/** Everything Kiti knows about one person who is here now. The name and the face are random. */
export function PersonCard({p,gone,open,domain,detail,onClose}:{p:Person;gone:boolean;open:boolean;domain:string;detail?:(p:Person)=>Promise<Detail|null>;onClose:()=>void}){
  const [d,setD]=useState<Detail|null>(null),[now,setNow]=useState(Date.now()),ask=useRef(detail),who=useRef(p),x=useRef<HTMLButtonElement>(null);ask.current=detail;who.current=p;
  useEffect(()=>{if(gone)return;const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t)},[gone]);
  // Asks again when they open another page or take an action.
  useEffect(()=>{let on=true;void ask.current?.(who.current).then(r=>{if(on)setD(r)},()=>{});return()=>{on=false}},[p.visitor,p.pages,p.goals]);
  useEffect(()=>{const k=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();onClose()}};addEventListener('keydown',k,true);return()=>removeEventListener('keydown',k,true)},[onClose]);
  const at=d&&spotOf(d);
  return <section className="g-card" aria-label={`${person(p.visitor)}, a visitor`}><header><img src={faceOf(p.visitor)} alt="" width="64" height="64"/><div><h3>{person(p.visitor)}</h3><p><Place code={p.country} region={p.region} city={p.city}/></p><p className="g-uses"><span><Mark name={p.os}/>{p.brand&&p.os==='Android'?p.brand:p.os}</span>{p.browser?<span><Mark name={p.browser}/>{p.browser}</span>:<span>{p.device}</span>}</p></div><button ref={x} aria-label="Close" onClick={onClose}><XIcon size={16}/></button></header>
    <dl><div><dt>Came from</dt><dd><Mark name={p.source}/><span>{p.source}{p.campaign&&<small>{p.campaign}</small>}</span></dd></div>{!open&&<div><dt>{gone?'Last page':'Looking at'}</dt><dd><PageLink domain={domain} path={p.page}/></dd></div>}<div><dt>Time here</dt><dd>{gone?'Left the website':long(now-Date.parse(p.started_at))}</dd></div>{!open&&<div><dt>Pages this visit</dt><dd>{num(p.pages)}</dd></div>}{!open&&p.net&&<div><dt>Internet</dt><dd>{p.net}</dd></div>}{!open&&p.battery&&<div><dt>Battery</dt><dd>{p.battery}</dd></div>}{d&&<div><dt>Visits so far</dt><dd>{num(d.visits)}</dd></div>}</dl>
    {!open&&d&&at!==null&&<div className="g-odds">{<><p><span>{d.did?done(d.kpi):about(d.kpi)}</span>{!d.did&&<b>{pct(d.chance,1)} <small>usual {pct(d.usual,1)}</small></b>}</p><Meter d={d} at={at}/>{d.worth!==null&&<p><span>Visits like this bring</span><b>{cash(d.worth,d.currency)}</b></p>}{!d.did&&!!d.why?.length&&<ul className="g-why">{d.why.map(([f,w])=><li key={f} className={w>0?'up':'down'}>{signName(f)}</li>)}</ul>}{!d.did&&<small className="g-few">Learned from {num(d.wins)} people who converted.</small>}</>}</div>}</section>}
