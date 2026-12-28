'use client';
import {useState} from 'react';
export function Copy({text,label='Copy'}:{text:string;label?:string}){const [ok,setOk]=useState('');return <button type="button" onClick={()=>void navigator.clipboard.writeText(text).then(()=>setOk('Copied'),()=>setOk('Select it and copy'))}>{ok||label}</button>}
export function Code({text}:{text:string}){return <div className="code"><pre>{text}</pre><Copy text={text}/></div>}
