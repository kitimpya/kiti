#!/usr/bin/env node
import { createHash } from 'node:crypto';
// KITI.CO.KE static site builder. No dependencies: Node 18+.
// - Copies /public to /dist
// - Fetches public data from Supabase's read-only RPC API (or uses --fixtures <dir>)
// - Generates SEO pages only where real data exists (no empty or duplicate pages)
// - Writes sitemap.xml, robots.txt, _headers, _redirects, 404.html
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pages as LEGAL } from './content.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist');
const args = process.argv.slice(2);
const fixturesDir = args.includes('--fixtures') ? path.resolve(args[args.indexOf('--fixtures') + 1]) : null;
const cfgText = await fs.readFile(path.join(ROOT, 'public/assets/config.js'), 'utf8');
const pick = k => (cfgText.match(new RegExp(`${k}:\\s*'([^']*)'`)) || [])[1];
const SITE = process.env.SITE_URL || pick('SITE_URL');
const SB_URL = process.env.SUPABASE_URL || pick('SUPABASE_URL');
const SB_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || pick('SUPABASE_KEY');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = s => String(s).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const initials = n => String(n || '?').replace(/[^A-Za-z' ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const OFFICE = {
  president: 'President', deputy_president: 'Deputy President', vice_president: 'Vice-President', prime_minister: 'Prime Minister',
  governor: 'Governor', deputy_governor: 'Deputy Governor', senator: 'Senator', nominated_senator: 'Nominated Senator',
  woman_rep: 'County Woman Representative', mp: 'Member of Parliament', nominated_mp: 'Nominated Member of Parliament',
  speaker_senate: 'Speaker of the Senate', speaker_national_assembly: 'Speaker of the National Assembly',
  deputy_speaker_senate: 'Deputy Speaker of the Senate', deputy_speaker_national_assembly: 'Deputy Speaker of the National Assembly',
  senate_majority_leader: 'Senate Majority Leader', senate_minority_leader: 'Senate Minority Leader',
  na_majority_leader: 'National Assembly Majority Leader', na_minority_leader: 'National Assembly Minority Leader'
};
const CLASS = { current_officeholder: 'Current officeholder (per source file)', former_officeholder: 'Former officeholder', historical_record: 'Historical record' };

// ---------------------------------------------------------------- data
async function rpc(name, body = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r.json();
}
async function loadData() {
  if (fixturesDir) {
    const read = async f => JSON.parse(await fs.readFile(path.join(fixturesDir, f), 'utf8'));
    return { directory: await read('directory.json'), parties: await read('parties.json'), source: 'fixtures' };
  }
  try { const [directory, parties] = await Promise.all([rpc('kiti_directory'), rpc('kiti_parties')]); return { directory, parties, source: 'live' }; }
  catch (e) { console.warn(`! Could not fetch live data (${e.message}). Building without data pages.`); return { directory: [], parties: { full: [], provisional: [] }, source: 'none' }; }
}

// ---------------------------------------------------------------- icons
const iconsSrc = await fs.readFile(path.join(ROOT, 'public/assets/icons.js'), 'utf8');
const ICONS = JSON.parse(iconsSrc.match(/export const ICONS = (\{.*\});/)[1]);
const icon = (n, c = '') => `<svg class="i ${c}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[n] || ''}</svg>`;

// ---------------------------------------------------------------- layout
const THEME_INIT = "try{var t=localStorage.getItem('kiti-theme');if(!t){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t}catch(e){}";
const GTM_INIT = `
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({'gtm.start': Date.now(), event: 'gtm.js'});
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
`;
const GTM_HASH = createHash('sha256').update(GTM_INIT).digest('base64');
const THEME_HASH = createHash('sha256').update(THEME_INIT).digest('base64');

function layout({ title, description, pathname, body, jsonld = [], noindex = false, ogImage = '/media/og-default.png', script = '/assets/page.js', current = '' }) {
  const canonical = SITE + pathname;
  const fullTitle = pathname === '/' ? title : `${title} · KITI.CO.KE`;
  const nav = [['/leaders/', 'Leaders'], ['/parties/', 'Parties'], ['/results/', 'Results'], ['/methodology/', 'How it works']];
  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<script>${GTM_INIT}</script>
<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-5BR8WDB9"></script>
<meta name="google-site-verification" content="g7VTs6zxu0ZqweQfjeBftTwfQ4_cNWy8Jc2ohcg42Q8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${noindex ? '<meta name="robots" content="noindex, nofollow">' : ''}
<meta name="theme-color" content="#f3eee3">
<meta property="og:type" content="website">
<meta property="og:site_name" content="KITI.CO.KE">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(SITE + ogImage)}">
<meta property="og:image:width" content="${pathname === '/' ? 1360 : 1200}"><meta property="og:image:height" content="${pathname === '/' ? 714 : 630}">
<meta property="og:locale" content="en_KE">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(fullTitle)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(SITE + ogImage)}">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" href="/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preconnect" href="${SB_URL}" crossorigin>
${[script, ...['common', 'config', 'i18n', 'icons', ...(script === '/assets/app.js' ? ['map', 'feed'] : [])].map(n => '/assets/' + n + '.js')]
  .map(src => `<link rel="modulepreload" href="${src}?v=${ASSET_V}">`).join('\n')}
