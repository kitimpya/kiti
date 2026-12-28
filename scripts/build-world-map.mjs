// Makes the live map's files from world-atlas (Natural Earth, public domain) and our county shapes.
// public/map/globe.gz   ready-made triangles and border lines for the graphics chip
// public/map/names.json country and county names with their middle points
// public/map/world.json outlines, only for browsers without WebGL 2
// Needs: npm i --no-save world-atlas topojson-client topojson-simplify earcut i18n-iso-countries sane-topojson
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import {gzipSync} from 'node:zlib';import {createRequire} from 'node:module';import {geoArea,geoCentroid} from 'd3-geo';import {SHAPES} from '../lib/kenya-map.mjs';
const need=createRequire(process.env.MAP_TOOLS?process.env.MAP_TOOLS+'/x.js':import.meta.url),tc=need('topojson-client'),ts=need('topojson-simplify'),iso=need('i18n-iso-countries'),ec=need('earcut'),earcut=ec.default||ec;
const atlas=ts.presimplify(JSON.parse(readFileSync(need.resolve('world-atlas/countries-50m.json'))));
// Small islands keep their twelve most telling points, so they do not turn into squares.
for(const a of atlas.arcs){const n=a.length,x=a.map(c=>c[0]),y=a.map(c=>c[1]);if(n<9||x[0]!==x[n-1]||y[0]!==y[n-1]||(Math.max(...x)-Math.min(...x))*(Math.max(...y)-Math.min(...y))<.12)continue;a.slice(1,-1).sort((p,q)=>q[2]-p[2]).slice(0,12).forEach(c=>{c[2]=Math.max(c[2],1)})}
const polysOf=g=>!g?[]:g.type==='Polygon'?[g.coordinates]:g.coordinates,area=p=>geoArea({type:'Polygon',coordinates:p}),full=new Map(tc.feature(atlas,atlas.objects.countries).features.map(f=>[f.properties.name,f]));
const cut=weight=>{let w=ts.simplify(atlas,weight);return w};
const EXTRA={Kosovo:'XK',Somaliland:'SO'},codeOf=f=>f.id?iso.numericToAlpha2(f.id)||'':EXTRA[f.properties.name]||'',r2=n=>Math.round(n*100)/100;
// Counties, from the flat drawing back to longitude and latitude
const lon=x=>33.91+x*8/600,lat=y=>5.32-y*8/600,kenya=[];
for(const [name,d,cx,cy] of SHAPES){const polys=[];let x=0,y=0,ring;const t=d.replace(/([a-zA-Z])/g,' $1 ').trim().split(/[\s,]+/);let i=0,c='';while(i<t.length){if(/[a-zA-Z]/.test(t[i])){c=t[i++];if(c==='z'){ring.push(ring[0]);polys.push([ring]);[x,y]=ring.raw;continue}}const a=+t[i++],b=+t[i++];if(c==='M'){x=a;y=b;ring=[];ring.raw=[x,y];c='l'}else{x+=a;y+=b}ring.push([lon(x),lat(y)])}for(const p of polys)if(area(p)>6)p[0].reverse();kenya.push([name,lon(cx),lat(cy),polys])}
// Names
const names=[];for(const f of full.values()){const big=polysOf(f.geometry).map(p=>({p,a:area(p)})).filter(x=>x.a<6).sort((a,b)=>b.a-a.a)[0];if(!big)continue;const c=geoCentroid({type:'Polygon',coordinates:big.p});names.push([codeOf(f),f.properties.name,r2(c[0]),r2(c[1]),Math.round(big.a*1e5)])}
// Outlines for the simple drawing
const low=tc.feature(cut(.045),atlas.objects.countries),lowPolys=n=>polysOf(low.features.find(f=>f.properties.name===n)?.geometry).map(p=>p.map(g=>g.map(c=>c.map(r2)).filter((c,i,a)=>!i||c[0]!==a[i-1][0]||c[1]!==a[i-1][1])).filter(g=>g.length>3)).filter(p=>p.length&&area(p)<6&&area(p)>1.2e-5);
const world=names.map(n=>[...n,lowPolys(n[1])]);

