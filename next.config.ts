import type {NextConfig} from 'next';
// Public pages show no one's private data. Their scripts may come only from Kiti.
const home=process.env.NEXT_PUBLIC_KITI_URL||'https://www.kiti.co.ke',data=process.env.NEXT_PUBLIC_SUPABASE_URL||'https://mploxsxrxxljmrdqfnai.supabase.co';
const open=`default-src 'self'; script-src 'self' 'unsafe-inline' ${home}${process.env.NODE_ENV==='development'?" 'unsafe-eval'":''}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ${home} ${data}; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
const config:NextConfig={output:'standalone',poweredByHeader:false,
  async redirects(){return [{source:'/login',has:[{type:'query',key:'new'}],destination:'/signup',permanent:false}]},
  async headers(){return [
    {source:'/k.js',headers:[{key:'Cache-Control',value:'public, max-age=3600, stale-while-revalidate=86400'},{key:'Access-Control-Allow-Origin',value:'*'},{key:'Cross-Origin-Resource-Policy',value:'cross-origin'}]},
    {source:'/:path((?!k\\.js).*)',headers:[{key:'X-Content-Type-Options',value:'nosniff'},{key:'X-Frame-Options',value:'DENY'},{key:'Strict-Transport-Security',value:'max-age=31536000'},{key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=(), payment=()'},{key:'Cross-Origin-Opener-Policy',value:'same-origin'},{key:'Referrer-Policy',value:'strict-origin-when-cross-origin'}]},
    {source:'/((?!login|signup|app|admin|share|api|k\\.js|_next).*)',headers:[{key:'Content-Security-Policy',value:open}]},
    {source:'/flags/:path*',headers:[{key:'Cache-Control',value:'public, max-age=604800'}]},
    {source:'/share/:path*',headers:[{key:'Referrer-Policy',value:'no-referrer'},{key:'X-Robots-Tag',value:'noindex'}]}]}};
export default config;
