import type {ReactNode} from 'react';
/** A small coloured label. */
export function Badge({variant='secondary',children}:{variant?:string;size?:string;children:ReactNode}){return <span className={'badge '+variant} data-slot="badge">{children}</span>}
