'use client';
import {useCallback,useEffect,useState,type ReactNode} from 'react';import {call,db,useCall,type Site} from '../lib/client';import {num} from '../lib/words.mjs';import {usePages} from './Pager';import {Dashboard} from './Dashboard';import {Shell} from './Shell';import {CURRENCIES} from './Settings';import {Top} from './Top';
export function Signed({children}:{children:ReactNode}){const [ok,setOk]=useState(false);useEffect(()=>{const {data}=db.auth.onAuthStateChange((_e,s)=>{if(s)setOk(true);else location.replace('/login')});return()=>data.subscription.unsubscribe()},[]);return ok?<>{children}</>:<p className="empty">Loading…</p>}
function Add({onDone}:{onDone:()=>void}){
  const [d,setD]=useState(''),[name,setName]=useState(''),[cur,setCur]=useState('KES'),[msg,setMsg]=useState('');
  return <form className="card form" onSubmit={e=>{e.preventDefault();setMsg('');const tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'Africa/Nairobi';void call<string>('create_site',{p_name:name,p_domain:d,p_timezone:tz,p_currency:cur}).then(id=>{onDone();location.href='/app/'+id},x=>setMsg((x as Error).message))}}><h2>Add a website</h2><label>Website address<input value={d} onChange={e=>setD(e.target.value)} placeholder="example.co.ke" autoCapitalize="none" required/></label><label>Name (optional)<input value={name} onChange={e=>setName(e.target.value)} placeholder="My shop"/></label><label>Currency<select value={cur} onChange={e=>setCur(e.target.value)}>{CURRENCIES.map(c=><option key={c}>{c}</option>)}</select></label><button className="primary">Add website</button><p role="alert">{msg}</p></form>;
}
function List(){
  const {data,error,load}=useCall<Site[]>('my_sites',{},15000),[add,setAdd]=useState(false),list=usePages(data||[],12,'websites');if(!data)return <p className="empty">{error||'Loading…'}</p>;
  return <div className="stack"><header className="split"><h1>Your websites</h1>{data.length>0&&<button className="primary" onClick={()=>setAdd(!add)}>{add?'Close':'Add a website'}</button>}</header>{(add||!data.length)&&<Add onDone={()=>void load()}/>}{data.length>0&&<ul className="sites">{list.rows.map(s=><li key={s.id}><a className="card" href={'/app/'+s.id}><h2>{s.name}</h2><p>{s.domain}</p>{s.first_event_at?<dl><div><dt>Here now</dt><dd>{s.live>0&&<i className="pulse"/>}{num(s.live)}</dd></div><div><dt>Last 24 hours</dt><dd>{num(s.today)}</dd></div></dl>:<p className="wait">Add the code to start</p>}</a></li>)}</ul>}{list.pager}</div>;
}
export const Sites=()=><Signed><Shell page="sites"><List/></Shell></Signed>;
function One({id}:{id:string}){
  const {data,error,load}=useCall<Site[]>('my_sites',{},15000),saved=useCallback(()=>void load(true),[load]),own=data?.find(s=>s.id===id),{data:other,error:no}=useCall<(Site&{owner:string})|null>('admin_site',data&&!own?{p_site:id}:null),site=own||other;
  if(!data)return <Shell><p className="empty">{error||'Loading…'}</p></Shell>;if(!site)return <Shell><p className="empty">{no?<>This website is not in your account. <a href="/app">Your websites</a></>:'Loading…'}</p></Shell>;
  return <Shell site={site} sites={data} live={own?.live} settings={!!own}>{!own&&other&&<p className="note mb-3">You are viewing {other.owner}&apos;s website as super admin. <a href="/admin">Back to all websites</a></p>}<Dashboard site={site} owner={!!own} onSaved={saved}/></Shell>;
}
export const OneSite=({id}:{id:string})=><Signed><One id={id}/></Signed>;
export function Shared({token}:{token:string}){const {data,error,busy}=useCall<Site|null>('shared_site',{p_share:token});return data?<Shell site={data} settings={false} account={false}><Dashboard site={data} share={token}/></Shell>:<><Top/><p className="empty">{busy?'Loading…':error||'This link is switched off or wrong.'}</p></>}
