'use client';
import {useCallback,useEffect,useRef,useState} from 'react';import {AlertFillIcon,CheckCircleFillIcon,LinkExternalIcon,SearchIcon,SyncIcon,XCircleFillIcon} from '@primer/octicons-react';import {call,db,type Site} from '../lib/client';import {Badge} from './ui/badge';
type R={code:string;to?:string;status?:number;state?:'yes'|'no'|null;removed?:boolean};type Say=['good'|'warm'|'bad',string,string];
/** Turns the code from /api/check into what happened and what to do next. `now` means the website is verified. */
export function words(r:R,domain:string,now:boolean,ever:boolean):Say{
  if(now&&r.code!=='consent')return ['good','Kiti is working',r.code==='ok'?ever?`The line is on ${domain}.`:`The line is on ${domain}. Open your website once and your visit shows here within seconds.`:`Visits from ${domain} are arriving, so the script is running.`];
  switch(r.code){
    case 'consent':return ['good','The line is on your website','It waits for the visitor to agree before it counts them. Agree on your own website to test it.'];
    case 'missing':if(r.removed)return ['bad','The line was removed from your website','It was there before, but not any more. New visits are not counted. Paste it again before </head>, then save and publish.'];return ['bad','The line is not on your front page','Paste it before </head>, then save and publish. If you did that already, clear your website’s cache and check again.'];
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
/** Looks at the website and saves the answer. */
export async function lookAt(id:string):Promise<R>{try{const {data}=await db.auth.getSession();return await fetch('/api/check',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(data.session?.access_token||'')},body:JSON.stringify({site:id})}).then(x=>x.json() as Promise<R>)}catch{return {code:'error'}}}
/** The small label in the list of websites. */
export const Verified=({state}:{state?:'yes'|'no'|null})=>state?<Badge className="v-tag" variant={state==='yes'?'success-light':'destructive-light'} size="xl">{state==='yes'?<CheckCircleFillIcon size={12}/>:<XCircleFillIcon size={12}/>}{state==='yes'?'Verified':'Unverified'}</Badge>:null;
export function Verify({site}:{site:Site}){
  const [busy,setBusy]=useState(false),[out,setOut]=useState<Say|null>(null),[state,setState]=useState(site.check_state||null),running=useRef(false),at=useRef(site.checked_at?Date.parse(site.checked_at):0);
  const go=useCallback(async()=>{if(running.current)return;running.current=true;setBusy(true);const [r,mine]=await Promise.all([lookAt(site.id),call<Site[]>('my_sites').then(l=>l.find(s=>s.id===site.id),()=>undefined)]);
    if(r.code==='wait'){await new Promise(f=>setTimeout(f,3100));running.current=false;setBusy(false);if(r.state)setState(r.state);return}
    at.current=Date.now();if(r.state)setState(r.state);setOut(words(r,site.domain,r.state==='yes',!!mine?.first_event_at));running.current=false;setBusy(false)},[site.id,site.domain]);
  // Checks by itself when this opens, and again when you come back from editing your website. A brand new website waits for the button.
  const known=!!site.first_event_at||!!site.checked_at;
  useEffect(()=>{if(!known)return;void go();const back=()=>{if(document.visibilityState==='visible'&&Date.now()-at.current>2e4)void go()};document.addEventListener('visibilitychange',back);return()=>document.removeEventListener('visibilitychange',back)},[known,go]);
  const I=out&&ICON[out[0]];
  return <div className="verify"><div className="row">{state?<><span className={'v-state '+state} role="status">{state==='yes'?<CheckCircleFillIcon size={16}/>:<XCircleFillIcon size={16}/>}{state==='yes'?'Verified':'Unverified'}</span><button className="plain-btn" onClick={()=>void go()} disabled={busy}><SyncIcon size={16}/>{busy?'Checking':'Check again'}</button></>:<button className="primary" onClick={()=>void go()} disabled={busy}><SearchIcon size={16}/>{busy?'Checking your website':'Verify installation'}</button>}<a className="btn plain-btn" href={`https://${site.domain}`} target="_blank" rel="noopener">Open my website<LinkExternalIcon size={16}/></a></div>
    <div role="status">{out&&I&&<div className={'found '+out[0]}><I size={24}/><div><b>{out[1]}</b><p>{out[2]}</p></div></div>}</div></div>;
}
