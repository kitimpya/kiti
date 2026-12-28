import {Mascot} from '../../components/Mascot';import {Top} from '../../components/Top';import {UserNav} from '../../components/UserNav';
export const metadata={title:'Page not found'};
export default function Missing(){return <div className="site lost"><Top><a href="/docs">Docs</a><UserNav/></Top><main><div className="lost-art"><Mascot cheer={0}/></div><h1>Nobody has visited this page</h1><p>The address may be old or mistyped.</p><div className="row"><a className="btn" href="/">Go to the home page</a><a className="btn plain-btn" href="/app">Your websites</a></div></main></div>}
