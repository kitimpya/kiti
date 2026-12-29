import {NextResponse,type NextRequest} from 'next/server';import {SUPABASE_URL} from './lib/config';
/** Pages that hold a signed-in session run only scripts that carry this request's one-time code, and can talk only to Kiti and its database. */
export function proxy(req:NextRequest){
  const code=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))),dev=process.env.NODE_ENV==='development';
  const policy=["default-src 'self'",`script-src 'self' 'nonce-${code}' 'strict-dynamic'${dev?" 'unsafe-eval'":''}`,"style-src 'self' 'unsafe-inline'","img-src 'self' data: blob:","font-src 'self'","frame-src https://www.youtube-nocookie.com","media-src 'self' https:",`connect-src 'self' ${SUPABASE_URL}${dev?' ws:':''}`,"object-src 'none'","base-uri 'none'","form-action 'self'","frame-ancestors 'none'"].join('; ');
  const headers=new Headers(req.headers);headers.set('x-nonce',code);headers.set('Content-Security-Policy',policy);
  const res=NextResponse.next({request:{headers}});res.headers.set('Content-Security-Policy',policy);res.headers.set('Cache-Control','private, no-store');return res;
}
export const config={matcher:['/login','/signup','/app/:path*','/admin','/share/:path*','/globe/:path*','/emails','/confirm']};
