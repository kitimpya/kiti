import test from 'node:test';import assert from 'node:assert/strict';import {freshDb,call,OWNER,OTHER} from './db.mjs';import {nick} from '../lib/nick.mjs';import {songOf,playerUrl} from '../lib/music.mjs';
const db=await freshDb(),id=n=>`${String(n).padStart(8,'0')}-0000-4000-8000-000000000000`,site=await call(db,'create_site',{p_name:'Shop',p_domain:'shop.co.ke',p_timezone:'Africa/Nairobi',p_currency:'KES'},OWNER),[{key}]=await call(db,'my_sites',{},OWNER);
const send=(v,x={})=>call(db,'collect',{p:{key,host:'shop.co.ke',vid:id(v),sid:id(v),kind:'page',path:'/secret-page',source:'Google Ads',campaign:'secret-campaign',country:'KE',region:'Kisumu',city:'Ahero',os:'Android',device:'Phone',...x}});
test('the globe link is off at first, belongs to the owner, and dies when it is turned off',async()=>{
  assert.deepEqual(await call(db,'globe_setup',{p_site:site},OWNER),{token:null,music:''});for(const f of ['globe_setup','set_globe_link']){const a=f==='globe_setup'?{p_site:site}:{p_site:site,p_on:true};await assert.rejects(call(db,f,a,OTHER),/Not found/);await assert.rejects(call(db,f,a),/permission denied/)}
  const t=await call(db,'set_globe_link',{p_site:site,p_on:true},OWNER);assert.match(t,/^[0-9a-f]{32}$/);assert.equal(await call(db,'set_globe_link',{p_site:site,p_on:true},OWNER),t);
  await send(1);await send(1,{kind:'goal',name:'whatsapp_click'});const g=await call(db,'shared_globe',{p_token:t});assert.equal(g.count,1);assert.equal(g.visitors[0].region,'Kisumu');
  // Nothing private may slip in.
  assert.ok(!/secret|Ahero|whatsapp|00000001|pages|goals/.test(JSON.stringify(g)),JSON.stringify(g));assert.deepEqual(Object.keys(g.visitors[0]).sort(),['country','device','last_at','os','region','source','started_at','visitor']);
  // It is not a key to the dashboard.
  await assert.rejects(call(db,'live',{p_site:site,p_share:t}),/Not found/);assert.equal(await call(db,'shared_site',{p_share:t}),null);await assert.rejects(call(db,'visitor_card',{p_site:site,p_visitor:id(1),p_share:t}),/Not found/);
  await call(db,'set_globe_link',{p_site:site,p_on:false},OWNER);for(const x of [t,'',null,'x','%'])assert.equal(await call(db,'shared_globe',{p_token:x}),null);assert.notEqual(await call(db,'set_globe_link',{p_site:site,p_on:true},OWNER),t);
});
test('the guess on the card comes from real visits, and waits until there are enough',async()=>{
  const card=v=>call(db,'visitor_card',{p_site:site,p_visitor:id(v)},OWNER);let c=await card(1);assert.equal(c.chance,null);assert.equal(c.did,true);assert.equal(c.visits,1);assert.equal(await card(999),null);
  for(let v=100;v<160;v++){const good=v<140;await send(v,{source:good?'Google Ads':'Facebook'});if(good){await send(v);if(v<120)await send(v,{kind:'goal',name:'call_click'})}}
  await send(200);await send(200);await send(201,{source:'Facebook'});const a=await card(200),b=await card(201);
  assert.equal(a.did,false);assert.equal(a.near,'source');assert.ok(a.chance>a.usual,JSON.stringify(a));assert.equal(b.near,'pages');assert.ok(b.chance<=a.chance);assert.ok(a.usual>.3&&a.usual<.4);assert.equal(a.worth,null);
});
test('names are friendly, steady and well mixed',()=>{assert.equal(nick(id(1)),nick(id(1)));assert.match(nick(id(5)),/^[A-Z][a-z]+ [A-Z][a-z]+$/);assert.ok(new Set(Array.from({length:3000},(_,i)=>nick(id(i)))).size>1050)});
test('music links: YouTube and YouTube Music only',async()=>{
  const v='dQw4w9WgXcQ',l='PLabcdefghij_K-12345';for(const [a,b] of [[`https://music.youtube.com/watch?v=${v}&si=x`,v],[`https://youtu.be/${v}?t=3`,v],[`www.youtube.com/watch?v=${v}&list=${l}`,v+','+l],[`https://www.youtube.com/watch?v=${v}&list=RD${v}`,v],[`https://music.youtube.com/playlist?list=${l}`,','+l],[`https://m.youtube.com/live/${v}`,v],[`https://youtube.com/shorts/${v}`,v]]){assert.equal(songOf(a),b,a);await call(db,'set_globe_music',{p_site:site,p_music:b},OWNER)}
  for(const x of ['','hello','https://evil.com/watch?v='+v,'https://youtube.com.evil.com/watch?v='+v,'javascript:alert(1)','https://youtube.com/@someone','https://youtu.be/short'])assert.equal(songOf(x),'',x);
  for(const x of ['x','https://youtu.be/'+v,v+'"><script>',v+',short'])await assert.rejects(call(db,'set_globe_music',{p_site:site,p_music:x},OWNER),/YouTube/);await assert.rejects(call(db,'set_globe_music',{p_site:site,p_music:v},OTHER),/Not found/);await assert.rejects(call(db,'set_globe_music',{p_site:site,p_music:v}),/permission denied/);
  assert.match(playerUrl(v),/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);assert.match(playerUrl(v,'https://www.kiti.co.ke'),/enablejsapi=1&origin=https%3A%2F%2Fwww\.kiti\.co\.ke/);assert.match(playerUrl(','+l),/embed\/videoseries\?.*list=PLabc/);
});
test('a website that moves to another account loses its shared link',async()=>{const t=(await call(db,'globe_setup',{p_site:site},OWNER)).token;assert.ok(await call(db,'shared_globe',{p_token:t}));await db.query('update kiti.sites set name=name, owner_id=owner_id');assert.ok(await call(db,'shared_globe',{p_token:t}));await db.query('update kiti.sites set owner_id=$1 where id=$2',[OTHER,site]);assert.equal(await call(db,'shared_globe',{p_token:t}),null)});
