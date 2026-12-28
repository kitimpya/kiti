'use client';
import {useState,type ReactNode} from 'react';import {TrashIcon} from '@primer/octicons-react';import {num} from '../lib/words.mjs';
/** Tick boxes for deleting many things at once. `ids` are the ones on screen. */
export function usePicks<T extends string|number>(ids:T[]){
  const [on,setOn]=useState<Set<T>>(new Set()),all=ids.length>0&&ids.every(i=>on.has(i)),clear=()=>setOn(new Set());
  const flip=(i:T)=>setOn(s=>{const n=new Set(s);if(!n.delete(i))n.add(i);return n}),flipAll=()=>setOn(s=>{const n=new Set(s);ids.forEach(i=>all?n.delete(i):n.add(i));return n});
  return {list:[...on],has:(i:T)=>on.has(i),clear,box:(i:T,label:string)=><label className="tick"><input type="checkbox" checked={on.has(i)} onChange={()=>flip(i)}/><span className="sr">Choose {label}</span></label>,
    bar:(name:[string,string],onDelete:()=>void,more?:ReactNode)=>ids.length>0&&<div className={'picks'+(on.size?' on':'')}><label className="tick"><input type="checkbox" checked={all} ref={e=>{if(e)e.indeterminate=!all&&on.size>0}} onChange={flipAll}/><span>{on.size?`${num(on.size)} ${on.size===1?name[0]:name[1]} chosen`:'Choose all on this page'}</span></label>{on.size>0&&<div className="row">{more}<button onClick={clear}>Clear</button><button className="danger" onClick={onDelete}><TrashIcon size={16}/>Delete</button></div>}</div>};
}
