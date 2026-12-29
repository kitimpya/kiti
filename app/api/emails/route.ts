import {rpc} from '../../../lib/server';
/** The "Unsubscribe" button in Gmail and other mail apps calls this. Opening the link only shows the choices, because mail scanners open every link. */
export async function POST(req:Request){const t=new URL(req.url).searchParams.get('t')||'';if(!/^m[0-9a-f]{40}$/.test(t))return new Response(null,{status:404});try{return new Response(null,{status:await rpc<boolean>('set_mail_choices',{p_token:t,p_reports:false,p_alerts:false})?200:404})}catch{return new Response(null,{status:503})}}
export function GET(req:Request){const t=new URL(req.url).searchParams.get('t')||'';return new Response(null,{status:302,headers:{Location:'/emails?t='+encodeURIComponent(t)}})}
