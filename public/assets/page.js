import { initShell, $, rpc, renderText } from './common.js';
initShell();

// Pages edited in the admin replace the built-in text.
const slug = location.pathname.replace(/^\/|\/$/g, '');
if (/^[a-z0-9-]{2,40}$/.test(slug)) {
  rpc('kiti_page', { p_slug: slug }).then(p => {
    if (!p?.body) return;
    const h1 = $('main h1'), prose = $('main .prose');
    if (h1) h1.textContent = p.title;
    if (prose) prose.innerHTML = renderText(p.body);
    if (p.title) document.title = `${p.title} · KITI.CO.KE`;
  }).catch(() => {});
}
