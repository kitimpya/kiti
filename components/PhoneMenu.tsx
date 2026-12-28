'use client';
import {useEffect,useRef} from 'react';import {ThreeBarsIcon} from '@primer/octicons-react';
/** Opens without JavaScript too. A press outside or Escape closes it. */
export function PhoneMenu({links}:{links:[string,string][]}){const el=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{const shut=(e:Event)=>{const d=el.current;if(d?.open&&(e instanceof KeyboardEvent?e.key==='Escape':!d.contains(e.target as Node)))d.open=false};addEventListener('pointerdown',shut);addEventListener('keydown',shut);return()=>{removeEventListener('pointerdown',shut);removeEventListener('keydown',shut)}},[]);
  return <details className="m-menu" ref={el}><summary aria-label="Menu"><ThreeBarsIcon size={20}/></summary><nav aria-label="Menu">{links.map(([n,h])=><a key={h} href={h}>{n}</a>)}</nav></details>}