${script === '/assets/app.js' ? '<link rel="preload" href="/data/counties.topojson" as="fetch" crossorigin>' : ''}
<link rel="preload" href="/fonts/bricolage-grotesque-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/kiti.css?v=${ASSET_V}">
<script>${THEME_INIT}</script>
${jsonld.map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
<a class="skip btn sm" href="#main">Skip to content</a>
<div class="topstrip" id="topBar" hidden></div>
<header class="bar">
  <a class="brand" href="/" aria-label="KITI.CO.KE home"><img src="/media/kiti-logo.svg" width="32" height="32" alt=""><span>kiti<b>.co.ke</b></span></a>
  <nav class="nav" aria-label="Main">${nav.map(([h, l]) => `<a href="${h}"${current === h ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
  <div class="barright">
    <span class="pill" title="People online now and total visits, counted on our server"><i class="blink" aria-hidden="true"></i><span><b id="statOnline" class="tnum">–</b> <span data-i18n="online">online</span></span><span class="hide-s dim">·</span><span class="hide-s"><b id="statVisits" class="tnum">–</b> <span data-i18n="visits">visits</span></span></span>
    <button class="btn sm sq ghost" id="langBtn" type="button" aria-label="Kiswahili" hidden><span class="lang">SW</span></button>
    <button class="btn sm sq ghost" id="themeBtn" type="button" aria-label="Switch light or dark mode">${icon('moon')}</button>
    <button class="btn sm ghost hide-s" id="supportBtn" type="button">${icon('hand-heart')}<span data-i18n="support">Support us</span></button>
    <button class="btn sm lime" id="joinBtn" type="button">${icon('user-plus')}<span class="hide-s" data-i18n="join">Nominate aspirant</span></button>
  </div>
</header>
<main id="main" class="wrap">
<aside class="sponsor-slot" id="sponsorSlot" aria-label="Sponsored" hidden></aside>
${body}
</main>
<footer class="foot">
  <div class="wrap">
    <nav aria-label="Footer">
      <button class="link" id="supportBtnFoot" type="button">Support us</button>
      <a href="/contact/">Contact us</a>
    </nav>
    <p>© ${new Date().getFullYear()} KITI.CO.KE · <i>Kiti ni ya nani? Every seat matters.</i></p>
  </div>
</footer>
<nav class="tabbar" aria-label="Menu">
  <a href="/"${current === '' && pathname === '/' ? ' aria-current="page"' : ''}>${icon('home')}<span data-i18n="tabVote">Vote</span></a>
  <a href="/results/"${pathname === '/results/' ? ' aria-current="page"' : ''}>${icon('trophy')}<span data-i18n="tabResults">Results</span></a>
  <button type="button" class="tab-cta" id="tabNominate">${icon('user-plus')}<span data-i18n="tabNominate">Nominate</span></button>
  <a href="/leaders/"${pathname.startsWith('/leaders/') ? ' aria-current="page"' : ''}>${icon('users')}<span data-i18n="tabLeaders">Leaders</span></a>
  <button type="button" id="tabMore">${icon('menu')}<span data-i18n="tabMore">Menu</span></button>
</nav>
<script type="module" src="${script}?v=${ASSET_V}"></script>
</body>
</html>`;
}
const crumbs = items => `<nav class="breadcrumb" aria-label="Breadcrumb"><ol>${items.map(([h, l], i) => `<li>${i === items.length - 1 ? `<span aria-current="page">${esc(l)}</span>` : `<a href="${h}">${esc(l)}</a>`}</li>`).join('')}</ol></nav>`;
const crumbLd = items => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([h, l], i) => ({ '@type': 'ListItem', position: i + 1, name: l, item: SITE + h })) });

const PERSON_ICON = '<svg class="ph-icon" viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="37" r="17"/><path d="M15 92c2-20 16-32 33-32s31 12 33 32z"/></svg>';
const avatar = (p, size = '') => p.photo ? `<span class="avatar photo ${size}" aria-hidden="true"><img src="${esc(p.photo)}" alt="" width="88" height="88" loading="lazy"></span>` : `<span class="avatar noimg ${size}" aria-hidden="true">${PERSON_ICON}</span>`;
function personCard(p) {
  return `<li><a href="/leaders/${esc(p.slug)}/">${avatar(p)}<span>${esc(p.name)}<small>${esc(OFFICE[p.office] || p.office)}${p.party ? ` · ${p.party_logo ? `<img class="plogo" src="${esc(p.party_logo)}" alt="" width="16" height="16" loading="lazy">` : ''}${esc(p.party)}` : ''}${p.under_review ? ' · under review' : ''}</small></span></a></li>`;
}

// ---------------------------------------------------------------- pages
const pagesOut = []; // {path, html, priority}
const add = (pathname, html, priority = 0.5, index = true) => pagesOut.push({ pathname, html, priority, index });

