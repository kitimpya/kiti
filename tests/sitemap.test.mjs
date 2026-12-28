import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url)),ico=read('public/favicon.ico');
test('the search icon has 16, 32 and 48 pixel versions, and its address never changes',()=>{
  assert.deepEqual(Array.from({length:ico.readUInt16LE(4)},(_,i)=>ico[6+i*16]).sort((a,b)=>a-b),[16,32,48]);const meta=read('lib/meta.ts').toString();
  for(const f of ['favicon.ico','favicon-96.png','favicon-192.png','icon.svg','apple-touch-icon.png']){assert.ok(meta.includes(`'/${f}'`),f);assert.ok(fs.existsSync(new URL('../public/'+f,import.meta.url)),f)}
  // Next.js would add a changing code to the address of icons kept in /app.
  for(const f of ['favicon.ico','icon.svg','apple-icon.png'])assert.ok(!fs.existsSync(new URL('../app/'+f,import.meta.url)),f);
});
