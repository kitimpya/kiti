'use client';
import {useCall} from '../lib/client';import {Go} from './Go';import {ClockIcon} from '@primer/octicons-react';
export type PlanRow={id:string;name:string;price:number;sites:number;visits:number};
export type MyPlan={state:'free'|'paid'|'trial'|'late'|'stopped';plan:string|null;trial_end:string;until:string;stops:string;sites:number;visits:number;visits_before:number;ready:boolean;plans:PlanRow[];order:string|null;orders:{reference:string;plan:string;months:number;amount:number;status:string;paid_at:string}[]};
export const kes=(n:number)=>'KES '+n.toLocaleString('en'),date=(t:string)=>new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Nairobi'}),left=(t:string)=>Math.max(0,Math.ceil((new Date(t).getTime()-Date.now())/864e5)),daysLeft=(t:string)=>{const n=left(t);return n===1?'1 day':`${n} days`};
/** One line at the top of the dashboard, only when there is something to do. */
export function PlanNote(){
  const {data:p}=useCall<MyPlan>('my_plan',{},600000);if(!p||p.state==='free'||((p.state==='trial'||p.state==='paid')&&left(p.until)>5))return null;
  const text=p.state==='trial'?`Your free days end in ${daysLeft(p.until)}.`:p.state==='paid'?`Your plan ends in ${daysLeft(p.until)}.`:p.state==='late'?`Your time ended. Kiti keeps counting until ${date(p.stops)}.`:'Kiti has stopped counting new visitors. Your old numbers are safe.';
  return <p className={'plan-note '+p.state} role="status"><ClockIcon size={16}/><span>{text}</span><Go className="btn" href="/app/plan">{p.state==='paid'||p.plan?'Renew':'Choose a plan'}</Go></p>;
}
