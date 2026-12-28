import test from 'node:test';import assert from 'node:assert/strict';import {rangeOf,startOf} from '../lib/period.mjs';import {toCsv,pct,advice} from '../lib/words.mjs';
const now=Date.parse('2026-12-28T12:00:30Z'),C='2026-01-01T00:00:00Z',r=(p,tz='Africa/Nairobi')=>rangeOf(p,tz,C,now);
test('days begin at local midnight',()=>{
  assert.deepEqual(r({id:'today'}),['2026-12-27T21:00:00.000Z','2026-12-28T12:01:30.000Z','2026-12-26T21:00:00.000Z']);assert.deepEqual(r({id:'today',back:1}),['2026-12-26T21:00:00.000Z','2026-12-27T21:00:00.000Z','2026-12-25T21:00:00.000Z']);
  assert.equal(r({id:'7d'})[0],'2026-12-21T21:00:00.000Z');assert.equal(r({id:'custom',from:'2026-12-01',to:'2026-12-03'})[1],'2026-12-03T21:00:00.000Z');assert.equal(r({id:'custom',from:'2026-12-01',to:'2026-12-03',back:1})[0],'2026-11-27T21:00:00.000Z');
  assert.equal(new Date(startOf('2026-03-29','Europe/London')).toISOString(),'2026-03-29T00:00:00.000Z');assert.equal(new Date(startOf('2026-03-30','Europe/London')).toISOString(),'2026-03-29T23:00:00.000Z');assert.equal(new Date(startOf('2026-11-02','America/New_York')).toISOString(),'2026-11-02T05:00:00.000Z');
});
test('numbers and files',()=>{assert.equal(pct(3,49),'6.12%');assert.equal(pct(1,2),'50%');assert.equal(pct(0,0),'0%');assert.equal(pct(10,100),'10%');assert.equal(toCsv(['a'],[['=1'],[-2]]),"\ufeffa\r\n'=1\r\n-2\r\n");assert.match(advice({now:{visitors:49,conversions:3},groups:{},kpi:'contact'})[0],/starts at 100/)});
