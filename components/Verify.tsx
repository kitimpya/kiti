'use client';
import {useState} from 'react';import {AlertFillIcon,CheckCircleFillIcon,LinkExternalIcon,SearchIcon,XCircleFillIcon} from '@primer/octicons-react';import {call,db,type Site} from '../lib/client';
type R={code:string;to?:string;status?:number};type Say=['good'|'warm'|'bad',string,string];
/** Turns the code from /api/check into what happened and what to do next. `now` means visits arrived in the last 24 hours. */
export function words(r:R,domain:string,now:boolean,ever:boolean):Say{
  if(now&&!['policy','otherkey','placeholder','nokey'].includes(r.code))return ['good','Kiti is working',r.code==='ok'?`The line is on ${domain} and visits are arriving.`:`Visits from ${domain} are arriving, so the script is running.`];
  switch(r.code){
    case 'ok':return ['good','The line is on your website',ever?'It is installed correctly. No visits in the last 24 hours.':'Now open your website once. Your visit should show here within seconds.'];
    case 'consent':return ['good','The line is on your website','It waits for the visitor to agree before it counts them. Agree on your own website to test it.'];
    case 'missing':return ['bad','The line is not on your front page','Paste it before </head>, then save and publish. If you did that already, clear your website’s cache and check again.'];
    case 'manager':return ['warm','Not found, but you use Google Tag Manager','Tag Manager adds scripts after the page opens, so Kiti cannot see them here. Publish the tag, then open your website once to test it.'];
    case 'later':return ['warm','Your website adds the line after the page opens','That can work. Open your website once and see if your visit shows here.'];
    case 'otherkey':return ['bad','A Kiti line is there, but for a different website','Replace it with the line above. Each website has its own key.'];
    case 'placeholder':return ['bad','The key is missing','The line still says YOUR-KEY. Replace it with the line above.'];
    case 'nokey':return ['bad','The site key is missing from the line','Something removed data-site. Copy the whole line again. For Tag Manager, use the version in the docs.'];
    case 'policy':return ['bad','Your website blocks the script','The line is there, but the security policy stops it. Allow https://www.kiti.co.ke in script-src and connect-src.'];
    case 'moved':return ['bad',`${domain} sends people to ${r.to}`,'Add that address to Kiti as its own website, and use its line.'];
    case 'refused':return ['warm',`Your website did not let Kiti look (error ${r.status})`,'A firewall or password page may be in the way. Open your website yourself to test it.'];
    case 'nodomain':return ['bad',`${domain} was not found`,'Check the spelling, or wait if you bought the address today.'];
    case 'slow':return ['warm','Your website took too long to answer','Try again in a minute, or open it yourself to test it.'];
    case 'wait':return ['warm','You just checked','Wait three seconds and press the button again.'];
    case 'signin':return ['bad','Please sign in again','Your session ended. Sign in and try once more.'];
    default:return ['warm','Kiti could not open your website','Make sure it opens in your own browser, then check again.'];
  }}
const ICON={good:CheckCircleFillIcon,warm:AlertFillIcon,bad:XCircleFillIcon};
export function Verify({site}:{site:Site}){
  const [busy,setBusy]=useState(false),[out,setOut]=useState<Say|null>(null);
  async function go(){setBusy(true);setOut(null);let r:R={code:'error'},mine:Site|undefined;
    try{const {data}=await db.auth.getSession();const [a,b]=await Promise.all([fetch('/api/check',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(data.session?.access_token||'')},body:JSON.stringify({site:site.id})}).then(x=>x.json() as Promise<R>),call<Site[]>('my_sites').then(l=>l.find(s=>s.id===site.id),()=>undefined)]);r=a;mine=b}catch{}
    setOut(words(r,site.domain,!!mine&&(mine.today>0||mine.live>0),!!mine?.first_event_at));setBusy(false)}
  const I=out&&ICON[out[0]];
  return <div className="verify"><div className="row"><button className="primary" onClick={()=>void go()} disabled={busy}><SearchIcon size={16}/>{busy?'Checking your website…':out?'Check again':'Verify installation'}</button><a className="btn plain-btn" href={`https://${site.domain}`} target="_blank" rel="noopener">Open my website<LinkExternalIcon size={16}/></a></div>
    <div role="status">{out&&I&&<div className={'found '+out[0]}><I size={24}/><div><b>{out[1]}</b><p>{out[2]}</p></div></div>}</div></div>;
}
