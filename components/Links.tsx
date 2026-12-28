'use client';
import {useState} from 'react';import {Code} from './Copy';
import {campaignLink,PLACES as ON} from '../lib/link.mjs';
export function Links({domain}:{domain:string}){
  const [page,setPage]=useState(`https://${domain}/`),[on,setOn]=useState(0),[name,setName]=useState(''),[ad,setAd]=useState(''),link=campaignLink(page,on,name,ad);
  return <section className="card"><h2>Make a link for an ad or post</h2><p>Use this link so its visits show under the right name. Google Ads links do not need it.</p><div className="form grid"><label>Page to open<input value={page} onChange={e=>setPage(e.target.value)}/></label><label>Where you will use it<select value={on} onChange={e=>setOn(Number(e.target.value))}>{ON.map((o,i)=><option key={i} value={i}>{o[2]}</option>)}</select></label><label>Campaign name<input value={name} onChange={e=>setName(e.target.value)} placeholder="January offer"/></label><label>Ad or photo name (optional)<input value={ad} onChange={e=>setAd(e.target.value)} placeholder="Photo 1"/></label></div>{link&&<Code text={link}/>}</section>;
}
