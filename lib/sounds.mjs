/** Which actions play a sound, and which sound. Kept on this device. */
export const TUNES=[['drops','Three water drops'],['drop','One big drop'],['drop-small','One small drop'],['contact','Soft bell']];
export const ALWAYS=['whatsapp_click','call_click','add_to_cart','checkout','order','payment'];
export const FRESH={visit:true,tune:'drops',volume:75,on:['whatsapp_click','call_click','add_to_cart','checkout','order','payment']};
/** Repairs what was saved, so an old or broken value never stops the sound. */
export function tidy(x){const o=x&&typeof x==='object'?x:{},v=Number(o.volume);return {visit:o.visit!==false,tune:TUNES.some(t=>t[0]===o.tune)?o.tune:FRESH.tune,volume:Number.isFinite(v)?Math.min(100,Math.max(5,Math.round(v))):FRESH.volume,on:Array.isArray(o.on)?[...new Set(o.on.filter(n=>/^[a-z0-9_:-]{1,64}$/.test(n)))].slice(0,60):[...FRESH.on]}}
