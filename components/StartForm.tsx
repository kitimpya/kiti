'use client';
import {useState} from 'react';
/** Remembers the website typed on the home page, so it is filled in after the account is made. */
export function StartForm({id}:{id:string}){const [v,setV]=useState('');return <form className="start" onSubmit={e=>{e.preventDefault();try{localStorage.setItem('kiti-site',v.trim())}catch{}location.href='/login?new=1'}}><label className="sr" htmlFor={id}>Your website address</label><input id={id} value={v} onChange={e=>setV(e.target.value)} placeholder="yourwebsite.co.ke" autoCapitalize="none" autoComplete="url" inputMode="url"/><button className="primary">Add my website</button></form>}
