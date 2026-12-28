// Turns one message from the tracking script into one clean record. The visitor's internet address is never part of it.
import {browserOf,deviceOf,osOf,whereFromLink} from './sources.mjs';import {whereFrom} from './county.mjs';
const BOT=/bot\b|bot\/|crawl|spider|slurp|preview|facebookexternalhit|lighthouse|headless|monitor|curl|wget|python|axios|node-fetch|gptbot|scrapy/i;
export const isBot=ua=>!ua||ua.length<20||BOT.test(ua);
const str=(v,n)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f<>]/g,' ').trim().slice(0,n):'';
const hide=v=>v.replace(/[^\s/=&]+(@|%40)[^\s/=&]+/gi,'[hidden]').replace(/\+?\d[\d -]{8,}\d/g,m=>m.replace(/\D/g,'').length>=10?'[hidden]':m);
function path(u){let p;try{p=decodeURI(u.pathname)}catch{p=u.pathname}p=hide(str(p,300))||'/';return p.length>1?p.replace(/\/+$/,'')||'/':p}
export function clean(raw,headers){
  if(!raw||typeof raw!=='object'||!['page','goal','ping'].includes(raw.kind))return null;
  const ua=headers.get('user-agent')||'';if(isBot(ua))return null;
  let url;try{url=new URL(raw.url)}catch{return null}if(!/^https?:$/.test(url.protocol))return null;
  // A browser says which website it is on. When it does, that must be the website in the message.
  const origin=headers.get('origin');if(origin&&origin!=='null'){let o='';try{o=new URL(origin).hostname}catch{}if(o!==url.hostname)return null}
  const e={key:str(raw.site,40),kind:raw.kind,vid:str(raw.vid,36),sid:str(raw.sid,36),host:url.hostname.toLowerCase(),path:path(url)};
  if(raw.kind==='ping')return e;
  // Paystack sends customers back with ?trxref=X&reference=X.
  const ref=url.searchParams.get('trxref');if(ref&&ref===url.searchParams.get('reference')&&/^[A-Za-z0-9._=-]{4,100}$/.test(ref))e.payref=ref;
  if(raw.kind==='goal'){e.name=str(raw.name,64);const props={};if(raw.props&&typeof raw.props==='object'&&!Array.isArray(raw.props))for(const [k,v] of Object.entries(raw.props).slice(0,10)){const key=k.toLowerCase().replace(/[^a-z0-9_-]/g,'_').slice(0,64);if(key&&['string','number','boolean'].includes(typeof v))props[key]=hide(str(String(v),255))}e.props=props}
  return {...e,...whereFromLink({url:raw.url,referrer:str(raw.ref,500),userAgent:ua}),...whereFrom(headers),os:osOf(ua),device:deviceOf(ua),browser:browserOf(ua)};
}
