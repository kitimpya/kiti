/** Drawn faces for anonymous visitors. Picked at random from the visitor's random number, so the same visitor keeps the same face. They say nothing about who the person is. */
export const FACES=83;
export function faceOf(id){let h=2166136261;for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619);h^=h>>>13;h=Math.imul(h,1540483477);h^=h>>>15;return `/faces/${(h>>>0)%FACES+1}.webp`}
/** The most faces one open group draws: one in the middle, then rings of 6 and 12. */
export const RING=19;
/** Where face number `i` stands in an open group, as [right, down] from the middle. */
export function ringSpot(i,gap){if(!i)return [0,0];const r=i<=6?1:i<=18?2:3,first=r===1?1:r===2?7:19,many=r*6,a=(i-first)/many*2*Math.PI-Math.PI/2+(r===2?Math.PI/12:0);return [Math.cos(a)*gap*r,Math.sin(a)*gap*r]}
const reach=(n,px)=>n<2?px/2:(n<=7?1:2)*(px+3)+px/2;
/** Joins places that would overlap, the biggest first, and decides which groups are open. `room(key)` says how wide a place is on the screen. */
export function gather(list,px,room){
  const out=[];for(const c of [...list].sort((a,b)=>b.n-a.n||a.keys[0].localeCompare(b.keys[0]))){
    c.open=c.ids.length>1&&room(c.keys[0])>=reach(Math.min(c.ids.length,RING),px)*2;const near=out.find(o=>Math.hypot(o.x-c.x,o.y-c.y)<(o.open?reach(Math.min(o.ids.length,RING),px)+px/2:px*1.12));
    if(near){near.ids=[...c.ids,...near.ids];near.keys.push(...c.keys);near.n+=c.n}else out.push({...c,ids:[...c.ids],keys:[...c.keys]})}
  return out;
}
