// Reads the front page of a customer's website and says whether Kiti's line is on it. Runs on the server only.
import dns from 'node:dns';import http from 'node:http';import https from 'node:https';import net from 'node:net';import zlib from 'node:zlib';
const MAX=2_000_000;
// Private and special addresses. The check must never reach machines inside the hosting network.
const BAD=new net.BlockList();
for(const [a,n] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]])BAD.addSubnet(a,n,'ipv4');
const GOOD6=new net.BlockList();GOOD6.addSubnet('2000::',3,'ipv6');for(const [a,n] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]])BAD.addSubnet(a,n,'ipv6');
export const isPublic=ip=>net.isIPv4(ip)?!BAD.check(ip,'ipv4'):net.isIPv6(ip)?GOOD6.check(ip,'ipv6')&&!BAD.check(ip,'ipv6'):false;
// Checks the address that is really used for the connection, so a name cannot change its mind in between.
const publicOnly=(host,o,cb)=>dns.lookup(host,{...o,all:true},(e,list)=>{if(e)return cb(e);const ok=list.filter(x=>isPublic(x.address));if(!ok.length)return cb(Object.assign(Error('not public'),{code:'ENOTFOUND'}));o.all?cb(null,ok):cb(null,ok[0].address,ok[0].family)});
const same=(host,domain)=>host===domain||host.endsWith('.'+domain);
function get(url,{lookup,ports},ms){return new Promise((yes,no)=>{
  if(!/^https?:$/.test(url.protocol)||(!ports&&url.port)||net.isIP(url.hostname.replace(/[[\]]/g,'')))return no(Object.assign(Error('address'),{code:'ENOTFOUND'}));
  const req=(url.protocol==='https:'?https:http).get(url,{lookup,agent:false,headers:{'User-Agent':'Mozilla/5.0 (compatible; KitiCheck/1.0; +https://www.kiti.co.ke/documentation#problems)',Accept:'text/html,application/xhtml+xml','Accept-Encoding':'gzip, br, identity','Accept-Language':'en'}},res=>{
    const enc=String(res.headers['content-encoding']||''),out=/gzip|deflate/.test(enc)?res.pipe(zlib.createUnzip()):/br/.test(enc)?res.pipe(zlib.createBrotliDecompress()):res,parts=[];let n=0;
    const end=()=>{clearTimeout(t);req.destroy();yes({status:res.statusCode||0,headers:res.headers,html:Buffer.concat(parts).toString('utf8')})};
    out.on('data',b=>{parts.push(b);if((n+=b.length)>MAX)end()});out.on('end',end);out.on('error',no);res.on('error',no)});
  const t=setTimeout(()=>req.destroy(Object.assign(Error('slow'),{code:'ETIMEDOUT'})),ms);req.on('error',e=>{clearTimeout(t);no(e)})})}
/** Opens the front page, following up to four moves on the same website. */
export async function read(domain,o={}){
  const opts={lookup:publicOnly,...o},until=Date.now()+12000;let last='';
  for(const start of o.starts||[`https://${domain}/`,`https://www.${domain}/`,`http://${domain}/`]){
    try{let url=new URL(start);
      for(let i=0;i<5;i++){const left=until-Date.now();if(left<300)throw Object.assign(Error('slow'),{code:'ETIMEDOUT'});
        const r=await get(url,opts,Math.min(8000,left));
        if(r.status>=300&&r.status<400&&r.headers.location){url=new URL(r.headers.location,url);if(!same(url.hostname.toLowerCase(),domain))return {code:'moved',to:url.hostname};continue}
        return {status:r.status,headers:r.headers,html:r.html}}
      return {code:'unreachable'}}
    catch(e){last=e.code||'';if(last==='ETIMEDOUT')return {code:'slow'}}
  }
  return {code:last==='ENOTFOUND'?'nodomain':'unreachable'};
}
const attr=(tag,name)=>{const m=new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,'i').exec(tag);return m?(m[1]??m[2]??m[3]??'').trim():null};
/** A security policy that names neither Kiti nor "any website" stops the script. */
export function blocked(policy,home='kiti.co.ke'){
  for(const one of String(policy||'').split(',')){const d=new Map(one.split(';').map(x=>x.trim().split(/\s+/)).filter(x=>x[0]).map(([k,...v])=>[k.toLowerCase(),v.map(y=>y.toLowerCase())]));
    const s=d.get('script-src-elem')||d.get('script-src')||d.get('default-src'),c=d.get('connect-src')||d.get('default-src'),open=v=>!v||v.some(y=>y==='*'||y==='https:'||y.includes(home));
    if(!(open(s)||s.some(y=>/^'(nonce-|sha\d|strict-dynamic)/.test(y)))||!open(c))return true}
  return false;
}
/** What the page says about Kiti: one short code the website turns into words. */
export function verdict(html,key,headers={}){
  const live=String(html).replace(/<!--[\s\S]*?-->/g,''),tags=live.match(/<script\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)||[],mine=tags.filter(t=>/\/k\.js(?:[?#]|$)/.test(attr(t,'src')||''));
  const hit=mine.find(t=>attr(t,'data-site')===key);
  if(hit){const meta=(live.match(/<meta\b[^>]*content-security-policy[^>]*>/i)||[])[0];if(blocked(headers['content-security-policy'])||(meta&&blocked(attr(meta,'content'))))return 'policy';return attr(hit,'data-consent')==='wait'?'consent':'ok'}
  if(mine.some(t=>attr(t,'data-site')))return mine.some(t=>/YOUR-KEY/i.test(attr(t,'data-site')||''))?'placeholder':'otherkey';
  if(mine.length)return 'nokey';
  if(live.includes(key)&&live.includes('/k.js'))return 'later';
  if(/googletagmanager\.com\/(gtm|ns)/.test(live))return 'manager';
  return 'missing';
}
export async function check(domain,key,o){const p=await read(domain,o);if(p.code)return {code:p.code,...(p.to?{to:p.to}:{})};const code=verdict(p.html,key,p.headers);
  // A login wall or a robot check shows a different page, so "missing" would be a guess.
  if(p.status>=400&&!['ok','consent','policy'].includes(code))return {code:'refused',status:p.status};return {code}}
