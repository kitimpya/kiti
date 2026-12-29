import {HOME} from '../../../../lib/config';import {globePicture} from '../../../../lib/globe-picture.mjs';import {sharedGlobe} from '../../../../lib/shared-globe';
export const dynamic='force-dynamic';
// Many apps may ask for the same picture at once when a link is posted. It is drawn once a minute at most. Not under /api, because robots.txt keeps link robots out of there.
const drawn=new Map<string,{at:number;jpg:Uint8Array<ArrayBuffer>}>(),HOLD=60000;
export async function GET(_:Request,{params}:{params:Promise<{token:string}>}){const t=(await params).token,now=Date.now();
  try{const g=await sharedGlobe(t);if(g){let d=drawn.get(t);if(!d||now-d.at>HOLD){for(const [i,x] of drawn)if(now-x.at>HOLD)drawn.delete(i);if(drawn.size>=20)drawn.clear();d={at:now,jpg:new Uint8Array(globePicture(g))};drawn.set(t,d)}
    return new Response(d.jpg,{headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=60','X-Robots-Tag':'noindex'}})}}catch{}
  // The link is off, or the database did not answer: the plain picture, which names nobody.
  return new Response(null,{status:302,headers:{Location:HOME+'/og/globe.jpg','Cache-Control':'no-store'}})}