function homePage(areas) {
  const body = `
<section class="hero" aria-labelledby="heroTitle">
  <p class="label">${icon('map', 'sm')} kenya · 2026–27 season</p>
  <h1 id="heroTitle">Kiti ni ya nani?</h1>
  <p class="sub"><mark id="heroSub" data-i18n="heroSub">Every seat matters.</mark></p>
  <p class="facts" id="heroFacts" data-i18n="facts">47 counties. 6 elective positions. Your voice.</p>
</section>
<section class="card card-b" id="basicHome">
  <h2>Explore Kiti</h2>
  <nav class="actions" aria-label="Browse Kiti">
    <a class="btn lime" href="/counties/">Counties</a>
    <a class="btn ghost" href="/leaders/">Leaders</a>
    <a class="btn ghost" href="/results/">Results</a>
    <a class="btn ghost" href="/parties/">Parties</a>
  </nav>
  <p class="small">If the interactive map does not open, use the links above or open this page in your phone’s browser.</p>
  <a href="" class="btn sm ghost">Reload page</a>
</section>
<script type="application/json" id="homeAreas">${JSON.stringify(areas).replace(/</g, '\\u003c')}</script>
<nav class="seats" id="seats" aria-label="Choose an elective seat"></nav>
<section class="stage">
  <div class="map-column">
  <article class="card" aria-label="Map of Kenya">
    <div class="card-h"><div class="crumbs" id="crumbs" aria-label="Selected area"></div><a class="btn sm ghost" id="areaPageLink" href="#" hidden>${icon('external-link', 'sm')}Area page</a></div>
    <div class="search">${icon('search')}
      <input id="areaSearch" type="search" placeholder="Find a county, constituency or ward" aria-label="Find a county, constituency or ward" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="searchResults" data-i18n-attr="placeholder:search;aria-label:search">
      <ul id="searchResults" class="results-list" role="listbox" hidden></ul>
    </div>
    <div class="mapbox">
      <svg id="map" role="group" aria-label="Interactive map: counties, constituencies and wards"></svg>
      <div class="maptools">
        <button class="btn sq" id="zoomIn" type="button" aria-label="Zoom in" data-i18n-attr="aria-label:zoomIn">${icon('plus')}</button>
        <button class="btn sq" id="zoomOut" type="button" aria-label="Zoom out" data-i18n-attr="aria-label:zoomOut">${icon('minus')}</button>
        <button class="btn sq" id="zoomReset" type="button" aria-label="Reset map" data-i18n-attr="aria-label:reset">${icon('rotate-ccw')}</button>
      </div>
      <div class="maptip" id="mapTip" aria-live="polite">Tap a county</div>
      <div class="maploading" id="mapLoading">Loading…</div>
    </div>
    <div class="livebarwrap"><label class="small" for="mapSeat">Live map</label>
      <select id="mapSeat" class="field sm"><option value="president">President, by county</option><option value="governor">Governor</option><option value="senator">Senator</option><option value="woman_rep">Woman Representative</option></select>
      <div class="legend" id="liveLegend" aria-live="polite"></div></div>
  </article>
<section class="live-card card" aria-label="Live votes">
  <div class="card-b">
    <div class="live-h"><h2><span class="livetag"><i></i></span><span data-i18n="liveVotes">Live votes</span></h2>
      <div class="live-tot"><span class="lt in" title="Vote in today">↑ <b id="inCount">0</b></span><span class="lt out" title="Vote out today">↓ <b id="outCount">0</b></span></div></div>
    <p class="small dim" id="liveScope" style="margin:2px 0 8px">Across Kenya</p><div id="liveList"></div>
    <button class="btn sm ghost" type="button" style="margin-top:14px" data-jpg="live-votes">Download JPG</button>
  </div>
</section>
  </div>
  <article class="card contest" aria-live="polite" aria-labelledby="contestTitle">
    <div class="card-b" style="border-bottom:var(--b) solid var(--line)">
      <p class="eyebrow" id="eyebrow">national contest</p>
      <h2 id="contestTitle">Kenya · President</h2>
      <p class="loc" id="contestLoc">Kenya · national</p>
      <div class="tabs" id="countyTabs" role="group" aria-label="County seat" hidden>
        <button class="chip" type="button" data-seat="governor" data-i18n="governor_l">Governor</button>
        <button class="chip" type="button" data-seat="senator" data-i18n="senator_l">Senator</button>
        <button class="chip" type="button" data-seat="woman_rep" data-i18n="woman_rep_l">Woman Representative</button>
      </div>
    </div>
    <div class="kpis"><div class="kpi"><b id="kRound">–</b><span data-i18n="round">round</span></div><div class="kpi"><b id="kStatus">–</b><span data-i18n="status">status</span></div><div class="kpi"><b id="kLeft">–</b><span data-i18n="inRace">in the race</span></div></div>
    <div class="clock"><small id="clockLabel">next daily reveal</small><strong id="clock" class="tnum">…</strong><small id="clockTz">Nairobi time</small></div>
    <div class="card-b" id="contestBody"><p class="dim">Loading…</p></div>
    <div class="card-f actions">
      <button class="btn sm lime" type="button" data-jpg="race">Download JPG</button>
      <button class="btn sm ghost" id="shareBtn" type="button">${icon('share-2', 'sm')}<span data-i18n="share">Share</span></button>
      <button class="btn sm ghost" id="reportBtn" type="button">${icon('flag', 'sm')}<span data-i18n="report">Report or correct</span></button>
      <a class="btn sm ghost" href="/methodology/">${icon('info', 'sm')}<span data-i18n="how">How it works</span></a>
    </div>
  </article>
</section>

<section class="solo">
  <article class="card"><div class="card-b"><h2 style="font-size:24px;margin-bottom:10px" data-i18n="history">Round history</h2><div id="history"></div></div></article>
</section>`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: 'KITI.CO.KE', url: SITE + '/', inLanguage: ['en', 'sw'], description: 'Independent, unofficial Kenyan political information and public participation platform.' },
    { '@context': 'https://schema.org', '@type': 'Organization', name: 'KITI.CO.KE', url: SITE + '/', logo: SITE + '/icon-512.png', slogan: 'Every seat matters.' }
  ];
  add('/', layout({ title: 'KITI.CO.KE · Kiti ni ya nani? Every seat matters.', description: 'Explore Kenyan leaders by county, constituency and ward, compare profiles and take part in clearly labelled unofficial rounds. Independent and not affiliated with the IEBC.', pathname: '/', ogImage: '/media/kiti-homepage.jpg', body, jsonld, script: '/assets/app.js' }), 1.0);
}

function areaSections({ cfg, childrenTitle, childrenHtml }) {
  const data = `<script type="application/json" id="areaData">${JSON.stringify({ code: cfg.code, county: cfg.county, constituency: cfg.constituency, seats: cfg.seats }).replace(/</g, '\\u003c')}</script>`;
  return `${data}<section class="races" id="areaRaces" aria-label="Races"></section>
<section class="live-card card" aria-label="Live votes" style="margin-top:16px">
  <div class="card-b">
    <div class="live-h"><h2><span class="livetag"><i></i></span><span data-i18n="liveVotes">Live votes</span></h2>
      <div class="live-tot"><span class="lt in" title="Vote in today">↑ <b id="inCount">0</b></span><span class="lt out" title="Vote out today">↓ <b id="outCount">0</b></span></div></div>
    <div id="liveList"></div>
    <button class="btn sm ghost" type="button" style="margin-top:14px" data-jpg="live-votes">Download JPG</button>
  </div>
</section>
${childrenHtml ? `<h2 class="sub-h">${esc(childrenTitle)}</h2>${childrenHtml}` : ''}`;
}
const holdersHtml = list => list.length ? `<ul class="grid-list">${list.map(personCard).join('')}</ul><p class="small dim" style="margin-top:6px">From the KITI leaders file dated 16 December 2026. Officeholders are not presented as 2027 candidates.</p>` : '<p class="small dim">No officeholder record yet.</p>';

