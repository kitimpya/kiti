'use client';
import dynamic from 'next/dynamic';import {useState} from 'react';import {createPortal} from 'react-dom';import {ScreenFullIcon} from '@primer/octicons-react';
const Demo=dynamic(()=>import('./MapDemo').then(m=>m.MapDemo),{ssr:false});
export function OpenMap(){const [on,setOn]=useState(false);return <><button className="open-map" onClick={()=>setOn(true)}><ScreenFullIcon size={16}/>Try the live map</button>{on&&createPortal(<Demo onExit={()=>setOn(false)}/>,document.body)}</>}
