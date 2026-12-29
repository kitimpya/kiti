import {HOME} from '../../lib/config';import {PLANS} from '../../content/plans';import {PAGES,under,type P} from '../../lib/pages';
export const dynamic='force-static';
const line=(p:P)=>`- [${p.name}](${HOME}${p.path}): ${p.about}`;
/** A plain map of the website for AI assistants (llmstxt.org). Google Search does not use it. */
export function GET(){const main=PAGES.filter(p=>!p.parent&&p.path!=='/'),hubs=main.filter(p=>under(p.path).length);
  return new Response(`# Kiti

> Kiti is website analytics made in Kenya. It shows where each visitor came from, which county they are in, whether they tapped WhatsApp or Call, and which source brought sales paid through Paystack, including M-Pesa.

Facts:
- A website owner adds one line of code. The script is under 3 KB.
- Price: ${PLANS.map(p=>`${p.name} KES ${p.price.toLocaleString('en')} a month (${p.sites}, ${p.visits})`).join('; ')}. Yearly is ten months. 14-day free trial, no card.
- It names visits from Google, Facebook, Instagram, TikTok, WhatsApp, ChatGPT, Claude, Gemini, Perplexity and more.
- It does not see names, phone numbers or emails. County is an estimate, and mobile data often shows Nairobi.
- M-Pesa sales are linked when they are paid through Paystack. Payments straight to a Till or Paybill are not.
- It does not record visits as video, and has no team accounts yet.
- Contact: hello@kiti.co.ke

## Main pages

${main.map(line).join('\n')}

${hubs.map(h=>`## ${h.name}\n\n${under(h.path).map(line).join('\n')}`).join('\n\n')}
`,{headers:{'Content-Type':'text/plain; charset=utf-8'}})}
