// Turns one message from the tracking script into one clean record. The visitor's internet address is never part of it.
import {brandOf,browserOf,deviceOf,osOf,whereFromLink} from './sources.mjs';import {whereFrom} from './county.mjs';
const BOT=/bot\b|bot\/|crawl|spider|slurp|preview|facebookexternalhit|lighthouse|headless|monitor|curl|wget|python|axios|node-fetch|gptbot|scrapy/i;
export const isBot=ua=>!ua||ua.length<20||BOT.test(ua);
const str=(v,n)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f<>]/g,' ').trim().slice(0,n):'';
const hide=v=>v.replace(/[^\s/=&]+(@|%40)[^\s/=&]+/gi,'[hidden]').replace(/\+?\d[\d -]{8,}\d/g,m=>m.replace(/\D/g,'').length>=10?'[hidden]':m);
function path(u){let p;try{p=decodeURI(u.pathname)}catch{p=u.pathname}p=hide(str(p,300))||'/';return p.length>1?p.replace(/\/+$/,'')||'/':p}
const LANG={en:'English',sw:'Swahili',fr:'French',ar:'Arabic',so:'Somali',am:'Amharic',zh:'Chinese',hi:'Hindi',es:'Spanish',de:'German',pt:'Portuguese',it:'Italian',ru:'Russian',nl:'Dutch',gu:'Gujarati'};
const whole=(v,a,b)=>Number.isFinite(v)?Math.min(b,Math.max(a,Math.round(v))):null;
/** Rough facts, put into wide groups at once. Exact values are not kept, so nobody can be recognised by them. */
export function facts(x,ua=''){
  if(!x||typeof x!=='object')x={};const w=whole(x.w,0,20000),l=str(x.l,12).toLowerCase().split('-')[0],n=/^(wifi|cellular) ?(\S*)$/.exec(str(x.n,24)),f={brand:brandOf(ua,str(x.m,60))};
  if(w)f.screen=w<380?'Small phone':w<640?'Phone':w<1024?'Tablet or small window':w<1600?'Laptop':'Large screen';if(/^[a-z]{2,3}$/.test(l))f.lang=LANG[l]||'Other';
  if(n)f.net=n[1]==='wifi'?'Wi-Fi':/2g|3g/.test(n[2])?'Slow mobile data':'Mobile data';f.battery=[,'Under 20%','20 to 50%','Over 50%'][x.b]||'';
  const s=whole(x.s,1,100),t=whole(x.t,1,120000);if(s)f.scroll=s;if(t)f.load=t;const c=whole(x.c,0,500),v=whole(x.v,0,3600);if(c)f.clicks=c;if(v)f.secs=v;return f;
}
/** "drill-20v" in a web address reads as "Drill 20v". The database does the same with the address of a product page. */
export const named=v=>{let s;try{s=decodeURIComponent(v)}catch{s=v}s=s.replace(/[-_+\s]+/g,' ').trim().slice(0,120);return s.charAt(0).toUpperCase()+s.slice(1)};
export function clean(raw,headers){
  if(!raw||typeof raw!=='object'||!['page','goal','ping'].includes(raw.kind))return null;
  const ua=headers.get('user-agent')||'';if(isBot(ua))return null;
  let url;try{url=new URL(raw.url)}catch{return null}if(!/^https?:$/.test(url.protocol))return null;
  // A browser says which website it is on. When it does, that must be the website in the message.
  const origin=headers.get('origin');if(origin&&origin!=='null'){let o='';try{o=new URL(origin).hostname}catch{}if(o!==url.hostname)return null}
  const e={key:str(raw.site,40),kind:raw.kind,vid:str(raw.vid,36),sid:str(raw.sid,36),host:url.hostname.toLowerCase(),path:path(url)};
  const x=facts(raw.x,ua);if(raw.kind==='ping')return {...e,...x};
  // Paystack sends customers back with ?trxref=X&reference=X.
  const ref=url.searchParams.get('trxref');if(ref&&ref===url.searchParams.get('reference')&&/^[A-Za-z0-9._=-]{4,100}$/.test(ref))e.payref=ref;
  if(raw.kind==='goal'){e.name=str(raw.name,64);const props={};if(raw.props&&typeof raw.props==='object'&&!Array.isArray(raw.props))for(const [k,v] of Object.entries(raw.props).slice(0,10)){const key=k.toLowerCase().replace(/[^a-z0-9_-]/g,'_').slice(0,64);if(key&&['string','number','boolean'].includes(typeof v))props[key]=key==='product'?named(str(String(v),160)):hide(str(String(v),255))}e.props=props}
  return {...e,...x,...whereFromLink({url:raw.url,referrer:str(raw.ref,500),userAgent:ua}),...whereFrom(headers),os:osOf(ua),device:deviceOf(ua),browser:browserOf(ua)};
}
