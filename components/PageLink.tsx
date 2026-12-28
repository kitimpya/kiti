import {LinkExternalIcon} from '@primer/octicons-react';
export const pageUrl=(domain:string,path:string)=>'https://'+domain+(path.startsWith('/')?path:'/'+path);
/** Opens the page a visitor was on, in a new tab. `bare` shows only the icon. */
export const PageLink=({domain,path,bare=false}:{domain:string;path:string;bare?:boolean})=>domain?<a className={'page-link'+(bare?' bare':'')} href={pageUrl(domain,path)} target="_blank" rel="noopener noreferrer" title="Open this page in a new tab" aria-label={`Open ${path} in a new tab`} onClick={e=>e.stopPropagation()}>{!bare&&<span>{path}</span>}<LinkExternalIcon size={bare?16:12}/></a>:<span>{path}</span>;
