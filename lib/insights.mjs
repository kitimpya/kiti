import {COUNTIES,DAYS,goalName,hour,num,pct} from './words.mjs';
/** The steps on the way to buying, in order. */
export const STAGES=[['look','Only looked'],['pages','Looked around'],['product','Viewed a product'],['cart','Added to cart'],['checkout','Reached checkout'],['contact','Contacted you'],['order','Ordered']];
/** What the list of visits can be narrowed to. */
export const DID=[['contact','Contacted you'],['cart','Added to cart'],['checkout','Reached checkout'],['order','Ordered'],['look','Only looked']];
export const stageName=k=>STAGES.find(x=>x[0]===k)?.[1]||'Only looked';
export const NAMES={source:'Source',campaign:'Campaign',ad:'Ad',region:'County',city:'Town or city',os:'Phone or computer',brand:'Phone maker',browser:'Browser',screen:'Screen',net:'Internet',battery:'Battery',lang:'Language',speed:'Page speed',visitor:'New or returning',entry:'First page',hour:'Hour',day:'Day',product:'Product'};
export const label=(dim,v)=>dim==='hour'?hour(v):dim==='day'?DAYS[+v]||v:dim==='visitor'?(v==='New'?'First visit':'Came back'):dim==='entry'?pageName(v):v;
/** A page address in words. */
export function pageName(p=''){
  if(p==='/'||!p)return 'Home page';const m=/\/(?:products?|item)\/([^/]+)/.exec(p);if(m)return say(m[1]);
  const c=/\/(?:product-category|category|collections?)\/(?:.*\/)?([^/]+)$/.exec(p);if(c)return 'Category: '+say(c[1]);
  const k={'/cart':'Cart','/checkout':'Checkout','/shop':'Shop','/contact':'Contact page','/about':'About page','/search':'Search'}[p];return k||p;
}
const say=s=>{const x=s.replace(/[-_+]+/g,' ').trim();return x.charAt(0).toUpperCase()+x.slice(1)};
/** The low end of what the true rate could be, so 1 of 1 does not beat 60 of 900. */
export function sure(k,n){if(!n)return 0;const z=1.28,p=k/n,d=1+z*z/n;return Math.max(0,(p+z*z/2/n-z*Math.sqrt(p*(1-p)/n+z*z/4/n/n))/d)}
const NOT=/^(Outside Kenya|County not known|Place not known|Direct|Other)$/;
/** The value that brings contacts most often. Null while there is too little behind it. */
export function best(rows=[],dim=''){const ok=rows.filter(r=>r.visits>=20&&r.contacted>=2&&!(dim!=='source'&&NOT.test(r.val)));if(ok.length<1||rows.length<2)return null;return ok.sort((a,b)=>sure(b.contacted,b.visits)-sure(a.contacted,a.visits))[0]}
/** Plain advice for ads. Each line needs enough visits, and a clear gap to the usual rate. */
export function adAdvice({total:t,groups:g}){
  if(!t||t.visits<100||t.contacted<3)return [`${num(t?.visits||0)} ${t?.visits===1?'visit':'visits'} so far. Advice starts at 100 visits with 3 contacts, because small numbers mislead.`];
  const all=t.contacted/t.visits,usual=pct(t.contacted,t.visits),out=[],rate=r=>r.contacted/r.visits,good=(d,f=1.3)=>{const b=best(g[d],d);return b&&rate(b)>all*f&&sure(b.contacted,b.visits)>all*.9?b:null},weak=(d,n,f)=>(g[d]||[]).filter(r=>r.visits>=n&&rate(r)<all*f&&!NOT.test(r.val)).sort((a,b)=>b.visits-a.visits)[0];
  const c=good('region');if(c&&COUNTIES.has(c.val))out.push(`Visitors from ${c.val} contact you more often: ${pct(c.contacted,c.visits)}, against ${usual} for everyone. Try a small separate ad for that county.`);
  const h=good('hour');if(h)out.push(`${label('hour',h.val)} brings the most contacts for each visit: ${pct(h.contacted,h.visits)}. Make sure your phone is answered then, and show more ads at that hour.`);
  const os=(g.os||[]).filter(r=>r.visits>=30&&['Android','iPhone'].includes(r.val)).sort((a,b)=>rate(b)-rate(a));if(os.length===2&&rate(os[0])>rate(os[1])*1.5&&os[0].contacted>=3)out.push(`${os[0].val} users contact you more often than ${os[1].val} users (${pct(os[0].contacted,os[0].visits)} against ${pct(os[1].contacted,os[1].visits)}).${os[1].visits>=100?` Test your website on ${os[1].val==='iPhone'?'an iPhone':'an Android phone'}.`:''}`);
  const w=weak('source',100,.5);if(w)out.push(`${w.val} sent ${num(w.visits)} visits and only ${pct(w.contacted,w.visits)} contacted you. Check that ad or post before spending more.`);
  const e=weak('entry',60,.4);if(e)out.push(`${num(e.visits)} visits began on “${pageName(e.val)}” and few contacted you (${pct(e.contacted,e.visits)}). Put WhatsApp higher on that page, or send ads to another one.`);
  const slow=(g.speed||[]).find(r=>r.val==='Over 4 seconds');if(slow&&slow.visits>=30&&slow.visits/t.visits>.25)out.push(`The page took over 4 seconds to open for ${pct(slow.visits,(g.speed||[]).reduce((n,r)=>n+r.visits,0))} of measured visits. Smaller pictures would help most.`);
  if(t.cart>=5&&t.orders<t.cart*.2)out.push(`${num(t.cart)} visits added something to the cart and ${num(t.orders)} ordered. Show delivery cost and M-Pesa before the last step.`);
  return out.length?out:['Nothing stands out yet. Your counties, phones and hours do about equally well.'];
}
/** One visit as steps to draw: the stages with the time each was reached, and the pages and actions with the gaps between them. */
export function story(v){
  const got=new Map([['look',v.started_at]]),step=e=>({whatsapp_click:'contact',call_click:'contact',add_to_cart:'cart',added_to_cart:'cart',cart:'cart',checkout:'checkout',begin_checkout:'checkout',checkout_start:'checkout',initiate_checkout:'checkout',order:'order',order_placed:'order',ordered:'order',purchase:'order'})[e.name],mark=(k,t)=>{if(!got.has(k))got.set(k,t)};let pages=0;const rows=[];
  for(const e of v.events){const prod=/\/(products?|item)\/[^/]/.test(e.path);
    if(e.kind==='page'){if(++pages===2)mark('pages',e.at);if(prod)mark('product',e.at);if(/^(\/[a-z]{2})?\/checkout/.test(e.path))mark('checkout',e.at);const last=rows.at(-1);if(last?.kind==='page'&&last.path===e.path){last.times++;last.until=e.at;continue}rows.push({at:e.at,until:e.at,kind:'page',icon:/checkout/.test(e.path)?'checkout':/^\/cart/.test(e.path)?'cart':prod?'product':'page',title:pageName(e.path),path:e.path,more:'',times:1})}
    else{const k=step(e);if(k)mark(k,e.at);const p=e.props||{};rows.push({at:e.at,until:e.at,kind:'goal',icon:e.name==='whatsapp_click'?'whatsapp':e.name==='call_click'?'call':k||'goal',title:goalName(e.name),path:e.path,more:p.product||Object.entries(p).map(([a,b])=>`${a.replace(/_/g,' ')}: ${b}`).join(', '),times:1})}}
  for(const p of v.payments||[]){if(p.amount>0)mark('order',p.at);rows.push({at:p.at,until:p.at,kind:'pay',icon:'order',title:p.kind==='refund'?'Refund':'Paid',path:'',more:'',times:1,pay:p})}
  rows.sort((a,b)=>a.at.localeCompare(b.at));rows.forEach((r,i)=>{const w=i?(Date.parse(r.at)-Date.parse(rows[i-1].until))/1000:0;r.gap=w>=45?w:0});
  // The usual four steps are always drawn, so an empty one shows where people stop. Shop steps appear once reached.
  const always=['look','pages','contact'];if(got.has('product'))always.push('product');const stages=STAGES.filter(([k])=>always.includes(k)||got.has(k)).map(([k,n])=>({key:k,name:k==='look'?'Arrived':n,at:got.get(k)||''}));
  return {stages,rows};
}
const DIDS={pages2:'Opened a second page',pages4:'Opened 4 pages or more',product:'Looked at a product',category:'Opened a category',cart:'Added to cart',checkout:'Reached checkout',minute:'Stayed over a minute'};
/** A sign Kiti learned from, in words. "did=product" becomes "Looked at a product". */
export function signName(f){const i=f.indexOf('='),d=f.slice(0,i),v=f.slice(i+1);switch(d){case 'did':return DIDS[v]||v;case 'visitor':return v==='New'?'First visit':'Came back';case 'part':return v==='Night'?'At night':'In the '+v.toLowerCase();case 'day':return v==='Weekend'?'On a weekend':'On a weekday';case 'entry':return 'Began on '+pageName(v);case 'slow':return 'The page opened slowly';case 'battery':return 'Battery '+v.toLowerCase();case 'campaign':return 'Campaign '+v;default:return v}}
