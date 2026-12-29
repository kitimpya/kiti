import type {Metadata} from 'next';import {SharedGlobe} from '../../../../components/SharedGlobe';import {sharedGlobe} from '../../../../lib/shared-globe';
type Props={params:Promise<{token:string}>};
/** What apps show when the link is posted: the website that shared it and a picture of its globe at that moment. */
export async function generateMetadata({params}:Props):Promise<Metadata>{const t=(await params).token,g=await sharedGlobe(t).catch(()=>null);
  const title=g?`See who is on ${g.domain} right now`:'Watch this website live',description=g?`A live globe of the people on ${g.domain}. Counted by Kiti.`:'A live globe of the people on a website right now. Counted by Kiti.';
  // The address changes each minute, so an app that asks again gets a new picture. The size lets apps show the large picture the first time a link is posted.
  const image={url:g?`/og/globe/${t}?at=${Math.floor(Date.now()/60000)}`:'/og/globe.jpg',width:1200,height:630,type:'image/jpeg',alt:g?`Live globe of the people on ${g.domain}`:'The Earth seen from space, with the faces of people on a website'};
  return {title,description,robots:{index:false},openGraph:{type:'website',siteName:'Kiti',locale:'en_KE',url:'/globe/'+encodeURIComponent(t),title,description,images:[image]},twitter:{card:'summary_large_image',title,description,images:[image]}}}
export default async function Page({params}:Props){return <SharedGlobe token={(await params).token}/>}
