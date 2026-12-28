import {Page,Rows} from '../../../components/Page';import {meta,under} from '../../../lib/pages';
export const metadata=meta('/free-tools');
export default function F(){return <Page path="/free-tools" h1="Free tools" lead="Small tools for selling online in Kenya. No account, no email, and what you type stays on your phone." next={['/templates','/glossary']}><section className="group"><h2>Pick a tool</h2><Rows paths={under('/free-tools').map(p=>p.path)}/></section></Page>}
