'use client';
import {useEffect,useRef,useState} from 'react';import {CheckCircleFillIcon,CommentIcon,CreditCardIcon,DeviceMobileIcon,EyeIcon,MegaphoneIcon,SearchIcon,XCircleIcon,type Icon} from '@primer/octicons-react';import {Mark} from './Bits';import {Mascot} from './Mascot';
type Step=[Icon,string,string];
type Row={name:string;visitors:number;sales:number;who:string;steps:Step[]};
const ROWS:Row[]=[
  {name:'Facebook',visitors:1240,sales:31000,who:'A visitor from Nakuru',steps:[[MegaphoneIcon,'Clicked a post','14:02'],[EyeIcon,'Opened the shop','14:02'],[XCircleIcon,'Left after 11 seconds','14:02']]},
  {name:'Google Ads',visitors:812,sales:412000,who:'A visitor from Kajiado',steps:[[MegaphoneIcon,'Clicked your ad','09:41'],[EyeIcon,'Looked at a welding machine','09:42'],[CommentIcon,'Tapped WhatsApp','09:46'],[CreditCardIcon,'Paid KES 32,000 by M-Pesa','11:15']]},
  {name:'Google',visitors:640,sales:288500,who:'A visitor from Kiambu',steps:[[SearchIcon,'Searched on Google','16:20'],[EyeIcon,'Looked at a cordless drill','16:21'],[DeviceMobileIcon,'Tapped Call','16:24'],[CreditCardIcon,'Paid KES 14,500','17:05']]},
  {name:'TikTok',visitors:534,sales:0,who:'A visitor from Nairobi',steps:[[MegaphoneIcon,'Clicked a video','20:11'],[EyeIcon,'Opened the home page','20:11'],[XCircleIcon,'Left after 6 seconds','20:11']]},
  {name:'ChatGPT',visitors:118,sales:126000,who:'A visitor from Mombasa',steps:[[CommentIcon,'Asked ChatGPT','10:30'],[EyeIcon,'Looked at a generator','10:31'],[CommentIcon,'Tapped WhatsApp','10:33'],[CreditCardIcon,'Paid KES 58,000','12:48']]}];
/** The home page example. It turns from visitors to sales once by itself, then only when someone presses. */
export function Try(){
  const [by,setBy]=useState<'visitors'|'sales'>('visitors'),[on,setOn]=useState('Google Ads'),[cheer,setCheer]=useState(0),touched=useRef(false),box=useRef<HTMLDivElement>(null);
  useEffect(()=>{const el=box.current;if(!el)return;let t=0;const o=new IntersectionObserver(([e])=>{if(e?.isIntersecting){o.disconnect();t=window.setTimeout(()=>{if(!touched.current){setBy('sales');setCheer(1)}},2600)}},{threshold:.35});o.observe(el);return()=>{o.disconnect();clearTimeout(t)}},[]);
  const order=[...ROWS].sort((a,b)=>b[by]-a[by]),top=order[0]!,pick=ROWS.find(r=>r.name===on)!,paid=pick.steps.length===4;
  const show=(k:'visitors'|'sales')=>{touched.current=true;setBy(k);if(k==='sales'&&by!==k)setCheer(c=>c+1)};
  return <div className="try" ref={box}><Mascot cheer={cheer}/>
    <div className="try-top"><p>Where they came from</p><div role="group" aria-label="Rank the sources by">{(['visitors','sales'] as const).map(k=><button key={k} aria-pressed={by===k} onClick={()=>show(k)}>{k==='visitors'?'Visitors':'Sales'}</button>)}</div></div>
    <div className="try-in"><ul className={by}>{ROWS.map(r=><li key={r.name} style={{transform:`translateY(${order.indexOf(r)*100}%)`}}><button aria-pressed={on===r.name} aria-label={`${r.name}: ${r.visitors.toLocaleString('en')} visitors, KES ${r.sales.toLocaleString('en')} in sales. Show one customer.`} onClick={()=>{touched.current=true;setOn(r.name)}}>
      <Mark name={r.name}/><span className="n">{r.name}</span><span className="b"><i style={{width:Math.max(r[by]?2:0,r[by]/top[by]*100)+'%'}}/></span><b>{by==='sales'?'KES '+r.sales.toLocaleString('en'):r.visitors.toLocaleString('en')}</b></button></li>)}</ul>
    <div className="path" aria-live="polite" key={on}><p>{paid?<CheckCircleFillIcon size={16}/>:<XCircleIcon size={16}/>}<span>{pick.who} who came from {pick.name}</span></p><ol>{pick.steps.map(([I,t,at])=><li key={t}><span><I size={20}/></span><b>{t}</b><time>{at}</time></li>)}</ol></div></div>
  </div>}
