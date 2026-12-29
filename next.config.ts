import type {NextConfig} from 'next';
// Public pages show no one's private data. Their scripts may come only from Kiti.
const home=process.env.NEXT_PUBLIC_KITI_URL||'https://www.kiti.co.ke',data=process.env.NEXT_PUBLIC_SUPABASE_URL||'https://mploxsxrxxljmrdqfnai.supabase.co';
const open=`default-src 'self'; script-src 'self' 'unsafe-inline' ${home}${process.env.NODE_ENV==='development'?" 'unsafe-eval'":''}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ${home} ${data}; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
const config:NextConfig={output:'standalone',poweredByHeader:false,
  // Titles and preview pictures always go in the head. Otherwise apps Next.js does not know, such as Viber and Bluesky, get them too late.
  htmlLimitedBots:/./,
  // Less memory: images are already the right size, so the 45 MB image tool stays out, pages load when first asked for, and the page cache is small.
  images:{unoptimized:true},outputFileTracingExcludes:{'/*':['node_modules/@img/**','node_modules/sharp/**']},cacheMaxMemorySize:8*1024*1024,experimental:{preloadEntriesOnStart:false},
  async redirects(){return [{source:'/login',has:[{type:'query',key:'new'}],destination:'/signup',permanent:false},{source:'/docs',destination:'/documentation',permanent:true}]},
  // One folder level less for search engines: /sitemap-use-cases.xml.
  async rewrites(){return [{source:'/sitemap-:group([a-z-]+).xml',destination:'/sitemaps/:group.xml'}]},
  async headers(){return [
    {source:'/k.js',headers:[{key:'Cache-Control',value:'public, max-age=3600, stale-while-revalidate=86400'},{key:'Access-Control-Allow-Origin',value:'*'},{key:'Cross-Origin-Resource-Policy',value:'cross-origin'}]},
    {source:'/:path((?!k\\.js).*)',headers:[{key:'X-Content-Type-Options',value:'nosniff'},{key:'X-Frame-Options',value:'DENY'},{key:'Strict-Transport-Security',value:'max-age=31536000'},{key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=(), payment=()'},{key:'Cross-Origin-Opener-Policy',value:'same-origin'},{key:'Referrer-Policy',value:'strict-origin-when-cross-origin'}]},
    {source:'/((?!login|signup|app|admin|share|globe|emails|confirm|api|k\\.js|_next).*)',headers:[{key:'Content-Security-Policy',value:open}]},
    ...['flags','counties','icons','sounds','shots','faces','map','brand'].map(d=>({source:`/${d}/:path*`,headers:[{key:'Cache-Control',value:'public, max-age=604800, stale-while-revalidate=2592000'}]})),
    {source:'/:icon(favicon.ico|favicon-96.png|favicon-192.png|apple-touch-icon.png|icon.svg|logo.png)',headers:[{key:'Cache-Control',value:'public, max-age=86400, stale-while-revalidate=604800'}]},
    {source:'/fonts/:path*',headers:[{key:'Cache-Control',value:'public, max-age=31536000, immutable'}]},
    ...['/app/:path*','/admin'].map(source=>({source,headers:[{key:'X-Robots-Tag',value:'noindex'}]})),
    ...['/share/:path*','/globe/:path*','/emails','/confirm'].map(source=>({source,headers:[{key:'Referrer-Policy',value:'no-referrer'},{key:'X-Robots-Tag',value:'noindex'}]}))]}};
export default config;