// Triangles. Long edges are halved until they follow the curve of the globe.
const STEP=5,verts=[],kinds=[],index=[];
/** Walks a ring without jumps at the date line. Antarctica goes round the pole, so it is closed along the bottom. */
function flat(ring,near){const out=[[...ring[0]]];if(near!==undefined)while(out[0][0]-near>180)out[0][0]-=360;if(near!==undefined)while(out[0][0]-near<-180)out[0][0]+=360;for(let i=1;i<ring.length;i++){let x=ring[i][0];const p=out[i-1][0];while(x-p>180)x-=360;while(x-p<-180)x+=360;out.push([x,ring[i][1]])}const turn=out.at(-1)[0]-out[0][0];if(Math.abs(turn)>180){const s=out.at(-1)[1]<0?-90:90;for(let k=0;k<=36;k++)out.push([out[ring.length-1][0]-turn*k/36,s])}else out.pop();return out}
function solid(poly,kind){const outer=flat(poly[0]),rings=[outer,...poly.slice(1).map(h=>flat(h,outer[0][0]))],pts=[],holes=[];rings.forEach((r,i)=>{if(i)holes.push(pts.length/2);r.forEach(c=>pts.push(...c))});const ids=new Map(),P=[];for(let i=0;i<pts.length;i+=2)P.push([pts[i],pts[i+1]]);
  let tri=[];const e=earcut(pts,holes);for(let i=0;i<e.length;i+=3)tri.push([e[i],e[i+1],e[i+2]]);
  const mid=new Map(),long=(a,b)=>{const [x,y]=P[a],[u,v]=P[b],k=Math.cos((y+v)/2*Math.PI/180);return Math.hypot((x-u)*Math.max(k,.15),y-v)>STEP},half=(a,b)=>{const k=a<b?a+'_'+b:b+'_'+a;if(!mid.has(k)){P.push([(P[a][0]+P[b][0])/2,(P[a][1]+P[b][1])/2]);mid.set(k,P.length-1)}return mid.get(k)};
  for(let more=true;more;){more=false;const next=[];for(const [a,b,c] of tri){const s=[long(a,b)&&half(a,b),long(b,c)&&half(b,c),long(c,a)&&half(c,a)],n=s.filter(x=>x!==false).length;if(!n){next.push([a,b,c]);continue}more=true;const [p,q,r]=s;if(n===3)next.push([a,p,r],[p,b,q],[r,q,c],[p,q,r]);else if(n===1)p!==false?next.push([a,p,c],[p,b,c]):q!==false?next.push([a,b,q],[a,q,c]):next.push([a,b,r],[r,b,c]);else p===false?next.push([a,b,q],[a,q,r],[r,q,c]):q===false?next.push([a,p,r],[p,b,c],[p,c,r]):next.push([a,p,c],[p,q,c],[p,b,q])}tri=next}
  const base=verts.length;P.forEach(p=>{verts.push(p);kinds.push(kind)});for(const t of tri)index.push(...t.map(i=>i+base))}
