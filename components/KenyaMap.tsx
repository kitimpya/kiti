'use client';
import {useState} from 'react';import {BOX,SHAPES} from '../lib/kenya-map.mjs';import {countyFlag,num} from '../lib/words.mjs';
const STEPS=['#d9f2c4','#a9dc86','#6fbf4d','#2f8748','#053b25'];
type Spot={name:string;n:number};
/** Kenya only. Darker means more. `dots` shows people as points instead. */
export function KenyaMap({values,word,onPick,dots=false}:{values:Spot[];word:string;onPick?:(county:string)=>void;dots?:boolean}){
  const [on,setOn]=useState(''),by=new Map(values.map(v=>[v.name,v.n])),top=Math.max(1,...values.map(v=>v.n)),step=(n:number)=>Math.min(4,Math.floor(Math.sqrt(n/top)*4.999)),now=(SHAPES as [string,string,number,number][]).find(s=>s[0]===on),n=by.get(on)||0;
  return <div className="map"><svg viewBox={BOX} role="img" aria-label={`Map of Kenya. ${values.filter(v=>v.n).slice(0,5).map(v=>`${v.name} ${v.n}`).join(', ')||'No '+word+' yet'}.`} onPointerLeave={()=>setOn('')}>
      {(SHAPES as [string,string,number,number][]).map(([name,d])=>{const v=by.get(name)||0;return <path key={name} d={d} fill={dots||!v?'var(--map)':STEPS[step(v)]} className={(on===name?'on ':'')+(onPick&&v?'can':'')} onPointerEnter={()=>setOn(name)} onClick={onPick&&v?()=>onPick(name):undefined}/>})}
      {dots&&(SHAPES as [string,string,number,number][]).map(([name,,x,y])=>{const v=by.get(name)||0;return v>0&&<g key={name} pointerEvents="none"><circle cx={x} cy={y} r={12+Math.min(18,v*2)} className="halo"/><circle cx={x} cy={y} r={7+Math.min(9,v)} className="spot"/></g>})}</svg>
    {now&&<div className="map-tip" role="status">{countyFlag(on)&&<img src={countyFlag(on)} alt="" width="24" height="16"/>}<b>{on}</b>{num(n)} {word}</div>}
    {!dots&&<div className="map-key"><span>Fewer</span>{STEPS.map(c=><i key={c} style={{background:c}}/>)}<span>More</span></div>}</div>;
}
