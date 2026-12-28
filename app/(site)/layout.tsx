import type {ReactNode} from 'react';import '../fonts.css';import {Fonts} from '../../components/Fonts';import '../globals.css';import '../home.css';import '../pages.css';import '../content.css';import {ToTop} from '../../components/ToTop';import {HOME} from '../../lib/config';
export {metadata,viewport} from '../../lib/meta';
// Public pages. Kiti counts them with the same line its customers use. Private pages have their own layout without it.
export default function Layout({children}:{children:ReactNode}){return <html lang="en-KE"><head><Fonts/><script defer data-site="kitihome" src={`${HOME}/k.js`}/></head><body>{children}<ToTop/></body></html>}
