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
  for(const [fn,a] of [['site_setup',{p_site:site}],['delete_site',{p_site:site,p_domain:'shop.co.ke'}],['set_paystack_secret',{p_site:site,p_secret:''}]]){await assert.rejects(call(db,fn,a,OTHER),/Not found/,fn);await assert.rejects(call(db,fn,a),/permission denied/,fn)}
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
test('Paystack messages are checked, linked and never counted twice',async()=>{
  const secret='whsec_testtesttesttest';await assert.rejects(call(db,'set_paystack_secret',{p_site:site,p_secret:'sk_live_abcdefghijkl'},OWNER),/whsec_/);await call(db,'set_paystack_secret',{p_site:site,p_secret:secret},OWNER);assert.equal((await call(db,'site_setup',{p_site:site},OWNER)).paystack,true);const now=Math.floor(Date.now()/1000),iso=s=>new Date((now+s)*1000).toISOString();
  const hook=(event,data,{at=now,s=secret}={})=>{const body=JSON.stringify({event,data:{domain:'live',...data}});return call(db,'paystack_event',{p_key:key,p_payload:body,p_signature:`t=${at},v1=whk_old:${'0'.repeat(128)},v1=whk_1:${crypto.createHmac('sha512',s).update(at+'.'+body).digest('hex')}`})};
  const m=()=>call(db,'money',range,OWNER),customer={customer_code:'CUS_1'};
  assert.equal(await hook('charge.success',{},{s:'whsec_wrongwrongwrong'}),401);assert.equal(await hook('charge.success',{},{at:now-900}),401);
  // Metadata can be an object, text or the number 0. Paystack repeats messages, and test payments do not count.
  const one={id:1,reference:'ref_one',amount:450000,currency:'KES',metadata:JSON.stringify({kiti_visitor_id:id(1),kiti_session_id:id(1)}),plan:{},paid_at:iso(-50),customer};for(let i=0;i<2;i++)assert.equal(await hook('charge.success',one),200);assert.equal(await hook('charge.success',{...one,reference:'t1',domain:'test'}),200);
  let r=await call(db,'stats',range,OWNER);assert.equal(r.now.revenue,4500);assert.equal(r.groups.source[0].revenue,4500);
  // No metadata: the visitor comes back with the reference in the address, before or after Paystack's message.
  await hook('charge.success',{reference:'ref_two',amount:100000,currency:'KES',metadata:0,plan:{},paid_at:iso(-40),customer});assert.equal((await call(db,'stats',range,OWNER)).unlinked,1000);await send(2,2,{path:'/thanks',payref:'ref_two'});assert.equal((await call(db,'stats',range,OWNER)).unlinked,0);
  const plan={plan_code:'PLN_1',interval:'quarterly',amount:900000,currency:'KES'};await send(2,2,{path:'/thanks',payref:'ref_sub'});
  await hook('subscription.create',{subscription_code:'SUB_1',status:'active',plan,customer,created_at:iso(-20)});await hook('charge.success',{reference:'ref_sub',amount:900000,currency:'KES',metadata:0,plan,customer,paid_at:iso(-25)});await hook('charge.success',{reference:'ref_sub2',amount:900000,currency:'KES',metadata:0,plan,customer,paid_at:iso(-10)});
  let x=await m();assert.equal(x.mrr,3000);assert.equal(x.arr,36000);assert.equal(x.new,1);assert.equal(x.split.renewal,9000);assert.equal(x.by_source[0].source,'Google');assert.equal(x.recent.filter(p=>p.source==='Google').length,3);
  await hook('refund.processed',{transaction_reference:'ref_one',refund_reference:'9',amount:'50000',currency:'KES'});await hook('subscription.disable',{status:'complete',plan,customer});await hook('subscription.create',{status:'active',plan,customer,created_at:iso(-20)});x=await m();assert.equal(x.mrr,0);assert.equal(x.canceled,1);assert.equal(x.split.refund,-500);
  for(const fn of ['stripe_event'])await assert.rejects(call(db,fn,{p_key:key,p_payload:'{}',p_signature:''},OWNER),/permission denied/);
});
test('a payment secret can be saved and used but never read back',async()=>{
  const secret='whsec_neverreadback12345',s=await call(db,'create_site',{p_name:'Vault',p_domain:'vault.co.ke',p_timezone:'Africa/Nairobi',p_currency:'KES'},OWNER);await call(db,'set_paystack_secret',{p_site:s,p_secret:secret},OWNER);
  const seen=[];for(const [f,a] of [['site_setup',{p_site:s}],['my_sites',{}],['me',{}],['admin_overview',{}],['admin_site',{p_site:s}],['money',{p_site:s,p_from:from,p_to:to}]])for(const u of [OWNER,OTHER,''])seen.push(JSON.stringify(await call(db,f,a,u).catch(e=>e.message)));
  seen.push(await call(db,'set_paystack_secret',{p_site:s,p_secret:'sk_live_wrongkind123'},OWNER).catch(e=>e.message));assert.ok(!/neverreadback|wrongkind/.test(seen.join()));
  for(const u of [OTHER,''])await assert.rejects(call(db,'set_paystack_secret',{p_site:s,p_secret:secret},u));
  for(const role of ['anon','authenticated'])for(const t of ['vault.secrets','vault.decrypted_secrets','kiti.sites'])await assert.rejects(db.transaction(async x=>{await x.exec('set local role '+role);await x.query('select * from '+t)}),/permission denied/);
  await db.query('delete from kiti.sites where id=$1',[s]);assert.equal((await db.query("select count(*)::int n from vault.secrets where name like '%'||$1",[s])).rows[0].n,0);
});
test('only the listed functions are open, and tables are closed',async()=>{
  const open=async r=>(await db.query("select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and has_function_privilege($1,p.oid,'execute') order by 1",[r])).rows.map(x=>x.proname);
  assert.deepEqual(await open('anon'),['billing_event','collect','contacts','funnel','funnels','goal_detail','insights','journey','kiti_now','learned','live','mail_choices','mail_done','mail_take','money','pages','paystack_event','set_mail_choices','shared_globe','shared_site','stats','traffic','visitor_card','visits']);
  assert.equal((await db.query("select count(*)::int n from pg_proc p where p.pronamespace='kiti'::regnamespace and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute'))")).rows[0].n,0);
  assert.equal((await db.query("select count(*)::int n from pg_proc p where p.pronamespace in ('public'::regnamespace,'kiti'::regnamespace) and p.prosecdef and coalesce(array_to_string(p.proconfig,','),'') not like '%search_path=%'")).rows[0].n,0);
  assert.equal((await db.query("select count(*)::int n from pg_class c where c.relnamespace='kiti'::regnamespace and c.relkind='r' and not c.relrowsecurity")).rows[0].n,0);
});
test('people edit and delete only what is theirs',async()=>{
  const BOSS='77777777-7777-4777-8777-777777777777',PAL='66666666-6666-4666-8666-666666666666';await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'chief@example.test',now()),($2,'pal@example.test',now())",[BOSS,PAL]);await db.exec("insert into kiti.admins values('chief@example.test')");
  const make=(o,d)=>call(db,'create_site',{p_name:'S',p_domain:d,p_timezone:'Africa/Nairobi',p_currency:'KES'},o),a=await make(OWNER,'a.co.ke'),b=await make(PAL,'b.co.ke'),keyOf=async i=>(await db.query('select key from kiti.sites where id=$1',[i])).rows[0].key,ka=await keyOf(a),kb=await keyOf(b);
  const go=(k,h,v,x={})=>call(db,'collect',{p:{key:k,host:h,vid:id(v),sid:id(v),kind:'page',path:'/',country:'KE',region:'Kisumu',city:'Kisumu',...x}}),count=async(t,i)=>(await db.query(`select count(*)::int n from kiti.${t} where site_id=$1`,[i])).rows[0].n;
  for(const v of [301,302,303])await go(ka,'a.co.ke',v);await go(ka,'a.co.ke',301,{kind:'goal',name:'call_click'});await go(kb,'b.co.ke',401);
  // Someone else's website: nothing works, whatever is tried.
  for(const u of [PAL,''])for(const [f,x] of [['delete_visits',{p_site:a,p_ids:[id(301)]}],['delete_contacts',{p_site:a,p_ids:[1]}],['clear_data',{p_site:a,p_domain:'a.co.ke',p_from:from,p_to:to}],['edit_site',{p_site:a,p_name:'x',p_domain:'evil.com'}],['admin_add_site',{p_email:'pal@example.test',p_name:'x',p_domain:'x.co.ke'}],['admin_delete_users',{p_ids:[OWNER]}],['admin_overview',{}],['edit_funnel',{p_site:a,p_id:a,p_name:'x',p_steps:[{type:'page',value:'/'},{type:'page',value:'/a'}]}]])await assert.rejects(call(db,f,x,u),/Not found|permission denied/,f);
  assert.equal(await call(db,'delete_sites',{p_ids:[a]},PAL),0);await assert.rejects(call(db,'delete_sites',{p_ids:[a]}),/permission denied/);
  // A visit of another website cannot be removed through your own.
  assert.equal(await call(db,'delete_visits',{p_site:b,p_ids:[id(301)]},PAL),0);assert.equal(await count('sessions',a),3);
  await assert.rejects(call(db,'edit_site',{p_site:b,p_name:'x',p_domain:'b.co.ke',p_owner:'owner@example.test'},PAL),/Not found/);
  const c=await call(db,'contacts',{p_site:a,p_from:from,p_to:to},OWNER);assert.equal(c.total,1);assert.equal(await call(db,'delete_contacts',{p_site:a,p_ids:[c.rows[0].id]},OWNER),1);assert.equal((await db.query('select goals from kiti.sessions where site_id=$1 and id=$2',[a,id(301)])).rows[0].goals,0);
  await db.query("insert into kiti.payments(site_id,external_id,amount,currency,kind,visitor_id,session_id) values($1,'p1',10,'KES','one_time',$2,$2)",[a,id(302)]);
  assert.equal(await call(db,'delete_visits',{p_site:a,p_ids:[id(302)]},OWNER),1);assert.equal((await db.query("select session_id from kiti.payments where external_id='p1'")).rows[0].session_id,null);
  await assert.rejects(call(db,'clear_data',{p_site:a,p_domain:'wrong',p_from:from,p_to:to},OWNER),/does not match/);
  assert.deepEqual(await call(db,'clear_data',{p_site:a,p_domain:'a.co.ke',p_from:from,p_to:to,p_payments:true},OWNER),{visits:2,payments:1,more:false});assert.equal(await count('events',a),0);assert.equal(await count('sessions',b),1);
  // The super admin adds, moves and deletes. Moving a website drops the old owner's link and payment secret.
  const n=await call(db,'admin_add_site',{p_email:'PAL@example.test',p_name:'New',p_domain:'https://www.new.co.ke/x'},BOSS);assert.equal((await call(db,'my_sites',{},PAL)).length,2);await assert.rejects(call(db,'admin_add_site',{p_email:'no@one.test',p_name:'',p_domain:'q.co.ke'},BOSS),/No account/);
  await call(db,'set_paystack_secret',{p_site:n,p_secret:'whsec_movingaway12345'},PAL);await call(db,'update_site',{p_site:n,p_name:'New',p_timezone:'Africa/Nairobi',p_currency:'KES',p_kpi:'contact',p_share:true},PAL);await call(db,'edit_site',{p_site:n,p_name:'Moved',p_domain:'new.co.ke',p_owner:'owner@example.test'},BOSS);
  const m=(await db.query('select owner_id,share_token from kiti.sites where id=$1',[n])).rows[0];assert.deepEqual([m.owner_id,m.share_token],[OWNER,null]);assert.equal((await call(db,'site_setup',{p_site:n},OWNER)).paystack,false);
  assert.ok((await call(db,'admin_overview',{},BOSS)).users.every(u=>u.id));assert.equal(await call(db,'admin_delete_users',{p_ids:[BOSS]},BOSS),0);assert.equal(await call(db,'delete_sites',{p_ids:[a,n]},BOSS),2);
  // Closing an account needs a password typed in the last ten minutes.
  const now=Math.floor(Date.now()/1000),claim=t=>JSON.stringify({amr:[{method:'password',timestamp:t}]}),bye=(e,k,u=PAL)=>call(db,'delete_account',{p_email:e},u,k);
  await assert.rejects(bye('pal@example.test',''),/password again/);await assert.rejects(bye('pal@example.test',claim(now-3600)),/password again/);await assert.rejects(bye('x@example.test',claim(now)),/does not match/);await assert.rejects(bye('chief@example.test',claim(now),BOSS),/super admin/);
  await bye('pal@example.test',claim(now));assert.equal((await db.query('select count(*)::int n from kiti.sites where owner_id=$1',[PAL])).rows[0].n,0);
  await db.query("delete from kiti.admins where email='chief@example.test'");await db.query('delete from auth.users where id=$1',[BOSS]);
});
test('the footer counter gives totals only, and only for kiti.co.ke',async()=>{
  let n=await call(db,'kiti_now');assert.deepEqual([n.people,n.places,n.minutes.length],[0,[],30]);
  await db.query("insert into kiti.sites(key,owner_id,name,domain) values('kitihome',$1,'Kiti','kiti.co.ke')",[OWNER]);
  const go=(v,x)=>call(db,'collect',{p:{key:'kitihome',host:'www.kiti.co.ke',vid:id(v),sid:id(v),kind:'page',path:'/',country:'KE',region:'Nairobi',...x}});
  await go(90);await go(90,{path:'/docs'});await go(91);await go(92,{country:'UG',region:'Kampala'});n=await call(db,'kiti_now');
  assert.equal(n.people,3);assert.equal(n.minutes.reduce((a,b)=>a+b),3);assert.deepEqual(n.places,[{n:2,region:'Nairobi',country:'KE'},{n:1,region:'',country:'UG'}]);assert.deepEqual(Object.keys(n).sort(),['minutes','people','places']);
  await db.query("delete from kiti.sites where key='kitihome'");
});
test('deleting a website removes its data',async()=>{await assert.rejects(call(db,'delete_site',{p_site:site,p_domain:'x'},OWNER),/does not match/);await call(db,'delete_site',{p_site:site,p_domain:'shop.co.ke'},OWNER);for(const t of ['kiti.sessions','kiti.events','kiti.payments','kiti.subscriptions','vault.secrets'])assert.equal((await db.query(`select count(*)::int n from ${t}${t==='vault.secrets'?" where name<>'kiti_mail_key'":''}`)).rows[0].n,0,t)});
