'use client';
import {useCallback,useEffect,useState} from 'react';import {add,left} from './wait.mjs';
const K='kiti-sent',read=()=>{try{return JSON.parse(localStorage.getItem(K)||'[]') as unknown}catch{return []}};
/** Seconds until this address may get another email, counting down. Kept on the device, so loading the page again does not start over. */
export function useWait(email:string){
  const [n,setN]=useState(0),look=useCallback(()=>setN(email.trim()?left(read(),email):0),[email]);
  useEffect(()=>{look();const t=setInterval(look,1000);return()=>clearInterval(t)},[look]);
  return {left:n,sent:useCallback(()=>{sentTo(email);look()},[email,look])};
}
export const waitFor=(email:string)=>left(read(),email);
export function sentTo(email:string){try{localStorage.setItem(K,JSON.stringify(add(read(),email)))}catch{}}
