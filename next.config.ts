import type {NextConfig} from 'next';
const config:NextConfig={output:'standalone',poweredByHeader:false,
  async headers(){return [
    {source:'/k.js',headers:[{key:'Cache-Control',value:'public, max-age=3600, stale-while-revalidate=86400'},{key:'Access-Control-Allow-Origin',value:'*'},{key:'Cross-Origin-Resource-Policy',value:'cross-origin'}]},
    {source:'/:path((?!k\\.js).*)',headers:[{key:'X-Content-Type-Options',value:'nosniff'},{key:'X-Frame-Options',value:'DENY'},{key:'Referrer-Policy',value:'strict-origin-when-cross-origin'}]},
    {source:'/share/:path*',headers:[{key:'Referrer-Policy',value:'no-referrer'},{key:'X-Robots-Tag',value:'noindex'}]}]}};
export default config;
