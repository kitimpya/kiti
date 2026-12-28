'use client';
import {useState} from 'react';import {CheckIcon} from '@primer/octicons-react';import {PLANS} from '../content/plans';
const kes=(n:number)=>n.toLocaleString('en');
export function Plans(){const [year,setYear]=useState(false);
  return <div className="plans"><div className="plans-by" role="group" aria-label="How you pay"><button aria-pressed={!year} onClick={()=>setYear(false)}>Monthly</button><button aria-pressed={year} onClick={()=>setYear(true)}>Yearly, 2 months free</button></div>
    <ul>{PLANS.map(p=><li key={p.name} className={p.best?'best':''}><h3>{p.name}</h3><p className="who">{p.who}</p><p className="amount"><span>KES</span> {kes(year?p.price*10:p.price)}<small>{year?'a year':'a month'}</small></p><p className="per">{year?`KES ${kes(Math.round(p.price*10/12))} a month`:`or KES ${kes(p.price*10)} a year`}</p><ul><li><CheckIcon size={16}/><b>{p.sites}</b></li><li><CheckIcon size={16}/><b>{p.visits}</b></li><li><CheckIcon size={16}/>Every feature</li></ul><a className="btn" href="/signup">Start free for 14 days</a></li>)}</ul><p className="plans-note">KES 0 today. No card required.</p></div>}
