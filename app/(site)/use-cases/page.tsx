import {Page,Rows} from '../../../components/Page';import {meta} from '../../../lib/pages';
export const metadata=meta('/use-cases');
export default function U(){return <Page path="/use-cases" h1="What do you want to find out?" lead="Pick the question you have today. Each page shows what to set up, what the numbers mean and what to do next.">
  <section className="group"><h2>By question</h2><Rows paths={['/use-cases/whatsapp-clicks','/use-cases/ads-that-work','/use-cases/mpesa-sales','/use-cases/visitors-by-county']}/></section>
  <section className="group"><h2>By business</h2><Rows paths={['/use-cases/online-shops','/use-cases/property-and-house-plans','/use-cases/marketing-agencies']}/></section></Page>}
