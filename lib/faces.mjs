/** Drawn faces for anonymous visitors. Picked at random from the visitor's random number, so the same visitor keeps the same face. They say nothing about who the person is. */
export const FACES=83;
export function faceOf(id){let h=2166136261;for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619);h^=h>>>13;h=Math.imul(h,1540483477);h^=h>>>15;return `/faces/${(h>>>0)%FACES+1}.webp`}
/** Moves round markers apart until none overlap. Changes the list it is given. */
export function spread(dots,gap,rounds=14){for(let r=0;r<rounds;r++){let moved=false;for(let i=0;i<dots.length;i++)for(let j=i+1;j<dots.length;j++){const a=dots[i],b=dots[j];let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d>=gap)continue;if(d<.01){const t=j*2.4;dx=Math.cos(t);dy=Math.sin(t);d=1}const p=(gap-Math.min(d,gap))/2/d;a.x-=dx*p;a.y-=dy*p;b.x+=dx*p;b.y+=dy*p;moved=true}if(!moved)break}return dots}
