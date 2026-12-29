import {sharedGlobe} from '../../../../lib/shared-globe';
export const dynamic='force-dynamic';
export async function GET(_:Request,{params}:{params:Promise<{token:string}>}){const H={'Cache-Control':'no-store'};
  try{const d=await sharedGlobe((await params).token);return Response.json(d,{status:d?200:404,headers:H})}catch{return Response.json(null,{status:503,headers:H})}}
