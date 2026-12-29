'use client';
import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
// Drawn by hand as SVG. A chart library weighed more than the rest of the dashboard together.
export const COLORS=['#053b25','#70c748','#c2fd75','#f6b51e','#9fb3a8'];
const tick=(n:number)=>n<1000?String(n):Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(n);
type Row={label:string;long:string}&Record<string,string|number>;
/** Round numbers for the side of the chart: 0, 25, 50, 75, 100. */
export function scale(top:number){if(top<=0)return {max:4,step:1};const raw=top/4,p=10**Math.floor(Math.log10(raw)),step=Math.max(1,[1,2,2.5,5,10].map(x=>x*p).find(x=>x>=raw&&(x>=1&&(x%1===0||p>=10)))||10*p);return {max:Math.ceil(top/step)*step,step}}
/** A soft line through all points that never goes above or below them. */
export function curve(p:[number,number][]){if(p.length<2)return p.length?`M${p[0]}`:'';const n=p.length,d=p.slice(1).map((q,i)=>(q[1]-p[i]![1])/((q[0]-p[i]![0])||1)),m=p.map((_,i)=>{if(!i)return d[0]!;if(i===n-1)return d[n-2]!;const a=d[i-1]!,b=d[i]!;return a*b<=0?0:2*a*b/(a+b)});
  return `M${p[0]![0]},${p[0]![1]}`+p.slice(1).map((q,i)=>{const a=p[i]!,h=(q[0]-a[0])/3;return `C${(a[0]+h).toFixed(1)},${(a[1]+m[i]!*h).toFixed(1)} ${(q[0]-h).toFixed(1)},${(q[1]-m[i+1]!*h).toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}`}).join('')}
