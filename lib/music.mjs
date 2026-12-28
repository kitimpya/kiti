// Reads a YouTube or YouTube Music link. Keeps only the codes of the video and the playlist, as "video,playlist".
const V=/^[A-Za-z0-9_-]{11}$/,L=/^[A-Za-z0-9_-]{10,80}$/;
export function songOf(text){let u;try{u=new URL(/^https?:\/\//i.test(String(text).trim())?String(text).trim():'https://'+String(text).trim())}catch{return ''}
  const host=u.hostname.replace(/^(www|m|music)\./,''),parts=u.pathname.split('/').filter(Boolean);let v='',l=u.searchParams.get('list')||'';
  if(host==='youtu.be')v=parts[0]||'';else if(host==='youtube.com'||host==='youtube-nocookie.com')v=u.searchParams.get('v')||(['live','shorts','embed'].includes(parts[0])?parts[1]||'':'');else return '';
  if(!V.test(v))v='';
  // Playlists that YouTube makes up for one person (RD...) do not play on other websites. The song itself does.
  if(!L.test(l)||/^(RD(?!CLAK)|LL|WL|LM)/.test(l))l='';return l?v+','+l:v}
/** `home` is our own address. YouTube needs it before it listens to our pause and volume buttons. */
export function playerUrl(song,home=''){const [v='',l='']=String(song).split(','),q=new URLSearchParams({autoplay:'1',loop:'1',playsinline:'1',rel:'0',...(home?{enablejsapi:'1',origin:home}:{})});if(l){q.set('listType','playlist');q.set('list',l)}else q.set('playlist',v);return `https://www.youtube-nocookie.com/embed/${v||'videoseries'}?${q}`}
/** Music that is only sound: Kiti's own tune, an MP3 or online radio. It may play while its box is hidden. YouTube may not. */
export const CALM='kiti:calm',soundUrl=song=>song===CALM?'/sounds/calm.mp3':/^https:\/\//.test(song)?song:'';
/** A secure link to a sound file or radio station, or nothing. */
export function soundOf(text){let u;try{u=new URL(String(text).trim())}catch{return ''}if(u.protocol!=='https:'||u.username||u.password||!u.hostname.includes('.')||/(^|\.)(youtube(-nocookie)?\.com|youtu\.be)$/.test(u.hostname))return '';u.hash='';const s=u.href.replace(/['"<>\\]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());return s.length<=400?s:''}
