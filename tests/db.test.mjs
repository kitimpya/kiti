import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {freshDb,call,OWNER,OTHER} from './db.mjs';
const db=await freshDb(),id=n=>`${String(n).padStart(8,'0')}-0000-4000-8000-000000000000`;
const site=await call(db,'create_site',{p_name:'Shop',p_domain:'https://www.shop.co.ke/x',p_timezone:'Africa/Nairobi',p_currency:'kes'},OWNER);
const [{key}]=await call(db,'my_sites',{},OWNER);
const send=(v,s,x={})=>call(db,'collect',{p:{key,host:'shop.co.ke',vid:id(v),sid:id(s),kind:'page',path:'/',source:'ChatGPT',channel:'AI',country:'KE',region:'Kisumu',os:'Android',...x}});
const from=new Date(Date.now()-864e5).toISOString(),to=new Date(Date.now()+6e4).toISOString(),range={p_site:site,p_from:from,p_to:to};
test('collects only for the right website',async()=>{
  assert.equal(await send(1,1),true);assert.equal(await send(1,1,{path:'/drill'}),true);assert.equal(await send(1,1,{kind:'goal',name:'whatsapp_click',props:{product:'drill'}}),true);
  assert.equal(await send(2,2,{source:'Google',channel:'Search',region:'Nairobi',host:'www.shop.co.ke'}),true);
  for(const bad of [{host:'evil.com'},{host:'notshop.co.ke'},{host:''},{key:'nope'},{sid:'x'},{kind:'zzz'},{kind:'goal',name:'Bad Name'},{vid:id(7)}])assert.equal(await send(1,1,bad),false,JSON.stringify(bad));
  assert.equal(await send(1,3),true);
});
test('stats add up',async()=>{
  const r=await call(db,'stats',range,OWNER);assert.equal(r.now.visitors,2);assert.equal(r.now.visits,3);assert.equal(r.now.pageviews,4);assert.equal(r.now.conversions,1);assert.equal(r.live,2);
  assert.deepEqual(r.groups.source.map(x=>[x.val,x.visitors,x.conversions]),[['ChatGPT',1,1],['Google',1,0]]);assert.equal(r.series.reduce((n,x)=>n+x.conversions,0),1);assert.equal(r.goals[0].val,'whatsapp_click');
  const f=await call(db,'stats',{...range,p_filters:{region:'Nairobi'}},OWNER);assert.equal(f.now.visitors,1);assert.equal((await call(db,'stats',{...range,p_filters:{page:'/drill'}},OWNER)).now.visits,1);
  assert.equal((await call(db,'goal_detail',{...range,p_goal:'whatsapp_click'},OWNER))[0].val,'drill');
});
test('live, visits, journey and funnel',async()=>{
  const l=await call(db,'live',{p_site:site},OWNER);assert.equal(l.count,2);assert.equal(l.minutes.length,30);assert.ok(l.recent.length>0);
  assert.equal((await call(db,'visits',{...range,p_limit:2},OWNER)).rows.length,2);const j=await call(db,'journey',{p_site:site,p_visitor:id(1)},OWNER);assert.equal(j.length,2);assert.equal(j[0].events.length,3);assert.equal(j[1].is_returning,true);
  const f=await call(db,'funnel',{...range,p_steps:[{type:'page',value:'/'},{type:'page',value:'/dr*'},{type:'goal',value:'whatsapp_click'}]},OWNER);assert.deepEqual(f.map(x=>x.visitors),[2,1,1]);
  await call(db,'save_funnel',{p_site:site,p_name:'Buy',p_steps:[{type:'page',value:'/'},{type:'goal',value:'x'}]},OWNER);assert.equal((await call(db,'funnels',{p_site:site},OWNER)).length,1);
  assert.equal((await call(db,'export_events',range,OWNER)).length,5);
});
test('strangers see nothing',async()=>{
  for(const uid of ['',OTHER])for(const [fn,a] of [['stats',range],['live',{p_site:site}],['visits',range],['money',range],['journey',{p_site:site,p_visitor:id(1)}],['funnels',{p_site:site}]])await assert.rejects(call(db,fn,a,uid),/Not found/,fn);
  for(const [fn,a] of [['site_setup',{p_site:site}],['delete_site',{p_site:site,p_domain:'shop.co.ke'}],['set_stripe_secret',{p_site:site,p_secret:''}]]){await assert.rejects(call(db,fn,a,OTHER),/Not found/,fn);await assert.rejects(call(db,fn,a),/permission denied/,fn)}
  assert.deepEqual(await call(db,'my_sites',{},OTHER),[]);await assert.rejects(db.transaction(async t=>{await t.exec('set local role anon');await t.query('select * from kiti.sites')}),/permission denied/);
  await assert.rejects(db.transaction(async t=>{await t.exec('set local role anon');await t.query("select kiti.readable(null,'')")}),/permission denied/);
});
test('a share link reads but cannot change',async()=>{
  const set=p_share=>call(db,'update_site',{p_site:site,p_name:'Shop',p_timezone:'Africa/Nairobi',p_currency:'KES',p_kpi:'contact',p_share},OWNER);
  await set(true);const share=(await call(db,'my_sites',{},OWNER))[0].share_token;assert.equal((await call(db,'shared_site',{p_share:share})).name,'Shop');assert.equal((await call(db,'stats',{...range,p_share:share})).now.visitors,2);
  await assert.rejects(call(db,'export_events',range,OTHER),/Not found/);await set(false);await assert.rejects(call(db,'stats',{...range,p_share:share}),/Not found/);assert.equal(await call(db,'shared_site',{p_share:''}),null);
});
test('a super admin sees every website, but only with a confirmed email',async()=>{
  for(const [fn,a] of [['admin_overview',{}],['admin_site',{p_site:site}],['admin_pause',{p_site:site,p_paused:true}]]){await assert.rejects(call(db,fn,a,OWNER),/Not found/);await assert.rejects(call(db,fn,a),/permission denied/)}
  await db.exec("insert into kiti.admins values('boss@example.test')");assert.equal((await call(db,'me',{},OTHER)).admin,false);await assert.rejects(call(db,'admin_overview',{},OTHER),/Not found/);
  await db.exec("update auth.users set email_confirmed_at=now() where email='boss@example.test'");assert.equal((await call(db,'me',{},OTHER)).admin,true);
  const o=await call(db,'admin_overview',{},OTHER);assert.equal(o.sites[0].owner,'owner@example.test');assert.equal(o.sites[0].live,2);assert.equal(o.users.length,2);assert.equal(o.days.length,30);assert.equal(o.days.at(-1).visitors+o.days.at(-2).visitors,2);assert.equal(o.contacts,1);assert.equal(o.sites[0].contacts,1);assert.equal((await call(db,'stats',range,OTHER)).now.visitors,2);
  await assert.rejects(call(db,'delete_site',{p_site:site,p_domain:'shop.co.ke'},OTHER),/Not found/);await call(db,'admin_pause',{p_site:site,p_paused:true},OTHER);assert.equal(await send(1,1),false);await call(db,'admin_pause',{p_site:site,p_paused:false},OTHER);assert.equal(await send(1,1),true);
  await db.exec('delete from kiti.admins');await assert.rejects(call(db,'stats',range,OTHER),/Not found/);
});
test('contacts show the page and the county',async()=>{
  const r=await call(db,'contacts',range,OWNER);assert.equal(r.whatsapp,1);assert.equal(r.calls,0);assert.deepEqual([r.rows[0].path,r.rows[0].region,r.rows[0].kind,r.rows[0].source],['/','Kisumu','whatsapp_click','ChatGPT']);assert.deepEqual(r.places,[{val:'Kisumu',calls:0,whatsapp:1}]);
  assert.equal((await call(db,'contacts',{...range,p_kind:'call_click'},OWNER)).total,0);await assert.rejects(call(db,'contacts',range,OTHER),/Not found/);
  for(const fn of ['create_api_key'])await assert.rejects(call(db,fn,{p_site:site,p_name:'x'},OWNER),/permission denied/);
});
test('visitors by channel',async()=>{const t=await call(db,'traffic',{...range,p_unit:'day'},OWNER);assert.equal(Object.values(t).reduce((n,x)=>n+(x.AI||0),0),1);await assert.rejects(call(db,'traffic',{...range,p_unit:'day'},OTHER),/Not found/)});
test('Stripe messages are checked, linked and never counted twice',async()=>{
  const secret='whsec_testtesttesttest';await call(db,'set_stripe_secret',{p_site:site,p_secret:secret},OWNER);const now=Math.floor(Date.now()/1000);
  const hook=(type,object,{at=now,created=now,s=secret}={})=>{const body=JSON.stringify({type,created,data:{object}});return call(db,'stripe_event',{p_key:key,p_payload:body,p_signature:`t=${at},v1=${crypto.createHmac('sha256',s).update(at+'.'+body).digest('hex')}`})};
  assert.equal(await hook('invoice.paid',{},{s:'whsec_wrongwrongwrong'}),400);assert.equal(await hook('invoice.paid',{},{at:now-900}),400);
  // The invoice arrives before the message that links it to a visitor.
  const inv={id:'in_1',currency:'kes',amount_paid:300000,billing_reason:'subscription_create',parent:{subscription_details:{subscription:'sub_1'}}};
  for(let i=0;i<2;i++)assert.equal(await hook('invoice.paid',inv),200);
  const sub=st=>({id:'sub_1',currency:'kes',status:st,items:{data:[{quantity:1,price:{unit_amount:300000,recurring:{interval:'month',interval_count:1}}}]}});
  await hook('customer.subscription.updated',sub('active'),{created:now});await hook('customer.subscription.created',sub('incomplete'),{created:now-60});
  await hook('checkout.session.completed',{mode:'subscription',subscription:'sub_1',currency:'kes',client_reference_id:id(2)+'_'+id(2)});
  let m=await call(db,'money',range,OWNER);assert.equal(m.mrr,3000);assert.equal(m.new,1);assert.equal(m.split.new,3000);assert.equal(m.by_source[0].source,'Google');assert.equal(m.history.at(-1).mrr,3000);assert.ok(m.recent.some(x=>x.amount===3000&&x.source==='Google'));
  await hook('customer.subscription.deleted',sub('canceled'),{created:now+1});m=await call(db,'money',range,OWNER);assert.equal(m.mrr,0);
  await hook('checkout.session.completed',{id:'cs_1',mode:'payment',payment_status:'paid',payment_intent:'pi_1',amount_total:5000,currency:'usd',metadata:{kiti_visitor_id:id(2)}});assert.deepEqual((await call(db,'stats',range,OWNER)).other_currencies,['USD']);
});
test('deleting a website removes its data',async()=>{await assert.rejects(call(db,'delete_site',{p_site:site,p_domain:'x'},OWNER),/does not match/);await call(db,'delete_site',{p_site:site,p_domain:'shop.co.ke'},OWNER);for(const t of ['kiti.sessions','kiti.events','kiti.payments','kiti.subscriptions','vault.secrets'])assert.equal((await db.query(`select count(*)::int n from ${t}`)).rows[0].n,0,t)});
