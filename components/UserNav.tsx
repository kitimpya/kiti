'use client';
import {useEffect,useState} from 'react';import {PersonIcon} from '@primer/octicons-react';import {SUPABASE_URL} from '../lib/config';
/** "Sign in" and "Add my website" for guests, a person icon and the name for someone who is signed in.
    It only reads the saved session on this device, so public pages stay light. The dashboard itself checks who it really is. */
export function UserNav(){
  const [who,setWho]=useState('');
  useEffect(()=>{const look=()=>{try{const s=JSON.parse(localStorage.getItem(`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`)||'null') as {refresh_token?:string;user?:{email?:string}}|null;setWho(s?.refresh_token&&s.user?.email?s.user.email.split('@')[0]!:'')}catch{setWho('')}};look();addEventListener('storage',look);return()=>removeEventListener('storage',look)},[]);
  return who?<a className="btn user-btn" href="/app" title="Your websites"><PersonIcon size={16}/><span>{who}</span></a>:<><a href="/login">Sign in</a><a className="btn" href="/signup">Add my website</a></>;
}
