'use client';
import Link from 'next/link';import {usePathname} from 'next/navigation';import type {AnchorHTMLAttributes} from 'react';
/** A link inside the dashboard. It changes the page without loading everything again. Links to a part of the same page stay ordinary links. */
export function Go({href,...rest}:{href:string}&AnchorHTMLAttributes<HTMLAnchorElement>){const here=usePathname();return href.split('#')[0]===here?<a href={href} {...rest}/>:<Link href={href} {...rest}/>}
