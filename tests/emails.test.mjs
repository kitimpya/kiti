import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';import {FROM,authMails,handle,kitiMail} from '../supabase/functions/kiti-mail/mail.mjs';import {OWNER,call,freshDb} from './db.mjs';
const raw=Buffer.from('a-test-secret-of-32-characters!!'),HOOK='v1,whsec_'+raw.toString('base64'),U='https://x.supabase.co',env={resend:'re_test',hook:HOOK,url:U,anon:'pk',pause:0};
const hook=(o,{secret=raw,ts=Math.floor(Date.now()/1000)}={})=>{const b=JSON.stringify(o),sig=createHmac('sha256',secret).update(`msg_1.${ts}.${b}`).digest('base64');return new Request(U,{method:'POST',body:b,headers:{'webhook-id':'msg_1','webhook-timestamp':String(ts),'webhook-signature':'v1,'+sig}})};
const data=(t,x={})=>({user:{email:'a@example.test',new_email:x.new_email},email_data:{email_action_type:t,token:'123456',token_hash:'HASH',redirect_to:'https://www.kiti.co.ke/app',token_hash_new:'',...x}});
const fake=(status=200)=>{const seen=[];return {seen,go:async(u,o)=>{seen.push({u,o,b:JSON.parse(o.body)});return new Response(JSON.stringify({id:'e1'}),{status})}}};
test('sign-in emails go to Resend from the notifications address, only when Supabase signed them',async()=>{
  const f=fake();assert.equal((await handle(hook(data('signup')),env,f.go)).status,200);const m=f.seen[0];assert.equal(m.u,'https://api.resend.com/emails');assert.equal(m.b.from,'Kiti <notifications@kiti.co.ke>');assert.equal(FROM,m.b.from);assert.deepEqual(m.b.to,['a@example.test']);
  const link='https://www.kiti.co.ke/confirm#h=HASH&t=signup&n=%2Fapp';assert.ok(m.b.text.includes(link));assert.ok(m.b.html.includes(link.replaceAll('&','&amp;')));assert.doesNotMatch(m.b.html,/supabase/);assert.equal(m.o.headers['Idempotency-Key'],'auth-msg_1-0');
  for(const bad of [hook(data('signup'),{secret:Buffer.from('another-secret-of-32-characters!')}),hook(data('signup'),{ts:Math.floor(Date.now()/1000)-900})])assert.equal((await handle(bad,env,f.go)).status,401);assert.equal(f.seen.length,1);
  assert.equal((await handle(hook(data('signup')),{...env,hook:''},f.go)).status,500);assert.equal((await handle(hook(data('signup')),env,fake(500).go)).status,503);assert.equal((await handle(hook(data('signup')),env,fake(403).go)).status,500);
  assert.equal((await handle(new Request(U,{method:'POST',body:'{}'}),env,f.go)).status,404);assert.equal((await handle(new Request(U),env,f.go)).status,405);
});
test('each kind of sign-in email has the right person and link',()=>{
  const two=authMails(data('email_change',{new_email:'b@example.test',token_hash:'NEW',token_hash_new:'OLD'}),U);assert.deepEqual(two.map(x=>[x.to,/#h=(\w+)/.exec(x.mail.text)[1]]),[['a@example.test','OLD'],['b@example.test','NEW']]);
  assert.match(authMails(data('signup',{redirect_to:'https://www.kiti.co.ke/login?welcome=1'}),U)[0].mail.text,/Choose my password/);assert.match(authMails(data('reauthentication'),U)[0].mail.text,/123456/);
  for(const t of ['recovery','magiclink','invite','password_changed_notification','something_new']){const [m]=authMails(data(t),U);assert.ok(m.mail.subject&&m.mail.html.length<20000,t)}
});
test('names typed by customers cannot add anything to an email',()=>{const m=kitiMail({kind:'first',stop:'m1',data:{id:'1',site:'<img src=x onerror=1>\r\nBcc: x@y.z',source:'"><b>',page:'/'}});assert.doesNotMatch(m.html,/<img|"><b>/);assert.doesNotMatch(m.subject,/[\r\n]/)});
test('Kiti writes each email once, and people can stop them',async()=>{
  const db=await freshDb(),q=async(s,p)=>(await db.query(s,p)).rows,key=(await q("select secret from vault.secrets where name='kiti_mail_key'"))[0].secret,id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
    await db.query('delete from kiti.mail');await assert.rejects(call(db,'mail_take',{p_key:'0'.repeat(64)}));await assert.rejects(call(db,'mail_take',{p_key:null}));
  const site=await call(db,'create_site',{p_name:'Shop',p_domain:'shop.co.ke',p_timezone:'Africa/Nairobi',p_currency:'KES'},OWNER);
  await db.query('update kiti.sites set first_event_at=now() where id=$1',[site]);
  for(let i=0;i<25;i++)await db.query("insert into kiti.sessions(site_id,id,visitor_id,started_at,last_at,source,entry,country,region) values($1,$2,$3,now()-interval '3 days',now()-interval '3 days','Google','/','KE','Nairobi')",[site,id(i),id(i%20)]);
  await db.query("insert into kiti.events(site_id,session_id,visitor_id,at,kind,name) values($1,$2,$2,now()-interval '3 days','goal','whatsapp_click')",[site,id(1)]);
  await db.query("insert into kiti.orders(reference,user_id,plan,months,amount,status,paid_at) values('kiti-a',$1,'duka',1,500,'paid',now())",[OWNER]);
  await db.query('select kiti.mail_fill()');await db.query('select kiti.mail_fill()');assert.deepEqual((await q("select kind from kiti.mail where state='waiting' order by kind")).map(x=>x.kind).filter(k=>k!=='weekly'),['first','paid','stopped','welcome']);
  await db.query("insert into kiti.mail(user_id,kind,mark) values($1,'weekly','x'),($1,'plan_soon','x'),($1,'plan_ended','x') on conflict do nothing",[OWNER]);
  // The real function against the real database.
  const box=[],go=async(u,o)=>{const b=JSON.parse(o.body);if(u.includes('resend')){box.push({...b,once:o.headers['Idempotency-Key']});return new Response('{"id":"e"}')}const r=await call(db,u.split('/').pop(),b);return new Response(JSON.stringify(r??null))};
  const run=()=>handle(new Request(U,{method:'POST',body:'{}',headers:{'x-kiti-key':key}}),env,go);const n=(await (await run()).json());assert.equal(n.sent,n.of);assert.equal(box.length,n.sent);assert.ok(box.length>=7);
  assert.ok(box.some(b=>/^Shop: 20 visitors last week/.test(b.subject)&&/WhatsApp taps: 1\n/.test(b.text)&&/Top county: Nairobi/.test(b.text)));assert.ok(box.some(b=>b.subject==='Payment received: KES 500'));
  for(const b of box){assert.equal(b.from,FROM);assert.doesNotMatch(b.html+b.subject,/undefined|NaN|Invalid Date|null/);assert.equal(!!b.headers,/visitor|stopped seeing/.test(b.subject),b.subject)}
  assert.equal((await (await run()).json()).of,0);
  // Choices.
  const token=await call(db,'my_mail',{},OWNER);assert.match(token,/^m[0-9a-f]{40}$/);assert.deepEqual(await call(db,'mail_choices',{p_token:token}),{reports:true,alerts:true});assert.equal(await call(db,'set_mail_choices',{p_token:token,p_reports:false,p_alerts:false}),true);assert.equal(await call(db,'set_mail_choices',{p_token:'m',p_reports:false,p_alerts:false}),false);await assert.rejects(call(db,'my_mail'));
  await db.query("insert into kiti.mail(user_id,kind,mark) values($1,'weekly','y')",[OWNER]);assert.deepEqual(await call(db,'mail_take',{p_key:key}),[]);
  // Never more than 70 a day.
  await db.query("insert into kiti.mail(user_id,kind,mark,state,sent_at) select $1,'paid','z'||g,'sent',now() from generate_series(1,70) g",[OWNER]);await db.query("insert into kiti.mail(user_id,kind,mark) values($1,'plan_soon','late')",[OWNER]);assert.deepEqual(await call(db,'mail_take',{p_key:key}),[]);
});
test('one address gets 5 sign-in emails an hour, and nobody is told',async()=>{
  const db=await freshDb();let sent=0;const go=async(u,o)=>{if(u.includes('resend')){sent++;return new Response('{"id":"e"}')}return new Response(JSON.stringify((await db.query('select public.mail_allow($1) r',[JSON.parse(o.body).p_to])).rows[0].r))},e={...env,service:'s'};
  for(let i=0;i<7;i++){const r=await handle(hook({...data('recovery'),user:{email:i%2?'a@example.test':' A@Example.test'}}),e,go);assert.equal(r.status,200);assert.equal(await r.text(),'{}')}assert.equal(sent,5);
  await handle(hook({...data('recovery'),user:{email:'b@example.test'}}),e,go);assert.equal(sent,6);assert.equal((await db.query("select count(*)::int n from kiti.mail_sends where encode(who,'escape') like '%example%'")).rows[0].n,0);
  await assert.rejects(call(db,'mail_allow',{p_to:'x'}));await assert.rejects(call(db,'mail_allow',{p_to:'x'},OWNER));
  // A database that does not answer must not stop anyone from signing in.
  const down=async u=>u.includes('resend')?(sent++,new Response('{}')):new Response('',{status:500});await handle(hook(data('signup')),e,down);assert.equal(sent,7);
});
