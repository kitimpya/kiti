import type {Metadata,Viewport} from 'next';import type {ReactNode} from 'react';import '@fontsource-variable/onest';import './globals.css';
export const metadata:Metadata={title:{default:'Kiti: see who visits your website and what brings sales',template:'%s | Kiti'},description:'Website analytics that shows where each customer came from, who is on your site now, and which source brings money.'};
export const viewport:Viewport={themeColor:[{media:'(prefers-color-scheme: light)',color:'#f3f5f8'},{media:'(prefers-color-scheme: dark)',color:'#0e1217'}]};
export default function Layout({children}:{children:ReactNode}){return <html lang="en"><body>{children}</body></html>}