function areaPages(areas, directory) {
  const countyName = Object.fromEntries(areas.counties);
  const constName = Object.fromEntries(areas.constituencies.map(c => [c[0], c[1]]));
  const constCounty = Object.fromEntries(areas.constituencies.map(c => [c[0], c[2]]));
  const wardCount = new Map(); for (const w of areas.wards) wardCount.set(slug(w[1]), (wardCount.get(slug(w[1])) || 0) + 1);
  const wardSlug = w => wardCount.get(slug(w[1])) > 1 ? `${slug(w[1])}-${slug(constName[w[2]])}` : slug(w[1]);
  const vConst = {}, vCounty = {};
  for (const w of areas.wards) { vConst[w[2]] = (vConst[w[2]] || 0) + (w[3] || 0); vCounty[constCounty[w[2]]] = (vCounty[constCounty[w[2]]] || 0) + (w[3] || 0); }
  const byCounty = new Map();
  for (const p of directory) if (p.county_code) (byCounty.get(p.county_code) || byCounty.set(p.county_code, []).get(p.county_code)).push(p);
  const countyList = []; const countyCode = Object.fromEntries(areas.counties.map(([c, n]) => [slug(n), c]));

  for (const [code, name] of areas.counties) {
    const s = slug(name); countyList.push([s, name]);
    const people = (byCounty.get(code) || []).filter(p => p.record_class === 'current_officeholder');
    const consts = areas.constituencies.filter(c => c[2] === code);
    const order = ['governor', 'deputy_governor', 'senator', 'woman_rep', 'nominated_senator'];
    const county = people.filter(p => order.includes(p.office)).sort((a, b) => order.indexOf(a.office) - order.indexOf(b.office));
    const mps = people.filter(p => p.office === 'mp');
    const items = [['/', 'Home'], ['/counties/', 'Counties'], [`/counties/${s}/`, `${name} County`]];
    const cfg = { code, level: 'county', name: `${name} County`, county: code, seats: ['governor', 'senator', 'woman_rep', 'president'], voters: vCounty[code] || 0,
      links: Object.fromEntries(consts.map(c => ['C' + c[0], `/constituencies/${slug(c[1])}/`])), names: Object.fromEntries(consts.map(c => ['C' + c[0], c[1]])) };
    const children = `<div class="chips">${consts.map(([cc, cn]) => `<a class="chip" href="/constituencies/${slug(cn)}/">${esc(cn)}</a>`).join('')}</div>`;
    const body = `${crumbs(items)}<section class="page area-page"><h1 class="with-flag">${flag(code, 'lg')}${esc(name)} County</h1>
${areaSections({ cfg, childrenTitle: 'Constituencies', childrenHtml: children })}</section>`;
    add(`/counties/${s}/`, layout({ title: `${name} County: leaders, seats and simulation`, description: `${name} County, Kenya: Governor, Senator and Woman Representative, ${consts.length} constituencies, ${fmtN(vCounty[code])} registered voters, KITI contests and a results simulator.`, pathname: `/counties/${s}/`, body, jsonld: [crumbLd(items)], script: '/assets/area.js' }), 0.7);
  }
  add('/counties/', layout({ title: 'Kenya\'s 47 counties', description: 'Browse all 47 counties of Kenya, their elective seats and simulations.', pathname: '/counties/', body: `${crumbs([['/', 'Home'], ['/counties/', 'Counties']])}<section class="page"><h1>47 counties</h1><ul class="grid-list">${countyList.sort((a, b) => a[1].localeCompare(b[1])).map(([s, n]) => `<li><a href="/counties/${s}/" class="county-link">${flag(countyCode[s])}<span>${esc(n)} County</span></a></li>`).join('')}</ul></section>` }), 0.6);

  for (const [code, name, cc] of areas.constituencies) {
    const s = slug(name); const cname = countyName[cc];
    const mp = directory.filter(p => p.constituency_code === 'C' + code && p.office === 'mp');
    const wards = areas.wards.filter(w => w[2] === code);
    const items = [['/', 'Home'], ['/counties/', 'Counties'], [`/counties/${slug(cname)}/`, `${cname} County`], [`/constituencies/${s}/`, name]];
    const cfg = { code: 'C' + code, level: 'constituency', name, county: cc, seats: ['mp', 'president'], voters: vConst[code] || 0,
      links: Object.fromEntries(wards.map(w => ['W' + w[0], `/wards/${wardSlug(w)}/`])), names: Object.fromEntries(wards.map(w => ['W' + w[0], w[1]])) };
    const children = `<div class="chips">${wards.map(w => `<a class="chip" href="/wards/${wardSlug(w)}/">${esc(w[1])}</a>`).join('')}</div>`;
    const body = `${crumbs(items)}<section class="page area-page"><h1 class="with-flag">${flag(cc)}${esc(name)}</h1>
${areaSections({ cfg, childrenTitle: 'Wards', childrenHtml: children })}</section>`;
    add(`/constituencies/${s}/`, layout({ title: `${name} constituency, ${cname} County`, description: `${name} constituency in ${cname} County, Kenya: MP, ${wards.length} wards, ${fmtN(vConst[code])} registered voters, KITI contests and a results simulator.`, pathname: `/constituencies/${s}/`, body, jsonld: [crumbLd(items)], script: '/assets/area.js' }), 0.6);
  }

  for (const w of areas.wards) {
    const [code, name, kc, voters] = w; const s = wardSlug(w); const kname = constName[kc]; const cc = constCounty[kc]; const cname = countyName[cc];
    const sib = areas.wards.filter(x => x[2] === kc);
    const items = [['/', 'Home'], ['/counties/', 'Counties'], [`/counties/${slug(cname)}/`, `${cname} County`], [`/constituencies/${slug(kname)}/`, kname], [`/wards/${s}/`, name]];
    const cfg = { code: 'W' + code, level: 'ward', name: `${name} Ward`, county: cc, constituency: 'C' + kc, seats: ['mca', 'mp'], voters: voters || 0,
      links: Object.fromEntries(sib.map(x => ['W' + x[0], `/wards/${wardSlug(x)}/`])), names: Object.fromEntries(sib.map(x => ['W' + x[0], x[1]])) };
    const children = `<div class="chips">${sib.filter(x => x[0] !== code).map(x => `<a class="chip" href="/wards/${wardSlug(x)}/">${esc(x[1])}</a>`).join('')}</div>`;
    const body = `${crumbs(items)}<section class="page area-page"><h1 class="with-flag">${flag(cc)}${esc(name)} Ward</h1>
${areaSections({ cfg, childrenTitle: `Other wards in ${kname}`, childrenHtml: children })}</section>`;
    add(`/wards/${s}/`, layout({ title: `${name} Ward, ${kname}, ${cname} County`, description: `${name} Ward in ${kname} constituency, ${cname} County: ${fmtN(voters)} registered voters, the MCA contest on KITI and a results simulator.`, pathname: `/wards/${s}/`, body, jsonld: [crumbLd(items)], script: '/assets/area.js' }), 0.4);
  }
}
const flag = (code, cls = '') => code && /^[0-9]{3}$/.test(code) ? `<img class="flag ${cls}" src="/media/flags/${code}.webp" alt="" width="60" height="40" loading="lazy">` : '';
const fmtN = n => Number(n || 0).toLocaleString('en-KE');

