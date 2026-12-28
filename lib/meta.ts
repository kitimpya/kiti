import type {Metadata,Viewport} from 'next';import {HOME} from './config';
/** Shared by every page. Public pages add their own title, description and picture in lib/pages.ts. */
export const metadata:Metadata={metadataBase:new URL(HOME),applicationName:'Kiti',openGraph:{siteName:'Kiti',type:'website',locale:'en_KE',images:['/og/home.jpg']},title:{default:'Kiti: website analytics for Kenyan businesses',template:'%s | Kiti'},description:'See where your website visitors come from, who tapped WhatsApp or Call, and which ads bring sales.',formatDetection:{telephone:false}};
export const viewport:Viewport={themeColor:'#ffffff'};
