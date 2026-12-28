// The globe seen from straight above one point. x goes right, y goes up, z comes towards you. The edge of the globe is 1.
const R=Math.PI/180;
/** Where a place is on the globe we see: [x, y, z]. Below zero z it is on the far side. */
export function see(lon,lat,cam){const a=(lon-cam.lon)*R,p=lat*R,q=cam.lat*R,c=Math.cos(p);return [c*Math.sin(a),Math.cos(q)*Math.sin(p)-Math.sin(q)*c*Math.cos(a),Math.sin(q)*Math.sin(p)+Math.cos(q)*c*Math.cos(a)]}
/** The place under a point of the globe we see, or null outside it. */
export function under(x,y,cam){const r=x*x+y*y;if(r>=1)return null;const z=Math.sqrt(1-r),q=cam.lat*R,s=Math.cos(q)*y+Math.sin(q)*z,f=Math.cos(q)*z-Math.sin(q)*y;return [turn(cam.lon+Math.atan2(x,f)/R),Math.asin(Math.max(-1,Math.min(1,s)))/R]}
export const turn=d=>((d+540)%360+360)%360-180;
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
/** Angle between two places, 0 to pi. */
export const apart=(a,b)=>Math.acos(clamp(see(a[0],a[1],{lon:b[0],lat:b[1]})[2],-1,1));
/** Turns longitude, latitude and height into nine numbers for the graphics chip. */
export function facing(cam){const l=cam.lon*R,p=cam.lat*R,sl=Math.sin(l),cl=Math.cos(l),sp=Math.sin(p),cp=Math.cos(p);return new Float32Array([-sl,-sp*cl,cp*cl,cl,-sp*sl,cp*sl,0,cp,sp])}
/** Unpacks public/map/globe.gz after it is unzipped. See scripts/build-world-map.mjs. */
export function unpack(buf){const head=new Uint32Array(buf,0,6),points=head[0]||0,corners=head[1]||0,coast=head[2]||0,border=head[3]||0,county=head[4]||0,n=coast+border+county;let at=24;const back=(A,len,w)=>{const a=new A(buf,at,len);at+=len*2;for(let i=w;i<len;i++)a[i]=a[i]+a[i-w];return a};
  const V=back(Int16Array,points*2,2),L=back(Int16Array,n*4,4),index=back(Uint16Array,corners,1),kind=new Uint8Array(buf,at,points),ball=(a,i,out,o)=>{const l=a[i]/32767*Math.PI,p=a[i+1]/32767*Math.PI/2,c=Math.cos(p);out[o]=c*Math.cos(l);out[o+1]=c*Math.sin(l);out[o+2]=Math.sin(p)};
  const pts=new Float32Array(points*3),lines=new Float32Array(n*6);for(let i=0;i<points;i++)ball(V,i*2,pts,i*3);for(let i=0;i<n;i++){ball(L,i*4,lines,i*6);ball(L,i*4+2,lines,i*6+3)}return {pts,index,kind,lines,coast,border,county}}
