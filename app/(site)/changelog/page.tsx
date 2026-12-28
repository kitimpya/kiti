import {Page} from '../../../components/Page';import {CHANGES} from '../../../content/changelog';import {meta} from '../../../lib/pages';
export const metadata=meta('/changelog');
export default function C(){return <Page path="/changelog" h1="What is new" lead="Every change to Kiti, newest first."><ol className="log">{CHANGES.map(([d,t,items])=><li key={t}><time dateTime={d}>{new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})}</time><div><h2>{t}</h2><ul>{items.map(x=><li key={x}>{x}</li>)}</ul></div></li>)}</ol></Page>}
