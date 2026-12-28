import {notFound} from 'next/navigation';import {Page,Shot} from '../../../../components/Page';import {STORIES} from '../../../../content/use-cases';import {meta} from '../../../../lib/pages';
type A={params:Promise<{slug:string}>};
export const dynamicParams=false,generateStaticParams=()=>Object.keys(STORIES).map(slug=>({slug}));
export const generateMetadata=async({params}:A)=>meta('/use-cases/'+(await params).slug);
export default async function U({params}:A){const {slug}=await params,s=STORIES[slug];if(!s)notFound();return <Page path={'/use-cases/'+slug} h1={s.h1} lead={s.lead} side={<Shot name={s.shot[0]} alt={s.shot[1]} first/>} next={s.next} article><div className="prose">{s.body}</div></Page>}
