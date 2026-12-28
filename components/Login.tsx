'use client';
import {useEffect,useState} from 'react';import {db} from '../lib/client';
type Mode='in'|'new'|'forgot'|'set';const T={in:['Sign in','Sign in'],new:['Create your account','Create account'],forgot:['Reset your password','Send me a link'],set:['Choose a new password','Save password']};
export function Login(){
  const [mode,setMode]=useState<Mode>('in'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{const q=new URLSearchParams(location.search);if(q.has('new'))setMode('new');const reset=q.has('reset')||location.hash.includes('type=recovery');if(reset)setMode('set');void db.auth.getSession().then(({data})=>{if(data.session&&!reset)location.replace('/app')});const {data}=db.auth.onAuthStateChange(e=>{if(e==='PASSWORD_RECOVERY')setMode('set')});return()=>data.subscription.unsubscribe()},[]);
  async function go(){setBusy(true);setMsg('');const here=location.origin;
    if(mode==='in'){const {error}=await db.auth.signInWithPassword({email,password});if(error)setMsg(error.message);else location.href='/app'}
    if(mode==='new'){const {data,error}=await db.auth.signUp({email,password,options:{emailRedirectTo:here+'/app'}});if(error)setMsg(error.message);else if(data.session)location.href='/app';else setMsg('Check your email and open the link to finish.')}
    if(mode==='forgot'){const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:here+'/login?reset=1'});setMsg(error?error.message:'If that email has an account, a link is on its way.')}
    if(mode==='set'){const {error}=await db.auth.updateUser({password});if(error)setMsg(error.message);else location.href='/app'}setBusy(false)}
  const to=(m:Mode)=>{setMode(m);setMsg('')};
  return <main className="login"><form className="card form" onSubmit={e=>{e.preventDefault();void go()}}><h1>{T[mode][0]}</h1>{mode!=='set'&&<label>Email<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label>}{mode!=='forgot'&&<label>Password<input type="password" minLength={mode==='in'?undefined:8} autoComplete={mode==='in'?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} required/>{mode!=='in'&&<small>8 characters or more.</small>}</label>}<button className="primary" disabled={busy}>{busy?'Please wait…':T[mode][1]}</button><p role="status">{msg}</p>
    <div className="row">{mode!=='in'&&<button type="button" className="link" onClick={()=>to('in')}>Sign in instead</button>}{mode==='in'&&<><button type="button" className="link" onClick={()=>to('new')}>Create an account</button><button type="button" className="link" onClick={()=>to('forgot')}>Forgot password</button></>}</div></form></main>;
}
