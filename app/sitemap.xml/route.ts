import {HOME} from '../../lib/config';import {GROUPS} from '../../lib/pages';import {xml} from '../../lib/xml';
export const dynamic='force-static';
/** The one address to give Google. It points to a smaller sitemap for each group of pages. */
export const GET=()=>xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${GROUPS.map(g=>`<sitemap>\n<loc>${HOME}/sitemap-${g.id}.xml</loc>\n<lastmod>${g.pages.map(p=>p.date).sort().at(-1)}</lastmod>\n</sitemap>`).join('\n')}\n</sitemapindex>`);
