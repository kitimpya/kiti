'use client';
import {useEffect,useRef} from 'react';
/** The three bars of the Kiti logo, alive: they grow, breathe, blink, look at the pointer and jump when `cheer` changes. Decoration only. */
export function Mascot({cheer,shy=false}:{cheer:number;shy?:boolean}){const el=useRef<SVGSVGElement>(null);
  useEffect(()=>{let f=0;const look=(e:PointerEvent)=>{cancelAnimationFrame(f);f=requestAnimationFrame(()=>{const s=el.current;if(!s)return;const r=s.getBoundingClientRect(),x=e.clientX-(r.left+r.width/2),y=e.clientY-(r.top+r.height*.4),d=Math.hypot(x,y)||1,k=Math.min(1,d/160)*13;s.style.setProperty('--lx',x/d*k+'px');s.style.setProperty('--ly',y/d*k+'px')})};addEventListener('pointermove',look,{passive:true});return()=>{removeEventListener('pointermove',look);cancelAnimationFrame(f)}},[]);
  return <svg ref={el} className={'mascot'+(shy?' shy':'')} viewBox="0 0 940 1260" aria-hidden="true"><g key={cheer} className={cheer?'jump':''}>
    <g className="leg l1"><path d="M395 1010V1150q0 34 34 34h26"/></g><g className="leg l2"><path d="M545 1010V1130q0 34 34 34h26"/></g>
    <path className="bar b1" d="M95 400h224v626H95z"/><path className="bar b3" d="M621 0h224v1026H621z"/>
    <g className="arm wave"><path d="M838 560q74-6 70-150"/><circle cx="908" cy="400" r="30"/></g>
    <g className="body"><path className="bar b2" d="M357 200h226v826H357z"/>
      <g className="face"><g className="eyes"><circle cx="424" cy="366" r="37"/><circle cx="516" cy="366" r="37"/><g className="look"><circle cx="424" cy="366" r="18"/><circle cx="516" cy="366" r="18"/></g></g><path className="smile" d="M432 446q38 38 76 0"/><circle className="cheek" cx="394" cy="436" r="17"/><circle className="cheek" cx="546" cy="436" r="17"/></g></g>
    <g className="arm rest"><path d="M362 640Q180 700 150 1040"/><path d="M150 1040v46"/><circle cx="150" cy="1092" r="30"/></g></g></svg>}
