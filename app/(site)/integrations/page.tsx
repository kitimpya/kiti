import {Mark} from '../../../components/Bits';import {Page,Rows} from '../../../components/Page';import {READY} from '../../../content/integrations';import {meta,under} from '../../../lib/pages';
export const metadata=meta('/integrations');
export default function I(){return <Page path="/integrations" h1="Works with what you already use" lead="If you can paste one line into your website, you can use Kiti. Payments come from Paystack.">
  <section className="group"><h2>Set up in a few steps</h2><Rows paths={under('/integrations').map(p=>p.path)}/></section>
  <section className="group"><h2>Ready without any setup</h2><ul className="ready">{READY.map(([m,n,t])=><li key={n}><Mark name={m}/><h3>{n}</h3><p>{t}</p></li>)}</ul></section>
  <section className="group"><h2>Not on this list?</h2><div className="prose"><p>Plain HTML, Laravel, Wix, Webflow and other builders work too, as long as they let you add code to the header. See <a href="/documentation#install">Add the code</a>.</p><p>Kiti does not connect to Safaricom’s Daraja, Pesapal, Flutterwave or Stripe today. If you need one of them, <a href="mailto:hello@kiti.co.ke">tell us which</a>.</p></div></section></Page>}
