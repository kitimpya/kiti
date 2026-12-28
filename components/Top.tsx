import type {ReactNode} from 'react';import {Logo} from './Bits';
export const Top=({children,home='/'}:{children?:ReactNode;home?:string})=><header className="top"><a href={home} className="logo"><Logo/>Kiti</a><div>{children}</div></header>;
