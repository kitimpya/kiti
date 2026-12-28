// Approximate county from an internet address. The address is used in memory only: Kiti never stores, logs or returns it.
// IP Geolocation by DB-IP (https://db-ip.com), CC BY 4.0.
import {COUNTIES,PLACES,V4,V6} from './kenya-counties-data.mjs';
let v4,v6;
/** Reads the packed ranges into plain number arrays, a tenth of the memory of a list of lists. IPv4 fits 32 bits, the first half of IPv6 fits 64. */
function load(text,Box,to){const all=text.split(' '),from=new Box(all.length),till=new Box(all.length),place=new Uint16Array(all.length);let at=to('0');all.forEach((x,i)=>{const [gap,len,p]=x.split('.');at+=to(gap);from[i]=at;till[i]=at+to(len);place[i]=parseInt(p,36)});return {from,till,place}}
const small=s=>parseInt(s,36),big=s=>{let n=0n;for(const c of s)n=n*36n+BigInt(parseInt(c,36));return n};
function find({from,till,place},n){let lo=0,hi=from.length-1;while(lo<=hi){const m=(lo+hi)>>1;if(n<from[m])hi=m-1;else if(n>till[m])lo=m+1;else return PLACES[place[m]]}return null}
function parse4(s){const p=s.split('.');if(p.length!==4||p.some(x=>!/^\d{1,3}$/.test(x)||+x>255))return null;return p.reduce((n,x)=>n*256+Number(x),0)}
function parse6(s){if(!/^[0-9a-f:]+$/i.test(s)||s.split('::').length>2)return null;const [a,b]=s.split('::'),l=a?a.split(':'):[],r=b?b.split(':'):[];if(b===undefined?l.length!==8:l.length+r.length>7)return null;const all=[...l,...Array(8-l.length-r.length).fill('0'),...r];if(all.some(x=>!/^[0-9a-f]{1,4}$/i.test(x)))return null;return all.slice(0,4).reduce((n,x)=>n*65536n+BigInt(parseInt(x,16)),0n)}
/** The Kenyan county and town, or empty text. */
export function placeOf(address){const p=lookup(address);return p?{county:COUNTIES[p[0]],town:p[1]}:{county:'',town:''}}
/** A real public address, not one from inside a home or office network. */
export function isAddress(address){const s=String(address||'').trim().replace(/^::ffff:(?=\d+\.)/i,''),n=parse4(s);if(n!==null){const a=n>>>24,b=(n>>>16)&255;return !(a===0||a===10||a===127||a>=224||(a===100&&b>63&&b<128)||(a===169&&b===254)||(a===172&&b>15&&b<32)||(a===192&&b===168))}return parse6(s)!==null&&/^[23]/i.test(s)}
/** Reads "Nairobi County", "Nairobi City", "Elgeyo/Marakwet" or the official code KE-30. The codes follow the alphabet, like our list. */
export function countyNamed(name,code){const flat=v=>String(v||'').toLowerCase().replace(/\b(county|city|area)\b/g,'').replace(/[^a-z]/g,''),n=flat(name),hit=n&&COUNTIES.find(c=>flat(c)===n);if(hit)return hit;const m=/^KE-(\d{2})$/.exec(String(code||''));return m&&COUNTIES[Number(m[1])-1]||''}
export const addressOf=headers=>headers.get('cf-connecting-ip')||headers.get('x-real-ip')||(headers.get('x-forwarded-for')||'').split(',')[0].trim();
export const countyOf=a=>placeOf(a).county;
function lookup(address){
  const s=String(address||'').trim().replace(/^::ffff:(?=\d+\.)/i,'');
  const four=parse4(s);if(four!==null)return find(v4??=load(V4,Uint32Array,small),four);
  const six=parse6(s);return six===null?null:find(v6??=load(V6,BigUint64Array,big),six);
}
const COUNTRY=['cf-ipcountry','x-vercel-ip-country','cloudfront-viewer-country'];
const place=v=>{let s=v||'';try{s=decodeURIComponent(s)}catch{}return /^[\p{L}\p{M} .'’()-]{2,60}$/u.test(s)?s:''};
/** Where a request came from. Needs a host that adds the country (Cloudflare or Vercel). Kenyan counties and towns work anywhere. Towns elsewhere need the host's city header. */
export function whereFrom(headers){
  const ip=addressOf(headers);
  let country='';for(const h of COUNTRY){const v=(headers.get(h)||'').toUpperCase();if(/^[A-Z]{2}$/.test(v)&&v!=='XX'&&v!=='T1'){country=v;break}}
  const here=!country||country==='KE'?placeOf(ip):{county:'',town:''},county=here.county;if(!country&&county)country='KE';
  return {country,region:county||(country&&country!=='KE'?place(headers.get('cf-region')):''),city:county?here.town:place(headers.get('cf-ipcity')||headers.get('x-vercel-ip-city')||headers.get('cloudfront-viewer-city'))};
}
