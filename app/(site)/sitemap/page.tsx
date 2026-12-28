import {Page} from '../../../components/Page';import {GROUPS,meta} from '../../../lib/pages';
export const metadata=meta('/sitemap');
export default function S(){return <Page path="/sitemap" h1="All pages" lead="Everything on Kiti in one list.">
  <div className="all-pages">{GROUPS.map(g=><section key={g.id}><h2>{g.name}</h2><ul>{g.pages.filter(p=>p.path!=='/sitemap').map(p=><li key={p.path}><a href={p.path}>{p.name}</a></li>)}{g.id==='pages'&&<><li><a href="/signup">Create account</a></li><li><a href="/login">Sign in</a></li></>}</ul></section>)}</div></Page>}
