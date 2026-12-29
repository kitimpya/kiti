import test from 'node:test';import assert from 'node:assert/strict';import {freshDb,call,OWNER,OTHER} from './db.mjs';
const db=await freshDb(),id=n=>`${String(n).padStart(8,'0')}-0000-4000-8000-000000000000`,site=await call(db,'create_site',{p_name:'Shop',p_domain:'shop.co.ke',p_timezone:'Africa/Nairobi',p_currency:'KES'},OWNER).then(x=>x.id||x),key=(await db.query('select key from kiti.sites where id=$1',[site])).rows[0].key;
const send=(v,x={})=>call(db,'collect',{p:{key,host:'shop.co.ke',vid:id(v),sid:id(v),kind:'page',path:'/',source:'Direct',country:'KE',region:'Nairobi',city:'Nairobi',device:'phone',os:'Android',browser:'Chrome',...x}});
const range={p_site:site,p_from:new Date(Date.now()-864e5).toISOString(),p_to:new Date(Date.now()+6e4).toISOString()},pages=(x={},who=OWNER)=>call(db,'pages',{...range,...x},who);
test('pages: clicks, names, hiding and deleting belong to the owner',async()=>{
  await send(1,{path:'/product/drill'});await send(1,{kind:'ping',path:'/product/drill',clicks:4,secs:30});await send(1,{kind:'goal',name:'whatsapp_click',path:'/product/drill'});await send(2,{path:'/shop'});
  let d=await pages(),r=d.rows.find(x=>x.path==='/product/drill');assert.equal(d.total,2);assert.equal(r.clicks,4);assert.equal(r.secs,30);assert.equal(r.whatsapp,1);assert.equal((await pages({p_find:'dril'})).total,1);assert.equal((await pages({p_find:'%'})).total,0);
  for(const [f,a] of [['save_page',{p_path:'/shop',p_name:'x'}],['hide_pages',{p_paths:['/shop'],p_hidden:true}],['delete_pages',{p_paths:['/shop']}],['pages',{p_from:range.p_from,p_to:range.p_to}]]){await assert.rejects(call(db,f,{p_site:site,...a},OTHER),undefined,f);await assert.rejects(call(db,f,{p_site:site,...a}),undefined,f)}
  await call(db,'save_page',{p_site:site,p_path:'/shop',p_name:'My shop'},OWNER);assert.equal((await pages()).rows.find(x=>x.path==='/shop').name,'My shop');
  await call(db,'hide_pages',{p_site:site,p_paths:['/shop'],p_hidden:true},OWNER);d=await pages();assert.equal(d.total,1);assert.equal(d.hidden,1);
  await call(db,'delete_pages',{p_site:site,p_paths:['/product/drill']},OWNER);assert.equal((await pages()).total,0);
});
