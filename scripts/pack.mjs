// Finishes the small server in .next/standalone, so "npm start" works on any host.
import {cpSync,existsSync,rmSync} from 'node:fs';
const S='.next/standalone';
if(existsSync(S)){
  cpSync('.next/static',S+'/.next/static',{recursive:true});cpSync('public',S+'/public',{recursive:true});
  // The image tool is 45 MB and Kiti never resizes images on the server.
  for(const d of ['@img','sharp'])rmSync(`${S}/node_modules/${d}`,{recursive:true,force:true});
}
