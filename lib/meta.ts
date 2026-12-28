import type {Metadata,Viewport} from 'next';import {HOME} from './config';
export const metadata:Metadata={metadataBase:new URL(HOME),openGraph:{siteName:'Kiti',type:'website',images:['/demo.webp']},title:{default:'Kiti: see who visits your website and what brings sales',template:'%s | Kiti'},description:'Website analytics that shows where each customer came from, who is on your site now, and which source brings money.'};
export const viewport:Viewport={themeColor:'#ffffff'};
