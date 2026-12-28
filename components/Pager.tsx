'use client';
// Page numbers, after the pagination component in shadcnspace.
import {useState} from 'react';import {ChevronLeft,ChevronRight} from 'lucide-react';
export function around(page:number,pages:number):(number|null)[]{
  const keep=new Set([0,pages-1,page-1,page,page+1]);if(page<=2)[1,2,3].forEach(x=>keep.add(x));if(page>=pages-3)[pages-4,pages-3,pages-2].forEach(x=>keep.add(x));
  const list=[...keep].filter(x=>x>=0&&x<pages).sort((a,b)=>a-b),out:(number|null)[]=[];list.forEach((x,i)=>{const gap=i?x-list[i-1]!:1;if(gap===2)out.push(x-1);else if(gap>2)out.push(null);out.push(x)});return out;
}
export function Pager({page,size,total,onPage,name}:{page:number;size:number;total:number;onPage:(p:number)=>void;name:string}){
  const pages=Math.ceil(total/size);if(pages<2)return null;
  return <nav className="pages" aria-label={`Pages of ${name}`}><span aria-live="polite">{(page*size+1).toLocaleString('en')} to {Math.min(total,(page+1)*size).toLocaleString('en')} of {total.toLocaleString('en')}</span><div><button aria-label="Previous page" disabled={!page} onClick={()=>onPage(page-1)}><ChevronLeft size={16}/></button>{around(page,pages).map((x,i)=>x===null?<i key={'gap'+i} aria-hidden="true">…</i>:<button key={x} className={Math.abs(x-page)>1?'far':''} aria-label={`Page ${x+1}`} aria-current={x===page?'page':undefined} onClick={()=>onPage(x)}>{x+1}</button>)}<button aria-label="Next page" disabled={page>=pages-1} onClick={()=>onPage(page+1)}><ChevronRight size={16}/></button></div></nav>;
}
/** Splits a list that is already loaded into pages. Goes back to a page that exists when the list gets shorter. */
export function usePages<T>(rows:T[],size:number,name:string){const [p,setP]=useState(0),page=Math.min(p,Math.max(0,Math.ceil(rows.length/size)-1));return {rows:rows.slice(page*size,(page+1)*size),first:()=>setP(0),pager:<Pager page={page} size={size} total={rows.length} onPage={setP} name={name}/>}}
