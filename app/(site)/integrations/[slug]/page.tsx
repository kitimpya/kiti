import {notFound} from 'next/navigation';import {Page} from '../../../../components/Page';import {GUIDES} from '../../../../content/integrations';import {meta} from '../../../../lib/pages';
type A={params:Promise<{slug:string}>};
export const dynamicParams=false,generateStaticParams=()=>Object.keys(GUIDES).map(slug=>({slug}));
export const generateMetadata=async({params}:A)=>meta('/integrations/'+(await params).slug);
export default async function I({params}:A){const {slug}=await params,g=GUIDES[slug];if(!g)notFound();return <Page path={'/integrations/'+slug} h1={g.h1} lead={g.lead} next={g.next} article><div className="prose">{g.body}</div></Page>}
