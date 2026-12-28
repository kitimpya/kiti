'use client';
import {useState} from 'react';import {PlayIcon} from '@primer/octicons-react';
export function Film(){const [on,setOn]=useState(false);return <div className="film">{on?<video controls autoPlay muted playsInline width="1280" height="720" aria-label="A short tour of Kiti with example data. The words are on screen and there is no sound."><source src="/demo.mp4" type="video/mp4"/></video>:<button onClick={()=>setOn(true)}><img src="/demo.webp" width="1280" height="720" loading="lazy" alt=""/><span><PlayIcon size={24}/>Play the 36 second tour</span></button>}</div>}