/** The frame both charts share: side numbers, labels below, and a small card for the time under the pointer or chosen with the arrow keys. */
function Plot({rows,top,tall,left=36,say,tip,draw}:{rows:Row[];top:number;tall?:boolean;left?:number;say:string;tip:(r:Row)=>ReactNode;draw:(x:(i:number)=>number,y:(v:number)=>number,band:number,at:number|null)=>ReactNode}){
  const box=useRef<HTMLDivElement>(null),[w,setW]=useState(0),[h,setH]=useState(0),[at,setAt]=useState<number|null>(null);useEffect(()=>{const e=box.current!,o=new ResizeObserver(()=>{setW(e.clientWidth);setH(e.clientHeight)});o.observe(e);return()=>o.disconnect()},[]);
  const {max,step}=scale(top),n=rows.length,R=6,T=10,B=26,band=n?(w-left-R)/n:0,x=(i:number)=>left+band*(i+.5),y=(v:number)=>T+(h-T-B)*(1-v/max),every=Math.max(1,Math.ceil(Math.max(44,...rows.map(r=>r.label.length*7+14))/Math.max(1,band))),spot=(e:React.PointerEvent)=>{const b=box.current!.getBoundingClientRect(),i=Math.floor((e.clientX-b.left-left)/band);setAt(i>=0&&i<n?i:null)},on=at!==null&&at<n?at:null;
  return <div className={'plot'+(tall?' tall':'')} ref={box} tabIndex={0} role="group" aria-label={`${say}. Use the left and right arrow keys to read each point.`} onPointerMove={spot} onPointerDown={spot} onPointerLeave={()=>setAt(null)} onBlur={()=>setAt(null)} onKeyDown={e=>{const m={ArrowLeft:-1,ArrowRight:1}[e.key];if(m&&n){e.preventDefault();setAt(a=>a===null?(m>0?0:n-1):Math.min(n-1,Math.max(0,a+m)))}}}>
    {w>0&&<svg width={w} height={h} aria-hidden="true">{Array.from({length:Math.round(max/step)+1},(_,i)=>i*step).map(v=><g key={v}><line x1={left} x2={w-R} y1={y(v)} y2={y(v)} className={v?'grid':'base'}/><text x={left-8} y={y(v)+4} textAnchor="end">{tick(v)}</text></g>)}{draw(x,y,band,on)}{rows.map((r,i)=>(n-1-i)%every===0&&<text key={i} x={Math.min(w-R-12,Math.max(left+12,x(i)))} y={h-6} textAnchor="middle">{r.label}</text>)}</svg>}
    {on!==null&&<div className={'plot-tip'+(x(on)>w/2?' left':'')} style={{left:x(on)}} role="status"><b>{rows[on]!.long}</b>{tip(rows[on]!)}</div>}</div>;
}
export function Stacked({rows,names}:{rows:Row[];names:string[]}){
  const sum=(r:Row)=>names.reduce((a,_,i)=>a+Number(r['s'+i]||0),0);
  return <Plot tall rows={rows} top={Math.max(0,...rows.map(sum))} say={`Visitors by ${names.join(', ')}`} tip={r=><ul>{names.map((n,i)=><li key={n}><i style={{background:COLORS[i]}}/>{n}<b>{Number(r['s'+i]||0).toLocaleString('en')}</b></li>)}</ul>}
    draw={(x,y,band,at)=>rows.map((r,k)=>{let v=0;const bw=Math.max(2,Math.min(26,band*.62)),last=names.map((_,i)=>i).filter(i=>Number(r['s'+i])).at(-1);return <g key={k} opacity={at===null||at===k?1:.45}>{names.map((n,i)=>{const a=Number(r['s'+i]||0);if(!a)return null;const top=y(v+a),ht=y(v)-top;v+=a;const q=i===last?Math.min(4,bw/2,ht):0;return <path key={n} fill={COLORS[i]} stroke="#fff" strokeWidth={bw>8?1:0} d={`M${x(k)-bw/2},${top+ht}v${-(ht-q)}q0,${-q} ${q},${-q}h${bw-2*q}q${q},0 ${q},${q}v${ht-q}z`}/>})}</g>})}/>;
}
export function Trend({rows,name,color='#70c748',format=tick,tall=false}:{tall?:boolean;rows:Row[];name:string;color?:string;format?:(n:number)=>string}){
  const id=useId(),top=Math.max(0,...rows.map(r=>Number(r.value)));
  return <Plot tall={tall} left={44} rows={rows} top={top} say={name} tip={r=><p>{name}<b>{format(Number(r.value))}</b></p>}
    draw={(x,y,_,at)=>{const p=rows.map((r,i)=>[x(i),y(Number(r.value))] as [number,number]),line=curve(p),dot=at??(p.length===1?0:null);return p.length?<><defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".38"/><stop offset="1" stopColor={color} stopOpacity=".03"/></linearGradient></defs>{p.length>1&&<><path d={`${line}L${p.at(-1)![0]},${y(0)}L${p[0]![0]},${y(0)}Z`} fill={`url(#${id})`}/><path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round"/></>}{dot!==null&&<>{at!==null&&<line x1={p[dot]![0]} x2={p[dot]![0]} y1={y(0)} y2={10} stroke="#9fb3a8"/>}<circle cx={p[dot]![0]} cy={p[dot]![1]} r="5" fill="#fff" stroke={color} strokeWidth="3"/></>}</>:null}}/>;
}
export function Donut({rows,label,total}:{rows:{name:string;value:number}[];label:string;total:number}){
  const sum=Math.max(1,rows.reduce((a,r)=>a+r.value,0)),R=84,C=2*Math.PI*R,gap=rows.length>1?5:0,[on,setOn]=useState<number|null>(null);let from=0;const pick=on!==null?rows[on]:null;
  return <div className="donut" role="img" aria-label={`${label}: ${rows.map(r=>`${r.name} ${r.value}`).join(', ')}`}><svg viewBox="0 0 200 200">{rows.map((r,i)=>{const len=r.value/sum*C,a=from;from+=len;return <circle key={r.name} cx="100" cy="100" r={R} fill="none" stroke={COLORS[i]} strokeWidth={on===i?26:22} strokeDasharray={`${Math.max(1,len-gap)} ${C}`} strokeDashoffset={-a-gap/2} transform="rotate(-90 100 100)" onPointerEnter={()=>setOn(i)} onPointerLeave={()=>setOn(null)}/>})}</svg><p><span>{pick?pick.name:label}</span><b>{(pick?pick.value:total).toLocaleString('en')}</b></p></div>;
}
/** The small picture inside a number card: a soft hill that fills the bottom edge. */
export function Hill({rows,color,fill}:{rows:number[];color:string;fill:string}){
  const step=Math.max(1,Math.ceil(rows.length/30)),b=Array.from({length:Math.ceil(rows.length/step)},(_,i)=>rows.slice(i*step,(i+1)*step).reduce((a,x)=>a+x,0));if(b.length<2)return null;
  const top=Math.max(1,...b),p=b.map((v,i)=>[i/(b.length-1)*300,56-v/top*48] as [number,number]),line=curve(p),end=p.at(-1)!;
  return <span className="hill" aria-hidden="true"><svg viewBox="0 0 300 60" preserveAspectRatio="none"><path d={`${line}L300,60L0,60Z`} fill={fill}/><path d={line} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinecap="round"/></svg><i style={{top:end[1]/60*100+'%',background:color}}/></span>;
}
