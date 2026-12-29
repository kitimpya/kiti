'use client';
import {useEffect,useState} from 'react';import {XCircleFillIcon} from '@primer/octicons-react';import type {EmailOtpType} from '@supabase/auth-js';import {db} from '../lib/client';import {Logo} from './Bits';
const T:Record<string,[string,string,string]>={signup:['Confirm your email','One tap and your Kiti account is ready.','Confirm my email'],invite:['Your Kiti account is ready','Choose your password on the next page.','Continue'],recovery:['Choose a new password','You will type it on the next page.','Continue'],magiclink:['Sign in to Kiti','','Sign in'],email:['Sign in to Kiti','','Sign in'],email_change:['Change your email','Confirm the new address for your account.','Confirm the change']};
/** The buttons in sign-in emails open this page. The code sits after the # so it never reaches a server log, and nothing happens until a person presses the button, because mail scanners open every link. */
export function Confirm(){
  const [c,setC]=useState<{hash:string;type:string;next:string}|null>(null),[bad,setBad]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{const q=new URLSearchParams(location.hash.slice(1)),type=q.get('t')||'',next=q.get('n')||'';setC({hash:q.get('h')||'',type,next:/^\/(app|login)([/?][\w/?=&-]*)?$/.test(next)?next:'/app'})},[]);
  if(!c)return null;const good=!!T[c.type]&&/^[\w-]{10,200}$/.test(c.hash),welcome=c.type==='signup'&&c.next.includes('welcome=1'),[title,sub,button]=T[welcome?'invite':c.type]||T.signup!,old='This link is old or was already used.';
  async function go(){setBusy(true);setBad('');try{const {data,error}=await db.auth.verifyOtp({token_hash:c!.hash,type:c!.type as EmailOtpType});if(error)setBad(/fetch|network/i.test(error.message)?'No connection. Check your internet and try again.':old);
    // Changing an email needs a yes from both addresses. The first one brings no sign-in.
    else if(!data.session&&c!.type==='email_change')setBad('Saved. Now open the email we sent to your other address.');else{location.replace(c!.next);return}}catch{setBad('No connection. Check your internet and try again.')}setBusy(false)}
  return <div className="auth one"><div className="auth-main"><header><a href="/" className="logo"><Logo/>Kiti</a></header><main>
    {good?<><h1>{title}</h1>{sub&&<p>{sub}</p>}<form onSubmit={e=>{e.preventDefault();void go()}}>{bad&&<p className={bad.startsWith('Saved')?'good':'auth-bad'} role="alert">{!bad.startsWith('Saved')&&<XCircleFillIcon size={16}/>}{bad}</p>}<button className="primary" disabled={busy}>{busy?'One moment':button}</button></form></>:<><h1>This link is incomplete</h1><p>Open it from the email again.</p></>}
    {(bad===old||!good)&&<p className="swap"><a href="/login">Sign in, or ask for a new link</a></p>}</main></div></div>;
}
