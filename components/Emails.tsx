'use client';
import {useEffect,useState} from 'react';import {call} from '../lib/client';import {Top} from './Top';import {Wait} from './Wait';
type C={reports:boolean;alerts:boolean};
const ROWS:[keyof C,string,string][]=[['reports','Monday report','Visitors, WhatsApp taps, calls and sales of last week.'],['alerts','Website alerts','The first visitor on a new website, and when Kiti stops seeing one.']];
/** Which emails you get. The token comes from your account, or from the link in an email. */
export function EmailChoices({token}:{token:string}){
  const [now,setNow]=useState<C|null|undefined>(),[msg,setMsg]=useState<[string,boolean]|null>(null);
  useEffect(()=>{if(token)void call<C|null>('mail_choices',{p_token:token}).then(setNow,()=>setMsg(['Kiti could not load this. Try again in a minute.',false]));else setNow(null)},[token]);
  async function flip(k:keyof C){if(!now)return;const next={...now,[k]:!now[k]};setNow(next);setMsg(null);try{if(!await call<boolean>('set_mail_choices',{p_token:token,p_reports:next.reports,p_alerts:next.alerts}))throw 0;setMsg(['Saved.',true])}catch{setNow(now);setMsg(['It was not saved. Try again.',false])}}
  if(now===undefined)return msg?<p role="alert" className="bad">{msg[0]}</p>:<Wait rows={2}/>;if(!now)return <p>This link is incomplete. Open it from the email again, or sign in and go to your account.</p>;
  return <div className="mail-picks">{ROWS.map(([k,t,s])=><label key={k} className="check"><input type="checkbox" checked={now[k]} onChange={()=>void flip(k)}/><span><b>{t}</b><small>{s}</small></span></label>)}<p className="fine">Emails about signing in, payments and the end of your plan are always sent.</p><p role="status" className={msg?.[1]?'good':'bad'}>{msg?.[0]}</p></div>;
}
export const MyEmails=()=>{const [t,setT]=useState<string|null>(null),[bad,setBad]=useState(false);useEffect(()=>{void call<string>('my_mail').then(setT,()=>setBad(true))},[]);return bad?<p className="bad">Kiti could not load this. Try again in a minute.</p>:t?<EmailChoices token={t}/>:<Wait rows={2}/>};
export function EmailPage(){const [t,setT]=useState<string|null>(null);useEffect(()=>setT(new URLSearchParams(location.search).get('t')||''),[]);
  return <div className="site lost"><Top><a className="btn" href="/login">Sign in</a></Top><main><h1>Your emails from Kiti</h1><p>Choose what you want to receive.</p><section className="card mail-card">{t!==null&&<EmailChoices token={t}/>}</section></main></div>}
