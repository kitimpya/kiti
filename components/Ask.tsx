'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';import {AlertFillIcon} from '@primer/octicons-react';
export type Question={title:string;text:ReactNode;button:string;/** Must be typed before the button works. */match?:string;run:(step:(t:string)=>void)=>Promise<unknown>};
/** One window for every "are you sure". The browser's own dialog keeps the keyboard inside it, and Escape closes it. */
export function Ask({q,onClose}:{q:Question|null;onClose:()=>void}){
  const box=useRef<HTMLDialogElement>(null),[typed,setTyped]=useState(''),[step,setStep]=useState(''),[bad,setBad]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{const d=box.current;if(!d)return;if(q&&!d.open){setTyped('');setStep('');setBad('');setBusy(false);d.showModal()}if(!q&&d.open)d.close()},[q]);
  async function go(){if(!q)return;setBusy(true);setBad('');try{await q.run(setStep);onClose()}catch(e){setBad((e as Error).message)}setBusy(false);setStep('')}
  return <dialog ref={box} className="ask" aria-labelledby="ask-title" onCancel={e=>{e.preventDefault();if(!busy)onClose()}}>{q&&<form onSubmit={e=>{e.preventDefault();void go()}}><span className="ico ask-ico"><AlertFillIcon size={20}/></span><h2 id="ask-title">{q.title}</h2><div className="ask-text">{q.text}</div>{q.match&&<label><span>Type <b>{q.match}</b> to go on</span><input value={typed} onChange={e=>setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false}/></label>}{(step||bad)&&<p role="status" className={bad?'bad':''}>{bad||step}</p>}<div className="row"><button type="button" onClick={onClose} disabled={busy}>Keep it</button><button className="danger" disabled={busy||(!!q.match&&typed.trim().toLowerCase()!==q.match.toLowerCase())}>{q.button}</button></div></form>}</dialog>;
}
