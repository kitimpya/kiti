import type {ReactNode} from 'react';import {ArrowRightIcon,ChevronRightIcon} from '@primer/octicons-react';import {crumbs,graph,page,picture,under} from '../lib/pages';import {HOME} from '../lib/config';import {Foot} from './Foot';import {StartForm} from './StartForm';import {Menu,Top} from './Top';
export const Facts=({data}:{data:object})=><script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(data).replace(/</g,'\\u003c')}}/>;
export const Crumbs=({path}:{path:string})=><nav className="crumbs" aria-label="You are here"><ol>{crumbs(path).map((c,i,a)=><li key={c.path}>{i<a.length-1?<><a href={c.path}>{c.name}</a><ChevronRightIcon size={12}/></>:<span aria-current="page">{c.name}</span>}</li>)}</ol></nav>;
const day=(d:string)=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
/** The frame of every public page except the home page: menu, breadcrumbs, title, content, next pages, start form. */
export function Page({path,h1,lead,side,children,next=[],article=false,facts=[],start=true}:{path:string;h1:string;lead:ReactNode;side?:ReactNode;children:ReactNode;next?:string[];article?:boolean;facts?:object[];start?:boolean}){const p=page(path),url=HOME+path;
  const story=article?[{'@type':'Article','@id':url+'#article',headline:p.title,description:p.about,datePublished:p.date,dateModified:p.date,inLanguage:'en-KE',image:[HOME+picture(path)],author:{'@id':HOME+'/#kiti'},publisher:{'@id':HOME+'/#kiti'},mainEntityOfPage:{'@id':url+'#page'}}]:[];
  return <div className="site"><Facts data={graph(path,[...story,...facts],under(path).length?'CollectionPage':'WebPage')}/>
    <div className="p-front"><Top><Menu/></Top><div className={'wrap p-hero'+(side?' two-up':'')}><div><Crumbs path={path}/><h1>{h1}</h1><p>{lead}</p></div>{side&&<div className="p-side">{side}</div>}</div></div>
    <main className="wrap p-body">{children}{article&&<p className="when-by">Written by the Kiti team. Updated <time dateTime={p.date}>{day(p.date)}</time>.</p>}</main>
    {next.length>0&&<section className="wrap p-next"><h2>Read next</h2><Rows paths={next}/></section>}
    {start&&<div className="last"><div className="wrap"><h2>See it on your own website</h2><div><StartForm id="site-end"/><p>One line of code. No card needed.</p></div></div></div>}<Foot/></div>}
/** Pages as full-width rows: name, what it is, arrow. */
export const Rows=({paths}:{paths:string[]})=><ul className="p-rows">{paths.map(x=>{const p=page(x);return <li key={x}><a href={x}><h3>{p.name}</h3><p>{p.about}</p><ArrowRightIcon size={24}/></a></li>})}</ul>;
export const Shot=({name,alt,w=1280,h=800,first=false}:{name:string;alt:string;w?:number;h?:number;first?:boolean})=><figure className="shot"><img src={`/shots/${name}.webp`} alt={alt} width={w} height={h} loading={first?'eager':'lazy'} fetchPriority={first?'high':'auto'} decoding="async"/><figcaption>Example data</figcaption></figure>;
export const Steps=({items}:{items:[string,ReactNode][]})=><ol className="p-steps">{items.map(([t,b],i)=><li key={t}><b>{i+1}</b><div><h3>{t}</h3><p>{b}</p></div></li>)}</ol>;
