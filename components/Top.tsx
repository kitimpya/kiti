import type {ReactNode} from 'react';import {Logo} from './Bits';import {PhoneMenu} from './PhoneMenu';import {UserNav} from './UserNav';
export const Top=({children,home='/'}:{children?:ReactNode;home?:string})=><header className="top"><a href={home} className="logo"><Logo/>Kiti</a><div>{children}</div></header>;
const LINKS:[string,string][]=[['Use cases','/use-cases'],['Integrations','/integrations'],['Free tools','/free-tools'],['Pricing','/pricing'],['Docs','/documentation']];
export const Menu=()=><>{LINKS.map(([n,h])=><a key={h} className="hide-s" href={h}>{n}</a>)}<UserNav/><PhoneMenu links={[...LINKS,['Compare','/compare'],['Templates','/templates'],['Sign in','/login']]}/></>;
