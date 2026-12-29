import test from 'node:test';import assert from 'node:assert/strict';import {existsSync,statSync} from 'node:fs';import {ALWAYS,FRESH,TUNES,tidy} from '../lib/sounds.mjs';
test('every sound exists and is small',()=>{for(const [k] of TUNES){const f=`public/sounds/${k}.mp3`;assert.ok(existsSync(f),f);assert.ok(statSync(f).size<60_000,f)}});
test('broken saved choices never stop the sound',()=>{for(const x of [null,'x',5,{},{tune:'../x',volume:'loud',on:'all'}]){const t=tidy(x);assert.equal(t.tune,FRESH.tune);assert.equal(t.volume,FRESH.volume);assert.deepEqual(t.on,FRESH.on)}
  assert.deepEqual(tidy({visit:false,tune:'drop',volume:500,on:['call_click','call_click','<b>']}),{visit:false,tune:'drop',volume:100,on:['call_click']});assert.ok(ALWAYS.includes('whatsapp_click'))});