const lines=[[],[],[]],wrap=x=>((x+540)%360+360)%360-180;
function line(pts,kind){for(let i=1;i<pts.length;i++){const a=pts[i-1];let b=[...pts[i]];while(b[0]-a[0]>180)b[0]-=360;while(b[0]-a[0]<-180)b[0]+=360;const n=Math.max(1,Math.ceil(Math.hypot((b[0]-a[0])*Math.cos(a[1]*Math.PI/180),b[1]-a[1])/STEP));for(let k=0;k<n;k++)lines[kind].push([a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n,a[0]+(b[0]-a[0])*(k+1)/n,a[1]+(b[1]-a[1])*(k+1)/n])}}
const fine=cut(.03);
// Simplifying can drop a whole coast, so each country's biggest piece is checked against the original.
for(const f of tc.feature(fine,fine.objects.countries).features){const top=g=>Math.max(0,...polysOf(g).map(area)),a=top(f.geometry),b=top(full.get(f.properties.name).geometry);if(b>2e-4&&Math.abs(a/b-1)>.12)console.warn('Check',f.properties.name,a,b)}tc.feature(fine,fine.objects.countries).features.forEach((f,i)=>{for(const p of polysOf(f.geometry)){const a=area(p);if(a>6||a<6e-6)continue;solid(p,codeOf(f)==='KE'?5:(i*7+f.properties.name.length)%5)}});
// Antarctica's outline is stored as a hole in a line at the pole. Its coast is taken from there.
{const p=polysOf(full.get('Antarctica').geometry).find(p=>p.length>1&&p[0].every(c=>c[1]<-85)),coast=p.slice(1).sort((a,b)=>b.length-a.length)[0].filter((c,i,a)=>i%3===0||i===a.length-1).map(c=>[c[0],c[1]]);solid([coast],1);var south=coast}
kenya.forEach((k,i)=>{for(const p of k[3])solid(p,6+i)});
// Lakes from Natural Earth, as packed in sane-topojson. Small ones only near Kenya.
{const w=JSON.parse(readFileSync(need.resolve('sane-topojson/dist/world_50m.json')));for(const f of tc.feature(w,w.objects.lakes).features)for(const p of polysOf(f.geometry)){const a=area(p),c=geoCentroid({type:'Polygon',coordinates:p});if(a>6||(a<9e-5&&!(c[0]>28&&c[0]<43&&c[1]>-12&&c[1]<13)))continue;solid(p,53)}}
// 0 coasts, 1 borders between countries, 2 county borders
for(const l of tc.mesh(fine,fine.objects.countries,(a,b)=>a===b).coordinates)if(l.length>3)line(l,0);line(south,0);for(const l of tc.mesh(fine,fine.objects.countries,(a,b)=>a!==b&&codeOf(a)!=='KE'&&codeOf(b)!=='KE').coordinates)line(l,1);for(const k of kenya){const at=lines[2].length;for(const p of k[3])for(const g of p)line(g,2);k.push(at,lines[2].length-at)}
// File, packed with gzip: 6 counts, then points (two 16-bit numbers each), lines (four each), triangle corners, kinds.
// The 16-bit numbers are steps from the one before, which packs much smaller.
const q=(x,y)=>[Math.round(wrap(x)/180*32767),Math.round(Math.max(-90,Math.min(90,y))/90*32767)],all=lines.flat(),head=new Uint32Array([verts.length,index.length,lines[0].length,lines[1].length,lines[2].length,0]),V=new Int16Array(verts.flatMap(v=>q(...v))),I=new Uint16Array(index),L=new Int16Array(all.flatMap(l=>[...q(l[0],l[1]),...q(l[2],l[3])])),K=new Uint8Array(kinds),step=(a,w)=>{const o=a.slice();for(let i=a.length-1;i>=w;i--)o[i]=a[i]-a[i-w];return o},buf=Buffer.concat([head,step(V,2),step(L,4),step(I,1),K].map(a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength)));
const D=new URL('../public/map/',import.meta.url);mkdirSync(D,{recursive:true});const r3=n=>Math.round(n*1000)/1000;
if(verts.length>65535)throw Error('Too many points');writeFileSync(new URL('globe.gz',D),gzipSync(buf,{level:9}));writeFileSync(new URL('names.json',D),JSON.stringify({world:names,kenya:kenya.map(k=>[k[0],r3(k[1]),r3(k[2]),r3(Math.max(...k[3].flat(2).map(c=>Math.hypot(c[0]-k[1],c[1]-k[2])))),k[4],k[5]])}));writeFileSync(new URL('world.json',D),JSON.stringify({world,kenya:kenya.map(k=>[k[0],r3(k[1]),r3(k[2]),k[3].map(p=>p.map(g=>g.map(c=>c.map(r3))))])}));
console.log({points:verts.length,triangles:index.length/3,lines:lines.map(l=>l.length),kb:Math.round(buf.length/1024)});
