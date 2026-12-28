'use client';
import {useState} from 'react';import {HOME} from '../lib/config';import {Copy} from './Settings';
const LINE=`<script defer data-site="YOUR-KEY" src="${HOME}/k.js"></script>`;
const HOW:{id:string;name:string;steps:string[];code:string}[]=[
  {id:'html',name:'Any website',steps:['Open the file or template that every page uses.','Paste the line just before </head>.','Save and publish.'],code:LINE},
  {id:'wordpress',name:'WordPress',steps:['Install a header code plugin, such as WPCode.','Open its Header box and paste the line.','Save, then clear your cache plugin if you use one.'],code:LINE},
  {id:'shopify',name:'Shopify',steps:['Open Online Store, Themes, then Edit code.','Open theme.liquid and paste the line just before </head>.','Save. Shopify checkout pages are not covered.'],code:LINE},
  {id:'next',name:'Next.js',steps:['Open app/layout.tsx.','Put the line inside <head>.','Deploy. Page changes are followed by themselves.'],code:LINE},
  {id:'gtm',name:'Tag Manager',steps:['Create a new tag and choose Custom HTML.','Paste this version. Tag Manager removes the site key from the normal line.','Set the trigger to All Pages and publish.'],code:`<script>\nvar s=document.createElement('script');s.defer=true;\ns.src='${HOME}/k.js';s.setAttribute('data-site','YOUR-KEY');\ndocument.head.appendChild(s);\n</script>`}];
export function HowTo(){const [on,setOn]=useState('html'),h=HOW.find(x=>x.id===on)!;return <div className="howto"><div className="howto-tabs" role="group" aria-label="Your website is made with">{HOW.map(x=><button key={x.id} aria-pressed={on===x.id} onClick={()=>setOn(x.id)}>{x.name}</button>)}</div><ol>{h.steps.map((s,i)=><li key={s}><b>{i+1}</b>{s}</li>)}</ol><Snip text={h.code}/></div>}
export function Snip({text}:{text:string}){return <div className="snip"><pre tabIndex={0}><code>{text}</code></pre><Copy text={text}/></div>}
