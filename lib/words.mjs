export const goalName=k=>({contact:'Contacted you',payment:'Paid',whatsapp_click:'WhatsApp tap',call_click:'Call tap',email_click:'Email tap',outbound:'Left to another site',download:'Download'}[k]||String(k).replace(/[_-]+/g,' ').replace(/^./,c=>c.toUpperCase()));
export const pct=(a,b)=>b?(a/b*100).toFixed(a/b<0.01&&a?2:1).replace(/\.?0+$/,'')+'%':'0%';
export const num=n=>Number(n||0)>=100000?Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(n):Number(n||0).toLocaleString('en');
export const cash=(n,c)=>{const v=Number(n||0);try{return Intl.NumberFormat('en',{style:'currency',currency:c,currencyDisplay:'code',notation:Math.abs(v)>=1e6?'compact':'standard',minimumFractionDigits:0,maximumFractionDigits:Math.abs(v)<100&&v%1?2:Math.abs(v)>=1e6?2:0}).format(v).replace(/\u00a0/g,' ')}catch{return c+' '+v}};
export const time=s=>{s=Math.round(Number(s||0));return s<60?s+'s':s<3600?Math.floor(s/60)+'m '+s%60+'s':Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m'};
export const ago=(t,now=Date.now())=>{const s=Math.max(0,Math.round((now-Date.parse(t))/1000));return s<10?'now':s<60?s+'s ago':s<3600?Math.floor(s/60)+'m ago':s<86400?Math.floor(s/3600)+'h ago':Math.floor(s/86400)+'d ago'};
export const country=c=>{if(!/^[A-Z]{2}$/.test(c))return c||'Unknown';try{return new Intl.DisplayNames(['en'],{type:'region'}).of(c)||c}catch{return c}};
export const flag=c=>/^[A-Z]{2}$/.test(c)?String.fromCodePoint(...[...c].map(x=>127397+x.charCodeAt(0))):'';
export const hour=h=>{const f=x=>`${x%12||12}${x<12?'am':'pm'}`;return `${f(+h)} to ${f((+h+1)%24)}`};
export const DAYS=['','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
export const person=id=>'Visitor '+String(id).slice(0,6).toUpperCase();
export const COUNTY_LIST="Baringo,Bomet,Bungoma,Busia,Elgeyo-Marakwet,Embu,Garissa,Homa Bay,Isiolo,Kajiado,Kakamega,Kericho,Kiambu,Kilifi,Kirinyaga,Kisii,Kisumu,Kitui,Kwale,Laikipia,Lamu,Machakos,Makueni,Mandera,Marsabit,Meru,Migori,Mombasa,Murang'a,Nairobi,Nakuru,Nandi,Narok,Nyamira,Nyandarua,Nyeri,Samburu,Siaya,Taita-Taveta,Tana River,Tharaka-Nithi,Trans Nzoia,Turkana,Uasin Gishu,Vihiga,Wajir,West Pokot".split(",");
export const COUNTIES=new Set(COUNTY_LIST);
export const countyFlag=r=>COUNTIES.has(r)?'/counties/'+r.toLowerCase().replace(/[^a-z]+/g,'-')+'.webp':'';
/** Plain advice. Says nothing until there is enough behind it. */
export function advice(s){
  const n=s.now.visitors,g=s.groups,all=n?s.now.conversions/n:0,out=[],rate=r=>r.visitors?r.conversions/r.visitors:0,what=goalName(s.kpi).toLowerCase();
  if(n<100)return [`${n} ${n===1?'visitor':'visitors'} in this period. Advice starts at 100, because small numbers mislead.`];
  const top=(g.source||[]).filter(r=>r.visitors>=30&&r.conversions>=3).sort((a,b)=>rate(b)-rate(a))[0];if(top&&rate(top)>all*1.2)out.push(`${top.val} brings your best visitors: ${pct(top.conversions,top.visitors)} ${what}, against ${pct(s.now.conversions,n)} overall. Put more effort there.`);
  for(const r of (g.source||[]).filter(r=>/ Ads$/.test(r.val)&&r.visitors>=50&&rate(r)<all*0.5).slice(0,2))out.push(`${r.val} sent ${num(r.visitors)} visitors and only ${r.conversions} ${what}. Check the ad and its page before spending more.`);
  const weak=(g.entry||[]).find(r=>r.visitors>=40&&!r.conversions);if(weak&&all>0)out.push(`${num(weak.visitors)} people started on ${weak.val} and none ${what}. Improve that page or send ads to another one.`);
  const ai=(g.channel||[]).find(r=>r.val==='AI');if(ai&&ai.visitors>=10)out.push(`AI assistants sent ${num(ai.visitors)} visitors. See which one under Sources.`);
  const phones=(g.os||[]).filter(r=>['Android','iPhone'].includes(r.val)&&r.visitors>=30).sort((a,b)=>rate(b)-rate(a));if(phones.length===2&&phones[0].conversions>=5&&rate(phones[0])>rate(phones[1])*1.5)out.push(`${phones[0].val} visitors do better than ${phones[1].val} visitors. Test your site on ${phones[1].val==='iPhone'?'an iPhone':'an Android phone'}.`);
  return out.length?out:['Nothing stands out yet. Check again when you have more visitors.'];
}
export function toCsv(head,rows){const cell=v=>{let s=v===null||v===undefined?'':typeof v==='object'?JSON.stringify(v):String(v);if(typeof v!=='number'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};return '\ufeff'+[head,...rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'}
