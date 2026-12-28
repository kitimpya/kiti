import type {ReactNode} from 'react';import '@fontsource-variable/onest';import '@fontsource-variable/mona-sans/wght.css';import '../globals.css';import '../home.css';import '../pages.css';import {HOME} from '../../lib/config';
export {metadata,viewport} from '../../lib/meta';
// Public pages. Kiti counts them with the same line its customers use. Private pages have their own layout without it.
export default function Layout({children}:{children:ReactNode}){return <html lang="en"><head><script defer data-site="kitihome" src={`${HOME}/k.js`}/></head><body>{children}</body></html>}
