// Every email Kiti sends. Plain JavaScript with no packages, so the tests run the same file that is live.
export const FROM='Kiti <notifications@kiti.co.ke>',REPLY='hello@kiti.co.ke',HOME='https://www.kiti.co.ke';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const one=s=>String(s??'').replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu,' ').trim().slice(0,150),num=n=>Number(n||0).toLocaleString('en-KE'),many=(n,a,b)=>`${num(n)} ${n===1?a:b}`;
const day=d=>new Date(d).toLocaleDateString('en-GB',{timeZone:'Africa/Nairobi',weekday:'short',day:'numeric',month:'long',year:'numeric'}),short=d=>new Date(d).toLocaleDateString('en-GB',{timeZone:'Africa/Nairobi',day:'numeric',month:'short'});
// Plain on purpose: words and one link, like an email from a person. A new sender with a heavy design looks like advertising to spam filters.
const P='<p style="margin:0 0 16px;">',a=(u,t)=>`<a href="${esc(u)}">${esc(t)}</a>`;
const HTML={p:t=>`${P}${esc(t)}</p>`,small:t=>`${P}${esc(t)}</p>`,code:t=>`${P}<b>${esc(t)}</b></p>`,rows:r=>`${P}${r.map(([x,y])=>`${esc(x)}: <b>${esc(y)}</b>`).join('<br>')}</p>`,button:(t,u)=>`${P}${a(u,t)}</p>`};
const TEXT={p:t=>t,small:t=>t,code:t=>t,rows:r=>r.map(([x,y])=>`${x}: ${y}`).join('\n'),button:(t,u)=>`${t}: ${u}`};
/** One email as {subject, html, text}. All values are made safe here, because website names are typed by customers. */
export function render({subject,title,body,foot,stop}){
  const html=`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${esc(title)}</title></head><body style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;">${P}Hello,</p>${body.map(([k,...x])=>HTML[k](...x)).join('')}${P}Kiti<br>${a(HOME,'www.kiti.co.ke')}</p><p style="margin:0;font-size:13px;">${esc(foot)}${stop?' '+a(stop,'Choose which emails you get'):''}</p></body></html>`;
  return {subject:one(subject),html,text:['Hello,',...body.map(([k,...x])=>TEXT[k](...x)),'Kiti\n'+HOME,foot+(stop?`\nChoose which emails you get: ${stop}`:'')].filter(Boolean).join('\n\n')};
}
/** Emails about signing in. Returns one or two, as [{to, mail}]. */
export function authMails({user,email_data:d}){
  const t=d.email_action_type,// The link opens kiti.co.ke, the same address the email comes from. Mail apps trust that more than a link to another website.
    next=String(d.redirect_to||'').startsWith(HOME+'/')?d.redirect_to.slice(HOME.length):'/app',link=h=>`${HOME}/confirm#${new URLSearchParams({h,t,n:next})}`,to=user.email;
  const make=(subject,p,button,hash,foot)=>render({subject,title:button==='Confirm my email'?'Confirm your email':subject.replace(/ (for|in) Kiti$/,''),body:[['p',p],['button',button,link(hash)]],foot});
  if(t==='signup'||t==='invite'){if(t==='invite'||/[?&]welcome=1/.test(d.redirect_to||''))return [{to,mail:make('Your Kiti account is ready','An account was opened for you on Kiti, which shows who visits your website and where they came from. Choose your password to start.','Choose my password',d.token_hash,'If you did not expect this, ignore this email.')}];
    return [{to,mail:make('Confirm your email for Kiti','Thanks for joining Kiti. Confirm this email address and you can add your website.','Confirm my email',d.token_hash,'You got this because someone used this address to join Kiti. If it was not you, ignore this email.')}]}
  if(t==='recovery')return [{to,mail:make('Choose a new password for Kiti','We were asked to reset the password for your Kiti account. Use this link to choose a new one.','Choose a new password',d.token_hash,'If you did not ask for this, ignore this email. Your password stays the same.')}];
  if(t==='magiclink'||t==='email')return [{to,mail:make('Sign in to Kiti','Use this link to sign in to Kiti. It works once.','Sign in',d.token_hash,'If you did not ask for this, ignore this email.')}];
  if(t==='email_change'){const go=(x,h)=>({to:x,mail:make('Confirm the change of email for Kiti',`You asked to change your Kiti email from ${user.email} to ${user.new_email}.`,'Confirm the change',h,'If you did not ask for this, do not use the link, and change your password.')});
    // Supabase names these the wrong way round on purpose: token_hash_new belongs to the address used now.
    return [...(d.token_hash_new&&user.email?[go(user.email,d.token_hash_new)]:[]),...(d.token_hash&&user.new_email?[go(user.new_email,d.token_hash)]:[])]}
  if(t==='reauthentication')return [{to,mail:render({subject:'Your Kiti code',title:'Your code',body:[['p','Type this code in Kiti to confirm it is you.'],['code',d.token]],foot:'If you did not ask for this, change your password.'})}];
  const what=t==='password_changed_notification'?'The password of your Kiti account was changed.':t==='email_changed_notification'?'The email address of your Kiti account was changed.':'A sign-in setting of your Kiti account was changed.';
  return [{to:t==='email_changed_notification'&&d.old_email||to,mail:render({subject:t==='password_changed_notification'?'Your Kiti password was changed':'Your Kiti account was changed',title:what.replace(/\.$/,''),body:[['p',what+' If this was you, there is nothing to do.'],['p','If it was not you, choose a new password now and reply to this email.'],['button','Open Kiti',HOME+'/login']],foot:'You get this to keep your account safe.'})}];
}
/** Kiti's own emails. `m` comes from mail_take in the database. */
export function kitiMail({kind,stop,data:d}){
  const site=d.id?`${HOME}/app/${d.id}`:HOME+'/app',plan=HOME+'/app/plan',choose=`${HOME}/emails?t=${stop}`,why='You get this because this website is in your Kiti account.';
  if(kind==='welcome')return render({subject:'Add Kiti to your website',title:'Welcome to Kiti',body:[['p','Your account is ready, with 14 free days. You will see your first visitor as soon as these three steps are done.'],['p','1. Add your website in Kiti.'],['p','2. Copy the one line of code that Kiti gives you.'],['p','3. Paste it on your website, before </head>.'],['button','Add my website',HOME+'/app'],['small','Stuck? Reply to this email and say what your website is built with.']],foot:'You get this once, because you joined Kiti.'});
  if(kind==='first')return render({subject:`${d.site} has its first visitor`,title:'Your first visitor is here',body:[['p',`Kiti is working on ${d.site}. This is the first visitor we saw:`],['rows',[['Came from',d.source||'Direct'],['Place',d.county||(d.country==='KE'?'Kenya':d.country)||'Unknown'],['Page',d.page||'/']]],['button','See who is here now',site]],foot:why,stop:choose});
  if(kind==='stopped')return render({subject:`Kiti has stopped seeing ${d.site}`,title:'We have stopped seeing your visitors',body:[['p',`Kiti has not seen a visitor on ${d.site} since ${day(d.last)}. The usual reason is that the Kiti line was removed when the website was changed.`],['p','Open the settings of this website in Kiti. It checks whether the line is still there and shows it again. Your old numbers are safe.'],['button','Check my website',site]],foot:why,stop:choose});
  if(kind==='paid')return render({subject:`Payment received: KES ${num(d.amount)}`,title:'Payment received',body:[['p','Thank you. Your payment has arrived.'],['rows',[['Plan',d.plan],['Time',d.months===12?'1 year':'1 month'],['Amount',`KES ${num(d.amount)}`],['Paid until',day(d.until)],['Reference',d.reference]]],['button','See my plan',plan],['small','Nothing renews by itself. We will write before your time ends.']],foot:'You get this because you paid for Kiti.'});
  if(kind==='plan_soon')return render({subject:`Your ${d.trial?'free days':'Kiti plan'} end${d.trial?'':'s'} on ${short(d.until)}`,title:d.trial?'Your free days are almost over':'Your plan is almost over',body:[['p',`Your ${d.trial?'14 free days end':'plan ends'} on ${day(d.until)}. Pay with M-Pesa or card and nothing changes on your website.`],['p',`Kiti keeps counting until ${day(d.stops)}, so a late payment leaves no hole in your numbers.`],['button','Choose my plan',plan]],foot:'You get this because you have a Kiti account. Nothing is charged by itself.'});
  if(kind==='plan_ended')return render({subject:`Kiti stops counting on ${short(d.stops)}`,title:d.trial?'Your free days are over':'Your plan has ended',body:[['p',`Your ${d.trial?'free days':'plan'} ended on ${day(d.until)}. Kiti still counts your visitors until ${day(d.stops)}, and then it stops.`],['p','The numbers you have stay in your account.'],['button','Choose my plan',plan]],foot:'You get this because you have a Kiti account. Nothing is charged by itself.'});
  if(kind==='weekly'){const S=d.sites||[];if(!S.length)return null;const s=S[0],diff=(x,b)=>!b?'No visitors the week before':x===b?'The same as the week before':`${Math.round(Math.abs(x-b)/b*100)}% ${x>b?'more':'fewer'} than the week before`,when=`${short(d.from)} to ${short(d.to)}`,cash=x=>x.revenue==null?[]:[['Sales',`${x.currency} ${num(Math.round(x.revenue))}`]];
    if(S.length===1)return render({subject:`${s.name}: ${many(s.visitors,'visitor','visitors')} last week`,title:`${many(s.visitors,'visitor','visitors')} last week`,body:[['p',`${s.name} had ${many(s.visitors,'visitor','visitors')} from ${when}. ${diff(s.visitors,s.before)}.`],['rows',[['WhatsApp taps',num(s.whatsapp)],['Call taps',num(s.calls)],...cash(s),['Best source',s.source],['Best page',s.page],...(s.county?[['Top county',s.county]]:[])]],['button','Open my dashboard',`${HOME}/app/${s.id}`],['small','A tap means the button was pressed. Counties are estimates.']],foot:why,stop:choose});
    const all=S.reduce((n,x)=>n+x.visitors,0);return render({subject:`Your ${S.length} websites: ${many(all,'visitor','visitors')} last week`,title:`${many(all,'visitor','visitors')} last week`,body:[['p',`You had ${many(all,'visitor','visitors')} from ${when}, on ${S.length} websites. ${diff(all,S.reduce((n,x)=>n+x.before,0))}.`],['rows',S.map(x=>[x.name,`${many(x.visitors,'visitor','visitors')}, ${x.whatsapp} WhatsApp, ${many(x.calls,'call','calls')}`])],['button','Open my websites',HOME+'/app'],['small','A tap on WhatsApp or Call means the button was pressed.']],foot:'You get this because these websites are in your Kiti account.',stop:choose})}
  return null;
}
/** True only for a message Supabase signed with this secret in the last five minutes. */
export async function signed(secret,headers,body,now=Date.now()){
  const id=headers.get('webhook-id'),ts=headers.get('webhook-timestamp'),sig=headers.get('webhook-signature');if(!secret||!id||!/^\d{9,11}$/.test(ts||'')||!sig||Math.abs(now/1000-Number(ts))>300)return false;
  let raw;try{raw=Uint8Array.from(atob(secret.trim().replace(/^v1,/,'').replace(/^whsec_/,'')),c=>c.charCodeAt(0))}catch{return false}if(raw.length<16)return false;
  const key=await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-256'},false,['verify']),data=new TextEncoder().encode(`${id}.${ts}.${body}`);
  for(const s of sig.split(' ').slice(0,10)){const [v,b]=s.split(',');if(v!=='v1'||!b)continue;try{if(await crypto.subtle.verify('HMAC',key,Uint8Array.from(atob(b),c=>c.charCodeAt(0)),data))return true}catch{}}return false;
}
async function send(go,key,to,mail,once,stop,wait){
  const r=await go('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':once},body:JSON.stringify({from:FROM,to:[to],reply_to:REPLY,...mail,...(stop?{headers:{'List-Unsubscribe':`<${HOME}/api/emails?t=${stop}>`,'List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}}:{})}),signal:AbortSignal.timeout(wait)});
  const j=await r.json().catch(()=>({}));/* 409: this one was already sent. */if(r.ok||r.status===409)return {ok:true,note:j.id||'sent before'};return {ok:false,status:r.status,note:`${r.status} ${j.name||''}`.trim()};
}
/** Asks the database whether this address may get another email. If that fails, the email goes out, because signing in matters more. */
async function allowed(go,env,to){if(!env.service)return true;try{const r=await go(`${env.url}/rest/v1/rpc/mail_allow`,{method:'POST',headers:{apikey:env.service,Authorization:'Bearer '+env.service,'Content-Type':'application/json'},body:JSON.stringify({p_to:to}),signal:AbortSignal.timeout(1200)});if(r.ok)return await r.json()!==false;console.error('mail_allow',r.status)}catch(e){console.error('mail_allow',e?.name)}return true}
const out=(status,o={},h={})=>new Response(JSON.stringify(o),{status,headers:{'Content-Type':'application/json',...h}});
export async function handle(req,env,go=fetch){
  if(req.method!=='POST')return out(405);const body=await req.text();if(body.length>100000)return out(413);
  if(req.headers.has('webhook-signature')){
    const no=(status,message)=>out(status,{error:{http_code:status,message}},status===503?{'Retry-After':'1'}:{});
    if(!env.hook||!env.resend){console.error('RESEND_API_KEY or SEND_EMAIL_HOOK_SECRET is missing');return no(500,'Kiti cannot send emails yet. Try again later.')}
    if(!await signed(env.hook,req.headers,body))return no(401,'Not signed');
    try{const d=JSON.parse(body),id=req.headers.get('webhook-id');for(const [i,m] of authMails(d).entries()){
      // Too many to one address: say nothing, so nobody can learn from it who has an account.
      if(!await allowed(go,env,m.to)){console.warn('Too many emails to one address');continue}const r=await send(go,env.resend,m.to,m.mail,`auth-${id}-${i}`,'',3000);if(!r.ok){console.error('Resend said',r.note);return no(r.status===429||r.status>=500?503:500,'The email could not be sent. Try again in a minute.')}}return out(200)}
    catch(e){console.error(e?.name||'error');return no(503,'The email could not be sent. Try again in a minute.')}
  }
  const key=req.headers.get('x-kiti-key')||'';if(!/^[0-9a-f]{64}$/.test(key))return out(404);if(!env.resend){console.error('RESEND_API_KEY is missing');return out(503,{error:'RESEND_API_KEY is missing'})}
  const rpc=async(fn,args)=>{const r=await go(`${env.url}/rest/v1/rpc/${fn}`,{method:'POST',headers:{apikey:env.anon,'Content-Type':'application/json'},body:JSON.stringify({p_key:key,...args}),signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error(`${fn} ${r.status}`);const t=await r.text();return t?JSON.parse(t):null};
  let list;try{list=await rpc('mail_take',{p_max:20})}catch(e){console.error(e.message);return out(404)}let sent=0;
  for(const m of list){let r={ok:false,note:'nothing to say'};try{const mail=kitiMail(m);if(mail)r=await send(go,env.resend,m.to,mail,`kiti-${m.id}`,['first','stopped','weekly'].includes(m.kind)?m.stop:'',10000)}catch(e){r.note=e?.name||'error'}
    if(r.ok)sent++;else console.error(m.kind,r.note);await rpc('mail_done',{p_id:m.id,p_ok:r.ok,p_note:r.note}).catch(e=>console.error(e.message));if(r.status===429)break;await new Promise(f=>setTimeout(f,env.pause??150))}
  return out(200,{sent,of:list.length});
}