function leaderPages(directory) {
  for (const p of directory) {
    if (!p.slug) continue;
    const items = [['/', 'Home'], ['/leaders/', 'Leaders'], [`/leaders/${p.slug}/`, p.name]];
    const where = [p.constituency, p.county ? p.county + ' County' : null].filter(Boolean).join(', ');
    const status = CLASS[p.record_class] || p.record_class;
    const body = `${crumbs(items)}
<section class="page">
  <div class="profile-head">${p.photo ? `<span class="avatar photo" aria-hidden="true"><img src="${esc(p.photo)}" alt="" width="88" height="88"></span>` : `<div class="avatar noimg" aria-hidden="true">${PERSON_ICON}</div>`}
    <div><p class="label">${esc(status)}</p><h1>${esc(p.name)}</h1><p class="dim" style="margin-top:6px">${esc(OFFICE[p.office] || p.office)}${where ? ' · ' + esc(where) : ''}</p></div></div>
  ${p.under_review ? `<p class="notice">${icon('info', 'sm')}<span>Part of this record conflicts with another record in our source file and is under review. Please treat it with caution.</span></p>` : ''}
  <table class="facts-table"><tbody>
    <tr><th scope="row">Office</th><td>${esc(OFFICE[p.office] || p.office)}</td></tr>
    <tr><th scope="row">Record status</th><td>${esc(status)}</td></tr>
    ${where ? `<tr><th scope="row">Area</th><td>${p.constituency_code ? `<a href="/constituencies/${slug(p.constituency)}/">${esc(p.constituency)}</a>, ` : ''}${p.county ? `<a href="/counties/${slug(p.county)}/">${esc(p.county)} County</a>` : ''}</td></tr>` : ''}
    <tr><th scope="row">Party (as recorded)</th><td>${p.party_logo ? `<img class="plogo" src="${esc(p.party_logo)}" alt="" width="20" height="20" loading="lazy"> ` : ''}${p.party_slug ? `<a href="/parties/${esc(p.party_slug)}/">${esc(p.party)}</a>` : esc(p.party || 'Not recorded')}${p.party_source_label && p.party_source_label !== p.party ? ` <span class="dim">(source label: ${esc(p.party_source_label)})</span>` : ''}</td></tr>
    <tr><th scope="row">Photograph</th><td>${p.photo ? `Official portrait: Parliament of Kenya${p.photo_source ? ` (<a href="${esc(p.photo_source)}" rel="nofollow">profile</a>)` : ''}` : 'No official photograph available yet.'}</td></tr>
    <tr><th scope="row">Verification</th><td>${p.verified ? 'Verified by KITI' : 'Not yet independently verified'}</td></tr>
    <tr><th scope="row">Source</th><td>${esc(p.source)}, dated ${esc(p.source_date)}</td></tr>
  </tbody></table>
  ${p.biography ? `<div class="prose"><h2>Biography</h2><p>${esc(p.biography)}</p></div>` : ''}
  <p class="prose small">This is an information profile. It does not say that ${esc(p.name)} is a candidate in the 2027 general election. KITI applies the same information standard to every party and person.</p>
  <div class="actions"><button class="btn ghost" data-report="${esc(p.slug)}" data-report-type="leader" data-report-title="${esc(p.name)}">${icon('flag', 'sm')}Report or request a correction</button></div>
</section>`;
    const ld = { '@context': 'https://schema.org', '@type': 'Person', name: p.name, jobTitle: OFFICE[p.office] || p.office, url: `${SITE}/leaders/${p.slug}/`, ...(p.party ? { affiliation: { '@type': 'PoliticalParty', name: p.party } } : {}) };
    add(`/leaders/${p.slug}/`, layout({ title: `${p.name} · ${OFFICE[p.office] || p.office}`, description: `${p.name}, ${OFFICE[p.office] || p.office}${where ? ', ' + where : ''}. Source-dated profile on KITI.CO.KE, an independent and unofficial Kenyan civic platform.`, pathname: `/leaders/${p.slug}/`, body, jsonld: [crumbLd(items), ld] }), 0.5);
  }
  const people = directory.filter(p => p.slug).sort((a,b)=>a.name.localeCompare(b.name));
  const items = [['/', 'Home'], ['/leaders/', 'Leaders']];
  const card = p => {
    const office = OFFICE[p.office] || p.office || 'Other';
    const status = CLASS[p.record_class] || p.record_class || 'Unknown';
    return `<article data-office="${esc(office)}" data-county="${esc(p.county||'')}" data-party="${esc(p.party||'')}" data-status="${esc(status)}">
      <a href="/leaders/${esc(p.slug)}/">${avatar(p)}<small>${esc(status)}</small><h2>${esc(p.name)}</h2>
      <strong>${esc(office)}</strong><span>${esc([p.constituency,p.county,p.party].filter(Boolean).join(' · '))}</span></a>
      <div><button class="btn lime" data-vote="in" disabled>Vote In</button><button class="btn ghost" data-vote="out" disabled>Vote Out</button></div>
      <button class="correct" data-report="${esc(p.slug)}" data-report-type="leader" data-report-title="${esc(p.name)}">✎ Suggest a correction</button></article>`;
  };
  const body = `${crumbs(items)}<section class="page directory">
    <header><p class="label">Kenya · Public directory</p><h1>Explore Kenya’s leaders</h1>
    <p>Current and former officeholders from records dated 16 December 2026. Some details are under review. Listing does not imply candidacy.</p></header>
    <div class="browse"><aside><form id="filters">
    <label>Search leaders<input type="search" placeholder="Name or constituency" name="term"></label>
    <details open><summary>Filters</summary>${['Office','County','Party','Status'].map(k=>`<label>${k}<select name="${k.toLowerCase()}"><option value="">All</option></select></label>`).join('')}</details>
    <button class="btn ghost" type="reset">Clear filters</button></form></aside>
    <div><p>Unofficial directory vote · Vote In one leader and Vote Out several others per round. Choices are final and separate from contest results. Shared connections may share a vote.</p>
    <p id="voteInfo" role="status"></p><p class="label" id="matches" aria-live="polite">${people.length} leaders</p>
    <div id="profiles">${people.map(card).join('')}</div><noscript>Enable JavaScript for filters, corrections and voting.</noscript></div></div></section>`;
  const collection = {'@context':'https://schema.org','@type':'CollectionPage',url:SITE+'/leaders/',name:'Explore Kenya’s leaders',
    mainEntity:{'@type':'ItemList',numberOfItems:people.length,itemListElement:people.map((p,i)=>({'@type':'ListItem',position:i+1,url:SITE+'/leaders/'+p.slug+'/',name:p.name}))}};
  if (people.length) add('/leaders/',layout({title:'Kenyan Leaders by County, Office and Party',description:'Explore current and former Kenyan leaders. Find governors, senators, MPs and woman representatives by county, party or office and suggest corrections.',pathname:'/leaders/',body,current:'/leaders/',script:'/assets/leaders.js',jsonld:[crumbLd(items),collection]}),0.8);
}

