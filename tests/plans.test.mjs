import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';import fs from 'node:fs';
import {freshDb,call,OWNER,OTHER} from './db.mjs';
const db=await freshDb(),secret='whsec_kitibillingtest1',day=864e5;
await db.exec("insert into kiti.admins values('boss@example.test');update auth.users set email_confirmed_at=now()");
const plan=(ref=null,u=OWNER)=>call(db,'my_plan',{p_ref:ref},u),pay=(p,m=1,u=OWNER)=>call(db,'start_payment',{p_plan:p,p_months:m},u),days=t=>(new Date(t)-Date.now())/day;
const hook=(event,data,{s=secret,at=Math.floor(Date.now()/1000)}={})=>{const body=JSON.stringify({event,data:{domain:'live',status:'success',currency:'KES',...data}});return call(db,'billing_event',{p_payload:body,p_signature:`t=${at},v1=whk_1:${crypto.createHmac('sha512',s).update(at+'.'+body).digest('hex')}`})};
const age=(d,u=OWNER)=>db.query("update auth.users set created_at=now()-make_interval(days=>$2) where id=$1",[u,d]);
// The opening-day rule would hide the tests that need an old account.
await db.exec("create or replace function kiti.trial_end(p_user uuid) returns timestamptz language sql stable security definer set search_path='' as $$ select created_at+interval '14 days' from auth.users where id=p_user $$");
const add=(d,u=OWNER)=>call(db,'create_site',{p_name:d,p_domain:d+'.co.ke',p_timezone:'Africa/Nairobi',p_currency:'KES'},u);
const site=await add('one'),[{key}]=await call(db,'my_sites',{},OWNER);let v=0;
const visit=(k=key,h='one.co.ke')=>{v++;const i=`${String(v).padStart(8,'0')}-0000-4000-8000-000000000000`;return call(db,'collect',{p:{key:k,host:h,vid:i,sid:i,kind:'page',path:'/'}})};
test('prices on the website and in the database are the same',async()=>{
  const {PLANS}=await import('../content/plans.ts').catch(()=>({})),src=fs.readFileSync(new URL('../content/plans.ts',import.meta.url),'utf8');void PLANS;
  for(const p of (await plan()).plans){const line=src.split('\n').find(l=>l.includes(`name:'${p.name}'`));assert.ok(line.includes(`price:${p.price},`),p.name);assert.ok(line.includes(`sites:'${p.sites} website`),p.name);assert.ok(line.includes(`visits:'${p.visits.toLocaleString('en')} visits`),p.name)}
});
test('nobody can pay before the signing secret is saved, and only a super admin can save it',async()=>{
  await assert.rejects(pay('duka'),/not open yet/);assert.equal(await hook('charge.success',{}),404);
  await assert.rejects(call(db,'set_billing_secret',{p_secret:secret},OWNER),/Not found/);await assert.rejects(call(db,'set_billing_secret',{p_secret:'sk_live_abcdefghijklm'},OTHER),/whsec_/);await call(db,'set_billing_secret',{p_secret:secret},OTHER);
  assert.ok(!JSON.stringify([await call(db,'admin_billing',{},OTHER),await plan()]).includes(secret));
});
test('a payment adds one month after the free days, once',async()=>{
  assert.equal((await plan()).state,'trial');const o=await pay('duka');assert.equal(o.amount,500);assert.match(o.reference,/^kiti-[0-9a-f]{24}$/);
  assert.equal(await hook('charge.success',{reference:o.reference,amount:50000},{s:'whsec_someoneelse000'}),401);assert.equal(await hook('charge.success',{reference:o.reference,amount:50000},{at:Math.floor(Date.now()/1000)-900}),401);
  await hook('charge.success',{reference:o.reference,amount:50000,domain:'test'});assert.equal((await plan(o.reference)).order,'open');
  for(const bad of [{amount:49900},{amount:50000,currency:'NGN'}]){await hook('charge.success',{reference:o.reference,...bad});const p=await plan(o.reference);assert.equal(p.order,'short');assert.equal(p.state,'trial')}
  for(let i=0;i<3;i++)assert.equal(await hook('charge.success',{reference:o.reference,amount:50000,channel:'mobile_money'}),200);
  const p=await plan(o.reference);assert.equal(p.order,'paid');assert.equal(p.state,'paid');assert.ok(days(p.until)>41&&days(p.until)<46,days(p.until));assert.equal(p.orders.length,1);
  assert.equal((await plan(o.reference,OTHER)).order,null);assert.equal(await hook('charge.success',{reference:'someone-elses',amount:50000}),200);
});
test('the plan limits websites',async()=>{
  await assert.rejects(add('two'),/1 website/);const o=await pay('biashara',12);assert.equal(o.amount,12000);const before=days((await plan()).until);await hook('charge.success',{reference:o.reference,amount:1200000});
  const p=await plan();assert.equal(p.plan,'biashara');const left=before-14;assert.ok(Math.abs(days(p.until)-(14+left*500/1200+365.25))<2,days(p.until));
  await add('two');await assert.rejects(pay('duka'),/Duka has 1 website and you have 2/);
  await hook('refund.processed',{transaction_reference:o.reference,amount:'600000',status:'processed'});assert.equal((await plan(o.reference)).order,'paid');
  for(let i=0;i<2;i++)await hook('refund.processed',{transaction_reference:o.reference,amount:'1200000',status:'processed'});const r=await plan(o.reference);assert.equal(r.order,'refunded');assert.ok(days(r.until)<30);
  await hook('charge.success',{reference:o.reference,amount:1200000});assert.equal((await plan(o.reference)).order,'refunded');
});
test('counting goes on for seven days after the time ends, then stops, and starts again',async()=>{
  await db.query('delete from kiti.billing');await age(18);assert.equal((await plan()).state,'late');assert.equal(await visit(),true);
  await age(22);assert.equal((await plan()).state,'stopped');assert.equal(await visit(),false);assert.ok((await call(db,'stats',{p_site:site,p_from:new Date(Date.now()-day).toISOString(),p_to:new Date(Date.now()+1e4).toISOString()},OWNER)).now.visits>0);
  const o=await pay('biashara');await hook('charge.success',{reference:o.reference,amount:120000});assert.equal(await visit(),true);assert.ok(days((await plan()).until)>27);
  await age(400,OTHER);await add('boss',OTHER);const [b]=await call(db,'my_sites',{},OTHER);assert.equal(await visit(b.key,'boss.co.ke'),true);assert.equal((await plan(null,OTHER)).state,'free');
});
test('strangers and customers cannot give themselves time',async()=>{
  for(const [f,a] of [['admin_set_plan',{p_user:OWNER,p_plan:'agency',p_until:new Date(Date.now()+9e9).toISOString()}],['admin_billing',{}]]){await assert.rejects(call(db,f,a,OWNER),/Not found/,f);await assert.rejects(call(db,f,a),/permission denied/,f)}
  for(const f of ['my_plan','start_payment'])await assert.rejects(call(db,f,f==='my_plan'?{}:{p_plan:'duka',p_months:1}),/permission denied/);
  for(const m of [0,2,-1,null])await assert.rejects(pay('biashara',m),/Choose a plan/);await assert.rejects(pay('free'),/Choose a plan/);
  for(const role of ['anon','authenticated'])for(const q of ['select * from kiti.orders','select * from kiti.billing',`select kiti.add_time('${OWNER}','agency',12)`])await assert.rejects(db.transaction(async x=>{await x.exec('set local role '+role);await x.query(q)}),/permission denied/);
  await call(db,'admin_set_plan',{p_user:OWNER,p_plan:'agency',p_until:new Date(Date.now()+90*day).toISOString()},OTHER);assert.equal((await plan()).plan,'agency');
  for(let i=0;i<20;i++)await pay('agency').catch(()=>0);await assert.rejects(pay('agency'),/Too many/);
  await db.query('delete from auth.users where id=$1',[OWNER]);assert.ok((await call(db,'admin_billing',{},OTHER)).total>0);
});
