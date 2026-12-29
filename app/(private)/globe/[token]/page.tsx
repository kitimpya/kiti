import type {Metadata} from 'next';import {SharedGlobe} from '../../../../components/SharedGlobe';
type Props={params:Promise<{token:string}>};
const title='Watch this website live',description='A live globe of the people on a website right now. Counted by Kiti.';
// The size and type are written out so apps can show the large picture the first time a link is posted, before they have downloaded it.
// Apps keep old pictures. Raise the number when the picture changes.
const image={url:'/og/globe.jpg?v=2',width:1200,height:630,type:'image/jpeg',alt:'A globe with the faces of people on a website, and cards that show where each one came from. Example data.'};
export async function generateMetadata({params}:Props):Promise<Metadata>{return {title,description,robots:{index:false},openGraph:{type:'website',siteName:'Kiti',locale:'en_KE',url:'/globe/'+encodeURIComponent((await params).token),title,description,images:[image]},twitter:{card:'summary_large_image',title,description,images:[image]}}}
export default async function Page({params}:Props){return <SharedGlobe token={(await params).token}/>}
