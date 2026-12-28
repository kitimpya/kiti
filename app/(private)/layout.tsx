import type {ReactNode} from 'react';import '../fonts.css';import {Fonts} from '../../components/Fonts';import '../globals.css';import '../home.css';import '../pages.css';import '../dash.css';import '../content.css';import {SUPABASE_URL} from '../../lib/config';import {ToTop} from '../../components/ToTop';
export {metadata,viewport} from '../../lib/meta';
// Sign-in pages and dashboards. No tracking here: share links and account addresses must not be recorded.
// Made fresh for each request, so every script carries that request's one-time code (see proxy.ts).
export const dynamic='force-dynamic';
export default function Layout({children}:{children:ReactNode}){return <html lang="en-KE"><head><Fonts/><link rel="preconnect" href={SUPABASE_URL} crossOrigin="anonymous"/></head><body>{children}<ToTop/></body></html>}
