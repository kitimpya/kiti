import {Page} from '../../../components/Page';import {WORDS} from '../../../content/glossary';import {HOME} from '../../../lib/config';import {slug} from '../../../lib/link.mjs';import {meta} from '../../../lib/pages';
export const metadata=meta('/glossary');
const id=(w:string)=>slug(w.replace(/\(.*/,'')),letters=[...new Set(WORDS.map(w=>w[0][0]!))];
const facts={'@type':'DefinedTermSet','@id':HOME+'/glossary#words',name:'Website analytics and ads words',hasDefinedTerm:WORDS.map(([w,m])=>({'@type':'DefinedTerm','@id':HOME+'/glossary#'+id(w),name:w,description:m}))};
export default function G(){return <Page path="/glossary" h1="Words you meet in ads and analytics" lead={`${WORDS.length} words in plain English, with examples from Kenya.`} next={['/use-cases','/free-tools']} facts={[facts]}>
  <nav className="az" aria-label="Go to a letter">{letters.map(l=><a key={l} href={'#'+id(WORDS.find(w=>w[0][0]===l)![0])}>{l}</a>)}</nav>
  <dl className="words">{WORDS.map(([w,m,e])=><div key={w} id={id(w)}><dt>{w}</dt><dd>{m}<span>{e}</span></dd></div>)}</dl></Page>}
