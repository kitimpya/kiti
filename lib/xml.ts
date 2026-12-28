export const esc=(s:string)=>s.replace(/[<>&'"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]!));
export const xml=(body:string)=>new Response('<?xml version="1.0" encoding="UTF-8"?>\n'+body+'\n',{headers:{'Content-Type':'application/xml; charset=utf-8'}});