function partyPages(parties, directory) {
  for (const p of parties.full) {
    if (!p.slug) continue;
    const members = directory.filter(d => d.party_certificate === p.certificate && d.record_class === 'current_officeholder');
    const items = [['/', 'Home'], ['/parties/', 'Parties'], [`/parties/${p.slug}/`, p.abbreviation]];
    const body = `${crumbs(items)}
<section class="page"><div class="profile-head">${p.logo ? `<img src="${esc(p.logo)}" alt="${esc(p.name)} symbol as shown in the ORPP register" width="96" height="96" style="width:96px;height:96px;object-fit:contain;background:#fff;border-radius:16px;border:var(--b) solid var(--line-2)" loading="lazy">` : ''}
<div><p class="label">${String(p.certificate).startsWith('KITI-') ? 'not on the ORPP registers dated September and November 2026' : `certificate ${esc(p.certificate)} · fully registered`}</p><h1>${esc(p.name)}</h1><p class="dim" style="margin-top:6px">${esc(p.abbreviation)}</p></div></div>
<table class="facts-table"><tbody>
${String(p.certificate).startsWith('KITI-') ? '' : `<tr><th scope="row">Registration certificate</th><td>${esc(p.certificate)}${p.certificate_issued ? `, issued ${esc(p.certificate_issued)}` : ''}</td></tr>`}
<tr><th scope="row">Symbol (register description)</th><td>${esc(p.symbol || 'Not described in the register')}</td></tr>
${p.former_names?.length ? `<tr><th scope="row">Former names</th><td>${p.former_names.map(esc).join('; ')}</td></tr>` : ''}
<tr><th scope="row">Officeholders in KITI records</th><td>${members.length}</td></tr>
<tr><th scope="row">Source</th><td>${String(p.certificate).startsWith('KITI-') ? 'Added by KITI. Registration status to be confirmed with the Office of the Registrar of Political Parties.' : 'Office of the Registrar of Political Parties, fully registered parties as at September 2026'}</td></tr>
</tbody></table>
${members.length ? `<h2>Officeholders recorded under this party</h2><ul class="grid-list">${members.sort((a, b) => a.name.localeCompare(b.name)).map(personCard).join('')}</ul>` : ''}
<p class="small dim">The symbol image is reproduced from the public ORPP register for identification. Reuse permission is under review.</p>
<div class="actions"><button class="btn ghost" data-report="${esc(p.slug)}" data-report-type="party" data-report-title="${esc(p.name)}">${icon('flag', 'sm')}Report or correct</button></div></section>`;
    add(`/parties/${p.slug}/`, layout({ title: `${p.name} (${p.abbreviation})`, description: `${p.name} (${p.abbreviation}), registered political party in Kenya, certificate ${p.certificate}. Register details, symbol and officeholders recorded on KITI.CO.KE.`, pathname: `/parties/${p.slug}/`, body, jsonld: [crumbLd(items), { '@context': 'https://schema.org', '@type': 'PoliticalParty', name: p.name, alternateName: p.abbreviation, url: `${SITE}/parties/${p.slug}/`, ...(p.logo ? { logo: SITE + p.logo } : {}) }] }), 0.5);
  }
  if (!parties.full.length) return;
  const body = `${crumbs([['/', 'Home'], ['/parties/', 'Parties']])}<section class="page"><p class="label">${parties.full.length} fully registered · ${parties.provisional.length} provisionally registered</p><h1>Political parties</h1>
<p class="prose">Data from the Office of the Registrar of Political Parties: fully registered parties as at September 2026 and provisionally registered parties as at 30 November 2026. Logos were matched to parties by certificate number.</p>
<h2>Fully registered</h2><ul class="grid-list">${parties.full.map(p => `<li><a href="/parties/${esc(p.slug)}/">${p.logo ? `<img src="${esc(p.logo)}" alt="" width="40" height="40" style="width:40px;height:40px;object-fit:contain;background:#fff;border-radius:8px" loading="lazy">` : '<span class="avatar" aria-hidden="true">?</span>'}<span>${esc(p.name)}<small>${esc(p.abbreviation)}${String(p.certificate).startsWith('KITI-') ? ' · added by KITI' : ` · certificate ${esc(p.certificate)}`}</small></span></a></li>`).join('')}</ul>
<h2>Provisionally registered</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Code</th><th>Party</th><th>Abbreviation</th><th>Registered</th><th>Status</th></tr></thead><tbody>${parties.provisional.map(p => `<tr><td>${esc(p.code)}</td><td>${esc(p.name)}</td><td>${esc(p.abbreviation)}</td><td>${esc(p.registered_on)}</td><td>${esc(p.status)}</td></tr>`).join('')}</tbody></table></div></section>`;
  add('/parties/', layout({ title: 'Registered political parties in Kenya', description: 'All fully and provisionally registered political parties in Kenya, with certificate numbers and symbols, from the ORPP register.', pathname: '/parties/', body, current: '/parties/' }), 0.8);
}

