'use client';
import {useEffect,useState} from 'react';import {ArrowUpIcon} from '@primer/octicons-react';
/** Appears after one screen of scrolling. */
export function ToTop(){const [on,setOn]=useState(false);
  useEffect(()=>{const f=()=>setOn(scrollY>innerHeight);f();addEventListener('scroll',f,{passive:true});return()=>removeEventListener('scroll',f)},[]);
  return <button className={'to-top'+(on?' on':'')} aria-label="Back to top" title="Back to top" tabIndex={on?0:-1} aria-hidden={!on} onClick={()=>{scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});(document.querySelector('.logo') as HTMLElement|null)?.focus({preventScroll:true})}}><ArrowUpIcon size={24}/></button>}
