import test from 'node:test';import assert from 'node:assert/strict';import {add,clock,left,nameOf} from '../lib/wait.mjs';
test('each new email needs a longer wait',()=>{let l=[],t=1e12;const E='a@b.c';assert.equal(left(l,E,t),0);
  for(const w of [60,120,300]){l=add(l,E,t);assert.equal(left(l,E,t),w);assert.equal(left(l,' A@B.c ',t+1000),w-1);assert.equal(left(l,'other@b.c',t),0);t+=w*1000;assert.equal(left(l,E,t),0)}
  l=add(l,E,t);assert.equal(left(l,E,t),3600-480);assert.equal(left(l,E,t+3120e3),0);assert.doesNotMatch(JSON.stringify(l),/@/)});
test('one device cannot send to many addresses, and bad storage does no harm',()=>{let l=[];for(let i=0;i<10;i++)l=add(l,`p${i}@b.c`,1e12+i*1000);assert.ok(left(l,'new@b.c',1e12+2e4)>3500);for(const x of [null,'x',{},[1,[2]],[['a',9e15]]])assert.equal(left(x,'a@b.c',1e12),0);assert.equal(clock(65),'1:05');assert.equal(clock(3600),'1 hour');assert.notEqual(nameOf('a@b.c'),nameOf('b@b.c'))});