function contestPages(directory) {
  const seats = [['president', 'President', 'the whole country', 'KE'], ['governor', 'Governor', 'each of the 47 counties'], ['senator', 'Senator', 'each of the 47 counties'], ['woman-representative', 'County Woman Representative', 'each of the 47 counties'], ['member-of-parliament', 'Member of Parliament', 'each of the 290 constituencies'], ['mca', 'Member of County Assembly', 'each of the 1,450 wards']];
  const seatId = { president: 'president', governor: 'governor', senator: 'senator', 'woman-representative': 'woman_rep', 'member-of-parliament': 'mp', mca: 'mca' };
  for (const [s, name, scope] of seats) {
    if (s === 'president') {
      const PARTY_COLOUR = { UDA: '#f2c200', ODM: '#ff7b1c', LMM: '#1f6bff' };
      const preset = ['william-samoei-ruto', 'edwin-watenya-sifuna'].map(sl => directory.find(p => p.slug === sl)).filter(Boolean)
        .map(p => ({ name: p.name.replace(/^(\S+) .* (\S+)$/, '$1 $2'), slug: p.slug, party: p.party || '', logo: p.party_logo || '', photo: p.photo || '', color: PARTY_COLOUR[p.party] || '' }));
      const cfg = { president: true, code: 'KE', name: 'Kenya', seats: ['president'], preset };
      const body = `${crumbs([['/', 'Home'], ['/contests/', 'Contests'], ['/contests/president/', 'President']])}<section class="page"><p class="label">simulation · 47 counties</p><h1>Presidential race simulator</h1>
<script type="application/json" id="areaData">${JSON.stringify(cfg).replace(/</g, '\\u003c')}</script>
${preset.length === 2 ? `<p class="label">hypothetical match-up: ${esc(preset[0].name)} vs ${esc(preset[1].name)}</p>` : ''}<p class="prose">Build your own scenario: click counties to assign them to a candidate and choose how strongly. The tally applies the constitutional test for a first-round win. This is a simulation using 2022 registered voters, not a poll, prediction or result.</p>
<div class="actions"><a class="btn lime" href="/#seat=president">${icon('map')}KITI President contest</a></div>
<article class="card"><div class="mapbox"><svg id="presMap" role="group" aria-label="Simulation map of Kenya's 47 counties"></svg></div><div class="card-b" id="simRoot"><p class="dim">Loading…</p></div></article></section>`;
      add('/contests/president/', layout({ title: 'Presidential race simulator', description: 'Simulate Kenya\'s presidential race county by county using 2022 registered voters and the 50%+1 and 25%-in-24-counties rule.', pathname: '/contests/president/', body, script: '/assets/area.js' }), 0.6);
      continue;
    }
    const body = `${crumbs([['/', 'Home'], ['/contests/', 'Contests'], [`/contests/${s}/`, name]])}<section class="page"><p class="label">unofficial contest</p><h1>${esc(name)}</h1>
<p class="prose">KITI runs one unofficial ${esc(name)} contest for ${esc(scope)} each season. Approved aspirants appear with Vote in and Vote out buttons when a round is open. Results are published at the daily reveal under the <a href="/methodology/">published rules</a>. These contests are not elections or opinion polls.</p>
<div class="actions"><a class="btn lime" href="/#seat=${seatId[s]}">${icon('map')}Open on the map</a></div></section>`;
    add(`/contests/${s}/`, layout({ title: `${name} · unofficial contest`, description: `How KITI's unofficial ${name} contests work for ${scope} in Kenya.`, pathname: `/contests/${s}/`, body }), 0.4);
  }
  add('/contests/', layout({ title: 'Unofficial contests', description: 'The six elective seats on KITI.CO.KE.', pathname: '/contests/', body: `${crumbs([['/', 'Home'], ['/contests/', 'Contests']])}<section class="page"><h1>Contests</h1><ul class="grid-list">${seats.map(([s, n]) => `<li><a href="/contests/${s}/">${esc(n)}</a></li>`).join('')}</ul></section>` }), 0.4);
}

function staticPages() {
  for (const p of LEGAL) {
    const items = [['/', 'Home'], [p.path, p.title]];
    const body = p.path === '/results/' ? `${crumbs(items)}<section class="results-page"><header class="result-hero"><p class="label">${esc(p.label)}</p><h1>${esc(p.title)}</h1>${p.html.split('<div id="resultsRoot">')[0]}</header><div id="resultsRoot"><p role="status">Loading…</p></div></section>` : `${crumbs(items)}<section class="page"><p class="label">${esc(p.label || 'kiti.co.ke')}</p><h1>${esc(p.title)}</h1><div class="prose">${p.html}</div></section>`;
    add(p.path, layout({ title: p.title, description: p.description, pathname: p.path, body, noindex: !!p.noindex, script: p.script || '/assets/page.js', current: p.path }), p.priority ?? 0.3, !p.noindex);
  }
}

