'use client';
import {useEffect,useRef,useState,type KeyboardEvent} from 'react';
// Two small charts that share one time axis: a line on top and bars below, so each keeps its own scale.
export type Point={label:string;long:string;line:number;bar:number;extra?:string};
const nice=(m:number)=>{if(m<=4)return 4;const p=10**Math.floor(Math.log10(m));return (p>1?[1,1.5,2,3,4,5,6,8,10]:[6,8,10]).map(x=>x*p).find(x=>x>=m)!};
const tick=(n:number)=>n<1000?String(n):Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(n);
export function Chart({points,lineName,barName,line,bar}:{points:Point[];lineName:string;barName?:string;line:(n:number)=>string;bar?:(n:number)=>string}){
  const box=useRef<HTMLDivElement>(null),[w,setW]=useState(800),[at,setAt]=useState(-1);
  useEffect(()=>{const el=box.current;if(!el)return;const o=new ResizeObserver(([e])=>setW(Math.max(260,e!.contentRect.width)));o.observe(el);return()=>o.disconnect()},[]);
  const L=44,R=8,T=12,H=170,G=barName?30:0,B=barName?70:0,all=T+H+G+B+24,n=points.length,step=(w-L-R)/Math.max(1,n),x=(i:number)=>L+step*(i+.5),top=nice(Math.max(0,...points.map(p=>p.line))),btop=nice(Math.max(0,...points.map(p=>p.bar))),y=(v:number)=>T+H-Math.max(0,v)/top*H,base=T+H+G+B,path=points.map((p,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(p.line).toFixed(1)).join('');
  const every=Math.max(1,Math.ceil(n/Math.max(2,Math.floor((w-L)/76)))),bw=Math.min(28,Math.max(2,step-2)),p=at>=0?points[at]:null;
  const key=(e:KeyboardEvent)=>{if(e.key==='ArrowRight')setAt(Math.min(n-1,at+1));else if(e.key==='ArrowLeft')setAt(Math.max(0,at<0?n-1:at-1));else if(e.key==='Escape')setAt(-1);else return;e.preventDefault()};
  return <div className="chart" ref={box} tabIndex={0} role="group" aria-label={`${lineName}${barName?' and '+barName:''} over time. Use the left and right arrow keys.`} onKeyDown={key} onBlur={()=>setAt(-1)} onPointerLeave={()=>setAt(-1)} onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect(),i=Math.floor((e.clientX-r.left-L)/step);setAt(i>=0&&i<n?i:-1)}}>
    <svg width={w} height={all} aria-hidden="true">
      {[0,.5,1].map(f=><g key={f}><line x1={L} x2={w-R} y1={y(top*f)} y2={y(top*f)} className={f?'grid':'axis'}/><text x={L-8} y={y(top*f)+4} textAnchor="end">{tick(top*f)}</text></g>)}
      {barName&&<><text x={L} y={T+H+G-8} className="cap">{barName}</text><line x1={L} x2={w-R} y1={base} y2={base} className="axis"/><text x={L-8} y={base-B+4} textAnchor="end">{tick(btop)}</text>
        {points.map((q,i)=>{const h=Math.max(0,q.bar)/btop*(B-4);return q.bar>0&&<path key={i} className="bar" d={`M${x(i)-bw/2} ${base}v${-Math.max(2,h)+Math.min(4,h/2,bw/2)}q0 ${-Math.min(4,h/2,bw/2)} ${Math.min(4,h/2,bw/2)} ${-Math.min(4,h/2,bw/2)}h${bw-2*Math.min(4,h/2,bw/2)}q${Math.min(4,h/2,bw/2)} 0 ${Math.min(4,h/2,bw/2)} ${Math.min(4,h/2,bw/2)}V${base}z`}/>})}</>}
      <path d={path+`L${x(n-1)} ${T+H}L${x(0)} ${T+H}Z`} className="area"/><path d={path} className="line"/>{n===1&&<circle cx={x(0)} cy={y(points[0]!.line)} r="4" className="dot"/>}
      {points.map((q,i)=>i%every===0&&<text key={i} x={x(i)} y={all-6} textAnchor="middle">{q.label}</text>)}
      {p&&<><line x1={x(at)} x2={x(at)} y1={T} y2={base} className="cross"/><circle cx={x(at)} cy={y(p.line)} r="5" className="dot"/></>}
    </svg>
    {p&&<div className="tip" role="status" style={{left:Math.min(Math.max(x(at)-90,0),w-190)}}><b>{p.long}</b><span><i className="k-line"/>{lineName}<strong>{line(p.line)}</strong></span>{barName&&<span><i className="k-bar"/>{barName}<strong>{bar!(p.bar)}</strong></span>}{p.extra&&<small>{p.extra}</small>}</div>}
  </div>;
}
