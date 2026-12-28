import {SharedGlobe} from '../../../../components/SharedGlobe';
const title='Watch this website live',description='A live globe of the people on a website right now. Counted by Kiti.';
export const metadata={title,description,robots:{index:false},openGraph:{title,description,images:['/og/globe.jpg']},twitter:{card:'summary_large_image',title,description,images:['/og/globe.jpg']}};
export default async function Page({params}:{params:Promise<{token:string}>}){return <SharedGlobe token={(await params).token}/>}
