import test from 'node:test';import assert from 'node:assert/strict';import {decide} from '../lib/verified.mjs';import {freshDb,call,OWNER,OTHER} from './db.mjs';
const site=(x={})=>({live:0,today:0,line_seen:false,line_gone_at:null,...x}),ago=h=>new Date(Date.now()-h*36e5).toISOString();
test('verified or not',()=>{for(const [want,code,x] of [['yes','ok'],['yes','consent'],['no','missing'],
  // Removed: older visits must not hide it.
  ['no','missing',{line_seen:true,today:50}],['no','missing',{line_seen:true,today:50,live:3,line_gone_at:ago(2)}],['yes','missing',{line_seen:true,today:9,line_gone_at:ago(30)}],['no','missing',{line_seen:true,line_gone_at:ago(30)}],
  ['yes','missing',{today:4}],['yes','manager',{today:4}],['no','manager'],['yes','later',{live:1}],['yes','refused',{today:1}],['no','refused'],['yes','unreachable',{live:1}],['no','unreachable',{today:9}],
  ['no','nodomain',{today:9}],['no','otherkey',{today:9,live:1}],['no','policy',{today:9}],['no','nokey',{live:2}],['no','moved',{today:9}],[null,'wait'],[null,'signin'],[null,'error']])assert.equal(decide(code,site(x)),want,code+JSON.stringify(x||{}))});
test('the last check is remembered, belongs to the owner, and is forgotten with a new address',async()=>{
  const db=await freshDb(),id=await call(db,'create_site',{p_name:'a',p_domain:'a.co.ke',p_timezone:'Africa/Nairobi',p_currency:'KES'},OWNER),mine=async()=>(await call(db,'my_sites',{},OWNER))[0],save=(c,s,u=OWNER)=>call(db,'save_check',{p_site:id,p_code:c,p_state:s},u);
  assert.equal((await mine()).check_state,null);await save('ok','yes');let m=await mine();assert.equal(m.check_state,'yes');assert.equal(m.line_seen,true);assert.ok(m.checked_at);await save('missing','no');m=await mine();assert.equal(m.check_state,'no');const gone=m.line_gone_at;assert.ok(gone);await save('missing','no');assert.equal((await mine()).line_gone_at,gone);await save('ok','yes');assert.equal((await mine()).line_gone_at,null);
  await assert.rejects(save('ok','yes',OTHER),/Not found/);await assert.rejects(call(db,'save_check',{p_site:id,p_code:'ok',p_state:'yes'}),/permission denied/);await assert.rejects(save('<b>','yes'),/Unknown/);await assert.rejects(save('ok',null),/Unknown/);
  await call(db,'edit_site',{p_site:id,p_name:'a',p_domain:'b.co.ke'},OWNER);m=await mine();assert.equal(m.check_state,null);assert.equal(m.line_seen,false);
});
