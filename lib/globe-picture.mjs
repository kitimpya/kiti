// The picture people see when a shared globe link is posted. It shows the website that shared it, how many people are there now, and their drawn faces.
// Put together from ready-made parts (scripts/build-globe-picture.py), so the server needs no browser and no image tool.
import jpeg from 'jpeg-js';import {BASE,FACE,LETTERS,PLACES,SHEET,TALL} from './globe-picture-data.mjs';import {faceOf,gather} from './faces.mjs';import {see} from './globe-math.mjs';
// Where the globe stands in the ready-made picture. The same camera as the "World" button.
const CAM={lon:25,lat:8,flat:false},CX=708,CY=315,R=270.9,INK=[4,18,29],GREEN=[5,59,37],LIME=[176,240,123],WHITE=[255,255,255],LEFT=24,TOP=24,HIGH=76,WIDEST=770;
const open=b=>jpeg.decode(Buffer.from(b,'base64'),{useTArray:true});
/** The website's name, cut to the room there is. */
export function fit(name,room){const w=t=>[...t].reduce((a,c)=>a+(LETTERS.name[c]?.[1]||0),0);if(w(name)<=room)return name;let t=name;while(t&&w(t+'…')>room)t=t.slice(0,-1);return t+'…'}
/** How the people stand on this side of the globe: one face for each place, with a number when there are more. Newest first. */
export function crowds(visitors){const m=new Map();for(const v of visitors){const at=PLACES[v.country];if(!at)continue;const c=m.get(v.country);if(c){c.ids.push(v.visitor);c.n++;continue}const [x,y,z]=see(at[0],at[1],CAM);if(z<.12)continue;m.set(v.country,{keys:[v.country],ids:[v.visitor],n:1,x:CX+x*R,y:CY-y*R})}
  return gather([...m.values()],FACE,()=>0)}
/** @returns {Buffer} a JPEG of 1200 by 630 */
export function globePicture({domain,count,visitors}){
  const im=open(BASE),W=im.width,H=im.height,D=im.data,dot=(x,y,c,a)=>{if(a<=0||x<0||y<0||x>=W||y>=H)return;if(a>1)a=1;const i=(y*W+x)*4;for(let k=0;k<3;k++)D[i+k]+=(c[k]-D[i+k])*a};
  const disc=(cx,cy,r,c)=>{for(let y=Math.floor(cy-r-1);y<=cy+r+1;y++)for(let x=Math.floor(cx-r-1);x<=cx+r+1;x++)dot(x,y,c,r+.5-Math.hypot(x-cx,y-cy))};
  const box=(x0,y0,w,h,r,c)=>{for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++){const dx=Math.max(x0+r-x-.5,x+.5-(x0+w-r),0),dy=Math.max(y0+r-y-.5,y+.5-(y0+h-r),0);dot(x,y,c,dx&&dy?r+.5-Math.hypot(dx,dy):1)}};
  // Writes ready-made letters from x, with their line at y. Says where the next one starts.
  const put=(set,list,x,y,c)=>{for(const t of list){const l=LETTERS[set][t];if(!l)continue;const a=Buffer.from(l[2],'base64'),x0=Math.round(x)-2;for(let j=0;j<TALL;j++)for(let i=0;i<l[0];i++){const v=a[j*l[0]+i];if(v)dot(x0+i,y-32+j,c,v/255)}x+=l[1]}return x},wide=(set,list)=>list.reduce((a,t)=>a+(LETTERS[set][t]?.[1]||0),0);
  const row=crowds(visitors);if(row.length){const S=open(SHEET);for(const c of row.reverse()){const n=Number(/\d+/.exec(faceOf(c.ids[0]))[0])-1,sx=n%10*FACE,sy=Math.floor(n/10)*FACE,r=FACE/2,cx=Math.round(c.x),cy=Math.round(c.y);disc(cx,cy,r+3,WHITE);
    for(let y=0;y<FACE;y++)for(let x=0;x<FACE;x++){const i=((sy+y)*S.width+sx+x)*4;dot(cx-r+x,cy-r+y,[S.data[i],S.data[i+1],S.data[i+2]],r+.5-Math.hypot(x+.5-r,y+.5-r))}
    if(c.n>1){const t=[...String(c.n)],w=wide('badge',t),bx=cx+r-4,by=cy+r-6;disc(bx,by,17,WHITE);disc(bx,by,15,GREEN);put('badge',t,bx-w/2,by+7,LIME)}}}
  // The card with the website's name. With nobody there it shows only the name.
  const n=count?[...count.toLocaleString('en-US')]:[],say=[count?count===1?'person on':'people on':'Live on'],before=22+31+14+(n.length?wide('count',n)+10:0)+wide('words',say)+10,name=[...fit(domain,WIDEST-before-24)],line=TOP+49;
  box(LEFT,TOP,Math.round(before+wide('name',name)+24),HIGH,18,[246,248,247]);
  for(const [x,h,c] of [[0,26,LIME],[11,34,GREEN],[22,42,LIME]])box(LEFT+22+x,TOP+17+42-h,9,h,0,c);
  let x=LEFT+22+31+14;if(n.length)x=put('count',n,x,line,INK)+10;x=put('words',say,x,line,INK)+10;put('name',name,x,line,INK);
  return jpeg.encode(im,86).data}