// ---------------------------------------------------------------- write
async function copyDir(src, dst) {
  await fs.mkdir(dst, { recursive: true });
  for (const e of await fs.readdir(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) await copyDir(s, d); else await fs.copyFile(s, d);
  }
}
// Cache busting: every asset URL carries a hash of the asset files, so a deploy is picked up at once
// even though the host tells browsers to cache /assets/ for hours.
let ASSET_V = 'dev';
async function versionAssets() {
  const dir = path.join(OUT, 'assets'); const files = (await fs.readdir(dir)).sort();
  const h = createHash('sha1');
  for (const f of files) h.update(f).update(await fs.readFile(path.join(dir, f)));
  ASSET_V = h.digest('hex').slice(0, 10);
  for (const f of files.filter(f => f.endsWith('.js'))) {
    const fp = path.join(dir, f); const src = await fs.readFile(fp, 'utf8');
    await fs.writeFile(fp, src.replace(/(from\s+|import\s*\(\s*)(['"])\.\/([\w-]+\.js)\2/g, (m, a, q, file) => `${a}${q}./${file}?v=${ASSET_V}${q}`));
  }
}
async function main() {
  await fs.rm(OUT, { recursive: true, force: true });
  await copyDir(path.join(ROOT, 'public'), OUT);
  await fs.mkdir(path.join(OUT, 'media'), { recursive: true });
  const screenshot = await fs.readFile(path.join(ROOT, 'scripts/home.jpg.b64'), 'utf8');
  await fs.writeFile(path.join(OUT, 'media/kiti-homepage.jpg'), Buffer.from(screenshot, 'base64'));
  await versionAssets();
  const areas = JSON.parse(await fs.readFile(path.join(ROOT, 'public/data/areas.json'), 'utf8'));
  const data = await loadData();
  console.log(`data source: ${data.source}; leaders: ${data.directory.length}; parties: ${data.parties.full.length}`);
  homePage(areas); areaPages(areas, data.directory); leaderPages(data.directory); partyPages(data.parties, data.directory); contestPages(data.directory); staticPages();
  add('/404.html', layout({ title: 'Page not found', description: 'This page does not exist.', pathname: '/404.html', noindex: true, body: `<section class="page"><h1>Hakuna kiti hapa.</h1><p class="prose">This page does not exist. <a href="/">Go to the map</a>.</p></section>` }), 0, false);
  for (const p of pagesOut) {
    const file = p.pathname.endsWith('.html') ? path.join(OUT, p.pathname) : path.join(OUT, p.pathname, 'index.html');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, p.html);
  }
  const urls = pagesOut.filter(p => p.index && p.priority > 0);
  // Only list generated pages. Build time is not a content modification date.
  const xml = (root, entries) => [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...entries,
    `</${root}>`, ''
  ].join('\n');
  const sections = new Map(['static', 'counties', 'constituencies', 'wards', 'leaders', 'parties', 'contests']
    .map(name => [name, new Set()]));
  for (const { pathname } of urls) {
    const section = pathname.split('/')[1];
    (sections.get(section) ?? sections.get('static')).add(pathname);
  }
  const index = [];
  for (const [name, paths] of sections) {
    if (!paths.size) continue;
    const file = `sitemap-${name}.xml`;
    const entries = [...paths].map(p => `  <url><loc>${esc(SITE + p)}</loc></url>`);
    await fs.writeFile(path.join(OUT, file), xml('urlset', entries));
    index.push(`  <sitemap>\n    <loc>${esc(SITE)}/${file}</loc>\n  </sitemap>`);
  }
  await fs.writeFile(path.join(OUT, 'sitemap.xml'), xml('sitemapindex', index));
  await fs.writeFile(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /account/\n\nSitemap: ${SITE}/sitemap.xml\n`);
  await fs.writeFile(path.join(OUT, 'site.webmanifest'), JSON.stringify({ name: 'KITI.CO.KE', short_name: 'KITI', start_url: '/', display: 'standalone', background_color: '#f3eee3', theme_color: '#f3eee3', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] }));
  const csp = [`default-src 'self'`, `script-src 'self' 'sha256-${THEME_HASH}' 'sha256-${GTM_HASH}' https://www.googletagmanager.com https://cdn.jsdelivr.net/npm/`, `script-src-attr 'none'`, `object-src 'none'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: https:`, `font-src 'self'`, `connect-src 'self' https://*.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com ${SB_URL} ${SB_URL.replace('https', 'wss')} https://cdn.jsdelivr.net`, `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'self'`].join('; ');
  await fs.writeFile(path.join(OUT, '_headers'), `/*\n  Content-Security-Policy: ${csp}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()\n  Strict-Transport-Security: max-age=31536000; includeSubDomains\n  X-Frame-Options: DENY\n\n/assets/*\n  Cache-Control: public, max-age=3600, must-revalidate\n/fonts/*\n  Cache-Control: public, max-age=31536000, immutable\n/data/*\n  Cache-Control: public, max-age=86400\n/media/*\n  Cache-Control: public, max-age=604800\n/admin/*\n  X-Robots-Tag: noindex, nofollow\n/account/*\n  X-Robots-Tag: noindex, nofollow\n`);
  await fs.writeFile(path.join(OUT, '_redirects'), `/counties/:slug /counties/:slug/ 301\n/constituencies/:slug /constituencies/:slug/ 301\n/leaders/:slug /leaders/:slug/ 301\n/parties/:slug /parties/:slug/ 301\n/contests/mp /contests/member-of-parliament/ 301\n/contests/woman-rep /contests/woman-representative/ 301\n`);
  console.log(`built ${pagesOut.length} pages, ${urls.length} in sitemap → dist/`);
}
await main();


