import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import zlib from 'node:zlib';
import {blocked,check,isPublic,read,verdict} from '../lib/check.mjs';
const line=(k='k1',x='')=>`<html><head><script defer data-site="${k}" src="https://www.kiti.co.ke/k.js"${x}></script></head></html>`;
test('says what is on the page',()=>{
  const t=(h,want,head)=>assert.equal(verdict(h,'k1',head),want,h.slice(0,90));
  t(line(),'ok');t("<SCRIPT src='https://www.kiti.co.ke/k.js?v=2' data-site=k1></SCRIPT>",'ok');t(line('k1',' data-consent="wait"'),'consent');
  t(`<!-- ${line()} -->`,'missing');t('<p>k1</p>','missing');t(line('k12'),'otherkey');t(line('YOUR-KEY'),'placeholder');t('<script src="https://www.kiti.co.ke/k.js"></script>','nokey');
  t('<script src="/disk.js" data-site="k1"></script>','missing');t('<script>s.src="https://www.kiti.co.ke/k.js";s.setAttribute("data-site","k1")</script>','later');t('<script src="https://www.googletagmanager.com/gtm.js?id=GTM-1"></script>','manager');
  t(line(),'policy',{'content-security-policy':"script-src 'self'"});t(line(),'ok',{'content-security-policy':"default-src 'self' https://www.kiti.co.ke"});
});
test('security policies',()=>{assert.equal(blocked(''),false);assert.equal(blocked("frame-ancestors 'none'"),false);assert.equal(blocked('script-src https:; connect-src *'),false);assert.equal(blocked("script-src https:; connect-src 'self'"),true)});
test('never reaches private machines',async()=>{
  for(const ip of ['127.0.0.1','10.1.2.3','169.254.169.254','172.20.0.1','192.168.1.1','100.100.0.1','0.0.0.0','::1','::ffff:127.0.0.1','::ffff:7f00:1','fd00::1','fe80::1','64:ff9b::a00:1','2002:7f00:1::','x'])assert.equal(isPublic(ip),false,ip);
  for(const ip of ['41.90.64.10','8.8.8.8','2606:4700::1111'])assert.equal(isPublic(ip),true,ip);
  for(const d of ['localhost','127.0.0.1','[::1]'])assert.equal((await read(d)).code,'nodomain',d);
});
test('opens the website and follows moves on it',async()=>{
  const s=http.createServer((q,r)=>{const u=q.url;if(u==='/')return r.writeHead(301,{location:'/home'}).end();if(u==='/home')return r.writeHead(200,{'content-encoding':'gzip'}).end(zlib.gzipSync(line()));if(u==='/away')return r.writeHead(302,{location:'https://other.example/'}).end();if(u==='/loop')return r.writeHead(302,{location:'/loop'}).end();if(u==='/wall')return r.writeHead(403).end('no');if(u==='/big'){r.writeHead(200);return r.end(line()+'x'.repeat(3e6))}r.writeHead(200).end('hi')});
  await new Promise(y=>s.listen(0,'127.0.0.1',y));const port=s.address().port,go=p=>check('shop.example','k1',{ports:true,starts:[`http://shop.example:${port}${p}`],lookup:(h,o,cb)=>o.all?cb(null,[{address:'127.0.0.1',family:4}]):cb(null,'127.0.0.1',4)});
  assert.deepEqual(await go('/'),{code:'ok'});assert.deepEqual(await go('/away'),{code:'moved',to:'other.example'});assert.deepEqual(await go('/loop'),{code:'unreachable'});assert.deepEqual(await go('/wall'),{code:'refused',status:403});assert.deepEqual(await go('/big'),{code:'ok'});assert.deepEqual(await go('/x'),{code:'missing'});s.close();
});
